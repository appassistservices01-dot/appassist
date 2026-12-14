import { BankAlertSyncRecord, PaymentLink } from '../types.js';
import { Database } from '../db/database.js';
import { FeatureService } from './FeatureService.js';
import { PaymentOrchestrator } from './PaymentOrchestrator.js';

export interface ParsedBankAlert {
  rawText: string;
  amount?: number;
  utr?: string;
}

export class BankAlertParser {
  /**
   * Extract amount (INR) and 12-digit UTR / RRN / Transaction Reference from bank/UPI SMS or email text.
   */
  public static parseText(rawText: string): ParsedBankAlert {
    const text = String(rawText || '').trim();
    if (!text) return { rawText: '' };

    // Match INR currency amounts: Rs. 2,500.00 | INR 2000 | ₹3,000 | credited with 2500.00
    let amount: number | undefined;
    const amountPatterns = [
      /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
      /(?:credited|received|deposited|amount|amt)\s*(?:of|with|by|:|-)?\s*(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    ];
    for (const pattern of amountPatterns) {
      const m = text.match(pattern);
      if (m?.[1]) {
        const parsed = parseFloat(m[1].replace(/,/g, ''));
        if (!Number.isNaN(parsed) && parsed > 0) {
          amount = Math.round(parsed * 100) / 100;
          break;
        }
      }
    }

    // Match UTR / RRN / UPI Ref (typically 12 digits, or alphanumeric after label)
    let utr: string | undefined;
    const utrPatterns = [
      /(?:utr|rrn|ref(?:\s*no)?|upi\s*ref|txn\s*id|imob)\s*(?:no\.?|#|:|-|is)?\s*([A-Z0-9]{8,22})/i,
      /\b(\d{12})\b/,
    ];
    for (const pattern of utrPatterns) {
      const m = text.match(pattern);
      if (m?.[1]) {
        utr = m[1].trim().toUpperCase();
        break;
      }
    }

    return { rawText: text, amount, utr };
  }

  private static normalizeUtr(val?: string): string {
    return String(val || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  public static async parseAndMatchBatch(
    rawTexts: string[],
    source: 'webhook' | 'admin_batch',
    options?: { autoApprove?: boolean; actor?: string }
  ): Promise<{ records: BankAlertSyncRecord[]; summary: { total: number; autoApproved: number; matchedReview: number; noMatch: number; invalid: number } }> {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.bankUtrAutoMatchEnabled) {
      throw new Error('Bank/UPI Email/SMS UTR Auto-Match feature is currently disabled in Settings.');
    }

    const settings = Database.getSystemSettings();
    const shouldAutoApprove =
      options?.autoApprove !== undefined
        ? Boolean(options.autoApprove)
        : settings.autoApproveBankUtrMatch !== false;
    const actor = options?.actor || (source === 'webhook' ? 'Bank Alert Webhook' : 'Bank UTR Sync');

    const results: BankAlertSyncRecord[] = [];
    let autoApproved = 0;
    let matchedReview = 0;
    let noMatch = 0;
    let invalid = 0;

    for (const raw of rawTexts) {
      const trimmed = String(raw || '').trim();
      if (!trimmed) continue;

      const parsed = this.parseText(trimmed);
      if (!parsed.utr && !parsed.amount) {
        invalid++;
        results.push(
          Database.appendBankSyncLog({
            rawText: trimmed.slice(0, 500),
            outcome: 'INVALID_FORMAT',
            details: 'Could not extract UTR/RRN or INR amount from alert text.',
            source,
          })
        );
        continue;
      }

      const normUtr = this.normalizeUtr(parsed.utr);
      const links = Database.getPaymentLinks();

      // 1. Check if UTR already credited inside installments or approved manual submissions
      const alreadyPaidLink = links.find((l) => {
        if (normUtr && l.installments?.some((inst) => inst.status === 'SUCCESS' && this.normalizeUtr(inst.utrOrRef) === normUtr)) {
          return true;
        }
        if (
          normUtr &&
          l.manualSubmission?.status === 'APPROVED' &&
          this.normalizeUtr(l.manualSubmission.utrNumber) === normUtr
        ) {
          return true;
        }
        return false;
      });

      if (alreadyPaidLink) {
        results.push(
          Database.appendBankSyncLog({
            rawText: trimmed.slice(0, 500),
            extractedAmount: parsed.amount,
            extractedUtr: parsed.utr,
            matchedLinkId: alreadyPaidLink.id,
            matchedToken: alreadyPaidLink.token,
            outcome: 'ALREADY_PAID',
            details: `UTR ${parsed.utr} already reconciled on ${alreadyPaidLink.token}.`,
            source,
          })
        );
        continue;
      }

      // 2. Priority match: REVIEW_REQUIRED link whose submitted UTR matches
      let candidate: PaymentLink | undefined;
      if (normUtr) {
        candidate = links.find(
          (l) =>
            l.status === 'REVIEW_REQUIRED' &&
            l.manualSubmission &&
            (this.normalizeUtr(l.manualSubmission.utrNumber) === normUtr ||
              l.manualSubmission.screenshots?.some((s) => this.normalizeUtr(s.utrNumber) === normUtr))
        );
      }

      if (candidate) {
        const expectedAmt = Number(
          candidate.manualSubmission?.amountPaid ||
            candidate.exactPayableAmount ||
            candidate.activePayAmount ||
            candidate.remainingAmount ||
            candidate.amount
        );
        const amountMatches =
          parsed.amount === undefined ||
          Math.abs(parsed.amount - expectedAmt) < 1 ||
          (candidate.exactPayableAmount !== undefined && Math.abs(parsed.amount - candidate.exactPayableAmount) < 1);

        if (shouldAutoApprove && amountMatches) {
          PaymentOrchestrator.verifyManualPayment(candidate.id, {
            action: 'approve',
            note: `Auto-verified via ${actor} (UTR: ${parsed.utr || 'matched'}${parsed.amount ? `, ₹${parsed.amount}` : ''})`,
            utrNumber: parsed.utr || candidate.manualSubmission?.utrNumber,
            approvedAmount: parsed.amount,
            autoMatchedByBankSync: true,
            adminId: 'system_bank_sync',
            adminUsername: actor,
          });
          autoApproved++;
          results.push(
            Database.appendBankSyncLog({
              rawText: trimmed.slice(0, 500),
              extractedAmount: parsed.amount,
              extractedUtr: parsed.utr,
              matchedLinkId: candidate.id,
              matchedToken: candidate.token,
              outcome: 'AUTO_APPROVED',
              details: `UTR & amount matched and auto-approved on ${candidate.token} (₹${expectedAmt.toFixed(2)}).`,
              source,
            })
          );
        } else {
          matchedReview++;
          results.push(
            Database.appendBankSyncLog({
              rawText: trimmed.slice(0, 500),
              extractedAmount: parsed.amount,
              extractedUtr: parsed.utr,
              matchedLinkId: candidate.id,
              matchedToken: candidate.token,
              outcome: 'MATCHED_REVIEW',
              details: amountMatches
                ? `UTR matched ${candidate.token}; awaiting manual approval (auto-approve disabled).`
                : `UTR matched ${candidate.token}, but amount ₹${parsed.amount} differs from expected ₹${expectedAmt.toFixed(2)}.`,
              source,
            })
          );
        }
        continue;
      }

      // 3. Secondary match: open manual link with exact remaining, activePayAmount, or unique exactPayableAmount
      if (parsed.amount !== undefined) {
        const accounts = Database.getGatewayAccounts();
        const manualAccountMap = new Map(accounts.filter((a) => a.adapter === 'manual').map((a) => [a.id, a]));
        const openCandidates = links.filter((l) => {
          const isManualPrimary = manualAccountMap.has(l.gatewayAccountId);
          const isManualFallback = l.activeFallbackGatewayId ? manualAccountMap.has(l.activeFallbackGatewayId) : false;
          if (!isManualPrimary && !isManualFallback) return false;
          if (!['CREATED', 'PENDING', 'PARTIALLY_PAID', 'REVIEW_REQUIRED'].includes(l.status)) return false;
          const rem = Number(l.remainingAmount ?? l.amount - (l.paidAmount || 0));
          return (
            Math.abs(rem - parsed.amount!) < 0.05 ||
            Math.abs((l.activePayAmount || rem) - parsed.amount!) < 0.05 ||
            (l.exactPayableAmount !== undefined && Math.abs(l.exactPayableAmount - parsed.amount!) < 0.005)
          );
        });

        if (openCandidates.length === 1) {
          const matchLink = openCandidates[0];
          const acc = manualAccountMap.get(matchLink.activeFallbackGatewayId || matchLink.gatewayAccountId);
          const isUniquePaisaExactMatch =
            Boolean(matchLink.uniquePaisaOffset && matchLink.uniquePaisaOffset > 0) ||
            Boolean(acc?.extraConfig?.manualConfig?.uniquePaisaEnabled);
          const exactPayable = Number(matchLink.exactPayableAmount ?? matchLink.remainingAmount ?? matchLink.amount);
          const exactMatchHit =
            isUniquePaisaExactMatch &&
            !Number.isInteger(parsed.amount) &&
            Math.abs(exactPayable - parsed.amount) < 0.005;

          if (exactMatchHit && shouldAutoApprove) {
            const approveRes = PaymentOrchestrator.verifyManualPayment(matchLink.id, {
              action: 'approve',
              note: `Instant Unique-Paisa Auto-Reconcile via ${actor} (Matched exact ₹${parsed.amount.toFixed(2)}, UTR: ${parsed.utr || 'N/A'})`,
              utrNumber: parsed.utr || `PAISA-SYNC-${Date.now()}`,
              approvedAmount: parsed.amount,
              autoMatchedByBankSync: true,
              adminId: 'system_bank_sync',
              adminUsername: actor,
            });
            if (approveRes.success) {
              autoApproved++;
              results.push(
                Database.appendBankSyncLog({
                  rawText: trimmed.slice(0, 500),
                  extractedAmount: parsed.amount,
                  extractedUtr: parsed.utr,
                  matchedLinkId: matchLink.id,
                  matchedToken: matchLink.token,
                  outcome: 'AUTO_APPROVED',
                  details: `Unique Paisa fingerprint ₹${parsed.amount.toFixed(2)} uniquely matched & auto-approved ${matchLink.token}.`,
                  source,
                })
              );
              continue;
            }
          }

          matchedReview++;
          results.push(
            Database.appendBankSyncLog({
              rawText: trimmed.slice(0, 500),
              extractedAmount: parsed.amount,
              extractedUtr: parsed.utr,
              matchedLinkId: matchLink.id,
              matchedToken: matchLink.token,
              outcome: 'MATCHED_REVIEW',
              details: `Unique open manual link ${matchLink.token} matches ₹${parsed.amount.toFixed(2)} (awaiting review/approval).`,
              source,
            })
          );
          continue;
        }
      }

      noMatch++;
      results.push(
        Database.appendBankSyncLog({
          rawText: trimmed.slice(0, 500),
          extractedAmount: parsed.amount,
          extractedUtr: parsed.utr,
          outcome: 'NO_MATCH',
          details: `No matching payment link found for UTR ${parsed.utr || 'N/A'} / ₹${parsed.amount?.toFixed(2) || 'N/A'}.`,
          source,
        })
      );
    }

    return {
      records: results,
      summary: {
        total: results.length,
        autoApproved,
        matchedReview,
        noMatch,
        invalid,
      },
    };
  }
}
