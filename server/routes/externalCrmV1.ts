import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { Database } from '../db/database.js';
import { CrmApiConnector, CrmApiScope, PaymentLink, PaymentStatus } from '../types.js';
import { PaymentOrchestrator } from '../services/PaymentOrchestrator.js';
import { DpdService } from '../services/DpdService.js';
import { FeatureService } from '../services/FeatureService.js';
import { WhatsAppManager } from '../services/WhatsAppManager.js';
import { buildPublicUrlsForCrm } from '../services/CrmWebhookService.js';

export const externalCrmV1Router = Router();

interface CrmApiRequest extends Request {
  crmConnector?: CrmApiConnector;
  crmLogSummary?: string;
}

function getRequestOriginUrl(req: Request): string | undefined {
  const host = req.get('host');
  if (!host) return undefined;
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  return `${proto}://${host}`;
}

// Scoped CORS for external CRM API calls (API-key authenticated only; never allows cookie credentials)
externalCrmV1Router.use((req: Request, res: Response, next: NextFunction): void => {
  const origin = req.get('origin');
  if (origin && /^https?:\/\/[^/\s]+$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-API-Key, Authorization, X-Idempotency-Key'
  );
  res.setHeader('Access-Control-Max-Age', '600');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

function extractApiKey(req: Request): string {
  const headerKey = req.header('x-api-key');
  if (headerKey && headerKey.trim()) return headerKey.trim();

  const auth = req.header('authorization') || '';
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

function findMatchingConnector(rawKey: string): CrmApiConnector | undefined {
  if (!rawKey || rawKey.length < 20 || !rawKey.startsWith('aps_live_')) return undefined;
  const incomingHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const incomingBuf = Buffer.from(incomingHash, 'hex');

  const connectors = Database.getCrmConnectors();
  let matched: CrmApiConnector | undefined;

  for (const conn of connectors) {
    if (!conn.keyHash || conn.keyHash.length !== incomingHash.length) continue;
    try {
      const targetBuf = Buffer.from(conn.keyHash, 'hex');
      if (targetBuf.length === incomingBuf.length && crypto.timingSafeEqual(incomingBuf, targetBuf)) {
        matched = conn;
      }
    } catch {
      // ignore invalid hash
    }
  }
  return matched;
}

function requireCrmScope(requiredScope?: CrmApiScope) {
  return (req: CrmApiRequest, res: Response, next: NextFunction): void => {
    const rawKey = extractApiKey(req);
    if (!rawKey) {
      res.status(401).json({
        success: false,
        error: 'Missing API key. Pass X-API-Key or Authorization: Bearer aps_live_... header.',
      });
      return;
    }

    const connector = findMatchingConnector(rawKey);
    if (!connector) {
      res.status(401).json({
        success: false,
        error: 'Invalid CRM API key.',
      });
      return;
    }

    if (!connector.isActive) {
      res.status(403).json({
        success: false,
        error: 'This CRM API connector is currently disabled in AppAssistServices.',
      });
      return;
    }

    const origin = req.get('origin');
    if (
      origin &&
      Array.isArray(connector.allowedOrigins) &&
      connector.allowedOrigins.length > 0 &&
      !connector.allowedOrigins.some(
        (allowed) => allowed.trim().replace(/\/+$/, '').toLowerCase() === origin.toLowerCase()
      )
    ) {
      res.status(403).json({
        success: false,
        error: `Origin ${origin} is not in this connector's allowedOrigins whitelist.`,
      });
      return;
    }

    if (requiredScope && (!Array.isArray(connector.scopes) || !connector.scopes.includes(requiredScope))) {
      res.status(403).json({
        success: false,
        error: `API key lacks required permission scope: ${requiredScope}`,
      });
      return;
    }

    req.crmConnector = connector;

    // Update request telemetry
    const connectors = Database.getCrmConnectors();
    const stored = connectors.find((c) => c.id === connector.id);
    if (stored) {
      stored.requestCount = (stored.requestCount || 0) + 1;
      stored.lastUsedAt = new Date().toISOString();
      Database.saveCrmConnectors(connectors);
    }

    res.on('finish', () => {
      Database.appendCrmApiLog({
        connectorId: connector.id,
        connectorName: connector.name,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        summary: req.crmLogSummary || `${req.method} ${req.path} -> HTTP ${res.statusCode}`,
        ipAddress: req.ip,
      });
    });

    next();
  };
}

function serializeLinkForCrm(link: PaymentLink, req: Request, includeProof = false) {
  const customers = Database.getCustomers();
  const brands = Database.getBrands();
  const gateways = Database.getGatewayAccounts();

  const customer = customers.find((c) => c.id === link.customerId);
  const brand = brands.find((b) => b.id === link.brandId);
  const gateway = gateways.find((g) => g.id === link.gatewayAccountId);
  const urls = buildPublicUrlsForCrm(link, brand, getRequestOriginUrl(req));
  const dpdInfo = DpdService.calculateForLink(link);
  const isExpired = new Date(link.expiresAt).getTime() < Date.now();
  const paidAmount = Number(link.paidAmount ?? (link.status === 'SUCCESS' ? link.amount : 0));
  const remainingAmount = Math.max(0, Number(link.remainingAmount ?? link.amount - paidAmount));

  let manualSubmissionSummary: Record<string, any> | undefined;
  if (link.manualSubmission) {
    manualSubmissionSummary = {
      id: link.manualSubmission.id,
      utrNumber: link.manualSubmission.utrNumber,
      amountPaid: link.manualSubmission.amountPaid,
      paymentMethodChoice: link.manualSubmission.paymentMethodChoice,
      assignedUpiId: link.manualSubmission.assignedUpiId,
      status: link.manualSubmission.status,
      submittedAt: link.manualSubmission.submittedAt,
      reviewedAt: link.manualSubmission.reviewedAt,
      reviewedBy: link.manualSubmission.reviewedBy,
      reviewNote: link.manualSubmission.reviewNote,
      screenshotsCount:
        link.manualSubmission.screenshots?.length || (link.manualSubmission.screenshotDataUrl ? 1 : 0),
    };
    if (includeProof) {
      manualSubmissionSummary.screenshotDataUrl = link.manualSubmission.screenshotDataUrl;
      manualSubmissionSummary.screenshots = link.manualSubmission.screenshots;
    }
  }

  return {
    id: link.id,
    token: link.token,
    shortCode: link.shortCode,
    merchantOrderNo: link.merchantOrderNo,
    loanOrderNumber: link.loanOrderNumber || null,
    externalReference: link.externalReference || null,
    linkType: link.linkType || 'standard',
    status: link.status,
    isEnabled: link.isEnabled,
    isExpired,
    amount: link.amount,
    amountFormatted: link.amountFormatted,
    paidAmount: Number(paidAmount.toFixed(2)),
    remainingAmount: Number(remainingAmount.toFixed(2)),
    currency: link.currency,
    description: link.description,
    allowPartialPayment: Boolean(link.allowPartialPayment),
    minPartialAmount: link.minPartialAmount || null,
    settlementMeta: link.settlementMeta || null,
    dueDate: link.dueDate || null,
    repaymentDate: link.repaymentDate || null,
    loanAmount: link.loanAmount ?? null,
    disbursedAmount: link.disbursedAmount ?? null,
    loanTerm: link.loanTerm || null,
    interestAmount: link.interestAmount ?? null,
    overdueFeeAmount: link.overdueFeeAmount ?? null,
    dpdWaived: Boolean(link.dpdWaived),
    dpdInfo,
    executiveName: link.executiveName || customer?.executiveName || null,
    panNumber: link.panNumber || customer?.panNumber || null,
    bankAccount: link.bankAccount || customer?.bankAccount || null,
    paymentUrl: urls.paymentUrl,
    shortUrl: urls.shortUrl,
    publicPath: urls.relativePath,
    shortPath: urls.shortPath,
    defaultPaymentUrl: urls.defaultPaymentUrl,
    defaultShortUrl: urls.defaultShortUrl,
    customer: customer
      ? {
          id: customer.id,
          name: customer.fullName,
          mobile: customer.mobile,
          email: customer.email,
          externalReference: customer.externalReference || null,
        }
      : {
          id: link.customerId,
          name: 'Customer',
          mobile: '',
          email: '',
        },
    brand: brand
      ? {
          id: brand.id,
          name: brand.name,
          slug: brand.slug,
        }
      : {
          id: link.brandId,
          name: 'Brand',
          slug: 'pay',
        },
    gateway: gateway
      ? {
          id: gateway.id,
          name: gateway.name,
          adapter: gateway.adapter,
        }
      : {
          id: link.gatewayAccountId,
          name: 'Gateway',
          adapter: 'eaglepay',
        },
    installments: link.installments || [],
    manualSubmission: manualSubmissionSummary || null,
    viewCount: link.viewCount || 0,
    clickCount: link.clickCount || 0,
    paidAt: link.paidAt || null,
    expiresAt: link.expiresAt,
    createdAt: link.createdAt,
    updatedAt: link.updatedAt,
  };
}

function resolveLinkByRefOrToken(refOrToken: string): PaymentLink | undefined {
  const raw = String(refOrToken || '').trim();
  if (!raw) return undefined;
  const norm = raw.toUpperCase();
  const links = Database.getPaymentLinks();

  return (
    links.find((l) => l.id === raw) ||
    links.find((l) => l.token.toUpperCase() === norm) ||
    links.find((l) => l.shortCode && l.shortCode.toUpperCase() === norm) ||
    links.find((l) => l.merchantOrderNo.toUpperCase() === norm) ||
    links.find((l) => l.externalReference && l.externalReference.toUpperCase() === norm) ||
    links.find((l) => l.loanOrderNumber && l.loanOrderNumber.toUpperCase() === norm)
  );
}

// 1. GET /api/v1/crm/health - Test API Key & Connector Health
externalCrmV1Router.get('/health', requireCrmScope(), (req: CrmApiRequest, res: Response): void => {
  const c = req.crmConnector!;
  req.crmLogSummary = `Health check OK (${c.crmType})`;
  res.json({
    success: true,
    status: 'connected',
    service: 'AppAssistServices CRM Connector API v1',
    connector: {
      id: c.id,
      name: c.name,
      crmType: c.crmType,
      scopes: c.scopes,
      defaultBrandId: c.defaultBrandId || null,
      defaultGatewayAccountId: c.defaultGatewayAccountId || null,
    },
    serverTime: new Date().toISOString(),
  });
});

// 2. GET /api/v1/crm/meta - Active Brands & Gateways for LoanPulse CRM dropdowns
externalCrmV1Router.get('/meta', requireCrmScope('links:read'), (req: CrmApiRequest, res: Response): void => {
  const c = req.crmConnector!;
  const brands = Database.getBrands()
    .filter((b) => b.isActive)
    .map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug,
      isDefault: b.id === c.defaultBrandId,
    }));
  const gateways = Database.getGatewayAccounts()
    .filter((g) => g.isActive)
    .map((g) => ({
      id: g.id,
      name: g.name,
      adapter: g.adapter,
      isSandbox: g.isSandbox,
      isDefault: g.id === c.defaultGatewayAccountId,
    }));
  const waAccounts = Database.getWaAccounts()
    .filter((a) => a.status === 'CONNECTED')
    .map((a) => ({
      id: a.id,
      label: a.label,
      phoneNumber: a.phoneNumber || null,
      isDefault: Boolean(a.isDefault),
    }));
  const settings = Database.getSystemSettings();

  req.crmLogSummary = `Fetched CRM metadata (${brands.length} brands, ${gateways.length} gateways)`;
  res.json({
    success: true,
    brands,
    gateways,
    whatsappConnectedAccounts: waAccounts,
    defaultExpiryHours: settings.defaultExpiryHours || 72,
    features: FeatureService.getFeatureFlags(),
  });
});

// 3. GET /api/v1/crm/links - Search / Filter Payment Links
externalCrmV1Router.get('/links', requireCrmScope('links:read'), (req: CrmApiRequest, res: Response): void => {
  const {
    externalReference,
    crmCaseId,
    loanOrderNumber,
    loanId,
    mobile,
    status,
    token,
    search,
    includeProof,
  } = req.query;

  const limitRaw = Number(req.query.limit || 25);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(100, limitRaw)) : 25;

  let links = Database.getPaymentLinks();
  const customers = Database.getCustomers();

  const extRef = String(externalReference || crmCaseId || '').trim().toLowerCase();
  if (extRef) {
    links = links.filter((l) => (l.externalReference || '').toLowerCase() === extRef);
  }

  const loanNo = String(loanOrderNumber || loanId || '').trim().toLowerCase();
  if (loanNo) {
    links = links.filter((l) => (l.loanOrderNumber || '').toLowerCase() === loanNo);
  }

  if (token && typeof token === 'string' && token.trim()) {
    const tNorm = token.trim().toUpperCase();
    links = links.filter((l) => l.token.toUpperCase() === tNorm || l.shortCode?.toUpperCase() === tNorm);
  }

  if (mobile && typeof mobile === 'string' && mobile.trim()) {
    const cleanMob = mobile.replace(/\D/g, '').slice(-10);
    links = links.filter((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      const custDigits = (cust?.mobile || '').replace(/\D/g, '');
      return custDigits.endsWith(cleanMob) || custDigits === mobile.replace(/\D/g, '');
    });
  }

  if (status && typeof status === 'string' && status !== 'ALL') {
    const allowed = new Set(status.split(',').map((s) => s.trim().toUpperCase()));
    links = links.filter((l) => allowed.has(l.status));
  }

  if (search && typeof search === 'string' && search.trim()) {
    const q = search.trim().toLowerCase();
    links = links.filter((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      return (
        l.token.toLowerCase().includes(q) ||
        l.merchantOrderNo.toLowerCase().includes(q) ||
        (l.loanOrderNumber || '').toLowerCase().includes(q) ||
        (l.externalReference || '').toLowerCase().includes(q) ||
        (cust?.fullName || '').toLowerCase().includes(q) ||
        (cust?.mobile || '').toLowerCase().includes(q)
      );
    });
  }

  const sliced = links.slice(0, limit);
  const withProof = String(includeProof || '') === 'true';

  req.crmLogSummary = `Listed ${sliced.length} payment link(s)`;
  res.json({
    success: true,
    total: links.length,
    count: sliced.length,
    links: sliced.map((l) => serializeLinkForCrm(l, req, withProof)),
  });
});

// 4. GET /api/v1/crm/links/:refOrToken - Fetch single link by token, shortCode, id, loanOrderNumber, or externalReference
externalCrmV1Router.get('/links/:refOrToken', requireCrmScope('links:read'), (req: CrmApiRequest, res: Response): void => {
  const link = resolveLinkByRefOrToken(req.params.refOrToken);
  if (!link) {
    req.crmLogSummary = `Lookup miss for ${req.params.refOrToken}`;
    res.status(404).json({ success: false, error: 'Payment link not found for given reference or token.' });
    return;
  }

  const withProof = String(req.query.includeProof || '') === 'true';
  const history = Database.getPaymentStatusHistory()
    .filter((h) => h.paymentLinkId === link.id)
    .slice(0, 15);

  req.crmLogSummary = `Fetched link ${link.token} (${link.status})`;
  res.json({
    success: true,
    link: {
      ...serializeLinkForCrm(link, req, withProof),
      statusHistory: history,
    },
  });
});

// 5. POST /api/v1/crm/links - Create Payment Link from LoanPulse Collection CRM
externalCrmV1Router.post('/links', requireCrmScope('links:create'), async (req: CrmApiRequest, res: Response): Promise<void> => {
  const connector = req.crmConnector!;
  const b = req.body || {};

  // Check idempotency key header or body field
  const rawIdemKey = String(req.header('x-idempotency-key') || b.idempotencyKey || '').trim();
  if (rawIdemKey) {
    const existing = Database.getPaymentLinks().find(
      (l) => l.crmConnectorId === connector.id && l.crmIdempotencyKey === rawIdemKey
    );
    if (existing) {
      req.crmLogSummary = `Idempotent replay for ${existing.token} (key=${rawIdemKey})`;
      res.status(200).json({
        success: true,
        idempotentReplay: true,
        link: serializeLinkForCrm(existing, req, false),
      });
      return;
    }
  }

  // Resolve flexible LoanPulse CRM field aliases
  const customerName = String(
    b.customerName || b.borrowerName || b.name || b.fullName || ''
  ).trim();
  const customerMobile = String(
    b.customerMobile || b.borrowerMobile || b.mobile || b.phone || b.mobileNumber || ''
  ).trim();
  const customerEmail = b.customerEmail || b.borrowerEmail || b.email;
  const loanOrderNumber = String(
    b.loanOrderNumber || b.loanId || b.loanNo || b.loanNumber || b.accountNumber || ''
  ).trim() || undefined;
  const externalReference = String(
    b.externalReference || b.crmCaseId || b.caseId || b.referenceId || ''
  ).trim() || undefined;
  const panNumber = String(b.panNumber || b.pan || '').trim() || undefined;
  const bankAccount = String(b.bankAccount || b.accountNo || '').trim() || undefined;
  const executiveName = String(
    b.executiveName || b.collectorName || b.agentName || b.officerName || ''
  ).trim() || undefined;

  const linkType = String(b.linkType || 'standard').toLowerCase() === 'settlement' ? 'settlement' : 'standard';

  const rawAmount =
    b.settlementMeta?.settlementAmount ??
    b.settlementAmount ??
    b.amount ??
    b.payableAmount ??
    b.dueAmount;
  const parsedAmount = parseFloat(String(rawAmount ?? '0'));

  const origLoanRaw =
    b.settlementMeta?.originalLoanAmount ??
    b.originalLoanAmount ??
    b.principalAmount ??
    b.totalDueAmount;
  const parsedOrigLoan = origLoanRaw !== undefined ? parseFloat(String(origLoanRaw)) : parsedAmount;

  // Resolve Brand (explicit ID -> slug/name -> connector default -> first active)
  const brands = Database.getBrands().filter((br) => br.isActive);
  let targetBrand = b.brandId ? brands.find((br) => br.id === b.brandId) : undefined;
  if (!targetBrand && (b.brandSlug || b.brandName)) {
    const hint = String(b.brandSlug || b.brandName).trim().toLowerCase();
    targetBrand = brands.find(
      (br) => br.slug.toLowerCase() === hint || br.name.toLowerCase() === hint
    );
  }
  if (!targetBrand && connector.defaultBrandId) {
    targetBrand = brands.find((br) => br.id === connector.defaultBrandId);
  }
  if (!targetBrand) {
    targetBrand = brands[0];
  }

  if (!targetBrand) {
    res.status(400).json({ success: false, error: 'No active Brand is configured in AppAssistServices.' });
    return;
  }

  // Resolve Gateway (explicit ID -> adapter/name -> connector default -> first active manual/gateway)
  const gateways = Database.getGatewayAccounts().filter((gw) => gw.isActive);
  let targetGateway = b.gatewayAccountId
    ? gateways.find((gw) => gw.id === b.gatewayAccountId)
    : undefined;
  if (!targetGateway && (b.gatewayAdapter || b.gatewayName)) {
    const gHint = String(b.gatewayAdapter || b.gatewayName).trim().toLowerCase();
    targetGateway = gateways.find(
      (gw) => gw.adapter.toLowerCase() === gHint || gw.name.toLowerCase() === gHint
    );
  }
  if (!targetGateway && connector.defaultGatewayAccountId) {
    targetGateway = gateways.find((gw) => gw.id === connector.defaultGatewayAccountId);
  }
  if (!targetGateway) {
    targetGateway = gateways.find((gw) => gw.adapter === 'manual') || gateways[0];
  }

  if (!targetGateway) {
    res.status(400).json({ success: false, error: 'No active Gateway Account is configured in AppAssistServices.' });
    return;
  }

  const result = PaymentOrchestrator.createPaymentLink({
    customerId: b.customerId,
    customerName,
    customerMobile,
    customerEmail,
    panNumber,
    bankAccount,
    executiveName,
    loanOrderNumber,
    repaymentDate: b.repaymentDate,
    dueDate: b.dueDate,
    loanAmount: b.loanAmount !== undefined && b.loanAmount !== '' ? Number(b.loanAmount) : undefined,
    disbursedAmount: b.disbursedAmount !== undefined && b.disbursedAmount !== '' ? Number(b.disbursedAmount) : undefined,
    loanTerm: b.loanTerm ? String(b.loanTerm).trim() : undefined,
    interestAmount: b.interestAmount !== undefined && b.interestAmount !== '' ? Number(b.interestAmount) : undefined,
    overdueFeeAmount: b.overdueFeeAmount !== undefined && b.overdueFeeAmount !== '' ? Number(b.overdueFeeAmount) : undefined,
    dpdWaived: Boolean(b.dpdWaived),
    dpdOverrideDays:
      b.dpdOverrideDays !== undefined && b.dpdOverrideDays !== '' ? Number(b.dpdOverrideDays) : undefined,
    brandId: targetBrand.id,
    gatewayAccountId: targetGateway.id,
    amount: parsedAmount,
    description: b.description,
    externalReference,
    expiresInHours: b.expiresInHours ? parseInt(String(b.expiresInHours), 10) : undefined,
    adminId: `crm:${connector.id}`,
    ogTitle: b.ogTitle,
    ogDescription: b.ogDescription,
    ogImageUrl: b.ogImageUrl,
    linkType,
    settlementMeta:
      linkType === 'settlement'
        ? {
            originalLoanAmount: Number.isFinite(parsedOrigLoan) ? parsedOrigLoan : parsedAmount,
            settlementAmount: parsedAmount,
            officerName: b.settlementMeta?.officerName || executiveName,
            approvalRef: b.settlementMeta?.approvalRef,
            validUntil: b.settlementMeta?.validUntil,
            terms: b.settlementMeta?.terms,
          }
        : undefined,
    allowPartialPayment: Boolean(b.allowPartialPayment ?? b.allowPartial),
    minPartialAmount: b.minPartialAmount ? parseFloat(String(b.minPartialAmount)) : undefined,
    crmConnectorId: connector.id,
    crmIdempotencyKey: rawIdemKey || undefined,
  });

  if (!result.success || !result.link) {
    req.crmLogSummary = `Create link failed: ${result.error}`;
    const code = result.error?.includes('disabled in Admin') ? 403 : 400;
    res.status(code).json({ success: false, error: result.error || 'Failed to create payment link.' });
    return;
  }

  const serialized = serializeLinkForCrm(result.link, req, false);

  // Optional immediate WhatsApp Web CRM dispatch
  let whatsappResult: { dispatched: boolean; messageId?: string; error?: string } | undefined;
  if (b.sendWhatsApp === true) {
    if (!connector.scopes.includes('whatsapp:send')) {
      whatsappResult = {
        dispatched: false,
        error: 'Connector lacks whatsapp:send permission scope.',
      };
    } else if (!serialized.customer.mobile) {
      whatsappResult = {
        dispatched: false,
        error: 'Customer mobile number missing.',
      };
    } else {
      const msgText =
        typeof b.whatsappMessage === 'string' && b.whatsappMessage.trim()
          ? b.whatsappMessage
              .trim()
              .replace(/\{\{\s*paymentUrl\s*\}\}/gi, serialized.paymentUrl)
              .replace(/\{\{\s*shortUrl\s*\}\}/gi, serialized.shortUrl)
              .replace(/\{\{\s*amount\s*\}\}/gi, serialized.amountFormatted)
              .replace(/\{\{\s*customerName\s*\}\}/gi, serialized.customer.name)
          : `Dear ${serialized.customer.name}, please complete your ${serialized.brand.name} payment of Rs ${serialized.amountFormatted}${
              serialized.loanOrderNumber ? ` (Loan #${serialized.loanOrderNumber})` : ''
            } via this verified link: ${serialized.shortUrl}`;

      const waRes = await WhatsAppManager.sendTextMessage({
        accountId: b.whatsappAccountId ? String(b.whatsappAccountId) : undefined,
        phone: serialized.customer.mobile,
        body: msgText,
        customerId: serialized.customer.id,
        customerName: serialized.customer.name,
        linkToken: serialized.token,
        templateUsed: 'crm_api_auto',
        adminUsername: `crm:${connector.name}`,
      });
      whatsappResult = {
        dispatched: waRes.success,
        messageId: waRes.message?.id,
        error: waRes.error,
      };
    }
  }

  req.crmLogSummary = `Created ${serialized.linkType} link ${serialized.token} (₹${serialized.amountFormatted})`;
  res.status(201).json({
    success: true,
    idempotentReplay: false,
    link: serialized,
    ...(whatsappResult ? { whatsapp: whatsappResult } : {}),
  });
});

// 6. PATCH /api/v1/crm/links/:refOrToken - Update link details from LoanPulse CRM
externalCrmV1Router.patch('/links/:refOrToken', requireCrmScope('links:update'), (req: CrmApiRequest, res: Response): void => {
  const link = resolveLinkByRefOrToken(req.params.refOrToken);
  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const links = Database.getPaymentLinks();
  const stored = links.find((l) => l.id === link.id)!;
  const b = req.body || {};
  const nowIso = new Date().toISOString();
  const flags = FeatureService.getFeatureFlags();

  if (stored.status === 'SUCCESS' && (b.amount !== undefined || b.gatewayAccountId !== undefined)) {
    res.status(400).json({
      success: false,
      error: 'Cannot modify amount or gateway after payment is already SUCCESS.',
    });
    return;
  }

  if (b.allowPartialPayment === true && !flags.partialPaymentsEnabled) {
    res.status(403).json({ success: false, error: 'Partial / EMI Installment mode is disabled.' });
    return;
  }

  if (b.amount !== undefined && b.amount !== null && String(b.amount).trim() !== '') {
    const parsed = parseFloat(String(b.amount));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      res.status(400).json({ success: false, error: 'Amount must be a positive number.' });
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    if ((stored.paidAmount || 0) > rounded) {
      res.status(400).json({
        success: false,
        error: `New amount ₹${rounded.toFixed(2)} cannot be less than already paid ₹${(stored.paidAmount || 0).toFixed(2)}.`,
      });
      return;
    }
    stored.amount = rounded;
    stored.amountFormatted = rounded.toFixed(2);
    const paidSoFar = Math.round((stored.paidAmount || 0) * 100) / 100;
    stored.remainingAmount = Math.max(0, Math.round((rounded - paidSoFar) * 100) / 100);
    stored.gatewayPayUrl = null;
    stored.currentGatewayMchOrderNo = undefined;
  }

  if (b.gatewayAccountId && b.gatewayAccountId !== stored.gatewayAccountId) {
    const gw = Database.getGatewayAccounts().find((g) => g.id === b.gatewayAccountId && g.isActive);
    if (!gw) {
      res.status(400).json({ success: false, error: 'Target gatewayAccountId is inactive or missing.' });
      return;
    }
    if (gw.adapter === 'manual' && !flags.manualGatewayGlobalEnabled) {
      res.status(403).json({ success: false, error: 'Manual UPI Gateway is globally disabled.' });
      return;
    }
    stored.gatewayAccountId = gw.id;
    stored.gatewayPayUrl = null;
    stored.currentGatewayMchOrderNo = undefined;
  }

  if (b.description !== undefined) stored.description = String(b.description).trim() || stored.description;
  if (b.dueDate !== undefined) stored.dueDate = b.dueDate ? String(b.dueDate).trim() : undefined;
  if (b.repaymentDate !== undefined) stored.repaymentDate = b.repaymentDate ? String(b.repaymentDate).trim() : stored.repaymentDate;
  if (b.loanAmount !== undefined) {
    const n = parseFloat(String(b.loanAmount));
    stored.loanAmount = b.loanAmount === '' || b.loanAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (b.disbursedAmount !== undefined) {
    const n = parseFloat(String(b.disbursedAmount));
    stored.disbursedAmount = b.disbursedAmount === '' || b.disbursedAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (b.loanTerm !== undefined) stored.loanTerm = b.loanTerm ? String(b.loanTerm).trim() : undefined;
  if (b.interestAmount !== undefined) {
    const n = parseFloat(String(b.interestAmount));
    stored.interestAmount = b.interestAmount === '' || b.interestAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (b.overdueFeeAmount !== undefined) {
    const n = parseFloat(String(b.overdueFeeAmount));
    stored.overdueFeeAmount = b.overdueFeeAmount === '' || b.overdueFeeAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (b.loanOrderNumber !== undefined) stored.loanOrderNumber = b.loanOrderNumber ? String(b.loanOrderNumber).trim() : undefined;
  if (b.externalReference !== undefined) stored.externalReference = b.externalReference ? String(b.externalReference).trim() : undefined;
  if (b.panNumber !== undefined) stored.panNumber = b.panNumber ? String(b.panNumber).trim().toUpperCase() : undefined;
  if (b.bankAccount !== undefined) stored.bankAccount = b.bankAccount ? String(b.bankAccount).trim() : undefined;
  if (b.executiveName !== undefined) stored.executiveName = b.executiveName ? String(b.executiveName).trim() : undefined;
  if (b.allowPartialPayment !== undefined) stored.allowPartialPayment = Boolean(b.allowPartialPayment);
  if (b.minPartialAmount !== undefined) {
    const minP = parseFloat(String(b.minPartialAmount));
    stored.minPartialAmount = Number.isFinite(minP) && minP > 0 ? Math.min(stored.amount, minP) : undefined;
  }
  if (typeof b.dpdWaived === 'boolean') stored.dpdWaived = b.dpdWaived;
  if (b.dpdOverrideDays !== undefined) {
    const d = Number(b.dpdOverrideDays);
    stored.dpdOverrideDays = Number.isFinite(d) && d >= 0 ? d : undefined;
  }

  stored.updatedAt = nowIso;
  Database.savePaymentLinks(links);

  req.crmLogSummary = `Updated link ${stored.token}`;
  res.json({
    success: true,
    link: serializeLinkForCrm(stored, req, false),
  });
});

// 7. POST /api/v1/crm/links/:refOrToken/toggle - Enable or Disable Link
externalCrmV1Router.post('/links/:refOrToken/toggle', requireCrmScope('links:toggle'), (req: CrmApiRequest, res: Response): void => {
  const found = resolveLinkByRefOrToken(req.params.refOrToken);
  if (!found) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const links = Database.getPaymentLinks();
  const stored = links.find((l) => l.id === found.id)!;
  const nextState = typeof req.body?.isEnabled === 'boolean' ? req.body.isEnabled : !stored.isEnabled;
  stored.isEnabled = nextState;
  stored.updatedAt = new Date().toISOString();
  Database.savePaymentLinks(links);

  req.crmLogSummary = `${nextState ? 'Enabled' : 'Disabled'} link ${stored.token}`;
  res.json({
    success: true,
    isEnabled: stored.isEnabled,
    status: stored.status,
    link: serializeLinkForCrm(stored, req, false),
  });
});

// 8. POST /api/v1/crm/links/:refOrToken/reactivate - Extend Expiry / Reset Status
externalCrmV1Router.post('/links/:refOrToken/reactivate', requireCrmScope('links:toggle'), (req: CrmApiRequest, res: Response): void => {
  const found = resolveLinkByRefOrToken(req.params.refOrToken);
  if (!found) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const links = Database.getPaymentLinks();
  const stored = links.find((l) => l.id === found.id)!;
  const { expiresInHours, extendHours, resetStatus, resetStatusTo, reason } = req.body || {};
  const addHours = Math.max(1, Math.min(8760, Number(expiresInHours ?? extendHours) || 72));
  const nowIso = new Date().toISOString();
  const prevStatus: PaymentStatus = stored.status;

  stored.expiresAt = new Date(Date.now() + addHours * 3600 * 1000).toISOString();
  stored.isEnabled = true;

  const hasResetTarget = resetStatusTo === 'CREATED' || resetStatusTo === 'PENDING';
  const targetResetStatus: 'CREATED' | 'PENDING' = resetStatusTo === 'PENDING' ? 'PENDING' : 'CREATED';
  const shouldReset = Boolean(resetStatus) || hasResetTarget;

  if (shouldReset) {
    if (
      stored.status === 'PARTIALLY_PAID' &&
      (stored.paidAmount || 0) > 0 &&
      (stored.remainingAmount ?? stored.amount) > 0 &&
      !resetStatus
    ) {
      stored.status = 'PARTIALLY_PAID';
    } else {
      stored.status = targetResetStatus;
      stored.paidAmount = 0;
      stored.remainingAmount = stored.amount;
      stored.installments = [];
    }
    stored.paidAt = null;
    stored.gatewayPayUrl = null;
    stored.gatewayOrderNo = null;
    stored.activePayAmount = undefined;
    stored.activeFallbackGatewayId = undefined;
    stored.manualSubmission = undefined;
  } else if (stored.status === 'EXPIRED' || stored.status === 'FAILED') {
    stored.status = (stored.paidAmount || 0) > 0 ? 'PARTIALLY_PAID' : 'CREATED';
    stored.gatewayPayUrl = null;
    stored.activeFallbackGatewayId = undefined;
  }

  stored.updatedAt = nowIso;
  Database.savePaymentLinks(links);

  const history = Database.getPaymentStatusHistory();
  history.unshift({
    id: 'psh_' + crypto.randomBytes(6).toString('hex'),
    paymentLinkId: stored.id,
    previousStatus: prevStatus,
    newStatus: stored.status,
    source: 'ADMIN_OVERRIDE',
    reason: String(reason || '').trim() || `Reactivated via CRM API (${req.crmConnector!.name}) +${addHours}h`,
    actor: `crm:${req.crmConnector!.name}`,
    createdAt: nowIso,
  });
  Database.savePaymentStatusHistory(history);

  req.crmLogSummary = `Reactivated ${stored.token} (+${addHours}h, ${prevStatus} -> ${stored.status})`;
  res.json({
    success: true,
    link: serializeLinkForCrm(stored, req, false),
  });
});

// 9. POST /api/v1/crm/links/:refOrToken/whatsapp - Send Link via Connected WhatsApp Web CRM
externalCrmV1Router.post('/links/:refOrToken/whatsapp', requireCrmScope('whatsapp:send'), async (req: CrmApiRequest, res: Response): Promise<void> => {
  const found = resolveLinkByRefOrToken(req.params.refOrToken);
  if (!found) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const serialized = serializeLinkForCrm(found, req, false);
  const phone = String(req.body?.phone || serialized.customer.mobile || '').trim();
  if (!phone) {
    res.status(400).json({ success: false, error: 'Customer mobile number is missing.' });
    return;
  }

  const customMsg = String(req.body?.message || '').trim();
  const body = customMsg
    ? customMsg
        .replace(/\{\{\s*paymentUrl\s*\}\}/gi, serialized.paymentUrl)
        .replace(/\{\{\s*shortUrl\s*\}\}/gi, serialized.shortUrl)
        .replace(/\{\{\s*amount\s*\}\}/gi, serialized.amountFormatted)
        .replace(/\{\{\s*customerName\s*\}\}/gi, serialized.customer.name)
    : `Dear ${serialized.customer.name}, please complete your ${serialized.brand.name} payment of Rs ${serialized.amountFormatted}${
        serialized.loanOrderNumber ? ` (Loan #${serialized.loanOrderNumber})` : ''
      } via this verified link: ${serialized.shortUrl}`;

  const result = await WhatsAppManager.sendTextMessage({
    accountId: req.body?.accountId ? String(req.body.accountId) : undefined,
    phone,
    body,
    customerId: serialized.customer.id,
    customerName: serialized.customer.name,
    linkToken: serialized.token,
    templateUsed: 'crm_api_trigger',
    adminUsername: `crm:${req.crmConnector!.name}`,
  });

  if (!result.success) {
    req.crmLogSummary = `WhatsApp send failed for ${serialized.token}: ${result.error}`;
    res.status(400).json({ success: false, error: result.error || 'WhatsApp dispatch failed.' });
    return;
  }

  req.crmLogSummary = `Sent WhatsApp for ${serialized.token} to ${phone}`;
  res.json({
    success: true,
    messageId: result.message?.id,
    sentTo: phone,
    paymentUrl: serialized.paymentUrl,
    shortUrl: serialized.shortUrl,
  });
});
