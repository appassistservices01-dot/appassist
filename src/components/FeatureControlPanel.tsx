import React, { useEffect, useState } from 'react';
import {
  Sliders,
  Bell,
  Inbox,
  CheckCircle2,
  AlertCircle,
  Send,
  Trash2,
  ExternalLink,
  RefreshCw,
  Loader2,
  Shield,
  Zap,
  Save,
} from 'lucide-react';
import { api } from '../services/api';
import {
  AlertEventKey,
  AlertLogEntry,
  AlertsConfig,
  BankAlertSyncRecord,
  FeatureFlagsConfig,
} from '../types/index';

interface FeatureControlPanelProps {
  section?: 'all' | 'features' | 'alerts' | 'bank_sync';
  initialFeatureFlags?: FeatureFlagsConfig;
  initialAlertsConfig?: AlertsConfig;
  initialAutoApproveUtr?: boolean;
  onSettingsUpdated?: () => void;
}

const FEATURE_ITEMS: Array<{
  key: keyof FeatureFlagsConfig;
  category: 'collections' | 'channels' | 'governance';
  title: string;
  desc: string;
}> = [
  {
    key: 'manualGatewayGlobalEnabled',
    category: 'collections',
    title: 'Manual UPI / QR Gateway (Global Switch)',
    desc: 'Master ON/OFF switch controlling whether Manual UPI/QR checkout links accept new submissions.',
  },
  {
    key: 'partialPaymentsEnabled',
    category: 'collections',
    title: 'Partial / EMI Installment Ledger',
    desc: 'Allow customers to pay in installments and track paid vs remaining balance on the same link.',
  },
  {
    key: 'settlementModeEnabled',
    category: 'collections',
    title: 'Loan Settlement (OTS) Link Generator',
    desc: 'Enable Settlement (OTS) mode with original loan vs discounted settlement waiver & closure NOC.',
  },
  {
    key: 'dpdLateFeeEnabled',
    category: 'collections',
    title: 'DPD Overdue & Late Fee Auto-Calculator',
    desc: 'Automatically add configurable grace days, flat/percent/tiered overdue late fees to expired due dates.',
  },
  {
    key: 'multiUpiRotationEnabled',
    category: 'collections',
    title: 'Multi-UPI / QR Rotation & Daily Limits',
    desc: 'Rotate manual UPI IDs and custom QRs automatically with per-UPI daily collection caps.',
  },
  {
    key: 'printableReceiptsEnabled',
    category: 'collections',
    title: 'Printable Branded Receipts & Settlement NOC',
    desc: 'Provide Print / Save PDF receipts and Official OTS Closure NOC buttons for admin and customers.',
  },
  {
    key: 'shortLinksEnabled',
    category: 'collections',
    title: 'Compact Short URLs (/s/code & Custom Domains)',
    desc: 'Generate compact 6-character short payment URLs alongside full branded checkout links.',
  },
  {
    key: 'whatsappWebCrmEnabled',
    category: 'channels',
    title: 'Multi-Account WhatsApp Web CRM (QR Pairing)',
    desc: 'Connect multiple WhatsApp accounts via QR pairing with 24h limits, cooling intervals, and unified inbox.',
  },
  {
    key: 'telegramBotEnabled',
    category: 'channels',
    title: 'Telegram Admin Alerts & Inline Approval Bot',
    desc: 'Push proof alerts and risk warnings to Telegram with inline Approve / Reject action buttons.',
  },
  {
    key: 'alertsAutomationEnabled',
    category: 'channels',
    title: 'WhatsApp / SMS & Webhook Alerts Automation',
    desc: 'Generate instant customer notifications and dispatch webhook payloads on payment events.',
  },
  {
    key: 'bankUtrAutoMatchEnabled',
    category: 'channels',
    title: 'Bank / UPI Email & SMS UTR Auto-Match Sync',
    desc: 'Parse bank credit alerts to extract amount & 12-digit UTR and auto-approve matching proofs.',
  },
  {
    key: 'multiLanguageCheckoutEnabled',
    category: 'governance',
    title: 'Multi-Language Checkout (EN / HI / Hinglish / MR / TA)',
    desc: 'Allow borrowers to switch checkout screens into their preferred regional language.',
  },
  {
    key: 'riskScoringEnabled',
    category: 'governance',
    title: 'Customer & Link Risk / Fraud Scoring Badge',
    desc: 'Compute 0–100 risk scores with itemized reasons (duplicate UTR, device hops, unpaid attempts).',
  },
  {
    key: 'silentTelemetryEnabled',
    category: 'governance',
    title: 'Silent Checkout Device & Session Telemetry',
    desc: 'Silently record device resolution, network RTT, Dwell time, and UPI app taps for admin tracking.',
  },
  {
    key: 'executiveLeaderboardEnabled',
    category: 'governance',
    title: 'Executive Targets, Pressure & Commission Leaderboard',
    desc: 'Track daily/monthly executive targets, deficit run-rates, pressure alerts, and commission payouts.',
  },
  {
    key: 'autoBackupsEnabled',
    category: 'governance',
    title: 'Scheduled Encrypted JSON Backups',
    desc: 'Automatically create AES-256 encrypted platform snapshots for instant 1-click disaster recovery.',
  },
];

const ALERT_EVENT_LABELS: Array<{ key: AlertEventKey; label: string }> = [
  { key: 'payment_reminder', label: 'Manual Recovery / EMI Reminder' },
  { key: 'link_created', label: 'Link Created' },
  { key: 'partial_payment', label: 'Partial Installment Received' },
  { key: 'proof_submitted', label: 'Manual Proof Submitted' },
  { key: 'payment_approved', label: 'Full Payment Approved' },
  { key: 'payment_rejected', label: 'Proof Rejected' },
  { key: 'settlement_closed', label: 'OTS Settlement Closed' },
];

export const FeatureControlPanel: React.FC<FeatureControlPanelProps> = ({
  section = 'all',
  initialFeatureFlags,
  initialAlertsConfig,
  initialAutoApproveUtr = true,
  onSettingsUpdated,
}) => {
  const [flags, setFlags] = useState<FeatureFlagsConfig>({
    partialPaymentsEnabled: true,
    settlementModeEnabled: true,
    multiUpiRotationEnabled: true,
    alertsAutomationEnabled: true,
    bankUtrAutoMatchEnabled: true,
    printableReceiptsEnabled: true,
    executiveLeaderboardEnabled: true,
    manualGatewayGlobalEnabled: true,
    dpdLateFeeEnabled: false,
    multiLanguageCheckoutEnabled: true,
    riskScoringEnabled: true,
    silentTelemetryEnabled: true,
    shortLinksEnabled: true,
    telegramBotEnabled: false,
    whatsappWebCrmEnabled: true,
    autoBackupsEnabled: false,
    ...(initialFeatureFlags || {}),
  });

  const [alertsConfig, setAlertsConfig] = useState<AlertsConfig>(
    initialAlertsConfig || {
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
        payment_reminder: '',
        link_created: '',
        partial_payment: '',
        proof_submitted: '',
        payment_approved: '',
        payment_rejected: '',
        settlement_closed: '',
      },
    }
  );

  const [autoApproveUtr, setAutoApproveUtr] = useState<boolean>(initialAutoApproveUtr);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);
  const [bankSyncLogs, setBankSyncLogs] = useState<BankAlertSyncRecord[]>([]);
  const [rawSmsInput, setRawSmsInput] = useState('');
  const [syncingBank, setSyncingBank] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAutomationLogs = async () => {
    try {
      const [flagsRes, alertRes, bankRes] = await Promise.all([
        api.getFeatureFlags(),
        api.getAlertLogs(),
        api.getBankSyncLogs(),
      ]);
      if (flagsRes.success && flagsRes.featureFlags) setFlags(flagsRes.featureFlags);
      if (alertRes.success) {
        setAlertLogs(alertRes.logs || []);
        if (alertRes.alertsConfig) setAlertsConfig(alertRes.alertsConfig);
      }
      if (bankRes.success) setBankSyncLogs(bankRes.logs || []);
    } catch {
      // ignore transient
    }
  };

  useEffect(() => {
    void loadAutomationLogs();
  }, []);

  const handleToggleFlag = async (key: keyof FeatureFlagsConfig) => {
    const nextVal = !flags[key];
    setTogglingKey(key);
    setBanner(null);
    try {
      const res = await api.updateFeatureFlags({ [key]: nextVal });
      if (res.success && res.featureFlags) {
        setFlags(res.featureFlags);
        setBanner({
          type: 'success',
          text: `${FEATURE_ITEMS.find((f) => f.key === key)?.title} turned ${nextVal ? 'ON' : 'OFF'}.`,
        });
        onSettingsUpdated?.();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to update feature control.' });
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSetAllFlags = async (enableAll: boolean) => {
    setTogglingKey('ALL');
    setBanner(null);
    try {
      const payload: Record<string, boolean> = {};
      FEATURE_ITEMS.forEach((f) => {
        payload[f.key] = enableAll;
      });
      const res = await api.updateFeatureFlags(payload);
      if (res.success && res.featureFlags) {
        setFlags(res.featureFlags);
        setBanner({
          type: 'success',
          text: enableAll ? 'All modules enabled.' : 'All optional modules disabled.',
        });
        onSettingsUpdated?.();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to update flags.' });
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSaveAutomationSettings = async () => {
    setSavingAlerts(true);
    setBanner(null);
    try {
      const res = await api.updateSettings({
        alertsConfig,
        autoApproveBankUtrMatch: autoApproveUtr,
      });
      if (res.success) {
        setBanner({ type: 'success', text: 'Alerts automation & Bank UTR sync settings saved.' });
        onSettingsUpdated?.();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to save automation settings.' });
    } finally {
      setSavingAlerts(false);
    }
  };

  const handleSendTestAlert = async () => {
    setTestingAlert(true);
    setBanner(null);
    try {
      const res = await api.sendTestAlert({ event: 'link_created' });
      if (res.success && res.entry) {
        setAlertLogs((prev) => [res.entry, ...prev]);
        setBanner({ type: 'success', text: 'Test alert generated and logged in outbox.' });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to send test alert.' });
    } finally {
      setTestingAlert(false);
    }
  };

  const handleRunBankSync = async () => {
    if (!rawSmsInput.trim()) {
      setBanner({ type: 'error', text: 'Paste at least one bank credit SMS or email alert line.' });
      return;
    }
    setSyncingBank(true);
    setBanner(null);
    try {
      const res = await api.runBankUtrSync({
        rawText: rawSmsInput,
        autoApprove: autoApproveUtr,
      });
      if (res.success) {
        setRawSmsInput('');
        await loadAutomationLogs();
        setBanner({
          type: 'success',
          text: `Processed ${res.summary.total} alert(s): ${res.summary.autoApproved} auto-approved, ${res.summary.matchedReview} matched review, ${res.summary.noMatch} unmatched.`,
        });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Bank UTR sync failed.' });
    } finally {
      setSyncingBank(false);
    }
  };

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* 1. Master Feature Switches */}
      {(section === 'all' || section === 'features') && (
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">100% Admin Feature Control Center</h3>
              <p className="text-xs text-slate-500">
                Turn any platform capability ON or OFF instantly. Disabled modules hide from UI and block API execution.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSetAllFlags(true)}
              disabled={togglingKey === 'ALL'}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              Enable All
            </button>
            <button
              type="button"
              onClick={() => handleSetAllFlags(false)}
              disabled={togglingKey === 'ALL'}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700"
            >
              Disable All
            </button>
          </div>
        </div>

        <div className="space-y-6">
          {(
            [
              { id: 'collections', heading: 'Collections, Checkout & Links' },
              { id: 'channels', heading: 'WhatsApp CRM, Telegram Bot & Alerts' },
              { id: 'governance', heading: 'Language, Risk Telemetry, Targets & Backups' },
            ] as const
          ).map((grp) => {
            const items = FEATURE_ITEMS.filter((f) => f.category === grp.id);
            return (
              <div key={grp.id} className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {grp.heading}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {items.map((item) => {
                    const enabled = Boolean(flags[item.key]);
                    const busy = togglingKey === item.key || togglingKey === 'ALL';
                    return (
                      <div
                        key={item.key}
                        className={`p-4 rounded-xl border transition-colors flex items-start justify-between gap-4 ${
                          enabled ? 'bg-white border-slate-200' : 'bg-slate-50/70 border-slate-200/80 opacity-80'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{item.title}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                enabled
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              {enabled ? 'ON' : 'OFF'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">{item.desc}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleFlag(item.key)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                            enabled ? 'bg-emerald-600' : 'bg-slate-300'
                          } disabled:opacity-50`}
                          aria-label={`Toggle ${item.title}`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                              enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* 2. WhatsApp / SMS Alerts & Webhook Config */}
      {(section === 'all' || section === 'alerts') && (
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">WhatsApp / SMS Instant Payment & Proof Alerts</h3>
              <p className="text-xs text-slate-500">
                Configure external webhook delivery (e.g. WhatsApp Cloud API / SMS bridge) and message templates.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendTestAlert}
              disabled={testingAlert || !flags.alertsAutomationEnabled}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {testingAlert ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Test Alert
            </button>
            <button
              type="button"
              onClick={handleSaveAutomationSettings}
              disabled={savingAlerts}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {savingAlerts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Automation
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Optional Outbound Webhook URL (HTTPS)
            </label>
            <input
              type="url"
              value={alertsConfig.webhookUrl || ''}
              onChange={(e) => setAlertsConfig({ ...alertsConfig, webhookUrl: e.target.value })}
              placeholder="https://your-whatsapp-gateway.example.com/webhook"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
              <Shield className="w-3 h-3 text-slate-400" />
              SSRF protected: private/localhost IPs are automatically rejected.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              WhatsApp Country Code
            </label>
            <input
              type="text"
              value={alertsConfig.whatsappCountryCode || '91'}
              onChange={(e) => setAlertsConfig({ ...alertsConfig, whatsappCountryCode: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Event Triggers & Templates</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ALERT_EVENT_LABELS.map(({ key, label }) => (
              <div key={key} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-bold text-slate-800">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(alertsConfig.events?.[key])}
                    onChange={(e) =>
                      setAlertsConfig({
                        ...alertsConfig,
                        events: { ...alertsConfig.events, [key]: e.target.checked },
                      })
                    }
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                  />
                </label>
                <textarea
                  rows={2}
                  value={alertsConfig.templates?.[key] || ''}
                  onChange={(e) =>
                    setAlertsConfig({
                      ...alertsConfig,
                      templates: { ...alertsConfig.templates, [key]: e.target.value },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Alert Dispatch Log */}
        <div className="pt-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Recent Alert Outbox ({alertLogs.length})
            </span>
            {alertLogs.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await api.clearAlertLogs();
                  setAlertLogs([]);
                }}
                className="text-xs text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear Outbox
              </button>
            )}
          </div>
          {alertLogs.length === 0 ? (
            <div className="p-4 text-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              No alert messages logged yet.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {alertLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="p-3 text-xs flex flex-wrap items-start justify-between gap-2 bg-white">
                  <div className="space-y-0.5 max-w-2xl">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold uppercase text-[10px]">
                        {log.event.replace('_', ' ')}
                      </span>
                      <span className="font-semibold text-slate-800">{log.customerName || log.token}</span>
                      <span className="text-slate-400">{new Date(log.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="text-slate-600">{log.message}</p>
                  </div>
                  {log.whatsappUrl && (
                    <a
                      href={log.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      WhatsApp <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {/* 3. Bank / UPI Email & SMS UTR Auto-Match Sync */}
      {(section === 'all' || section === 'bank_sync') && (
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Automated Bank / UPI SMS & Email UTR Auto-Match</h3>
              <p className="text-xs text-slate-500">
                Paste bank credit SMS/email alerts or connect SMS Forwarder to <code className="bg-slate-100 px-1 rounded">POST /webhooks/bank-alert</code>.
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoApproveUtr}
              onChange={(e) => setAutoApproveUtr(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600"
            />
            Auto-Approve Exact UTR + Amount Match
          </label>
        </div>

        <div className="space-y-3">
          <textarea
            rows={4}
            value={rawSmsInput}
            onChange={(e) => setRawSmsInput(e.target.value)}
            disabled={!flags.bankUtrAutoMatchEnabled}
            placeholder="Paste one alert per line, e.g.&#10;Rs 2000.00 credited to A/c XX4821 on 26-11-26 via UPI Ref No 633012349876&#10;INR 2,500 received from borrower UTR 633099887766"
            className="w-full px-3.5 py-2.5 text-xs font-mono border border-slate-300 rounded-xl bg-white disabled:bg-slate-100"
          />
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={loadAutomationLogs}
              className="text-xs text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Sync Logs
            </button>
            <button
              type="button"
              onClick={handleRunBankSync}
              disabled={syncingBank || !flags.bankUtrAutoMatchEnabled}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {syncingBank ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Inbox className="w-3.5 h-3.5" />}
              Parse & Match Bank UTRs
            </button>
          </div>
        </div>

        {bankSyncLogs.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100">
            {bankSyncLogs.slice(0, 20).map((rec) => (
              <div key={rec.id} className="p-3 text-xs flex flex-wrap items-center justify-between gap-2 bg-white">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                        rec.outcome === 'AUTO_APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : rec.outcome === 'MATCHED_REVIEW'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {rec.outcome}
                    </span>
                    {rec.extractedUtr && <span className="font-mono font-semibold text-slate-800">UTR: {rec.extractedUtr}</span>}
                    {rec.extractedAmount !== undefined && (
                      <span className="font-bold text-slate-900 tabular-nums">₹{rec.extractedAmount.toFixed(2)}</span>
                    )}
                    {rec.matchedToken && <span className="font-mono text-indigo-600">{rec.matchedToken}</span>}
                  </div>
                  <div className="text-slate-600">{rec.details}</div>
                </div>
                <span className="text-[11px] text-slate-400">{new Date(rec.createdAt).toLocaleTimeString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
