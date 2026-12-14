import crypto from 'node:crypto';
import { Database, DEFAULT_MANUAL_GATEWAY_CONFIG } from '../db/database.js';
import { GatewayFactory } from '../adapters/GatewayFactory.js';
import {
  GatewayAccount,
  InstallmentEntry,
  ManualSubmission,
  PaymentLink,
  PaymentStatus,
  SettlementMeta,
  UpiRotationEvent,
  WebhookLog,
} from '../types.js';
import { FeatureService } from './FeatureService.js';
import { AlertService } from './AlertService.js';
import { CrmWebhookService } from './CrmWebhookService.js';
import { DpdService } from './DpdService.js';
import { TelegramBotService } from './TelegramBotService.js';

export interface CreatePaymentLinkDTO {
  customerId?: string;
  customerName?: string;
  customerMobile?: string;
  customerEmail?: string;
  panNumber?: string;
  bankAccount?: string;
  executiveName?: string;
  loanOrderNumber?: string;
  repaymentDate?: string;
  dueDate?: string;
  loanAmount?: number;
  disbursedAmount?: number;
  loanTerm?: string;
  interestAmount?: number;
  overdueFeeAmount?: number;
  dpdWaived?: boolean;
  dpdOverrideDays?: number;
  brandId: string;
  gatewayAccountId: string;
  amount: number;
  description?: string;
  externalReference?: string;
  expiresInHours?: number;
  adminId: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  // Loan Settlement & Partial Payment fields
  linkType?: 'standard' | 'settlement';
  settlementMeta?: Partial<SettlementMeta>;
  allowPartialPayment?: boolean;
  minPartialAmount?: number;
  crmConnectorId?: string;
  crmIdempotencyKey?: string;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export class PaymentOrchestrator {
  public static generateSecureToken(): string {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let token = 'PAY';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      token += chars[bytes[i] % chars.length];
    }
    return token;
  }

  public static findLinkByTokenOrShortCode(links: PaymentLink[], tokenOrCode: string): PaymentLink | undefined {
    const norm = String(tokenOrCode || '').trim().toUpperCase();
    if (!norm) return undefined;
    return links.find(
      (l) => l.token.toUpperCase() === norm || (l.shortCode && l.shortCode.toUpperCase() === norm)
    );
  }

  public static recordUpiHistory(
    link: PaymentLink,
    entry: Omit<UpiRotationEvent, 'id' | 'timestamp'>
  ): void {
    if (!entry.newUpiId) return;
    if (!Array.isArray(link.upiHistory)) link.upiHistory = [];
    const last = link.upiHistory[0];
    if (
      last &&
      last.event === entry.event &&
      last.newUpiId === entry.newUpiId &&
      last.previousUpiId === entry.previousUpiId &&
      Date.now() - new Date(last.timestamp).getTime() < 5000
    ) {
      return;
    }
    link.upiHistory.unshift({
      id: 'uh_' + crypto.randomBytes(4).toString('hex'),
      timestamp: new Date().toISOString(),
      ...entry,
    });
    if (link.upiHistory.length > 50) {
      link.upiHistory = link.upiHistory.slice(0, 50);
    }
  }

  public static buildSettlementMeta(input: {
    originalLoanAmount: number;
    settlementAmount: number;
    officerName?: string;
    approvalRef?: string;
    validUntil?: string;
    terms?: string;
    approvedAt?: string;
  }): SettlementMeta {
    const orig = round2(Math.max(0, input.originalLoanAmount));
    const sett = round2(Math.max(0, input.settlementAmount));
    const waiverAmount = round2(Math.max(0, orig - sett));
    const waiverPercent = orig > 0 ? round2((waiverAmount / orig) * 100) : 0;
    return {
      originalLoanAmount: orig,
      settlementAmount: sett,
      waiverAmount,
      waiverPercent,
      officerName: input.officerName?.trim() || undefined,
      approvalRef: input.approvalRef?.trim() || undefined,
      validUntil: input.validUntil?.trim() || undefined,
      terms: input.terms?.trim() || undefined,
      approvedAt: input.approvedAt || new Date().toISOString(),
    };
  }

  /**
   * Resolve which UPI ID / QR image to display for a Manual Gateway link,
   * applying Multi-UPI Pool rotation (smart_amount_tier, round_robin, least_used, priority, time_random),
   * amount tier bounds, daily limits, hourly velocity caps, cooldowns, and brand filters.
   */
  public static resolveManualUpi(
    account: GatewayAccount,
    targetAmount: number,
    persistRotation = false,
    forceRotate = false,
    options?: { brandId?: string; previewOnly?: boolean }
  ): {
    upiId: string;
    payeeName?: string;
    customQrImageUrl?: string;
    qrMode?: 'dynamic_upi' | 'custom_image' | 'both';
    poolItemId?: string;
    poolLabel?: string;
    lastPoolRotationAt?: string;
    nextPoolRotationAt?: string;
    diagnostics?: {
      strategyUsed: string;
      totalPool: number;
      eligibleCount: number;
      skipped: Array<{ poolItemId: string; label: string; reason: string }>;
    };
  } {
    const manualConfig = {
      ...DEFAULT_MANUAL_GATEWAY_CONFIG,
      ...(account.extraConfig?.manualConfig || {}),
    };
    const flags = FeatureService.getFeatureFlags();
    const strategy = manualConfig.upiRotationStrategy || 'round_robin';

    if (
      !flags.multiUpiRotationEnabled ||
      !manualConfig.multiUpiRotationEnabled ||
      !Array.isArray(manualConfig.upiPool) ||
      manualConfig.upiPool.length === 0
    ) {
      return {
        upiId: manualConfig.upiId,
        payeeName: manualConfig.upiPayeeName,
        customQrImageUrl: manualConfig.customQrImageUrl,
        qrMode: manualConfig.qrMode,
        diagnostics: {
          strategyUsed: 'single_primary',
          totalPool: 0,
          eligibleCount: 1,
          skipped: [],
        },
      };
    }

    const nowMs = Date.now();
    const oneHourAgo = nowMs - 3600_000;
    const today = new Date().toISOString().slice(0, 10);
    let poolReset = false;
    for (const item of manualConfig.upiPool) {
      if (item.lastResetDate !== today) {
        item.dailyUsedAmount = 0;
        item.dailyTxCount = 0;
        item.lastResetDate = today;
        poolReset = true;
      }
      if (Array.isArray(item.recentTxTimestamps)) {
        const filtered = item.recentTxTimestamps.filter((ts) => ts >= oneHourAgo);
        if (filtered.length !== item.recentTxTimestamps.length) {
          item.recentTxTimestamps = filtered;
          poolReset = true;
        }
      }
    }

    const skipped: Array<{ poolItemId: string; label: string; reason: string }> = [];
    const activeItems = manualConfig.upiPool.filter((i) => {
      if (!i.isActive || !i.upiId?.trim()) {
        skipped.push({
          poolItemId: i.id,
          label: i.label || i.upiId || 'Unnamed',
          reason: 'Paused or missing UPI ID',
        });
        return false;
      }
      return true;
    });

    if (activeItems.length === 0) {
      return {
        upiId: manualConfig.upiId,
        payeeName: manualConfig.upiPayeeName,
        customQrImageUrl: manualConfig.customQrImageUrl,
        qrMode: manualConfig.qrMode,
        diagnostics: {
          strategyUsed: strategy,
          totalPool: manualConfig.upiPool.length,
          eligibleCount: 0,
          skipped,
        },
      };
    }

    const eligibleItems = activeItems.filter((i) => {
      const label = i.label || i.upiId;
      if (options?.brandId && Array.isArray(i.brandIds) && i.brandIds.length > 0 && !i.brandIds.includes(options.brandId)) {
        skipped.push({ poolItemId: i.id, label, reason: 'Excluded for this Brand' });
        return false;
      }
      if (i.minAmount && i.minAmount > 0 && targetAmount < i.minAmount) {
        skipped.push({ poolItemId: i.id, label, reason: `Below min ₹${i.minAmount}` });
        return false;
      }
      if (i.maxAmount && i.maxAmount > 0 && targetAmount > i.maxAmount) {
        skipped.push({ poolItemId: i.id, label, reason: `Above max ₹${i.maxAmount}` });
        return false;
      }
      if (i.dailyLimit && i.dailyLimit > 0 && round2((i.dailyUsedAmount || 0) + targetAmount) > i.dailyLimit) {
        skipped.push({ poolItemId: i.id, label, reason: `Daily cap ₹${i.dailyLimit} reached` });
        return false;
      }
      if (i.hourlyTxLimit && i.hourlyTxLimit > 0 && (i.recentTxTimestamps?.length || 0) >= i.hourlyTxLimit) {
        skipped.push({ poolItemId: i.id, label, reason: `Hourly limit (${i.hourlyTxLimit}/hr) reached` });
        return false;
      }
      if (i.cooldownUntil && new Date(i.cooldownUntil).getTime() > nowMs) {
        skipped.push({ poolItemId: i.id, label, reason: 'Cooldown window active' });
        return false;
      }
      return true;
    });

    const softFallback =
      eligibleItems.length > 0
        ? eligibleItems
        : activeItems.filter(
            (i) =>
              (!i.minAmount || i.minAmount <= 0 || targetAmount >= i.minAmount) &&
              (!i.maxAmount || i.maxAmount <= 0 || targetAmount <= i.maxAmount)
          );
    const candidates = softFallback.length > 0 ? softFallback : activeItems;

    let chosen = candidates[0];
    let lastRotAtIso: string | undefined = account.extraConfig?.lastPoolRotationAt;
    let nextRotAtIso: string | undefined;

    if (strategy === 'smart_amount_tier') {
      chosen = [...candidates].sort((a, b) => {
        const aHasTier = Boolean((a.minAmount && a.minAmount > 0) || (a.maxAmount && a.maxAmount > 0));
        const bHasTier = Boolean((b.minAmount && b.minAmount > 0) || (b.maxAmount && b.maxAmount > 0));
        if (aHasTier !== bHasTier) return aHasTier ? -1 : 1;
        const aSpan = (a.maxAmount && a.maxAmount > 0 ? a.maxAmount : 1e9) - (a.minAmount || 0);
        const bSpan = (b.maxAmount && b.maxAmount > 0 ? b.maxAmount : 1e9) - (b.minAmount || 0);
        if (aSpan !== bSpan) return aSpan - bSpan;
        return (
          (a.priority ?? 100) - (b.priority ?? 100) ||
          (a.dailyUsedAmount || 0) - (b.dailyUsedAmount || 0) ||
          (a.recentTxTimestamps?.length || 0) - (b.recentTxTimestamps?.length || 0)
        );
      })[0];
    } else if (strategy === 'time_random') {
      const intervalMins = Math.max(1, Math.min(1440, Number(manualConfig.upiRotationIntervalMinutes || 10)));
      const intervalMs = intervalMins * 60_000;
      const lastRotMs = lastRotAtIso ? new Date(lastRotAtIso).getTime() : 0;
      const prevActiveId = account.extraConfig?.currentActivePoolItemId as string | undefined;
      const existingActive = prevActiveId ? candidates.find((c) => c.id === prevActiveId) : undefined;
      const expired = !lastRotMs || isNaN(lastRotMs) || nowMs - lastRotMs >= intervalMs;

      if (forceRotate || !existingActive || expired) {
        const poolChoices =
          candidates.length > 1 && existingActive
            ? candidates.filter((c) => c.id !== existingActive.id)
            : candidates;
        const randIdx = crypto.randomInt(0, poolChoices.length);
        chosen = poolChoices[randIdx];
        lastRotAtIso = new Date(nowMs).toISOString();
        nextRotAtIso = new Date(nowMs + intervalMs).toISOString();

        if (!options?.previewOnly) {
          const accounts = Database.getGatewayAccounts();
          const savedAcc = accounts.find((a) => a.id === account.id);
          if (savedAcc) {
            savedAcc.extraConfig = {
              ...(savedAcc.extraConfig || {}),
              currentActivePoolItemId: chosen.id,
              lastPoolRotationAt: lastRotAtIso,
              manualConfig: {
                ...DEFAULT_MANUAL_GATEWAY_CONFIG,
                ...(savedAcc.extraConfig?.manualConfig || {}),
                upiPool: manualConfig.upiPool,
              },
            };
            Database.saveGatewayAccounts(accounts);
            poolReset = false;
          }
        }
      } else {
        chosen = existingActive;
        nextRotAtIso = new Date(lastRotMs + intervalMs).toISOString();
      }
    } else if (strategy === 'least_used') {
      chosen = [...candidates].sort(
        (a, b) => (a.dailyUsedAmount || 0) - (b.dailyUsedAmount || 0) || (a.dailyTxCount || 0) - (b.dailyTxCount || 0)
      )[0];
    } else if (strategy === 'priority') {
      chosen = [...candidates].sort(
        (a, b) => (a.priority ?? 100) - (b.priority ?? 100) || (a.dailyUsedAmount || 0) - (b.dailyUsedAmount || 0)
      )[0];
    } else {
      const lastIdx = Number(account.extraConfig?.lastUpiPoolIndex ?? -1);
      const nextIdx = (lastIdx + 1) % candidates.length;
      chosen = candidates[nextIdx];
      if ((persistRotation || forceRotate) && !options?.previewOnly) {
        const accounts = Database.getGatewayAccounts();
        const savedAcc = accounts.find((a) => a.id === account.id);
        if (savedAcc) {
          savedAcc.extraConfig = {
            ...(savedAcc.extraConfig || {}),
            lastUpiPoolIndex: nextIdx,
            currentActivePoolItemId: chosen.id,
            lastPoolRotationAt: new Date().toISOString(),
            manualConfig: {
              ...DEFAULT_MANUAL_GATEWAY_CONFIG,
              ...(savedAcc.extraConfig?.manualConfig || {}),
              upiPool: manualConfig.upiPool,
            },
          };
          Database.saveGatewayAccounts(accounts);
          poolReset = false;
        }
      }
    }

    if (poolReset && persistRotation && !options?.previewOnly) {
      const accounts = Database.getGatewayAccounts();
      const savedAcc = accounts.find((a) => a.id === account.id);
      if (savedAcc) {
        savedAcc.extraConfig = {
          ...(savedAcc.extraConfig || {}),
          manualConfig: {
            ...DEFAULT_MANUAL_GATEWAY_CONFIG,
            ...(savedAcc.extraConfig?.manualConfig || {}),
            upiPool: manualConfig.upiPool,
          },
        };
        Database.saveGatewayAccounts(accounts);
      }
    }

    const resolvedQrMode =
      chosen.qrMode && chosen.qrMode !== 'inherit' ? chosen.qrMode : manualConfig.qrMode;

    return {
      upiId: chosen.upiId.trim(),
      payeeName: chosen.payeeName?.trim() || manualConfig.upiPayeeName,
      customQrImageUrl: chosen.customQrImageUrl?.trim() || manualConfig.customQrImageUrl,
      qrMode: resolvedQrMode,
      poolItemId: chosen.id,
      poolLabel: chosen.label?.trim() || chosen.payeeName?.trim() || chosen.upiId.trim(),
      lastPoolRotationAt: lastRotAtIso,
      nextPoolRotationAt: nextRotAtIso,
      diagnostics: {
        strategyUsed: strategy,
        totalPool: manualConfig.upiPool.length,
        eligibleCount: eligibleItems.length,
        skipped,
      },
    };
  }

  /**
   * Compute final manual payable amount including optional Convenience Fee and Unique Paisa Fingerprinting.
   */
  public static computeManualCheckoutPricing(
    link: PaymentLink | undefined,
    account: GatewayAccount | undefined,
    baseAmount: number
  ): {
    baseAmount: number;
    convenienceFeeAmount: number;
    uniquePaisaOffset: number;
    exactPayableAmount: number;
  } {
    const cleanBase = round2(Math.max(0, baseAmount));
    if (!account || account.adapter !== 'manual') {
      return {
        baseAmount: cleanBase,
        convenienceFeeAmount: 0,
        uniquePaisaOffset: 0,
        exactPayableAmount: cleanBase,
      };
    }

    const manualConfig = {
      ...DEFAULT_MANUAL_GATEWAY_CONFIG,
      ...(account.extraConfig?.manualConfig || {}),
    };

    let fee = 0;
    if (manualConfig.convenienceFeeEnabled && Number(manualConfig.convenienceFeeValue || 0) > 0) {
      const val = Number(manualConfig.convenienceFeeValue);
      fee =
        manualConfig.convenienceFeeType === 'flat'
          ? round2(val)
          : round2((cleanBase * val) / 100);
    }

    let paisaOffset = 0;
    const subtotal = round2(cleanBase + fee);
    if (manualConfig.uniquePaisaEnabled && Number.isInteger(subtotal) && subtotal > 0) {
      if (link?.uniquePaisaOffset && link.uniquePaisaOffset > 0 && link.uniquePaisaOffset < 0.99) {
        paisaOffset = round2(link.uniquePaisaOffset);
      } else if (manualConfig.uniquePaisaMode === 'add_random') {
        paisaOffset = round2(crypto.randomInt(11, 89) / 100);
      } else {
        const digest = crypto.createHash('sha256').update(`${link?.id || ''}:${link?.token || ''}`).digest();
        const paise = 11 + (digest[0] % 79); // 0.11 to 0.89 deterministic fingerprint
        paisaOffset = round2(paise / 100);
      }
    }

    return {
      baseAmount: cleanBase,
      convenienceFeeAmount: fee,
      uniquePaisaOffset: paisaOffset,
      exactPayableAmount: round2(subtotal + paisaOffset),
    };
  }

  public static creditManualUpiUsage(
    accountId: string,
    poolItemId: string | undefined,
    amount: number,
    options?: { recordHitOnly?: boolean }
  ): void {
    if (!poolItemId) return;
    const accounts = Database.getGatewayAccounts();
    const account = accounts.find((a) => a.id === accountId);
    if (!account || account.adapter !== 'manual') return;
    const pool = account.extraConfig?.manualConfig?.upiPool;
    if (!Array.isArray(pool)) return;

    const today = new Date().toISOString().slice(0, 10);
    const target = pool.find((p) => p.id === poolItemId);
    if (!target) return;

    if (target.lastResetDate !== today) {
      target.dailyUsedAmount = 0;
      target.dailyTxCount = 0;
      target.lastResetDate = today;
    }

    const nowMs = Date.now();
    const oneHourAgo = nowMs - 3600_000;
    target.recentTxTimestamps = [...(target.recentTxTimestamps || []).filter((ts) => ts >= oneHourAgo), nowMs];
    if (target.cooldownSeconds && target.cooldownSeconds > 0) {
      target.cooldownUntil = new Date(nowMs + target.cooldownSeconds * 1000).toISOString();
    }

    if (!options?.recordHitOnly && amount > 0) {
      target.dailyUsedAmount = round2((target.dailyUsedAmount || 0) + amount);
      target.dailyTxCount = (target.dailyTxCount || 0) + 1;
    }
    account.updatedAt = new Date().toISOString();
    Database.saveGatewayAccounts(accounts);
  }

  private static recalculateLedgerState(link: PaymentLink, paidAtFallback?: string): void {
    const entries = Array.isArray(link.installments) ? link.installments : [];
    const totalPaid = round2(
      entries
        .filter((e) => e.status === 'SUCCESS')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    );
    const remaining = round2(Math.max(0, link.amount - totalPaid));
    link.paidAmount = totalPaid;
    link.remainingAmount = remaining <= 0.009 ? 0 : remaining;

    if (link.remainingAmount === 0 && totalPaid > 0) {
      link.status = 'SUCCESS';
      if (!link.paidAt) {
        link.paidAt = paidAtFallback || new Date().toISOString();
      }
    } else if (totalPaid > 0) {
      link.status = 'PARTIALLY_PAID';
    }
  }

  private static appendSuccessfulInstallment(
    link: PaymentLink,
    entry: Omit<InstallmentEntry, 'id' | 'amountFormatted' | 'status'>
  ): InstallmentEntry {
    const safeAmt = round2(Math.max(0.01, entry.amount));
    const item: InstallmentEntry = {
      id: 'inst_' + crypto.randomBytes(5).toString('hex'),
      amount: safeAmt,
      amountFormatted: safeAmt.toFixed(2),
      utrOrRef: entry.utrOrRef,
      gatewayOrderNo: entry.gatewayOrderNo,
      method: entry.method,
      status: 'SUCCESS',
      paidAt: entry.paidAt || new Date().toISOString(),
      note: entry.note,
      recordedBy: entry.recordedBy,
      screenshotsCount: entry.screenshotsCount,
      upiId: entry.upiId,
    };
    if (!Array.isArray(link.installments)) {
      link.installments = [];
    }
    link.installments.push(item);
    this.recalculateLedgerState(link, item.paidAt);
    link.activePayAmount = undefined;
    return item;
  }

  private static findDuplicateUtr(
    links: PaymentLink[],
    utrTokens: string[],
    excludeLinkId: string,
    includePendingReview = false
  ): PaymentLink | undefined {
    if (utrTokens.length === 0) return undefined;
    return links.find((l) => {
      if (l.id === excludeLinkId) return false;
      const tokens: string[] = [];
      if (l.status === 'SUCCESS' || (includePendingReview && l.status === 'REVIEW_REQUIRED')) {
        tokens.push(...`${l.gatewayOrderNo || ''} ${l.manualSubmission?.utrNumber || ''}`.split(/[\s,;]+/));
        if (Array.isArray(l.manualSubmission?.screenshots)) {
          for (const part of l.manualSubmission.screenshots) {
            if (part.utrNumber) tokens.push(...part.utrNumber.split(/[\s,;]+/));
          }
        }
      }
      if (Array.isArray(l.installments)) {
        for (const inst of l.installments) {
          if (inst.status === 'SUCCESS' && inst.utrOrRef) {
            tokens.push(...inst.utrOrRef.split(/[\s,;]+/));
          }
        }
      }
      const normSet = new Set(tokens.map((x) => x.trim().toUpperCase()).filter(Boolean));
      return utrTokens.some((tok) => normSet.has(tok));
    });
  }

  private static computeScreenshotHash(dataUrl?: string): string | undefined {
    const raw = String(dataUrl || '').trim();
    if (!raw) return undefined;
    const base64Part = raw.includes(',') ? raw.split(',')[1] : raw;
    return crypto.createHash('sha256').update(base64Part).digest('hex');
  }

  private static findDuplicateScreenshotHash(
    links: PaymentLink[],
    hashes: string[],
    excludeLinkId: string
  ): PaymentLink | undefined {
    if (hashes.length === 0) return undefined;
    const targetSet = new Set(hashes);
    return links.find((l) => {
      if (l.id === excludeLinkId) return false;
      if (l.status !== 'SUCCESS' && l.status !== 'REVIEW_REQUIRED' && l.status !== 'PARTIALLY_PAID') {
        return false;
      }
      const subs: ManualSubmission[] = [
        ...(l.manualSubmission ? [l.manualSubmission] : []),
        ...(Array.isArray(l.manualSubmissionHistory) ? l.manualSubmissionHistory : []),
      ];
      for (const s of subs) {
        if (s.status === 'REJECTED') continue;
        if (s.screenshotHash && targetSet.has(s.screenshotHash)) return true;
        if (s.screenshotDataUrl) {
          const h = this.computeScreenshotHash(s.screenshotDataUrl);
          if (h && targetSet.has(h)) return true;
        }
        if (Array.isArray(s.screenshots)) {
          for (const p of s.screenshots) {
            const ph = this.computeScreenshotHash(p.dataUrl);
            if (ph && targetSet.has(ph)) return true;
          }
        }
      }
      return false;
    });
  }

  public static createPaymentLink(dto: CreatePaymentLinkDTO): { success: boolean; link?: PaymentLink; error?: string } {
    const flags = FeatureService.getFeatureFlags();
    const isSettlement = dto.linkType === 'settlement';

    if (isSettlement && !flags.settlementModeEnabled) {
      return { success: false, error: 'Loan Settlement (OTS) mode is disabled in Admin Settings.' };
    }

    let safeAmount = round2(dto.amount);
    let settlementMeta: SettlementMeta | undefined;

    if (isSettlement) {
      const origAmt = round2(Number(dto.settlementMeta?.originalLoanAmount || dto.amount));
      const settAmt = round2(Number(dto.settlementMeta?.settlementAmount || dto.amount));
      if (!settAmt || settAmt <= 0 || !origAmt || origAmt <= 0) {
        return { success: false, error: 'Original loan amount and settlement amount must be positive numbers.' };
      }
      if (settAmt > origAmt) {
        return { success: false, error: 'Settlement amount cannot exceed the original loan amount.' };
      }
      safeAmount = settAmt;
      settlementMeta = this.buildSettlementMeta({
        originalLoanAmount: origAmt,
        settlementAmount: settAmt,
        officerName: dto.settlementMeta?.officerName || dto.executiveName,
        approvalRef:
          dto.settlementMeta?.approvalRef || `OTS-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        validUntil: dto.settlementMeta?.validUntil,
        terms: dto.settlementMeta?.terms,
      });
    } else if (!dto.amount || isNaN(dto.amount) || dto.amount <= 0) {
      return { success: false, error: 'Amount must be a positive number greater than zero.' };
    }

    if (dto.allowPartialPayment && !flags.partialPaymentsEnabled) {
      return { success: false, error: 'Partial / EMI Installment mode is disabled in Admin Feature Control.' };
    }

    const amountFormatted = safeAmount.toFixed(2);
    const allowPartial = Boolean(dto.allowPartialPayment && flags.partialPaymentsEnabled);
    const minPartialAmount = allowPartial
      ? Math.max(1, Math.min(safeAmount, round2(Number(dto.minPartialAmount) || Math.min(500, safeAmount))))
      : undefined;

    // 2. Resolve or create customer inline
    const customers = Database.getCustomers();
    let customer = dto.customerId ? customers.find((c) => c.id === dto.customerId) : undefined;

    if (customer) {
      let updatedCust = false;
      if (dto.panNumber?.trim() && dto.panNumber.trim().toUpperCase() !== customer.panNumber) {
        customer.panNumber = dto.panNumber.trim().toUpperCase();
        updatedCust = true;
      }
      if (dto.bankAccount?.trim() && dto.bankAccount.trim() !== customer.bankAccount) {
        customer.bankAccount = dto.bankAccount.trim();
        updatedCust = true;
      }
      if (dto.executiveName?.trim() && dto.executiveName.trim() !== customer.executiveName) {
        customer.executiveName = dto.executiveName.trim();
        updatedCust = true;
      }
      if (dto.externalReference?.trim() && !customer.externalReference) {
        customer.externalReference = dto.externalReference.trim();
        updatedCust = true;
      }
      if (updatedCust) {
        customer.updatedAt = new Date().toISOString();
        Database.saveCustomers(customers);
      }
    } else {
      if (!dto.customerName || !dto.customerMobile) {
        return { success: false, error: 'Customer Name and Mobile Number are required.' };
      }

      const cleanMobile = dto.customerMobile.replace(/[^0-9+]/g, '');
      const cleanEmail = (dto.customerEmail || `${cleanMobile}@customer.portal`).toLowerCase().trim();

      customer = customers.find((c) => c.mobile === cleanMobile);
      if (!customer) {
        customer = {
          id: 'cust_' + crypto.randomBytes(6).toString('hex'),
          fullName: dto.customerName.trim(),
          mobile: cleanMobile,
          email: cleanEmail,
          panNumber: dto.panNumber?.trim().toUpperCase() || undefined,
          bankAccount: dto.bankAccount?.trim() || undefined,
          executiveName: dto.executiveName?.trim() || undefined,
          externalReference: dto.externalReference?.trim() || undefined,
          createdByAdminId: dto.adminId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        customers.unshift(customer);
        Database.saveCustomers(customers);
      } else {
        if (dto.panNumber) customer.panNumber = dto.panNumber.trim().toUpperCase();
        if (dto.bankAccount) customer.bankAccount = dto.bankAccount.trim();
        if (dto.executiveName) customer.executiveName = dto.executiveName.trim();
        if (dto.externalReference) customer.externalReference = dto.externalReference.trim();
        customer.updatedAt = new Date().toISOString();
        Database.saveCustomers(customers);
      }
    }

    // 3. Validate brand
    const brands = Database.getBrands();
    const brand = brands.find((b) => b.id === dto.brandId && b.isActive);
    if (!brand) {
      return { success: false, error: 'Specified brand does not exist or is inactive.' };
    }

    // 4. Validate gateway account
    const accounts = Database.getGatewayAccounts();
    const account = accounts.find((a) => a.id === dto.gatewayAccountId && a.isActive);
    if (!account) {
      return { success: false, error: 'Specified gateway account does not exist or is inactive.' };
    }
    if (account.adapter === 'manual' && !flags.manualGatewayGlobalEnabled) {
      return { success: false, error: 'Manual UPI Gateway is globally disabled in Admin Feature Control.' };
    }

    let token = this.generateSecureToken();
    const links = Database.getPaymentLinks();
    while (links.some((l) => l.token === token)) {
      token = this.generateSecureToken();
    }

    let shortCode = Database.generateShortCode();
    while (links.some((l) => l.shortCode?.toUpperCase() === shortCode)) {
      shortCode = Database.generateShortCode();
    }

    const merchantOrderNo = `ORD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const hours = dto.expiresInHours && dto.expiresInHours > 0 ? dto.expiresInHours : 72;
    const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();

    const now = new Date();
    const todayDdMmYy = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getFullYear()).slice(-2)}`;
    const repDate = dto.repaymentDate?.trim() || todayDdMmYy;

    const newLink: PaymentLink = {
      id: 'plink_' + crypto.randomBytes(6).toString('hex'),
      token,
      shortCode,
      customerId: customer.id,
      brandId: brand.id,
      gatewayAccountId: account.id,
      merchantOrderNo,
      amount: safeAmount,
      amountFormatted,
      currency: 'INR',
      description:
        dto.description?.trim() ||
        (isSettlement
          ? `${brand.name} One-Time Loan Settlement (OTS)`
          : `${brand.name} Repayment`),
      externalReference: dto.externalReference || customer.externalReference,
      panNumber: dto.panNumber?.trim().toUpperCase() || customer.panNumber,
      bankAccount: dto.bankAccount?.trim() || customer.bankAccount,
      executiveName: dto.executiveName?.trim() || customer.executiveName,
      loanOrderNumber: dto.loanOrderNumber || `${Math.floor(1000000 + Math.random() * 9000000)}`,
      repaymentDate: repDate,
      dueDate: dto.dueDate?.trim() || undefined,
      loanAmount:
        typeof dto.loanAmount === 'number' && !isNaN(dto.loanAmount) && dto.loanAmount >= 0
          ? round2(dto.loanAmount)
          : undefined,
      disbursedAmount:
        typeof dto.disbursedAmount === 'number' && !isNaN(dto.disbursedAmount) && dto.disbursedAmount >= 0
          ? round2(dto.disbursedAmount)
          : undefined,
      loanTerm: dto.loanTerm?.trim() || undefined,
      interestAmount:
        typeof dto.interestAmount === 'number' && !isNaN(dto.interestAmount) && dto.interestAmount >= 0
          ? round2(dto.interestAmount)
          : undefined,
      overdueFeeAmount:
        typeof dto.overdueFeeAmount === 'number' && !isNaN(dto.overdueFeeAmount) && dto.overdueFeeAmount >= 0
          ? round2(dto.overdueFeeAmount)
          : undefined,
      dpdWaived: Boolean(dto.dpdWaived),
      dpdOverrideDays:
        typeof dto.dpdOverrideDays === 'number' && !isNaN(dto.dpdOverrideDays)
          ? dto.dpdOverrideDays
          : undefined,
      upiHistory: [],
      linkType: isSettlement ? 'settlement' : 'standard',
      settlementMeta,
      allowPartialPayment: allowPartial,
      minPartialAmount,
      paidAmount: 0,
      remainingAmount: safeAmount,
      installments: [],
      status: 'CREATED',
      isEnabled: true,
      expiresAt,
      ogTitle: dto.ogTitle?.trim() || undefined,
      ogDescription: dto.ogDescription?.trim() || undefined,
      ogImageUrl: dto.ogImageUrl?.trim() || undefined,
      crmConnectorId: dto.crmConnectorId || undefined,
      crmIdempotencyKey: dto.crmIdempotencyKey || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdByAdminId: dto.adminId,
    };

    if (account.adapter === 'manual') {
      const initPricing = this.computeManualCheckoutPricing(newLink, account, safeAmount);
      newLink.convenienceFeeAmount = initPricing.convenienceFeeAmount;
      newLink.uniquePaisaOffset = initPricing.uniquePaisaOffset;
      newLink.exactPayableAmount = initPricing.exactPayableAmount;
    }

    links.unshift(newLink);
    Database.savePaymentLinks(links);

    const history = Database.getPaymentStatusHistory();
    history.unshift({
      id: 'psh_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: newLink.id,
      previousStatus: 'CREATED',
      newStatus: 'CREATED',
      source: 'INITIAL',
      reason: isSettlement
        ? `Settlement OTS link generated (Original ₹${settlementMeta?.originalLoanAmount.toFixed(2)} -> OTS ₹${amountFormatted})`
        : 'Payment link generated',
      actor: dto.adminId,
      createdAt: new Date().toISOString(),
    });
    Database.savePaymentStatusHistory(history);

    Database.appendAuditLog({
      adminId: dto.adminId,
      adminUsername: 'admin',
      action: isSettlement ? 'SETTLEMENT_LINK_CREATED' : 'PAYMENT_LINK_CREATED',
      entityType: 'PAYMENT_LINK',
      entityId: newLink.id,
      details: `Generated ${isSettlement ? 'OTS Settlement ' : ''}link ${newLink.token} (/${shortCode}) for ₹${amountFormatted} (Customer: ${customer.fullName})`,
    });

    void AlertService.dispatchEvent('link_created', newLink).catch(() => {});
    void CrmWebhookService.dispatchEvent('link_created', newLink).catch(() => {});
    void TelegramBotService.notifyEvent(
      'link_created',
      `<b>🔗 Payment Link Created</b>\n<b>Brand:</b> ${brand.name}\n<b>Customer:</b> ${customer.fullName} (${customer.mobile})\n<b>Amount:</b> ₹${amountFormatted}\n<b>Token:</b> <code>${newLink.token}</code> (Short: <code>/s/${shortCode}</code>)`
    );

    return { success: true, link: newLink };
  }

  /**
   * Initiate customer checkout when clicking "Pay Now" (supports Partial/EMI amount sizing)
   */
  public static async initiateCheckout(
    token: string,
    originUrl?: string,
    opts?: { payAmount?: number }
  ): Promise<{
    success: boolean;
    mode?: 'redirect' | 'manual' | 'seamless';
    payUrl?: string;
    seamlessData?: {
      gatewayOrderNo?: string;
      payUrl?: string;
      amount: string;
      gatewayAdapter: string;
      raw?: unknown;
    };
    fallbackUsed?: boolean;
    fallbackGatewayName?: string;
    isSimulated?: boolean;
    status: PaymentStatus;
    targetAmount?: number;
    error?: string;
  }> {
    const links = Database.getPaymentLinks();
    const link = this.findLinkByTokenOrShortCode(links, token);

    if (!link) {
      return { success: false, status: 'FAILED', error: 'Payment link not found.' };
    }

    if (!link.isEnabled) {
      return { success: false, status: 'FAILED', error: 'This payment link has been disabled by the administrator.' };
    }

    if (link.status === 'SUCCESS') {
      return { success: false, status: 'SUCCESS', error: 'This payment has already been completed.' };
    }

    const isExpired = new Date(link.expiresAt).getTime() < Date.now();
    if (isExpired) {
      if (link.status !== 'EXPIRED') {
        link.status = 'EXPIRED';
        Database.savePaymentLinks(links);
      }
      return { success: false, status: 'EXPIRED', error: 'This payment link has expired.' };
    }

    const accounts = Database.getGatewayAccounts();
    const account = accounts.find((a) => a.id === link.gatewayAccountId);
    if (!account) {
      return { success: false, status: 'FAILED', error: 'Configured gateway account is not available.' };
    }

    const flags = FeatureService.getFeatureFlags();
    if (account.adapter === 'manual' && !flags.manualGatewayGlobalEnabled) {
      return { success: false, status: 'FAILED', error: 'Manual UPI payment mode is currently disabled by administrator.' };
    }

    const activeFallbackAcc = link.activeFallbackGatewayId
      ? accounts.find((a) => a.id === link.activeFallbackGatewayId && a.isActive)
      : undefined;

    if ((account.adapter === 'manual' || activeFallbackAcc?.adapter === 'manual') && link.status === 'REVIEW_REQUIRED') {
      return {
        success: true,
        mode: 'manual',
        status: 'REVIEW_REQUIRED',
        isSimulated: false,
      };
    }

    const dpdInfo = DpdService.calculateForLink(link);
    const remaining = dpdInfo.applied
      ? dpdInfo.totalPayableWithFee
      : link.remainingAmount !== undefined
        ? round2(link.remainingAmount)
        : round2(Math.max(0, link.amount - (link.paidAmount || 0)));

    let targetAmount = remaining > 0 ? remaining : link.amount;

    if (opts?.payAmount !== undefined && !isNaN(opts.payAmount)) {
      const requested = round2(opts.payAmount);
      if (Math.abs(requested - remaining) > 0.01) {
        if (!flags.partialPaymentsEnabled || !link.allowPartialPayment) {
          return { success: false, status: link.status, error: 'Partial payments are not enabled for this payment link.' };
        }
        const minAllowed = Math.min(remaining, Math.max(1, Number(link.minPartialAmount || 1)));
        if (requested < minAllowed) {
          return {
            success: false,
            status: link.status,
            error: `Minimum partial payment allowed is ₹${minAllowed.toFixed(2)}.`,
          };
        }
        if (requested > remaining + 0.01) {
          return {
            success: false,
            status: link.status,
            error: `Payment amount cannot exceed remaining balance of ₹${remaining.toFixed(2)}.`,
          };
        }
        targetAmount = requested;
      }
    }

    const targetAmountFormatted = targetAmount.toFixed(2);
    const adapter = GatewayFactory.create(account);
    const customers = Database.getCustomers();
    const customer = customers.find((c) => c.id === link.customerId);
    const brands = Database.getBrands();
    const brand = brands.find((b) => b.id === link.brandId);

    const attemptIndex = (((link as any).attemptCount as number) || 0) + 1;
    (link as any).attemptCount = attemptIndex;
    const attemptMchOrderNo = attemptIndex === 1 ? link.merchantOrderNo : `${link.merchantOrderNo}_${attemptIndex}`;

    const baseUrl = originUrl || (Database.getSystemSettings().siteUrl || 'https://example.com');
    const notifyUrl = `${baseUrl.replace(/\/+$/, '')}/webhooks/eaglepay`;
    const returnUrl = `${baseUrl.replace(/\/+$/, '')}/${brand?.slug || 'pay'}/${link.token}`;

    const custName = customer?.fullName?.trim() || 'Customer';
    const custMobile = customer?.mobile?.replace(/[^0-9]/g, '') || '9876543210';
    const custEmail = customer?.email?.trim() || `${custMobile}@gmail.com`;
    const orderDesc = link.description || `${brand?.name || 'AppAssist'} Repayment`;

    const createParams = {
      mchOrderNo: attemptMchOrderNo,
      amount: targetAmountFormatted,
      notifyUrl,
      returnUrl,
      tradeType: account.tradeType || 'INRUPI',
      extra: JSON.stringify({ token: link.token, brandSlug: brand?.slug, payAmount: targetAmount }),
      customerName: custName,
      customerMobile: custMobile,
      customerEmail: custEmail,
      description: orderDesc,
      goodsName: orderDesc,
    };

    const createResult = await adapter.createPayment(createParams);

    const finalizeSuccessfulOrder = (
      winningAccount: typeof account,
      winningResult: typeof createResult,
      failoverFromName?: string,
      primaryErrMsg?: string
    ) => {
      const prevStatus = link.status;
      link.status = prevStatus === 'PARTIALLY_PAID' ? 'PARTIALLY_PAID' : 'PENDING';
      link.gatewayOrderNo = winningResult.gatewayOrderNo;
      link.gatewayPayUrl = winningResult.payUrl;
      link.activePayAmount = targetAmount;
      link.activeFallbackGatewayId = failoverFromName ? winningAccount.id : undefined;
      (link as any).currentGatewayMchOrderNo = attemptMchOrderNo;
      const attemptAmounts = ((link as any).attemptAmounts as Record<string, number>) || {};
      attemptAmounts[attemptMchOrderNo] = targetAmount;
      (link as any).attemptAmounts = attemptAmounts;

      const currentAttempts = ((link as any).orderAttempts as string[]) || [];
      if (!currentAttempts.includes(attemptMchOrderNo)) {
        currentAttempts.push(attemptMchOrderNo);
      }
      (link as any).orderAttempts = currentAttempts;
      (link as any).lastInitiatedAt = new Date().toISOString();

      if (winningAccount.adapter === 'manual') {
        const manualCfg = {
          ...DEFAULT_MANUAL_GATEWAY_CONFIG,
          ...(winningAccount.extraConfig?.manualConfig || {}),
        };
        const prevUpi = link.assignedUpiId;
        const lockedStillActive =
          manualCfg.lockUpiOnCheckout !== false &&
          prevUpi &&
          (prevUpi === manualCfg.upiId?.trim() ||
            (Array.isArray(manualCfg.upiPool) &&
              manualCfg.upiPool.some((p) => p.isActive && (p.id === link.assignedPoolItemId || p.upiId.trim() === prevUpi.trim()))));

        if (!lockedStillActive) {
          const resolved = this.resolveManualUpi(winningAccount, targetAmount, true, false, { brandId: link.brandId });
          if (resolved.upiId && resolved.upiId !== prevUpi) {
            this.recordUpiHistory(link, {
              event: prevUpi ? 'round_robin_rotate' : 'checkout_init',
              previousUpiId: prevUpi,
              newUpiId: resolved.upiId,
              poolLabel: resolved.poolLabel,
              poolItemId: resolved.poolItemId,
              qrMode: resolved.qrMode,
              amount: targetAmount,
              reason: failoverFromName
                ? `Failover from ${failoverFromName} assigned Manual UPI`
                : prevUpi
                  ? 'Checkout initiation rotated active UPI'
                  : 'Initial UPI assigned at checkout start',
            });
          }
          link.assignedUpiId = resolved.upiId;
          link.assignedPoolItemId = resolved.poolItemId;
          link.assignedUpiLabel = resolved.poolLabel;
        }

        const pricing = this.computeManualCheckoutPricing(link, winningAccount, targetAmount);
        link.convenienceFeeAmount = pricing.convenienceFeeAmount;
        link.uniquePaisaOffset = pricing.uniquePaisaOffset;
        link.exactPayableAmount = pricing.exactPayableAmount;
      }

      link.updatedAt = new Date().toISOString();
      Database.savePaymentLinks(links);

      const transactions = Database.getTransactions();
      transactions.unshift({
        id: 'tx_' + crypto.randomBytes(6).toString('hex'),
        paymentLinkId: link.id,
        merchantOrderNo: attemptMchOrderNo,
        gatewayOrderNo: winningResult.gatewayOrderNo,
        amount: targetAmount,
        currency: link.currency,
        status: link.status,
        gatewayResponseRaw: JSON.stringify({
          ...(typeof winningResult.rawResponse === 'object' && winningResult.rawResponse ? winningResult.rawResponse : { raw: winningResult.rawResponse }),
          ...(failoverFromName ? { failoverFrom: failoverFromName, failoverTo: winningAccount.name, primaryError: primaryErrMsg } : {}),
        }),
        createdAt: new Date().toISOString(),
      });
      Database.saveTransactions(transactions);

      const history = Database.getPaymentStatusHistory();
      history.unshift({
        id: 'psh_' + crypto.randomBytes(6).toString('hex'),
        paymentLinkId: link.id,
        previousStatus: prevStatus,
        newStatus: link.status,
        source: 'CHECKOUT_START',
        reason: failoverFromName
          ? `Failover activated (${failoverFromName} -> ${winningAccount.name}) for ₹${targetAmountFormatted} (attempt #${attemptIndex})`
          : `Payment gateway order initiated for ₹${targetAmountFormatted} (attempt #${attemptIndex})`,
        actor: 'Customer Checkout',
        createdAt: new Date().toISOString(),
      });
      Database.savePaymentStatusHistory(history);

      const rawObj = (winningResult.rawResponse || {}) as Record<string, unknown>;
      const isSeamless =
        winningAccount.adapter !== 'manual' &&
        Boolean(rawObj.seamless) &&
        !winningResult.payUrl;

      return {
        success: true,
        mode: (winningAccount.adapter === 'manual' ? 'manual' : isSeamless ? 'seamless' : 'redirect') as 'redirect' | 'manual' | 'seamless',
        payUrl: winningResult.payUrl,
        seamlessData: isSeamless
          ? {
              gatewayOrderNo: winningResult.gatewayOrderNo,
              payUrl: winningResult.payUrl,
              amount: targetAmountFormatted,
              gatewayAdapter: winningAccount.adapter,
              raw: rawObj,
            }
          : undefined,
        fallbackUsed: Boolean(failoverFromName),
        fallbackGatewayName: failoverFromName ? winningAccount.name : undefined,
        status: link.status,
        targetAmount,
        isSimulated: winningAccount.isSandbox,
      };
    };

    if (createResult.success) {
      return finalizeSuccessfulOrder(account, createResult);
    }

    const isNetworkFailure =
      createResult.errorCode === 'NETWORK_TIMEOUT_OR_ERROR' ||
      createResult.errorCode === 'NETWORK_ERROR' ||
      createResult.errorCode === 'TIMEOUT' ||
      createResult.errorCode === 'ENOTFOUND';

    if (isNetworkFailure && account.fallbackGatewayId) {
      const fbAccount = accounts.find(
        (a) => a.id === account.fallbackGatewayId && a.isActive && a.id !== account.id
      );
      if (fbAccount && (fbAccount.adapter !== 'manual' || flags.manualGatewayGlobalEnabled)) {
        const fbAdapter = GatewayFactory.create(fbAccount);
        const fbResult = await fbAdapter.createPayment({
          ...createParams,
          tradeType: fbAccount.tradeType || createParams.tradeType,
        });
        if (fbResult.success) {
          return finalizeSuccessfulOrder(fbAccount, fbResult, account.name, createResult.errorMessage);
        }
      }
    }

    return {
      success: false,
      status: link.status === 'PARTIALLY_PAID' ? 'PARTIALLY_PAID' : 'FAILED',
      error: createResult.errorMessage || 'Payment gateway failed to initialize checkout.',
    };
  }

  /**
   * Customer submits Manual UPI / QR / Bank transfer proof (supports Partial Payment & Gallery Split)
   */
  public static submitManualProof(
    token: string,
    dto: {
      utrNumber?: string;
      screenshotDataUrl?: string;
      screenshots?: Array<{
        slotIndex?: number;
        expectedAmount?: number;
        label?: string;
        dataUrl?: string;
        fileName?: string;
        utrNumber?: string;
      }>;
      paymentMethodChoice?: 'upi_single' | 'qr_gallery_split';
      payerNote?: string;
      paidAmount?: number;
      paidToUpiId?: string;
      paidToPoolItemId?: string;
      submittedIp?: string;
    }
  ): { success: boolean; link?: PaymentLink; error?: string } {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.manualGatewayGlobalEnabled) {
      return { success: false, error: 'Manual UPI payment mode is currently disabled by administrator.' };
    }

    const links = Database.getPaymentLinks();
    const link = this.findLinkByTokenOrShortCode(links, token);

    if (!link) {
      return { success: false, error: 'Payment link not found.' };
    }
    if (!link.isEnabled) {
      return { success: false, error: 'This payment link has been disabled by the administrator.' };
    }
    if (link.status === 'SUCCESS') {
      return { success: false, error: 'This payment has already been verified and completed.' };
    }
    if (new Date(link.expiresAt).getTime() < Date.now()) {
      link.status = 'EXPIRED';
      link.updatedAt = new Date().toISOString();
      Database.savePaymentLinks(links);
      return { success: false, error: 'This payment link has expired.' };
    }

    const allAccounts = Database.getGatewayAccounts();
    const primaryAccount = allAccounts.find((a) => a.id === link.gatewayAccountId);
    const activeFallback = link.activeFallbackGatewayId
      ? allAccounts.find((a) => a.id === link.activeFallbackGatewayId && a.isActive)
      : undefined;
    const configuredFallback = primaryAccount?.fallbackGatewayId
      ? allAccounts.find((a) => a.id === primaryAccount.fallbackGatewayId && a.isActive)
      : undefined;
    const account =
      activeFallback?.adapter === 'manual'
        ? activeFallback
        : primaryAccount?.adapter === 'manual'
          ? primaryAccount
          : configuredFallback?.adapter === 'manual'
            ? configuredFallback
            : undefined;
    if (!account) {
      return { success: false, error: 'This payment link is not bound to a Manual UPI gateway.' };
    }

    const manualConfig = {
      ...DEFAULT_MANUAL_GATEWAY_CONFIG,
      ...(account.extraConfig?.manualConfig || {}),
    };

    const maxAttempts = Number(manualConfig.maxProofAttemptsPerLink || 0);
    if (maxAttempts > 0) {
      const priorAttempts = Array.isArray(link.manualSubmissionHistory) ? link.manualSubmissionHistory.length : 0;
      const currentSubmitted = link.manualSubmission ? 1 : 0;
      if (priorAttempts + currentSubmitted >= maxAttempts) {
        return {
          success: false,
          error: `Maximum proof submission attempts (${maxAttempts}) reached for this link. Please contact support.`,
        };
      }
    }

    const dpdInfo = DpdService.calculateForLink(link);
    const remaining = dpdInfo.applied
      ? dpdInfo.totalPayableWithFee
      : link.remainingAmount !== undefined
        ? round2(link.remainingAmount)
        : round2(Math.max(0, link.amount - (link.paidAmount || 0)));

    let chosenPayAmount = round2(link.activePayAmount || remaining || link.amount);
    if (dto.paidAmount !== undefined && !isNaN(dto.paidAmount)) {
      const requested = round2(dto.paidAmount);
      const exactWithFees = round2(link.exactPayableAmount || remaining);
      if (Math.abs(requested - remaining) > 0.01 && Math.abs(requested - exactWithFees) > 0.01) {
        if (!flags.partialPaymentsEnabled || !link.allowPartialPayment) {
          return { success: false, error: 'Partial payments are not enabled for this link.' };
        }
        const minAllowed = Math.min(remaining, Math.max(1, Number(link.minPartialAmount || 1)));
        if (requested < minAllowed) {
          return { success: false, error: `Minimum partial payment is ₹${minAllowed.toFixed(2)}.` };
        }
        if (requested > exactWithFees + 0.01) {
          return { success: false, error: `Amount cannot exceed remaining balance of ₹${remaining.toFixed(2)}.` };
        }
        chosenPayAmount = requested;
      } else {
        chosenPayAmount = remaining;
      }
    }

    const pricing = this.computeManualCheckoutPricing(link, account, chosenPayAmount);
    const totalPaidExpected = pricing.exactPayableAmount;
    const chosenPayFormatted = totalPaidExpected.toFixed(2);
    const cleanUtr = (dto.utrNumber || '').trim();
    const cleanScreenshot = (dto.screenshotDataUrl || '').trim();
    const cleanNote = (dto.payerNote || '').trim();
    const methodChoice: 'upi_single' | 'qr_gallery_split' =
      dto.paymentMethodChoice === 'qr_gallery_split' ? 'qr_gallery_split' : 'upi_single';

    const rawParts = Array.isArray(dto.screenshots) ? dto.screenshots.slice(0, 15) : [];
    const validatedParts = rawParts
      .filter((p) => p && typeof p.dataUrl === 'string' && p.dataUrl.trim().length > 0)
      .map((p, idx) => ({
        slotIndex: Number(p.slotIndex) || idx + 1,
        expectedAmount: typeof p.expectedAmount === 'number' ? round2(p.expectedAmount) : undefined,
        label: p.label ? String(p.label).slice(0, 60) : `Part ${idx + 1}`,
        dataUrl: String(p.dataUrl).trim(),
        fileName: p.fileName ? String(p.fileName).slice(0, 120) : undefined,
        utrNumber: p.utrNumber ? String(p.utrNumber).trim().slice(0, 80) : undefined,
      }));

    for (const part of validatedParts) {
      if (!part.dataUrl.startsWith('data:image/')) {
        return { success: false, error: `Uploaded file for ${part.label || 'payment proof'} must be a valid image.` };
      }
    }

    if (cleanScreenshot && !cleanScreenshot.startsWith('data:image/')) {
      return { success: false, error: 'Uploaded screenshot must be a valid image file.' };
    }

    const partUtrs = validatedParts.map((p) => p.utrNumber || '').filter((u) => u.length >= 4);
    const effectiveUtr = cleanUtr || partUtrs.join(', ');

    if (manualConfig.utrRequired !== false) {
      if (effectiveUtr.length < 4) {
        return { success: false, error: 'Please enter a valid UTR / Transaction Reference Number.' };
      }
      const mode = manualConfig.utrValidationMode || 'flexible_min4';
      const tokensToCheck = effectiveUtr
        .split(/[\s,;]+/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);

      if (mode === 'strict_12_digit') {
        const invalidTok = tokensToCheck.find((t) => !/^\d{12}$/.test(t));
        if (invalidTok || tokensToCheck.length === 0) {
          return {
            success: false,
            error: 'Strict 12-Digit UTR mode is active: please enter a valid 12-digit numeric UPI UTR/RRN (e.g., 428910553129).',
          };
        }
      } else if (mode === 'alphanumeric_min8') {
        const invalidTok = tokensToCheck.find((t) => !/^[A-Z0-9]{8,24}$/.test(t));
        if (invalidTok || tokensToCheck.length === 0) {
          return {
            success: false,
            error: 'UTR / Bank Reference must be 8–24 alphanumeric characters with no special symbols.',
          };
        }
      }
    }

    let resolvedUpi: {
      upiId: string;
      payeeName?: string;
      customQrImageUrl?: string;
      qrMode?: 'dynamic_upi' | 'custom_image' | 'both';
      poolItemId?: string;
      poolLabel?: string;
    };

    const requestedPoolMatch =
      dto.paidToPoolItemId && Array.isArray(manualConfig.upiPool)
        ? manualConfig.upiPool.find((p) => p.id === dto.paidToPoolItemId && p.isActive)
        : dto.paidToUpiId && Array.isArray(manualConfig.upiPool)
          ? manualConfig.upiPool.find((p) => p.upiId.trim().toLowerCase() === dto.paidToUpiId!.trim().toLowerCase() && p.isActive)
          : undefined;

    if (requestedPoolMatch) {
      resolvedUpi = {
        upiId: requestedPoolMatch.upiId.trim(),
        payeeName: requestedPoolMatch.payeeName?.trim() || manualConfig.upiPayeeName,
        customQrImageUrl: requestedPoolMatch.customQrImageUrl?.trim() || manualConfig.customQrImageUrl,
        qrMode:
          requestedPoolMatch.qrMode && requestedPoolMatch.qrMode !== 'inherit'
            ? requestedPoolMatch.qrMode
            : manualConfig.qrMode,
        poolItemId: requestedPoolMatch.id,
        poolLabel: requestedPoolMatch.label?.trim() || requestedPoolMatch.payeeName?.trim() || requestedPoolMatch.upiId.trim(),
      };
    } else if (dto.paidToUpiId && dto.paidToUpiId.trim() === manualConfig.upiId?.trim()) {
      resolvedUpi = {
        upiId: manualConfig.upiId.trim(),
        payeeName: manualConfig.upiPayeeName,
        customQrImageUrl: manualConfig.customQrImageUrl,
        qrMode: manualConfig.qrMode,
      };
    } else if (link.assignedUpiId) {
      const poolMatch = Array.isArray(manualConfig.upiPool)
        ? manualConfig.upiPool.find((p) => p.id === link.assignedPoolItemId || p.upiId.trim() === link.assignedUpiId?.trim())
        : undefined;
      resolvedUpi = {
        upiId: link.assignedUpiId,
        poolItemId: link.assignedPoolItemId || poolMatch?.id,
        poolLabel: link.assignedUpiLabel || poolMatch?.label || poolMatch?.payeeName,
        customQrImageUrl: poolMatch?.customQrImageUrl || manualConfig.customQrImageUrl,
        qrMode: poolMatch?.qrMode && poolMatch.qrMode !== 'inherit' ? poolMatch.qrMode : manualConfig.qrMode,
      };
    } else {
      resolvedUpi = this.resolveManualUpi(account, chosenPayAmount, true, false, { brandId: link.brandId });
    }

    const effectiveCustomQr = resolvedUpi.customQrImageUrl || manualConfig.customQrImageUrl;
    const limitAmt = Math.max(100, Number(manualConfig.galleryQrMaxPerTx || 2000));
    const supportsGallerySplit =
      manualConfig.galleryQrLimitEnabled !== false &&
      (manualConfig.qrMode === 'custom_image' || manualConfig.qrMode === 'both') &&
      Boolean(effectiveCustomQr?.trim()) &&
      totalPaidExpected > limitAmt;

    const expectedSplitCount = supportsGallerySplit ? Math.min(15, Math.ceil(totalPaidExpected / limitAmt)) : 1;

    const isScreenshotRequired = manualConfig.screenshotMode
      ? manualConfig.screenshotMode === 'required'
      : manualConfig.screenshotRequired !== false;

    if (isScreenshotRequired) {
      if (methodChoice === 'qr_gallery_split' && supportsGallerySplit && manualConfig.galleryQrRequireAllScreenshots !== false) {
        if (validatedParts.length < expectedSplitCount) {
          return {
            success: false,
            error: `As per UPI Gallery limits (max ₹${limitAmt}/tx), please upload all ${expectedSplitCount} payment screenshots.`,
          };
        }
      } else if (validatedParts.length === 0 && !cleanScreenshot) {
        return { success: false, error: 'Please upload a payment screenshot for verification.' };
      }
    }

    const allUtrTokens = Array.from(
      new Set(
        [cleanUtr, ...partUtrs]
          .flatMap((s) => s.split(/[\s,;]+/))
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s.length >= 4)
      )
    );

    const blockPendingUtr = manualConfig.blockDuplicateUtrPending !== false;
    const duplicateUtrMatch = this.findDuplicateUtr(links, allUtrTokens, link.id, blockPendingUtr);
    if (duplicateUtrMatch) {
      return {
        success: false,
        error:
          duplicateUtrMatch.status === 'REVIEW_REQUIRED'
            ? 'This UTR / reference number is already submitted and under review on another order.'
            : 'One of the entered UTR / reference numbers has already been verified for another payment.',
      };
    }

    const uploadedHashes = [
      ...(cleanScreenshot ? [this.computeScreenshotHash(cleanScreenshot)] : []),
      ...validatedParts.map((p) => this.computeScreenshotHash(p.dataUrl)),
    ].filter((h): h is string => Boolean(h));

    if (manualConfig.blockDuplicateScreenshotHash !== false && uploadedHashes.length > 0) {
      const dupImgLink = this.findDuplicateScreenshotHash(links, uploadedHashes, link.id);
      if (dupImgLink) {
        return {
          success: false,
          error: 'Duplicate payment screenshot detected. This image has already been used on another order.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    const previousStatus = link.status;

    if (link.manualSubmission) {
      link.manualSubmissionHistory = Array.isArray(link.manualSubmissionHistory)
        ? [...link.manualSubmissionHistory, link.manualSubmission].slice(-20)
        : [link.manualSubmission];
    }

    const primaryScreenshot = validatedParts[0]?.dataUrl || cleanScreenshot || undefined;
    const primaryHash = uploadedHashes[0] || this.computeScreenshotHash(primaryScreenshot);

    const submission: ManualSubmission = {
      id: 'msub_' + crypto.randomBytes(6).toString('hex'),
      utrNumber: effectiveUtr || 'NO-UTR-PROVIDED',
      screenshotDataUrl: primaryScreenshot,
      screenshotHash: primaryHash,
      screenshots: validatedParts.length > 0 ? validatedParts : undefined,
      paymentMethodChoice: methodChoice,
      payerNote: cleanNote || undefined,
      amountPaid: chosenPayFormatted,
      baseAmount: chosenPayAmount,
      convenienceFeeAmount: pricing.convenienceFeeAmount,
      assignedUpiId: resolvedUpi.upiId,
      assignedPoolItemId: resolvedUpi.poolItemId,
      assignedUpiLabel: resolvedUpi.poolLabel,
      submittedAt: nowIso,
      submittedIp: dto.submittedIp,
      status: 'PENDING_REVIEW',
    };

    const prevUpiBeforeSubmit = link.assignedUpiId;
    link.manualSubmission = submission;
    link.assignedUpiId = resolvedUpi.upiId;
    link.assignedPoolItemId = resolvedUpi.poolItemId;
    link.assignedUpiLabel = resolvedUpi.poolLabel;
    link.convenienceFeeAmount = pricing.convenienceFeeAmount;
    link.uniquePaisaOffset = pricing.uniquePaisaOffset;
    link.exactPayableAmount = pricing.exactPayableAmount;

    if (resolvedUpi.poolItemId) {
      this.creditManualUpiUsage(account.id, resolvedUpi.poolItemId, 0, { recordHitOnly: true });
    }

    this.recordUpiHistory(link, {
      event: 'proof_submitted',
      previousUpiId: prevUpiBeforeSubmit !== resolvedUpi.upiId ? prevUpiBeforeSubmit : undefined,
      newUpiId: resolvedUpi.upiId,
      poolLabel: resolvedUpi.poolLabel,
      poolItemId: resolvedUpi.poolItemId,
      qrMode: resolvedUpi.qrMode,
      amount: totalPaidExpected,
      reason: `Customer submitted proof (${methodChoice}) • UTR ${submission.utrNumber}`,
    });
    link.activePayAmount = chosenPayAmount;
    link.gatewayOrderNo = effectiveUtr || link.gatewayOrderNo || `MAN-${Date.now()}`;
    link.status = 'REVIEW_REQUIRED';
    link.updatedAt = nowIso;
    Database.savePaymentLinks(links);

    const txs = Database.getTransactions();
    txs.unshift({
      id: 'tx_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      merchantOrderNo: link.merchantOrderNo,
      gatewayOrderNo: link.gatewayOrderNo || undefined,
      amount: chosenPayAmount,
      currency: link.currency,
      status: 'REVIEW_REQUIRED',
      gatewayResponseRaw: JSON.stringify({
        mode: 'manual_proof_submitted',
        submissionId: submission.id,
        paymentMethodChoice: methodChoice,
        utrNumber: submission.utrNumber,
        payerNote: submission.payerNote,
        amountPaid: chosenPayFormatted,
        assignedUpiId: resolvedUpi.upiId,
        screenshotCount: validatedParts.length > 0 ? validatedParts.length : primaryScreenshot ? 1 : 0,
        submittedAt: nowIso,
      }),
      createdAt: nowIso,
    });
    Database.saveTransactions(txs);

    const history = Database.getPaymentStatusHistory();
    history.unshift({
      id: 'psh_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      previousStatus,
      newStatus: 'REVIEW_REQUIRED',
      source: 'CHECKOUT_START',
      reason: `Customer submitted manual transfer proof for ₹${chosenPayFormatted} (${
        validatedParts.length > 1 ? `${validatedParts.length} screenshots, ` : ''
      }UTR: ${submission.utrNumber})`,
      actor: 'Customer Checkout',
      createdAt: nowIso,
    });
    Database.savePaymentStatusHistory(history);

    void AlertService.dispatchEvent('proof_submitted', link, {
      paidNow: chosenPayAmount,
      utr: submission.utrNumber,
    }).catch(() => {});
    void CrmWebhookService.dispatchEvent('proof_submitted', link, {
      paidNow: chosenPayAmount,
      utr: submission.utrNumber,
    }).catch(() => {});

    void TelegramBotService.sendProofPhotoNotification(link, chosenPayAmount, submission.utrNumber);

    return { success: true, link };
  }

  /**
   * Admin verifies (Approve / Reject) a customer's manual UPI payment proof (handles partial installments)
   */
  public static verifyManualPayment(
    linkId: string,
    dto: {
      action: 'approve' | 'reject';
      note?: string;
      utrNumber?: string;
      approvedAmount?: number;
      autoMatchedByBankSync?: boolean;
      adminId: string;
      adminUsername: string;
    }
  ): { success: boolean; link?: PaymentLink; error?: string } {
    const links = Database.getPaymentLinks();
    const link = links.find((l) => l.id === linkId || l.token === linkId);

    if (!link) {
      return { success: false, error: 'Payment link not found.' };
    }

    if (link.status === 'SUCCESS' && dto.action === 'approve') {
      return { success: false, error: 'This payment link is already marked SUCCESS.' };
    }

    const nowIso = new Date().toISOString();
    const previousStatus = link.status;
    const cleanNote = (dto.note || '').trim();

    if (dto.action === 'approve') {
      const finalUtr =
        (dto.utrNumber || '').trim() ||
        link.manualSubmission?.utrNumber ||
        link.gatewayOrderNo ||
        `MAN-APPROVED-${Date.now()}`;

      const utrTokens = finalUtr
        .split(/[\s,;]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length >= 4);

      const duplicateApproved = this.findDuplicateUtr(links, utrTokens, link.id);
      if (duplicateApproved) {
        return {
          success: false,
          error: `UTR "${finalUtr}" is already approved on order ${duplicateApproved.merchantOrderNo}.`,
        };
      }

      const currentRemaining = link.remainingAmount !== undefined
        ? round2(link.remainingAmount)
        : round2(Math.max(0, link.amount - (link.paidAmount || 0)));

      let paidNow = round2(
        dto.approvedAmount !== undefined && dto.approvedAmount > 0
          ? dto.approvedAmount
          : Number(link.manualSubmission?.amountPaid) || Number(link.exactPayableAmount) || Number(link.activePayAmount) || currentRemaining || link.amount
      );
      if (paidNow <= 0) paidNow = currentRemaining || link.amount;

      // Calculate ledger credit amount so convenience fee + unique paisa offset do not distort principal remaining
      let ledgerCreditAmount = paidNow;
      if (
        link.manualSubmission?.baseAmount !== undefined &&
        Math.abs(paidNow - Number(link.manualSubmission.amountPaid || 0)) < 0.05
      ) {
        ledgerCreditAmount = Math.min(currentRemaining, round2(link.manualSubmission.baseAmount));
      } else if (
        link.exactPayableAmount !== undefined &&
        Math.abs(paidNow - link.exactPayableAmount) < 0.05
      ) {
        ledgerCreditAmount = currentRemaining;
      } else if (paidNow >= currentRemaining) {
        ledgerCreditAmount = currentRemaining;
      }

      const approvedSub: ManualSubmission = link.manualSubmission
        ? {
            ...link.manualSubmission,
            utrNumber: finalUtr,
            amountPaid: paidNow.toFixed(2),
            autoMatchedByBankSync: dto.autoMatchedByBankSync ?? link.manualSubmission.autoMatchedByBankSync,
            status: 'APPROVED',
            reviewedAt: nowIso,
            reviewedBy: dto.adminUsername,
            reviewNote: cleanNote || 'Payment verified against bank/UPI statement.',
          }
        : {
            id: 'msub_' + crypto.randomBytes(6).toString('hex'),
            utrNumber: finalUtr,
            amountPaid: paidNow.toFixed(2),
            autoMatchedByBankSync: dto.autoMatchedByBankSync,
            submittedAt: nowIso,
            status: 'APPROVED',
            reviewedAt: nowIso,
            reviewedBy: dto.adminUsername,
            reviewNote: cleanNote || 'Approved manually by administrator.',
          };

      const usedPoolId = approvedSub.assignedPoolItemId || link.assignedPoolItemId;
      this.creditManualUpiUsage(link.activeFallbackGatewayId || link.gatewayAccountId, usedPoolId, paidNow);

      const usedUpiId = approvedSub.assignedUpiId || link.assignedUpiId;

      this.appendSuccessfulInstallment(link, {
        amount: ledgerCreditAmount,
        utrOrRef: finalUtr,
        gatewayOrderNo: finalUtr,
        method: 'manual_upi',
        paidAt: nowIso,
        note: cleanNote || (usedUpiId ? `Verified manual UPI transfer (to ${usedUpiId})` : 'Verified manual UPI transfer'),
        recordedBy: dto.adminUsername,
        screenshotsCount: approvedSub.screenshots?.length || (approvedSub.screenshotDataUrl ? 1 : 0),
        upiId: usedUpiId,
      });

      link.gatewayOrderNo = finalUtr;

      if (link.status === 'PARTIALLY_PAID') {
        link.manualSubmissionHistory = Array.isArray(link.manualSubmissionHistory)
          ? [...link.manualSubmissionHistory, approvedSub].slice(-20)
          : [approvedSub];
        link.manualSubmission = undefined;
        link.assignedUpiId = undefined;
        link.assignedPoolItemId = undefined;
        link.assignedUpiLabel = undefined;
      } else {
        link.manualSubmission = approvedSub;
      }

      if (usedUpiId) {
        this.recordUpiHistory(link, {
          event: 'proof_approved',
          newUpiId: usedUpiId,
          poolItemId: usedPoolId,
          poolLabel: approvedSub.assignedUpiLabel || link.assignedUpiLabel,
          amount: paidNow,
          reason: `Payment approved by ${dto.adminUsername} (UTR: ${finalUtr})`,
        });
      }

      link.updatedAt = nowIso;
      Database.savePaymentLinks(links);

      const txs = Database.getTransactions();
      txs.unshift({
        id: 'tx_' + crypto.randomBytes(6).toString('hex'),
        paymentLinkId: link.id,
        merchantOrderNo: link.merchantOrderNo,
        gatewayOrderNo: finalUtr,
        amount: paidNow,
        currency: link.currency,
        status: link.status,
        reconciledAt: nowIso,
        gatewayResponseRaw: JSON.stringify({
          mode: 'manual_admin_approved',
          utrNumber: finalUtr,
          amountPaid: paidNow,
          remainingAmount: link.remainingAmount,
          reviewedBy: dto.adminUsername,
          reviewNote: cleanNote,
        }),
        createdAt: nowIso,
      });
      Database.saveTransactions(txs);

      const history = Database.getPaymentStatusHistory();
      history.unshift({
        id: 'psh_' + crypto.randomBytes(6).toString('hex'),
        paymentLinkId: link.id,
        previousStatus,
        newStatus: link.status,
        source: 'ADMIN_OVERRIDE',
        reason: `Manual installment ₹${paidNow.toFixed(2)} verified (UTR: ${finalUtr}). Remaining: ₹${(link.remainingAmount ?? 0).toFixed(2)}${cleanNote ? ` — ${cleanNote}` : ''}`,
        actor: dto.adminUsername,
        createdAt: nowIso,
      });
      Database.savePaymentStatusHistory(history);

      Database.appendAuditLog({
        adminId: dto.adminId,
        adminUsername: dto.adminUsername,
        action: link.status === 'PARTIALLY_PAID' ? 'PARTIAL_PAYMENT_APPROVED' : 'MANUAL_PAYMENT_APPROVED',
        entityType: 'PAYMENT_LINK',
        entityId: link.id,
        details: `Approved manual UPI ₹${paidNow.toFixed(2)} for ${link.token} (Status: ${link.status}, UTR: ${finalUtr})`,
      });

      const alertEvent =
        link.status === 'PARTIALLY_PAID'
          ? 'partial_payment'
          : link.linkType === 'settlement'
            ? 'settlement_closed'
            : 'payment_approved';
      void AlertService.dispatchEvent(alertEvent, link, { paidNow, utr: finalUtr }).catch(() => {});
      void CrmWebhookService.dispatchEvent(alertEvent, link, { paidNow, utr: finalUtr }).catch(() => {});

      const tgEvent = link.linkType === 'settlement' && link.status === 'SUCCESS' ? 'ots_settled' : 'payment_approved';
      void TelegramBotService.notifyEvent(
        tgEvent,
        `<b>✅ Payment Approved</b>\n<b>Token:</b> <code>${link.token}</code>\n<b>Amount Paid:</b> ₹${paidNow.toFixed(2)}\n<b>Status:</b> ${link.status}\n<b>UTR:</b> <code>${finalUtr}</code>\n<b>Approved By:</b> ${dto.adminUsername}`
      );

      return { success: true, link };
    }

    // Reject flow -> revert to PARTIALLY_PAID if prior installments exist, else PENDING
    const rejectionReason =
      cleanNote || 'Payment proof could not be verified. Please double-check your UTR number & screenshot and resubmit.';

    if (link.manualSubmission) {
      const rejectedEntry: ManualSubmission = {
        ...link.manualSubmission,
        status: 'REJECTED',
        reviewedAt: nowIso,
        reviewedBy: dto.adminUsername,
        reviewNote: rejectionReason,
      };
      link.manualSubmission = rejectedEntry;
      link.manualSubmissionHistory = Array.isArray(link.manualSubmissionHistory)
        ? [...link.manualSubmissionHistory, rejectedEntry].slice(-20)
        : [rejectedEntry];
    } else {
      link.manualSubmission = {
        id: 'msub_' + crypto.randomBytes(6).toString('hex'),
        utrNumber: link.gatewayOrderNo || 'N/A',
        submittedAt: nowIso,
        status: 'REJECTED',
        reviewedAt: nowIso,
        reviewedBy: dto.adminUsername,
        reviewNote: rejectionReason,
      };
    }

    link.status = (link.paidAmount || 0) > 0 ? 'PARTIALLY_PAID' : 'PENDING';
    link.activePayAmount = undefined;
    link.updatedAt = nowIso;
    Database.savePaymentLinks(links);

    const history = Database.getPaymentStatusHistory();
    history.unshift({
      id: 'psh_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      previousStatus,
      newStatus: link.status,
      source: 'ADMIN_OVERRIDE',
      reason: `Manual payment proof rejected: ${rejectionReason}`,
      actor: dto.adminUsername,
      createdAt: nowIso,
    });
    Database.savePaymentStatusHistory(history);

    Database.appendAuditLog({
      adminId: dto.adminId,
      adminUsername: dto.adminUsername,
      action: 'MANUAL_PAYMENT_REJECTED',
      entityType: 'PAYMENT_LINK',
      entityId: link.id,
      details: `Rejected manual payment proof for ${link.token}: ${rejectionReason}`,
    });

    void AlertService.dispatchEvent('payment_rejected', link, { reason: rejectionReason }).catch(() => {});
    void CrmWebhookService.dispatchEvent('payment_rejected', link, { reason: rejectionReason }).catch(() => {});
    void TelegramBotService.notifyEvent(
      'payment_rejected',
      `<b>❌ Payment Proof Rejected</b>\n<b>Token:</b> <code>${link.token}</code>\n<b>Reason:</b> ${rejectionReason}\n<b>Reviewed By:</b> ${dto.adminUsername}`
    );

    return { success: true, link };
  }

  /**
   * Admin records a partial or full installment manually into the EMI/Partial Ledger
   */
  public static recordManualInstallment(
    linkId: string,
    dto: {
      amount: number;
      utrOrRef?: string;
      note?: string;
      method?: 'manual_upi' | 'gateway' | 'admin_manual';
      paidAt?: string;
      adminId: string;
      adminUsername: string;
    }
  ): { success: boolean; link?: PaymentLink; installment?: InstallmentEntry; error?: string } {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.partialPaymentsEnabled) {
      return { success: false, error: 'Partial / EMI Installment mode is disabled in Admin Feature Control.' };
    }

    const links = Database.getPaymentLinks();
    const link = links.find((l) => l.id === linkId || l.token === linkId);
    if (!link) return { success: false, error: 'Payment link not found.' };

    const amt = round2(dto.amount);
    if (!amt || amt <= 0) return { success: false, error: 'Installment amount must be greater than zero.' };

    const remaining = link.remainingAmount !== undefined
      ? round2(link.remainingAmount)
      : round2(Math.max(0, link.amount - (link.paidAmount || 0)));

    if (link.status === 'SUCCESS' || remaining <= 0) {
      return { success: false, error: 'This payment link is already fully paid.' };
    }
    if (amt > remaining + 0.01) {
      return { success: false, error: `Amount ₹${amt.toFixed(2)} exceeds remaining balance ₹${remaining.toFixed(2)}.` };
    }

    const prevStatus = link.status;
    const nowIso = dto.paidAt || new Date().toISOString();
    const utrRef = (dto.utrOrRef || '').trim() || `LEDGER-${Date.now()}`;

    const inst = this.appendSuccessfulInstallment(link, {
      amount: amt,
      utrOrRef: utrRef,
      gatewayOrderNo: utrRef,
      method: dto.method || 'admin_manual',
      paidAt: nowIso,
      note: dto.note?.trim() || 'Recorded via Admin Partial/EMI Ledger',
      recordedBy: dto.adminUsername,
    });

    link.gatewayOrderNo = utrRef;
    link.updatedAt = new Date().toISOString();
    if (link.manualSubmission?.status === 'PENDING_REVIEW') {
      link.manualSubmission.status = 'APPROVED';
      link.manualSubmission.reviewedAt = new Date().toISOString();
      link.manualSubmission.reviewedBy = dto.adminUsername;
    }
    if (link.status === 'PARTIALLY_PAID' && link.manualSubmission) {
      link.manualSubmissionHistory = Array.isArray(link.manualSubmissionHistory)
        ? [...link.manualSubmissionHistory, link.manualSubmission].slice(-20)
        : [link.manualSubmission];
      link.manualSubmission = undefined;
    }
    Database.savePaymentLinks(links);

    const txs = Database.getTransactions();
    txs.unshift({
      id: 'tx_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      merchantOrderNo: link.merchantOrderNo,
      gatewayOrderNo: utrRef,
      amount: amt,
      currency: link.currency,
      status: link.status,
      reconciledAt: nowIso,
      gatewayResponseRaw: JSON.stringify({
        mode: 'admin_ledger_installment',
        installmentId: inst.id,
        utrOrRef: utrRef,
        amount: amt,
        remainingAfter: link.remainingAmount,
      }),
      createdAt: new Date().toISOString(),
    });
    Database.saveTransactions(txs);

    const history = Database.getPaymentStatusHistory();
    history.unshift({
      id: 'psh_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      previousStatus: prevStatus,
      newStatus: link.status,
      source: 'ADMIN_OVERRIDE',
      reason: `Recorded installment ₹${amt.toFixed(2)} (Ref: ${utrRef}). Remaining: ₹${(link.remainingAmount ?? 0).toFixed(2)}`,
      actor: dto.adminUsername,
      createdAt: new Date().toISOString(),
    });
    Database.savePaymentStatusHistory(history);

    Database.appendAuditLog({
      adminId: dto.adminId,
      adminUsername: dto.adminUsername,
      action: 'INSTALLMENT_RECORDED',
      entityType: 'PAYMENT_LINK',
      entityId: link.id,
      details: `Recorded ₹${amt.toFixed(2)} installment on ${link.token} (New status: ${link.status}, Paid: ₹${link.paidAmount?.toFixed(2)} / ₹${link.amountFormatted})`,
    });

    const alertEvent =
      link.status === 'PARTIALLY_PAID'
        ? 'partial_payment'
        : link.linkType === 'settlement'
          ? 'settlement_closed'
          : 'payment_approved';
    void AlertService.dispatchEvent(alertEvent, link, { paidNow: amt, utr: utrRef }).catch(() => {});
    void CrmWebhookService.dispatchEvent(alertEvent, link, { paidNow: amt, utr: utrRef }).catch(() => {});

    return { success: true, link, installment: inst };
  }

  public static deleteInstallment(
    linkId: string,
    instId: string,
    adminId: string,
    adminUsername: string
  ): { success: boolean; link?: PaymentLink; error?: string } {
    const links = Database.getPaymentLinks();
    const link = links.find((l) => l.id === linkId || l.token === linkId);
    if (!link) return { success: false, error: 'Payment link not found.' };

    const entries = Array.isArray(link.installments) ? link.installments : [];
    const target = entries.find((e) => e.id === instId);
    if (!target) return { success: false, error: 'Installment entry not found.' };

    const prevStatus = link.status;
    link.installments = entries.filter((e) => e.id !== instId);
    const totalPaid = round2(
      link.installments.filter((e) => e.status === 'SUCCESS').reduce((s, e) => s + e.amount, 0)
    );
    link.paidAmount = totalPaid;
    link.remainingAmount = round2(Math.max(0, link.amount - totalPaid));
    if (totalPaid <= 0) {
      link.status = 'PENDING';
      link.paidAt = null;
    } else if (link.remainingAmount > 0.009) {
      link.status = 'PARTIALLY_PAID';
      link.paidAt = null;
    } else {
      link.status = 'SUCCESS';
    }
    link.updatedAt = new Date().toISOString();
    Database.savePaymentLinks(links);

    const history = Database.getPaymentStatusHistory();
    history.unshift({
      id: 'psh_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      previousStatus: prevStatus,
      newStatus: link.status,
      source: 'ADMIN_OVERRIDE',
      reason: `Removed installment ₹${target.amountFormatted} (Ref: ${target.utrOrRef || instId})`,
      actor: adminUsername,
      createdAt: new Date().toISOString(),
    });
    Database.savePaymentStatusHistory(history);

    Database.appendAuditLog({
      adminId,
      adminUsername,
      action: 'INSTALLMENT_DELETED',
      entityType: 'PAYMENT_LINK',
      entityId: link.id,
      details: `Removed installment ${instId} (₹${target.amountFormatted}) from ${link.token}`,
    });

    return { success: true, link };
  }

  /**
   * Process incoming Webhook / Callback from gateway (partial-payment aware)
   */
  public static async processWebhook(
    payload: Record<string, unknown>,
    rawBody: string,
    sourceGateway = 'eaglepay'
  ): Promise<{
    httpCode: number;
    responseBody: string;
    logId: string;
    status: 'SUCCESS' | 'FAILED' | 'IGNORED_DUPLICATE' | 'SIGNATURE_MISMATCH' | 'ORDER_NOT_FOUND';
  }> {
    const mchOrderNo = String(payload.mchOrderNo || '');
    const receivedSign = String(payload.sign || '');

    const links = Database.getPaymentLinks();
    const link =
      links.find(
        (l) =>
          l.merchantOrderNo === mchOrderNo ||
          (l as any).currentGatewayMchOrderNo === mchOrderNo ||
          (((l as any).orderAttempts as string[]) || []).includes(mchOrderNo)
      ) ||
      links.find((l) => Boolean(l.merchantOrderNo) && mchOrderNo.startsWith(l.merchantOrderNo));

    let processingStatus: 'SUCCESS' | 'FAILED' | 'IGNORED_DUPLICATE' | 'SIGNATURE_MISMATCH' | 'ORDER_NOT_FOUND' = 'SUCCESS';
    let calculatedSign = '';
    let isSignatureValid = false;

    if (!link) {
      processingStatus = 'ORDER_NOT_FOUND';
    } else {
      const accounts = Database.getGatewayAccounts();
      const account =
        (link.activeFallbackGatewayId ? accounts.find((a) => a.id === link.activeFallbackGatewayId && a.isActive) : undefined) ||
        accounts.find((a) => a.id === link.gatewayAccountId);

      if (!account) {
        processingStatus = 'FAILED';
      } else {
        const adapter = GatewayFactory.create(account);
        const verification = await adapter.verifyCallback(payload);

        isSignatureValid = verification.isValid;
        calculatedSign = verification.signatureCalculated;

        if (!isSignatureValid) {
          processingStatus = 'SIGNATURE_MISMATCH';
        } else {
          if (link.status === 'SUCCESS') {
            processingStatus = 'IGNORED_DUPLICATE';
          } else {
            const previousStatus = link.status;
            if (verification.status === 'SUCCESS') {
              const attemptAmounts = ((link as any).attemptAmounts as Record<string, number>) || {};
              const alreadyCreditedGateway = link.installments?.some(
                (i) => i.gatewayOrderNo === mchOrderNo || (verification.gatewayOrderNo && i.gatewayOrderNo === verification.gatewayOrderNo)
              );

              if (alreadyCreditedGateway) {
                processingStatus = 'IGNORED_DUPLICATE';
              } else {
                const remaining = link.remainingAmount !== undefined
                  ? round2(link.remainingAmount)
                  : round2(Math.max(0, link.amount - (link.paidAmount || 0)));
                const paidAmt = round2(
                  attemptAmounts[mchOrderNo] ||
                    (verification.amount ? parseFloat(verification.amount) : 0) ||
                    link.activePayAmount ||
                    remaining ||
                    link.amount
                );
                const paidAtIso = verification.paidAt || new Date().toISOString();

                this.appendSuccessfulInstallment(link, {
                  amount: paidAmt,
                  utrOrRef: verification.gatewayOrderNo || mchOrderNo,
                  gatewayOrderNo: verification.gatewayOrderNo || mchOrderNo,
                  method: 'gateway',
                  paidAt: paidAtIso,
                  note: `Gateway callback verified (${mchOrderNo})`,
                  recordedBy: 'Gateway Callback',
                });

                if (verification.gatewayOrderNo) {
                  link.gatewayOrderNo = verification.gatewayOrderNo;
                }
                link.updatedAt = new Date().toISOString();
                Database.savePaymentLinks(links);

                const txs = Database.getTransactions();
                txs.unshift({
                  id: 'tx_' + crypto.randomBytes(6).toString('hex'),
                  paymentLinkId: link.id,
                  merchantOrderNo: mchOrderNo || link.merchantOrderNo,
                  gatewayOrderNo: verification.gatewayOrderNo,
                  amount: paidAmt,
                  currency: verification.currency,
                  status: link.status,
                  callbackReceivedAt: new Date().toISOString(),
                  gatewayResponseRaw: JSON.stringify(payload),
                  createdAt: new Date().toISOString(),
                });
                Database.saveTransactions(txs);

                const history = Database.getPaymentStatusHistory();
                history.unshift({
                  id: 'psh_' + crypto.randomBytes(6).toString('hex'),
                  paymentLinkId: link.id,
                  previousStatus,
                  newStatus: link.status,
                  source: 'WEBHOOK',
                  reason: `Verified callback signature matched (₹${paidAmt.toFixed(2)})`,
                  actor: 'Gateway Callback',
                  createdAt: new Date().toISOString(),
                });
                Database.savePaymentStatusHistory(history);

                const alertEvent =
                  link.status === 'PARTIALLY_PAID'
                    ? 'partial_payment'
                    : link.linkType === 'settlement'
                      ? 'settlement_closed'
                      : 'payment_approved';
                void AlertService.dispatchEvent(alertEvent, link, {
                  paidNow: paidAmt,
                  utr: verification.gatewayOrderNo || mchOrderNo,
                }).catch(() => {});
                void CrmWebhookService.dispatchEvent(alertEvent, link, {
                  paidNow: paidAmt,
                  utr: verification.gatewayOrderNo || mchOrderNo,
                }).catch(() => {});
              }
            } else if (verification.status === 'FAILED') {
              link.status = (link.paidAmount || 0) > 0 ? 'PARTIALLY_PAID' : 'FAILED';
              link.activePayAmount = undefined;
              link.updatedAt = new Date().toISOString();
              Database.savePaymentLinks(links);

              const history = Database.getPaymentStatusHistory();
              history.unshift({
                id: 'psh_' + crypto.randomBytes(6).toString('hex'),
                paymentLinkId: link.id,
                previousStatus,
                newStatus: link.status,
                source: 'WEBHOOK',
                reason: 'Gateway reported payment failed',
                actor: 'Gateway Callback',
                createdAt: new Date().toISOString(),
              });
              Database.savePaymentStatusHistory(history);
            }
          }
        }
      }
    }

    const httpStatusCode = isSignatureValid ? 200 : 400;
    const responseSent = isSignatureValid ? 'success' : 'fail';

    const logId = 'wh_log_' + crypto.randomBytes(6).toString('hex');
    const logEntry: WebhookLog = {
      id: logId,
      sourceGateway,
      endpoint: '/webhooks/eaglepay',
      payload,
      rawBody,
      signatureReceived: receivedSign,
      signatureCalculated: calculatedSign,
      isSignatureValid,
      processingStatus,
      merchantOrderNo: mchOrderNo,
      responseSent,
      httpStatusCode,
      createdAt: new Date().toISOString(),
    };

    const logs = Database.getWebhookLogs();
    logs.unshift(logEntry);
    Database.saveWebhookLogs(logs);

    return {
      httpCode: httpStatusCode,
      responseBody: responseSent,
      logId,
      status: processingStatus,
    };
  }

  public static async queryAndUpdateStatus(
    paymentLinkId: string,
    actor = 'admin'
  ): Promise<{ success: boolean; status: PaymentStatus; message: string }> {
    const links = Database.getPaymentLinks();
    const link = links.find((l) => l.id === paymentLinkId);

    if (!link) {
      return { success: false, status: 'FAILED', message: 'Payment link not found.' };
    }

    if (link.status === 'SUCCESS') {
      return { success: true, status: 'SUCCESS', message: 'Payment is already confirmed and verified.' };
    }

    const accounts = Database.getGatewayAccounts();
    const primaryAccount = accounts.find((a) => a.id === link.gatewayAccountId);
    const activeFallback = link.activeFallbackGatewayId
      ? accounts.find((a) => a.id === link.activeFallbackGatewayId && a.isActive)
      : undefined;
    const account = activeFallback || primaryAccount;
    if (!account) {
      return { success: false, status: link.status, message: 'Gateway account not found.' };
    }

    if (account.adapter === 'manual') {
      return {
        success: true,
        status: link.status,
        message: `Manual gateway status: ${link.status}`,
      };
    }

    const adapter = GatewayFactory.create(account);
    const orderNoToQuery = (link as any).currentGatewayMchOrderNo || link.merchantOrderNo;
    const queryResult = await adapter.queryPaymentStatus(orderNoToQuery);

    if (!queryResult.success) {
      return { success: false, status: link.status, message: queryResult.errorMessage || 'Gateway status check failed' };
    }

    const previousStatus = link.status;
    let updated = false;

    if (queryResult.status === 'SUCCESS') {
      const attemptAmounts = ((link as any).attemptAmounts as Record<string, number>) || {};
      const remaining = link.remainingAmount !== undefined
        ? round2(link.remainingAmount)
        : round2(Math.max(0, link.amount - (link.paidAmount || 0)));
      const paidAmt = round2(attemptAmounts[orderNoToQuery] || link.activePayAmount || remaining || link.amount);
      this.appendSuccessfulInstallment(link, {
        amount: paidAmt,
        utrOrRef: queryResult.gatewayOrderNo || orderNoToQuery,
        gatewayOrderNo: queryResult.gatewayOrderNo || orderNoToQuery,
        method: 'gateway',
        paidAt: new Date().toISOString(),
        note: 'Active gateway recheck confirmed payment',
        recordedBy: actor,
      });
      if (queryResult.gatewayOrderNo) {
        link.gatewayOrderNo = queryResult.gatewayOrderNo;
      }
      updated = true;
    } else if (queryResult.status === 'FAILED') {
      link.status = (link.paidAmount || 0) > 0 ? 'PARTIALLY_PAID' : 'FAILED';
      updated = true;
    }

    if (updated) {
      link.updatedAt = new Date().toISOString();
      Database.savePaymentLinks(links);

      const history = Database.getPaymentStatusHistory();
      history.unshift({
        id: 'psh_' + crypto.randomBytes(6).toString('hex'),
        paymentLinkId: link.id,
        previousStatus,
        newStatus: link.status,
        source: 'MANUAL_RECHECK',
        reason: 'Active query to gateway confirmed new status',
        actor,
        createdAt: new Date().toISOString(),
      });
      Database.savePaymentStatusHistory(history);
    }

    return {
      success: true,
      status: link.status,
      message: `Status checked: ${link.status}`,
    };
  }
}
