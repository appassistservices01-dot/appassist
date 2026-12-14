import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgePercent,
  Calendar,
  CreditCard,
  Info,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Split,
  User,
  X,
} from 'lucide-react';
import { api } from '../services/api.js';
import { Brand, Customer, FeatureFlagsConfig, GatewayAccount, PaymentLink } from '../types/index.js';

interface EditPaymentLinkModalProps {
  link: PaymentLink;
  brands: Brand[];
  customers: Customer[];
  gateways: GatewayAccount[];
  featureFlags?: FeatureFlagsConfig;
  onClose: () => void;
  onSaved: () => void;
}

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const EditPaymentLinkModal: React.FC<EditPaymentLinkModalProps> = ({
  link,
  brands,
  customers,
  gateways,
  featureFlags,
  onClose,
  onSaved,
}) => {
  const [hydrating, setHydrating] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Core routing & money
  const [brandId, setBrandId] = useState(link.brandId);
  const [gatewayAccountId, setGatewayAccountId] = useState(link.gatewayAccountId);
  const [amount, setAmount] = useState(link.amountFormatted || String(link.amount || ''));
  const [isEnabled, setIsEnabled] = useState(link.isEnabled);
  const [expiresAtLocal, setExpiresAtLocal] = useState(toDatetimeLocalValue(link.expiresAt));

  // Customer info
  const [customerMode, setCustomerMode] = useState<'inline' | 'existing'>('inline');
  const [selectedCustomerId, setSelectedCustomerId] = useState(link.customerId);
  const [customerName, setCustomerName] = useState(link.customerName || '');
  const [customerMobile, setCustomerMobile] = useState(link.customerMobile || '');
  const [customerEmail, setCustomerEmail] = useState(link.customerEmail || '');

  // KYC & Loan refs
  const [merchantOrderNo, setMerchantOrderNo] = useState(link.merchantOrderNo || '');
  const [loanOrderNumber, setLoanOrderNumber] = useState(link.loanOrderNumber || '');
  const [repaymentDate, setRepaymentDate] = useState(link.repaymentDate || '');
  const [panNumber, setPanNumber] = useState(link.panNumber || '');
  const [bankAccount, setBankAccount] = useState(link.bankAccount || '');
  const [executiveName, setExecutiveName] = useState(link.executiveName || '');
  const [description, setDescription] = useState(link.description || '');
  const [externalReference, setExternalReference] = useState(link.externalReference || '');
  const [dueDate, setDueDate] = useState(link.dueDate || '');
  const [dpdWaived, setDpdWaived] = useState(Boolean(link.dpdWaived));
  const [dpdOverrideDays, setDpdOverrideDays] = useState(
    typeof link.dpdOverrideDays === 'number' ? String(link.dpdOverrideDays) : ''
  );
  const [showLoanBreakdown, setShowLoanBreakdown] = useState(
    Boolean(
      link.loanAmount !== undefined ||
        link.disbursedAmount !== undefined ||
        link.loanTerm ||
        link.interestAmount !== undefined ||
        link.overdueFeeAmount !== undefined
    )
  );
  const [loanAmount, setLoanAmount] = useState(
    typeof link.loanAmount === 'number' ? String(link.loanAmount) : ''
  );
  const [disbursedAmount, setDisbursedAmount] = useState(
    typeof link.disbursedAmount === 'number' ? String(link.disbursedAmount) : ''
  );
  const [loanTerm, setLoanTerm] = useState(link.loanTerm || '');
  const [interestAmount, setInterestAmount] = useState(
    typeof link.interestAmount === 'number' ? String(link.interestAmount) : ''
  );
  const [overdueFeeAmount, setOverdueFeeAmount] = useState(
    typeof link.overdueFeeAmount === 'number' ? String(link.overdueFeeAmount) : ''
  );

  // WhatsApp & Social OG preview
  const [showOg, setShowOg] = useState(false);
  const [ogTitle, setOgTitle] = useState(link.ogTitle || '');
  const [ogDescription, setOgDescription] = useState(link.ogDescription || '');
  const [ogImageUrl, setOgImageUrl] = useState(link.ogImageUrl || link.ogImage || '');

  // Settlement OTS & Partial/EMI controls
  const [linkType, setLinkType] = useState<'standard' | 'settlement'>(
    link.linkType === 'settlement' ? 'settlement' : 'standard'
  );
  const [originalLoanAmount, setOriginalLoanAmount] = useState(
    link.settlementMeta?.originalLoanAmount ? String(link.settlementMeta.originalLoanAmount) : ''
  );
  const [settlementOfficerName, setSettlementOfficerName] = useState(
    link.settlementMeta?.officerName || ''
  );
  const [settlementApprovalRef, setSettlementApprovalRef] = useState(
    link.settlementMeta?.approvalRef || ''
  );
  const [settlementValidUntil, setSettlementValidUntil] = useState(
    link.settlementMeta?.validUntil || ''
  );
  const [settlementTerms, setSettlementTerms] = useState(
    link.settlementMeta?.terms || ''
  );
  const [allowPartialPayment, setAllowPartialPayment] = useState(Boolean(link.allowPartialPayment));
  const [minPartialAmount, setMinPartialAmount] = useState(
    link.minPartialAmount ? String(link.minPartialAmount) : '500'
  );

  useEffect(() => {
    let active = true;
    api
      .getPaymentLink(link.id)
      .then((res) => {
        if (!active || !res.success || !res.link) return;
        const full = res.link;
        setBrandId(full.brandId || link.brandId);
        setGatewayAccountId(full.gatewayAccountId || link.gatewayAccountId);
        setAmount(full.amountFormatted || String(full.amount || ''));
        setIsEnabled(full.isEnabled !== undefined ? Boolean(full.isEnabled) : link.isEnabled);
        setExpiresAtLocal(toDatetimeLocalValue(full.expiresAt || link.expiresAt));

        if (full.customer) {
          setSelectedCustomerId(full.customer.id || full.customerId);
          setCustomerName(full.customer.fullName || '');
          setCustomerMobile(full.customer.mobile || '');
          setCustomerEmail(full.customer.email || '');
          if (!full.panNumber && full.customer.panNumber) setPanNumber(full.customer.panNumber);
          if (!full.bankAccount && full.customer.bankAccount) setBankAccount(full.customer.bankAccount);
          if (!full.executiveName && full.customer.executiveName) setExecutiveName(full.customer.executiveName);
        }

        setMerchantOrderNo(full.merchantOrderNo || '');
        setLoanOrderNumber(full.loanOrderNumber || '');
        setRepaymentDate(full.repaymentDate || '');
        if (full.panNumber) setPanNumber(full.panNumber);
        if (full.bankAccount) setBankAccount(full.bankAccount);
        if (full.executiveName) setExecutiveName(full.executiveName);
        setDescription(full.description || '');
        setExternalReference(full.externalReference || '');
        setDueDate(full.dueDate || '');
        setDpdWaived(Boolean(full.dpdWaived));
        setDpdOverrideDays(typeof full.dpdOverrideDays === 'number' ? String(full.dpdOverrideDays) : '');
        setLoanAmount(typeof full.loanAmount === 'number' ? String(full.loanAmount) : '');
        setDisbursedAmount(typeof full.disbursedAmount === 'number' ? String(full.disbursedAmount) : '');
        setLoanTerm(full.loanTerm || '');
        setInterestAmount(typeof full.interestAmount === 'number' ? String(full.interestAmount) : '');
        setOverdueFeeAmount(typeof full.overdueFeeAmount === 'number' ? String(full.overdueFeeAmount) : '');
        if (
          full.loanAmount !== undefined ||
          full.disbursedAmount !== undefined ||
          full.loanTerm ||
          full.interestAmount !== undefined ||
          full.overdueFeeAmount !== undefined
        ) {
          setShowLoanBreakdown(true);
        }
        setOgTitle(full.ogTitle || '');
        setOgDescription(full.ogDescription || '');
        setOgImageUrl(full.ogImageUrl || full.ogImage || '');
        setLinkType(full.linkType === 'settlement' ? 'settlement' : 'standard');
        setOriginalLoanAmount(
          full.settlementMeta?.originalLoanAmount ? String(full.settlementMeta.originalLoanAmount) : ''
        );
        setSettlementOfficerName(full.settlementMeta?.officerName || '');
        setSettlementApprovalRef(full.settlementMeta?.approvalRef || '');
        setSettlementValidUntil(full.settlementMeta?.validUntil || '');
        setSettlementTerms(full.settlementMeta?.terms || '');
        setAllowPartialPayment(Boolean(full.allowPartialPayment));
        setMinPartialAmount(full.minPartialAmount ? String(full.minPartialAmount) : '500');
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHydrating(false);
      });
    return () => {
      active = false;
    };
  }, [link.id]);

  const isPaid = link.status === 'SUCCESS';
  const paidSoFar = Number(link.paidAmount || 0);
  const hasPaidInstallments = paidSoFar > 0;
  const gatewayChanged = gatewayAccountId !== link.gatewayAccountId;
  const amountNum = parseFloat(amount);
  const amountChanged = Number.isFinite(amountNum) && Math.round(amountNum * 100) / 100 !== link.amount;
  const originalLoanNum = parseFloat(originalLoanAmount);
  const waiverAmountPreview =
    linkType === 'settlement' && Number.isFinite(originalLoanNum) && Number.isFinite(amountNum)
      ? Math.max(0, Math.round((originalLoanNum - amountNum) * 100) / 100)
      : 0;
  const waiverPercentPreview =
    linkType === 'settlement' && originalLoanNum > 0
      ? Math.round((waiverAmountPreview / originalLoanNum) * 1000) / 10
      : 0;
  const settlementAllowed = featureFlags?.settlementModeEnabled !== false || link.linkType === 'settlement';
  const partialAllowed = featureFlags?.partialPaymentsEnabled !== false || Boolean(link.allowPartialPayment);

  const selectedBrand = brands.find((b) => b.id === brandId);
  const activeGateways = gateways.filter((g) => g.isActive || g.id === link.gatewayAccountId);
  const activeBrands = brands.filter((b) => b.isActive || b.id === link.brandId);

  const extendExpiryByHours = (hours: number) => {
    const baseMs = Math.max(Date.now(), expiresAtLocal ? new Date(expiresAtLocal).getTime() : Date.now());
    const nextIso = new Date(baseMs + hours * 3600 * 1000).toISOString();
    setExpiresAtLocal(toDatetimeLocalValue(nextIso));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Payable amount must be greater than ₹0.');
      return;
    }

    if (hasPaidInstallments && amountNum < paidSoFar) {
      setError(`Payable amount cannot be less than already paid installments (₹${paidSoFar.toFixed(2)}).`);
      return;
    }

    if (linkType === 'settlement') {
      if (!Number.isFinite(originalLoanNum) || originalLoanNum < amountNum) {
        setError('Original Loan Due must be greater than or equal to the Settlement Amount.');
        return;
      }
    }

    if (!merchantOrderNo.trim()) {
      setError('Merchant Order No cannot be empty.');
      return;
    }

    if (customerMode === 'inline') {
      if (!customerName.trim()) {
        setError('Customer Name is required.');
        return;
      }
      const digits = customerMobile.replace(/[^0-9]/g, '');
      if (digits.length < 8) {
        setError('Please enter a valid Customer Mobile Number (at least 8 digits).');
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        brandId,
        gatewayAccountId,
        amount: amountNum,
        isEnabled,
        linkType,
        allowPartialPayment,
        minPartialAmount: allowPartialPayment ? Math.max(1, parseFloat(minPartialAmount) || 500) : undefined,
        merchantOrderNo: merchantOrderNo.trim(),
        loanOrderNumber: loanOrderNumber.trim(),
        repaymentDate: repaymentDate.trim(),
        panNumber: panNumber.trim().toUpperCase(),
        bankAccount: bankAccount.trim(),
        executiveName: executiveName.trim(),
        description: description.trim(),
        externalReference: externalReference.trim(),
        dueDate: dueDate || undefined,
        dpdWaived,
        dpdOverrideDays: dpdOverrideDays !== '' ? Number(dpdOverrideDays) : undefined,
        loanAmount: loanAmount.trim() !== '' ? parseFloat(loanAmount) : '',
        disbursedAmount: disbursedAmount.trim() !== '' ? parseFloat(disbursedAmount) : '',
        loanTerm: loanTerm.trim(),
        interestAmount: interestAmount.trim() !== '' ? parseFloat(interestAmount) : '',
        overdueFeeAmount: overdueFeeAmount.trim() !== '' ? parseFloat(overdueFeeAmount) : '',
        ogTitle: ogTitle.trim(),
        ogDescription: ogDescription.trim(),
        ogImageUrl: ogImageUrl.trim(),
      };

      if (linkType === 'settlement') {
        payload.settlementMeta = {
          originalLoanAmount: originalLoanNum,
          settlementAmount: amountNum,
          officerName: settlementOfficerName.trim() || undefined,
          approvalRef: settlementApprovalRef.trim() || undefined,
          validUntil: settlementValidUntil.trim() || undefined,
          terms: settlementTerms.trim() || undefined,
        };
      }

      if (expiresAtLocal) {
        payload.expiresAt = new Date(expiresAtLocal).toISOString();
      }

      if (customerMode === 'existing') {
        payload.customerId = selectedCustomerId;
      } else {
        payload.customerName = customerName.trim();
        payload.customerMobile = customerMobile.trim();
        payload.customerEmail = customerEmail.trim();
      }

      const res = await api.updatePaymentLink(link.id, payload);
      if (res.success) {
        onSaved();
        onClose();
      } else {
        setError(res.error || 'Failed to update payment link.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update payment link.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">Edit Payment Link</h3>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-200 text-slate-800">
                {link.token}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {link.status}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Modify gateway, amount, brand, customer details, or validity without creating a new link URL.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form id="edit-payment-link-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {hydrating && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 flex items-center gap-2">
              <RefreshCw size={13} className="animate-spin text-teal-600" />
              <span>Loading latest payment link fields...</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium flex items-center gap-2">
              <AlertCircle size={15} className="text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {isPaid && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
              <Lock size={15} className="text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Payment Completed (SUCCESS):</span> Amount and Gateway are locked to preserve
                financial ledger integrity. You can still update customer metadata, notes, and social preview.
              </div>
            </div>
          )}

          {!isPaid && (gatewayChanged || amountChanged) && (
            <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 flex items-start gap-2">
              <Info size={15} className="text-teal-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Clean Session Reset:</span> Changing the{' '}
                {gatewayChanged && amountChanged ? 'Gateway & Amount' : gatewayChanged ? 'Gateway' : 'Amount'} will
                automatically clear any previous pending checkout session so the customer gets the updated gateway &amp;
                amount on the exact same link.
              </div>
            </div>
          )}

          {/* Section 1: Gateway, Brand, Amount & Status */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <CreditCard size={14} className="text-teal-600" />
                <span>Gateway, Brand &amp; Amount</span>
              </span>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="rounded text-teal-600"
                />
                <span className="font-semibold text-slate-700">Link Enabled</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Gateway *</label>
                <select
                  value={gatewayAccountId}
                  onChange={(e) => setGatewayAccountId(e.target.value)}
                  disabled={isPaid}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-teal-500 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {activeGateways.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}{' '}
                      {g.adapter === 'manual' ? '[MANUAL UPI]' : g.isSandbox ? '[SANDBOX]' : '[LIVE]'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brand Theme *</label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-teal-500"
                >
                  {activeBrands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (/{b.slug})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {linkType === 'settlement' ? 'Approved Settlement Payable (INR) *' : 'Payable Amount (INR) *'}
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                  <input
                    type="number"
                    step="0.01"
                    min={hasPaidInstallments ? Math.max(1, paidSoFar) : 1}
                    required
                    disabled={isPaid}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold focus:outline-teal-500 disabled:bg-slate-100 disabled:text-slate-500 tabular-nums"
                  />
                </div>
                {hasPaidInstallments && (
                  <p className="text-[10px] text-amber-700 mt-1 font-medium tabular-nums">
                    Already collected: ₹{paidSoFar.toFixed(2)} (Amount cannot drop below paid total)
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                    <Calendar size={11} />
                    <span>Link Expiry Date &amp; Time</span>
                  </label>
                  <div className="flex items-center gap-1">
                    {[
                      { label: '+24h', hours: 24 },
                      { label: '+72h', hours: 72 },
                      { label: '+7d', hours: 168 },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => extendExpiryByHours(btn.hours)}
                        className="px-1.5 py-0.5 rounded bg-teal-50 hover:bg-teal-100 text-teal-700 font-mono text-[10px] font-bold border border-teal-200 cursor-pointer"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="datetime-local"
                  value={expiresAtLocal}
                  onChange={(e) => setExpiresAtLocal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                />
              </div>
            </div>

            {selectedBrand && (
              <div className="text-[11px] text-slate-500 font-mono bg-white px-3 py-1.5 rounded-lg border border-slate-200 truncate">
                Link Path: <span className="text-teal-700 font-bold">/{selectedBrand.slug}/pay/{link.token}</span>
              </div>
            )}
          </div>

          {/* Section 1B: Link Type (Settlement OTS) & Partial/EMI Policy */}
          {(settlementAllowed || partialAllowed) && (
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3.5">
              {settlementAllowed && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <BadgePercent size={14} className="text-indigo-600" />
                      <span>Link Mode &amp; Settlement (OTS) Offer</span>
                    </span>
                    <div className="flex gap-1 bg-white p-0.5 rounded-xl border border-slate-200 text-[11px]">
                      <button
                        type="button"
                        disabled={isPaid || hasPaidInstallments}
                        onClick={() => setLinkType('standard')}
                        className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer disabled:opacity-60 ${
                          linkType === 'standard' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Standard Repayment
                      </button>
                      <button
                        type="button"
                        disabled={isPaid || hasPaidInstallments}
                        onClick={() => {
                          setLinkType('settlement');
                          if (!originalLoanAmount && Number.isFinite(amountNum)) {
                            setOriginalLoanAmount(String(amountNum));
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer disabled:opacity-60 ${
                          linkType === 'settlement' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Settlement (OTS)
                      </button>
                    </div>
                  </div>

                  {linkType === 'settlement' && (
                    <div className="bg-white rounded-xl border border-indigo-200 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Original Loan Due (₹) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="1"
                            disabled={isPaid}
                            value={originalLoanAmount}
                            onChange={(e) => setOriginalLoanAmount(e.target.value)}
                            placeholder="5000"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs font-bold tabular-nums focus:outline-indigo-500 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="sm:col-span-2 bg-indigo-50/70 border border-indigo-200 rounded-xl px-3 py-2 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                              Approved Customer Waiver
                            </div>
                            <div className="text-xs font-bold text-indigo-950 font-mono tabular-nums">
                              Save ₹{waiverAmountPreview.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({waiverPercentPreview}% OFF)
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-indigo-800">
                            Full Loan Closure on OTS Payment
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Settlement Officer Name
                          </label>
                          <input
                            type="text"
                            value={settlementOfficerName}
                            onChange={(e) => setSettlementOfficerName(e.target.value)}
                            placeholder="e.g. Rajesh Verma (Sr. Recovery Officer)"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Approval Ref ID
                          </label>
                          <input
                            type="text"
                            value={settlementApprovalRef}
                            onChange={(e) => setSettlementApprovalRef(e.target.value)}
                            placeholder="OTS-2026-8841"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 font-mono text-xs focus:outline-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Offer Valid Until
                          </label>
                          <input
                            type="text"
                            value={settlementValidUntil}
                            onChange={(e) => setSettlementValidUntil(e.target.value)}
                            placeholder="DD/MM/YYYY"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 font-mono text-xs focus:outline-indigo-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Settlement Closure Terms
                        </label>
                        <input
                          type="text"
                          value={settlementTerms}
                          onChange={(e) => setSettlementTerms(e.target.value)}
                          placeholder="Full & final settlement waiver approved; loan account closes permanently upon payment."
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-indigo-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {partialAllowed && (
                <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowPartialPayment}
                      disabled={isPaid || hasPaidInstallments}
                      onChange={(e) => setAllowPartialPayment(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Split size={13} className="text-teal-600" />
                      <span>Allow Partial / EMI Installment Payments on this Link</span>
                    </span>
                  </label>

                  {allowPartialPayment && (
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-semibold text-slate-600">Min Installment (₹):</label>
                      <input
                        type="number"
                        min={1}
                        step="1"
                        disabled={isPaid}
                        value={minPartialAmount}
                        onChange={(e) => setMinPartialAmount(e.target.value)}
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs font-bold text-right tabular-nums"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 2: Customer Details */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <User size={14} className="text-teal-600" />
                <span>Customer Details</span>
              </span>

              <div className="flex gap-1 bg-white p-0.5 rounded-xl border border-slate-200 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCustomerMode('inline')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    customerMode === 'inline' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('existing')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    customerMode === 'existing' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Switch Customer
                </button>
              </div>
            </div>

            {customerMode === 'inline' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Saved Customer *</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.mobile}) {c.email ? `- ${c.email}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Section 3: KYC, Loan & Order References */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-teal-600" />
              <span>KYC, Loan &amp; Reference Details</span>
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Merchant Order No *</label>
                <input
                  type="text"
                  required
                  value={merchantOrderNo}
                  onChange={(e) => setMerchantOrderNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Loan Order No</label>
                <input
                  type="text"
                  value={loanOrderNumber}
                  onChange={(e) => setLoanOrderNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Repayment Date</label>
                <input
                  type="text"
                  value={repaymentDate}
                  onChange={(e) => setRepaymentDate(e.target.value)}
                  placeholder="DD/MM/YYYY"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">PAN Number</label>
                <input
                  type="text"
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono uppercase focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Customer Bank / UPI</label>
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Executive Name</label>
                <input
                  type="text"
                  value={executiveName}
                  onChange={(e) => setExecutiveName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Description / Bill Memo</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">External Invoice Ref</label>
                <input
                  type="text"
                  value={externalReference}
                  onChange={(e) => setExternalReference(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">DPD Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Override DPD Days (Optional)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={dpdOverrideDays}
                    onChange={(e) => setDpdOverrideDays(e.target.value)}
                    placeholder="Auto"
                    className="w-24 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                  />
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dpdWaived}
                      onChange={(e) => setDpdWaived(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                    <span>Waive Late Fee</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() => setShowLoanBreakdown((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] font-bold text-slate-700 hover:text-teal-700 py-1 cursor-pointer"
              >
                <span>Loan Breakdown Fields (Loan Amount, Disbursed, Term, Interest, Overdue Fee)</span>
                <span className="text-[10px] font-mono text-slate-500">{showLoanBreakdown ? 'Hide ▲' : 'Expand ▼'}</span>
              </button>
              {showLoanBreakdown && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Loan Amount (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 6600"
                      value={loanAmount}
                      onChange={(e) => setLoanAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Disbursed Amount (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 3960"
                      value={disbursedAmount}
                      onChange={(e) => setDisbursedAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Loan Term</label>
                    <input
                      type="text"
                      placeholder="e.g. 7 Days"
                      value={loanTerm}
                      onChange={(e) => setLoanTerm(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Interest (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 317"
                      value={interestAmount}
                      onChange={(e) => setInterestAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Overdue Fee (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 4554"
                      value={overdueFeeAmount}
                      onChange={(e) => setOverdueFeeAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono focus:outline-teal-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 4: WhatsApp & Social OG Preview */}
          <div className="border-t border-slate-200 pt-2">
            <button
              type="button"
              onClick={() => setShowOg(!showOg)}
              className="w-full p-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100/70 text-emerald-900 font-bold transition flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <MessageCircle size={14} className="text-emerald-600" />
                <span>WhatsApp &amp; Social Link Preview Settings</span>
              </span>
              <span className="text-[11px] text-emerald-700">{showOg ? 'Hide ▲' : 'Edit ▲▼'}</span>
            </button>

            {showOg && (
              <div className="mt-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">OG Title</label>
                  <input
                    type="text"
                    value={ogTitle}
                    onChange={(e) => setOgTitle(e.target.value)}
                    placeholder="Leave empty to use brand default"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">OG Description</label>
                  <input
                    type="text"
                    value={ogDescription}
                    onChange={(e) => setOgDescription(e.target.value)}
                    placeholder="Leave empty to use brand default"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">OG Banner Image URL</label>
                  <input
                    type="text"
                    value={ogImageUrl}
                    onChange={(e) => setOgImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-payment-link-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving Changes...' : 'Save Payment Link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
