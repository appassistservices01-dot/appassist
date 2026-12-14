import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { Database } from '../db/database.js';
import { AlertEventKey, CrmApiConnector, CrmApiScope } from '../types.js';
import { AlertService } from '../services/AlertService.js';
import { CrmWebhookService } from '../services/CrmWebhookService.js';

export const crmAdminRouter = Router();

const VALID_SCOPES: CrmApiScope[] = [
  'links:create',
  'links:read',
  'links:update',
  'links:toggle',
  'whatsapp:send',
];

const VALID_EVENTS: AlertEventKey[] = [
  'link_created',
  'proof_submitted',
  'partial_payment',
  'payment_approved',
  'payment_rejected',
  'settlement_closed',
];

function generateApiKey(): {
  plaintext: string;
  keyPrefix: string;
  keyMasked: string;
  keyHash: string;
} {
  const randomPart = crypto.randomBytes(24).toString('hex');
  const plaintext = `aps_live_${randomPart}`;
  const keyPrefix = plaintext.slice(0, 14);
  const keyMasked = `${keyPrefix}••••••••${plaintext.slice(-4)}`;
  const keyHash = crypto.createHash('sha256').update(plaintext).digest('hex');
  return { plaintext, keyPrefix, keyMasked, keyHash };
}

function generateWebhookSecret(): {
  plaintext: string;
  masked: string;
} {
  const plaintext = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const masked = `${plaintext.slice(0, 10)}••••••••${plaintext.slice(-4)}`;
  return { plaintext, masked };
}

function sanitizeConnector(c: CrmApiConnector) {
  return {
    id: c.id,
    name: c.name,
    crmType: c.crmType,
    keyPrefix: c.keyPrefix,
    keyMasked: c.keyMasked,
    scopes: c.scopes || [],
    defaultBrandId: c.defaultBrandId || '',
    defaultGatewayAccountId: c.defaultGatewayAccountId || '',
    webhookUrl: c.webhookUrl || '',
    hasWebhookSecret: Boolean(c.webhookSecret),
    webhookSecretMasked:
      c.webhookSecretMasked ||
      (c.webhookSecret ? `${c.webhookSecret.slice(0, 10)}••••••••${c.webhookSecret.slice(-4)}` : ''),
    webhookEvents: c.webhookEvents || [],
    allowedOrigins: c.allowedOrigins || [],
    isActive: c.isActive,
    requestCount: c.requestCount || 0,
    lastUsedAt: c.lastUsedAt,
    lastWebhookAt: c.lastWebhookAt,
    lastWebhookStatus: c.lastWebhookStatus,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function sanitizeScopes(input: unknown): CrmApiScope[] {
  if (!Array.isArray(input) || input.length === 0) {
    return ['links:create', 'links:read', 'links:update', 'links:toggle', 'whatsapp:send'];
  }
  const filtered = input.filter((s): s is CrmApiScope => VALID_SCOPES.includes(s as CrmApiScope));
  return filtered.length > 0 ? filtered : ['links:create', 'links:read'];
}

function sanitizeEvents(input: unknown): AlertEventKey[] {
  if (!Array.isArray(input)) {
    return [
      'link_created',
      'proof_submitted',
      'partial_payment',
      'payment_approved',
      'payment_rejected',
      'settlement_closed',
    ];
  }
  return input.filter((e): e is AlertEventKey => VALID_EVENTS.includes(e as AlertEventKey));
}

function normalizeAllowedOrigins(input: unknown): { valid: boolean; origins: string[]; error?: string } {
  if (!input) return { valid: true, origins: [] };
  const rawList = Array.isArray(input)
    ? input.map((s) => String(s))
    : String(input)
        .split(/[\n,]+/)
        .map((s) => s.trim());
  const cleaned = rawList.map((s) => s.trim()).filter(Boolean);
  const origins: string[] = [];
  for (const item of cleaned) {
    try {
      const u = new URL(item);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { valid: false, origins: [], error: `Origin "${item}" must start with http:// or https://` };
      }
      origins.push(u.origin);
    } catch {
      return { valid: false, origins: [], error: `Invalid origin URL "${item}".` };
    }
  }
  return { valid: true, origins: Array.from(new Set(origins)) };
}

// GET /api/crm-integrations
crmAdminRouter.get('/', requireAuth('admin'), (_req: AuthenticatedRequest, res: Response): void => {
  const connectors = Database.getCrmConnectors().map(sanitizeConnector);
  const webhookLogs = Database.getCrmWebhookLogs().slice(0, 50);
  const apiLogs = Database.getCrmApiLogs().slice(0, 50);
  const brands = Database.getBrands()
    .filter((b) => b.isActive)
    .map((b) => ({ id: b.id, name: b.name, slug: b.slug }));
  const gateways = Database.getGatewayAccounts()
    .filter((g) => g.isActive)
    .map((g) => ({ id: g.id, name: g.name, adapter: g.adapter, isSandbox: g.isSandbox }));

  res.json({
    success: true,
    connectors,
    webhookLogs,
    apiLogs,
    brands,
    gateways,
  });
});

// POST /api/crm-integrations
crmAdminRouter.post('/', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const {
    name,
    crmType = 'loanpulse',
    scopes,
    defaultBrandId,
    defaultGatewayAccountId,
    webhookUrl,
    webhookEvents,
    allowedOrigins,
    isActive = true,
  } = req.body || {};

  const cleanName = String(name || '').trim();
  if (!cleanName) {
    res.status(400).json({ success: false, error: 'Connector name is required.' });
    return;
  }

  let cleanWebhookUrl = '';
  if (webhookUrl && String(webhookUrl).trim()) {
    const check = AlertService.validateWebhookUrl(String(webhookUrl));
    if (!check.valid) {
      res.status(400).json({ success: false, error: check.error || 'Invalid webhook URL.' });
      return;
    }
    cleanWebhookUrl = check.normalized || '';
  }

  const originCheck = normalizeAllowedOrigins(allowedOrigins);
  if (!originCheck.valid) {
    res.status(400).json({ success: false, error: originCheck.error });
    return;
  }

  if (defaultBrandId && !Database.getBrands().some((b) => b.id === defaultBrandId && b.isActive)) {
    res.status(400).json({ success: false, error: 'Selected default brand is missing or inactive.' });
    return;
  }

  if (
    defaultGatewayAccountId &&
    !Database.getGatewayAccounts().some((g) => g.id === defaultGatewayAccountId && g.isActive)
  ) {
    res.status(400).json({ success: false, error: 'Selected default gateway is missing or inactive.' });
    return;
  }

  const generatedKey = generateApiKey();
  const generatedSecret = generateWebhookSecret();
  const now = new Date().toISOString();

  const connector: CrmApiConnector = {
    id: 'crm_' + crypto.randomBytes(6).toString('hex'),
    name: cleanName,
    crmType: crmType === 'custom' ? 'custom' : 'loanpulse',
    keyPrefix: generatedKey.keyPrefix,
    keyMasked: generatedKey.keyMasked,
    keyHash: generatedKey.keyHash,
    scopes: sanitizeScopes(scopes),
    defaultBrandId: defaultBrandId ? String(defaultBrandId) : undefined,
    defaultGatewayAccountId: defaultGatewayAccountId ? String(defaultGatewayAccountId) : undefined,
    webhookUrl: cleanWebhookUrl || undefined,
    webhookSecret: generatedSecret.plaintext,
    webhookSecretMasked: generatedSecret.masked,
    webhookEvents: sanitizeEvents(webhookEvents),
    allowedOrigins: originCheck.origins,
    isActive: Boolean(isActive),
    requestCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const list = Database.getCrmConnectors();
  list.unshift(connector);
  Database.saveCrmConnectors(list);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'CRM_CONNECTOR_CREATED',
    entityType: 'CRM_INTEGRATION',
    entityId: connector.id,
    details: `Created CRM API connector "${connector.name}" (${connector.crmType})`,
  });

  res.status(201).json({
    success: true,
    connector: sanitizeConnector(connector),
    plaintextApiKey: generatedKey.plaintext,
    plaintextWebhookSecret: generatedSecret.plaintext,
  });
});

// PUT /api/crm-integrations/:id
crmAdminRouter.put('/:id', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getCrmConnectors();
  const connector = list.find((c) => c.id === req.params.id);
  if (!connector) {
    res.status(404).json({ success: false, error: 'CRM connector not found.' });
    return;
  }

  const {
    name,
    crmType,
    scopes,
    defaultBrandId,
    defaultGatewayAccountId,
    webhookUrl,
    webhookEvents,
    allowedOrigins,
    isActive,
  } = req.body || {};

  if (name !== undefined) {
    const cleanName = String(name).trim();
    if (!cleanName) {
      res.status(400).json({ success: false, error: 'Connector name cannot be empty.' });
      return;
    }
    connector.name = cleanName;
  }

  if (crmType === 'loanpulse' || crmType === 'custom') {
    connector.crmType = crmType;
  }

  if (scopes !== undefined) {
    connector.scopes = sanitizeScopes(scopes);
  }

  if (defaultBrandId !== undefined) {
    if (defaultBrandId && !Database.getBrands().some((b) => b.id === defaultBrandId && b.isActive)) {
      res.status(400).json({ success: false, error: 'Selected default brand is missing or inactive.' });
      return;
    }
    connector.defaultBrandId = defaultBrandId ? String(defaultBrandId) : undefined;
  }

  if (defaultGatewayAccountId !== undefined) {
    if (
      defaultGatewayAccountId &&
      !Database.getGatewayAccounts().some((g) => g.id === defaultGatewayAccountId && g.isActive)
    ) {
      res.status(400).json({ success: false, error: 'Selected default gateway is missing or inactive.' });
      return;
    }
    connector.defaultGatewayAccountId = defaultGatewayAccountId ? String(defaultGatewayAccountId) : undefined;
  }

  if (webhookUrl !== undefined) {
    const rawUrl = String(webhookUrl || '').trim();
    if (!rawUrl) {
      connector.webhookUrl = undefined;
    } else {
      const check = AlertService.validateWebhookUrl(rawUrl);
      if (!check.valid) {
        res.status(400).json({ success: false, error: check.error || 'Invalid webhook URL.' });
        return;
      }
      connector.webhookUrl = check.normalized;
    }
  }

  if (webhookEvents !== undefined) {
    connector.webhookEvents = sanitizeEvents(webhookEvents);
  }

  if (allowedOrigins !== undefined) {
    const originCheck = normalizeAllowedOrigins(allowedOrigins);
    if (!originCheck.valid) {
      res.status(400).json({ success: false, error: originCheck.error });
      return;
    }
    connector.allowedOrigins = originCheck.origins;
  }

  if (typeof isActive === 'boolean') {
    connector.isActive = isActive;
  }

  connector.updatedAt = new Date().toISOString();
  Database.saveCrmConnectors(list);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'CRM_CONNECTOR_UPDATED',
    entityType: 'CRM_INTEGRATION',
    entityId: connector.id,
    details: `Updated CRM connector "${connector.name}" (Active: ${connector.isActive})`,
  });

  res.json({
    success: true,
    connector: sanitizeConnector(connector),
  });
});

// POST /api/crm-integrations/:id/rotate-key
crmAdminRouter.post('/:id/rotate-key', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getCrmConnectors();
  const connector = list.find((c) => c.id === req.params.id);
  if (!connector) {
    res.status(404).json({ success: false, error: 'CRM connector not found.' });
    return;
  }

  const generated = generateApiKey();
  connector.keyPrefix = generated.keyPrefix;
  connector.keyMasked = generated.keyMasked;
  connector.keyHash = generated.keyHash;
  connector.updatedAt = new Date().toISOString();
  Database.saveCrmConnectors(list);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'CRM_API_KEY_ROTATED',
    entityType: 'CRM_INTEGRATION',
    entityId: connector.id,
    details: `Rotated API key for CRM connector "${connector.name}"`,
  });

  res.json({
    success: true,
    connector: sanitizeConnector(connector),
    plaintextApiKey: generated.plaintext,
  });
});

// POST /api/crm-integrations/:id/rotate-webhook-secret
crmAdminRouter.post('/:id/rotate-webhook-secret', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getCrmConnectors();
  const connector = list.find((c) => c.id === req.params.id);
  if (!connector) {
    res.status(404).json({ success: false, error: 'CRM connector not found.' });
    return;
  }

  const generated = generateWebhookSecret();
  connector.webhookSecret = generated.plaintext;
  connector.webhookSecretMasked = generated.masked;
  connector.updatedAt = new Date().toISOString();
  Database.saveCrmConnectors(list);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'CRM_WEBHOOK_SECRET_ROTATED',
    entityType: 'CRM_INTEGRATION',
    entityId: connector.id,
    details: `Rotated webhook signing secret for CRM connector "${connector.name}"`,
  });

  res.json({
    success: true,
    connector: sanitizeConnector(connector),
    plaintextWebhookSecret: generated.plaintext,
  });
});

// POST /api/crm-integrations/:id/test-webhook
crmAdminRouter.post('/:id/test-webhook', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const result = await CrmWebhookService.sendTestWebhook(req.params.id);
  res.status(result.success ? 200 : 400).json(result);
});

// DELETE /api/crm-integrations/:id
crmAdminRouter.delete('/:id', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getCrmConnectors();
  const target = list.find((c) => c.id === req.params.id);
  if (!target) {
    res.status(404).json({ success: false, error: 'CRM connector not found.' });
    return;
  }

  const remaining = list.filter((c) => c.id !== req.params.id);
  Database.saveCrmConnectors(remaining);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'CRM_CONNECTOR_DELETED',
    entityType: 'CRM_INTEGRATION',
    entityId: target.id,
    details: `Deleted CRM connector "${target.name}"`,
  });

  res.json({ success: true });
});
