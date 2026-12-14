import express, { Router, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'path';
import crypto from 'crypto';
import JSZip from 'jszip';
import { Database, DEFAULT_HOME_PAGE_CONFIG } from '../db/database.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { SystemUpdateService } from '../services/SystemUpdateService.js';
import {
  DEFAULT_ALERTS_CONFIG,
  DEFAULT_BACKUP_CONFIG,
  DEFAULT_DPD_CONFIG,
  DEFAULT_EXECUTIVE_CONFIG,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_LANGUAGE_CONFIG,
  DEFAULT_NOC_DESIGNER_CONFIG,
  DEFAULT_TELEGRAM_CONFIG,
  FeatureService,
} from '../services/FeatureService.js';
import { AlertService } from '../services/AlertService.js';
import { BankAlertParser } from '../services/BankAlertParser.js';
import { TelegramBotService } from '../services/TelegramBotService.js';
import { BackupService } from '../services/BackupService.js';

export const systemRouter = Router();

const zipRawParser = express.raw({
  type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
  limit: '60mb',
});

// GET /api/system/settings - Get global system configuration (Telegram token masked)
systemRouter.get('/settings', requireAuth('admin'), (_req: AuthenticatedRequest, res: Response): void => {
  const settings = Database.getSystemSettings();
  res.json({
    success: true,
    settings: {
      ...settings,
      featureFlags: FeatureService.getFeatureFlags(),
      alertsConfig: FeatureService.getAlertsConfig(),
      executiveConfig: FeatureService.getExecutiveConfig(),
      dpdConfig: FeatureService.getDpdConfig(),
      languageConfig: FeatureService.getLanguageConfig(),
      nocDesignerConfig: FeatureService.getNocDesignerConfig(),
      customDomains: FeatureService.getCustomDomains(),
      telegramConfig: FeatureService.getTelegramConfig(false),
      backupConfig: FeatureService.getBackupConfig(),
      autoApproveBankUtrMatch: settings.autoApproveBankUtrMatch ?? true,
    },
  });
});

// PUT /api/system/settings - Update global system configuration
systemRouter.put('/settings', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const current = Database.getSystemSettings();
  const updates = req.body || {};

  // SSRF validation on custom alerts webhookUrl
  if (updates.alertsConfig && updates.alertsConfig.webhookUrl !== undefined) {
    const check = AlertService.validateWebhookUrl(String(updates.alertsConfig.webhookUrl || ''));
    if (!check.valid) {
      res.status(400).json({ success: false, error: check.error || 'Invalid webhook URL.' });
      return;
    }
    updates.alertsConfig = {
      ...updates.alertsConfig,
      webhookUrl: check.normalized || '',
    };
  }

  const currentAlerts = FeatureService.getAlertsConfig();
  const updatedAlerts = updates.alertsConfig
    ? {
        webhookUrl: updates.alertsConfig.webhookUrl ?? currentAlerts.webhookUrl,
        whatsappCountryCode: updates.alertsConfig.whatsappCountryCode ?? currentAlerts.whatsappCountryCode,
        events: {
          ...currentAlerts.events,
          ...(updates.alertsConfig.events || {}),
        },
        templates: {
          ...currentAlerts.templates,
          ...(updates.alertsConfig.templates || {}),
        },
      }
    : currentAlerts;

  const currentExec = FeatureService.getExecutiveConfig();
  const updatedExec = updates.executiveConfig
    ? {
        defaultCommissionPercent:
          updates.executiveConfig.defaultCommissionPercent !== undefined
            ? Number(updates.executiveConfig.defaultCommissionPercent) || 0
            : currentExec.defaultCommissionPercent,
        defaultMonthlyTarget:
          updates.executiveConfig.defaultMonthlyTarget !== undefined
            ? Number(updates.executiveConfig.defaultMonthlyTarget) || 0
            : currentExec.defaultMonthlyTarget,
        defaultDailyTarget:
          updates.executiveConfig.defaultDailyTarget !== undefined
            ? Number(updates.executiveConfig.defaultDailyTarget) || 0
            : currentExec.defaultDailyTarget,
        defaultWeeklyLinksTarget:
          updates.executiveConfig.defaultWeeklyLinksTarget !== undefined
            ? Number(updates.executiveConfig.defaultWeeklyLinksTarget) || 0
            : currentExec.defaultWeeklyLinksTarget,
        minRecoveryPercent:
          updates.executiveConfig.minRecoveryPercent !== undefined
            ? Number(updates.executiveConfig.minRecoveryPercent) || 0
            : currentExec.minRecoveryPercent,
        pressureAlertThresholdPercent:
          updates.executiveConfig.pressureAlertThresholdPercent !== undefined
            ? Number(updates.executiveConfig.pressureAlertThresholdPercent) || 0
            : currentExec.pressureAlertThresholdPercent,
        executiveOverrides: {
          ...currentExec.executiveOverrides,
          ...(updates.executiveConfig.executiveOverrides || {}),
        },
      }
    : currentExec;

  const currentTelegram = FeatureService.getTelegramConfig(true);
  let updatedTelegram = currentTelegram;
  if (updates.telegramConfig) {
    const incomingToken = updates.telegramConfig.botToken;
    const keepExistingToken =
      incomingToken === undefined ||
      incomingToken === '' ||
      String(incomingToken).includes('••••');
    updatedTelegram = {
      ...DEFAULT_TELEGRAM_CONFIG,
      ...currentTelegram,
      ...updates.telegramConfig,
      botToken: keepExistingToken ? currentTelegram.botToken : String(incomingToken).trim(),
      chatIds: Array.isArray(updates.telegramConfig.chatIds)
        ? updates.telegramConfig.chatIds.map((c: any) => String(c).trim()).filter(Boolean)
        : currentTelegram.chatIds,
      events: {
        ...DEFAULT_TELEGRAM_CONFIG.events,
        ...currentTelegram.events,
        ...(updates.telegramConfig.events || {}),
      },
    };
  }

  const updatedSettings = {
    ...current,
    ...updates,
    homePageConfig: updates.homePageConfig
      ? {
          ...DEFAULT_HOME_PAGE_CONFIG,
          ...(current.homePageConfig || {}),
          ...updates.homePageConfig,
        }
      : current.homePageConfig || { ...DEFAULT_HOME_PAGE_CONFIG },
    featureFlags: updates.featureFlags
      ? {
          ...DEFAULT_FEATURE_FLAGS,
          ...(current.featureFlags || {}),
          ...updates.featureFlags,
        }
      : current.featureFlags || { ...DEFAULT_FEATURE_FLAGS },
    alertsConfig: updatedAlerts,
    executiveConfig: updatedExec,
    dpdConfig: updates.dpdConfig
      ? {
          ...DEFAULT_DPD_CONFIG,
          ...(current.dpdConfig || {}),
          ...updates.dpdConfig,
        }
      : current.dpdConfig || { ...DEFAULT_DPD_CONFIG },
    languageConfig: updates.languageConfig
      ? {
          ...DEFAULT_LANGUAGE_CONFIG,
          ...(current.languageConfig || {}),
          ...updates.languageConfig,
        }
      : current.languageConfig || { ...DEFAULT_LANGUAGE_CONFIG },
    nocDesignerConfig: updates.nocDesignerConfig
      ? {
          ...DEFAULT_NOC_DESIGNER_CONFIG,
          ...(current.nocDesignerConfig || {}),
          ...updates.nocDesignerConfig,
        }
      : current.nocDesignerConfig || { ...DEFAULT_NOC_DESIGNER_CONFIG },
    customDomains: Array.isArray(updates.customDomains)
      ? updates.customDomains
      : current.customDomains || [],
    telegramConfig: updatedTelegram,
    backupConfig: updates.backupConfig
      ? {
          ...DEFAULT_BACKUP_CONFIG,
          ...(current.backupConfig || {}),
          ...updates.backupConfig,
        }
      : current.backupConfig || { ...DEFAULT_BACKUP_CONFIG },
    autoApproveBankUtrMatch:
      updates.autoApproveBankUtrMatch !== undefined
        ? Boolean(updates.autoApproveBankUtrMatch)
        : current.autoApproveBankUtrMatch ?? true,
    retentionAuditLogsDays: Number(updates.retentionAuditLogsDays) || current.retentionAuditLogsDays || 60,
    retentionCustomersDays: Number(updates.retentionCustomersDays) || current.retentionCustomersDays || 60,
    retentionPaymentLinksDays: Number(updates.retentionPaymentLinksDays) || current.retentionPaymentLinksDays || 90,
    defaultExpiryHours: Number(updates.defaultExpiryHours) || current.defaultExpiryHours || 72,
    reconciliationCronIntervalMinutes: Number(updates.reconciliationCronIntervalMinutes) || current.reconciliationCronIntervalMinutes || 15,
  };

  Database.saveSystemSettings(updatedSettings);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_SETTINGS_UPDATED',
    entityType: 'SYSTEM',
    details: 'Global system configuration, feature flags, and automation policies updated',
  });

  res.json({
    success: true,
    message: 'System settings saved successfully.',
    settings: {
      ...updatedSettings,
      telegramConfig: FeatureService.getTelegramConfig(false),
    },
  });
});

// GET /api/system/features - Get 100% Admin ON/OFF feature switches
systemRouter.get('/features', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({
    success: true,
    featureFlags: FeatureService.getFeatureFlags(),
  });
});

// PATCH /api/system/features - Toggle one or more feature switches ON/OFF
systemRouter.patch('/features', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const settings = Database.getSystemSettings();
  const current = FeatureService.getFeatureFlags();
  const rawBody = req.body || {};
  const incoming =
    rawBody.featureFlags && typeof rawBody.featureFlags === 'object' ? rawBody.featureFlags : rawBody;

  const nextFlags = { ...DEFAULT_FEATURE_FLAGS, ...current };
  const changed: string[] = [];
  (Object.keys(DEFAULT_FEATURE_FLAGS) as Array<keyof typeof DEFAULT_FEATURE_FLAGS>).forEach((key) => {
    if (typeof incoming[key] === 'boolean' && incoming[key] !== nextFlags[key]) {
      nextFlags[key] = incoming[key];
      changed.push(`${key}=${incoming[key] ? 'ON' : 'OFF'}`);
    }
  });

  settings.featureFlags = nextFlags;
  Database.saveSystemSettings(settings);

  if (changed.length > 0) {
    Database.appendAuditLog({
      adminId: req.adminUser!.id,
      adminUsername: req.adminUser!.username,
      action: 'FEATURE_FLAGS_UPDATED',
      entityType: 'SYSTEM',
      details: `Updated feature controls: ${changed.join(', ')}`,
    });
  }

  res.json({ success: true, featureFlags: nextFlags });
});

// GET /api/system/alerts/logs
systemRouter.get('/alerts/logs', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({
    success: true,
    logs: Database.getAlertLogs(),
    alertsConfig: FeatureService.getAlertsConfig(),
  });
});

// DELETE /api/system/alerts/logs
systemRouter.delete('/alerts/logs', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  Database.saveAlertLogs([]);
  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'ALERT_LOGS_CLEARED',
    entityType: 'SYSTEM',
    details: 'Cleared WhatsApp/SMS/Webhook alert dispatch logs',
  });
  res.json({ success: true });
});

// POST /api/system/alerts/test
systemRouter.post('/alerts/test', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { event = 'link_created', linkId } = req.body || {};
  const links = Database.getPaymentLinks();
  const link = (linkId ? links.find((l) => l.id === linkId || l.token === linkId) : links[0]) || links[0];
  if (!link) {
    res.status(400).json({ success: false, error: 'Create at least one payment link first to test alerts.' });
    return;
  }
  const host = req.get('host') || 'localhost:3000';
  const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  const entry = await AlertService.dispatchEvent(event, link, {
    paidNow: link.amount,
    utr: link.gatewayOrderNo || '412345678901',
    originUrl: `${protocol}://${host}`,
  });
  if (!entry) {
    res.status(400).json({ success: false, error: 'Alerts automation or selected event trigger is currently turned OFF.' });
    return;
  }
  res.json({ success: true, entry });
});

// POST /api/system/alerts/manual-log - Record manual WhatsApp/SMS/Copy send from Alerts Hub
systemRouter.post('/alerts/manual-log', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const { event = 'payment_reminder', mode = 'manual_whatsapp', linkId, message } = req.body || {};
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    res.status(400).json({ success: false, error: 'Message text is required to record alert log.' });
    return;
  }
  const link = linkId ? Database.getPaymentLinks().find((l) => l.id === linkId || l.token === linkId) : undefined;
  const customer = link ? Database.getCustomers().find((c) => c.id === link.customerId) : undefined;
  const alertsConfig = FeatureService.getAlertsConfig();
  const whatsappUrl = customer?.mobile
    ? AlertService.buildWhatsappUrl(customer.mobile, cleanMsg, alertsConfig.whatsappCountryCode || '91')
    : undefined;

  const entry = Database.appendAlertLog({
    event,
    mode: mode === 'manual_sms' || mode === 'manual_copy' ? mode : 'manual_whatsapp',
    linkId: link?.id,
    token: link?.token,
    customerName: customer?.fullName || 'Customer',
    customerMobile: customer?.mobile,
    amountFormatted: link ? String(link.remainingAmount ?? link.amountFormatted) : undefined,
    message: cleanMsg,
    whatsappUrl,
    webhookDispatched: false,
  });

  res.status(201).json({ success: true, entry });
});

// GET /api/system/bank-utr-sync/logs
systemRouter.get('/bank-utr-sync/logs', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({
    success: true,
    logs: Database.getBankAlertSyncLogs(),
  });
});

// POST /api/system/bank-utr-sync
systemRouter.post('/bank-utr-sync', requireAuth('operator'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { rawText, autoApprove } = req.body || {};
    const lines = String(rawText || '')
      .split(/\r?\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      res.status(400).json({ success: false, error: 'Please paste one or more bank/UPI SMS or email alert lines.' });
      return;
    }

    const result = await BankAlertParser.parseAndMatchBatch(lines, 'admin_batch', {
      autoApprove: autoApprove !== undefined ? Boolean(autoApprove) : undefined,
      actor: req.adminUser!.username,
    });

    Database.appendAuditLog({
      adminId: req.adminUser!.id,
      adminUsername: req.adminUser!.username,
      action: 'BANK_UTR_BATCH_SYNC',
      entityType: 'SYSTEM',
      details: `Processed ${result.summary.total} bank alert(s): ${result.summary.autoApproved} auto-approved, ${result.summary.matchedReview} matched review`,
    });

    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || 'Bank UTR batch sync failed.' });
  }
});

// ==============================================================
// TELEGRAM ADMIN BOT SETUP & TESTING
// ==============================================================

systemRouter.post('/telegram/test', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { botToken, chatIds, sendSampleMessage } = req.body || {};
  const tokenToUse = botToken && !String(botToken).includes('••••') ? String(botToken) : undefined;
  const verify = await TelegramBotService.testBot(tokenToUse);
  if (!verify.success) {
    res.status(400).json(verify);
    return;
  }

  let messageResult: { sentCount: number; errors: string[] } | undefined;
  if (sendSampleMessage) {
    messageResult = await TelegramBotService.sendMessageToAllChats(
      `<b>🔔 AppAssistServices Connected</b>\nTelegram Admin Bot <b>@${verify.bot?.username}</b> is online and ready to receive loan recovery & proof alerts.`,
      {
        tokenOverride: tokenToUse,
        chatIdsOverride: Array.isArray(chatIds) ? chatIds : undefined,
      }
    );
  }

  res.json({ success: true, bot: verify.bot, messageResult });
});

systemRouter.post('/telegram/fetch-chats', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { botToken } = req.body || {};
  const tokenToUse = botToken && !String(botToken).includes('••••') ? String(botToken) : undefined;
  const result = await TelegramBotService.fetchRecentChats(tokenToUse);
  if (!result.success) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

systemRouter.post('/telegram/set-webhook', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const host = req.get('host') || 'localhost:3000';
  const proto = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  const publicUrl = String(req.body?.publicBaseUrl || `${proto}://${host}`);
  const result = await TelegramBotService.setWebhook(publicUrl);
  if (!result.success) {
    res.status(400).json(result);
    return;
  }
  res.json({ success: true, webhookUrl: `${publicUrl.replace(/\/+$/, '')}/webhooks/telegram` });
});

// ==============================================================
// SCHEDULED ENCRYPTED JSON BACKUPS & RESTORE
// ==============================================================

systemRouter.get('/backups', requireAuth('admin'), (_req: AuthenticatedRequest, res: Response): void => {
  res.json({
    success: true,
    backups: BackupService.listSnapshots(),
    backupConfig: FeatureService.getBackupConfig(),
  });
});

systemRouter.post('/backups/create', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const { passphrase, encrypt } = req.body || {};
  if (encrypt && (!passphrase || String(passphrase).trim().length < 4)) {
    res.status(400).json({ success: false, error: 'Encryption passphrase must be at least 4 characters.' });
    return;
  }
  const meta = BackupService.createSnapshot({
    trigger: 'manual',
    passphrase: passphrase ? String(passphrase) : undefined,
    encrypt: Boolean(encrypt),
  });
  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'BACKUP_SNAPSHOT_CREATED',
    entityType: 'SYSTEM',
    details: `Created ${meta.encrypted ? 'encrypted ' : ''}backup snapshot ${meta.filename} (${meta.linksCount} links)`,
  });
  res.status(201).json({ success: true, backup: meta, backups: BackupService.listSnapshots() });
});

systemRouter.get('/backups/:filename/download', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const safePath = BackupService.resolveSafeBackupPath(req.params.filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ success: false, error: 'Backup file not found.' });
    return;
  }
  const safeName = path.basename(safePath);
  res.setHeader('Content-Type', safeName.endsWith('.enc') ? 'application/octet-stream' : 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.sendFile(safePath);
});

systemRouter.post('/backups/:filename/restore', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const { passphrase } = req.body || {};
  const result = BackupService.restoreSnapshot(req.params.filename, passphrase ? String(passphrase) : undefined);
  if (!result.success) {
    res.status(400).json(result);
    return;
  }
  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'BACKUP_SNAPSHOT_RESTORED',
    entityType: 'SYSTEM',
    details: `Restored backup ${path.basename(req.params.filename)}: ${result.restoredLinks} links, ${result.restoredCustomers} customers, ${result.restoredBrands} brands`,
  });
  res.json(result);
});

systemRouter.delete('/backups/:filename', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const ok = BackupService.deleteSnapshot(req.params.filename);
  if (!ok) {
    res.status(404).json({ success: false, error: 'Backup snapshot not found.' });
    return;
  }
  res.json({ success: true, backups: BackupService.listSnapshots() });
});

// GET /api/system/health
systemRouter.get('/health', (req: Request, res: Response): void => {
  const settings = Database.getSystemSettings();
  const accounts = Database.getGatewayAccounts();
  const updateState = SystemUpdateService.getUpdateState();

  res.json({
    status: 'HEALTHY',
    version: updateState.currentVersion || '1.0.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: 'CONNECTED',
    maintenanceMode: settings.maintenanceMode,
    configuredGateways: accounts.length,
    phpCpanelPackageReady: true,
  });
});

// ==============================================================
// SYSTEM SELF-UPDATE VIA STANDARD ZIP PACKAGE
// ==============================================================

// GET /api/system/update/status
systemRouter.get('/update/status', requireAuth('admin'), async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  const state = SystemUpdateService.getUpdateState();
  const backups = await SystemUpdateService.listBackups();
  const spec = SystemUpdateService.getStandardSpec();

  res.json({
    success: true,
    state,
    backups,
    spec,
    environment: process.env.NODE_ENV || 'development',
    hasBuiltDist: fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html')),
  });
});

// GET /api/system/update/manifest-template
systemRouter.get('/update/manifest-template', requireAuth('admin'), (_req: AuthenticatedRequest, res: Response): void => {
  const spec = SystemUpdateService.getStandardSpec();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="update-manifest.json"');
  res.send(JSON.stringify(spec.sampleManifest, null, 2));
});

// GET /api/system/update/export-code?mode=starter|full&includeDist=true|false&includeData=true|false
systemRouter.get('/update/export-code', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const mode = req.query.mode === 'full' ? 'full' : 'starter';
    const includeDist = req.query.includeDist === 'true';
    const includeData = req.query.includeData === 'true';

    const { buffer, fileCount, filename } = await SystemUpdateService.exportCodeZip({
      mode,
      includeDist,
      includeData,
    });

    Database.appendAuditLog({
      adminId: req.adminUser!.id,
      adminUsername: req.adminUser!.username,
      action: 'SYSTEM_CODE_EXPORTED',
      entityType: 'SYSTEM',
      details: `Exported ${mode === 'full' ? 'COMPLETE website' : 'starter'} source ZIP (${fileCount} files, dist=${includeDist}, data=${includeData})`,
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Export-File-Count', String(fileCount));
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (err: unknown) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to package current codebase.',
    });
  }
});

// POST /api/system/update/snapshot (Create a named manual full-codebase restore snapshot)
systemRouter.post('/update/snapshot', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { label } = req.body || {};
    const result = await SystemUpdateService.createManualSnapshot(String(label || ''), req.adminUser!.username);

    Database.appendAuditLog({
      adminId: req.adminUser!.id,
      adminUsername: req.adminUser!.username,
      action: 'SYSTEM_SNAPSHOT_CREATED',
      entityType: 'SYSTEM',
      details: `Created manual restore snapshot ${result.filename} (${result.fileCount} files)`,
    });

    res.status(201).json(result);
  } catch (err: unknown) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create restore snapshot.',
    });
  }
});

// POST /api/system/update/rebuild (Run vite build manually)
systemRouter.post('/update/rebuild', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const result = await SystemUpdateService.runProductionViteBuild();

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_FRONTEND_REBUILT',
    entityType: 'SYSTEM',
    details: `Manual vite production build ${result.success ? 'succeeded' : 'failed'}`,
  });

  if (!result.success) {
    res.status(500).json({ success: false, error: 'Production build failed.', log: result.log });
    return;
  }
  res.json({ success: true, log: result.log });
});

// POST /api/system/update/inspect (Dry-run inspection of uploaded ZIP)
systemRouter.post('/update/inspect', requireAuth('admin'), zipRawParser, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const result = await SystemUpdateService.inspectZipBuffer(buffer);
  if (!result.valid) {
    res.status(400).json({ success: false, ...result });
    return;
  }
  res.json({ success: true, inspection: result });
});

// POST /api/system/update/apply (Apply validated ZIP update safely)
systemRouter.post('/update/apply', requireAuth('admin'), zipRawParser, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const createBackup = req.query.createBackup !== 'false';
  const runBuildParam = req.query.runBuild === 'true' ? 'true' : req.query.runBuild === 'false' ? 'false' : 'auto';

  const result = await SystemUpdateService.applyUpdateZip(buffer, {
    createBackup,
    runBuild: runBuildParam,
    adminUsername: req.adminUser!.username,
  });

  if (!result.success) {
    res.status(400).json(result);
    return;
  }

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_SOFTWARE_UPDATED',
    entityType: 'SYSTEM',
    details: `Applied ZIP update v${result.version}: ${result.appliedCount} file(s) updated${result.buildRan ? `, build ${result.buildSuccess ? 'succeeded' : 'failed'}` : ''}`,
  });

  res.json(result);
});

// GET /api/system/update/backups/:filename/inspect
systemRouter.get('/update/backups/:filename/inspect', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const result = await SystemUpdateService.inspectBackupZip(req.params.filename);
  if (!result.success) {
    res.status(404).json(result);
    return;
  }
  res.json(result);
});

// GET /api/system/update/backups/:filename/download
systemRouter.get('/update/backups/:filename/download', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const safePath = SystemUpdateService.getSafeBackupPath(req.params.filename);
  if (!safePath) {
    res.status(404).json({ success: false, error: 'Snapshot file not found.' });
    return;
  }
  const safeName = path.basename(safePath);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.sendFile(safePath);
});

// DELETE /api/system/update/backups/:filename
systemRouter.delete('/update/backups/:filename', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const result = SystemUpdateService.deleteBackup(req.params.filename);
  if (!result.success) {
    res.status(404).json(result);
    return;
  }

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_BACKUP_DELETED',
    entityType: 'SYSTEM',
    details: `Deleted update snapshot ${path.basename(req.params.filename)}`,
  });

  res.json({ success: true });
});

// POST /api/system/update/backups/prune
systemRouter.post('/update/backups/prune', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const keepLatest = Math.max(0, parseInt(String(req.body?.keepLatest ?? '0'), 10) || 0);
  const { deletedCount } = await SystemUpdateService.pruneBackups(keepLatest);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_BACKUPS_PRUNED',
    entityType: 'SYSTEM',
    details: `Deleted ${deletedCount} update backup snapshot(s) (kept latest ${keepLatest})`,
  });

  res.json({ success: true, deletedCount });
});

// DELETE /api/system/update/history/:id
systemRouter.delete('/update/history/:id', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const result = SystemUpdateService.deleteHistoryEntry(req.params.id);
  if (!result.success) {
    res.status(404).json(result);
    return;
  }
  res.json(result);
});

// DELETE /api/system/update/history
systemRouter.delete('/update/history', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const result = SystemUpdateService.clearHistory();
  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_UPDATE_HISTORY_CLEARED',
    entityType: 'SYSTEM',
    details: `Cleared ${result.deletedCount} update history record(s)`,
  });
  res.json({ success: true, ...result });
});

// POST /api/system/update/rollback (Downgrade / Restore snapshot)
systemRouter.post('/update/rollback', requireAuth('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { backupFile, cleanAddedFiles = true, runBuild } = req.body || {};
  const result = await SystemUpdateService.rollbackFromBackup(String(backupFile || ''), req.adminUser!.username, {
    cleanAddedFiles: Boolean(cleanAddedFiles),
    runBuild: typeof runBuild === 'boolean' ? runBuild : undefined,
  });
  if (!result.success) {
    res.status(400).json(result);
    return;
  }

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_UPDATE_ROLLED_BACK',
    entityType: 'SYSTEM',
    details: `Downgraded/restored ${result.restoredCount} file(s)${result.removedCount ? `, removed ${result.removedCount} newer file(s)` : ''} from ${backupFile}`,
  });

  res.json(result);
});

// POST /api/system/update/restart (Graceful process exit so cloud supervisor/Railway restarts with new backend code)
systemRouter.post('/update/restart', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SYSTEM_RESTART_TRIGGERED',
    entityType: 'SYSTEM',
    details: 'Admin triggered server process restart after software update',
  });

  res.json({
    success: true,
    message: 'Server restart initiated. Reconnecting in a few seconds...',
  });

  setTimeout(() => {
    process.exit(0);
  }, 450);
});

// GET /api/system/maintenance/stats - Get storage and retention counts
systemRouter.get('/maintenance/stats', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const settings = Database.getSystemSettings();
  const auditDays = settings.retentionAuditLogsDays || 60;
  const linkDays = settings.retentionPaymentLinksDays || 90;
  const custDays = settings.retentionCustomersDays || 60;

  const now = Date.now();
  const auditCutoff = now - auditDays * 86400000;
  const linkCutoff = now - linkDays * 86400000;
  const custCutoff = now - custDays * 86400000;

  const auditLogs = Database.getAuditLogs();
  const webhookLogs = Database.getWebhookLogs();
  const links = Database.getPaymentLinks();
  const customers = Database.getCustomers();
  const txs = Database.getTransactions();

  const expiredAuditLogs = auditLogs.filter((a) => new Date(a.createdAt).getTime() < auditCutoff).length;
  const expiredWebhookLogs = webhookLogs.filter((w) => new Date(w.createdAt).getTime() < auditCutoff).length;
  const expiredLinks = links.filter((l) => new Date(l.createdAt).getTime() < linkCutoff).length;

  res.json({
    success: true,
    stats: {
      totalAuditLogs: auditLogs.length,
      expiredAuditLogs,
      totalWebhookLogs: webhookLogs.length,
      expiredWebhookLogs,
      totalPaymentLinks: links.length,
      expiredLinks,
      totalCustomers: customers.length,
      totalTransactions: txs.length,
      retentionAuditLogsDays: auditDays,
      retentionPaymentLinksDays: linkDays,
      retentionCustomersDays: custDays,
      autoPruneEnabled: settings.autoPruneEnabled ?? true,
      lastPrunedAt: settings.lastPrunedAt,
    },
  });
});

// POST /api/system/maintenance/prune - Trigger retention purge
systemRouter.post('/maintenance/prune', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const result = Database.pruneExpiredData();

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'DATA_RETENTION_MANUAL_PURGE',
    entityType: 'SYSTEM',
    details: `Pruned ${result.prunedAuditLogs} audit logs, ${result.prunedWebhookLogs} webhook logs, ${result.prunedLinks} links, ${result.prunedCustomers} inactive customers`,
  });

  res.json({
    success: true,
    message: 'Data retention cleanup completed successfully.',
    result,
  });
});

// POST /api/system/security/rotate-super-key - Rotate or update Master Super Key
systemRouter.post('/security/rotate-super-key', requireAuth('super_admin'), (req: AuthenticatedRequest, res: Response): void => {
  const { newKey } = req.body;
  const settings = Database.getSystemSettings();
  const generatedKey = newKey?.trim() || `EAGLE-SUPER-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${Date.now().toString().slice(-4)}`;

  settings.superBypassKey = generatedKey;
  Database.saveSystemSettings(settings);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'SUPER_KEY_ROTATED',
    entityType: 'SYSTEM',
    details: 'Master Super Key was rotated by Super Administrator',
  });

  res.json({
    success: true,
    superBypassKey: generatedKey,
    message: 'Master Super Key updated successfully.',
  });
});

// Helper function to recursively add files from a directory to JSZip
function addDirectoryToZip(zip: JSZip, localDir: string, zipPrefix: string) {
  if (!fs.existsSync(localDir)) return;
  const items = fs.readdirSync(localDir);

  for (const item of items) {
    const fullPath = path.join(localDir, item);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      const subZip = zip.folder(item);
      if (subZip) {
        addDirectoryToZip(subZip, fullPath, path.join(zipPrefix, item));
      }
    } else {
      const content = fs.readFileSync(fullPath);
      zip.file(item, content);
    }
  }
}

// GET /api/system/download-cpanel-bundle
systemRouter.get('/download-cpanel-bundle', async (req: Request, res: Response): Promise<void> => {
  try {
    const phpDir = path.resolve(process.cwd(), 'php-cpanel');
    const zip = new JSZip();

    // 1. Pack public items directly at the root of the ZIP so extracting directly inside public_html puts index.php, install.php, .htaccess, and assets directly where cPanel expects them!
    const publicDir = path.join(phpDir, 'public');
    if (fs.existsSync(publicDir)) {
      addDirectoryToZip(zip, publicDir, '');
    }

    // 2. Pack backend directories: config, cron, database, src
    const backendDirs = ['config', 'cron', 'database', 'src'];
    for (const bDir of backendDirs) {
      const fullBDir = path.join(phpDir, bDir);
      if (fs.existsSync(fullBDir)) {
        const subFolder = zip.folder(bDir);
        if (subFolder) {
          addDirectoryToZip(subFolder, fullBDir, bDir);
        }
      }
    }

    // 3. Add install.sh and README.md if present
    const installSh = path.join(phpDir, 'install.sh');
    if (fs.existsSync(installSh)) {
      zip.file('install.sh', fs.readFileSync(installSh));
    }
    const readme = path.join(phpDir, 'README.md');
    if (fs.existsSync(readme)) {
      zip.file('README.md', fs.readFileSync(readme));
    }

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="eaglepay-cpanel-production-package.zip"');
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ success: false, error: `Failed to create ZIP package: ${msg}` });
  }
});

// GET /api/system/download-schema-sql
systemRouter.get('/download-schema-sql', (req: Request, res: Response): void => {
  const schemaPath = path.resolve(process.cwd(), 'php-cpanel/database/schema.sql');
  if (fs.existsSync(schemaPath)) {
    res.setHeader('Content-Type', 'application/sql');
    res.setHeader('Content-Disposition', 'attachment; filename="schema.sql"');
    res.sendFile(schemaPath);
  } else {
    res.status(404).send('schema.sql not found');
  }
});

// GET /api/system/download-installer-sh
systemRouter.get('/download-installer-sh', (req: Request, res: Response): void => {
  const scriptPath = path.resolve(process.cwd(), 'php-cpanel/install.sh');
  if (fs.existsSync(scriptPath)) {
    res.setHeader('Content-Type', 'text/x-shellscript');
    res.setHeader('Content-Disposition', 'attachment; filename="install.sh"');
    res.sendFile(scriptPath);
  } else {
    res.status(404).send('install.sh not found');
  }
});
