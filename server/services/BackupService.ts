import fs from 'node:fs';
import path from 'path';
import crypto from 'node:crypto';
import { Database, DEFAULT_HOME_PAGE_CONFIG } from '../db/database.js';
import { BackupSnapshotMeta } from '../types.js';
import { FeatureService } from './FeatureService.js';

const BACKUPS_DIR = path.resolve(process.cwd(), 'data', 'scheduled_backups');
const ENC_FORMAT = 'APPASSIST_ENC_V1';

interface EncryptedPayload {
  format: string;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export class BackupService {
  private static schedulerStarted = false;

  private static ensureDir(): void {
    if (!fs.existsSync(BACKUPS_DIR)) {
      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    }
  }

  public static resolveSafeBackupPath(filename: string): string | null {
    const base = path.basename(filename);
    if (!base || base.includes('..') || (!base.endsWith('.json') && !base.endsWith('.json.enc'))) {
      return null;
    }
    this.ensureDir();
    const resolved = path.resolve(BACKUPS_DIR, base);
    if (!resolved.startsWith(BACKUPS_DIR + path.sep)) {
      return null;
    }
    return resolved;
  }

  private static encryptJson(jsonStr: string, passphrase: string): string {
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(passphrase, salt, 32);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(jsonStr, 'utf-8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    const envelope: EncryptedPayload = {
      format: ENC_FORMAT,
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      ciphertext: encrypted.toString('base64'),
    };
    return JSON.stringify(envelope, null, 2);
  }

  private static decryptJson(rawContent: string, passphrase: string): string {
    const parsed = JSON.parse(rawContent) as EncryptedPayload;
    if (!parsed || parsed.format !== ENC_FORMAT || !parsed.salt || !parsed.iv || !parsed.tag || !parsed.ciphertext) {
      throw new Error('Invalid encrypted backup envelope.');
    }
    const salt = Buffer.from(parsed.salt, 'hex');
    const iv = Buffer.from(parsed.iv, 'hex');
    const tag = Buffer.from(parsed.tag, 'hex');
    const key = crypto.scryptSync(passphrase, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  }

  public static buildFullBackupPayload(): Record<string, any> {
    const settings = Database.getSystemSettings();
    const links = Database.getPaymentLinks();
    const customers = Database.getCustomers();
    const brands = Database.getBrands();
    const templates = Database.getTemplates();
    const templateVersions = Database.getTemplateVersions();
    const gateways = Database.getGatewayAccounts();
    const noticeTemplates = Database.getNoticeTemplates();

    const bundleLinks = links.map((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      const brand = brands.find((b) => b.id === l.brandId);
      const gw = gateways.find((g) => g.id === l.gatewayAccountId);
      return {
        ...l,
        brandName: brand?.name || '',
        brandSlug: brand?.slug || '',
        gatewayName: gw?.name || '',
        gatewayAdapter: gw?.adapter || 'eaglepay',
        customer: cust ? { ...cust } : undefined,
      };
    });

    return {
      exportVersion: 3,
      exportedAt: new Date().toISOString(),
      sourceSiteName: settings.siteName || 'AppAssistServices',
      totalLinks: bundleLinks.length,
      totalCustomers: customers.length,
      totalBrands: brands.length,
      totalGateways: gateways.length,
      brands,
      brandTemplates: templates,
      templateVersions,
      gatewayAccounts: gateways,
      noticeTemplates,
      homePageConfig: settings.homePageConfig || DEFAULT_HOME_PAGE_CONFIG,
      siteDefaults: {
        siteName: settings.siteName,
        defaultCurrency: settings.defaultCurrency,
        defaultExpiryHours: settings.defaultExpiryHours,
        defaultOgTitle: settings.defaultOgTitle,
        defaultOgDescription: settings.defaultOgDescription,
        defaultOgImageUrl: settings.defaultOgImageUrl,
        featureFlags: FeatureService.getFeatureFlags(),
        alertsConfig: FeatureService.getAlertsConfig(),
        executiveConfig: FeatureService.getExecutiveConfig(),
        dpdConfig: FeatureService.getDpdConfig(),
        languageConfig: FeatureService.getLanguageConfig(),
        nocDesignerConfig: FeatureService.getNocDesignerConfig(),
        customDomains: FeatureService.getCustomDomains(),
        autoApproveBankUtrMatch: settings.autoApproveBankUtrMatch ?? true,
      },
      customers,
      links: bundleLinks,
    };
  }

  public static createSnapshot(opts: {
    trigger: 'scheduled' | 'manual';
    passphrase?: string;
    encrypt?: boolean;
  }): BackupSnapshotMeta {
    this.ensureDir();
    const backupConfig = FeatureService.getBackupConfig();
    const passphrase = opts.passphrase?.trim() || '';
    const shouldEncrypt = Boolean((opts.encrypt ?? backupConfig.encryptBackups) && passphrase.length >= 4);

    const payload = this.buildFullBackupPayload();
    const jsonStr = JSON.stringify(payload, null, 2);
    const content = shouldEncrypt ? this.encryptJson(jsonStr, passphrase) : jsonStr;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const id = 'bkp_' + crypto.randomBytes(4).toString('hex');
    const filename = `snapshot-${opts.trigger}-${stamp}-${id.slice(-4)}.json${shouldEncrypt ? '.enc' : ''}`;
    const targetPath = path.resolve(BACKUPS_DIR, filename);

    fs.writeFileSync(targetPath, content, 'utf-8');
    const stat = fs.statSync(targetPath);

    const meta: BackupSnapshotMeta = {
      id,
      filename,
      createdAt: new Date().toISOString(),
      sizeBytes: stat.size,
      encrypted: shouldEncrypt,
      linksCount: payload.totalLinks || 0,
      customersCount: payload.totalCustomers || 0,
      trigger: opts.trigger,
    };

    const existing = Database.getScheduledBackups().filter((b) =>
      fs.existsSync(path.resolve(BACKUPS_DIR, path.basename(b.filename)))
    );
    const nextList = [meta, ...existing];

    const retention = Math.max(1, Math.min(90, Number(backupConfig.retentionCount) || 14));
    const kept = nextList.slice(0, retention);
    const pruned = nextList.slice(retention);
    for (const old of pruned) {
      const oldPath = this.resolveSafeBackupPath(old.filename);
      if (oldPath && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {}
      }
    }

    Database.saveScheduledBackups(kept);

    if (opts.trigger === 'scheduled') {
      const settings = Database.getSystemSettings();
      settings.backupConfig = {
        ...FeatureService.getBackupConfig(),
        lastScheduledBackupAt: meta.createdAt,
      };
      Database.saveSystemSettings(settings);
    }

    return meta;
  }

  public static listSnapshots(): BackupSnapshotMeta[] {
    this.ensureDir();
    const saved = Database.getScheduledBackups();
    const valid = saved.filter((b) => {
      const p = this.resolveSafeBackupPath(b.filename);
      return Boolean(p && fs.existsSync(p));
    });
    if (valid.length !== saved.length) {
      Database.saveScheduledBackups(valid);
    }
    return valid;
  }

  public static deleteSnapshot(filename: string): boolean {
    const safePath = this.resolveSafeBackupPath(filename);
    if (!safePath || !fs.existsSync(safePath)) return false;
    fs.unlinkSync(safePath);
    const next = Database.getScheduledBackups().filter((b) => b.filename !== path.basename(filename));
    Database.saveScheduledBackups(next);
    return true;
  }

  public static restoreSnapshot(
    filename: string,
    passphrase?: string
  ): { success: boolean; restoredLinks: number; restoredCustomers: number; restoredBrands: number; error?: string } {
    const safePath = this.resolveSafeBackupPath(filename);
    if (!safePath || !fs.existsSync(safePath)) {
      return { success: false, restoredLinks: 0, restoredCustomers: 0, restoredBrands: 0, error: 'Snapshot file not found.' };
    }

    try {
      const raw = fs.readFileSync(safePath, 'utf-8');
      let jsonStr = raw;
      if (filename.endsWith('.enc') || raw.includes(`"${ENC_FORMAT}"`)) {
        if (!passphrase || passphrase.trim().length < 4) {
          return {
            success: false,
            restoredLinks: 0,
            restoredCustomers: 0,
            restoredBrands: 0,
            error: 'This snapshot is encrypted. Enter the decryption passphrase to restore.',
          };
        }
        jsonStr = this.decryptJson(raw, passphrase.trim());
      }

      const data = JSON.parse(jsonStr);
      if (!data || (!Array.isArray(data.links) && !Array.isArray(data.brands))) {
        return {
          success: false,
          restoredLinks: 0,
          restoredCustomers: 0,
          restoredBrands: 0,
          error: 'Invalid backup snapshot structure.',
        };
      }

      if (Array.isArray(data.brands) && data.brands.length > 0) Database.saveBrands(data.brands);
      if (Array.isArray(data.brandTemplates) && data.brandTemplates.length > 0) Database.saveTemplates(data.brandTemplates);
      if (Array.isArray(data.templateVersions) && data.templateVersions.length > 0) {
        Database.saveTemplateVersions(data.templateVersions);
      }
      if (Array.isArray(data.gatewayAccounts) && data.gatewayAccounts.length > 0) {
        Database.saveGatewayAccounts(data.gatewayAccounts);
      }
      if (Array.isArray(data.noticeTemplates) && data.noticeTemplates.length > 0) {
        Database.saveNoticeTemplates(data.noticeTemplates);
      }
      if (Array.isArray(data.customers)) {
        Database.saveCustomers(data.customers);
      }
      if (Array.isArray(data.links)) {
        const cleanLinks = data.links.map((l: any) => {
          const { customer: _c, brandName: _bn, brandSlug: _bs, gatewayName: _gn, gatewayAdapter: _ga, ...rest } = l;
          return rest;
        });
        Database.savePaymentLinks(cleanLinks);
      }

      const settings = Database.getSystemSettings();
      if (data.homePageConfig) settings.homePageConfig = data.homePageConfig;
      if (data.siteDefaults) {
        if (data.siteDefaults.featureFlags) settings.featureFlags = { ...FeatureService.getFeatureFlags(), ...data.siteDefaults.featureFlags };
        if (data.siteDefaults.alertsConfig) settings.alertsConfig = data.siteDefaults.alertsConfig;
        if (data.siteDefaults.executiveConfig) settings.executiveConfig = data.siteDefaults.executiveConfig;
        if (data.siteDefaults.dpdConfig) settings.dpdConfig = data.siteDefaults.dpdConfig;
        if (data.siteDefaults.languageConfig) settings.languageConfig = data.siteDefaults.languageConfig;
        if (data.siteDefaults.nocDesignerConfig) settings.nocDesignerConfig = data.siteDefaults.nocDesignerConfig;
        if (data.siteDefaults.customDomains) settings.customDomains = data.siteDefaults.customDomains;
      }
      Database.saveSystemSettings(settings);

      return {
        success: true,
        restoredLinks: Array.isArray(data.links) ? data.links.length : 0,
        restoredCustomers: Array.isArray(data.customers) ? data.customers.length : 0,
        restoredBrands: Array.isArray(data.brands) ? data.brands.length : 0,
      };
    } catch (err: any) {
      return {
        success: false,
        restoredLinks: 0,
        restoredCustomers: 0,
        restoredBrands: 0,
        error: err?.message?.includes('Unsupported state')
          ? 'Incorrect decryption passphrase.'
          : err?.message || 'Failed to restore snapshot.',
      };
    }
  }

  public static runDueScheduledBackup(): void {
    try {
      const flags = FeatureService.getFeatureFlags();
      if (!flags.autoBackupsEnabled) return;

      const config = FeatureService.getBackupConfig();
      if (config.autoSchedule === 'off') return;

      const intervalHours =
        config.autoSchedule === 'every_6h' ? 6 : config.autoSchedule === 'every_12h' ? 12 : 24;
      const lastMs = config.lastScheduledBackupAt ? new Date(config.lastScheduledBackupAt).getTime() : 0;
      if (!lastMs || Date.now() - lastMs >= intervalHours * 3600 * 1000) {
        const meta = this.createSnapshot({ trigger: 'scheduled', encrypt: false });
        console.log(`[BackupService] Scheduled backup created: ${meta.filename}`);
      }
    } catch (err) {
      console.error('[BackupService] Scheduled backup check error:', err);
    }
  }

  public static startScheduler(): void {
    if (this.schedulerStarted) return;
    this.schedulerStarted = true;
    setTimeout(() => this.runDueScheduledBackup(), 5000);
    setInterval(() => this.runDueScheduledBackup(), 15 * 60 * 1000);
  }
}
