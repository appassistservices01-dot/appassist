import crypto from 'node:crypto';
import { AlertEventKey, Brand, CrmApiConnector, PaymentLink } from '../types.js';
import { Database } from '../db/database.js';
import { AlertService } from './AlertService.js';
import { FeatureService } from './FeatureService.js';

export function buildPublicUrlsForCrm(link: PaymentLink, brand?: Brand, originUrl?: string) {
  const settings = Database.getSystemSettings();
  const slug = brand?.slug || 'pay';
  const relativePublicPath = `/${slug}/pay/${link.token}`;
  const relativeShortPath = link.shortCode ? `/s/${link.shortCode}` : `/s/${link.token}`;

  const domains = FeatureService.getCustomDomains().filter((d) => d.isActive);
  const matchedDomain =
    (brand?.customDomain && brand.customDomain.trim()) ||
    domains.find((d) => d.brandId === brand?.id)?.domain ||
    domains.find((d) => d.isPrimary)?.domain ||
    domains[0]?.domain;

  const baseSiteUrl = (
    originUrl ||
    process.env.PUBLIC_BASE_URL ||
    settings.siteUrl ||
    'http://localhost:3000'
  ).replace(/\/+$/, '');

  const customDomainBase = matchedDomain
    ? `https://${matchedDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`
    : undefined;

  return {
    relativePath: relativePublicPath,
    shortPath: relativeShortPath,
    paymentUrl: `${customDomainBase || baseSiteUrl}${relativePublicPath}`,
    shortUrl: `${customDomainBase || baseSiteUrl}${relativeShortPath}`,
    defaultPaymentUrl: `${baseSiteUrl}${relativePublicPath}`,
    defaultShortUrl: `${baseSiteUrl}${relativeShortPath}`,
  };
}

export class CrmWebhookService {
  public static signPayload(
    rawBody: string,
    secret: string,
    timestampSec = Math.floor(Date.now() / 1000)
  ): { header: string; signature: string; timestamp: number } {
    const hmac = crypto
      .createHmac('sha256', secret)
      .update(`${timestampSec}.${rawBody}`)
      .digest('hex');
    return {
      header: `t=${timestampSec},v1=${hmac}`,
      signature: hmac,
      timestamp: timestampSec,
    };
  }

  private static async deliverToConnector(
    connector: CrmApiConnector,
    event: AlertEventKey | 'test_ping',
    payload: Record<string, any>,
    linkId?: string,
    token?: string
  ): Promise<{
    success: boolean;
    httpStatus?: number;
    durationMs: number;
    responseSnippet?: string;
    error?: string;
  }> {
    const started = Date.now();
    const rawUrl = String(connector.webhookUrl || '').trim();
    const check = AlertService.validateWebhookUrl(rawUrl);

    if (!rawUrl || !check.valid || !check.normalized) {
      const error = check.error || 'Webhook URL is empty or blocked by SSRF policy.';
      Database.appendCrmWebhookLog({
        connectorId: connector.id,
        connectorName: connector.name,
        event,
        linkId,
        token,
        webhookUrl: rawUrl || '(none)',
        payloadSummary: `${event}${token ? ` • ${token}` : ''}`,
        success: false,
        error,
        durationMs: Date.now() - started,
      });
      return { success: false, durationMs: Date.now() - started, error };
    }

    const rawBody = JSON.stringify(payload);
    const secret = connector.webhookSecret || '';
    const sig = secret ? this.signPayload(rawBody, secret) : undefined;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'AppAssistServices-CRM-Webhook/1.0',
      'X-AppAssist-Event': event,
      'X-LoanPulse-Event': event,
      'X-AppAssist-Connector-Id': connector.id,
    };
    if (sig) {
      headers['X-AppAssist-Signature'] = sig.header;
      headers['X-AppAssist-Timestamp'] = String(sig.timestamp);
    }

    let httpStatus: number | undefined;
    let success = false;
    let responseSnippet = '';
    let error: string | undefined;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(check.normalized, {
        method: 'POST',
        headers,
        body: rawBody,
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);
      httpStatus = resp.status;
      success = resp.ok;
      const text = await resp.text().catch(() => '');
      responseSnippet = text.slice(0, 240);
      if (!resp.ok) {
        error = `HTTP ${resp.status}${responseSnippet ? `: ${responseSnippet}` : ''}`;
      }
    } catch (err: any) {
      error = err?.name === 'AbortError' ? 'Request timed out after 5000ms' : err?.message || 'Webhook delivery failed';
    }

    const durationMs = Date.now() - started;

    // Update connector telemetry
    const connectors = Database.getCrmConnectors();
    const target = connectors.find((c) => c.id === connector.id);
    if (target) {
      target.lastWebhookAt = new Date().toISOString();
      target.lastWebhookStatus = httpStatus || 0;
      Database.saveCrmConnectors(connectors);
    }

    Database.appendCrmWebhookLog({
      connectorId: connector.id,
      connectorName: connector.name,
      event,
      linkId,
      token,
      webhookUrl: check.normalized,
      payloadSummary: `${event}${token ? ` • ${token}` : ''}${payload?.link?.amountFormatted ? ` • ₹${payload.link.amountFormatted}` : ''}`,
      httpStatus,
      success,
      error,
      durationMs,
    });

    return { success, httpStatus, durationMs, responseSnippet, error };
  }

  public static async dispatchEvent(
    event: AlertEventKey,
    link: PaymentLink,
    extra?: {
      paidNow?: number;
      utr?: string;
      reason?: string;
      originUrl?: string;
    }
  ): Promise<void> {
    const connectors = Database.getCrmConnectors().filter(
      (c) =>
        c.isActive &&
        Boolean(c.webhookUrl && c.webhookUrl.trim()) &&
        Array.isArray(c.webhookEvents) &&
        c.webhookEvents.includes(event)
    );

    if (connectors.length === 0) return;

    const brand = Database.getBrands().find((b) => b.id === link.brandId);
    const customer = Database.getCustomers().find((c) => c.id === link.customerId);
    const urls = buildPublicUrlsForCrm(link, brand, extra?.originUrl);

    const paidTotal = Number(link.paidAmount ?? (link.status === 'SUCCESS' ? link.amount : 0));
    const remaining = Math.max(0, Number(link.remainingAmount ?? link.amount - paidTotal));
    const paidNow = Number(extra?.paidNow ?? (event === 'link_created' ? 0 : link.amount));

    for (const connector of connectors) {
      const payload = {
        event,
        timestamp: new Date().toISOString(),
        connectorId: connector.id,
        crmType: connector.crmType,
        link: {
          id: link.id,
          token: link.token,
          shortCode: link.shortCode,
          merchantOrderNo: link.merchantOrderNo,
          loanOrderNumber: link.loanOrderNumber || null,
          externalReference: link.externalReference || null,
          linkType: link.linkType || 'standard',
          status: link.status,
          amount: link.amount,
          amountFormatted: link.amountFormatted,
          paidAmount: Number(paidTotal.toFixed(2)),
          remainingAmount: Number(remaining.toFixed(2)),
          currency: link.currency,
          isEnabled: link.isEnabled,
          allowPartialPayment: Boolean(link.allowPartialPayment),
          settlementMeta: link.settlementMeta || null,
          paidAt: link.paidAt || null,
          expiresAt: link.expiresAt,
          paymentUrl: urls.paymentUrl,
          shortUrl: urls.shortUrl,
        },
        customer: {
          id: customer?.id || link.customerId,
          name: customer?.fullName || 'Customer',
          mobile: customer?.mobile || '',
          email: customer?.email || '',
        },
        brand: {
          id: brand?.id || link.brandId,
          name: brand?.name || 'Brand',
          slug: brand?.slug || 'pay',
        },
        payment: {
          paidNow: Number(paidNow.toFixed(2)),
          utr: extra?.utr || link.manualSubmission?.utrNumber || link.gatewayOrderNo || null,
          reason: extra?.reason || null,
          installmentsCount: link.installments?.length || (link.status === 'SUCCESS' ? 1 : 0),
        },
      };

      void this.deliverToConnector(connector, event, payload, link.id, link.token).catch(() => {});
    }
  }

  public static async sendTestWebhook(connectorId: string): Promise<{
    success: boolean;
    httpStatus?: number;
    durationMs?: number;
    responseSnippet?: string;
    error?: string;
  }> {
    const connector = Database.getCrmConnectors().find((c) => c.id === connectorId);
    if (!connector) {
      return { success: false, error: 'CRM connector not found.' };
    }
    if (!connector.webhookUrl || !connector.webhookUrl.trim()) {
      return { success: false, error: 'Please configure a Webhook Callback URL for this connector first.' };
    }

    const brand = Database.getBrands().find((b) => b.id === connector.defaultBrandId) || Database.getBrands()[0];
    const samplePayload = {
      event: 'test_ping',
      timestamp: new Date().toISOString(),
      connectorId: connector.id,
      crmType: connector.crmType,
      message: 'Test webhook delivery from AppAssistServices CRM Connector',
      link: {
        id: 'plink_test_sample',
        token: 'PAYTEST99',
        shortCode: 'TEST99',
        merchantOrderNo: 'ORD-TEST-LOANPULSE-01',
        loanOrderNumber: 'LP-2026-8841',
        externalReference: 'CASE-LP-8841',
        linkType: 'standard',
        status: 'SUCCESS',
        amount: 2500,
        amountFormatted: '2500.00',
        paidAmount: 2500,
        remainingAmount: 0,
        currency: 'INR',
        isEnabled: true,
        paidAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
        paymentUrl: `https://example.com/${brand?.slug || 'pay'}/pay/PAYTEST99`,
        shortUrl: 'https://example.com/s/TEST99',
      },
      customer: {
        id: 'cust_test_01',
        name: 'Rahul Verma (Sample)',
        mobile: '9876543210',
        email: 'rahul.sample@example.com',
      },
      brand: {
        id: brand?.id || 'brd_sample',
        name: brand?.name || 'Sample Brand',
        slug: brand?.slug || 'samvit',
      },
      payment: {
        paidNow: 2500,
        utr: '431988271654',
        reason: null,
        installmentsCount: 1,
      },
    };

    return this.deliverToConnector(connector, 'test_ping', samplePayload, 'plink_test_sample', 'PAYTEST99');
  }
}
