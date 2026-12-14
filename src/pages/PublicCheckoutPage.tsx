import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  BadgePercent,
  RefreshCw,
  Lock,
  Printer,
  Split,
  XCircle,
  ArrowLeft,
  ShieldCheck,
  Languages,
} from 'lucide-react';
import { api } from '../services/api.js';
import { ManualPaymentCheckout } from '../components/ManualPaymentCheckout.js';
import { SeamlessPaymentSheet } from '../components/SeamlessPaymentSheet.js';
import { PrintableReceiptModal } from '../components/PrintableReceiptModal.js';
import { BrandVisualCheckoutView } from '../components/BrandVisualCheckoutView.js';
import { CHECKOUT_TRANSLATIONS, getCheckoutStrings } from '../i18n/checkoutTranslations.js';
import { CheckoutLanguage, LanguageConfig } from '../types/index.js';

interface PublicCheckoutProps {
  token: string;
  brandSlug?: string;
  onBackToAdmin?: () => void;
}

export const PublicCheckoutPage: React.FC<PublicCheckoutProps> = ({
  token,
  brandSlug,
  onBackToAdmin,
}) => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [manualStarted, setManualStarted] = useState(false);
  const [payChoice, setPayChoice] = useState<'full' | 'partial'>('full');
  const [partialAmountInput, setPartialAmountInput] = useState('');
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [seamlessSheet, setSeamlessSheet] = useState<{
    open: boolean;
    gatewayOrderNo?: string | null;
    payUrl?: string | null;
    amount: string;
    gatewayAdapter: string;
  }>({ open: false, amount: '0.00', gatewayAdapter: 'eaglepay' });
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<CheckoutLanguage>('en');
  const langInitializedRef = useRef<string | null>(null);
  const telemetrySentRef = useRef<string | null>(null);
  const mountTimeRef = useRef<number>(Date.now());

  const fetchDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getPublicCheckout(token);
      if (res.success && res.data) {
        setData(res.data);
        if (langInitializedRef.current !== token) {
          langInitializedRef.current = token;
          const defaultLang = (res.data.languageConfig?.defaultLanguage || 'en') as CheckoutLanguage;
          setLang(defaultLang);
        }
        if (res.data.brand?.name) {
          document.title = `${res.data.brand.name} - Official Payment Portal`;
        }
      } else {
        setError(res.error || 'Payment link not found or expired.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load payment details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchDetails();
    }
  }, [token]);

  // 100% Silent Customer Telemetry Collector (no UI shown to borrower)
  useEffect(() => {
    if (!token || !data || onBackToAdmin) return;
    if (data.featureFlags?.silentTelemetryEnabled === false) return;

    if (telemetrySentRef.current !== token) {
      telemetrySentRef.current = token;
      mountTimeRef.current = Date.now();

      let webglFingerprint = '';
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
        if (gl) {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          webglFingerprint = dbg
            ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
            : String(gl.getParameter(gl.RENDERER) || '');
        }
      } catch {
        // silent
      }

      const nav = navigator as any;
      const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
      api
        .sendCheckoutTelemetry(token, {
          eventType: 'DEVICE_FINGERPRINT',
          screenRes: `${window.screen.width}x${window.screen.height}`,
          colorDepth: window.screen.colorDepth,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          platform: navigator.platform,
          language: navigator.language,
          cpuCores: navigator.hardwareConcurrency,
          deviceMemoryGb: nav.deviceMemory,
          connectionType: conn?.effectiveType,
          rttMs: conn?.rtt,
          touchSupport: navigator.maxTouchPoints > 0,
          webglFingerprint: webglFingerprint.slice(0, 140) || undefined,
          referrer: document.referrer || undefined,
        })
        .catch(() => {});
    }

    const sendDwellPing = () => {
      const dwellSeconds = Math.max(1, Math.round((Date.now() - mountTimeRef.current) / 1000));
      try {
        fetch(`/api/public/checkout/${encodeURIComponent(token)}/telemetry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventType: 'DWELL_PING', dwellSeconds }),
          keepalive: true,
        }).catch(() => {});
      } catch {
        // silent
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sendDwellPing();
    };
    window.addEventListener('beforeunload', sendDwellPing);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', sendDwellPing);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token, data, onBackToAdmin]);

  // Expose global callback for templates embedding custom {{payment.button}}
  useEffect(() => {
    (window as any).__initiatePay = () => {
      handlePayNow();
    };
    return () => {
      delete (window as any).__initiatePay;
    };
  });

  // Auto-poll status only while awaiting payment confirmation on an initiated order or manual proof review
  useEffect(() => {
    const status = data?.link?.status;
    if (!data?.link) return;
    const shouldPoll =
      status === 'REVIEW_REQUIRED' ||
      ((status === 'PENDING' || status === 'PARTIALLY_PAID') && Boolean(data.link.gatewayOrderNo));
    if (!shouldPoll) return;

    const pollSecs = Math.max(2, Math.min(30, Number(data?.manualConfig?.autoPollStatusSeconds || 4)));
    const interval = setInterval(() => {
      api
        .checkPublicStatus(token)
        .then((res) => {
          if (
            res.status === 'SUCCESS' ||
            (res.link && res.link.status === 'SUCCESS') ||
            (res.status && res.status !== data.link.status)
          ) {
            fetchDetails();
          }
        })
        .catch(() => {});
    }, pollSecs * 1000);

    return () => clearInterval(interval);
  }, [token, data]);

  const [redirectSecondsLeft, setRedirectSecondsLeft] = useState<number | null>(null);
  const resolvedRedirectUrl = (() => {
    const raw = String(data?.manualConfig?.redirectOnApproveUrl || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      const lnk = data?.link || {};
      return raw
        .replace(/{{token}}/g, encodeURIComponent(String(lnk.token || token)))
        .replace(/{{orderNo}}/g, encodeURIComponent(String(lnk.loanOrderNumber || lnk.merchantOrderNo || '')))
        .replace(/{{amount}}/g, encodeURIComponent(String(lnk.amountFormatted || lnk.amount || '')))
        .replace(/{{utr}}/g, encodeURIComponent(String(lnk.gatewayOrderNo || lnk.manualSubmission?.utrNumber || '')));
    } catch {
      return '';
    }
  })();

  useEffect(() => {
    if (data?.link?.status !== 'SUCCESS' || !resolvedRedirectUrl || onBackToAdmin) {
      setRedirectSecondsLeft(null);
      return;
    }
    const delay = Math.max(1, Math.min(30, Number(data?.manualConfig?.redirectDelaySeconds || 4)));
    setRedirectSecondsLeft(delay);
    const timer = setInterval(() => {
      setRedirectSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(timer);
          window.location.assign(resolvedRedirectUrl);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [data?.link?.status, resolvedRedirectUrl, data?.manualConfig?.redirectDelaySeconds, onBackToAdmin]);

  const handlePayNow = async () => {
    setPaying(true);
    setError(null);
    try {
      const linkObj = data?.link || {};
      const featureFlagsObj = data?.featureFlags || {};
      const rem =
        typeof linkObj.remainingAmount === 'number'
          ? linkObj.remainingAmount
          : Math.max(0, Number(linkObj.amount || 0) - Number(linkObj.paidAmount || 0));
      const minPartial = Math.min(rem || linkObj.amount || 0, Math.max(1, Number(linkObj.minPartialAmount || 500)));

      let requestedPayAmount: number | undefined;
      if (linkObj.allowPartialPayment && featureFlagsObj.partialPaymentsEnabled !== false && payChoice === 'partial') {
        const parsed = parseFloat(partialAmountInput);
        if (!Number.isFinite(parsed) || parsed < minPartial || parsed > rem) {
          setError(`Please enter a partial installment amount between ₹${minPartial.toFixed(2)} and ₹${rem.toFixed(2)}.`);
          setPaying(false);
          return;
        }
        requestedPayAmount = Math.round(parsed * 100) / 100;
      }

      const res = await api.initiatePublicPay(token, requestedPayAmount);
      if (res.success && (res.mode === 'manual' || (!res.mode && data?.link?.gatewayAdapter === 'manual'))) {
        setManualStarted(true);
        await fetchDetails();
        return;
      }

      if (res.success && res.mode === 'seamless') {
        const sData = res.seamlessData || {};
        setSeamlessSheet({
          open: true,
          gatewayOrderNo: sData.gatewayOrderNo || res.gatewayOrderNo || null,
          payUrl: sData.payUrl || res.payUrl || null,
          amount: String(sData.amount || Number(res.targetAmount || linkObj.amount || 0).toFixed(2)),
          gatewayAdapter: String(sData.gatewayAdapter || linkObj.gatewayAdapter || 'eaglepay'),
        });
        await fetchDetails();
        return;
      }

      if (res.success && res.payUrl) {
        // Direct redirect to the configured payment gateway (or bound gateway)
        window.location.href = res.payUrl;
        return;
      }

      if (res.success) {
        // Refresh status if gateway already updated
        await fetchDetails();
      } else {
        setError(res.error || 'Payment initialization failed. Please try again.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Checkout initiation failed. Please try again.');
    } finally {
      setPaying(false);
    }
  };

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      await api.checkPublicStatus(token);
      await fetchDetails();
    } catch (err) {
      console.error(err);
    } finally {
      setChecking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
        <div className="flex flex-col items-center gap-3 bg-white p-8 rounded-3xl shadow-xl border border-slate-100">
          <RefreshCw className="animate-spin text-teal-600" size={32} />
          <p className="text-xs font-semibold text-slate-600">Loading secure checkout...</p>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-xl text-center space-y-4 border border-slate-200">
          <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle size={28} />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Payment Link Unavailable</h2>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              onClick={fetchDetails}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition flex items-center gap-1.5"
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
            {onBackToAdmin && (
              <button
                onClick={onBackToAdmin}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition flex items-center gap-1.5"
              >
                <ArrowLeft size={13} />
                <span>Return to Admin</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const link = data?.link || {};
  const customer = data?.customer || {};
  const brand = data?.brand || {};
  const manualConfig = data?.manualConfig;
  const featureFlags = data?.featureFlags || {};
  const dpdInfo = data?.dpdInfo;
  const languageConfig: LanguageConfig = data?.languageConfig || {
    defaultLanguage: 'en',
    allowCustomerSwitch: true,
    enabledLanguages: ['en', 'hi', 'hinglish', 'mr', 'ta'],
  };
  const nocConfig = data?.nocDesignerConfig;
  const enabledLangs: CheckoutLanguage[] =
    Array.isArray(languageConfig.enabledLanguages) && languageConfig.enabledLanguages.length > 0
      ? languageConfig.enabledLanguages
      : ['en'];
  const showLangSwitcher =
    featureFlags.multiLanguageCheckoutEnabled !== false &&
    languageConfig.allowCustomerSwitch !== false &&
    enabledLangs.length > 1;
  const copy = getCheckoutStrings(
    featureFlags.multiLanguageCheckoutEnabled === false ? languageConfig.defaultLanguage : lang
  );

  const isPaid = link.status === 'SUCCESS';
  const isPartiallyPaid = link.status === 'PARTIALLY_PAID';
  const isExpired = link.status === 'EXPIRED';
  const isFailed = link.status === 'FAILED';
  const isDisabled = link.isEnabled === false;
  const isManualGateway = link.gatewayAdapter === 'manual';

  const totalAmountNum = typeof link.amount === 'number' ? link.amount : parseFloat(String(link.amountFormatted || '0')) || 0;
  const paidAmountNum = Math.max(0, Number(link.paidAmount || 0));
  const remainingAmountNum =
    typeof link.remainingAmount === 'number'
      ? Math.max(0, link.remainingAmount)
      : Math.max(0, Math.round((totalAmountNum - paidAmountNum) * 100) / 100);
  const minPartialNum = Math.min(remainingAmountNum || totalAmountNum, Math.max(1, Number(link.minPartialAmount || 500)));
  const partialEnabled = Boolean(link.allowPartialPayment) && featureFlags.partialPaymentsEnabled !== false && !isPaid;
  const activeCustomPay =
    partialEnabled && payChoice === 'partial' && Number.isFinite(parseFloat(partialAmountInput))
      ? Math.min(remainingAmountNum, Math.max(minPartialNum, Math.round(parseFloat(partialAmountInput) * 100) / 100))
      : remainingAmountNum > 0
        ? remainingAmountNum
        : totalAmountNum;

  const shouldRenderManualCheckout =
    isManualGateway &&
    !isPaid &&
    !isExpired &&
    !isFailed &&
    !isDisabled &&
    (Boolean(manualConfig?.directOpen) ||
      manualStarted ||
      link.status === 'REVIEW_REQUIRED' ||
      link.manualSubmission?.status === 'REJECTED');

  if (shouldRenderManualCheckout) {
    return (
      <>
        <ManualPaymentCheckout
          token={token}
          link={link}
          customer={customer}
          brand={brand}
          manualConfig={manualConfig}
          featureFlags={featureFlags}
          dpdInfo={dpdInfo}
          lang={featureFlags.multiLanguageCheckoutEnabled === false ? languageConfig.defaultLanguage : lang}
          languageConfig={languageConfig}
          onChangeLang={setLang}
          initialPayAmount={payChoice === 'partial' ? activeCustomPay : undefined}
          onOpenReceipt={() => setReceiptOpen(true)}
          onSubmitted={fetchDetails}
          onCheckStatus={handleCheckStatus}
          onBackToSummary={manualConfig?.directOpen ? undefined : () => setManualStarted(false)}
        />
        {receiptOpen && (
          <PrintableReceiptModal
            data={{
              token: link.token || token,
              merchantOrderNo: link.merchantOrderNo || '',
              loanOrderNumber: link.loanOrderNumber,
              status: link.status || 'PENDING',
              amount: totalAmountNum,
              amountFormatted: link.amountFormatted || totalAmountNum.toFixed(2),
              paidAmount: paidAmountNum,
              remainingAmount: remainingAmountNum,
              linkType: link.linkType,
              settlementMeta: link.settlementMeta,
              installments: link.installments,
              gatewayOrderNo: link.gatewayOrderNo,
              paidAt: link.paidAt,
              createdAt: link.createdAt,
              description: link.description,
              customerName: customer.name || customer.fullName || link.customerName,
              customerMobile: customer.mobile || link.customerMobile,
              panNumber: link.panNumber || customer.panNumber,
              bankAccount: link.bankAccount || customer.bankAccount,
              brandName: brand.name,
              brandLogo: brand.logoUrl,
              supportEmail: brand.supportEmail,
              supportPhone: brand.supportPhone,
              dpdInfo,
              nocConfig,
            }}
            onClose={() => setReceiptOpen(false)}
          />
        )}
      </>
    );
  }

  const brandName = brand.name || 'Official Payment Portal';
  const brandSlugName = brand.slug || brandSlug || 'pay';
  const primaryColor = brand.primaryColor || '#0f766e';
  const secondaryColor = brand.secondaryColor || '#0d9488';
  const buttonColor = brand.buttonColor || primaryColor;
  const buttonText = brand.buttonText || 'PAY NOW';

  // Format amount
  const amountFormatted = link.amountFormatted || (typeof link.amount === 'number' ? link.amount.toFixed(2) : '0.00');
  const remainingFormatted = remainingAmountNum.toFixed(2);
  const activePayFormatted = activeCustomPay.toFixed(2);

  // Format order number
  const orderNumber = link.loanOrderNumber || link.merchantOrderNo || 'N/A';

  // Customer display details
  const customerName = customer.name || customer.fullName || link.customerName || 'Customer';
  const rawMobile = customer.mobile || link.customerMobile || '';
  const digits = rawMobile.replace(/[^0-9]/g, '');
  const maskedMobile = digits.length >= 10 ? `${digits.slice(-10, -7)}****${digits.slice(-3)}` : rawMobile || 'Verified Mobile';

  const repaymentDate = link.repaymentDate || (link.expiresAt ? new Date(link.expiresAt).toLocaleDateString('en-GB') : 'Today');
  const panNumber = link.panNumber || customer.panNumber;
  const bankAccount = link.bankAccount || customer.bankAccount;
  const executiveName = link.executiveName || customer.executiveName;

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-between p-3 sm:p-4 antialiased font-sans"
      style={{ backgroundColor: brand.backgroundColor || '#f0fdfa' }}
    >
      {/* Top Banner if in Preview/Admin Testing Mode */}
      {onBackToAdmin && (
        <div className="w-full max-w-md mb-2 bg-slate-900 text-white px-4 py-2 rounded-2xl flex items-center justify-between text-xs shadow-md border border-slate-800">
          <div className="flex items-center gap-1.5 font-medium">
            <span>Customer Checkout View</span>
          </div>
          <button
            onClick={onBackToAdmin}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-teal-300 font-semibold transition"
          >
            <ArrowLeft size={13} />
            <span>Return to Admin</span>
          </button>
        </div>
      )}

      {showLangSwitcher && (
        <div className="w-full max-w-md mb-2 flex items-center justify-between text-xs">
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <ShieldCheck size={12} className="text-teal-600" />
            <span>{copy.officialPortal}</span>
          </span>
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1 shadow-2xs">
            <Languages size={13} className="text-slate-500" />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as CheckoutLanguage)}
              className="text-xs font-semibold text-slate-800 bg-transparent outline-hidden cursor-pointer"
            >
              {enabledLangs.map((code) => (
                <option key={code} value={code}>
                  {CHECKOUT_TRANSLATIONS[code]?.langName || code.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="max-w-md w-full my-auto space-y-3">
        {/* ========================================================================= */}
        {/* 1. SUCCESS STATE                                                          */}
        {/* ========================================================================= */}
        {isPaid ? (
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div
              className="p-8 text-white text-center"
              style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
            >
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center mx-auto mb-3 shadow-xs">
                <CheckCircle2 size={38} className="text-white" />
              </div>
              <h2 className="text-2xl font-black tracking-tight">{brand.successTitle || copy.paidSuccessTitle}</h2>
              <p className="text-xs text-white/90 mt-1.5 max-w-xs mx-auto leading-relaxed">
                {brand.successMessage || copy.paidSuccessSubtitle}
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-slate-50 rounded-2xl p-4 text-xs space-y-2.5 border border-slate-100">
                <div className="flex justify-between items-center text-slate-600">
                  <span>{copy.payableAmount}:</span>
                  <span className="font-extrabold font-mono text-base" style={{ color: primaryColor }}>
                    ₹ {amountFormatted}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span>{copy.orderNumber}:</span>
                  <span className="font-mono font-bold text-slate-800">{orderNumber}</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span>{copy.borrowerName}:</span>
                  <span className="font-bold text-slate-900 uppercase">{customerName}</span>
                </div>
                {link.paidAt && (
                  <div className="flex justify-between items-center text-slate-600">
                    <span>Payment Time:</span>
                    <span className="font-mono text-slate-700">{new Date(link.paidAt).toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-slate-600 pt-1 border-t border-slate-200/70">
                  <span>Status:</span>
                  <span className="font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 size={13} />
                    <span>{link.linkType === 'settlement' ? 'OTS Settled & Closed' : 'Verified & Settled'}</span>
                  </span>
                </div>
              </div>

              {link.linkType === 'settlement' && link.settlementMeta && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 text-xs space-y-1 text-indigo-950">
                  <div className="font-bold flex items-center gap-1.5">
                    <BadgePercent size={14} className="text-indigo-600" />
                    <span>{copy.settlementTitle}</span>
                  </div>
                  <p className="text-[11px] text-indigo-800">
                    Original Loan Due ₹{link.settlementMeta.originalLoanAmount.toLocaleString('en-IN')} is fully settled &amp; closed with{' '}
                    <b>{link.settlementMeta.waiverPercent}% waiver</b>.
                  </p>
                </div>
              )}

              {featureFlags.printableReceiptsEnabled !== false && (
                <button
                  type="button"
                  onClick={() => setReceiptOpen(true)}
                  className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Printer size={14} />
                  <span>{copy.downloadReceiptBtn}</span>
                </button>
              )}

              {resolvedRedirectUrl && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-center space-y-2">
                  {redirectSecondsLeft !== null && redirectSecondsLeft > 0 && (
                    <div className="text-[11px] font-semibold text-emerald-800 font-mono tabular-nums">
                      Redirecting to merchant portal in {redirectSecondsLeft}s...
                    </div>
                  )}
                  <a
                    href={resolvedRedirectUrl}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                  >
                    <span>Continue to Merchant</span>
                    <ArrowRight size={13} />
                  </a>
                </div>
              )}

              <div className="text-center text-xs text-slate-400 py-1">
                Thank you for choosing {brandName}. Your account records have been updated.
              </div>
            </div>
          </div>
        ) : isFailed ? (
          /* ========================================================================= */
          /* 2. FAILED STATE                                                           */
          /* ========================================================================= */
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
            <div className="p-8 bg-rose-600 text-white text-center">
              <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center mx-auto mb-3">
                <XCircle size={36} className="text-white" />
              </div>
              <h2 className="text-2xl font-black tracking-tight">{brand.failedTitle || 'Payment Unsuccessful'}</h2>
              <p className="text-xs text-white/90 mt-1 max-w-xs mx-auto leading-relaxed">
                {brand.failedMessage || 'Transaction could not be completed. Please try again.'}
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-rose-50 rounded-2xl p-4 text-xs space-y-2 border border-rose-100">
                <div className="flex justify-between text-slate-600">
                  <span>{copy.payableAmount}:</span>
                  <span className="font-bold font-mono text-slate-900">₹ {amountFormatted}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{copy.orderNumber}:</span>
                  <span className="font-mono text-slate-800">{orderNumber}</span>
                </div>
              </div>

              <button
                onClick={handlePayNow}
                disabled={paying}
                className="flex items-center justify-center gap-2 w-full py-4 px-4 rounded-2xl text-white font-extrabold text-sm shadow-lg transition active:scale-98 cursor-pointer"
                style={{ backgroundColor: buttonColor }}
              >
                <span>{paying ? copy.processing : 'Try Again'}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        ) : isExpired ? (
          /* ========================================================================= */
          /* 3. EXPIRED STATE                                                          */
          /* ========================================================================= */
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 p-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Clock size={28} />
            </div>
            <h2 className="text-xl font-bold text-slate-900">{copy.expiredTitle}</h2>
            <p className="text-xs text-slate-500 leading-relaxed">{copy.expiredSubtitle}</p>
          </div>
        ) : isDisabled ? (
          /* ========================================================================= */
          /* 4. DISABLED STATE                                                         */
          /* ========================================================================= */
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 p-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
              <AlertTriangle size={28} />
            </div>
            <h2 className="text-xl font-bold text-slate-900">{copy.disabledTitle}</h2>
            <p className="text-xs text-slate-500">{copy.disabledSubtitle}</p>
          </div>
        ) : brand.pageConfig?.renderMode === 'custom_html' && data?.renderedHtml ? (
          /* ========================================================================= */
          /* 5A. CUSTOM HTML TEMPLATE OVERRIDE MODE                                    */
          /* ========================================================================= */
          <div className="space-y-3">
            {error && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle size={15} />
                <span>{error}</span>
              </div>
            )}

            <div
              onClick={(e) => {
                const target = e.target as HTMLElement | null;
                if (
                  target?.closest(
                    '[data-pay-trigger], .pay-now-action-btn, [data-action="pay"], button[data-pay]'
                  )
                ) {
                  e.preventDefault();
                  if (!paying) {
                    void handlePayNow();
                  }
                }
              }}
              dangerouslySetInnerHTML={{ __html: data.renderedHtml }}
            />

            {!(
              data.renderedHtml.includes('data-pay-trigger') ||
              data.renderedHtml.includes('pay-now-action-btn') ||
              data.renderedHtml.includes('data-action="pay"') ||
              data.renderedHtml.includes('data-pay')
            ) && (
              <button
                type="button"
                onClick={handlePayNow}
                disabled={paying}
                className="w-full py-4 px-6 rounded-2xl text-white font-extrabold text-sm shadow-xl transition transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                style={{ backgroundColor: buttonColor }}
              >
                {paying ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>{copy.processing}</span>
                  </>
                ) : (
                  <>
                    <span>{buttonText}</span>
                    <span>•</span>
                    <span className="font-mono tabular-nums">₹ {activePayFormatted}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            )}

            <div className="text-center pt-3 pb-6">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 font-medium">
                <Lock size={12} className="text-slate-500" />
                <span>{copy.secureVerified} • {brandName}</span>
              </div>
            </div>
          </div>
        ) : (
          /* ========================================================================= */
          /* 5B. VISUAL BUILDER CHECKOUT VIEW (All BrandPageConfig Customizations)     */
          /* ========================================================================= */
          <div className="pb-4">
            <BrandVisualCheckoutView
              brand={brand}
              pageConfig={brand.pageConfig}
              link={{ ...link, repaymentDate: link.repaymentDate || repaymentDate }}
              customer={customer}
              dpdInfo={dpdInfo}
              copyLabels={copy}
              paying={paying}
              error={error}
              activePayAmount={activeCustomPay}
              printableReceiptsEnabled={featureFlags.printableReceiptsEnabled !== false}
              onOpenReceipt={() => setReceiptOpen(true)}
              onProceedPay={handlePayNow}
              extraMiddleCards={
                <>
                  {link.linkType === 'settlement' && link.settlementMeta && featureFlags.settlementModeEnabled !== false && (
                    <div className="bg-white rounded-3xl shadow-lg border border-indigo-200 p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                            <BadgePercent size={17} />
                          </div>
                          <div>
                            <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                              Approved Loan Settlement (OTS)
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {link.settlementMeta.approvalRef ? `Ref: ${link.settlementMeta.approvalRef}` : 'Full & Final Loan Closure Offer'}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px] tabular-nums">
                          {link.settlementMeta.waiverPercent}% WAIVER
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-3 border border-slate-200 text-center">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Original Loan</span>
                          <span className="font-mono text-xs font-bold text-slate-500 line-through tabular-nums">
                            ₹{link.settlementMeta.originalLoanAmount.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-emerald-700 font-bold block">Approved Waiver</span>
                          <span className="font-mono text-xs font-extrabold text-emerald-700 tabular-nums">
                            -₹{link.settlementMeta.waiverAmount.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-indigo-700 font-bold block">Settlement Pay</span>
                          <span className="font-mono text-xs font-extrabold text-indigo-900 tabular-nums">
                            ₹{amountFormatted}
                          </span>
                        </div>
                      </div>

                      {link.settlementMeta.officerName && (
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>Approved By Settlement Officer</span>
                          <span className="font-bold text-slate-900">{link.settlementMeta.officerName}</span>
                        </div>
                      )}

                      <p className="text-[11px] text-slate-600 leading-relaxed bg-indigo-50/50 border border-indigo-100 rounded-xl p-2.5">
                        {link.settlementMeta.terms ||
                          `Upon completing ₹${amountFormatted}, your entire ₹${link.settlementMeta.originalLoanAmount.toLocaleString('en-IN')} loan account will be permanently settled and closed with No Objection Certificate (NOC).`}
                      </p>
                    </div>
                  )}

                  {partialEnabled && (
                    <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                          <Split size={14} className="text-teal-600" />
                          <span>Choose Payment Option</span>
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                          Min Installment ₹{minPartialNum.toFixed(0)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setPayChoice('full')}
                          className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                            payChoice === 'full'
                              ? 'border-teal-600 bg-teal-50/60 ring-2 ring-teal-500/20'
                              : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                          }`}
                        >
                          <div className="font-bold text-slate-900">Full Remaining</div>
                          <div className="font-mono font-extrabold text-teal-700 mt-0.5 tabular-nums">
                            ₹{remainingFormatted}
                          </div>
                        </button>

                        <div
                          onClick={() => {
                            setPayChoice('partial');
                            if (!partialAmountInput) {
                              setPartialAmountInput(
                                String(Math.min(remainingAmountNum, Math.max(minPartialNum, Math.round(remainingAmountNum / 2))))
                              );
                            }
                          }}
                          className={`p-3 rounded-2xl border transition cursor-pointer ${
                            payChoice === 'partial'
                              ? 'border-teal-600 bg-teal-50/60 ring-2 ring-teal-500/20'
                              : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                          }`}
                        >
                          <div className="font-bold text-slate-900 mb-1">Partial Installment</div>
                          <div className="flex items-center gap-1">
                            <span className="text-slate-500 font-bold">₹</span>
                            <input
                              type="number"
                              min={minPartialNum}
                              max={remainingAmountNum}
                              step="1"
                              placeholder={String(minPartialNum)}
                              value={partialAmountInput}
                              onFocus={() => setPayChoice('partial')}
                              onChange={(e) => {
                                setPayChoice('partial');
                                setPartialAmountInput(e.target.value);
                              }}
                              className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs font-bold tabular-nums focus:outline-teal-600"
                            />
                          </div>
                        </div>
                      </div>

                      {Array.isArray(link.installments) && link.installments.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-slate-400">Paid Installments</div>
                          {link.installments.map((inst: any, i: number) => (
                            <div key={inst.id || i} className="flex justify-between text-[11px] font-mono text-slate-700">
                              <span>
                                #{i + 1} ({new Date(inst.paidAt).toLocaleDateString('en-IN')})
                              </span>
                              <span className="font-bold text-emerald-700 tabular-nums">₹{Number(inst.amount).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              }
            />
          </div>
        )}

        {(isPaid || isExpired || isDisabled || isFailed) && (
          <div className="text-center pt-3 pb-6">
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 font-medium">
              <Lock size={12} className="text-slate-500" />
              <span>{copy.secureVerified} • {brandName}</span>
            </div>
          </div>
        )}
      </div>

      {receiptOpen && (
        <PrintableReceiptModal
          data={{
            token: link.token || token,
            merchantOrderNo: link.merchantOrderNo || '',
            loanOrderNumber: link.loanOrderNumber,
            status: link.status || 'PENDING',
            amount: totalAmountNum,
            amountFormatted: amountFormatted,
            paidAmount: paidAmountNum,
            remainingAmount: remainingAmountNum,
            linkType: link.linkType,
            settlementMeta: link.settlementMeta,
            installments: link.installments,
            gatewayOrderNo: link.gatewayOrderNo,
            paidAt: link.paidAt,
            createdAt: link.createdAt,
            description: link.description,
            customerName: customerName,
            customerMobile: rawMobile,
            panNumber: panNumber,
            bankAccount: bankAccount,
            brandName: brand.name,
            brandLogo: brand.logoUrl,
            supportEmail: brand.supportEmail,
            supportPhone: brand.supportPhone,
            dpdInfo,
            nocConfig,
          }}
          onClose={() => setReceiptOpen(false)}
        />
      )}

      {seamlessSheet.open && (
        <SeamlessPaymentSheet
          isOpen={seamlessSheet.open}
          onClose={() => setSeamlessSheet((prev) => ({ ...prev, open: false }))}
          token={token}
          amount={seamlessSheet.amount}
          brandName={brandName}
          brandColor={primaryColor}
          customerName={customerName}
          orderNumber={orderNumber}
          gatewayOrderNo={seamlessSheet.gatewayOrderNo}
          payUrl={seamlessSheet.payUrl}
          gatewayAdapter={seamlessSheet.gatewayAdapter}
          onPaymentSuccess={fetchDetails}
        />
      )}
    </div>
  );
};
