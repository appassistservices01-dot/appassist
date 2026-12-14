import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  BadgePercent,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  ImagePlus,
  Info,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Split,
  Trash2,
  Upload,
  Languages,
} from 'lucide-react';
import {
  CheckoutLanguage,
  FeatureFlagsConfig,
  InstallmentEntry,
  LanguageConfig,
  ManualGatewayConfig,
  ManualSubmission,
  PaymentLink,
  SettlementMeta,
} from '../types/index.js';
import {
  calculateGallerySplitPlan,
  compressImageToDataUrl,
  DEFAULT_MANUAL_GATEWAY_CONFIG,
  interpolateManualText,
} from '../utils/manualGatewayDefaults.js';
import { api } from '../services/api.js';
import { CHECKOUT_TRANSLATIONS, getCheckoutStrings } from '../i18n/checkoutTranslations.js';
import { UPI_APP_META, UpiAppKey, UpiAppLogo } from './UpiAppLogos.js';

interface UploadedScreenshotSlot {
  slotIndex: number;
  expectedAmount: number;
  label: string;
  dataUrl: string;
  fileName: string;
  utrNumber: string;
}

interface ManualPaymentCheckoutProps {
  token: string;
  link: {
    token?: string;
    amount?: number;
    amountFormatted?: string;
    currency?: string;
    description?: string;
    merchantOrderNo?: string;
    loanOrderNumber?: string;
    repaymentDate?: string;
    panNumber?: string;
    bankAccount?: string;
    executiveName?: string;
    status?: string;
    expiresAt?: string;
    linkType?: 'standard' | 'settlement';
    settlementMeta?: SettlementMeta;
    allowPartialPayment?: boolean;
    minPartialAmount?: number;
    paidAmount?: number;
    remainingAmount?: number;
    activePayAmount?: number;
    exactPayableAmount?: number;
    convenienceFeeAmount?: number;
    uniquePaisaOffset?: number;
    installments?: InstallmentEntry[];
    manualSubmission?: Partial<ManualSubmission> & { screenshotsCount?: number };
  };
  customer: {
    name?: string;
    fullName?: string;
    mobile?: string;
    email?: string;
    panNumber?: string;
    bankAccount?: string;
    executiveName?: string;
  };
  brand: {
    name?: string;
    slug?: string;
    logoUrl?: string;
    primaryColor?: string;
    secondaryColor?: string;
    backgroundColor?: string;
    buttonColor?: string;
    supportEmail?: string;
    supportPhone?: string;
  };
  manualConfig?: Partial<ManualGatewayConfig>;
  featureFlags?: Partial<FeatureFlagsConfig>;
  dpdInfo?: PaymentLink['dpdInfo'];
  lang?: CheckoutLanguage;
  languageConfig?: LanguageConfig;
  onChangeLang?: (lang: CheckoutLanguage) => void;
  initialPayAmount?: number;
  onOpenReceipt?: () => void;
  onSubmitted?: () => Promise<void> | void;
  onCheckStatus?: () => Promise<void> | void;
  onBackToSummary?: () => void;
  previewMode?: boolean;
}

export const ManualPaymentCheckout: React.FC<ManualPaymentCheckoutProps> = ({
  token,
  link,
  customer,
  brand,
  manualConfig: incomingConfig,
  featureFlags,
  dpdInfo,
  lang = 'en',
  languageConfig,
  onChangeLang,
  initialPayAmount,
  onOpenReceipt,
  onSubmitted,
  onCheckStatus,
  onBackToSummary,
  previewMode = false,
}) => {
  const copy = getCheckoutStrings(
    featureFlags?.multiLanguageCheckoutEnabled === false ? languageConfig?.defaultLanguage : lang
  );
  const enabledLangs: CheckoutLanguage[] =
    languageConfig?.enabledLanguages && languageConfig.enabledLanguages.length > 0
      ? languageConfig.enabledLanguages
      : ['en'];
  const showLangSwitcher =
    !previewMode &&
    featureFlags?.multiLanguageCheckoutEnabled !== false &&
    languageConfig?.allowCustomerSwitch !== false &&
    enabledLangs.length > 1 &&
    Boolean(onChangeLang);

  const cfg: ManualGatewayConfig = useMemo(
    () => ({
      ...DEFAULT_MANUAL_GATEWAY_CONFIG,
      ...(incomingConfig || {}),
    }),
    [incomingConfig]
  );

  // Colors resolved from Brand OR Custom override
  const primaryColor = cfg.useBrandTheme !== false ? brand.primaryColor || '#0f766e' : cfg.customPrimaryColor || '#0f766e';
  const secondaryColor =
    cfg.useBrandTheme !== false ? brand.secondaryColor || '#0d9488' : cfg.customSecondaryColor || '#0d9488';
  const backgroundColor =
    cfg.useBrandTheme !== false ? brand.backgroundColor || '#f0fdfa' : cfg.customBackgroundColor || '#f0fdfa';
  const buttonColor =
    cfg.useBrandTheme !== false ? brand.buttonColor || primaryColor : cfg.customButtonColor || primaryColor;

  const brandName = brand.name || 'Merchant Portal';
  const totalLinkAmount =
    typeof link.amount === 'number' && !isNaN(link.amount)
      ? link.amount
      : parseFloat(String(link.amountFormatted || '0')) || 0;
  const totalCollectedSoFar = Math.max(0, Number(link.paidAmount || 0));
  const remainingDue =
    typeof link.remainingAmount === 'number' && !isNaN(link.remainingAmount)
      ? Math.max(0, link.remainingAmount)
      : Math.max(0, Math.round((totalLinkAmount - totalCollectedSoFar) * 100) / 100);

  const partialAllowed =
    Boolean(link.allowPartialPayment) &&
    featureFlags?.partialPaymentsEnabled !== false &&
    remainingDue > 0 &&
    !previewMode;
  const minPartialLimit = Math.min(
    remainingDue || totalLinkAmount,
    Math.max(1, Number(link.minPartialAmount || 500))
  );

  const [payChoice, setPayChoice] = useState<'full' | 'partial'>(() =>
    initialPayAmount && remainingDue > 0 && initialPayAmount < remainingDue ? 'partial' : 'full'
  );
  const [customPartialInput, setCustomPartialInput] = useState<string>(() => {
    if (initialPayAmount && initialPayAmount > 0 && initialPayAmount < remainingDue) {
      return String(initialPayAmount);
    }
    return String(Math.min(remainingDue || totalLinkAmount, Math.max(minPartialLimit, Math.round((remainingDue || totalLinkAmount) / 2))));
  });

  useEffect(() => {
    if (initialPayAmount && initialPayAmount > 0 && initialPayAmount < remainingDue) {
      setPayChoice('partial');
      setCustomPartialInput(String(initialPayAmount));
    } else {
      setPayChoice('full');
    }
  }, [initialPayAmount, remainingDue]);

  const parsedCustomAmt = parseFloat(customPartialInput);
  const effectivePayAmount =
    link.status === 'REVIEW_REQUIRED' && typeof link.manualSubmission?.amountPaid === 'number' && link.manualSubmission.amountPaid > 0
      ? link.manualSubmission.amountPaid
      : partialAllowed && payChoice === 'partial' && Number.isFinite(parsedCustomAmt)
        ? Math.min(remainingDue, Math.max(minPartialLimit, Math.round(parsedCustomAmt * 100) / 100))
        : remainingDue > 0
          ? remainingDue
          : totalLinkAmount;

  const basePayNumeric = effectivePayAmount;
  const computedFee = useMemo(() => {
    if (
      link.status === 'REVIEW_REQUIRED' &&
      typeof link.manualSubmission?.convenienceFeeAmount === 'number'
    ) {
      return link.manualSubmission.convenienceFeeAmount;
    }
    if (
      !previewMode &&
      payChoice === 'full' &&
      typeof link.convenienceFeeAmount === 'number'
    ) {
      return link.convenienceFeeAmount;
    }
    if (!cfg.convenienceFeeEnabled || !cfg.convenienceFeeValue || cfg.convenienceFeeValue <= 0) {
      return 0;
    }
    const val = Number(cfg.convenienceFeeValue);
    return cfg.convenienceFeeType === 'flat'
      ? Math.round(val * 100) / 100
      : Math.round(((basePayNumeric * val) / 100) * 100) / 100;
  }, [
    link.status,
    link.manualSubmission?.convenienceFeeAmount,
    link.convenienceFeeAmount,
    previewMode,
    payChoice,
    cfg.convenienceFeeEnabled,
    cfg.convenienceFeeType,
    cfg.convenienceFeeValue,
    basePayNumeric,
  ]);

  const computedPaisaOffset = useMemo(() => {
    if (!cfg.uniquePaisaEnabled) return 0;
    const subtotal = Math.round((basePayNumeric + computedFee) * 100) / 100;
    if (!Number.isInteger(subtotal) || subtotal <= 0) return 0;
    if (typeof link.uniquePaisaOffset === 'number' && link.uniquePaisaOffset > 0 && payChoice === 'full') {
      return link.uniquePaisaOffset;
    }
    return previewMode ? 0.37 : 0;
  }, [cfg.uniquePaisaEnabled, basePayNumeric, computedFee, link.uniquePaisaOffset, payChoice, previewMode]);

  const numericAmount =
    link.status === 'REVIEW_REQUIRED' && Number(link.manualSubmission?.amountPaid) > 0
      ? Number(link.manualSubmission?.amountPaid)
      : Math.round((basePayNumeric + computedFee + computedPaisaOffset) * 100) / 100;
  const amountFormatted = numericAmount > 0 ? numericAmount.toFixed(2) : '0.00';
  const orderNumber = (link.merchantOrderNo || '').trim();
  const loanOrderNo = (link.loanOrderNumber || '').trim();
  const customerNameRaw = (customer.name || customer.fullName || '').trim();
  const rawMobile = (customer.mobile || '').trim();
  const mobileDigits = rawMobile.replace(/[^0-9]/g, '');
  const maskedMobile =
    mobileDigits.length >= 10
      ? `${mobileDigits.slice(-10, -7)}****${mobileDigits.slice(-3)}`
      : rawMobile;
  const repaymentDate = (link.repaymentDate || '').trim();
  const panNumber = (link.panNumber || customer.panNumber || '').trim();
  const customerBankAccount = (link.bankAccount || customer.bankAccount || '').trim();
  const executiveName = (link.executiveName || customer.executiveName || '').trim();

  // Gallery QR Split Plan (only applies when Uploaded QR is available & amount exceeds limit)
  const galleryLimit = Math.max(100, Number(cfg.galleryQrMaxPerTx || 2000));
  const splitSlots = useMemo(
    () => calculateGallerySplitPlan(numericAmount, galleryLimit),
    [numericAmount, galleryLimit]
  );
  const splitPlanText = splitSlots.map((s) => `₹${s.amountFormatted}`).join(' + ');

  const vars = {
    brandName,
    amount: amountFormatted,
    customerName: customerNameRaw || 'Customer',
    orderNo: orderNumber,
    loanNo: loanOrderNo || orderNumber,
    limit: String(galleryLimit),
    splitCount: String(splitSlots.length),
    splitPlan: splitPlanText,
  };

  const t = (text?: string) => interpolateManualText(text, vars);

  const payeeName = cfg.useBrandNameAsPayee !== false ? brandName : cfg.upiPayeeName || brandName;
  const cleanUpiId = (cfg.upiId || '').trim();

  const upiUri = useMemo(() => {
    if (!cleanUpiId) return '';
    const params = new URLSearchParams({
      pa: cleanUpiId,
      pn: payeeName,
      am: amountFormatted,
      cu: 'INR',
      tn: `${loanOrderNo || orderNumber || 'PAY'} ${brandName}`.slice(0, 50),
    });
    return `upi://pay?${params.toString()}`;
  }, [cleanUpiId, payeeName, amountFormatted, loanOrderNo, orderNumber, brandName]);

  const [dynamicQrDataUrl, setDynamicQrDataUrl] = useState<string>('');
  const [activeQrTab, setActiveQrTab] = useState<'dynamic' | 'custom'>('dynamic');

  useEffect(() => {
    if (!upiUri || (cfg.qrMode === 'custom_image' && cfg.customQrImageUrl)) {
      setDynamicQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, {
      width: 300,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(setDynamicQrDataUrl)
      .catch(() => setDynamicQrDataUrl(''));
  }, [upiUri, cfg.qrMode, cfg.customQrImageUrl]);

  useEffect(() => {
    if (cfg.qrMode === 'custom_image') {
      setActiveQrTab('custom');
    } else {
      setActiveQrTab('dynamic');
    }
  }, [cfg.qrMode]);

  const isUploadedQrCurrentlyDisplayed =
    Boolean(cfg.customQrImageUrl?.trim()) &&
    (cfg.qrMode === 'custom_image' || (cfg.qrMode === 'both' && activeQrTab === 'custom'));

  const isGallerySplitEligible =
    isUploadedQrCurrentlyDisplayed &&
    cfg.galleryQrLimitEnabled !== false &&
    numericAmount > galleryLimit &&
    splitSlots.length > 1;

  const canPaySingleViaUpi =
    Boolean(cleanUpiId) && cfg.galleryQrAllowSingleUpiPay !== false;

  // Countdown timer
  const initialSeconds = Math.max(1, Number(cfg.countdownMinutes || 15)) * 60;
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    setSecondsLeft(Math.max(1, Number(cfg.countdownMinutes || 15)) * 60);
  }, [cfg.countdownMinutes, cfg.countdownEnabled]);

  useEffect(() => {
    if (cfg.countdownEnabled === false || previewMode || link.status === 'REVIEW_REQUIRED') return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cfg.countdownEnabled, previewMode, link.status]);

  const formattedCountdown =
    cfg.timerFormat === 'spaced'
      ? `${Math.floor(secondsLeft / 60)} : ${String(secondsLeft % 60).padStart(2, '0')}`
      : `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;

  const [qrRevealed, setQrRevealed] = useState(false);

  const effectiveScreenshotMode: 'required' | 'optional' | 'hidden' =
    cfg.screenshotMode || (cfg.screenshotRequired === false ? 'optional' : 'required');
  const isScreenshotRequired = effectiveScreenshotMode === 'required';

  const enabledAppKeys: UpiAppKey[] = useMemo(() => {
    const raw = Array.isArray(cfg.enabledUpiApps) && cfg.enabledUpiApps.length > 0
      ? cfg.enabledUpiApps
      : ['paytm', 'phonepe', 'gpay', 'any_upi'];
    return raw.filter((k): k is UpiAppKey => k in UPI_APP_META);
  }, [cfg.enabledUpiApps]);

  // Copy states
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyText = (val: string, label: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1800);
    if (!previewMode && label === 'upi' && featureFlags?.silentTelemetryEnabled !== false) {
      api.sendCheckoutTelemetry(token, { eventType: 'UPI_COPY' }).catch(() => {});
    }
  };

  // Proof submission form state
  const [gatewayMethodTab, setGatewayMethodTab] = useState<'upi_qr' | 'upi_id' | 'bank'>('upi_qr');
  const [paymentMethodChoice, setPaymentMethodChoice] = useState<'upi_single' | 'qr_gallery_split'>(
    'upi_single'
  );
  const [utrNumber, setUtrNumber] = useState('');
  const [payerNote, setPayerNote] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [splitUploads, setSplitUploads] = useState<Record<number, UploadedScreenshotSlot>>({});
  const [compressingSlot, setCompressingSlot] = useState<number | 'single' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!isGallerySplitEligible) {
      setPaymentMethodChoice('upi_single');
    } else if (!canPaySingleViaUpi) {
      setPaymentMethodChoice('qr_gallery_split');
    }
  }, [isGallerySplitEligible, canPaySingleViaUpi]);

  const effectiveUseSplitSlots = isGallerySplitEligible && paymentMethodChoice === 'qr_gallery_split';

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSubmitError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    setSubmitError(null);
    setCompressingSlot('single');
    try {
      const compressed = await compressImageToDataUrl(file, 1200, 0.8);
      setScreenshotDataUrl(compressed);
      setScreenshotName(file.name);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to process screenshot.');
    } finally {
      setCompressingSlot(null);
    }
  };

  const handleSplitSlotFileChange = async (slot: { slotIndex: number; amount: number; label: string }, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSubmitError(`File for ${slot.label} must be a valid image (PNG, JPG, WebP).`);
      return;
    }
    setSubmitError(null);
    setCompressingSlot(slot.slotIndex);
    try {
      const compressed = await compressImageToDataUrl(file, 1200, 0.78);
      setSplitUploads((prev) => ({
        ...prev,
        [slot.slotIndex]: {
          slotIndex: slot.slotIndex,
          expectedAmount: slot.amount,
          label: slot.label,
          dataUrl: compressed,
          fileName: file.name,
          utrNumber: prev[slot.slotIndex]?.utrNumber || '',
        },
      }));
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to process screenshot.');
    } finally {
      setCompressingSlot(null);
    }
  };

  const handleSplitSlotUtrChange = (slot: { slotIndex: number; amount: number; label: string }, val: string) => {
    setSplitUploads((prev) => ({
      ...prev,
      [slot.slotIndex]: {
        slotIndex: slot.slotIndex,
        expectedAmount: slot.amount,
        label: slot.label,
        dataUrl: prev[slot.slotIndex]?.dataUrl || '',
        fileName: prev[slot.slotIndex]?.fileName || '',
        utrNumber: val,
      },
    }));
  };

  const removeSplitSlotFile = (slotIndex: number) => {
    setSplitUploads((prev) => {
      const copy = { ...prev };
      if (copy[slotIndex]) {
        copy[slotIndex] = { ...copy[slotIndex], dataUrl: '', fileName: '' };
      }
      return copy;
    });
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) return;

    setSubmitError(null);

    if (effectiveUseSplitSlots) {
      const completedParts = splitSlots
        .map((s) => splitUploads[s.slotIndex])
        .filter((u) => u && Boolean(u.dataUrl));

      if (isScreenshotRequired) {
        if (cfg.galleryQrRequireAllScreenshots !== false && completedParts.length < splitSlots.length) {
          setSubmitError(
            `Please upload all ${splitSlots.length} payment screenshots (${splitPlanText}) for Gallery QR verification.`
          );
          return;
        }
        if (completedParts.length === 0) {
          setSubmitError('Please upload at least one payment screenshot.');
          return;
        }
      }

      const partUtrs = splitSlots
        .map((s) => splitUploads[s.slotIndex]?.utrNumber?.trim() || '')
        .filter((u) => u.length >= 4);
      const combinedUtr = utrNumber.trim() || partUtrs.join(', ');

      if (cfg.utrRequired !== false && combinedUtr.length < 4) {
        setSubmitError('Please enter UTR / Reference number(s) for your transactions.');
        return;
      }

      if (partialAllowed && payChoice === 'partial') {
        if (!Number.isFinite(parsedCustomAmt) || parsedCustomAmt < minPartialLimit || parsedCustomAmt > remainingDue) {
          setSubmitError(
            `Partial installment amount must be between ₹${minPartialLimit.toFixed(2)} and ₹${remainingDue.toFixed(2)}.`
          );
          return;
        }
      }

      setSubmitting(true);
      try {
        const res = await api.submitManualPaymentProof(token, {
          utrNumber: combinedUtr,
          screenshotDataUrl: completedParts[0]?.dataUrl || undefined,
          screenshots: completedParts,
          paymentMethodChoice: 'qr_gallery_split',
          payerNote: payerNote.trim() || undefined,
          paidAmount: numericAmount,
          paidToUpiId: cleanUpiId || undefined,
          paidToPoolItemId: cfg.assignedPoolItemId || undefined,
        });
        if (res.success) {
          if (onSubmitted) await onSubmitted();
        } else {
          setSubmitError(res.error || 'Could not submit payment proof.');
        }
      } catch (err: unknown) {
        setSubmitError(err instanceof Error ? err.message : 'Failed to submit payment proof.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (partialAllowed && payChoice === 'partial') {
      if (!Number.isFinite(parsedCustomAmt) || parsedCustomAmt < minPartialLimit || parsedCustomAmt > remainingDue) {
        setSubmitError(
          `Partial installment amount must be between ₹${minPartialLimit.toFixed(2)} and ₹${remainingDue.toFixed(2)}.`
        );
        return;
      }
    }

    if (cfg.utrRequired !== false) {
      const trimmedUtr = utrNumber.trim();
      if (trimmedUtr.length < 4) {
        setSubmitError('Please enter a valid 12-digit UTR / Reference Number.');
        return;
      }
      const mode = cfg.utrValidationMode || 'flexible_min4';
      const tokens = trimmedUtr.split(/[\s,;]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
      if (mode === 'strict_12_digit' && tokens.some((t) => !/^\d{12}$/.test(t))) {
        setSubmitError('Strict 12-Digit UTR required: enter exact 12-digit numeric UPI reference number.');
        return;
      }
      if (mode === 'alphanumeric_min8' && tokens.some((t) => !/^[A-Z0-9]{8,24}$/.test(t))) {
        setSubmitError('UTR / Bank Reference must be 8–24 alphanumeric characters.');
        return;
      }
    }
    if (isScreenshotRequired && !screenshotDataUrl) {
      setSubmitError('Please upload your payment screenshot before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitManualPaymentProof(token, {
        utrNumber: utrNumber.trim(),
        screenshotDataUrl: screenshotDataUrl || undefined,
        paymentMethodChoice: 'upi_single',
        payerNote: payerNote.trim() || undefined,
        paidAmount: numericAmount,
        paidToUpiId: cleanUpiId || undefined,
        paidToPoolItemId: cfg.assignedPoolItemId || undefined,
      });
      if (res.success) {
        if (onSubmitted) await onSubmitted();
      } else {
        setSubmitError(res.error || 'Could not submit payment proof.');
      }
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit payment proof.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualStatusRefresh = async () => {
    if (!onCheckStatus || previewMode) return;
    setChecking(true);
    try {
      await onCheckStatus();
    } finally {
      setChecking(false);
    }
  };

  const handleDownloadQr = () => {
    const src =
      activeQrTab === 'custom' && cfg.customQrImageUrl ? cfg.customQrImageUrl : dynamicQrDataUrl;
    if (!src) return;
    const a = document.createElement('a');
    a.href = src;
    a.download = `${brandName.toLowerCase().replace(/\s+/g, '-')}-upi-qr-${amountFormatted}.png`;
    a.click();
  };

  const isUnderReview = !previewMode && link.status === 'REVIEW_REQUIRED';
  const isRejected = !previewMode && link.manualSubmission?.status === 'REJECTED' && link.status !== 'REVIEW_REQUIRED';
  const showDualQrSwitch =
    cfg.qrMode === 'both' && Boolean(dynamicQrDataUrl) && Boolean(cfg.customQrImageUrl);
  const displayedQrSrc =
    cfg.qrMode === 'custom_image'
      ? cfg.customQrImageUrl || dynamicQrDataUrl
      : cfg.qrMode === 'both'
      ? activeQrTab === 'custom'
        ? cfg.customQrImageUrl || dynamicQrDataUrl
        : dynamicQrDataUrl || cfg.customQrImageUrl
      : dynamicQrDataUrl || cfg.customQrImageUrl;

  const isCashierPro = cfg.layoutStyle === 'cashier_pro';
  const isSplit = cfg.layoutStyle === 'split';
  const useCenteredClockHeader = cfg.headerStyle === 'centered_clock_amount' || isCashierPro;
  const effectiveQrPlacement = cfg.qrPlacement || 'top_card';

  // Review waiting state screen
  if (isUnderReview) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-4 antialiased font-sans"
        style={{ backgroundColor }}
      >
        <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
          <div
            className="px-6 py-6 text-white text-center"
            style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
          >
            {cfg.showBrandLogo !== false && brand.logoUrl && (
              <img
                src={brand.logoUrl}
                alt={brandName}
                className="w-11 h-11 rounded-xl object-contain bg-white p-1 mx-auto mb-2.5 border border-white/20"
                onError={(e: any) => (e.target.style.display = 'none')}
              />
            )}
            <div className="w-12 h-12 rounded-full bg-white/15 flex items-center justify-center mx-auto mb-3">
              <Clock size={26} className="text-white" />
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              {t(cfg.pendingReviewTitle) || 'Payment Proof Under Review'}
            </h2>
            {cfg.showBrandName !== false && (
              <p className="text-xs text-white/85 mt-1 font-medium">{brandName}</p>
            )}
          </div>

          <div className="p-6 space-y-5">
            <p className="text-xs text-slate-600 text-center leading-relaxed">
              {t(cfg.pendingReviewMessage)}
            </p>

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5 text-xs">
              {cfg.showAmount !== false && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Declared Amount</span>
                  <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
                    ₹ {amountFormatted}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Submitted UTR / Ref</span>
                <button
                  type="button"
                  onClick={() => copyText(link.manualSubmission?.utrNumber || '', 'utr')}
                  className="font-mono font-bold text-slate-900 flex items-center gap-1.5 hover:text-teal-700 cursor-pointer"
                >
                  <span>{link.manualSubmission?.utrNumber || 'Submitted'}</span>
                  {copiedField === 'utr' ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                </button>
              </div>
              {cfg.showOrderNumber !== false && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Order Reference</span>
                  <span className="font-mono font-semibold text-slate-700">{orderNumber}</span>
                </div>
              )}
              {link.manualSubmission?.submittedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Submitted Time</span>
                  <span className="font-mono text-slate-600">
                    {new Date(link.manualSubmission.submittedAt).toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="text-slate-500">Verification Status</span>
                <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md">
                  Awaiting Accounts Approval
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualStatusRefresh}
              disabled={checking}
              className="w-full py-3 px-4 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-2 transition hover:opacity-95 cursor-pointer disabled:opacity-70"
              style={{ backgroundColor: buttonColor }}
            >
              <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
              <span>{checking ? 'Checking Approval Status...' : 'Check Verification Status'}</span>
            </button>

            {cfg.showBrandSupport !== false && (brand.supportEmail || brand.supportPhone) && (
              <div className="pt-2 border-t border-slate-100 text-center text-[11px] text-slate-500 space-y-1">
                <div>Need help with verification?</div>
                <div className="flex items-center justify-center gap-3 font-medium text-slate-700">
                  {brand.supportPhone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone size={11} />
                      {brand.supportPhone}
                    </span>
                  )}
                  {brand.supportEmail && (
                    <span className="inline-flex items-center gap-1">
                      <Mail size={11} />
                      {brand.supportEmail}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        previewMode
          ? 'w-full rounded-2xl p-4 sm:p-5 antialiased font-sans border border-slate-200'
          : 'min-h-screen w-full py-5 px-3 sm:px-6 antialiased font-sans'
      }
      style={{ backgroundColor }}
    >
      <div className={`${isSplit ? 'max-w-5xl' : isCashierPro ? 'max-w-[460px]' : 'max-w-xl'} mx-auto space-y-4`}>
        {/* Top Return / Language Bar */}
        {(onBackToSummary && !cfg.directOpen) || showLangSwitcher ? (
          <div className="flex items-center justify-between gap-2">
            {onBackToSummary && !cfg.directOpen ? (
              <button
                type="button"
                onClick={onBackToSummary}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-xs transition cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Back to Summary</span>
              </button>
            ) : (
              <span />
            )}

            {showLangSwitcher && onChangeLang && (
              <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1 shadow-2xs">
                <Languages size={13} className="text-slate-500" />
                <select
                  value={lang}
                  onChange={(e) => onChangeLang(e.target.value as CheckoutLanguage)}
                  className="text-xs font-semibold text-slate-800 bg-transparent outline-hidden cursor-pointer"
                >
                  {enabledLangs.map((code) => (
                    <option key={code} value={code}>
                      {CHECKOUT_TRANSLATIONS[code]?.langName || code.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : null}

        {/* HEADER STRIP */}
        {useCenteredClockHeader ? (
          <div className="pt-2 pb-1 text-center space-y-1.5">
            {cfg.countdownEnabled !== false && (
              <div
                className="inline-flex items-center justify-center gap-2 text-lg sm:text-xl font-bold font-mono tabular-nums"
                style={{ color: primaryColor }}
              >
                <Clock size={19} strokeWidth={2.5} />
                <span>{formattedCountdown}</span>
              </div>
            )}
            {cfg.showAmount !== false && (
              <div className="space-y-1">
                <div className="text-3xl sm:text-4xl font-extrabold font-mono text-slate-900 tabular-nums tracking-tight">
                  ₹ {amountFormatted}
                </div>
                {(computedFee > 0 || computedPaisaOffset > 0) && (
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    Base ₹{basePayNumeric.toFixed(2)}
                    {computedFee > 0 ? ` + ${cfg.convenienceFeeLabel || 'Fee'} ₹${computedFee.toFixed(2)}` : ''}
                    {computedPaisaOffset > 0 ? ` + Verify Paisa ₹${computedPaisaOffset.toFixed(2)}` : ''}
                  </div>
                )}
              </div>
            )}
            {cfg.customNoticeBanner?.trim() && (
              <div className="mt-2 px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-center gap-2 font-medium">
                <Info size={14} className="text-amber-600 shrink-0" />
                <span>{t(cfg.customNoticeBanner)}</span>
              </div>
            )}
            {dpdInfo?.applied && dpdInfo.lateFeeAmount > 0 && (
              <div className="px-4 py-2 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-950 text-xs flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {dpdInfo.label || copy.lateFeeLabel} ({dpdInfo.dpdDays} {copy.daysOverdueSuffix})
                </span>
                <span className="font-mono font-bold tabular-nums">+₹{dpdInfo.lateFeeAmount.toFixed(2)}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div
              className="px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
            >
              <div className="flex items-center gap-3 min-w-0">
                {cfg.showBrandLogo !== false && brand.logoUrl && (
                  <img
                    src={brand.logoUrl}
                    alt={brandName}
                    className="w-11 h-11 rounded-xl object-contain bg-white p-1 shrink-0 border border-white/20"
                    onError={(e: any) => (e.target.style.display = 'none')}
                  />
                )}
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                    {t(cfg.pageTitle) || `${brandName} Direct UPI Checkout`}
                  </h1>
                  {cfg.pageSubtitle && (
                    <p className="text-xs text-white/85 leading-snug mt-0.5 line-clamp-2">
                      {t(cfg.pageSubtitle)}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {cfg.countdownEnabled !== false && (
                  <div className="bg-black/20 border border-white/15 px-3 py-1.5 rounded-xl text-right">
                    <div className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">
                      Session Timer
                    </div>
                    <div className="font-mono font-bold text-sm tabular-nums">{formattedCountdown}</div>
                  </div>
                )}
                {cfg.showAmount !== false && (
                  <div className="bg-white text-slate-900 px-3.5 py-1.5 rounded-xl text-right shadow-xs">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Payable
                    </div>
                    <div
                      className="font-mono font-extrabold text-base sm:text-lg tabular-nums"
                      style={{ color: primaryColor }}
                    >
                      ₹ {amountFormatted}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {cfg.customNoticeBanner?.trim() && (
              <div className="px-5 py-2.5 bg-amber-50 border-t border-amber-200 text-amber-900 text-xs flex items-center gap-2 font-medium">
                <Info size={14} className="text-amber-600 shrink-0" />
                <span>{t(cfg.customNoticeBanner)}</span>
              </div>
            )}

            {dpdInfo?.applied && dpdInfo.lateFeeAmount > 0 && (
              <div className="px-5 py-2.5 bg-amber-50/80 border-t border-amber-200 text-amber-950 text-xs flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {dpdInfo.label || copy.lateFeeLabel} ({dpdInfo.dpdDays} {copy.daysOverdueSuffix})
                </span>
                <span className="font-mono font-bold tabular-nums">
                  +₹{dpdInfo.lateFeeAmount.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Settlement Offer (OTS) Formal Assurance Card */}
        {link.linkType === 'settlement' && link.settlementMeta && featureFlags?.settlementModeEnabled !== false && (
          <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <BadgePercent size={17} />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-indigo-950 uppercase tracking-wide">
                    Approved One-Time Loan Settlement (OTS)
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Paying ₹{totalLinkAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} permanently closes your full ₹
                    {link.settlementMeta.originalLoanAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} loan obligation.
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold tabular-nums">
                {link.settlementMeta.waiverPercent}% Waiver Saved (₹
                {link.settlementMeta.waiverAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 rounded-xl p-3 border border-slate-200">
              <div>
                <span className="text-slate-400 block">Original Loan Due</span>
                <span className="font-mono font-bold text-slate-600 line-through tabular-nums">
                  ₹{link.settlementMeta.originalLoanAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Approved OTS Payable</span>
                <span className="font-mono font-extrabold text-indigo-700 tabular-nums">
                  ₹{totalLinkAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              {link.settlementMeta.officerName && (
                <div>
                  <span className="text-slate-400 block">Settlement Officer</span>
                  <span className="font-bold text-slate-900">{link.settlementMeta.officerName}</span>
                </div>
              )}
              {link.settlementMeta.approvalRef && (
                <div>
                  <span className="text-slate-400 block">Approval Ref</span>
                  <span className="font-mono font-bold text-slate-800">{link.settlementMeta.approvalRef}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Partial / EMI Installment Selector & Ledger Strip */}
        {(partialAllowed || totalCollectedSoFar > 0) && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Split size={15} style={{ color: primaryColor }} />
                <span>Installment &amp; Balance Summary</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                  Paid: ₹{totalCollectedSoFar.toFixed(2)}
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                  Remaining: ₹{remainingDue.toFixed(2)}
                </span>
                {onOpenReceipt && totalCollectedSoFar > 0 && featureFlags?.printableReceiptsEnabled !== false && (
                  <button
                    type="button"
                    onClick={onOpenReceipt}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-white font-sans font-bold cursor-pointer hover:bg-slate-800"
                  >
                    <Printer size={11} />
                    <span>Receipt</span>
                  </button>
                )}
              </div>
            </div>

            {partialAllowed && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPayChoice('full')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    payChoice === 'full'
                      ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-slate-900">Pay Full Remaining Due</div>
                  <div className="font-mono font-extrabold text-sm text-teal-700 mt-0.5 tabular-nums">
                    ₹{remainingDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </button>

                <div
                  onClick={() => setPayChoice('partial')}
                  className={`p-3 rounded-xl border transition cursor-pointer ${
                    payChoice === 'partial'
                      ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-slate-900 mb-1">Pay Partial / EMI Installment</div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-500">₹</span>
                    <input
                      type="number"
                      min={minPartialLimit}
                      max={remainingDue}
                      step="1"
                      value={customPartialInput}
                      onFocus={() => setPayChoice('partial')}
                      onChange={(e) => {
                        setPayChoice('partial');
                        setCustomPartialInput(e.target.value);
                      }}
                      className="w-full px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs font-bold tabular-nums focus:outline-teal-600"
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 tabular-nums">
                    Min ₹{minPartialLimit.toFixed(0)} • Max ₹{remainingDue.toFixed(0)}
                  </div>
                </div>
              </div>
            )}

            {Array.isArray(link.installments) && link.installments.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Verified Installments Recorded
                </div>
                {link.installments.map((inst, i) => (
                  <div
                    key={inst.id || i}
                    className="flex items-center justify-between text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200"
                  >
                    <span className="text-slate-600 font-mono">
                      #{i + 1} • {new Date(inst.paidAt).toLocaleDateString('en-IN')}{' '}
                      {inst.utrOrRef || inst.gatewayOrderNo ? `• UTR: ${inst.utrOrRef || inst.gatewayOrderNo}` : ''}
                    </span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      ₹{Number(inst.amount).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Rejected Submission Banner */}
        {isRejected && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-rose-900">
            <AlertTriangle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-rose-950">Previous Payment Proof Needs Correction</div>
              <p className="text-rose-800 leading-relaxed">
                {link.manualSubmission?.reviewNote ||
                  'Your previous UTR or screenshot could not be matched. Please verify and submit your updated payment details below.'}
              </p>
            </div>
          </div>
        )}

        {/* Gateway-Style Method Selector Tabs (When Enabled) */}
        {cfg.methodTabsEnabled && (
          <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-3 gap-1.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setGatewayMethodTab('upi_qr')}
              className={`py-2 px-2 rounded-xl transition cursor-pointer ${
                gatewayMethodTab === 'upi_qr' ? 'text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-50'
              }`}
              style={gatewayMethodTab === 'upi_qr' ? { backgroundColor: primaryColor } : undefined}
            >
              UPI Apps &amp; QR
            </button>
            <button
              type="button"
              onClick={() => setGatewayMethodTab('upi_id')}
              className={`py-2 px-2 rounded-xl transition cursor-pointer ${
                gatewayMethodTab === 'upi_id' ? 'text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-50'
              }`}
              style={gatewayMethodTab === 'upi_id' ? { backgroundColor: primaryColor } : undefined}
            >
              Pay via UPI ID
            </button>
            <button
              type="button"
              disabled={!(cfg.showBankDetails && cfg.bankAccountNumber)}
              onClick={() => setGatewayMethodTab('bank')}
              className={`py-2 px-2 rounded-xl transition cursor-pointer disabled:opacity-40 ${
                gatewayMethodTab === 'bank' ? 'text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-50'
              }`}
              style={gatewayMethodTab === 'bank' ? { backgroundColor: primaryColor } : undefined}
            >
              IMPS / NEFT
            </button>
          </div>
        )}

        {/* Main Content Grid */}
        {isCashierPro ? (
          /* ===================================================================== */
          /* CASHIER PRO LAYOUT (Recording Exact Match + Full Modularity)          */
          /* ===================================================================== */
          <div className="space-y-3.5">
            {/* Optional Top Expanded QR when qrPlacement === 'top_card' */}
            {(!cfg.methodTabsEnabled || gatewayMethodTab === 'upi_qr') && effectiveQrPlacement === 'top_card' && displayedQrSrc && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col items-center space-y-2.5">
                <div className="w-full flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>{t(cfg.qrSectionTitle) || `Scan & Pay ₹${amountFormatted}`}</span>
                  {showDualQrSwitch && (
                    <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px]">
                      <button
                        type="button"
                        onClick={() => setActiveQrTab('dynamic')}
                        className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                          activeQrTab === 'dynamic' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        Amount QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveQrTab('custom')}
                        className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                          activeQrTab === 'custom' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        Merchant QR
                      </button>
                    </div>
                  )}
                </div>
                <img src={displayedQrSrc} alt="UPI QR" className="w-44 h-44 object-contain border border-slate-100 rounded-xl p-2" />
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 bg-slate-50 px-3 py-1 rounded-lg border border-slate-200 cursor-pointer"
                >
                  <Download size={12} />
                  <span>Save QR</span>
                </button>
              </div>
            )}

            {/* CARD 1: PAY VIA UPI APP */}
            {(!cfg.methodTabsEnabled || gatewayMethodTab === 'upi_qr') && cfg.showUpiApps !== false && upiUri && enabledAppKeys.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">
                  {t(cfg.upiAppsTitle) || 'Pay via UPI App'}
                </h2>
                <div className={`grid ${cfg.upiAppsColumns === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'} gap-2.5`}>
                  {enabledAppKeys.map((appKey) => {
                    const meta = UPI_APP_META[appKey];
                    const href =
                      appKey === 'any_upi' || appKey === 'bhim'
                        ? upiUri
                        : upiUri.replace('upi://pay', meta.schemePrefix);
                    return (
                      <a
                        key={appKey}
                        href={previewMode ? undefined : href}
                        onClick={(e) => {
                          if (previewMode) {
                            e.preventDefault();
                            return;
                          }
                          if (featureFlags?.silentTelemetryEnabled !== false) {
                            api
                              .sendCheckoutTelemetry(token, { eventType: 'UPI_APP_TAP', appTapped: meta.label })
                              .catch(() => {});
                          }
                        }}
                        className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100 transition cursor-pointer min-h-[50px]"
                      >
                        <UpiAppLogo
                          app={appKey}
                          className={
                            appKey === 'paytm'
                              ? 'h-6 w-auto'
                              : cfg.upiAppsColumns === 2
                                ? 'w-7 h-7'
                                : 'w-5 h-5'
                          }
                        />
                        {appKey !== 'paytm' && (
                          <span className="text-xs font-bold text-slate-800">{meta.label}</span>
                        )}
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* CARD 2: MANUAL TRANSFER (VPA + COPY + Recommended Pill + Collapsible QR) */}
            {(!cfg.methodTabsEnabled || gatewayMethodTab !== 'upi_qr' || effectiveQrPlacement !== 'top_card') && (cleanUpiId || (cfg.showBankDetails && cfg.bankAccountNumber)) && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-3 relative overflow-hidden">
                {cfg.showRecommendedBadge && cfg.recommendedBadgeText && (
                  <span className="absolute top-0 right-0 px-3 py-1 bg-rose-500 text-white text-[10px] font-bold rounded-bl-xl">
                    {cfg.recommendedBadgeText}
                  </span>
                )}

                <h2 className="text-sm font-bold text-slate-900 pr-24">
                  {t(cfg.upiSectionTitle) || 'Manual Transfer'}
                </h2>

                {(!cfg.methodTabsEnabled || gatewayMethodTab === 'upi_id' || gatewayMethodTab === 'upi_qr') && cleanUpiId && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                      <div className="min-w-0 flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-400 shrink-0">
                          {cfg.upiFieldLabel || 'UPI ID'}
                        </span>
                        <span className="font-mono font-semibold text-xs sm:text-sm text-slate-900 truncate">
                          {cleanUpiId}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(cleanUpiId, 'upi')}
                        className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-[11px] font-bold tracking-wide transition hover:opacity-95 cursor-pointer"
                        style={{ backgroundColor: buttonColor }}
                      >
                        {copiedField === 'upi' ? <Check size={12} /> : null}
                        <span>{copiedField === 'upi' ? 'COPIED' : cfg.upiCopyButtonText || 'COPY'}</span>
                      </button>
                    </div>

                    {cfg.upiWarningText && (
                      <p className="text-[11px] font-medium text-rose-500">{cfg.upiWarningText}</p>
                    )}
                  </div>
                )}

                {/* Collapsible or Inline QR below UPI box */}
                {displayedQrSrc && effectiveQrPlacement === 'collapsible_toggle' && (
                  <div className="pt-1 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setQrRevealed((v) => !v)}
                      className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <QrCode size={14} style={{ color: primaryColor }} />
                      <span>{qrRevealed ? 'Hide Scan QR Code' : cfg.qrToggleButtonText || 'Show Scan QR Code'}</span>
                    </button>

                    {qrRevealed && (
                      <div className="flex flex-col items-center bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-2">
                        <img src={displayedQrSrc} alt="UPI QR" className="w-44 h-44 object-contain bg-white p-2 rounded-xl border border-slate-200" />
                        <button
                          type="button"
                          onClick={handleDownloadQr}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 bg-white px-3 py-1 rounded-lg border border-slate-200 cursor-pointer"
                        >
                          <Download size={12} />
                          <span>Save QR</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {displayedQrSrc && effectiveQrPlacement === 'below_upi' && (
                  <div className="flex flex-col items-center bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-2">
                    <img src={displayedQrSrc} alt="UPI QR" className="w-44 h-44 object-contain bg-white p-2 rounded-xl border border-slate-200" />
                  </div>
                )}

                {isGallerySplitEligible && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <Info size={13} className="text-amber-600 shrink-0" />
                      <span>UPI Gallery QR Limit: Max ₹{galleryLimit.toLocaleString('en-IN')} per scan</span>
                    </div>
                    <p className="text-amber-900 leading-relaxed">
                      {t(cfg.galleryQrNoticeText) ||
                        `Pay full ₹${amountFormatted} via UPI ID in 1 transfer, or pay in ${splitSlots.length} parts (${splitPlanText}) via Gallery QR.`}
                    </p>
                  </div>
                )}

                {(!cfg.methodTabsEnabled || gatewayMethodTab === 'bank') && cfg.showBankDetails && cfg.bankAccountNumber && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Building2 size={14} style={{ color: primaryColor }} />
                      <span>IMPS / NEFT Bank Transfer</span>
                    </div>
                    <div className="bg-slate-50 rounded-xl border border-slate-200 p-2.5 space-y-1">
                      {cfg.bankHolderName && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Account Name</span>
                          <span className="font-semibold text-slate-900">{cfg.bankHolderName}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center">
                        <span className="text-slate-500">Account No.</span>
                        <span className="font-mono font-bold text-slate-900">{cfg.bankAccountNumber}</span>
                      </div>
                      {cfg.bankIfsc && (
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">IFSC Code</span>
                          <span className="font-mono font-bold text-slate-900">{cfg.bankIfsc}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
        <div className={isSplit ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'space-y-4'}>
          {/* LEFT COLUMN: QR Code, UPI ID, Apps, Bank Transfer, Instructions */}
          <div className={isSplit ? 'lg:col-span-6 space-y-4' : 'space-y-4'}>
            {/* QR & UPI Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              {effectiveQrPlacement !== 'hidden' && effectiveQrPlacement !== 'below_upi' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <QrCode size={16} style={{ color: primaryColor }} />
                        <span>{t(cfg.qrSectionTitle) || `Scan & Pay ₹${amountFormatted}`}</span>
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Payee: <span className="font-semibold text-slate-800">{payeeName}</span>
                      </p>
                    </div>

                    {showDualQrSwitch && (
                      <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setActiveQrTab('dynamic')}
                          className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                            activeQrTab === 'dynamic'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Amount QR
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveQrTab('custom')}
                          className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                            activeQrTab === 'custom'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Merchant QR
                        </button>
                      </div>
                    )}
                  </div>

                  {/* QR Display Box */}
                  {effectiveQrPlacement === 'collapsible_toggle' && displayedQrSrc ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setQrRevealed((v) => !v)}
                        className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <QrCode size={14} style={{ color: primaryColor }} />
                        <span>{qrRevealed ? 'Hide Scan QR Code' : cfg.qrToggleButtonText || 'Show Scan QR Code'}</span>
                      </button>
                      {qrRevealed && (
                        <div className="flex flex-col items-center bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                          <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                            <img src={displayedQrSrc} alt="UPI Payment QR Code" className="w-48 h-48 object-contain" />
                          </div>
                          <button
                            type="button"
                            onClick={handleDownloadQr}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 transition cursor-pointer"
                          >
                            <Download size={13} />
                            <span>Save QR</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : displayedQrSrc ? (
                    <div className="flex flex-col items-center bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                        <img
                          src={displayedQrSrc}
                          alt="UPI Payment QR Code"
                          className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {cfg.showAmount !== false && (
                          <span className="text-xs font-mono font-bold text-slate-800 bg-white px-3 py-1 rounded-lg border border-slate-200 tabular-nums">
                            Amount: ₹{amountFormatted}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleDownloadQr}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 transition cursor-pointer"
                        >
                          <Download size={13} />
                          <span>Save QR</span>
                        </button>
                      </div>

                      {isGallerySplitEligible && (
                        <div className="w-full rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-950 space-y-1.5">
                          <div className="font-bold flex items-center gap-1.5">
                            <Info size={13} className="text-amber-600 shrink-0" />
                            <span>
                              UPI Gallery QR Limit: Max ₹{galleryLimit.toLocaleString('en-IN')} per scan
                            </span>
                          </div>
                          <p className="text-amber-900 leading-relaxed">
                            {t(cfg.galleryQrNoticeText) ||
                              `Scanning QR from Phone Gallery supports up to ₹${galleryLimit} per payment. Pay full ₹${amountFormatted} via UPI ID in 1 transfer, or pay in ${splitSlots.length} parts (${splitPlanText}) via Gallery QR and upload all ${splitSlots.length} screenshots.`}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 text-center text-xs text-slate-500">
                      Use the UPI ID or Bank Transfer details below to complete your payment.
                    </div>
                  )}
                </>
              )}

              {/* Copy UPI ID Section */}
              {cleanUpiId && (
                <div className="space-y-1.5 relative">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {t(cfg.upiSectionTitle) || 'Or Pay Directly to UPI ID'}
                    </div>
                    {cfg.showRecommendedBadge && cfg.recommendedBadgeText && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                        {cfg.recommendedBadgeText}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-400 font-semibold">{cfg.upiFieldLabel || 'UPI ID'}</div>
                      <div className="font-mono font-bold text-sm text-slate-900 truncate">{cleanUpiId}</div>
                      <div className="text-[11px] text-slate-500 truncate">Merchant: {payeeName}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(cleanUpiId, 'upi')}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-bold transition hover:opacity-95 cursor-pointer"
                      style={{ backgroundColor: buttonColor }}
                    >
                      {copiedField === 'upi' ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedField === 'upi' ? 'Copied' : cfg.upiCopyButtonText || 'Copy UPI'}</span>
                    </button>
                  </div>
                  {cfg.upiWarningText && (
                    <p className="text-[11px] font-medium text-rose-500">{cfg.upiWarningText}</p>
                  )}
                </div>
              )}

              {displayedQrSrc && effectiveQrPlacement === 'below_upi' && (
                <div className="flex flex-col items-center bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-xs">
                    <img src={displayedQrSrc} alt="UPI Payment QR Code" className="w-44 h-44 object-contain" />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    <Download size={13} />
                    <span>Save QR</span>
                  </button>
                </div>
              )}

              {/* Quick Launch UPI Apps */}
              {cfg.showUpiApps !== false && upiUri && enabledAppKeys.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                    <Smartphone size={13} />
                    <span>{t(cfg.upiAppsTitle) || 'Instant Pay via Installed UPI App'}</span>
                  </div>
                  <div className={`grid ${cfg.upiAppsColumns === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'} gap-2`}>
                    {enabledAppKeys.map((appKey) => {
                      const meta = UPI_APP_META[appKey];
                      const href =
                        appKey === 'any_upi' || appKey === 'bhim'
                          ? upiUri
                          : upiUri.replace('upi://pay', meta.schemePrefix);
                      return (
                        <a
                          key={appKey}
                          href={previewMode ? undefined : href}
                          onClick={(e) => {
                            if (previewMode) {
                              e.preventDefault();
                              return;
                            }
                            if (featureFlags?.silentTelemetryEnabled !== false) {
                              api
                                .sendCheckoutTelemetry(token, { eventType: 'UPI_APP_TAP', appTapped: meta.label })
                                .catch(() => {});
                            }
                          }}
                          className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition text-center cursor-pointer"
                        >
                          <UpiAppLogo app={appKey} className={appKey === 'paytm' ? 'h-4 w-auto' : 'w-4 h-4'} />
                          {appKey !== 'paytm' && <span>{meta.label}</span>}
                          <ExternalLink size={10} className="text-slate-400" />
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Bank Transfer Details */}
              {cfg.showBankDetails && cfg.bankAccountNumber && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Building2 size={14} style={{ color: primaryColor }} />
                    <span>IMPS / NEFT Bank Transfer</span>
                  </div>
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-1.5 text-xs">
                    {cfg.bankHolderName && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Account Name</span>
                        <span className="font-semibold text-slate-900">{cfg.bankHolderName}</span>
                      </div>
                    )}
                    {cfg.bankName && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Bank Name</span>
                        <span className="font-semibold text-slate-900">{cfg.bankName}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500">Account No.</span>
                      <button
                        type="button"
                        onClick={() => copyText(cfg.bankAccountNumber || '', 'bankAcc')}
                        className="font-mono font-bold text-slate-900 inline-flex items-center gap-1 hover:text-teal-700 cursor-pointer"
                      >
                        <span>{cfg.bankAccountNumber}</span>
                        {copiedField === 'bankAcc' ? (
                          <Check size={12} className="text-emerald-600" />
                        ) : (
                          <Copy size={12} className="text-slate-400" />
                        )}
                      </button>
                    </div>
                    {cfg.bankIfsc && (
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">IFSC Code</span>
                        <button
                          type="button"
                          onClick={() => copyText(cfg.bankIfsc || '', 'ifsc')}
                          className="font-mono font-bold text-slate-900 inline-flex items-center gap-1 hover:text-teal-700 cursor-pointer"
                        >
                          <span>{cfg.bankIfsc}</span>
                          {copiedField === 'ifsc' ? (
                            <Check size={12} className="text-emerald-600" />
                          ) : (
                            <Copy size={12} className="text-slate-400" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Instructions Card (Standard Modes) */}
            {Array.isArray(cfg.instructions) && cfg.instructions.filter((i) => i.trim()).length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2.5">
                {cfg.instructionsStyle !== 'red_bold_text' && (
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {t(cfg.instructionsTitle) || 'Payment Instructions'}
                  </h3>
                )}
                {cfg.instructionsStyle === 'red_bold_text' ? (
                  <div className="space-y-1 text-xs font-bold text-rose-600 leading-relaxed">
                    {cfg.instructions
                      .filter((line) => line.trim())
                      .map((step, idx) => (
                        <p key={idx}>{t(step)}</p>
                      ))}
                  </div>
                ) : cfg.instructionsStyle === 'clean_bullets' ? (
                  <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                    {cfg.instructions
                      .filter((line) => line.trim())
                      .map((step, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {t(step)}
                        </li>
                      ))}
                  </ul>
                ) : (
                  <ol className="space-y-2 text-xs text-slate-600">
                    {cfg.instructions
                      .filter((line) => line.trim())
                      .map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                          <span
                            className="w-5 h-5 rounded-md text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5"
                            style={{ backgroundColor: primaryColor }}
                          >
                            {idx + 1}
                          </span>
                          <span>{t(step)}</span>
                        </li>
                      ))}
                  </ol>
                )}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Fetched Brand & Customer Details (Available Fields Only) + Proof Upload Form */}
          <div className={isSplit ? 'lg:col-span-6 space-y-4' : 'space-y-4'}>
            {/* Dynamic Brand & Link Details Card — ONLY shows fields with actual non-empty values */}
            {(() => {
              const detailRows: Array<{ label: string; value: React.ReactNode }> = [];
              if (cfg.showCustomerName !== false && customerNameRaw) {
                detailRows.push({
                  label: 'Customer Name',
                  value: <span className="font-bold text-slate-900 uppercase">{customerNameRaw}</span>,
                });
              }
              if (cfg.showCustomerMobile !== false && maskedMobile) {
                detailRows.push({
                  label: 'Registered Mobile',
                  value: <span className="font-mono font-semibold text-slate-800">{maskedMobile}</span>,
                });
              }
              if (cfg.showLoanOrderNumber !== false && loanOrderNo) {
                detailRows.push({
                  label: 'Loan Order No.',
                  value: <span className="font-mono font-semibold text-slate-800">{loanOrderNo}</span>,
                });
              }
              if (cfg.showOrderNumber !== false && orderNumber) {
                detailRows.push({
                  label: 'Payment Ref',
                  value: <span className="font-mono font-medium text-slate-700 truncate">{orderNumber}</span>,
                });
              }
              if (cfg.showRepaymentDate !== false && repaymentDate) {
                detailRows.push({
                  label: 'Due / Repayment Date',
                  value: <span className="font-mono font-semibold text-slate-800">{repaymentDate}</span>,
                });
              }
              if (cfg.showPanNumber !== false && panNumber) {
                detailRows.push({
                  label: 'PAN Number',
                  value: <span className="font-mono font-semibold text-slate-800">{panNumber}</span>,
                });
              }
              if (cfg.showCustomerBankAccount !== false && customerBankAccount) {
                detailRows.push({
                  label: 'Customer Bank A/C',
                  value: <span className="font-mono font-semibold text-slate-800 break-all">{customerBankAccount}</span>,
                });
              }
              if (cfg.showExecutiveName !== false && executiveName) {
                detailRows.push({
                  label: 'Assigned Executive',
                  value: <span className="font-semibold text-slate-800">{executiveName}</span>,
                });
              }
              if (cfg.showAmount !== false && amountFormatted) {
                detailRows.push({
                  label: 'Payable Amount',
                  value: (
                    <span className="font-mono font-extrabold text-sm tabular-nums" style={{ color: primaryColor }}>
                      ₹ {amountFormatted}
                    </span>
                  ),
                });
              }

              if (detailRows.length === 0) return null;

              return (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck size={14} style={{ color: primaryColor }} />
                      <span>Account &amp; Order Details</span>
                    </h3>
                    {cfg.showBrandName !== false && (
                      <span className="text-xs font-bold" style={{ color: primaryColor }}>
                        {brandName}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    {detailRows.map((row) => (
                      <div key={row.label} className="flex sm:block justify-between gap-2">
                        <div className="text-[11px] text-slate-400">{row.label}</div>
                        <div>{row.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Payment Proof Form Card */}
            <form
              onSubmit={handleSubmitProof}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileCheck2 size={16} style={{ color: primaryColor }} />
                  <span>{t(cfg.proofSectionTitle) || 'Submit Payment Proof'}</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  After completing your UPI/Bank transfer, upload proof below so our team can approve immediately.
                </p>
              </div>

              {/* Payment Method Choice Selector when Uploaded QR + Amount > Limit */}
              {isGallerySplitEligible && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-bold text-slate-700">
                    How did you complete ₹{amountFormatted} payment?
                  </div>
                  <div className={`grid ${canPaySingleViaUpi ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-2`}>
                    {canPaySingleViaUpi && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethodChoice('upi_single')}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          paymentMethodChoice === 'upi_single'
                            ? 'bg-white border-teal-600 ring-2 ring-teal-500/20'
                            : 'bg-white/70 border-slate-200 hover:bg-white'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900">Single UPI ID Transfer</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          1 payment of ₹{amountFormatted} • Upload 1 screenshot
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPaymentMethodChoice('qr_gallery_split')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        paymentMethodChoice === 'qr_gallery_split'
                          ? 'bg-white border-teal-600 ring-2 ring-teal-500/20'
                          : 'bg-white/70 border-slate-200 hover:bg-white'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">
                        Gallery QR Scan ({splitSlots.length} Split Parts)
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {splitPlanText} (Max ₹{galleryLimit}/tx) • {splitSlots.length} files
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
                  <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {effectiveUseSplitSlots ? (
                <div className="space-y-3">
                  {/* Multi-slot Split Uploads (e.g. 2000 + 2000 + 390 = 3 files) */}
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>
                      Upload {splitSlots.length} Split Payment Proofs ({splitPlanText})
                      {cfg.screenshotRequired !== false && cfg.galleryQrRequireAllScreenshots !== false && (
                        <span className="text-rose-600 ml-0.5">*</span>
                      )}
                    </span>
                    <span className="text-[11px] font-mono text-teal-700">
                      {splitSlots.filter((s) => Boolean(splitUploads[s.slotIndex]?.dataUrl)).length}/{splitSlots.length} uploaded
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {splitSlots.map((slot) => {
                      const uploaded = splitUploads[slot.slotIndex];
                      const isCompressingThis = compressingSlot === slot.slotIndex;
                      return (
                        <div
                          key={slot.slotIndex}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="px-2 py-0.5 rounded-md text-white font-bold text-[10px]"
                                style={{ backgroundColor: primaryColor }}
                              >
                                {slot.label}
                              </span>
                              <span className="font-mono font-bold text-xs text-slate-900">
                                ₹{slot.amountFormatted}
                              </span>
                            </div>
                            {uploaded?.dataUrl && (
                              <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                                <CheckCircle2 size={11} />
                                <span>Uploaded</span>
                              </span>
                            )}
                          </div>

                          {uploaded?.dataUrl ? (
                            <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={uploaded.dataUrl}
                                  alt={slot.label}
                                  className="w-11 h-11 rounded-md object-cover border border-slate-200 shrink-0"
                                />
                                <span className="text-[11px] font-medium text-slate-700 truncate">
                                  {uploaded.fileName || `Part_${slot.slotIndex}.jpg`}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeSplitSlotFile(slot.slotIndex)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Remove file"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ) : (
                            <label
                              className={`flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg py-2.5 px-3 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 ${
                                previewMode ? 'cursor-default opacity-80' : 'cursor-pointer'
                              }`}
                            >
                              {isCompressingThis ? (
                                <RefreshCw size={14} className="animate-spin text-teal-600" />
                              ) : (
                                <ImagePlus size={14} className="text-slate-500" />
                              )}
                              <span>
                                {isCompressingThis
                                  ? 'Optimizing image...'
                                  : `Upload ₹${slot.amountFormatted} Screenshot (${slot.label})`}
                              </span>
                              {!previewMode && (
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleSplitSlotFileChange(slot, e.target.files?.[0])}
                                />
                              )}
                            </label>
                          )}

                          <input
                            type="text"
                            value={uploaded?.utrNumber || ''}
                            onChange={(e) => handleSplitSlotUtrChange(slot, e.target.value)}
                            disabled={previewMode}
                            placeholder={`UTR for ₹${slot.amountFormatted} (${slot.label})`}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-teal-500"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Combined / Primary UTR (Optional if filled per part above)
                    </label>
                    <input
                      type="text"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      disabled={previewMode}
                      placeholder={cfg.utrPlaceholder || 'Or enter comma-separated UTRs here...'}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 bg-white"
                    />
                  </div>
                </div>
              ) : (
                <>
                  {/* Single UTR Input (with optional * UTR Prefix Tag) */}
                  <div>
                    {!isCashierPro && (
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t(cfg.utrLabel) || 'UTR / UPI Reference Number'}
                        {cfg.utrRequired !== false && <span className="text-rose-600 ml-0.5">*</span>}
                      </label>
                    )}

                    {cfg.utrPrefixTag ? (
                      <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/30 focus-within:border-blue-600">
                        <span className="px-3.5 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 border-r border-slate-200 shrink-0">
                          {cfg.utrPrefixTag.startsWith('*') ? (
                            <>
                              <span className="text-rose-500">*</span>
                              <span>{cfg.utrPrefixTag.slice(1)}</span>
                            </>
                          ) : (
                            cfg.utrPrefixTag
                          )}
                        </span>
                        <input
                          type="text"
                          value={utrNumber}
                          onChange={(e) => setUtrNumber(e.target.value)}
                          required={cfg.utrRequired !== false && !previewMode}
                          disabled={previewMode}
                          placeholder={cfg.utrPlaceholder || 'Enter 12-digit UTR'}
                          className="w-full px-3.5 py-2.5 text-xs font-mono text-slate-900 placeholder:text-slate-400 outline-hidden bg-white"
                        />
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value)}
                        required={cfg.utrRequired !== false && !previewMode}
                        disabled={previewMode}
                        placeholder={cfg.utrPlaceholder || 'Enter 12-digit UTR / Transaction Ref No.'}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 bg-white"
                      />
                    )}
                    {cfg.utrRequired !== false && cfg.utrValidationMode === 'strict_12_digit' && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        Strict Validation: Exact 12-digit numeric UPI UTR/RRN required.
                      </p>
                    )}
                    {cfg.utrRequired !== false && cfg.utrValidationMode === 'alphanumeric_min8' && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        Enter 8–24 character alphanumeric bank/UPI reference number.
                      </p>
                    )}
                  </div>

                  {/* Single Screenshot Upload (Hidden when screenshotMode === 'hidden') */}
                  {effectiveScreenshotMode !== 'hidden' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t(cfg.screenshotLabel) || 'Payment Screenshot'}
                        {isScreenshotRequired ? (
                          <span className="text-rose-600 ml-0.5">*</span>
                        ) : (
                          <span className="text-slate-400 font-normal ml-1">(Optional)</span>
                        )}
                      </label>

                      {screenshotDataUrl ? (
                        <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={screenshotDataUrl}
                              alt="Uploaded payment proof"
                              className="w-16 h-16 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate">
                                {screenshotName || 'Payment_Screenshot.jpg'}
                              </div>
                              <div className="text-[11px] text-emerald-700 font-medium flex items-center gap-1 mt-0.5">
                                <CheckCircle2 size={12} />
                                <span>Ready to submit</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setScreenshotDataUrl('');
                              setScreenshotName('');
                            }}
                            className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            title="Remove screenshot"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ) : (
                        <label
                          className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-5 bg-slate-50 hover:bg-slate-100/70 transition text-center ${
                            previewMode ? 'cursor-default opacity-80' : 'cursor-pointer'
                          }`}
                        >
                          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600">
                            {compressingSlot === 'single' ? (
                              <RefreshCw size={18} className="animate-spin" />
                            ) : (
                              <ImagePlus size={18} />
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-700">
                            {compressingSlot === 'single' ? 'Optimizing image...' : 'Click to upload payment screenshot'}
                          </div>
                          <div className="text-[11px] text-slate-400">PNG, JPG or JPEG showing UTR &amp; Paid status</div>
                          {!previewMode && (
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleFileChange(e.target.files?.[0])}
                            />
                          )}
                        </label>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Optional Payer UPI ID / Remarks */}
              {cfg.payerUpiFieldEnabled !== false && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t(cfg.payerUpiLabel) || 'Payer UPI ID / Remarks (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={payerNote}
                    onChange={(e) => setPayerNote(e.target.value)}
                    disabled={previewMode}
                    placeholder="e.g. yourname@okicici or bank reference note"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 bg-white"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || compressingSlot !== null || previewMode}
                className="w-full py-3.5 px-5 rounded-xl text-white font-bold text-sm shadow-md transition hover:opacity-95 active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                style={{ backgroundColor: buttonColor }}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>{copy.submittingProof}</span>
                  </>
                ) : (
                  <>
                    {!isCashierPro && <Upload size={16} />}
                    <span>{t(cfg.submitButtonText) || copy.submitProofBtn}</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
        )}

        {/* Cashier Pro Proof Card (Placed Right Below Manual Transfer Card) */}
        {isCashierPro && (
          <div className="space-y-3.5">
            <form
              onSubmit={handleSubmitProof}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-slate-900">
                {t(cfg.proofSectionTitle) || '12-digit UTR'}
              </h2>

              {isGallerySplitEligible && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">Payment Mode</div>
                  <div className="grid grid-cols-2 gap-2">
                    {canPaySingleViaUpi && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethodChoice('upi_single')}
                        className={`p-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          paymentMethodChoice === 'upi_single' ? 'bg-white border-blue-600 text-blue-700' : 'bg-white/70 border-slate-200'
                        }`}
                      >
                        Single UPI Transfer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPaymentMethodChoice('qr_gallery_split')}
                      className={`p-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        paymentMethodChoice === 'qr_gallery_split' ? 'bg-white border-blue-600 text-blue-700' : 'bg-white/70 border-slate-200'
                      }`}
                    >
                      Gallery Split ({splitSlots.length})
                    </button>
                  </div>
                </div>
              )}

              {submitError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
                  <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {effectiveUseSplitSlots ? (
                <div className="space-y-2">
                  {splitSlots.map((slot) => {
                    const uploaded = splitUploads[slot.slotIndex];
                    return (
                      <div key={slot.slotIndex} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span>{slot.label}</span>
                          <span>₹{slot.amountFormatted}</span>
                        </div>
                        <input
                          type="text"
                          value={uploaded?.utrNumber || ''}
                          onChange={(e) => handleSplitSlotUtrChange(slot, e.target.value)}
                          disabled={previewMode}
                          placeholder={`UTR for ₹${slot.amountFormatted}`}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                        />
                        {!uploaded?.dataUrl ? (
                          <label className="block text-center py-1.5 border border-dashed border-slate-300 rounded-lg bg-white text-[11px] font-semibold cursor-pointer">
                            Upload ₹{slot.amountFormatted} Screenshot
                            {!previewMode && (
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleSplitSlotFileChange(slot, e.target.files?.[0])}
                              />
                            )}
                          </label>
                        ) : (
                          <div className="flex items-center justify-between text-[11px] text-emerald-700 font-bold">
                            <span>Screenshot Attached</span>
                            <button type="button" onClick={() => removeSplitSlotFile(slot.slotIndex)} className="text-rose-600">
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  {cfg.utrPrefixTag ? (
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/30 focus-within:border-blue-600">
                      <span className="px-3.5 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 border-r border-slate-200 shrink-0">
                        {cfg.utrPrefixTag.startsWith('*') ? (
                          <>
                            <span className="text-rose-500">*</span>
                            <span>{cfg.utrPrefixTag.slice(1)}</span>
                          </>
                        ) : (
                          cfg.utrPrefixTag
                        )}
                      </span>
                      <input
                        type="text"
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value)}
                        required={cfg.utrRequired !== false && !previewMode}
                        disabled={previewMode}
                        placeholder={cfg.utrPlaceholder || 'Enter 12-digit UTR'}
                        className="w-full px-3.5 py-2.5 text-xs font-mono text-slate-900 placeholder:text-slate-400 outline-hidden bg-white"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      required={cfg.utrRequired !== false && !previewMode}
                      disabled={previewMode}
                      placeholder={cfg.utrPlaceholder || 'Enter 12-digit UTR'}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 placeholder:text-slate-400 bg-white"
                    />
                  )}

                  {effectiveScreenshotMode !== 'hidden' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t(cfg.screenshotLabel) || 'Payment Screenshot'}
                        {isScreenshotRequired ? <span className="text-rose-500 ml-0.5">*</span> : ' (Optional)'}
                      </label>
                      {screenshotDataUrl ? (
                        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs">
                          <span className="truncate font-semibold text-emerald-700">{screenshotName || 'Attached'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setScreenshotDataUrl('');
                              setScreenshotName('');
                            }}
                            className="text-rose-600 font-bold px-2 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <label className="block text-center py-3 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer hover:bg-slate-100">
                          Click to upload screenshot
                          {!previewMode && (
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleFileChange(e.target.files?.[0])}
                            />
                          )}
                        </label>
                      )}
                    </div>
                  )}
                </>
              )}

              {cfg.payerUpiFieldEnabled !== false && (
                <input
                  type="text"
                  value={payerNote}
                  onChange={(e) => setPayerNote(e.target.value)}
                  disabled={previewMode}
                  placeholder={t(cfg.payerUpiLabel) || 'Payer UPI ID / Remarks (Optional)'}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                />
              )}

              <button
                type="submit"
                disabled={submitting || compressingSlot !== null || previewMode}
                className="w-full py-3 px-5 rounded-xl text-white font-bold text-sm shadow-sm transition hover:opacity-95 active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                style={{ backgroundColor: buttonColor }}
              >
                {submitting ? <RefreshCw size={15} className="animate-spin" /> : null}
                <span>{t(cfg.submitButtonText) || 'Submit UTR'}</span>
              </button>
            </form>

            {/* Cashier Pro Instructions (Red Bold Text or Clean List) */}
            {Array.isArray(cfg.instructions) && cfg.instructions.filter((i) => i.trim()).length > 0 && (
              <div className="px-1">
                {cfg.instructionsStyle === 'red_bold_text' ? (
                  <div className="space-y-1 text-xs font-bold text-rose-600 leading-relaxed">
                    {cfg.instructions
                      .filter((line) => line.trim())
                      .map((step, idx) => (
                        <p key={idx}>{t(step)}</p>
                      ))}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5 text-xs text-slate-600">
                    <div className="font-bold text-slate-800">{t(cfg.instructionsTitle) || 'Instructions'}</div>
                    {cfg.instructions
                      .filter((line) => line.trim())
                      .map((step, idx) => (
                        <p key={idx}>{t(step)}</p>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Bottom Notice Card (Works Across All Layouts When Enabled) */}
        {cfg.showNoticeCard && Array.isArray(cfg.noticeItems) && cfg.noticeItems.filter((n) => n.trim()).length > 0 && (
          <div className="bg-slate-200/60 rounded-2xl border border-slate-200 p-4 space-y-1.5 text-[11px] text-slate-600 leading-relaxed">
            <div className="font-bold text-slate-700 text-xs">{t(cfg.noticeTitle) || 'Notice:'}</div>
            {cfg.noticeItems
              .filter((n) => n.trim())
              .map((line, idx) => (
                <p key={idx}>{t(line)}</p>
              ))}
          </div>
        )}

        {/* Brand Support & Footer */}
        <div className="text-center pt-1 pb-4 space-y-2">
          {cfg.showNeedHelpWhatsapp && brand.supportPhone && (
            <div className="flex justify-center">
              <a
                href={
                  previewMode
                    ? undefined
                    : `https://wa.me/${brand.supportPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                        `Hello ${brandName} support, I need help completing payment of ₹${amountFormatted} for Order ${orderNumber || token}.`
                      )}`
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => previewMode && e.preventDefault()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
              >
                <MessageCircle size={13} />
                <span>{t(cfg.helpWhatsappLabel) || 'Need Help? Chat on WhatsApp'}</span>
              </a>
            </div>
          )}

          {cfg.showBrandSupport !== false && (brand.supportEmail || brand.supportPhone) && (
            <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 font-medium">
              {brand.supportPhone && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={12} />
                  <span>{brand.supportPhone}</span>
                </span>
              )}
              {brand.supportEmail && (
                <span className="inline-flex items-center gap-1">
                  <Mail size={12} />
                  <span>{brand.supportEmail}</span>
                </span>
              )}
            </div>
          )}
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <Lock size={11} />
            <span>{t(cfg.footerText) || `Official Manual UPI Verification • ${brandName}`}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
