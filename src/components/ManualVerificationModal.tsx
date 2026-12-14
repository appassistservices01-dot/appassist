import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api.js';
import { PaymentLink } from '../types/index.js';

interface ManualVerificationModalProps {
  link: PaymentLink;
  onClose: () => void;
  onVerified: () => void;
}

export const ManualVerificationModal: React.FC<ManualVerificationModalProps> = ({
  link,
  onClose,
  onVerified,
}) => {
  const submission = link.manualSubmission;
  const screenshotsList =
    submission?.screenshots && submission.screenshots.length > 0
      ? submission.screenshots
      : submission?.screenshotDataUrl
        ? [
            {
              slotIndex: 1,
              expectedAmount: link.amount,
              label: 'Payment Screenshot',
              dataUrl: submission.screenshotDataUrl,
              utrNumber: submission.utrNumber,
            },
          ]
        : [];
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);
  const activeScreenshot = screenshotsList[activeSlotIdx] || screenshotsList[0];

  const defaultSubmittedAmount =
    typeof submission?.amountPaid === 'number' && submission.amountPaid > 0
      ? submission.amountPaid
      : typeof link.remainingAmount === 'number' && link.remainingAmount > 0
        ? link.remainingAmount
        : link.amount;

  const [utrNumber, setUtrNumber] = useState(submission?.utrNumber || link.gatewayOrderNo || '');
  const [approvedAmountStr, setApprovedAmountStr] = useState(String(defaultSubmittedAmount));
  const [reviewNote, setReviewNote] = useState('');
  const [processing, setProcessing] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedUtr, setCopiedUtr] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  const paidSoFar = Number(link.paidAmount || 0);
  const remainingDue =
    typeof link.remainingAmount === 'number' ? link.remainingAmount : Math.max(0, link.amount - paidSoFar);
  const isPartialInstallment = Boolean(link.allowPartialPayment || paidSoFar > 0 || defaultSubmittedAmount < link.amount);

  const handleCopyUtr = () => {
    if (!utrNumber) return;
    navigator.clipboard.writeText(utrNumber);
    setCopiedUtr(true);
    setTimeout(() => setCopiedUtr(false), 1800);
  };

  const handleAction = async (action: 'approve' | 'reject') => {
    setError(null);
    if (action === 'reject' && !reviewNote.trim()) {
      setError('Please provide a brief rejection reason so the customer knows what to fix.');
      return;
    }

    const parsedApprovedAmount = parseFloat(approvedAmountStr);
    if (action === 'approve' && (!Number.isFinite(parsedApprovedAmount) || parsedApprovedAmount <= 0)) {
      setError('Approved amount must be greater than ₹0.');
      return;
    }

    setProcessing(action);
    try {
      const res = await api.verifyManualPayment(link.id, {
        action,
        note: reviewNote.trim() || undefined,
        utrNumber: utrNumber.trim() || undefined,
        approvedAmount: action === 'approve' ? parsedApprovedAmount : undefined,
      });
      if (res.success) {
        onVerified();
        onClose();
      } else {
        setError(res.error || 'Verification update failed.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to process manual verification.');
    } finally {
      setProcessing(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldCheck size={18} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Verify Manual UPI Payment Proof
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Token: {link.token} • Order: {link.merchantOrderNo}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
            <AlertTriangle size={15} className="text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* Left: Expected vs Submitted Audit */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>Expected Payment Details</span>
                {link.linkType === 'settlement' && (
                  <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                    OTS SETTLEMENT
                  </span>
                )}
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">
                  {isPartialInstallment ? 'Submitted Installment' : 'Payable Amount'}
                </span>
                <span className="font-mono font-extrabold text-lg text-teal-700 tabular-nums">
                  ₹{defaultSubmittedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              {isPartialInstallment && (
                <div className="bg-white rounded-lg border border-slate-200 p-2.5 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Link Payable</span>
                    <span className="font-mono font-semibold text-slate-800 tabular-nums">₹{link.amountFormatted}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Previously Collected</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">₹{paidSoFar.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Remaining Balance Before This</span>
                    <span className="font-mono font-semibold text-amber-700 tabular-nums">₹{remainingDue.toFixed(2)}</span>
                  </div>
                </div>
              )}
              {link.linkType === 'settlement' && link.settlementMeta && (
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500">Original Loan Due</span>
                  <span className="font-mono text-slate-600 line-through tabular-nums">
                    ₹{link.settlementMeta.originalLoanAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Brand</span>
                <span className="font-bold text-slate-900">{link.brandName || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Customer</span>
                <span className="font-semibold text-slate-900">
                  {link.customerName} ({link.customerMobile})
                </span>
              </div>
              {link.loanOrderNumber && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Loan Order No.</span>
                  <span className="font-mono font-semibold text-slate-800">{link.loanOrderNumber}</span>
                </div>
              )}
              {link.repaymentDate && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Repayment Date</span>
                  <span className="font-mono font-semibold text-slate-800">{link.repaymentDate}</span>
                </div>
              )}
              {link.panNumber && (
                <div className="flex justify-between">
                  <span className="text-slate-500">PAN Number</span>
                  <span className="font-mono font-semibold text-slate-800">{link.panNumber}</span>
                </div>
              )}
              {link.bankAccount && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer Bank A/C</span>
                  <span className="font-mono font-semibold text-slate-800">{link.bankAccount}</span>
                </div>
              )}
              {link.executiveName && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Executive</span>
                  <span className="font-semibold text-slate-800">{link.executiveName}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Current Link Status</span>
                <span className="font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                  {link.status}
                </span>
              </div>
              {(submission?.assignedUpiId || link.assignedUpiId) && (
                <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 block">
                      Initiated / Collection UPI ID
                    </span>
                    <span className="font-mono font-bold text-slate-900 text-xs">
                      {submission?.assignedUpiId || link.assignedUpiId}
                    </span>
                    {(submission?.assignedUpiLabel || link.assignedUpiLabel) && (
                      <span className="text-[11px] text-teal-800 block">
                        Account: {submission?.assignedUpiLabel || link.assignedUpiLabel}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const val = submission?.assignedUpiId || link.assignedUpiId || '';
                      if (val) navigator.clipboard.writeText(val);
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-teal-200 text-[10px] font-bold text-teal-800 hover:bg-teal-100 cursor-pointer shrink-0"
                  >
                    Copy UPI
                  </button>
                </div>
              )}
              {submission?.paymentMethodChoice === 'qr_gallery_split' && (
                <div className="flex justify-between items-center pt-1">
                  <span className="text-slate-500">Payment Mode</span>
                  <span className="font-bold text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded-md">
                    Gallery QR Split · {screenshotsList.length} Screenshots
                  </span>
                </div>
              )}

              {link.dpdInfo && link.dpdInfo.dpdDays > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-1 text-[11px]">
                  <div className="flex justify-between font-semibold text-amber-900">
                    <span>Overdue DPD ({link.dpdInfo.dpdDays} days)</span>
                    <span className="font-mono tabular-nums">+₹{link.dpdInfo.lateFeeAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-amber-800">
                    <span>Total Due with Late Fee</span>
                    <span className="font-mono font-bold tabular-nums">
                      ₹{link.dpdInfo.totalPayableWithFee.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              {link.riskAssessment && link.riskAssessment.level !== 'LOW' && (
                <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 space-y-1 text-[11px]">
                  <div className="flex justify-between font-bold text-rose-900">
                    <span>Risk Alert: {link.riskAssessment.level}</span>
                    <span className="font-mono">Score {link.riskAssessment.score}/100</span>
                  </div>
                  <ul className="space-y-0.5 text-rose-800 list-disc pl-4">
                    {link.riskAssessment.reasons.slice(0, 3).map((r, i) => (
                      <li key={i}>{r.title}: {r.detail}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Customer Submitted UTR & Remarks */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Customer Submission
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Submitted UTR / Reference Number (Editable before Approve)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="Enter or confirm UTR..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs font-bold text-slate-900 focus:outline-teal-500"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUtr}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedUtr ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{copiedUtr ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Approved Amount to Credit (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max={remainingDue > 0 ? remainingDue : link.amount}
                  value={approvedAmountStr}
                  onChange={(e) => setApprovedAmountStr(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs font-bold text-emerald-800 bg-emerald-50/40 tabular-nums focus:outline-teal-500"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  {parseFloat(approvedAmountStr) < remainingDue
                    ? `Approving ₹${(parseFloat(approvedAmountStr) || 0).toFixed(2)} will mark link PARTIALLY_PAID with ₹${Math.max(0, remainingDue - (parseFloat(approvedAmountStr) || 0)).toFixed(2)} remaining.`
                    : 'Approving full remaining due will mark link SUCCESS (Paid in Full).'}
                </p>
              </div>

              {submission?.payerNote && (
                <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">Payer UPI / Remarks:</span>
                  <span className="font-medium text-slate-800">{submission.payerNote}</span>
                </div>
              )}

              {submission?.submittedAt && (
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Proof Submitted At</span>
                  <span className="font-mono">{new Date(submission.submittedAt).toLocaleString('en-IN')}</span>
                </div>
              )}
            </div>

            {/* Admin Note / Decision */}
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold text-slate-700">
                Admin Verification Note (Required if Rejecting)
              </label>
              <textarea
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Optional note on approval, or clear reason why customer must resubmit..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-teal-500"
              />
            </div>

            {link.status !== 'SUCCESS' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleAction('approve')}
                  disabled={processing !== null}
                  className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-70"
                >
                  {processing === 'approve' ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                  <span>Approve &amp; Mark Paid</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAction('reject')}
                  disabled={processing !== null}
                  className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-70"
                >
                  {processing === 'reject' ? <RefreshCw size={14} className="animate-spin" /> : <XCircle size={15} />}
                  <span>Reject &amp; Resubmit</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Payment Screenshot Viewer */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ImageIcon size={13} />
                <span>
                  Payment Screenshot Proof
                  {screenshotsList.length > 1 ? ` (${activeSlotIdx + 1} / ${screenshotsList.length})` : ''}
                </span>
              </span>
              {activeScreenshot?.dataUrl && (
                <button
                  type="button"
                  onClick={() => setZoomed(!zoomed)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                >
                  {zoomed ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                  <span>{zoomed ? 'Fit to Box' : 'Full Size'}</span>
                </button>
              )}
            </div>

            {screenshotsList.length > 1 && (
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {screenshotsList.map((item, idx) => {
                  const selected = idx === activeSlotIdx;
                  return (
                    <button
                      key={`${item.slotIndex}-${idx}`}
                      type="button"
                      onClick={() => setActiveSlotIdx(idx)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer flex items-center gap-1.5 ${
                        selected
                          ? 'bg-teal-600 border-teal-600 text-white shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{item.label || `Part ${idx + 1}`}</span>
                      {typeof item.expectedAmount === 'number' && item.expectedAmount > 0 && (
                        <span className={`font-mono ${selected ? 'text-teal-100' : 'text-teal-700'}`}>
                          • ₹{Number.isInteger(item.expectedAmount) ? item.expectedAmount : item.expectedAmount.toFixed(2)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {activeScreenshot && (screenshotsList.length > 1 || activeScreenshot.utrNumber || activeScreenshot.fileName) && (
              <div className="mb-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-700">
                  {activeScreenshot.label || `Part ${activeSlotIdx + 1}`}
                  {typeof activeScreenshot.expectedAmount === 'number' && activeScreenshot.expectedAmount > 0
                    ? ` (₹${Number.isInteger(activeScreenshot.expectedAmount) ? activeScreenshot.expectedAmount : activeScreenshot.expectedAmount.toFixed(2)})`
                    : ''}
                </span>
                {activeScreenshot.utrNumber && (
                  <span className="font-mono text-slate-800">
                    UTR: <strong>{activeScreenshot.utrNumber}</strong>
                  </span>
                )}
                {activeScreenshot.fileName && (
                  <span className="text-slate-500 truncate max-w-[160px]">{activeScreenshot.fileName}</span>
                )}
              </div>
            )}

            <div className="flex-1 min-h-[280px] bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-center p-3 overflow-auto">
              {activeScreenshot?.dataUrl ? (
                <img
                  src={activeScreenshot.dataUrl}
                  alt={`Customer payment proof ${activeSlotIdx + 1}`}
                  className={
                    zoomed
                      ? 'max-w-none rounded-lg shadow-sm border border-slate-200'
                      : 'max-h-[380px] w-auto object-contain rounded-lg shadow-sm border border-slate-200'
                  }
                />
              ) : (
                <div className="text-center text-slate-400 space-y-2 p-6">
                  <ImageIcon size={32} className="mx-auto opacity-60" />
                  <p className="text-xs font-medium text-slate-500">
                    No screenshot uploaded with this submission.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
