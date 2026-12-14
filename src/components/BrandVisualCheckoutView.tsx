import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Flame,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { Brand, BrandPageConfig, PaymentLink } from '../types/index.js';
import { DEFAULT_BRAND_PAGE_CONFIG, interpolateBrandText } from '../utils/brandPageDefaults.js';

interface BrandVisualCheckoutViewProps {
  brand: Partial<Brand>;
  pageConfig?: BrandPageConfig;
  link: Partial<PaymentLink> & {
    amount?: number;
    amountFormatted?: string;
    loanOrderNumber?: string;
    merchantOrderNo?: string;
    repaymentDate?: string;
    dueDate?: string;
    panNumber?: string;
    bankAccount?: string;
    executiveName?: string;
    loanAmount?: number;
    disbursedAmount?: number;
    loanTerm?: string;
    interestAmount?: number;
    overdueFeeAmount?: number;
    paidAmount?: number;
    remainingAmount?: number;
    status?: string;
    linkType?: 'standard' | 'settlement';
    settlementMeta?: PaymentLink['settlementMeta'];
  };
  customer: {
    name?: string;
    fullName?: string;
    mobile?: string;
    panNumber?: string;
    bankAccount?: string;
    executiveName?: string;
  };
  dpdInfo?: PaymentLink['dpdInfo'];
  copyLabels?: {
    payableAmount: string;
    remainingBalance: string;
    settlementTitle: string;
    settlementValidTill: string;
    dueDateLabel: string;
    repaymentDate: string;
    lateFeeLabel: string;
    daysOverdueSuffix: string;
    paidSoFar: string;
    borrowerName: string;
    panCard: string;
    bankAccount: string;
    executiveName: string;
    processing: string;
    secureVerified: string;
  };
  paying?: boolean;
  error?: string | null;
  activePayAmount: number;
  printableReceiptsEnabled?: boolean;
  onOpenReceipt?: () => void;
  onProceedPay: () => Promise<void> | void;
  extraMiddleCards?: React.ReactNode;
  previewMode?: boolean;
  previewStage?: 'summary' | 'prepay' | 'init';
  onPreviewStageChange?: (stage: 'summary' | 'prepay' | 'init') => void;
}

function formatCurrencyValue(
  num: number | undefined,
  symbol: string,
  showDecimals: boolean
): string {
  const safe = typeof num === 'number' && !isNaN(num) ? num : 0;
  return `${symbol}${safe.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  })}`;
}

export const BrandVisualCheckoutView: React.FC<BrandVisualCheckoutViewProps> = ({
  brand,
  pageConfig,
  link,
  customer,
  dpdInfo,
  copyLabels,
  paying = false,
  error = null,
  activePayAmount,
  printableReceiptsEnabled = true,
  onOpenReceipt,
  onProceedPay,
  extraMiddleCards,
  previewMode = false,
  previewStage,
  onPreviewStageChange,
}) => {
  const cfg: Required<BrandPageConfig> = {
    ...DEFAULT_BRAND_PAGE_CONFIG,
    ...(pageConfig || {}),
    initSteps:
      Array.isArray(pageConfig?.initSteps) && pageConfig.initSteps.length > 0
        ? pageConfig.initSteps
        : DEFAULT_BRAND_PAGE_CONFIG.initSteps,
  };

  const brandName = brand.name || 'Official Portal';
  const primaryColor = brand.primaryColor || '#6d28d9';
  const secondaryColor = brand.secondaryColor || '#9333ea';
  const headerFrom = cfg.headerGradientFrom || primaryColor;
  const headerTo = cfg.headerGradientTo || secondaryColor;
  const ctaFrom = cfg.primaryButtonGradientFrom || brand.buttonColor || primaryColor;
  const ctaTo = cfg.primaryButtonGradientTo || secondaryColor || ctaFrom;
  const currency = cfg.currencySymbol || '₹';
  const showDecimals = cfg.showDecimals !== false;

  const isPartiallyPaid = link.status === 'PARTIALLY_PAID';
  const totalAmountNum =
    typeof link.amount === 'number' && !isNaN(link.amount)
      ? link.amount
      : parseFloat(String(link.amountFormatted || '0')) || 0;
  const paidAmountNum = Math.max(0, Number(link.paidAmount || 0));
  const remainingAmountNum =
    typeof link.remainingAmount === 'number' && !isNaN(link.remainingAmount)
      ? Math.max(0, link.remainingAmount)
      : Math.max(0, Math.round((totalAmountNum - paidAmountNum) * 100) / 100);

  const displayTopPayableNum =
    isPartiallyPaid || dpdInfo?.applied ? remainingAmountNum : totalAmountNum;

  const orderNumber = link.loanOrderNumber || link.merchantOrderNo || 'N/A';
  const customerName = customer.name || customer.fullName || 'Customer';
  const rawMobile = customer.mobile || '';
  const digits = rawMobile.replace(/[^0-9]/g, '');
  const maskedMobile =
    digits.length >= 10
      ? `${digits.slice(-10, -7)}****${digits.slice(-3)}`
      : rawMobile || 'Verified Mobile';

  const repaymentDate =
    link.linkType === 'settlement' && link.settlementMeta?.validUntil
      ? link.settlementMeta.validUntil
      : link.dueDate || link.repaymentDate || 'Today';

  const panNumber = link.panNumber || customer.panNumber;
  const bankAccount = link.bankAccount || customer.bankAccount;
  const executiveName = link.executiveName || customer.executiveName;

  const formatAmt = (n: number | undefined) => formatCurrencyValue(n, currency, showDecimals);
  const activePayFormatted = formatAmt(activePayAmount);

  const vars = {
    brandName,
    amount: activePayAmount.toLocaleString('en-IN', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    }),
    currency,
    customerName,
    customerMobile: maskedMobile,
    orderNo: orderNumber,
  };
  const tx = (s?: string) => interpolateBrandText(s, vars);

  // Interactive Screen 2 & Screen 3 local flow state (or controlled via previewStage)
  const [prePayOpen, setPrePayOpen] = useState(false);
  const [initActive, setInitActive] = useState(false);
  const [initStepIdx, setInitStepIdx] = useState(0);
  const [legalModal, setLegalModal] = useState<'sanction' | 'contract' | null>(null);

  const effectivePrePayOpen = previewMode ? previewStage === 'prepay' : prePayOpen;
  const effectiveInitActive = previewMode ? previewStage === 'init' : initActive;

  // Stepper progression when init screen is shown
  useEffect(() => {
    if (!effectiveInitActive) {
      setInitStepIdx(0);
      return;
    }
    const stepsCount = cfg.initSteps.length || 4;
    const totalMs = Math.max(800, Math.min(5000, Number(cfg.initDurationMs) || 1800));
    const stepMs = Math.max(200, Math.floor(totalMs / stepsCount));

    setInitStepIdx(0);
    const interval = setInterval(() => {
      setInitStepIdx((prev) => (prev < stepsCount ? prev + 1 : prev));
    }, stepMs);

    let doneTimer: ReturnType<typeof setTimeout> | undefined;
    if (!previewMode) {
      doneTimer = setTimeout(async () => {
        try {
          await onProceedPay();
        } finally {
          setInitActive(false);
        }
      }, totalMs + 150);
    }

    return () => {
      clearInterval(interval);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, [effectiveInitActive, previewMode]);

  const handleCtaClick = () => {
    if (previewMode) {
      if (cfg.showPrePaySheet && onPreviewStageChange) {
        onPreviewStageChange('prepay');
        return;
      }
      if (cfg.showInitScreen && onPreviewStageChange) {
        onPreviewStageChange('init');
        return;
      }
      return;
    }

    if (cfg.showPrePaySheet) {
      setPrePayOpen(true);
      return;
    }
    if (cfg.showInitScreen) {
      setInitActive(true);
      return;
    }
    void onProceedPay();
  };

  const handleConfirmPrePay = () => {
    if (previewMode) {
      if (cfg.showInitScreen && onPreviewStageChange) {
        onPreviewStageChange('init');
      } else if (onPreviewStageChange) {
        onPreviewStageChange('summary');
      }
      return;
    }

    setPrePayOpen(false);
    if (cfg.showInitScreen) {
      setInitActive(true);
    } else {
      void onProceedPay();
    }
  };

  // Resolve status pill styling
  const badgeStyleClass = (() => {
    if (isPartiallyPaid) return 'bg-amber-50 text-amber-800 border-amber-200';
    switch (cfg.statusBadgeStyle) {
      case 'red_outline':
        return 'bg-rose-50/60 text-rose-500 border-rose-400';
      case 'amber_solid':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      case 'emerald_soft':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      default:
        return 'bg-blue-50 text-blue-600 border-blue-200';
    }
  })();

  const statusPillLabel =
    cfg.statusBadgeText && cfg.statusBadgeText.trim() && cfg.statusBadgeText !== 'AUTO'
      ? cfg.statusBadgeText
      : isPartiallyPaid
        ? cfg.statusPartialText || 'Partial Paid'
        : cfg.statusPendingText || 'Link Pending';

  const cardRadiusClass = cfg.cardRadius || 'rounded-2xl';
  const dividerClass = cfg.gridDividerStyle === 'solid' ? 'border-solid' : 'border-dashed';

  // Loan details rows
  const effectiveOverdueFee =
    typeof link.overdueFeeAmount === 'number'
      ? link.overdueFeeAmount
      : dpdInfo?.applied && dpdInfo.lateFeeAmount > 0
        ? dpdInfo.lateFeeAmount
        : undefined;

  const hasAnyLoanBreakdown =
    (cfg.showLoanAmount && typeof link.loanAmount === 'number') ||
    (cfg.showDisbursedAmount && typeof link.disbursedAmount === 'number') ||
    (cfg.showLoanTerm && Boolean(link.loanTerm || cfg.defaultLoanTerm)) ||
    (cfg.showInterest && typeof link.interestAmount === 'number') ||
    (cfg.showOverdueFee && typeof effectiveOverdueFee === 'number');

  const hasAnyKycRow =
    (cfg.showCustomerName && Boolean(customerName)) ||
    (cfg.showPan && Boolean(panNumber)) ||
    (cfg.showBankAccount && Boolean(bankAccount)) ||
    (cfg.showExecutive && Boolean(executiveName));

  // Screen 3: Full Payment Initialization Card
  if (effectiveInitActive) {
    const steps = cfg.initSteps;
    const progressPct = Math.min(100, Math.round(((initStepIdx + 1) / Math.max(1, steps.length)) * 100));

    return (
      <div className="w-full py-8 px-2">
        <div className={`bg-white ${cardRadiusClass} shadow-xl border border-slate-100 p-6 sm:p-7 space-y-5`}>
          <div className="text-center space-y-2">
            <div
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center shadow-sm"
              style={{ backgroundColor: `${cfg.initAccentColor}15`, color: cfg.initAccentColor }}
            >
              <ShieldCheck size={28} />
            </div>
            <h2 className="text-base font-bold text-slate-900">{cfg.initTitle || 'Payment Initialization'}</h2>
            {cfg.initSubtitle && (
              <p className="text-xs text-slate-500">{cfg.initSubtitle}</p>
            )}
          </div>

          <div className="space-y-3 py-1">
            {steps.map((stepText, idx) => {
              const done = idx < initStepIdx || (previewMode && idx === 0);
              const active = !done && idx === initStepIdx;
              return (
                <div key={idx} className="flex items-center gap-3 text-xs">
                  {done ? (
                    <CheckCircle2 size={17} className="text-emerald-500 shrink-0" />
                  ) : active ? (
                    <RefreshCw
                      size={16}
                      className="animate-spin shrink-0"
                      style={{ color: cfg.initAccentColor }}
                    />
                  ) : (
                    <span className="w-4 h-4 rounded-full border-2 border-slate-200 bg-slate-50 shrink-0 ml-0.5" />
                  )}
                  <span
                    className={
                      done
                        ? 'font-medium text-slate-800'
                        : active
                          ? 'font-semibold text-slate-900'
                          : 'text-slate-400'
                    }
                  >
                    {tx(stepText)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${previewMode ? 45 : progressPct}%`,
                  backgroundColor: cfg.initAccentColor,
                }}
              />
            </div>
            {previewMode && onPreviewStageChange && (
              <button
                type="button"
                onClick={() => onPreviewStageChange('summary')}
                className="w-full mt-2 py-2 rounded-xl border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                ← Back to Card Screen 1
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 relative">
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TOP SUMMARY CARD */}
      <div className={`${cardRadiusClass} shadow-md overflow-hidden border border-slate-100 bg-white`}>
        {/* Header Area */}
        {cfg.headerStyle === 'minimal_white' ? (
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
            <div className="flex items-center gap-2.5 min-w-0">
              {cfg.showHeaderLogo && brand.logoUrl ? (
                <img
                  src={brand.logoUrl}
                  alt={brandName}
                  className="w-9 h-9 rounded-xl object-contain border border-slate-200 p-0.5 bg-white shrink-0"
                  onError={(e: any) => (e.target.style.display = 'none')}
                />
              ) : cfg.showHeaderLogo ? (
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0"
                  style={{ background: `linear-gradient(135deg, ${headerFrom}, ${headerTo})` }}
                >
                  {brandName.slice(0, 2).toUpperCase()}
                </div>
              ) : null}
              <div className="min-w-0">
                <div className="text-base font-bold text-slate-900 truncate">{brandName}</div>
                {cfg.showMaskedMobile && (
                  <div className="text-[11px] text-slate-500">
                    {cfg.mobilePrefixLabel} <span className="font-mono">{maskedMobile}</span>
                  </div>
                )}
              </div>
            </div>
            {cfg.headerSubtitle && (
              <span className="text-[11px] font-medium text-slate-500">{cfg.headerSubtitle}</span>
            )}
          </div>
        ) : (
          <div
            className="px-5 py-4 text-white text-center relative"
            style={{
              background:
                cfg.headerStyle === 'solid_banner'
                  ? headerFrom
                  : `linear-gradient(135deg, ${headerFrom}, ${headerTo})`,
            }}
          >
            <div
              className={`inline-flex items-center justify-center gap-2.5 mb-1 ${
                cfg.logoContainerStyle === 'pill_glass'
                  ? 'bg-white/15 px-3.5 py-1 rounded-2xl backdrop-blur-xs'
                  : 'py-0.5'
              }`}
            >
              {cfg.showHeaderLogo && (
                brand.logoUrl ? (
                  <img
                    src={brand.logoUrl}
                    alt={brandName}
                    className={`object-contain bg-white shrink-0 ${
                      cfg.logoContainerStyle === 'square_rounded'
                        ? 'w-7 h-7 rounded-lg p-0.5 shadow-xs'
                        : 'w-6 h-6 rounded-md p-0.5'
                    }`}
                    onError={(e: any) => (e.target.style.display = 'none')}
                  />
                ) : cfg.logoContainerStyle === 'square_rounded' ? (
                  <span className="w-7 h-7 rounded-lg bg-white/95 text-slate-900 font-extrabold text-xs flex items-center justify-center shadow-xs shrink-0">
                    {brandName.slice(0, 1).toUpperCase()}
                  </span>
                ) : null
              )}
              <span className="text-lg sm:text-xl font-bold tracking-tight text-white">{brandName}</span>
            </div>

            {cfg.headerSubtitle && (
              <div className="text-[11px] text-white/85 font-medium mb-0.5">{cfg.headerSubtitle}</div>
            )}

            {cfg.showMaskedMobile && (
              <div className="text-xs text-white/90 font-medium">
                {cfg.mobilePrefixLabel} <span className="font-mono">{maskedMobile}</span>
              </div>
            )}
          </div>
        )}

        {/* Payable Amount & Date Grid */}
        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-4 pb-3.5">
            <div>
              <span className="text-[11px] font-medium text-slate-400">
                {isPartiallyPaid
                  ? copyLabels?.remainingBalance || 'Remaining Balance'
                  : link.linkType === 'settlement'
                    ? copyLabels?.settlementTitle || 'OTS Payable'
                    : cfg.payableAmountLabel}
              </span>
              <div
                className="text-2xl font-extrabold font-mono mt-1 tabular-nums"
                style={{
                  color: cfg.presetKey === 'vardan_funds' ? '#0f172a' : primaryColor,
                }}
              >
                {currency} {displayTopPayableNum.toLocaleString('en-IN', {
                  minimumFractionDigits: showDecimals ? 2 : 0,
                  maximumFractionDigits: showDecimals ? 2 : 0,
                })}
              </div>
            </div>

            <div className="border-l border-slate-100 pl-4">
              <span className="text-[11px] font-medium text-slate-400">
                {link.linkType === 'settlement' && link.settlementMeta?.validUntil
                  ? copyLabels?.settlementValidTill || 'Offer Valid Till'
                  : cfg.dueDateLabel}
              </span>
              <div className="text-lg sm:text-xl font-bold font-mono text-slate-800 mt-1 tabular-nums">
                {repaymentDate}
              </div>
            </div>
          </div>

          {dpdInfo?.applied && dpdInfo.lateFeeAmount > 0 && (
            <div className="mb-3 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between text-[11px] text-amber-950">
              <div>
                <span className="font-bold">{dpdInfo.label || copyLabels?.lateFeeLabel || 'Overdue Late Fee'}</span>
                <span className="text-amber-800 ml-1.5 font-mono tabular-nums">
                  ({dpdInfo.dpdDays} {copyLabels?.daysOverdueSuffix || 'days overdue'})
                </span>
              </div>
              <span className="font-mono font-extrabold text-amber-900 tabular-nums">
                +{currency}
                {dpdInfo.lateFeeAmount.toFixed(2)}
              </span>
            </div>
          )}

          {paidAmountNum > 0 && (
            <div className="mb-3 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
              <span className="text-emerald-900 font-semibold">
                {copyLabels?.paidSoFar || 'Paid So Far'}:{' '}
                <b className="font-mono tabular-nums">
                  {currency}
                  {paidAmountNum.toFixed(2)}
                </b>{' '}
                / {formatAmt(totalAmountNum)}
              </span>
              {printableReceiptsEnabled && onOpenReceipt && (
                <button
                  type="button"
                  onClick={onOpenReceipt}
                  className="font-bold text-emerald-800 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer size={11} />
                  <span>{cfg.receiptButtonText || 'Receipt'}</span>
                </button>
              )}
            </div>
          )}

          <div className={`pt-3 border-t ${dividerClass} border-slate-200 flex items-center justify-between gap-2`}>
            <div className="text-xs text-slate-500">
              {cfg.orderNoPrefix}{' '}
              <span className="font-mono font-medium text-slate-700 ml-1">{orderNumber}</span>
            </div>

            {cfg.statusBadgeStyle !== 'hidden' && statusPillLabel && (
              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeStyleClass}`}>
                {statusPillLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Extra Dynamic Cards (Settlement OTS / Partial EMI from PublicCheckoutPage) */}
      {extraMiddleCards}

      {/* SECOND CARD: LOAN DETAILS & KYC */}
      {cfg.showDetailsCard && (hasAnyLoanBreakdown || hasAnyKycRow || cfg.showConsentLine) && (
        <div className={`bg-white ${cardRadiusClass} shadow-md border border-slate-100 p-4 sm:p-5 space-y-3`}>
          {cfg.detailsCardTitle && (
            <h3 className="text-xs font-bold tracking-wide text-slate-900 flex items-center gap-1.5 pb-0.5">
              {cfg.presetKey !== 'vardan_funds' && (
                <ShieldCheck size={14} style={{ color: primaryColor }} />
              )}
              <span>{cfg.detailsCardTitle}</span>
            </h3>
          )}

          {/* Loan Breakdown Rows */}
          {hasAnyLoanBreakdown && (
            <div className="space-y-2.5 text-xs">
              {cfg.showLoanAmount && typeof link.loanAmount === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.loanAmountLabel}</span>
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {formatAmt(link.loanAmount)}
                  </span>
                </div>
              )}

              {cfg.showDisbursedAmount && typeof link.disbursedAmount === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.disbursedAmountLabel}</span>
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {formatAmt(link.disbursedAmount)}
                  </span>
                </div>
              )}

              {cfg.showLoanTerm && (link.loanTerm || cfg.defaultLoanTerm) && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.loanTermLabel}</span>
                  <span className="font-semibold text-slate-900">{link.loanTerm || cfg.defaultLoanTerm}</span>
                </div>
              )}

              {cfg.showInterest && typeof link.interestAmount === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.interestLabel}</span>
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {formatAmt(link.interestAmount)}
                  </span>
                </div>
              )}

              {cfg.showOverdueFee && typeof effectiveOverdueFee === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.overdueFeeLabel}</span>
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {formatAmt(effectiveOverdueFee)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* KYC Rows */}
          {hasAnyKycRow && (
            <div
              className={`${
                hasAnyLoanBreakdown ? `pt-3 border-t ${dividerClass} border-slate-200` : ''
              } space-y-2 text-xs`}
            >
              {cfg.showCustomerName && customerName && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.customerNameLabel}</span>
                  <span className="font-bold text-slate-900 uppercase">{customerName}</span>
                </div>
              )}
              {cfg.showPan && panNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">{cfg.panLabel}</span>
                  <span className="font-mono font-bold text-slate-900">{panNumber}</span>
                </div>
              )}
              {cfg.showBankAccount && bankAccount && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium shrink-0">{cfg.bankAccountLabel}</span>
                  <span className="font-medium text-slate-900 font-mono text-right text-[11px] truncate">
                    {bankAccount}
                  </span>
                </div>
              )}
              {cfg.showExecutive && executiveName && (
                <div className="flex items-center justify-between text-slate-500">
                  <span>{cfg.executiveLabel}</span>
                  <span className="font-medium text-slate-800">{executiveName}</span>
                </div>
              )}
            </div>
          )}

          {/* Order Summary & Total Payable Sub-rows */}
          {(cfg.showOrderSummaryRow || cfg.showTotalPayableRow) && (
            <div className={`pt-3 border-t ${dividerClass} border-slate-200 space-y-2 text-xs`}>
              {cfg.showOrderSummaryRow && (
                <div className="flex items-center justify-between text-slate-700">
                  <span className="font-medium">
                    {tx(cfg.orderSummaryFormat) || `${brandName} (${orderNumber})`}
                  </span>
                  <span className="font-mono font-bold tabular-nums">{formatAmt(totalAmountNum)}</span>
                </div>
              )}
              {cfg.showTotalPayableRow && (
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{cfg.payableAmountLabel}</span>
                  <span className="text-sm font-extrabold font-mono tabular-nums" style={{ color: primaryColor }}>
                    {formatAmt(displayTopPayableNum)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Consent Line with Modal Triggers */}
          {cfg.showConsentLine && (
            <p className={`text-[10px] text-slate-400 text-center pt-2.5 border-t ${dividerClass} border-slate-200 leading-relaxed`}>
              {tx(cfg.consentPrefixText)}{' '}
              <button
                type="button"
                onClick={() => setLegalModal('sanction')}
                className="underline font-medium cursor-pointer hover:opacity-80"
                style={{ color: primaryColor }}
              >
                {cfg.sanctionLinkText}
              </button>{' '}
              {cfg.consentAndText || 'and'}{' '}
              <button
                type="button"
                onClick={() => setLegalModal('contract')}
                className="underline font-medium cursor-pointer hover:opacity-80"
                style={{ color: primaryColor }}
              >
                {cfg.contractLinkText}
              </button>
              .
            </p>
          )}
        </div>
      )}

      {/* ACTION CTA BAR */}
      <div className="pt-2 space-y-2">
        {cfg.ctaLayout === 'dual_split' ? (
          <div className="grid grid-cols-12 gap-2.5 items-stretch pt-2">
            <button
              type="button"
              onClick={handleCtaClick}
              disabled={paying}
              className="col-span-5 py-3.5 px-3 rounded-xl font-bold text-xs sm:text-sm transition active:scale-98 flex items-center justify-center cursor-pointer disabled:opacity-70 shadow-xs min-h-[46px]"
              style={{
                backgroundColor: cfg.secondaryButtonBg || '#ede9fe',
                color: cfg.secondaryButtonTextColor || primaryColor,
              }}
            >
              {cfg.secondaryButtonText || 'Repayment'}
            </button>

            <div className="col-span-7 relative">
              {cfg.showHotBadge && cfg.hotBadgeText && (
                <span className="absolute -top-2.5 right-2 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold shadow-sm whitespace-nowrap">
                  <Flame size={10} className="fill-white" />
                  <span>{cfg.hotBadgeText}</span>
                </span>
              )}
              <button
                type="button"
                onClick={handleCtaClick}
                disabled={paying}
                className="w-full h-full py-3.5 px-3 rounded-xl text-white font-bold text-xs sm:text-sm shadow-md transition active:scale-98 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70 min-h-[46px]"
                style={{
                  background: `linear-gradient(135deg, ${ctaFrom}, ${ctaTo})`,
                }}
              >
                {paying ? (
                  <RefreshCw size={15} className="animate-spin" />
                ) : (
                  <>
                    <span className="truncate">{cfg.primaryButtonText || 'Discount Repayment'}</span>
                    <ArrowRight size={15} className="shrink-0" />
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="relative pt-1">
            {cfg.showHotBadge && cfg.hotBadgeText && (
              <span className="absolute -top-2 right-3 z-10 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold shadow-sm">
                <Flame size={10} className="fill-white" />
                <span>{cfg.hotBadgeText}</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleCtaClick}
              disabled={paying}
              className="w-full py-4 px-6 rounded-2xl text-white font-extrabold text-sm shadow-xl transition transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              style={{
                background:
                  ctaFrom === ctaTo
                    ? ctaFrom
                    : `linear-gradient(135deg, ${ctaFrom}, ${ctaTo})`,
              }}
            >
              {paying ? (
                <>
                  <RefreshCw size={16} className="animate-spin" />
                  <span>{copyLabels?.processing || 'Connecting...'}</span>
                </>
              ) : (
                <>
                  <span>{cfg.primaryButtonText || brand.buttonText || 'PAY NOW'}</span>
                  <span>•</span>
                  <span className="font-mono tabular-nums">{activePayFormatted}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        )}

        {cfg.showPromoNote && cfg.promoNoteText && (
          <p className="text-[11px] text-center text-slate-500 font-medium pt-0.5">
            {cfg.promoNoteText}
          </p>
        )}

        {cfg.showEncryptedFooter && (
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 font-medium pt-1">
            <Lock size={12} className="text-slate-500" />
            <span>
              {tx(cfg.encryptedFooterText) || `${copyLabels?.secureVerified || '256-Bit Encrypted Checkout'} • ${brandName}`}
            </span>
          </div>
        )}
      </div>

      {/* SCREEN 2: SLIDE-UP PRE-PAYMENT DRAWER */}
      {effectivePrePayOpen && (
        <div
          className={`${
            previewMode ? 'absolute inset-0 z-30 rounded-2xl' : 'fixed inset-0 z-50'
          } bg-slate-900/50 backdrop-blur-[1px] flex items-end justify-center`}
          onClick={() => {
            if (previewMode && onPreviewStageChange) {
              onPreviewStageChange('summary');
            } else {
              setPrePayOpen(false);
            }
          }}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl p-5 sm:p-6 shadow-2xl space-y-4 animate-in slide-in-from-bottom-4 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {brand.logoUrl ? (
                  <img
                    src={brand.logoUrl}
                    alt={brandName}
                    className="w-8 h-8 rounded-lg object-contain border border-slate-200 p-0.5"
                  />
                ) : (
                  <div
                    className="w-8 h-8 rounded-lg text-white font-extrabold text-xs flex items-center justify-center shadow-xs"
                    style={{ background: `linear-gradient(135deg, ${headerFrom}, ${headerTo})` }}
                  >
                    {brandName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="text-sm font-bold text-slate-800">{tx(cfg.prePayTitle)}</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (previewMode && onPreviewStageChange) {
                    onPreviewStageChange('summary');
                  } else {
                    setPrePayOpen(false);
                  }
                }}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="text-center py-1">
              <div className="text-3xl font-extrabold font-mono text-slate-900 tabular-nums">
                {activePayFormatted}
              </div>
            </div>

            {cfg.showWalletShortfallAlert && cfg.walletShortfallText && (
              <div className="rounded-xl bg-rose-50 border border-rose-100 px-3.5 py-2.5 text-[11px] font-medium text-rose-500 leading-relaxed">
                {tx(cfg.walletShortfallText)}
              </div>
            )}

            <div className="divide-y divide-slate-100 text-xs">
              {cfg.showWalletRow && (
                <div className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-slate-700">
                    <Wallet size={15} className="text-slate-400" />
                    <span>{cfg.walletLabel || 'Wallet'}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-slate-900">{cfg.walletBalanceText || '-₹0'}</div>
                    <div className="text-[10px] text-slate-400">
                      {cfg.walletAvailableText || 'Available balance: ₹0'}
                    </div>
                  </div>
                </div>
              )}

              <div className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
                    {cfg.upiBadgeText || 'UPI'}
                  </span>
                  <span>{cfg.upiOptionLabel || 'UPI'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-slate-900 tabular-nums">{activePayFormatted}</span>
                  <CheckCircle2 size={17} className="text-emerald-600" />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmPrePay}
              disabled={paying}
              className="w-full py-3.5 px-5 rounded-xl text-white font-bold text-sm shadow-md transition active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
              style={{ backgroundColor: cfg.prePayButtonColor || '#0284c7' }}
            >
              {paying ? <RefreshCw size={15} className="animate-spin" /> : null}
              <span>{cfg.prePayButtonText || 'Repay'}</span>
            </button>
          </div>
        </div>
      )}

      {/* LEGAL CONSENT MODAL (Sanction Letter / Loan Service Contract) */}
      {legalModal && (
        <div
          className={`${
            previewMode ? 'absolute inset-0 z-40 rounded-2xl' : 'fixed inset-0 z-50'
          } bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4`}
          onClick={() => setLegalModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3 border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <FileText size={16} style={{ color: primaryColor }} />
                <span>{legalModal === 'sanction' ? cfg.sanctionLinkText : cfg.contractLinkText}</span>
              </div>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {tx(legalModal === 'sanction' ? cfg.sanctionModalBody : cfg.contractModalBody)}
            </p>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: primaryColor }}
              >
                {cfg.legalModalButtonText || 'I Understand'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
