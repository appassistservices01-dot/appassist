import fs from 'node:fs';
import path from 'path';
import crypto from 'node:crypto';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  WASocket,
} from '@whiskeysockets/baileys';
import { Database } from '../db/database.js';
import {
  WhatsAppAccount,
  WhatsAppCampaignRecord,
  WhatsAppCampaignTargetResult,
} from '../types.js';
import { FeatureService } from './FeatureService.js';

const SESSIONS_ROOT = path.resolve(process.cwd(), 'data', 'wa_sessions');
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;

export interface WaAccountHealth {
  sentLast24h: number;
  dailyLimit: number;
  remainingToday: number;
  cooldownRemainingSec: number;
  canSendNow: boolean;
  blockReason?: string;
}

export class WhatsAppManager {
  private static sockets = new Map<string, WASocket>();
  private static pairingLocks = new Set<string>();
  private static activeCampaignStops = new Set<string>();

  private static ensureSessionsRoot(): void {
    if (!fs.existsSync(SESSIONS_ROOT)) {
      fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
    }
  }

  private static getSafeSessionDir(accountId: string): string | null {
    const cleanId = accountId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId || cleanId !== accountId) return null;
    this.ensureSessionsRoot();
    const resolved = path.resolve(SESSIONS_ROOT, cleanId);
    if (!resolved.startsWith(SESSIONS_ROOT + path.sep)) return null;
    return resolved;
  }

  public static getAccountHealth(acc: WhatsAppAccount): WaAccountHealth {
    const now = Date.now();
    const dayAgo = now - 86400_000;
    const recent24h = (acc.sentTimestamps24h || []).filter((ts) => ts > dayAgo).sort((a, b) => a - b);
    const sentLast24h = recent24h.length;
    const dailyLimit = Math.max(1, Number(acc.dailyLimit) || 250);
    const remainingToday = Math.max(0, dailyLimit - sentLast24h);

    let cooldownRemainingSec = 0;

    // 1. Per-message cooldown interval
    const perMsgCooldown = Math.max(0, Number(acc.cooldownSeconds) || 0);
    if (perMsgCooldown > 0 && recent24h.length > 0) {
      const lastTs = recent24h[recent24h.length - 1];
      const elapsedSec = Math.floor((now - lastTs) / 1000);
      if (elapsedSec < perMsgCooldown) {
        cooldownRemainingSec = Math.max(cooldownRemainingSec, perMsgCooldown - elapsedSec);
      }
    }

    // 2. Burst window cooldown
    const burstLimit = Math.max(0, Number(acc.burstLimitCount) || 0);
    const burstCooldownMs = Math.max(0, Number(acc.burstCooldownMinutes) || 0) * 60_000;
    if (burstLimit > 0 && burstCooldownMs > 0 && recent24h.length >= burstLimit) {
      const burstWindowStart = recent24h[recent24h.length - burstLimit];
      const burstElapsed = now - burstWindowStart;
      if (burstElapsed < burstCooldownMs) {
        cooldownRemainingSec = Math.max(
          cooldownRemainingSec,
          Math.ceil((burstCooldownMs - burstElapsed) / 1000)
        );
      }
    }

    let canSendNow = true;
    let blockReason: string | undefined;

    if (acc.status !== 'CONNECTED') {
      canSendNow = false;
      blockReason = `Account is ${acc.status.replace('_', ' ')}`;
    } else if (remainingToday <= 0) {
      canSendNow = false;
      blockReason = `Daily quota reached (${sentLast24h}/${dailyLimit})`;
    } else if (cooldownRemainingSec > 0) {
      canSendNow = false;
      blockReason = `Cooling active (${cooldownRemainingSec}s remaining)`;
    }

    return {
      sentLast24h,
      dailyLimit,
      remainingToday,
      cooldownRemainingSec,
      canSendNow,
      blockReason,
    };
  }

  public static enrichAccount(acc: WhatsAppAccount): WhatsAppAccount & WaAccountHealth {
    const health = this.getAccountHealth(acc);
    return {
      ...acc,
      ...health,
    };
  }

  public static pickRecommendedAccount(accounts?: WhatsAppAccount[]): (WhatsAppAccount & WaAccountHealth) | undefined {
    const list = (accounts || Database.getWaAccounts()).map((a) => this.enrichAccount(a));
    const ready = list.filter((a) => a.canSendNow);
    if (ready.length === 0) return undefined;

    return ready.sort((a, b) => {
      const ratioA = a.sentLast24h / a.dailyLimit;
      const ratioB = b.sentLast24h / b.dailyLimit;
      if (Math.abs(ratioA - ratioB) > 0.05) return ratioA - ratioB;
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return a.sentLast24h - b.sentLast24h;
    })[0];
  }

  private static updateAccountState(accountId: string, patch: Partial<WhatsAppAccount>): void {
    const accounts = Database.getWaAccounts();
    const target = accounts.find((a) => a.id === accountId);
    if (!target) return;
    Object.assign(target, patch, { updatedAt: new Date().toISOString() });
    Database.saveWaAccounts(accounts);
  }

  public static createAccount(dto: {
    label: string;
    dailyLimit?: number;
    cooldownSeconds?: number;
    burstLimitCount?: number;
    burstCooldownMinutes?: number;
    isDefault?: boolean;
  }): WhatsAppAccount {
    const accounts = Database.getWaAccounts();
    const nowIso = new Date().toISOString();
    const isDefault = Boolean(dto.isDefault || accounts.length === 0);
    if (isDefault) {
      accounts.forEach((a) => {
        a.isDefault = false;
      });
    }

    const account: WhatsAppAccount = {
      id: 'wa_' + crypto.randomBytes(5).toString('hex'),
      label: dto.label.trim() || `WhatsApp Sender #${accounts.length + 1}`,
      status: 'DISCONNECTED',
      dailyLimit: Math.max(10, Math.min(2000, Number(dto.dailyLimit) || 200)),
      cooldownSeconds: Math.max(0, Math.min(600, Number(dto.cooldownSeconds ?? 15))),
      burstLimitCount: Math.max(1, Math.min(100, Number(dto.burstLimitCount ?? 15))),
      burstCooldownMinutes: Math.max(0, Math.min(120, Number(dto.burstCooldownMinutes ?? 5))),
      sentTimestamps24h: [],
      isDefault,
      totalSentAllTime: 0,
      totalReceivedAllTime: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    accounts.push(account);
    Database.saveWaAccounts(accounts);
    return account;
  }

  public static async startPairing(
    accountId: string,
    opts?: { pairingPhone?: string }
  ): Promise<{ success: boolean; pairingCode?: string; error?: string }> {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.whatsappWebCrmEnabled) {
      return { success: false, error: 'WhatsApp Web CRM is turned OFF in Admin Feature Control.' };
    }

    const acc = Database.getWaAccounts().find((a) => a.id === accountId);
    if (!acc) return { success: false, error: 'WhatsApp account not found.' };

    const sessionDir = this.getSafeSessionDir(accountId);
    if (!sessionDir) return { success: false, error: 'Invalid session directory.' };

    if (this.pairingLocks.has(accountId)) {
      return { success: true };
    }
    this.pairingLocks.add(accountId);

    try {
      const existingSock = this.sockets.get(accountId);
      if (existingSock) {
        try {
          existingSock.end(undefined);
        } catch {}
        this.sockets.delete(accountId);
      }

      if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
      }

      const rawPhone = opts?.pairingPhone ? opts.pairingPhone.replace(/\D/g, '') : '';
      const cleanPairingPhone =
        rawPhone.length === 10 ? `91${rawPhone}` : rawPhone.length >= 11 ? rawPhone : '';

      this.updateAccountState(accountId, {
        status: 'CONNECTING',
        pairingCode: undefined,
        pairingPhone: cleanPairingPhone || undefined,
        lastError: undefined,
      });

      const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
      let version: [number, number, number] | undefined;
      try {
        const latest = await fetchLatestBaileysVersion();
        version = latest.version;
      } catch {}

      const sock = makeWASocket({
        auth: state,
        version,
        logger: pino({ level: 'silent' }) as any,
        printQRInTerminal: false,
        browser: ['AppAssist CRM', 'Chrome', '124.0.0'],
        syncFullHistory: false,
        connectTimeoutMs: 30000,
      });

      this.sockets.set(accountId, sock);

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch (err) {
          console.error(`[WhatsApp:${accountId}] saveCreds error:`, err);
        }
      });

      sock.ev.on('connection.update', async (update) => {
        try {
          const { connection, lastDisconnect, qr } = update;

          if (qr) {
            try {
              const qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
              this.updateAccountState(accountId, {
                status: 'QR_READY',
                qrDataUrl,
                lastQrAt: new Date().toISOString(),
                lastError: undefined,
              });
            } catch (qrErr) {
              console.error(`[WhatsApp:${accountId}] QR encode error:`, qrErr);
            }
          }

          if (connection === 'open') {
            const rawJid = sock.user?.id || '';
            const phone = rawJid.split(':')[0].split('@')[0].replace(/\D/g, '');
            this.updateAccountState(accountId, {
              status: 'CONNECTED',
              jid: rawJid,
              phoneNumber: phone || undefined,
              qrDataUrl: undefined,
              pairingCode: undefined,
              lastError: undefined,
            });
          } else if (connection === 'close') {
            this.sockets.delete(accountId);
            const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
            const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;

            if (isLoggedOut) {
              try {
                if (fs.existsSync(sessionDir)) {
                  fs.rmSync(sessionDir, { recursive: true, force: true });
                }
              } catch {}
              this.updateAccountState(accountId, {
                status: 'DISCONNECTED',
                qrDataUrl: undefined,
                pairingCode: undefined,
                phoneNumber: undefined,
                jid: undefined,
                lastError: 'Session logged out from phone. Scan QR or link again to reconnect.',
              });
            } else {
              const stillExists = Database.getWaAccounts().some((a) => a.id === accountId);
              if (stillExists) {
                this.updateAccountState(accountId, {
                  status: 'DISCONNECTED',
                  qrDataUrl: undefined,
                  pairingCode: undefined,
                  lastError: (lastDisconnect?.error as Error)?.message || 'WhatsApp connection closed.',
                });
              }
            }
          }
        } catch (err) {
          console.error(`[WhatsApp:${accountId}] connection.update error:`, err);
        }
      });

      // Delivery ACK receipt updates
      sock.ev.on('messages.update', (updates) => {
        try {
          if (!Array.isArray(updates) || updates.length === 0) return;
          const msgs = Database.getWaMessages();
          let changed = false;
          for (const upd of updates) {
            const id = upd.key?.id;
            const st = upd.update?.status;
            if (!id || typeof st !== 'number' || st < 3) continue;
            const found = msgs.find((m) => m.waMessageId === id && m.status === 'SENT');
            if (found) {
              found.status = 'DELIVERED';
              changed = true;
            }
          }
          if (changed) {
            Database.saveWaMessages(msgs);
          }
        } catch (err) {
          console.error(`[WhatsApp:${accountId}] messages.update error:`, err);
        }
      });

      // Inbound message ingestion + Thread Unread counter + Auto-Responder
      sock.ev.on('messages.upsert', (event) => {
        try {
          if (!Array.isArray(event?.messages)) return;
          const accSnapshot = Database.getWaAccounts().find((a) => a.id === accountId);
          const customers = Database.getCustomers();

          for (const msg of event.messages) {
            if (!msg.message || msg.key.fromMe) continue;
            const remoteJid = msg.key.remoteJid || '';
            if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') continue;

            const body =
              msg.message.conversation ||
              msg.message.extendedTextMessage?.text ||
              msg.message.imageMessage?.caption ||
              msg.message.documentMessage?.caption ||
              (msg.message.imageMessage ? '[Image Received]' : msg.message.documentMessage ? '[Document Received]' : '[Media / Attachment]');

            const cleanPhone = remoteJid.split('@')[0].replace(/\D/g, '');
            const last10 = cleanPhone.slice(-10);
            const phoneKey = last10 || cleanPhone;
            const matchedCustomer = customers.find(
              (c) => c.mobile.replace(/\D/g, '').slice(-10) === last10 && last10.length >= 8
            );

            const isFirstContact = !Database.getWaMessages().some(
              (m) => (m.remotePhone.slice(-10) || m.remotePhone) === phoneKey
            );

            Database.appendWaMessage({
              waMessageId: msg.key.id || undefined,
              waAccountId: accountId,
              waAccountLabel: accSnapshot?.label || 'WhatsApp',
              remoteJid,
              remotePhone: cleanPhone,
              remoteName: msg.pushName || matchedCustomer?.fullName || cleanPhone,
              customerId: matchedCustomer?.id,
              direction: 'inbound',
              body,
              status: 'RECEIVED',
              timestamp: new Date(
                (Number(msg.messageTimestamp) || Math.floor(Date.now() / 1000)) * 1000
              ).toISOString(),
            });

            const existingMeta = Database.getWaThreadsMeta()[phoneKey];
            Database.upsertWaThreadMeta(phoneKey, {
              unreadCount: (existingMeta?.unreadCount || 0) + 1,
              status: existingMeta?.status === 'resolved' ? 'open' : existingMeta?.status || 'open',
            });

            if (accSnapshot) {
              this.updateAccountState(accountId, {
                totalReceivedAllTime: (accSnapshot.totalReceivedAllTime || 0) + 1,
              });
            }

            // Smart Auto-Responder evaluation
            void this.evaluateAutoResponder({
              accountId,
              phone: cleanPhone,
              phoneKey,
              inboundBody: body,
              customerName: msg.pushName || matchedCustomer?.fullName || 'Customer',
              customerId: matchedCustomer?.id,
              isFirstContact,
            });
          }
        } catch (err) {
          console.error(`[WhatsApp:${accountId}] messages.upsert error:`, err);
        }
      });

      // Request 8-digit phone pairing code if explicitly requested
      let generatedCode: string | undefined;
      if (cleanPairingPhone && !state.creds.registered) {
        try {
          await new Promise((r) => setTimeout(r, 1500));
          const code = await sock.requestPairingCode(cleanPairingPhone);
          generatedCode = code;
          this.updateAccountState(accountId, {
            status: 'QR_READY',
            pairingCode: code,
            pairingPhone: cleanPairingPhone,
          });
        } catch (codeErr: any) {
          this.updateAccountState(accountId, {
            lastError: codeErr?.message || 'Phone pairing code unavailable; scan QR code instead.',
          });
        }
      }

      return { success: true, pairingCode: generatedCode };
    } catch (err: any) {
      this.updateAccountState(accountId, {
        status: 'DISCONNECTED',
        lastError: err?.message || 'Failed to initialize WhatsApp socket.',
      });
      return { success: false, error: err?.message || 'Failed to start pairing.' };
    } finally {
      this.pairingLocks.delete(accountId);
    }
  }

  private static async evaluateAutoResponder(ctx: {
    accountId: string;
    phone: string;
    phoneKey: string;
    inboundBody: string;
    customerName: string;
    customerId?: string;
    isFirstContact: boolean;
  }): Promise<void> {
    try {
      if (!Database.getWaAutoReplyMasterEnabled()) return;
      const rules = Database.getWaAutoRules().filter((r) => r.enabled);
      if (rules.length === 0) return;

      const textLower = ctx.inboundBody.trim().toLowerCase();
      const now = Date.now();

      for (const rule of rules) {
        let matched = false;
        if (rule.triggerType === 'first_message') {
          matched = ctx.isFirstContact;
        } else {
          const kws = (rule.keywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
          if (rule.matchMode === 'exact') {
            matched = kws.some((k) => textLower === k);
          } else {
            matched = kws.some((k) => textLower.includes(k));
          }
        }
        if (!matched) continue;

        const cooldownMs = Math.max(1, Number(rule.cooldownMinutes) || 15) * 60_000;
        const lastContactHit = rule.recentContacts?.[ctx.phoneKey] || 0;
        if (now - lastContactHit < cooldownMs) continue;

        // Build reply text with optional customer active payment link
        let replyText = rule.replyTemplate;
        let resolvedLinkToken: string | undefined;

        const links = Database.getPaymentLinks();
        const customers = Database.getCustomers();
        const brands = Database.getBrands();
        const settings = Database.getSystemSettings();

        const cust =
          (ctx.customerId ? customers.find((c) => c.id === ctx.customerId) : undefined) ||
          customers.find((c) => c.mobile.replace(/\D/g, '').slice(-10) === ctx.phoneKey);

        const activeLink = cust
          ? links.find(
              (l) =>
                l.customerId === cust.id &&
                l.isEnabled !== false &&
                ['CREATED', 'PENDING', 'PARTIALLY_PAID'].includes(l.status)
            ) || links.find((l) => l.customerId === cust.id)
          : undefined;

        if (rule.attachActivePaymentLink && rule.triggerType === 'payment_query' && !activeLink) {
          continue;
        }

        const brand = activeLink ? brands.find((b) => b.id === activeLink.brandId) : undefined;
        const baseHost = (settings.siteUrl || '').replace(/\/+$/, '');
        const payLinkUrl = activeLink
          ? activeLink.shortCode
            ? `${baseHost}/s/${activeLink.shortCode}`
            : `${baseHost}/${brand?.slug || 'pay'}/pay/${activeLink.token}`
          : '';

        if (activeLink) resolvedLinkToken = activeLink.token;

        replyText = replyText
          .replace(/\{\{customer_name\}\}/gi, cust?.fullName || ctx.customerName || 'Customer')
          .replace(
            /\{\{amount\}\}/gi,
            activeLink ? String(activeLink.remainingAmount ?? activeLink.amountFormatted) : '0.00'
          )
          .replace(/\{\{brand_name\}\}/gi, brand?.name || settings.siteName || 'AppAssistServices')
          .replace(/\{\{order_number\}\}/gi, activeLink?.loanOrderNumber || activeLink?.merchantOrderNo || 'N/A')
          .replace(/\{\{payment_link\}\}/gi, payLinkUrl || 'Link pending');

        const sendRes = await this.sendTextMessage({
          accountId: ctx.accountId,
          phone: ctx.phone,
          body: replyText,
          customerId: cust?.id,
          customerName: cust?.fullName || ctx.customerName,
          linkToken: resolvedLinkToken,
          templateUsed: `auto:${rule.name}`,
          adminUsername: 'Auto-Bot',
          isAutoReply: true,
        });

        if (sendRes.success) {
          const allRules = Database.getWaAutoRules();
          const target = allRules.find((r) => r.id === rule.id);
          if (target) {
            target.hitCount = (target.hitCount || 0) + 1;
            target.lastTriggeredAt = new Date(now).toISOString();
            target.recentContacts = { ...(target.recentContacts || {}), [ctx.phoneKey]: now };
            Database.saveWaAutoRules(allRules);
          }
        }
        break;
      }
    } catch (err) {
      console.error('[WhatsAppManager] evaluateAutoResponder error:', err);
    }
  }

  public static async disconnectAccount(accountId: string, clearAuth = false): Promise<void> {
    const sock = this.sockets.get(accountId);
    if (sock) {
      try {
        if (clearAuth) {
          await sock.logout().catch(() => {});
        }
        sock.end(undefined);
      } catch {}
      this.sockets.delete(accountId);
    }
    if (clearAuth) {
      const dir = this.getSafeSessionDir(accountId);
      if (dir && fs.existsSync(dir)) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {}
      }
    }
    this.updateAccountState(accountId, {
      status: 'DISCONNECTED',
      qrDataUrl: undefined,
      pairingCode: undefined,
      ...(clearAuth ? { phoneNumber: undefined, jid: undefined } : {}),
    });
  }

  public static async deleteAccount(accountId: string): Promise<boolean> {
    await this.disconnectAccount(accountId, true);
    const accounts = Database.getWaAccounts();
    const filtered = accounts.filter((a) => a.id !== accountId);
    if (filtered.length === accounts.length) return false;
    Database.saveWaAccounts(filtered);
    return true;
  }

  public static formatPhoneToJid(phone: string, defaultCountryCode = '91'): string | null {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8) return null;
    const normalized = digits.length === 10 ? `${defaultCountryCode.replace(/\D/g, '') || '91'}${digits}` : digits;
    return `${normalized}@s.whatsapp.net`;
  }

  private static parseMediaDataUrl(
    mediaDataUrl: string,
    mediaType?: 'image' | 'document'
  ): { buffer: Buffer; mimetype: string; resolvedType: 'image' | 'document' } | { error: string } {
    const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(mediaDataUrl.trim());
    if (!match) {
      return { error: 'Attachment must be a valid base64 image or PDF file.' };
    }
    const mimetype = match[1].toLowerCase();
    const allowedImages = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const allowedDocs = ['application/pdf', 'text/plain', 'text/csv'];
    if (!allowedImages.includes(mimetype) && !allowedDocs.includes(mimetype)) {
      return { error: 'Unsupported attachment format. Allowed: PNG, JPG, WEBP, PDF, CSV.' };
    }
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > MAX_MEDIA_BYTES) {
      return { error: 'Attachment exceeds maximum 8 MB WhatsApp CRM limit.' };
    }
    const resolvedType: 'image' | 'document' =
      mediaType === 'document' || allowedDocs.includes(mimetype) ? 'document' : 'image';
    return { buffer, mimetype, resolvedType };
  }

  public static async sendTextMessage(opts: {
    accountId?: string;
    phone: string;
    body: string;
    customerId?: string;
    customerName?: string;
    linkToken?: string;
    templateUsed?: string;
    adminUsername?: string;
    isInternalNote?: boolean;
    isAutoReply?: boolean;
    mediaDataUrl?: string;
    mediaType?: 'image' | 'document';
    fileName?: string;
  }): Promise<{ success: boolean; message?: any; error?: string }> {
    const cleanBody = (opts.body || '').trim();
    const countryCode = FeatureService.getAlertsConfig().whatsappCountryCode || '91';
    const digitsOnly = opts.phone.replace(/\D/g, '');
    const phoneKey = digitsOnly.slice(-10) || digitsOnly;

    // Handle Internal Staff Note (stored locally in CRM timeline, never dispatched to WhatsApp)
    if (opts.isInternalNote) {
      if (!cleanBody) {
        return { success: false, error: 'Internal note cannot be empty.' };
      }
      const normalizedPhone =
        digitsOnly.length === 10 ? `${countryCode.replace(/\D/g, '') || '91'}${digitsOnly}` : digitsOnly;
      const logged = Database.appendWaMessage({
        waAccountId: 'internal',
        waAccountLabel: 'Staff Note',
        remoteJid: `${normalizedPhone}@s.whatsapp.net`,
        remotePhone: normalizedPhone,
        remoteName: opts.customerName || normalizedPhone,
        customerId: opts.customerId,
        linkToken: opts.linkToken,
        direction: 'outbound',
        body: cleanBody,
        isInternalNote: true,
        status: 'DELIVERED',
        sentByAdminUsername: opts.adminUsername,
        timestamp: new Date().toISOString(),
      });
      return { success: true, message: logged };
    }

    const flags = FeatureService.getFeatureFlags();
    if (!flags.whatsappWebCrmEnabled) {
      return { success: false, error: 'WhatsApp Web CRM is disabled in Admin Feature Control.' };
    }

    if (!cleanBody && !opts.mediaDataUrl) {
      return { success: false, error: 'Message text or media attachment is required.' };
    }

    const accounts = Database.getWaAccounts();
    const targetAcc = opts.accountId
      ? accounts.find((a) => a.id === opts.accountId)
      : this.pickRecommendedAccount(accounts);

    if (!targetAcc) {
      return { success: false, error: 'No connected WhatsApp sender account is ready right now.' };
    }

    const health = this.getAccountHealth(targetAcc);
    if (!health.canSendNow) {
      return { success: false, error: health.blockReason || 'Selected WhatsApp account is not ready.' };
    }

    const sock = this.sockets.get(targetAcc.id);
    if (!sock) {
      this.updateAccountState(targetAcc.id, { status: 'DISCONNECTED', lastError: 'Socket offline' });
      return { success: false, error: 'WhatsApp socket is offline. Please reconnect in Senders & QR Pool.' };
    }

    const jid = this.formatPhoneToJid(opts.phone, countryCode);
    if (!jid) {
      return { success: false, error: 'Valid customer mobile number (at least 10 digits) is required.' };
    }

    const cleanPhone = jid.split('@')[0];

    let parsedMedia: { buffer: Buffer; mimetype: string; resolvedType: 'image' | 'document' } | undefined;
    if (opts.mediaDataUrl) {
      const check = this.parseMediaDataUrl(opts.mediaDataUrl, opts.mediaType);
      if ('error' in check) {
        return { success: false, error: check.error };
      }
      parsedMedia = check;
    }

    try {
      let sentMsgInfo: any;
      if (parsedMedia) {
        if (parsedMedia.resolvedType === 'image') {
          sentMsgInfo = await sock.sendMessage(jid, {
            image: parsedMedia.buffer,
            caption: cleanBody || undefined,
          });
        } else {
          sentMsgInfo = await sock.sendMessage(jid, {
            document: parsedMedia.buffer,
            mimetype: parsedMedia.mimetype,
            fileName: opts.fileName || 'document.pdf',
            caption: cleanBody || undefined,
          });
        }
      } else {
        sentMsgInfo = await sock.sendMessage(jid, { text: cleanBody });
      }

      const now = Date.now();
      const dayAgo = now - 86400_000;
      const updatedTimestamps = [...(targetAcc.sentTimestamps24h || []).filter((t) => t > dayAgo), now];

      this.updateAccountState(targetAcc.id, {
        sentTimestamps24h: updatedTimestamps,
        lastSentAt: new Date(now).toISOString(),
        totalSentAllTime: (targetAcc.totalSentAllTime || 0) + 1,
        lastError: undefined,
      });

      const logged = Database.appendWaMessage({
        waMessageId: sentMsgInfo?.key?.id || undefined,
        waAccountId: targetAcc.id,
        waAccountLabel: targetAcc.label,
        remoteJid: jid,
        remotePhone: cleanPhone,
        remoteName: opts.customerName || cleanPhone,
        customerId: opts.customerId,
        linkToken: opts.linkToken,
        direction: 'outbound',
        body: cleanBody || (parsedMedia?.resolvedType === 'image' ? '[Image Sent]' : `[File: ${opts.fileName || 'document.pdf'}]`),
        templateUsed: opts.templateUsed,
        isAutoReply: opts.isAutoReply,
        mediaType: parsedMedia?.resolvedType,
        mediaDataUrl: parsedMedia?.resolvedType === 'image' ? opts.mediaDataUrl : undefined,
        fileName: opts.fileName,
        status: 'SENT',
        sentByAdminUsername: opts.adminUsername,
        timestamp: new Date(now).toISOString(),
      });

      // Reset unread badge when staff replies
      if (!opts.isAutoReply && phoneKey) {
        const meta = Database.getWaThreadsMeta()[phoneKey];
        if (meta && meta.unreadCount > 0) {
          Database.upsertWaThreadMeta(phoneKey, { unreadCount: 0, lastReadAt: new Date(now).toISOString() });
        }
      }

      return { success: true, message: logged };
    } catch (err: any) {
      const errMsg = err?.message || 'WhatsApp delivery failed.';
      const logged = Database.appendWaMessage({
        waAccountId: targetAcc.id,
        waAccountLabel: targetAcc.label,
        remoteJid: jid,
        remotePhone: cleanPhone,
        remoteName: opts.customerName || cleanPhone,
        customerId: opts.customerId,
        linkToken: opts.linkToken,
        direction: 'outbound',
        body: cleanBody || '[Media Attachment]',
        templateUsed: opts.templateUsed,
        status: 'FAILED',
        errorMessage: errMsg,
        sentByAdminUsername: opts.adminUsername,
        timestamp: new Date().toISOString(),
      });
      return { success: false, message: logged, error: errMsg };
    }
  }

  public static startBroadcastCampaign(opts: {
    name: string;
    createdBy: string;
    accountId?: string;
    autoRotatePool: boolean;
    delaySeconds: number;
    targets: Array<{
      phone: string;
      customerId?: string;
      customerName?: string;
      linkToken?: string;
      body: string;
    }>;
  }): WhatsAppCampaignRecord {
    const campaign: WhatsAppCampaignRecord = {
      id: 'wcamp_' + crypto.randomBytes(5).toString('hex'),
      name: opts.name.trim() || `Campaign ${new Date().toLocaleDateString('en-GB')}`,
      createdAt: new Date().toISOString(),
      createdBy: opts.createdBy,
      status: 'RUNNING',
      totalTargets: opts.targets.length,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      autoRotatePool: opts.autoRotatePool,
      results: [],
    };

    const campaigns = Database.getWaCampaigns();
    campaigns.unshift(campaign);
    Database.saveWaCampaigns(campaigns);

    void this.runCampaignWorker(campaign.id, opts);
    return campaign;
  }

  public static stopCampaign(campaignId: string): boolean {
    const campaigns = Database.getWaCampaigns();
    const target = campaigns.find((c) => c.id === campaignId);
    if (!target) return false;
    this.activeCampaignStops.add(campaignId);
    if (target.status === 'RUNNING') {
      target.status = 'STOPPED';
      Database.saveWaCampaigns(campaigns);
    }
    return true;
  }

  private static async runCampaignWorker(
    campaignId: string,
    opts: {
      accountId?: string;
      autoRotatePool: boolean;
      delaySeconds: number;
      createdBy: string;
      targets: Array<{
        phone: string;
        customerId?: string;
        customerName?: string;
        linkToken?: string;
        body: string;
      }>;
    }
  ): Promise<void> {
    const delayMs = Math.max(1000, Math.min(60000, (Number(opts.delaySeconds) || 3) * 1000));

    for (let i = 0; i < opts.targets.length; i++) {
      if (this.activeCampaignStops.has(campaignId)) {
        this.activeCampaignStops.delete(campaignId);
        return;
      }

      const tgt = opts.targets[i];
      const accounts = Database.getWaAccounts();
      const chosen = opts.autoRotatePool
        ? this.pickRecommendedAccount(accounts)
        : opts.accountId
          ? accounts.find((a) => a.id === opts.accountId)
          : this.pickRecommendedAccount(accounts);

      let itemResult: WhatsAppCampaignTargetResult;
      if (!chosen) {
        itemResult = {
          phone: tgt.phone,
          customerName: tgt.customerName,
          linkToken: tgt.linkToken,
          status: 'SKIPPED',
          error: 'No sender account ready (disconnected, daily quota hit, or cooling active).',
          timestamp: new Date().toISOString(),
        };
      } else {
        const sendRes = await this.sendTextMessage({
          accountId: chosen.id,
          phone: tgt.phone,
          body: tgt.body,
          customerId: tgt.customerId,
          customerName: tgt.customerName,
          linkToken: tgt.linkToken,
          templateUsed: `campaign:${campaignId}`,
          adminUsername: opts.createdBy,
        });
        itemResult = {
          phone: tgt.phone,
          customerName: tgt.customerName,
          linkToken: tgt.linkToken,
          waAccountLabel: chosen.label,
          status: sendRes.success ? 'SENT' : 'FAILED',
          error: sendRes.error,
          timestamp: new Date().toISOString(),
        };
      }

      const campaigns = Database.getWaCampaigns();
      const camp = campaigns.find((c) => c.id === campaignId);
      if (!camp) return;
      camp.results.push(itemResult);
      if (itemResult.status === 'SENT') camp.sentCount++;
      else if (itemResult.status === 'SKIPPED') camp.skippedCount++;
      else camp.failedCount++;
      Database.saveWaCampaigns(campaigns);

      if (i < opts.targets.length - 1) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    const campaigns = Database.getWaCampaigns();
    const camp = campaigns.find((c) => c.id === campaignId);
    if (camp && camp.status === 'RUNNING') {
      camp.status = 'COMPLETED';
      Database.saveWaCampaigns(campaigns);
    }
  }

  public static async restoreAllSessions(): Promise<void> {
    try {
      const flags = FeatureService.getFeatureFlags();
      if (!flags.whatsappWebCrmEnabled) return;
      const accounts = Database.getWaAccounts();
      for (const acc of accounts) {
        const dir = this.getSafeSessionDir(acc.id);
        if (dir && fs.existsSync(path.join(dir, 'creds.json'))) {
          void this.startPairing(acc.id).catch(() => {});
        } else if (acc.status !== 'DISCONNECTED') {
          this.updateAccountState(acc.id, { status: 'DISCONNECTED', qrDataUrl: undefined, pairingCode: undefined });
        }
      }
    } catch (err) {
      console.error('[WhatsAppManager] restoreAllSessions error:', err);
    }
  }
}
