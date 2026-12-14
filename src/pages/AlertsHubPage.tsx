import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  Send,
  Copy,
  Check,
  ExternalLink,
  Smartphone,
  Settings2,
  History,
  Save,
  Loader2,
  Trash2,
  RefreshCw,
  Shield,
  Search,
  Info,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import {
  AlertEventKey,
  AlertLogEntry,
  AlertsConfig,
  PaymentLink,
} from '../types/index';

type SubTab = 'manual' | 'templates' | 'logs';
type QueueFilter = 'ALL' | 'PENDING' | 'PARTIALLY_PAID' | 'REVIEW_REQUIRED' | 'SETTLEMENT';

const EVENT_METADATA: Array<{
  key: AlertEventKey;
  label: string;
  desc: string;
  defaultTemplate: string;
}> = [
  {
    key: 'payment_reminder',
    label: 'Manual Recovery / EMI Reminder',
    desc: 'Polite or urgent follow-up reminder for pending or partial EMI borrowers.',
    defaultTemplate:
      'Dear {{customerName}}, reminder for your {{brandName}} account ({{loanNo}}). Pending payable: Rs.{{remaining}} (Total Rs.{{amount}}). Pay securely via UPI/Card: {{payUrl}}',
  },
  {
    key: 'link_created',
    label: 'New Payment Link Sent',
    desc: 'Sent right after creating a standard or OTS link for a borrower.',
    defaultTemplate:
      'Dear {{customerName}}, your {{brandName}} payment link of Rs.{{amount}} is ready. Pay securely here: {{payUrl}}',
  },
  {
    key: 'partial_payment',
    label: 'Partial / EMI Installment Credited',
    desc: 'Confirms partial payment received and states remaining balance.',
    defaultTemplate:
      'Received Rs.{{amount}} on {{brandName}} ({{token}}). Total Paid: Rs.{{paidTotal}}. Remaining Balance: Rs.{{remaining}}. Pay balance: {{payUrl}}',
  },
  {
    key: 'proof_submitted',
    label: 'Manual Proof Under Verification',
    desc: 'Acknowledges UTR / screenshot upload from borrower.',
    defaultTemplate:
      'Thank you {{customerName}}. Your UTR {{utr}} proof for Rs.{{amount}} ({{brandName}}) has been submitted and is under verification.',
  },
  {
    key: 'payment_approved',
    label: 'Full Payment Approved / Receipt',
    desc: 'Sent when link reaches SUCCESS after approval or gateway callback.',
    defaultTemplate:
      'Payment of Rs.{{amount}} approved for {{brandName}} ({{token}}). Ref UTR: {{utr}}. Thank you!',
  },
  {
    key: 'payment_rejected',
    label: 'Manual Proof Rejected',
    desc: 'Requests corrected UTR / screenshot if proof could not be verified.',
    defaultTemplate:
      'Alert: Payment proof (UTR {{utr}}) for {{brandName}} ({{token}}) could not be verified. Please re-submit valid proof at {{payUrl}}',
  },
  {
    key: 'settlement_closed',
    label: 'Loan Settlement (OTS) Closed / NOC',
    desc: 'Official settlement closure confirmation showing original loan waiver.',
    defaultTemplate:
      'Congratulations {{customerName}}! Your One-Time Settlement of Rs.{{amount}} for Loan {{loanNo}} ({{brandName}}) is APPROVED & CLOSED (Waiver Rs.{{waiverAmount}}).',
  },
];

const TEMPLATE_VARIABLES: Array<{ tag: string; label: string }> = [
  { tag: '{{customerName}}', label: 'Customer Name' },
  { tag: '{{amount}}', label: 'Amount' },
  { tag: '{{paidTotal}}', label: 'Total Paid' },
  { tag: '{{remaining}}', label: 'Remaining Due' },
  { tag: '{{payUrl}}', label: 'Payment Link URL' },
  { tag: '{{token}}', label: 'Link Token' },
  { tag: '{{loanNo}}', label: 'Loan / Order No' },
  { tag: '{{brandName}}', label: 'Brand Name' },
  { tag: '{{utr}}', label: 'UTR Number' },
  { tag: '{{originalLoanAmount}}', label: 'Original Loan Amt' },
  { tag: '{{waiverAmount}}', label: 'OTS Waiver Amt' },
];

function sanitizePhoneForWhatsApp(rawMobile: string, countryCode: string): string {
  const digits = (rawMobile || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    const cc = (countryCode || '91').replace(/[^0-9]/g, '') || '91';
    return `${cc}${digits}`;
  }
  return digits;
}

function interpolateAlertTemplate(template: string, link: PaymentLink | null): string {
  if (!link) return template;
  const paidTotal = Number(link.paidAmount || 0);
  const remaining =
    typeof link.remainingAmount === 'number'
      ? link.remainingAmount
      : Math.max(0, Number(link.amount || 0) - paidTotal);
  const origLoan = Number(link.settlementMeta?.originalLoanAmount || link.amount || 0);
  const waiver = Math.max(0, origLoan - Number(link.amount || 0));
  const cleanPath =
    link.publicUrl && link.publicUrl.includes('/pay/')
      ? link.publicUrl
      : `/${link.brandSlug || 'pay'}/pay/${link.token}`;
  const fullUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${cleanPath}` : cleanPath;

  const vars: Record<string, string> = {
    customerName: link.customerName || 'Customer',
    amount: link.amountFormatted || Number(link.amount || 0).toFixed(2),
    paidTotal: paidTotal.toFixed(2),
    remaining: remaining.toFixed(2),
    payUrl: fullUrl,
    token: link.token || '',
    loanNo: link.loanOrderNumber || link.merchantOrderNo || link.token || '',
    brandName: link.brandName || 'Loan Services',
    utr: link.manualSubmission?.utrNumber || 'PENDING',
    originalLoanAmount: origLoan.toFixed(2),
    waiverAmount: waiver.toFixed(2),
  };

  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
}

function getRecommendedEventForLink(link: PaymentLink): AlertEventKey {
  if (link.status === 'REVIEW_REQUIRED') return 'proof_submitted';
  if (link.status === 'PARTIALLY_PAID') return 'partial_payment';
  if (link.status === 'SUCCESS' && link.linkType === 'settlement') return 'settlement_closed';
  if (link.status === 'SUCCESS') return 'payment_approved';
  return 'payment_reminder';
}

export const AlertsHubPage: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('manual');
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(true);
  const [alertsConfig, setAlertsConfig] = useState<AlertsConfig>({
    webhookUrl: '',
    whatsappCountryCode: '91',
    events: {
      payment_reminder: true,
      link_created: true,
      partial_payment: true,
      proof_submitted: true,
      payment_approved: true,
      payment_rejected: true,
      settlement_closed: true,
    },
    templates: {
      payment_reminder: EVENT_METADATA[0].defaultTemplate,
      link_created: EVENT_METADATA[1].defaultTemplate,
      partial_payment: EVENT_METADATA[2].defaultTemplate,
      proof_submitted: EVENT_METADATA[3].defaultTemplate,
      payment_approved: EVENT_METADATA[4].defaultTemplate,
      payment_rejected: EVENT_METADATA[5].defaultTemplate,
      settlement_closed: EVENT_METADATA[6].defaultTemplate,
    },
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Manual composer state
  const [selectedLinkId, setSelectedLinkId] = useState<string>('');
  const [selectedEvent, setSelectedEvent] = useState<AlertEventKey>('payment_reminder');
  const [customMessage, setCustomMessage] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Queue filters
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('ALL');
  const [queueSearch, setQueueSearch] = useState('');

  // Template editor focused event
  const [activeTemplateEvent, setActiveTemplateEvent] = useState<AlertEventKey>('payment_reminder');

  // Logs filter
  const [logSearch, setLogSearch] = useState('');
  const [logModeFilter, setLogModeFilter] = useState<string>('ALL');

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [linksRes, alertsRes, flagsRes] = await Promise.all([
        api.getPaymentLinks(),
        api.getAlertLogs(),
        api.getFeatureFlags(),
      ]);

      if (linksRes.success && linksRes.links) {
        setLinks(linksRes.links);
        if (!selectedLinkId && linksRes.links.length > 0) {
          const firstActionable =
            linksRes.links.find((l: PaymentLink) => l.status !== 'SUCCESS' && l.status !== 'EXPIRED') ||
            linksRes.links[0];
          setSelectedLinkId(firstActionable.id);
        }
      }

      if (alertsRes.success) {
        setAlertLogs(alertsRes.logs || []);
        if (alertsRes.alertsConfig) {
          setAlertsConfig((prev) => ({
            ...prev,
            ...alertsRes.alertsConfig,
            events: {
              ...prev.events,
              ...(alertsRes.alertsConfig.events || {}),
            },
            templates: {
              ...prev.templates,
              ...(alertsRes.alertsConfig.templates || {}),
            },
          }));
        }
      }

      if (flagsRes.success && flagsRes.featureFlags) {
        setAlertsEnabled(flagsRes.featureFlags.alertsAutomationEnabled !== false);
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load alerts workspace.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAllData();
  }, []);

  const selectedLink = useMemo(
    () => links.find((l) => l.id === selectedLinkId) || null,
    [links, selectedLinkId]
  );

  // Keep composer message synced when link or template selection changes
  useEffect(() => {
    const rawTpl =
      alertsConfig.templates?.[selectedEvent] ||
      EVENT_METADATA.find((e) => e.key === selectedEvent)?.defaultTemplate ||
      '';
    setCustomMessage(interpolateAlertTemplate(rawTpl, selectedLink));
  }, [selectedLink, selectedEvent, alertsConfig.templates]);

  const activeQueueLinks = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return links.filter((l) => {
      if (queueFilter === 'PENDING' && l.status !== 'PENDING') return false;
      if (queueFilter === 'PARTIALLY_PAID' && l.status !== 'PARTIALLY_PAID') return false;
      if (queueFilter === 'REVIEW_REQUIRED' && l.status !== 'REVIEW_REQUIRED') return false;
      if (queueFilter === 'SETTLEMENT' && l.linkType !== 'settlement') return false;
      if (!q) return true;
      return (
        (l.customerName || '').toLowerCase().includes(q) ||
        (l.customerMobile || '').toLowerCase().includes(q) ||
        (l.token || '').toLowerCase().includes(q) ||
        (l.loanOrderNumber || '').toLowerCase().includes(q) ||
        (l.brandName || '').toLowerCase().includes(q)
      );
    });
  }, [links, queueFilter, queueSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return alertLogs.filter((log) => {
      if (logModeFilter !== 'ALL' && (log.mode || 'auto') !== logModeFilter) return false;
      if (!q) return true;
      return (
        (log.customerName || '').toLowerCase().includes(q) ||
        (log.customerMobile || '').toLowerCase().includes(q) ||
        (log.token || '').toLowerCase().includes(q) ||
        (log.message || '').toLowerCase().includes(q)
      );
    });
  }, [alertLogs, logModeFilter, logSearch]);

  const handleLogManualSend = async (
    link: PaymentLink | null,
    event: AlertEventKey,
    mode: 'manual_whatsapp' | 'manual_sms' | 'manual_copy',
    message: string
  ) => {
    if (!message.trim()) return;
    const phone = sanitizePhoneForWhatsApp(
      link?.customerMobile || '',
      alertsConfig.whatsappCountryCode || '91'
    );
    const whatsappUrl = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    try {
      const res = await api.logManualAlert({
        event,
        mode,
        linkId: link?.id,
        message,
      });
      if (res.success && res.entry) {
        setAlertLogs((prev) => [res.entry, ...prev]);
      }
    } catch {
      // Non-blocking audit log
    }
  };

  const handleCopyText = async (
    key: string,
    message: string,
    link: PaymentLink | null,
    event: AlertEventKey
  ) => {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
      await handleLogManualSend(link, event, 'manual_copy', message);
    } catch {
      setBanner({ type: 'error', text: 'Clipboard copy failed. Please copy text manually.' });
    }
  };

  const handleSaveTemplates = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await api.updateSettings({ alertsConfig });
      if (res.success) {
        setBanner({
          type: 'success',
          text: 'WhatsApp / SMS templates, event flags, and country settings saved.',
        });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to save alert templates.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setBanner(null);
    try {
      const res = await api.sendTestAlert({ event: activeTemplateEvent });
      if (res.success && res.entry) {
        setAlertLogs((prev) => [res.entry, ...prev]);
        setBanner({
          type: 'success',
          text: 'Sample alert generated in Dispatch History & triggered webhook (if configured).',
        });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to generate test alert.' });
    } finally {
      setTesting(false);
    }
  };

  const insertVariableIntoActiveTemplate = (tag: string) => {
    const existing = alertsConfig.templates?.[activeTemplateEvent] || '';
    const updated = existing ? `${existing}${existing.endsWith(' ') ? '' : ' '}${tag}` : tag;
    setAlertsConfig({
      ...alertsConfig,
      templates: {
        ...alertsConfig.templates,
        [activeTemplateEvent]: updated,
      },
    });
  };

  const composerPhone = sanitizePhoneForWhatsApp(
    selectedLink?.customerMobile || '',
    alertsConfig.whatsappCountryCode || '91'
  );
  const composerWaUrl = composerPhone
    ? `https://wa.me/${composerPhone}?text=${encodeURIComponent(customMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(customMessage)}`;
  const composerRawDigits = (selectedLink?.customerMobile || '').replace(/[^0-9+]/g, '');
  const composerSmsUrl = composerRawDigits
    ? `sms:${composerRawDigits}?body=${encodeURIComponent(customMessage)}`
    : `sms:?body=${encodeURIComponent(customMessage)}`;

  const activeTemplateSampleLink = selectedLink || links[0] || null;
  const activeTemplatePreview = interpolateAlertTemplate(
    alertsConfig.templates?.[activeTemplateEvent] ||
      EVENT_METADATA.find((e) => e.key === activeTemplateEvent)?.defaultTemplate ||
      '',
    activeTemplateSampleLink
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">WhatsApp &amp; SMS Alerts Hub</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Send zero-cost manual WhatsApp &amp; SMS alerts directly from your device, customize recovery templates, and monitor dispatch logs.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadAllData}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleSaveTemplates}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Templates</span>
          </button>
        </div>
      </div>

      {!alertsEnabled && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            Automatic webhook alert triggers are currently turned OFF in <b>Administration &gt; Feature Control (ON/OFF)</b>. You can still use Manual WhatsApp / SMS Quick Send below.
          </span>
        </div>
      )}

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('manual')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
            subTab === 'manual'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Manual Quick Send &amp; Follow-up Queue</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('templates')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
            subTab === 'templates'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Templates, Variables &amp; Manual Guide</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('logs')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
            subTab === 'logs'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Dispatch History ({alertLogs.length})</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* SUB-SECTION 1: MANUAL QUICK SEND & FOLLOW-UP QUEUE               */}
      {/* ================================================================= */}
      {subTab === 'manual' && (
        <div className="space-y-6">
          {/* Manual Usage Explainer */}
          <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 text-xs text-teal-950 flex items-start gap-3">
            <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">How Manual WhatsApp &amp; SMS Alerts Work (Zero Paid API Needed)</div>
              <p className="text-teal-900 leading-relaxed">
                Select any customer payment link and alert type below. All borrower details (name, amount, remaining EMI, OTS waiver, UTR, and payment URL) auto-fill instantly. Click <b>Open WhatsApp</b> to launch WhatsApp Desktop/Mobile pre-filled for that customer&apos;s number, <b>Open SMS App</b> for phone SMS, or <b>Copy Text</b>—every manual dispatch is logged automatically.
              </p>
            </div>
          </div>

          {/* Interactive Composer */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-teal-600" />
                <span>Manual Message Composer (Auto-Filled)</span>
              </h2>
              {selectedLink && (
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {selectedLink.token} • {selectedLink.customerMobile} • ₹{selectedLink.amountFormatted}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Select Borrower / Payment Link
                </label>
                <select
                  value={selectedLinkId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedLinkId(nextId);
                    const found = links.find((l) => l.id === nextId);
                    if (found) setSelectedEvent(getRecommendedEventForLink(found));
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  {links.length === 0 ? (
                    <option value="">No payment links created yet</option>
                  ) : (
                    links.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.customerName} ({l.customerMobile}) — ₹{l.amountFormatted} [{l.status}] • {l.token}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2. Choose Alert Template
                </label>
                <select
                  value={selectedEvent}
                  onChange={(e) => setSelectedEvent(e.target.value as AlertEventKey)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  {EVENT_METADATA.map((ev) => (
                    <option key={ev.key} value={ev.key}>
                      {ev.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                3. Review or Customize Message Before Sending
              </label>
              <textarea
                rows={4}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="Select a payment link to auto-generate the message..."
                className="w-full px-3.5 py-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 focus:bg-white text-slate-900 leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {customMessage.length} chars • Country +{alertsConfig.whatsappCountryCode || '91'}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyText('composer', customMessage, selectedLink, selectedEvent)}
                  disabled={!customMessage.trim()}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {copiedId === 'composer' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'composer' ? 'Copied & Logged' : 'Copy Text'}</span>
                </button>

                <a
                  href={composerSmsUrl}
                  onClick={() => handleLogManualSend(selectedLink, selectedEvent, 'manual_sms', customMessage)}
                  className="px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Open SMS App</span>
                </a>

                <a
                  href={composerWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleLogManualSend(selectedLink, selectedEvent, 'manual_whatsapp', customMessage)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>Open WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Pending Follow-up Queue */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">1-Click Borrower Follow-up Queue</h3>
                <p className="text-xs text-slate-500">
                  Instantly open pre-filled WhatsApp or SMS for any borrower without leaving the dashboard.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Search name, phone, token..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white w-48"
                  />
                </div>

                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'PENDING', label: 'Pending' },
                    { id: 'PARTIALLY_PAID', label: 'Partial / EMI' },
                    { id: 'REVIEW_REQUIRED', label: 'Proof Review' },
                    { id: 'SETTLEMENT', label: 'OTS Settlement' },
                  ] as Array<{ id: QueueFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setQueueFilter(f.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      queueFilter === f.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Borrower &amp; Mobile</th>
                    <th className="py-3 px-4">Token &amp; Brand</th>
                    <th className="py-3 px-4">Payable / Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">1-Click Send</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeQueueLinks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No links match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    activeQueueLinks.slice(0, 40).map((link) => {
                      const recEvent = getRecommendedEventForLink(link);
                      const rawTpl =
                        alertsConfig.templates?.[recEvent] ||
                        EVENT_METADATA.find((e) => e.key === recEvent)?.defaultTemplate ||
                        '';
                      const msg = interpolateAlertTemplate(rawTpl, link);
                      const waPhone = sanitizePhoneForWhatsApp(
                        link.customerMobile || '',
                        alertsConfig.whatsappCountryCode || '91'
                      );
                      const waHref = waPhone
                        ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
                        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                      const smsDigits = (link.customerMobile || '').replace(/[^0-9+]/g, '');
                      const smsHref = smsDigits
                        ? `sms:${smsDigits}?body=${encodeURIComponent(msg)}`
                        : `sms:?body=${encodeURIComponent(msg)}`;
                      const paidAmt = Number(link.paidAmount || 0);
                      const remAmt =
                        typeof link.remainingAmount === 'number'
                          ? link.remainingAmount
                          : Math.max(0, link.amount - paidAmt);

                      return (
                        <tr key={link.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{link.customerName}</div>
                            <div className="font-mono text-[11px] text-slate-500">{link.customerMobile}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-slate-800">{link.token}</div>
                            <div className="text-[11px] text-slate-500">{link.brandName}</div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">
                            <div className="font-bold text-slate-900">₹{link.amountFormatted}</div>
                            {paidAmt > 0 && (
                              <div className="text-[11px] text-emerald-700">
                                Paid ₹{paidAmt.toFixed(0)} • Rem ₹{remAmt.toFixed(0)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                link.status === 'SUCCESS'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : link.status === 'PARTIALLY_PAID'
                                  ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                  : link.status === 'REVIEW_REQUIRED'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {link.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLinkId(link.id);
                                  setSelectedEvent(recEvent);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                              >
                                Edit Msg
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyText(`q-${link.id}`, msg, link, recEvent)}
                                className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                title="Copy Alert Message"
                              >
                                {copiedId === `q-${link.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <a
                                href={smsHref}
                                onClick={() => handleLogManualSend(link, recEvent, 'manual_sms', msg)}
                                className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-semibold whitespace-nowrap"
                              >
                                SMS
                              </a>
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => handleLogManualSend(link, recEvent, 'manual_whatsapp', msg)}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <span>WA</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-SECTION 2: TEMPLATES, VARIABLES & MANUAL GUIDE               */}
      {/* ================================================================= */}
      {subTab === 'templates' && (
        <div className="space-y-6">
          {/* Channel Configuration */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Country Code &amp; Optional Outbound Webhook</h2>
                <p className="text-xs text-slate-500">
                  Leave Webhook URL blank if you only send alerts manually via WhatsApp/SMS links. Add HTTPS URL if connecting WATI, Interakt, Twilio, or n8n.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSendTest}
                disabled={testing}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Generate Test Alert</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Country Calling Code
                </label>
                <input
                  type="text"
                  value={alertsConfig.whatsappCountryCode || '91'}
                  onChange={(e) =>
                    setAlertsConfig({ ...alertsConfig, whatsappCountryCode: e.target.value })
                  }
                  placeholder="91"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Automatically prepended to 10-digit customer numbers (e.g. 91 for India).
                </p>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional Automation Webhook URL (HTTPS Only)
                </label>
                <input
                  type="url"
                  value={alertsConfig.webhookUrl || ''}
                  onChange={(e) => setAlertsConfig({ ...alertsConfig, webhookUrl: e.target.value })}
                  placeholder="https://hooks.example.com/whatsapp-bridge"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                  <Shield className="w-3 h-3 text-slate-400" />
                  SSRF protected: private/localhost targets are blocked automatically.
                </p>
              </div>
            </div>
          </div>

          {/* 2-Column Template Customizer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Event Selector List */}
            <div className="lg:col-span-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                Alert Events (Click to Edit Template)
              </div>
              {EVENT_METADATA.map((ev) => {
                const isSelected = activeTemplateEvent === ev.key;
                const isOn = Boolean(alertsConfig.events?.[ev.key]);
                return (
                  <div
                    key={ev.key}
                    onClick={() => setActiveTemplateEvent(ev.key)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{ev.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {ev.desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isOn}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setAlertsConfig({
                          ...alertsConfig,
                          events: { ...alertsConfig.events, [ev.key]: e.target.checked },
                        })
                      }
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-600 cursor-pointer"
                      title="Enable auto-trigger when this event happens"
                    />
                  </div>
                );
              })}
            </div>

            {/* Right Template Editor + Live Preview */}
            <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {EVENT_METADATA.find((e) => e.key === activeTemplateEvent)?.label}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Customize message copy and click any placeholder tag below to insert dynamic customer fields.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const def =
                      EVENT_METADATA.find((e) => e.key === activeTemplateEvent)?.defaultTemplate || '';
                    setAlertsConfig({
                      ...alertsConfig,
                      templates: { ...alertsConfig.templates, [activeTemplateEvent]: def },
                    });
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Reset to Default
                </button>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Click Variable to Insert
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATE_VARIABLES.map((v) => (
                    <button
                      key={v.tag}
                      type="button"
                      onClick={() => insertVariableIntoActiveTemplate(v.tag)}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 text-slate-700 text-[11px] font-mono cursor-pointer"
                    >
                      + {v.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Template Body
                </label>
                <textarea
                  rows={5}
                  value={alertsConfig.templates?.[activeTemplateEvent] || ''}
                  onChange={(e) =>
                    setAlertsConfig({
                      ...alertsConfig,
                      templates: {
                        ...alertsConfig.templates,
                        [activeTemplateEvent]: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3.5 py-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 focus:bg-white text-slate-900"
                />
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                    <span>Live Message Preview</span>
                  </span>
                  {activeTemplateSampleLink && (
                    <span className="font-mono text-[11px] text-slate-500">
                      Sample: {activeTemplateSampleLink.customerName} ({activeTemplateSampleLink.token})
                    </span>
                  )}
                </div>
                <div className="p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs whitespace-pre-wrap border border-slate-800">
                  {activeTemplatePreview}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-SECTION 3: DISPATCH HISTORY & WEBHOOK LOGS                   */}
      {/* ================================================================= */}
      {subTab === 'logs' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search logs..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 w-48"
                />
              </div>
              <select
                value={logModeFilter}
                onChange={(e) => setLogModeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="ALL">All Modes</option>
                <option value="manual_whatsapp">Manual WhatsApp</option>
                <option value="manual_sms">Manual SMS</option>
                <option value="manual_copy">Manual Copy</option>
                <option value="auto">Auto Trigger / Webhook</option>
              </select>
            </div>

            {alertLogs.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await api.clearAlertLogs();
                  setAlertLogs([]);
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No alert dispatch records found yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredLogs.slice(0, 60).map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                >
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[10px] uppercase">
                        {(log.mode || 'auto').replace('_', ' ')}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 font-semibold text-[10px] uppercase">
                        {log.event.replace('_', ' ')}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {log.customerName || log.token}
                      </span>
                      {log.customerMobile && (
                        <span className="font-mono text-slate-500">{log.customerMobile}</span>
                      )}
                      <span className="text-slate-400">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{log.message}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(log.message);
                        setCopiedId(`log-${log.id}`);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="px-2.5 py-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === `log-${log.id}` ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>Copy</span>
                    </button>
                    {log.whatsappUrl && (
                      <a
                        href={log.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <span>Open WA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
