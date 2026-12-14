import React from 'react';
import { X, Printer, CheckCircle2, ShieldCheck, Award } from 'lucide-react';
import { InstallmentEntry, NocDesignerConfig, PaymentLink, SettlementMeta } from '../types/index';

export interface PrintableReceiptData {
  token: string;
  merchantOrderNo: string;
  loanOrderNumber?: string;
  status: string;
  amount: number;
  amountFormatted: string;
  paidAmount?: number;
  remainingAmount?: number;
  linkType?: 'standard' | 'settlement';
  settlementMeta?: SettlementMeta;
  installments?: InstallmentEntry[];
  gatewayOrderNo?: string | null;
  paidAt?: string | null;
  createdAt?: string;
  description?: string;
  customerName?: string;
  customerMobile?: string;
  panNumber?: string;
  bankAccount?: string;
  brandName?: string;
  brandLogo?: string;
  supportEmail?: string;
  supportPhone?: string;
  dpdInfo?: PaymentLink['dpdInfo'];
  nocConfig?: NocDesignerConfig;
}

interface PrintableReceiptModalProps {
  data: PrintableReceiptData;
  onClose: () => void;
}

export const PrintableReceiptModal: React.FC<PrintableReceiptModalProps> = ({ data, onClose }) => {
  const isSettlement = data.linkType === 'settlement' && Boolean(data.settlementMeta);
  const isClosed = data.status === 'SUCCESS';
  const paidVal = Number(data.paidAmount ?? (isClosed ? data.amount : 0));
  const lateFee = data.dpdInfo?.applied ? Number(data.dpdInfo.lateFeeAmount || 0) : 0;
  const remVal = Math.max(
    0,
    Number(data.remainingAmount ?? Math.round((data.amount + lateFee - paidVal) * 100) / 100)
  );
  const installments = Array.isArray(data.installments) ? data.installments : [];
  const noc = data.nocConfig;
  const accentColor = noc?.accentColor || '#0f766e';
  const borderCls =
    noc?.borderStyle === 'executive_double'
      ? 'border-4 border-double'
      : noc?.borderStyle === 'modern_minimal'
        ? 'border'
        : 'border-2';

  const docTitle =
    isSettlement && isClosed
      ? noc?.nocTitle || 'OFFICIAL ONE-TIME SETTLEMENT (OTS) & NO-OBJECTION CLOSURE CERTIFICATE'
      : isSettlement
        ? 'APPROVED LOAN SETTLEMENT (OTS) STATEMENT'
        : isClosed
          ? noc?.receiptTitle || 'OFFICIAL PAYMENT RECEIPT & ACCOUNT CLOSURE'
          : 'PARTIAL PAYMENT & INSTALLMENT RECEIPT';

  const latestUtr =
    data.gatewayOrderNo ||
    installments[installments.length - 1]?.utrOrRef ||
    data.merchantOrderNo;

  const customNocParagraph = noc?.nocBodyTemplate
    ? noc.nocBodyTemplate
        .replace(/\{\{customer_name\}\}/g, data.customerName || 'Valued Customer')
        .replace(/\{\{loan_number\}\}/g, data.loanOrderNumber || data.merchantOrderNo)
        .replace(
          /\{\{paid_amount\}\}/g,
          (data.settlementMeta?.settlementAmount ?? paidVal).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
          })
        )
        .replace(
          /\{\{original_amount\}\}/g,
          (data.settlementMeta?.originalLoanAmount ?? data.amount).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
          })
        )
        .replace(/\{\{brand_name\}\}/g, data.brandName || 'AppAssistServices')
        .replace(/\{\{utr_number\}\}/g, latestUtr || 'N/A')
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-6">
        {/* Toolbar (hidden in print) */}
        <div className="no-print flex items-center justify-between px-6 py-3.5 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Award className="w-4 h-4 text-emerald-600" />
            <span>{isSettlement && isClosed ? 'Settlement Closure NOC' : 'Printable Receipt'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div
          id="printable-receipt-sheet"
          className={`m-4 p-7 bg-white text-slate-900 space-y-5 relative overflow-hidden rounded-xl ${borderCls}`}
          style={{ borderColor: accentColor }}
        >
          {noc?.watermarkText && (
            <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.045] -rotate-12 text-4xl font-black tracking-widest uppercase">
              {noc.watermarkText}
            </div>
          )}

          <div
            className="relative z-10 flex items-start justify-between border-b-2 pb-5"
            style={{ borderColor: `${accentColor}40` }}
          >
            <div className="flex items-center gap-3">
              {data.brandLogo && (
                <img
                  src={data.brandLogo}
                  alt={data.brandName || 'Logo'}
                  className="h-12 w-12 object-contain rounded-lg border border-slate-200 p-1"
                />
              )}
              <div>
                <div className="text-lg font-extrabold tracking-tight text-slate-900">
                  {data.brandName || 'AppAssistServices'}
                </div>
                <div className="text-xs text-slate-500">
                  {noc?.subHeader || 'Loan Recovery & Authorized Receivables Resolution Desk'}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Document No</div>
              <div className="font-mono text-sm font-bold text-slate-900">{data.token}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Date: {new Date(data.paidAt || data.createdAt || Date.now()).toLocaleDateString('en-IN')}
              </div>
            </div>
          </div>

          <div className="relative z-10 text-center py-2 px-4 rounded-lg bg-slate-50 border border-slate-200">
            <h2 className="text-sm font-extrabold tracking-wide text-slate-900">{docTitle}</h2>
          </div>

          {isSettlement && isClosed && data.settlementMeta && (
            <div className="relative z-10 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-emerald-800 text-sm mb-1">
                <CheckCircle2 className="w-4 h-4" />
                Full Loan Settlement & Account Closure Confirmed
              </div>
              {customNocParagraph || (
                <>
                  This certifies that borrower <strong>{data.customerName || 'Customer'}</strong> has remitted the
                  approved One-Time Settlement (OTS) amount of{' '}
                  <strong className="tabular-nums">
                    ₹{data.settlementMeta.settlementAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </strong>{' '}
                  against the original loan liability of{' '}
                  <strong className="tabular-nums">
                    ₹{data.settlementMeta.originalLoanAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </strong>{' '}
                  (Approved Waiver:{' '}
                  <strong className="tabular-nums">
                    ₹{data.settlementMeta.waiverAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} / {data.settlementMeta.waiverPercent}%
                  </strong>
                  ). Subject to final bank realization, this loan account stands <strong>SETTLED & CLOSED</strong> with no further dues pending.
                </>
              )}
            </div>
          )}

          {/* Details Grid */}
          <div className="grid grid-cols-2 gap-4 text-xs border border-slate-200 rounded-xl p-4">
            <div>
              <div className="text-slate-500">Borrower Name</div>
              <div className="font-bold text-slate-900 text-sm">{data.customerName || 'Valued Customer'}</div>
            </div>
            <div>
              <div className="text-slate-500">Order / Loan Reference</div>
              <div className="font-mono font-semibold text-slate-900">
                {data.loanOrderNumber || data.merchantOrderNo}
              </div>
            </div>
            {data.customerMobile && (
              <div>
                <div className="text-slate-500">Registered Mobile</div>
                <div className="font-semibold text-slate-800">{data.customerMobile}</div>
              </div>
            )}
            {data.panNumber && (
              <div>
                <div className="text-slate-500">PAN Number</div>
                <div className="font-mono font-semibold text-slate-800">{data.panNumber}</div>
              </div>
            )}
            {data.bankAccount && (
              <div>
                <div className="text-slate-500">Linked Bank Account</div>
                <div className="font-mono font-semibold text-slate-800">{data.bankAccount}</div>
              </div>
            )}
            <div>
              <div className="text-slate-500">Account Status</div>
              <div className="font-bold text-emerald-700">{data.status}</div>
            </div>
            {isSettlement && data.settlementMeta?.officerName && (
              <div>
                <div className="text-slate-500">Approving Settlement Officer</div>
                <div className="font-semibold text-slate-800">{data.settlementMeta.officerName}</div>
              </div>
            )}
            {isSettlement && data.settlementMeta?.approvalRef && (
              <div>
                <div className="text-slate-500">OTS Approval Reference</div>
                <div className="font-mono font-semibold text-slate-800">{data.settlementMeta.approvalRef}</div>
              </div>
            )}
          </div>

          {/* Financial Summary Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Particulars</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isSettlement && data.settlementMeta && (
                  <>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-700">Original Outstanding Loan Liability</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                        ₹{data.settlementMeta.originalLoanAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-emerald-700 font-medium">
                        Approved Settlement Waiver ({data.settlementMeta.waiverPercent}%)
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                        - ₹{data.settlementMeta.waiverAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </>
                )}
                <tr>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">
                    {isSettlement ? 'Approved Net Settlement Payable' : 'Total Link Payable'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                    ₹{data.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
                {lateFee > 0 && (
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-amber-800">
                      {data.dpdInfo?.label || 'Overdue DPD Late Fee'} ({data.dpdInfo?.chargeableDays || 0} days)
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-amber-800 tabular-nums">
                      + ₹{lateFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="px-4 py-2.5 font-semibold text-emerald-700">Total Verified Paid Amount</td>
                  <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                    ₹{paidVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="px-4 py-2.5 font-bold text-slate-900">Balance Remaining</td>
                  <td className="px-4 py-2.5 text-right font-extrabold tabular-nums">
                    ₹{remVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Installments Breakdown */}
          {installments.length > 0 && (
            <div className="relative z-10">
              <div className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Verified Installment & UTR Schedule
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">#</th>
                      <th className="text-left px-3 py-2 font-semibold">Date</th>
                      <th className="text-left px-3 py-2 font-semibold">UTR / Ref</th>
                      <th className="text-left px-3 py-2 font-semibold">Channel</th>
                      <th className="text-right px-3 py-2 font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {installments.map((inst, idx) => (
                      <tr key={inst.id}>
                        <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2 text-slate-700">
                          {new Date(inst.paidAt).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-800">{inst.utrOrRef || inst.gatewayOrderNo || '-'}</td>
                        <td className="px-3 py-2 uppercase text-slate-600">{inst.method.replace('_', ' ')}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          ₹{Number(inst.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Stamp & Authorized Signature */}
          {noc && (
            <div className="relative z-10 flex items-end justify-between pt-3 border-t border-slate-200">
              <div>
                {noc.stampStyle === 'custom_image' && noc.customStampImageUrl ? (
                  <img src={noc.customStampImageUrl} alt="Official Stamp" className="h-16 object-contain opacity-90" />
                ) : noc.stampStyle === 'rectangular_approved' ? (
                  <div
                    className="px-3 py-1.5 border-2 rounded font-black text-[11px] tracking-widest uppercase -rotate-6 inline-block"
                    style={{ borderColor: accentColor, color: accentColor }}
                  >
                    {noc.stampLabel}
                  </div>
                ) : noc.stampStyle !== 'none' ? (
                  <div
                    className={`w-20 h-20 rounded-full flex items-center justify-center text-center p-2 -rotate-12 ${
                      noc.stampStyle === 'double_ring_paid' ? 'border-4 border-double' : 'border-2'
                    }`}
                    style={{ borderColor: accentColor, color: accentColor }}
                  >
                    <span className="text-[9px] font-black uppercase leading-tight">{noc.stampLabel}</span>
                  </div>
                ) : null}
              </div>
              <div className="text-right">
                {noc.customSignatureImageUrl && (
                  <img src={noc.customSignatureImageUrl} alt="Authorized Signatory" className="h-10 ml-auto mb-1 object-contain" />
                )}
                <div className="text-xs font-bold text-slate-900">{noc.authorizedSignatoryName}</div>
                <div className="text-[11px] text-slate-500">{noc.signatureTitle}</div>
              </div>
            </div>
          )}

          {/* Footer / Seal */}
          <div className="relative z-10 pt-3 border-t border-slate-200 space-y-1 text-[11px] text-slate-500">
            {noc?.termsFooter && <div className="text-[10px] text-slate-400">{noc.termsFooter}</div>}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>System-verified electronic receipt • {data.gatewayOrderNo ? `Ref: ${data.gatewayOrderNo}` : data.merchantOrderNo}</span>
              </div>
              <div>
                {data.supportEmail || data.supportPhone || 'AppAssistServices'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
