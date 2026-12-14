import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { Database } from '../db/database.js';
import { WhatsAppManager } from '../services/WhatsAppManager.js';
import { FeatureService } from '../services/FeatureService.js';
import { DpdService } from '../services/DpdService.js';
import { RiskService } from '../services/RiskService.js';

export const whatsappRouter = Router();

// GET /api/whatsapp/accounts
whatsappRouter.get('/accounts', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  const raw = Database.getWaAccounts();
  const accounts = raw.map((a) => WhatsAppManager.enrichAccount(a));
  const recommended = WhatsAppManager.pickRecommendedAccount(raw);
  res.json({
    success: true,
    enabled: FeatureService.getFeatureFlags().whatsappWebCrmEnabled,
    accounts,
    recommendedAccountId: recommended?.id || null,
  });
});

// POST /api/whatsapp/accounts
whatsappRouter.post('/accounts', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const { label, dailyLimit, cooldownSeconds, burstLimitCount, burstCooldownMinutes, isDefault } = req.body || {};
  if (!label || !String(label).trim()) {
    res.status(400).json({ success: false, error: 'Account label is required.' });
    return;
  }

  const acc = WhatsAppManager.createAccount({
    label: String(label),
    dailyLimit,
    cooldownSeconds,
    burstLimitCount,
    burstCooldownMinutes,
    isDefault,
  });

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'WHATSAPP_ACCOUNT_ADDED',
    entityType: 'SYSTEM',
    entityId: acc.id,
    details: `Added WhatsApp CRM sender "${acc.label}" (Daily Limit: ${acc.dailyLimit})`,
  });

  res.status(201).json({ success: true, account: WhatsAppManager.enrichAccount(acc) });
});

// PUT /api/whatsapp/accounts/:id
whatsappRouter.put('/accounts/:id', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const accounts = Database.getWaAccounts();
  const acc = accounts.find((a) => a.id === req.params.id);
  if (!acc) {
    res.status(404).json({ success: false, error: 'WhatsApp account not found.' });
    return;
  }

  const { label, dailyLimit, cooldownSeconds, burstLimitCount, burstCooldownMinutes, isDefault } = req.body || {};
  if (label !== undefined && String(label).trim()) acc.label = String(label).trim();
  if (dailyLimit !== undefined) acc.dailyLimit = Math.max(10, Math.min(2000, Number(dailyLimit) || acc.dailyLimit));
  if (cooldownSeconds !== undefined) acc.cooldownSeconds = Math.max(0, Math.min(600, Number(cooldownSeconds) || 0));
  if (burstLimitCount !== undefined) acc.burstLimitCount = Math.max(1, Math.min(100, Number(burstLimitCount) || acc.burstLimitCount));
  if (burstCooldownMinutes !== undefined) {
    acc.burstCooldownMinutes = Math.max(0, Math.min(120, Number(burstCooldownMinutes) || 0));
  }
  if (isDefault === true) {
    accounts.forEach((a) => {
      a.isDefault = a.id === acc.id;
    });
  }
  acc.updatedAt = new Date().toISOString();
  Database.saveWaAccounts(accounts);

  res.json({ success: true, account: WhatsAppManager.enrichAccount(acc) });
});

// POST /api/whatsapp/accounts/:id/pair
whatsappRouter.post('/accounts/:id/pair', requireAuth(['admin', 'operator']), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { pairingPhone } = req.body || {};
  const result = await WhatsAppManager.startPairing(req.params.id, {
    pairingPhone: pairingPhone ? String(pairingPhone) : undefined,
  });
  if (!result.success) {
    res.status(400).json(result);
    return;
  }
  const acc = Database.getWaAccounts().find((a) => a.id === req.params.id);
  res.json({
    success: true,
    pairingCode: result.pairingCode,
    account: acc ? WhatsAppManager.enrichAccount(acc) : undefined,
  });
});

// POST /api/whatsapp/accounts/:id/disconnect
whatsappRouter.post('/accounts/:id/disconnect', requireAuth(['admin', 'operator']), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const clearAuth = Boolean(req.body?.clearAuth);
  await WhatsAppManager.disconnectAccount(req.params.id, clearAuth);
  const acc = Database.getWaAccounts().find((a) => a.id === req.params.id);
  res.json({ success: true, account: acc ? WhatsAppManager.enrichAccount(acc) : undefined });
});

// DELETE /api/whatsapp/accounts/:id
whatsappRouter.delete('/accounts/:id', requireAuth(['admin', 'operator']), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const deleted = await WhatsAppManager.deleteAccount(req.params.id);
  if (!deleted) {
    res.status(404).json({ success: false, error: 'WhatsApp account not found.' });
    return;
  }
  res.json({ success: true });
});

// GET /api/whatsapp/inbox - Unified WhatsApp Business CRM Inbox + Customer 360 context
whatsappRouter.get('/inbox', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const { accountId, phone } = req.query;
  let messages = Database.getWaMessages();

  if (accountId && typeof accountId === 'string' && accountId !== 'ALL') {
    messages = messages.filter((m) => m.waAccountId === accountId || m.isInternalNote);
  }
  if (phone && typeof phone === 'string' && phone.trim()) {
    const clean = phone.replace(/\D/g, '').slice(-10);
    messages = messages.filter((m) => m.remotePhone.includes(clean || phone.trim()));
  }

  const threadsMeta = Database.getWaThreadsMeta();
  const customers = Database.getCustomers();
  const allLinks = Database.getPaymentLinks();
  const brands = Database.getBrands();
  const admins = Database.getAdmins();
  const settings = Database.getSystemSettings();
  const baseHost = (settings.siteUrl || '').replace(/\/+$/, '');

  const threadMap = new Map<string, any>();

  for (const m of messages) {
    const phoneKey = m.remotePhone.slice(-10) || m.remotePhone;
    const existing = threadMap.get(phoneKey);
    if (!existing) {
      const meta = threadsMeta[phoneKey] || {
        threadKey: phoneKey,
        status: 'open',
        labels: [],
        unreadCount: 0,
        starred: false,
        updatedAt: m.timestamp,
      };
      const matchedCustomer =
        (m.customerId ? customers.find((c) => c.id === m.customerId) : undefined) ||
        customers.find((c) => c.mobile.replace(/\D/g, '').slice(-10) === phoneKey && phoneKey.length >= 8);

      const custLinks = matchedCustomer
        ? allLinks
            .filter((l) => l.customerId === matchedCustomer.id)
            .slice(0, 6)
            .map((l) => {
              const b = brands.find((br) => br.id === l.brandId);
              const dpdInfo = DpdService.calculateForLink(l);
              const riskAssessment = RiskService.assessPaymentLink(l, matchedCustomer, customers, allLinks);
              return {
                id: l.id,
                token: l.token,
                shortCode: l.shortCode,
                status: l.status,
                linkType: l.linkType || 'standard',
                amount: l.amount,
                amountFormatted: l.amountFormatted,
                remainingAmount: l.remainingAmount ?? l.amount,
                brandName: b?.name || 'Brand',
                brandSlug: b?.slug || 'pay',
                loanOrderNumber: l.loanOrderNumber || l.merchantOrderNo,
                publicPath: `/${b?.slug || 'pay'}/pay/${l.token}`,
                shortPath: `/s/${l.shortCode || l.token}`,
                shortFullUrl: `${baseHost}/s/${l.shortCode || l.token}`,
                dpdDays: dpdInfo.dpdDays,
                lateFeeAmount: dpdInfo.lateFeeAmount,
                riskLevel: riskAssessment.level,
                createdAt: l.createdAt,
              };
            })
        : [];

      const hasPendingPayment = custLinks.some((l) =>
        ['CREATED', 'PENDING', 'PARTIALLY_PAID', 'REVIEW_REQUIRED'].includes(l.status)
      );

      threadMap.set(phoneKey, {
        threadKey: phoneKey,
        remotePhone: m.remotePhone,
        remoteName: matchedCustomer?.fullName || m.remoteName || m.remotePhone,
        lastMessage: m.isInternalNote ? `[Note] ${m.body}` : m.body,
        lastDirection: m.direction,
        lastTimestamp: m.timestamp,
        waAccountId: m.waAccountId === 'internal' ? '' : m.waAccountId,
        waAccountLabel: m.waAccountId === 'internal' ? 'Internal CRM' : m.waAccountLabel,
        messageCount: 1,
        customerId: matchedCustomer?.id || m.customerId,
        meta,
        hasPendingPayment,
        customer: matchedCustomer
          ? {
              id: matchedCustomer.id,
              fullName: matchedCustomer.fullName,
              mobile: matchedCustomer.mobile,
              email: matchedCustomer.email,
              panNumber: matchedCustomer.panNumber,
              executiveName: matchedCustomer.executiveName,
            }
          : null,
        paymentLinks: custLinks,
      });
    } else {
      existing.messageCount++;
      if (existing.waAccountLabel === 'Internal CRM' && m.waAccountId !== 'internal') {
        existing.waAccountId = m.waAccountId;
        existing.waAccountLabel = m.waAccountLabel;
      }
    }
  }

  const threads = Array.from(threadMap.values()).sort((a, b) => {
    if (Boolean(a.meta?.starred) !== Boolean(b.meta?.starred)) {
      return a.meta?.starred ? -1 : 1;
    }
    return new Date(b.lastTimestamp).getTime() - new Date(a.lastTimestamp).getTime();
  });

  res.json({
    success: true,
    messages: messages.slice(0, 600),
    threads,
    teamMembers: admins
      .filter((a) => a.isActive)
      .map((a) => ({ id: a.id, name: a.name || a.username, username: a.username, role: a.role })),
    autoReplyMasterEnabled: Database.getWaAutoReplyMasterEnabled(),
  });
});

// PATCH /api/whatsapp/threads/:threadKey - Update thread CRM metadata (status, labels, PTP, assignee, starred, read)
whatsappRouter.patch('/threads/:threadKey', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const threadKey = req.params.threadKey.replace(/\D/g, '').slice(-10) || req.params.threadKey;
  const {
    status,
    labels,
    starred,
    assignedAdminId,
    ptpDate,
    ptpAmount,
    ptpNote,
    markRead,
  } = req.body || {};

  const patch: Record<string, any> = {};
  if (status && ['open', 'resolved', 'pending_payment'].includes(status)) patch.status = status;
  if (Array.isArray(labels)) patch.labels = labels.map((l: any) => String(l).trim()).filter(Boolean).slice(0, 12);
  if (typeof starred === 'boolean') patch.starred = starred;
  if (assignedAdminId !== undefined) {
    if (!assignedAdminId) {
      patch.assignedAdminId = undefined;
      patch.assignedAdminName = undefined;
    } else {
      const adm = Database.getAdmins().find((a) => a.id === assignedAdminId);
      patch.assignedAdminId = assignedAdminId;
      patch.assignedAdminName = adm?.name || adm?.username || 'Executive';
    }
  }
  if (ptpDate !== undefined) patch.ptpDate = ptpDate ? String(ptpDate) : undefined;
  if (ptpAmount !== undefined) patch.ptpAmount = ptpAmount === '' || ptpAmount === null ? undefined : Number(ptpAmount) || 0;
  if (ptpNote !== undefined) patch.ptpNote = ptpNote ? String(ptpNote).slice(0, 300) : undefined;
  if (markRead) {
    patch.unreadCount = 0;
    patch.lastReadAt = new Date().toISOString();
  }

  const updated = Database.upsertWaThreadMeta(threadKey, patch);
  res.json({ success: true, meta: updated });
});

// POST /api/whatsapp/send
whatsappRouter.post('/send', requireAuth(['operator', 'link_creator']), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const {
    accountId,
    phone,
    body,
    customerId,
    customerName,
    linkToken,
    templateUsed,
    isInternalNote,
    mediaDataUrl,
    mediaType,
    fileName,
  } = req.body || {};

  if (!phone || (!body && !mediaDataUrl)) {
    res.status(400).json({ success: false, error: 'Recipient phone number and message text or attachment are required.' });
    return;
  }

  const result = await WhatsAppManager.sendTextMessage({
    accountId: accountId ? String(accountId) : undefined,
    phone: String(phone),
    body: body ? String(body) : '',
    customerId: customerId ? String(customerId) : undefined,
    customerName: customerName ? String(customerName) : undefined,
    linkToken: linkToken ? String(linkToken) : undefined,
    templateUsed: templateUsed ? String(templateUsed) : undefined,
    adminUsername: req.adminUser!.username,
    isInternalNote: Boolean(isInternalNote),
    mediaDataUrl: mediaDataUrl ? String(mediaDataUrl) : undefined,
    mediaType: mediaType === 'document' ? 'document' : mediaType === 'image' ? 'image' : undefined,
    fileName: fileName ? String(fileName) : undefined,
  });

  if (!result.success) {
    res.status(400).json(result);
    return;
  }

  const accounts = Database.getWaAccounts().map((a) => WhatsAppManager.enrichAccount(a));
  res.json({
    success: true,
    message: result.message,
    accounts,
  });
});

// ==============================================================
// QUICK REPLIES (/shortcut) CRUD
// ==============================================================

whatsappRouter.get('/quick-replies', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({ success: true, quickReplies: Database.getWaQuickReplies() });
});

whatsappRouter.post('/quick-replies', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const { shortcut, title, category = 'payment', body } = req.body || {};
  const cleanShortcut = String(shortcut || '').trim();
  const normalizedShortcut = cleanShortcut.startsWith('/') ? cleanShortcut : `/${cleanShortcut}`;
  if (!cleanShortcut || !title || !body) {
    res.status(400).json({ success: false, error: 'Shortcut, title, and message body are required.' });
    return;
  }
  const now = new Date().toISOString();
  const list = Database.getWaQuickReplies();
  const item = {
    id: 'wqr_' + crypto.randomBytes(4).toString('hex'),
    shortcut: normalizedShortcut.toLowerCase().replace(/\s+/g, ''),
    title: String(title).trim(),
    category: ['payment', 'followup', 'settlement', 'noc', 'support'].includes(category) ? category : 'payment',
    body: String(body).trim(),
    createdAt: now,
    updatedAt: now,
  } as any;
  list.unshift(item);
  Database.saveWaQuickReplies(list);
  res.status(201).json({ success: true, quickReply: item, quickReplies: list });
});

whatsappRouter.put('/quick-replies/:id', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getWaQuickReplies();
  const idx = list.findIndex((q) => q.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ success: false, error: 'Quick reply not found.' });
    return;
  }
  const { shortcut, title, category, body } = req.body || {};
  if (shortcut) {
    const clean = String(shortcut).trim().toLowerCase().replace(/\s+/g, '');
    list[idx].shortcut = clean.startsWith('/') ? clean : `/${clean}`;
  }
  if (title) list[idx].title = String(title).trim();
  if (category) list[idx].category = category;
  if (body) list[idx].body = String(body).trim();
  list[idx].updatedAt = new Date().toISOString();
  Database.saveWaQuickReplies(list);
  res.json({ success: true, quickReplies: list });
});

whatsappRouter.delete('/quick-replies/:id', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getWaQuickReplies().filter((q) => q.id !== req.params.id);
  Database.saveWaQuickReplies(list);
  res.json({ success: true, quickReplies: list });
});

// ==============================================================
// SMART AUTO-RESPONDER & KEYWORD BOT
// ==============================================================

whatsappRouter.get('/auto-rules', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({
    success: true,
    masterEnabled: Database.getWaAutoReplyMasterEnabled(),
    rules: Database.getWaAutoRules().map(({ recentContacts: _rc, ...rest }) => rest),
  });
});

whatsappRouter.put('/auto-rules/master', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const enabled = Boolean(req.body?.enabled);
  Database.setWaAutoReplyMasterEnabled(enabled);
  res.json({ success: true, masterEnabled: enabled });
});

whatsappRouter.post('/auto-rules', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const { name, triggerType = 'keyword', keywords = [], matchMode = 'contains', replyTemplate, attachActivePaymentLink = true, cooldownMinutes = 15 } = req.body || {};
  if (!name || !replyTemplate) {
    res.status(400).json({ success: false, error: 'Rule name and reply text are required.' });
    return;
  }
  const list = Database.getWaAutoRules();
  const rule = {
    id: 'war_' + crypto.randomBytes(4).toString('hex'),
    name: String(name).trim(),
    enabled: true,
    triggerType: ['first_message', 'keyword', 'payment_query'].includes(triggerType) ? triggerType : 'keyword',
    keywords: Array.isArray(keywords)
      ? keywords.map((k: any) => String(k).trim()).filter(Boolean)
      : String(keywords || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
    matchMode: matchMode === 'exact' ? 'exact' : 'contains',
    replyTemplate: String(replyTemplate).trim(),
    attachActivePaymentLink: Boolean(attachActivePaymentLink),
    cooldownMinutes: Math.max(1, Math.min(1440, Number(cooldownMinutes) || 15)),
    hitCount: 0,
    recentContacts: {},
  } as any;
  list.unshift(rule);
  Database.saveWaAutoRules(list);
  res.status(201).json({ success: true, rules: list.map(({ recentContacts: _rc, ...r }) => r) });
});

whatsappRouter.put('/auto-rules/:id', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getWaAutoRules();
  const rule = list.find((r) => r.id === req.params.id);
  if (!rule) {
    res.status(404).json({ success: false, error: 'Auto-reply rule not found.' });
    return;
  }
  const { name, enabled, triggerType, keywords, matchMode, replyTemplate, attachActivePaymentLink, cooldownMinutes } = req.body || {};
  if (name !== undefined) rule.name = String(name).trim();
  if (typeof enabled === 'boolean') rule.enabled = enabled;
  if (triggerType) rule.triggerType = triggerType;
  if (keywords !== undefined) {
    rule.keywords = Array.isArray(keywords)
      ? keywords.map((k: any) => String(k).trim()).filter(Boolean)
      : String(keywords).split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (matchMode) rule.matchMode = matchMode === 'exact' ? 'exact' : 'contains';
  if (replyTemplate !== undefined) rule.replyTemplate = String(replyTemplate).trim();
  if (typeof attachActivePaymentLink === 'boolean') rule.attachActivePaymentLink = attachActivePaymentLink;
  if (cooldownMinutes !== undefined) rule.cooldownMinutes = Math.max(1, Math.min(1440, Number(cooldownMinutes) || 15));
  Database.saveWaAutoRules(list);
  res.json({ success: true, rules: list.map(({ recentContacts: _rc, ...r }) => r) });
});

whatsappRouter.delete('/auto-rules/:id', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const list = Database.getWaAutoRules().filter((r) => r.id !== req.params.id);
  Database.saveWaAutoRules(list);
  res.json({ success: true, rules: list.map(({ recentContacts: _rc, ...r }) => r) });
});

// ==============================================================
// MULTI-SENDER BROADCAST CAMPAIGNS
// ==============================================================

whatsappRouter.get('/campaigns', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({ success: true, campaigns: Database.getWaCampaigns() });
});

whatsappRouter.post('/campaigns/start', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const { name, accountId, autoRotatePool = true, delaySeconds = 4, targets } = req.body || {};
  if (!Array.isArray(targets) || targets.length === 0) {
    res.status(400).json({ success: false, error: 'At least 1 target recipient is required.' });
    return;
  }
  const cleanTargets = targets
    .filter((t: any) => t?.phone && t?.body)
    .slice(0, 500)
    .map((t: any) => ({
      phone: String(t.phone),
      customerId: t.customerId ? String(t.customerId) : undefined,
      customerName: t.customerName ? String(t.customerName) : undefined,
      linkToken: t.linkToken ? String(t.linkToken) : undefined,
      body: String(t.body),
    }));

  if (cleanTargets.length === 0) {
    res.status(400).json({ success: false, error: 'No valid phone/message targets found.' });
    return;
  }

  const campaign = WhatsAppManager.startBroadcastCampaign({
    name: name ? String(name) : 'Recovery Follow-Up Campaign',
    createdBy: req.adminUser!.username,
    accountId: accountId ? String(accountId) : undefined,
    autoRotatePool: Boolean(autoRotatePool),
    delaySeconds: Number(delaySeconds) || 4,
    targets: cleanTargets,
  });

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'WHATSAPP_CAMPAIGN_STARTED',
    entityType: 'SYSTEM',
    entityId: campaign.id,
    details: `Started WhatsApp campaign "${campaign.name}" (${campaign.totalTargets} recipients, rotate=${campaign.autoRotatePool})`,
  });

  res.status(201).json({ success: true, campaign });
});

whatsappRouter.post('/campaigns/:id/stop', requireAuth(['admin', 'operator']), (req: AuthenticatedRequest, res: Response): void => {
  const ok = WhatsAppManager.stopCampaign(req.params.id);
  if (!ok) {
    res.status(404).json({ success: false, error: 'Campaign not found.' });
    return;
  }
  res.json({ success: true, campaigns: Database.getWaCampaigns() });
});
