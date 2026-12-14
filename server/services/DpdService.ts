import { DpdLateFeeConfig, PaymentLink } from '../types.js';
import { FeatureService } from './FeatureService.js';

export interface DpdCalculationResult {
  dpdDays: number;
  chargeableDays: number;
  lateFeeAmount: number;
  totalPayableWithFee: number;
  label: string;
  applied: boolean;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseDateMidnightMs(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support YYYY-MM-DD or ISO timestamps
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
    if (y && m && d) {
      return new Date(y, m - 1, d).getTime();
    }
  }

  // Support DD/MM/YY or DD/MM/YYYY
  const slashMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slashMatch) {
    const day = parseInt(slashMatch[1], 10);
    const month = parseInt(slashMatch[2], 10);
    let year = parseInt(slashMatch[3], 10);
    if (year < 100) year += 2000;
    const dt = new Date(year, month - 1, day);
    if (!isNaN(dt.getTime())) return dt.getTime();
  }

  const fallback = new Date(trimmed);
  if (!isNaN(fallback.getTime())) {
    return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate()).getTime();
  }
  return null;
}

export class DpdService {
  public static calculateForLink(
    link: PaymentLink,
    configOverride?: DpdLateFeeConfig,
    dpdFeatureEnabledOverride?: boolean
  ): DpdCalculationResult {
    const flags = FeatureService.getFeatureFlags();
    const featureEnabled =
      dpdFeatureEnabledOverride !== undefined ? dpdFeatureEnabledOverride : flags.dpdLateFeeEnabled;
    const config = configOverride || FeatureService.getDpdConfig();

    const baseRemaining =
      link.remainingAmount !== undefined
        ? round2(link.remainingAmount)
        : round2(Math.max(0, link.amount - (link.paidAmount || 0)));

    const empty: DpdCalculationResult = {
      dpdDays: 0,
      chargeableDays: 0,
      lateFeeAmount: 0,
      totalPayableWithFee: baseRemaining,
      label: config.feeLabel || 'Overdue Late Fee (DPD)',
      applied: false,
    };

    if (!featureEnabled || !config.enabled) {
      return empty;
    }

    let dpdDays = 0;
    if (typeof link.dpdOverrideDays === 'number' && !isNaN(link.dpdOverrideDays) && link.dpdOverrideDays >= 0) {
      dpdDays = Math.floor(link.dpdOverrideDays);
    } else if (link.dueDate) {
      const dueMs = parseDateMidnightMs(link.dueDate);
      if (dueMs !== null) {
        const now = new Date();
        const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        dpdDays = Math.max(0, Math.floor((todayMs - dueMs) / 86400000));
      }
    }

    if (link.dpdWaived || link.status === 'SUCCESS' || dpdDays <= 0) {
      return {
        ...empty,
        dpdDays,
      };
    }

    const graceDays = Math.max(0, Math.floor(Number(config.graceDays) || 0));
    const chargeableDays = Math.max(0, dpdDays - graceDays);
    if (chargeableDays <= 0 || baseRemaining <= 0) {
      return {
        ...empty,
        dpdDays,
        chargeableDays: 0,
      };
    }

    let rawFee = 0;
    const rate = Math.max(0, Number(config.feeRate) || 0);

    if (config.feeType === 'percent_per_day') {
      rawFee = baseRemaining * (rate / 100) * chargeableDays;
    } else if (config.feeType === 'tiered_slabs' && Array.isArray(config.slabs) && config.slabs.length > 0) {
      for (let day = 1; day <= chargeableDays; day++) {
        const slab =
          config.slabs.find((s) => day >= Number(s.minDay) && day <= Number(s.maxDay)) ||
          config.slabs[config.slabs.length - 1];
        rawFee += Math.max(0, Number(slab?.feePerDay || 0));
      }
    } else {
      rawFee = rate * chargeableDays;
    }

    const maxCapPct = Math.max(0, Number(config.maxCapPercent) || 0);
    if (maxCapPct > 0) {
      const maxCapAmount = baseRemaining * (maxCapPct / 100);
      rawFee = Math.min(rawFee, maxCapAmount);
    }

    const lateFeeAmount = round2(Math.max(0, rawFee));
    const applied = Boolean(config.autoApplyToCheckout && lateFeeAmount > 0);
    const totalPayableWithFee = applied ? round2(baseRemaining + lateFeeAmount) : baseRemaining;

    return {
      dpdDays,
      chargeableDays,
      lateFeeAmount,
      totalPayableWithFee,
      label: config.feeLabel || 'Overdue Late Fee (DPD)',
      applied,
    };
  }
}
