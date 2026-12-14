import { Customer, PaymentLink, RiskAssessment, RiskSignal } from '../types.js';
import { FeatureService } from './FeatureService.js';
import { DpdService } from './DpdService.js';

function cleanMobile(raw?: string): string {
  return (raw || '').replace(/\D/g, '').slice(-10);
}

function getLevelFromScore(score: number): RiskAssessment['level'] {
  if (score >= 70) return 'CRITICAL';
  if (score >= 45) return 'HIGH';
  if (score >= 20) return 'MEDIUM';
  return 'LOW';
}

export class RiskService {
  public static assessCustomer(
    customer: Customer,
    allCustomers: Customer[],
    allLinks: PaymentLink[]
  ): RiskAssessment {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.riskScoringEnabled) {
      return { score: 0, level: 'LOW', reasons: [] };
    }

    const reasons: RiskSignal[] = [];
    let score = 0;

    const custLinks = allLinks.filter((l) => l.customerId === customer.id);
    const mobile10 = cleanMobile(customer.mobile);

    // 1. Duplicate mobile across distinct customer profiles
    if (mobile10.length >= 8) {
      const mobileMatches = allCustomers.filter(
        (c) => c.id !== customer.id && cleanMobile(c.mobile) === mobile10
      );
      if (mobileMatches.length > 0) {
        score += 25;
        reasons.push({
          code: 'DUPLICATE_MOBILE',
          title: 'Duplicate Mobile Number',
          detail: `Mobile ${customer.mobile} matches ${mobileMatches.length} other customer record(s): ${mobileMatches
            .slice(0, 2)
            .map((m) => m.fullName)
            .join(', ')}.`,
          severity: 'medium',
        });
      }
    }

    // 2. Duplicate PAN across different borrower names
    const pan = (customer.panNumber || custLinks.find((l) => l.panNumber)?.panNumber || '').trim().toUpperCase();
    if (pan && pan.length >= 8) {
      const panConflicts = allCustomers.filter(
        (c) =>
          c.id !== customer.id &&
          c.panNumber &&
          c.panNumber.trim().toUpperCase() === pan &&
          c.fullName.trim().toLowerCase() !== customer.fullName.trim().toLowerCase()
      );
      if (panConflicts.length > 0) {
        score += 35;
        reasons.push({
          code: 'DUPLICATE_PAN',
          title: 'PAN Linked to Multiple Borrowers',
          detail: `PAN ${pan} also appears under different borrower name(s): ${panConflicts
            .slice(0, 2)
            .map((c) => c.fullName)
            .join(', ')}.`,
          severity: 'high',
        });
      }
    }

    // 3. Proof rejections across customer links
    let rejectedCount = 0;
    for (const l of custLinks) {
      if (l.manualSubmission?.status === 'REJECTED') rejectedCount++;
      if (Array.isArray(l.manualSubmissionHistory)) {
        rejectedCount += l.manualSubmissionHistory.filter((s) => s.status === 'REJECTED').length;
      }
    }
    if (rejectedCount >= 2) {
      score += 30;
      reasons.push({
        code: 'REPEATED_PROOF_REJECTIONS',
        title: 'Multiple Rejected Payment Proofs',
        detail: `${rejectedCount} manual UPI proof submissions were rejected across this customer's links.`,
        severity: 'high',
      });
    } else if (rejectedCount === 1) {
      score += 12;
      reasons.push({
        code: 'PRIOR_PROOF_REJECTION',
        title: 'Previous Proof Rejection',
        detail: '1 prior manual UPI proof submission was rejected for this borrower.',
        severity: 'low',
      });
    }

    // 4. UTR reuse check across different links
    const customerUtrs = new Set<string>();
    for (const l of custLinks) {
      const subUtrs = [
        l.manualSubmission?.utrNumber,
        ...(l.manualSubmissionHistory || []).map((h) => h.utrNumber),
      ].filter(Boolean) as string[];
      for (const rawUtr of subUtrs) {
        for (const tok of rawUtr.split(/[\s,;]+/)) {
          const clean = tok.trim().toUpperCase();
          if (clean.length >= 6 && !clean.startsWith('NO-UTR')) customerUtrs.add(clean);
        }
      }
    }
    if (customerUtrs.size > 0) {
      const conflictingLinks = allLinks.filter((other) => {
        if (other.customerId === customer.id) return false;
        const otherUtrs = [
          other.gatewayOrderNo,
          other.manualSubmission?.utrNumber,
          ...(other.manualSubmissionHistory || []).map((h) => h.utrNumber),
        ]
          .filter(Boolean)
          .join(' ')
          .toUpperCase();
        return Array.from(customerUtrs).some((u) => otherUtrs.includes(u));
      });
      if (conflictingLinks.length > 0) {
        score += 40;
        reasons.push({
          code: 'DUPLICATE_UTR_REUSE',
          title: 'UTR Reuse Detected Across Accounts',
          detail: `UTR reference matches submission on another link (${conflictingLinks
            .slice(0, 2)
            .map((l) => l.token)
            .join(', ')}).`,
          severity: 'high',
        });
      }
    }

    // 5. Severe Overdue DPD across open links
    let maxDpd = 0;
    for (const l of custLinks) {
      if (l.status === 'SUCCESS') continue;
      const dpd = DpdService.calculateForLink(l);
      if (dpd.dpdDays > maxDpd) maxDpd = dpd.dpdDays;
    }
    if (maxDpd >= 30) {
      score += 20;
      reasons.push({
        code: 'SEVERE_DPD',
        title: 'Severe Overdue Bucket (30+ DPD)',
        detail: `Account has reached ${maxDpd} Days Past Due without closure.`,
        severity: 'medium',
      });
    } else if (maxDpd >= 15) {
      score += 10;
      reasons.push({
        code: 'MODERATE_DPD',
        title: 'Overdue Account (15+ DPD)',
        detail: `Account is currently ${maxDpd} Days Past Due.`,
        severity: 'low',
      });
    }

    // 6. Multi-IP switching across checkout visits
    const ips = new Set<string>();
    for (const l of custLinks) {
      for (const evt of l.visitorEvents || []) {
        if (evt?.ipAddress && evt.ipAddress !== '127.0.0.1') {
          ips.add(String(evt.ipAddress));
        }
      }
    }
    if (ips.size >= 4) {
      score += 20;
      reasons.push({
        code: 'MULTI_IP_ACTIVITY',
        title: 'Multiple Distinct IPs on Checkout',
        detail: `Checkout opened from ${ips.size} distinct IP addresses (${Array.from(ips).slice(0, 3).join(', ')}).`,
        severity: 'medium',
      });
    }

    const cappedScore = Math.min(100, score);
    return {
      score: cappedScore,
      level: getLevelFromScore(cappedScore),
      reasons,
    };
  }

  public static assessPaymentLink(
    link: PaymentLink,
    customer: Customer | undefined,
    allCustomers: Customer[],
    allLinks: PaymentLink[]
  ): RiskAssessment {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.riskScoringEnabled) {
      return { score: 0, level: 'LOW', reasons: [] };
    }

    const base = customer
      ? this.assessCustomer(customer, allCustomers, allLinks)
      : { score: 0, level: 'LOW' as const, reasons: [] as RiskSignal[] };

    const seenCodes = new Set(base.reasons.map((r) => r.code));
    const reasons = [...base.reasons];
    let score = base.score;

    // Link-specific UTR check (in case customer didn't trigger)
    const linkSubUtr = (link.manualSubmission?.utrNumber || '').trim().toUpperCase();
    if (linkSubUtr.length >= 6 && !seenCodes.has('DUPLICATE_UTR_REUSE')) {
      const match = allLinks.find((other) => {
        if (other.id === link.id) return false;
        const pool = [
          other.gatewayOrderNo,
          other.manualSubmission?.utrNumber,
          ...(other.manualSubmissionHistory || []).map((h) => h.utrNumber),
        ]
          .filter(Boolean)
          .join(' ')
          .toUpperCase();
        return pool.includes(linkSubUtr);
      });
      if (match) {
        score += 40;
        reasons.push({
          code: 'DUPLICATE_UTR_REUSE',
          title: 'UTR Reuse Detected',
          detail: `Submitted UTR ${linkSubUtr} also appears on link ${match.token} (${match.merchantOrderNo}).`,
          severity: 'high',
        });
      }
    }

    const dpd = DpdService.calculateForLink(link);
    if (dpd.dpdDays >= 30 && !seenCodes.has('SEVERE_DPD')) {
      score += 20;
      reasons.push({
        code: 'SEVERE_DPD',
        title: 'Severe Overdue Link (30+ DPD)',
        detail: `This payment link is ${dpd.dpdDays} Days Past Due.`,
        severity: 'medium',
      });
    }

    const cappedScore = Math.min(100, score);
    return {
      score: cappedScore,
      level: getLevelFromScore(cappedScore),
      reasons,
    };
  }
}
