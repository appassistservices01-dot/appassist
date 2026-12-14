import net from 'node:net';
import { AlertEventKey, AlertLogEntry, PaymentLink } from '../types.js';
import { Database } from '../db/database.js';
import { FeatureService } from './FeatureService.js';

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower === '0:0:0:0:0:0:0:1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA fc00::/7
  if (lower.startsWith('fe80:') || lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // link-local fe80::/10
  }
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.replace('::ffff:', '');
    if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
  }
  return false;
}

export class AlertService {
  /**
   * Strict SSRF validation for external notification webhook URLs.
   */
  public static validateWebhookUrl(rawUrl: string): { valid: boolean; normalized?: string; error?: string } {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return { valid: true, normalized: '' };

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { valid: false, error: 'Invalid webhook URL format.' };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, error: 'Webhook URL must use http:// or https:// protocol.' };
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!hostname) {
      return { valid: false, error: 'Webhook URL hostname is missing.' };
    }

    if (
      hostname === 'localhost' ||
      hostname === 'ip6-localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return { valid: false, error: 'Internal or localhost hostnames are blocked for security.' };
    }

    const ipType = net.isIP(hostname);
    if (ipType === 4 && isPrivateIpv4(hostname)) {
      return { valid: false, error: 'Private or loopback IPv4 addresses are blocked.' };
    }
    if (ipType === 6 && isPrivateIpv6(hostname)) {
      return { valid: false, error: 'Private or loopback IPv6 addresses are blocked.' };
    }

    return { valid: true, normalized: parsed.toString() };
  }

  public static buildWhatsappUrl(mobile: string | undefined, message: string, countryCode = '91'): string | undefined {
    const digits = String(mobile || '').replace(/\D/g, '');
    if (!digits) return undefined;
    const normalizedDigits = digits.length === 10 ? `${countryCode}${digits}` : digits;
    return `https://wa.me/${normalizedDigits}?text=${encodeURIComponent(message)}`;
  }

  public static formatTemplate(template: string, vars: Record<string, string>): string {
    return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => vars[key] ?? '');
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
  ): Promise<AlertLogEntry | null> {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.alertsAutomationEnabled) return null;

    const alertsConfig = FeatureService.getAlertsConfig();
    if (!alertsConfig.events[event]) return null;

    const brand = Database.getBrands().find((b) => b.id === link.brandId);
    const customer = Database.getCustomers().find((c) => c.id === link.customerId);
    const settings = Database.getSystemSettings();

    const baseSiteUrl = (extra?.originUrl || settings.siteUrl || '').replace(/\/+$/, '');
    const payUrl = brand ? `${baseSiteUrl}/${brand.slug}/pay/${link.token}` : `${baseSiteUrl}/pay/${link.token}`;

    const paidTotal = Number(link.paidAmount ?? (link.status === 'SUCCESS' ? link.amount : 0));
    const remaining = Math.max(0, Number(link.remainingAmount ?? link.amount - paidTotal));
    const paidNow = Number(extra?.paidNow ?? link.amount);
    const origLoan = link.settlementMeta?.originalLoanAmount ?? link.amount;
    const waiverAmt = link.settlementMeta?.waiverAmount ?? 0;

    const template = alertsConfig.templates[event] || '';
    const message = this.formatTemplate(template, {
      customerName: customer?.fullName || 'Customer',
      amount: link.amountFormatted || link.amount.toFixed(2),
      paidNow: paidNow.toFixed(2),
      paidTotal: paidTotal.toFixed(2),
      remaining: remaining.toFixed(2),
      orderNo: link.merchantOrderNo,
      loanNo: link.loanOrderNumber || link.merchantOrderNo,
      brandName: brand?.name || settings.siteName || 'AppAssistServices',
      payUrl,
      utr: extra?.utr || link.manualSubmission?.utrNumber || '',
      reason: extra?.reason || 'Details mismatch',
      originalLoanAmount: origLoan.toFixed(2),
      waiverAmount: waiverAmt.toFixed(2),
    });

    const whatsappUrl = this.buildWhatsappUrl(
      customer?.mobile,
      message,
      alertsConfig.whatsappCountryCode || '91'
    );

    let webhookDispatched = false;
    let webhookStatusCode: number | undefined;
    let webhookError: string | undefined;

    if (alertsConfig.webhookUrl) {
      const check = this.validateWebhookUrl(alertsConfig.webhookUrl);
      if (!check.valid || !check.normalized) {
        webhookError = check.error || 'Blocked webhook URL';
      } else {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          const resp = await fetch(check.normalized, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event,
              timestamp: new Date().toISOString(),
              brandName: brand?.name,
              linkId: link.id,
              token: link.token,
              merchantOrderNo: link.merchantOrderNo,
              customerName: customer?.fullName,
              customerMobile: customer?.mobile,
              amount: link.amount,
              paidNow,
              paidTotal,
              remaining,
              utr: extra?.utr,
              payUrl,
              message,
            }),
            signal: controller.signal,
          });
          clearTimeout(timer);
          webhookDispatched = true;
          webhookStatusCode = resp.status;
          if (!resp.ok) {
            webhookError = `HTTP ${resp.status}`;
          }
        } catch (err: any) {
          webhookError = err?.message || 'Webhook delivery failed';
        }
      }
    }

    return Database.appendAlertLog({
      event,
      linkId: link.id,
      token: link.token,
      customerName: customer?.fullName,
      customerMobile: customer?.mobile,
      amountFormatted: paidNow.toFixed(2),
      message,
      whatsappUrl,
      webhookDispatched,
      webhookStatusCode,
      webhookError,
    });
  }
}
