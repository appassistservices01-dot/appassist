import React, { useEffect, useState } from 'react';
import {
  PlugZap,
  Plus,
  Copy,
  Check,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  Send,
  Trash2,
  Edit3,
  Power,
  Activity,
  Webhook,
  Code2,
  Play,
  AlertTriangle,
  X,
  ExternalLink,
} from 'lucide-react';
import { api } from '../services/api.js';
import {
  AlertEventKey,
  CrmApiConnector,
  CrmApiRequestLog,
  CrmApiScope,
  CrmWebhookDeliveryLog,
} from '../types/index.js';

interface SimpleBrand {
  id: string;
  name: string;
  slug: string;
}

interface SimpleGateway {
  id: string;
  name: string;
  adapter: string;
  isSandbox: boolean;
}

const ALL_SCOPES: { id: CrmApiScope; label: string; desc: string }[] = [
  { id: 'links:create', label: 'Create Links', desc: 'Generate standard & OTS settlement payment links' },
  { id: 'links:read', label: 'Read & Track', desc: 'Fetch link status, installments, UTR, and metadata' },
  { id: 'links:update', label: 'Update Links', desc: 'Modify amount, due date, partial mode, or gateway' },
  { id: 'links:toggle', label: 'Enable / Reactivate', desc: 'Pause, enable, or extend validity of links' },
  { id: 'whatsapp:send', label: 'WhatsApp Dispatch', desc: 'Trigger connected WhatsApp Web CRM messages' },
];

const ALL_WEBHOOK_EVENTS: { id: AlertEventKey; label: string }[] = [
  { id: 'link_created', label: 'Link Created' },
  { id: 'proof_submitted', label: 'Manual Proof Submitted (Review Required)' },
  { id: 'partial_payment', label: 'Partial / EMI Installment Paid' },
  { id: 'payment_approved', label: 'Payment Approved (Full SUCCESS)' },
  { id: 'payment_rejected', label: 'Manual Proof Rejected' },
  { id: 'settlement_closed', label: 'OTS Settlement Closed' },
];

export const CrmIntegrationsPage: React.FC = () => {
  const [connectors, setConnectors] = useState<CrmApiConnector[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<CrmWebhookDeliveryLog[]>([]);
  const [apiLogs, setApiLogs] = useState<CrmApiRequestLog[]>([]);
  const [brands, setBrands] = useState<SimpleBrand[]>([]);
  const [gateways, setGateways] = useState<SimpleGateway[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'connectors' | 'snippets' | 'tester' | 'logs'>('connectors');

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create / Edit modal state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formName, setFormName] = useState('LoanPulse Collection CRM');
  const [formType, setFormType] = useState<'loanpulse' | 'custom'>('loanpulse');
  const [formScopes, setFormScopes] = useState<CrmApiScope[]>(ALL_SCOPES.map((s) => s.id));
  const [formDefaultBrandId, setFormDefaultBrandId] = useState('');
  const [formDefaultGatewayId, setFormDefaultGatewayId] = useState('');
  const [formWebhookUrl, setFormWebhookUrl] = useState('');
  const [formWebhookEvents, setFormWebhookEvents] = useState<AlertEventKey[]>(
    ALL_WEBHOOK_EVENTS.map((e) => e.id)
  );
  const [formAllowedOrigins, setFormAllowedOrigins] = useState('');
  const [formActive, setFormActive] = useState(true);

  // One-time secret reveal modal
  const [secretReveal, setSecretReveal] = useState<{
    connectorName: string;
    apiKey?: string;
    webhookSecret?: string;
  } | null>(null);

  // Session-only last revealed key for quick testing
  const [sessionTestApiKey, setSessionTestApiKey] = useState('');

  // Confirm delete modal
  const [deleteTarget, setDeleteTarget] = useState<CrmApiConnector | null>(null);

  // Live API Tester state
  const [testBorrowerName, setTestBorrowerName] = useState('Vikram Mehta');
  const [testBorrowerMobile, setTestBorrowerMobile] = useState('9876543210');
  const [testLoanNo, setTestLoanNo] = useState('LP-2026-9012');
  const [testCaseId, setTestCaseId] = useState('CASE-LP-9012');
  const [testAmount, setTestAmount] = useState('3500');
  const [testLinkType, setTestLinkType] = useState<'standard' | 'settlement'>('standard');
  const [testOrigAmount, setTestOrigAmount] = useState('5000');
  const [testAllowPartial, setTestAllowPartial] = useState(true);
  const [testRunning, setTestRunning] = useState(false);
  const [testResponse, setTestResponse] = useState<string>('');
  const [testResultUrl, setTestResultUrl] = useState<string>('');

  const apiBaseUrl = `${window.location.origin}/api/v1/crm`;

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.getCrmIntegrations();
      if (res.success) {
        setConnectors(res.connectors || []);
        setWebhookLogs(res.webhookLogs || []);
        setApiLogs(res.apiLogs || []);
        setBrands(res.brands || []);
        setGateways(res.gateways || []);
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to load CRM integrations.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setBanner({ type: 'error', text: 'Clipboard copy failed. Please copy manually.' });
    }
  };

  const openCreateModal = (presetType: 'loanpulse' | 'custom' = 'loanpulse') => {
    setEditingId(null);
    setFormName(presetType === 'loanpulse' ? 'LoanPulse Collection CRM' : 'External CRM Connector');
    setFormType(presetType);
    setFormScopes(ALL_SCOPES.map((s) => s.id));
    setFormDefaultBrandId(brands[0]?.id || '');
    const manualGw = gateways.find((g) => g.adapter === 'manual');
    setFormDefaultGatewayId(manualGw?.id || gateways[0]?.id || '');
    setFormWebhookUrl('');
    setFormWebhookEvents(ALL_WEBHOOK_EVENTS.map((e) => e.id));
    setFormAllowedOrigins('');
    setFormActive(true);
    setShowFormModal(true);
  };

  const openEditModal = (c: CrmApiConnector) => {
    setEditingId(c.id);
    setFormName(c.name);
    setFormType(c.crmType);
    setFormScopes(c.scopes || []);
    setFormDefaultBrandId(c.defaultBrandId || '');
    setFormDefaultGatewayId(c.defaultGatewayAccountId || '');
    setFormWebhookUrl(c.webhookUrl || '');
    setFormWebhookEvents(c.webhookEvents || []);
    setFormAllowedOrigins((c.allowedOrigins || []).join('\n'));
    setFormActive(c.isActive);
    setShowFormModal(true);
  };

  const handleSaveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        name: formName.trim(),
        crmType: formType,
        scopes: formScopes,
        defaultBrandId: formDefaultBrandId || '',
        defaultGatewayAccountId: formDefaultGatewayId || '',
        webhookUrl: formWebhookUrl.trim(),
        webhookEvents: formWebhookEvents,
        allowedOrigins: formAllowedOrigins,
        isActive: formActive,
      };

      if (editingId) {
        const res = await api.updateCrmConnector(editingId, payload);
        if (res.success) {
          setShowFormModal(false);
          setBanner({ type: 'success', text: `Updated CRM connector "${formName}".` });
          await loadData();
        }
      } else {
        const res = await api.createCrmConnector(payload);
        if (res.success) {
          setShowFormModal(false);
          if (res.plaintextApiKey) {
            setSessionTestApiKey(res.plaintextApiKey);
          }
          setSecretReveal({
            connectorName: res.connector.name,
            apiKey: res.plaintextApiKey,
            webhookSecret: res.plaintextWebhookSecret,
          });
          setBanner({ type: 'success', text: `Connector "${res.connector.name}" created. Copy your API key now.` });
          await loadData();
        }
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to save connector.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (c: CrmApiConnector) => {
    try {
      const res = await api.updateCrmConnector(c.id, { isActive: !c.isActive });
      if (res.success) {
        setBanner({
          type: 'success',
          text: `Connector "${c.name}" ${!c.isActive ? 'enabled' : 'disabled'}.`,
        });
        await loadData();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to toggle connector.' });
    }
  };

  const handleRotateKey = async (c: CrmApiConnector) => {
    try {
      const res = await api.rotateCrmApiKey(c.id);
      if (res.success && res.plaintextApiKey) {
        setSessionTestApiKey(res.plaintextApiKey);
        setSecretReveal({
          connectorName: c.name,
          apiKey: res.plaintextApiKey,
        });
        await loadData();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to rotate API key.' });
    }
  };

  const handleRotateWebhookSecret = async (c: CrmApiConnector) => {
    try {
      const res = await api.rotateCrmWebhookSecret(c.id);
      if (res.success && res.plaintextWebhookSecret) {
        setSecretReveal({
          connectorName: c.name,
          webhookSecret: res.plaintextWebhookSecret,
        });
        await loadData();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to rotate webhook secret.' });
    }
  };

  const handleTestWebhook = async (c: CrmApiConnector) => {
    setBanner(null);
    try {
      const res = await api.testCrmWebhook(c.id);
      setBanner({
        type: 'success',
        text: `Test webhook delivered to ${c.webhookUrl} (HTTP ${res.httpStatus} in ${res.durationMs}ms).`,
      });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Webhook delivery test failed.' });
      await loadData();
    }
  };

  const handleDeleteConnector = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteCrmConnector(deleteTarget.id);
      setBanner({ type: 'success', text: `Deleted connector "${deleteTarget.name}".` });
      setDeleteTarget(null);
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete connector.' });
    }
  };

  const runLiveApiTest = async (mode: 'health' | 'meta' | 'create') => {
    if (!sessionTestApiKey.trim()) {
      setBanner({
        type: 'error',
        text: 'Paste an API Key (aps_live_...) in the test field first (or create/rotate a connector to auto-fill it).',
      });
      return;
    }
    setTestRunning(true);
    setTestResponse('');
    setTestResultUrl('');
    try {
      let url = `${apiBaseUrl}/health`;
      const init: RequestInit = {
        method: 'GET',
        headers: {
          'X-API-Key': sessionTestApiKey.trim(),
          'Content-Type': 'application/json',
        },
      };

      if (mode === 'meta') {
        url = `${apiBaseUrl}/meta`;
      } else if (mode === 'create') {
        url = `${apiBaseUrl}/links`;
        init.method = 'POST';
        init.body = JSON.stringify({
          borrowerName: testBorrowerName,
          borrowerMobile: testBorrowerMobile,
          loanOrderNumber: testLoanNo,
          externalReference: testCaseId,
          amount: Number(testAmount),
          linkType: testLinkType,
          originalLoanAmount: testLinkType === 'settlement' ? Number(testOrigAmount) : undefined,
          allowPartialPayment: testAllowPartial,
          description: `LoanPulse Collection Repayment (#${testLoanNo})`,
        });
      }

      const resp = await fetch(url, init);
      const data = await resp.json();
      setTestResponse(JSON.stringify(data, null, 2));
      if (data?.link?.paymentUrl) {
        setTestResultUrl(data.link.paymentUrl);
      }
      await loadData();
    } catch (err: any) {
      setTestResponse(JSON.stringify({ success: false, error: err.message }, null, 2));
    } finally {
      setTestRunning(false);
    }
  };

  const envBlock = [
    `APPASSIST_API_BASE_URL=${apiBaseUrl}`,
    `APPASSIST_API_KEY=${secretReveal?.apiKey || sessionTestApiKey || 'aps_live_YOUR_GENERATED_API_KEY'}`,
    `APPASSIST_WEBHOOK_SECRET=${secretReveal?.webhookSecret || 'whsec_YOUR_WEBHOOK_SIGNING_SECRET'}`,
    brands[0] ? `APPASSIST_DEFAULT_BRAND_ID=${brands[0].id}` : '',
    gateways[0] ? `APPASSIST_DEFAULT_GATEWAY_ID=${gateways[0].id}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const loanPulseCreateSnippet = `// Call this inside LoanPulse Collection CRM (server or browser) to generate a live payment link
export async function createPaymentLinkFromLoanPulse(loanCase: {
  borrowerName: string;
  borrowerMobile: string;
  loanId: string;
  caseId: string;
  amount: number;
  isSettlement?: boolean;
  originalLoanAmount?: number;
  allowPartial?: boolean;
  executiveName?: string;
  sendWhatsApp?: boolean;
}) {
  const response = await fetch('${apiBaseUrl}/links', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': process.env.APPASSIST_API_KEY!, // or VITE_APPASSIST_API_KEY
      'X-Idempotency-Key': \`loanpulse-\${loanCase.caseId}-\${loanCase.amount}\`,
    },
    body: JSON.stringify({
      customerName: loanCase.borrowerName,
      customerMobile: loanCase.borrowerMobile,
      loanOrderNumber: loanCase.loanId,
      externalReference: loanCase.caseId,
      amount: loanCase.amount,
      linkType: loanCase.isSettlement ? 'settlement' : 'standard',
      originalLoanAmount: loanCase.originalLoanAmount,
      allowPartialPayment: loanCase.allowPartial ?? true,
      executiveName: loanCase.executiveName,
      sendWhatsApp: loanCase.sendWhatsApp ?? false,
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Failed to generate payment link');
  }
  // Returns data.link.paymentUrl, data.link.shortUrl, data.link.token, data.link.status
  return data.link;
}`;

  const loanPulseWebhookSnippet = `// Express webhook handler inside LoanPulse Collection CRM to auto-mark loans Paid / Partial
import crypto from 'node:crypto';

export function verifyAppAssistWebhook(rawBody: string, signatureHeader: string, secret: string): boolean {
  const parts = Object.fromEntries(
    String(signatureHeader || '').split(',').map((p) => p.split('='))
  );
  if (!parts.t || !parts.v1) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(\`\${parts.t}.\${rawBody}\`)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(parts.v1, 'hex'), Buffer.from(expected, 'hex'));
}

// Payload sent on link_created, proof_submitted, partial_payment, payment_approved, payment_rejected, settlement_closed:
// { event, link: { token, loanOrderNumber, externalReference, status, paidAmount, remainingAmount, paymentUrl }, payment: { paidNow, utr } }`;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 text-white rounded-2xl p-6 border border-slate-800 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-300 tracking-wide uppercase">
              <PlugZap size={14} />
              External CRM API & Webhook Bridge
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              LoanPulse Collection CRM Integration
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Generate payment links, OTS settlements, partial EMI links, toggle/reactivate links, and dispatch WhatsApp directly from{' '}
              <span className="font-semibold text-white">LoanPulse Collection CRM</span> over authenticated REST API + signed webhooks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openCreateModal('loanpulse')}
              className="px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-xs flex items-center gap-2 transition cursor-pointer shadow-sm"
            >
              <Plus size={15} />
              Connect LoanPulse CRM
            </button>
            <button
              type="button"
              onClick={loadData}
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 border border-slate-700 transition cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {/* Live Base URL + Brand/Gateway Quick Reference */}
        <div className="mt-5 pt-5 border-t border-slate-800/80 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-400 mb-1">Live CRM REST API Base URL</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-teal-300 truncate">{apiBaseUrl}</code>
              <button
                type="button"
                onClick={() => copyText('baseUrl', apiBaseUrl)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedId === 'baseUrl' ? <Check size={13} className="text-teal-400" /> : <Copy size={13} />}
                {copiedId === 'baseUrl' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-2">
            <div className="text-[11px] font-medium text-slate-400 w-full">
              Active Brands & Gateways (Auto-mapped via connector defaults or pass IDs in API):
            </div>
            {brands.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => copyText(b.id, b.id)}
                title="Click to copy Brand ID"
                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 font-mono flex items-center gap-1.5 cursor-pointer"
              >
                <span className="text-teal-300 font-sans font-semibold">{b.name}</span>
                <span>({b.slug})</span>
                {copiedId === b.id ? <Check size={11} className="text-teal-400" /> : <Copy size={11} />}
              </button>
            ))}
            {gateways.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => copyText(g.id, g.id)}
                title="Click to copy Gateway ID"
                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300 font-mono flex items-center gap-1.5 cursor-pointer"
              >
                <span className="text-amber-300 font-sans font-semibold">{g.name}</span>
                <span>[{g.adapter}]</span>
                {copiedId === g.id ? <Check size={11} className="text-teal-400" /> : <Copy size={11} />}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'connectors', label: `Connectors (${connectors.length})`, icon: KeyRound },
          { id: 'snippets', label: 'LoanPulse Integration Code & Endpoints', icon: Code2 },
          { id: 'tester', label: 'Live API Sandbox Tester', icon: Play },
          { id: 'logs', label: `Logs (${apiLogs.length + webhookLogs.length})`, icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon size={14} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CONNECTORS */}
      {activeTab === 'connectors' && (
        <div className="space-y-4">
          {connectors.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                <PlugZap size={24} />
              </div>
              <h3 className="text-base font-bold text-slate-900">No CRM API Connectors Created Yet</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Create a dedicated API key & signed webhook connector for LoanPulse Collection CRM to start generating links from inside LoanPulse.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => openCreateModal('loanpulse')}
                  className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus size={15} />
                  Create LoanPulse API Connector
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {connectors.map((c) => {
                const defaultBrand = brands.find((b) => b.id === c.defaultBrandId);
                const defaultGw = gateways.find((g) => g.id === c.defaultGatewayAccountId);
                return (
                  <div
                    key={c.id}
                    className={`bg-white rounded-2xl border p-5 transition ${
                      c.isActive ? 'border-slate-200 shadow-sm' : 'border-slate-200 bg-slate-50/70 opacity-85'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{c.name}</h3>
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-semibold uppercase">
                            {c.crmType === 'loanpulse' ? 'LoanPulse CRM' : 'Custom CRM'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              c.isActive
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {c.isActive ? 'ACTIVE' : 'DISABLED'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
                          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                            <div className="text-[11px] text-slate-400 font-medium">API Key (Hashed at Rest)</div>
                            <div className="font-mono text-slate-800 font-semibold mt-0.5 truncate">
                              {c.keyMasked}
                            </div>
                          </div>
                          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                            <div className="text-[11px] text-slate-400 font-medium">Default Brand & Gateway</div>
                            <div className="text-slate-800 font-semibold mt-0.5 truncate">
                              {defaultBrand?.name || 'Auto'} / {defaultGw?.name || 'Auto'}
                            </div>
                          </div>
                          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                            <div className="text-[11px] text-slate-400 font-medium">API Requests Served</div>
                            <div className="text-slate-800 font-semibold mt-0.5">
                              {c.requestCount || 0}{' '}
                              {c.lastUsedAt && (
                                <span className="text-[10px] text-slate-400 font-normal">
                                  • Last {new Date(c.lastUsedAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                            <div className="text-[11px] text-slate-400 font-medium">Webhook Callback</div>
                            <div className="text-slate-800 font-mono text-[11px] mt-0.5 truncate">
                              {c.webhookUrl || 'Not configured'}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[11px] text-slate-500 mr-1">Scopes:</span>
                          {c.scopes.map((s) => (
                            <span
                              key={s}
                              className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(c)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 cursor-pointer ${
                            c.isActive
                              ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          <Power size={13} />
                          {c.isActive ? 'Disable' : 'Enable'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 size={13} />
                          Configure
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRotateKey(c)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound size={13} />
                          Rotate Key
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRotateWebhookSecret(c)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShieldCheck size={13} />
                          Rotate Secret
                        </button>

                        {c.webhookUrl && (
                          <button
                            type="button"
                            onClick={() => handleTestWebhook(c)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send size={13} />
                            Test Webhook
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          title="Delete Connector"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SNIPPETS & ENDPOINT DOCS */}
      {activeTab === 'snippets' && (
        <div className="space-y-6">
          {/* Quick Endpoint Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Ready-to-Use CRM REST Endpoints</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send header <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">X-API-Key: aps_live_...</code> on every request.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('envBlock', envBlock)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'envBlock' ? <Check size={13} className="text-teal-400" /> : <Copy size={13} />}
                Copy LoanPulse .env Config
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">Endpoint</th>
                    <th className="py-2 pr-3">Scope</th>
                    <th className="py-2">LoanPulse CRM Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  <tr>
                    <td className="py-2.5 pr-3 text-emerald-700 font-bold">GET</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/health</td>
                    <td className="py-2.5 pr-3 text-slate-500">Any valid key</td>
                    <td className="py-2.5 font-sans text-slate-700">Verify API connection from LoanPulse Settings</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-emerald-700 font-bold">GET</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/meta</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:read</td>
                    <td className="py-2.5 font-sans text-slate-700">Fetch active Brands, Gateways, & Connected WhatsApp accounts</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-blue-700 font-bold">POST</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:create</td>
                    <td className="py-2.5 font-sans text-slate-700">
                      Create Standard / OTS Settlement / Partial EMI link (supports idempotency + optional auto-WhatsApp)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-emerald-700 font-bold">GET</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links?loanOrderNumber=...</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:read</td>
                    <td className="py-2.5 font-sans text-slate-700">Search links by loanOrderNumber, externalReference, mobile, or status</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-emerald-700 font-bold">GET</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links/:refOrToken</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:read</td>
                    <td className="py-2.5 font-sans text-slate-700">Get live payment status, paid/remaining ledger, and checkout URL</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-amber-700 font-bold">PATCH</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links/:refOrToken</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:update</td>
                    <td className="py-2.5 font-sans text-slate-700">Update payable amount, due date, partial rule, or gateway</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-purple-700 font-bold">POST</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links/:refOrToken/toggle</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:toggle</td>
                    <td className="py-2.5 font-sans text-slate-700">Enable or disable link without deleting</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-purple-700 font-bold">POST</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links/:refOrToken/reactivate</td>
                    <td className="py-2.5 pr-3 text-slate-500">links:toggle</td>
                    <td className="py-2.5 font-sans text-slate-700">Extend expiry or reopen an expired/settled link</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-teal-700 font-bold">POST</td>
                    <td className="py-2.5 pr-3 text-slate-800">/api/v1/crm/links/:refOrToken/whatsapp</td>
                    <td className="py-2.5 pr-3 text-slate-500">whatsapp:send</td>
                    <td className="py-2.5 font-sans text-slate-700">Send payment link reminder directly via connected WhatsApp Web CRM</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Code Snippet 1: Create Link */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 text-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-teal-300">
                1. LoanPulse Helper Function — Generate Payment Link (TypeScript / JS)
              </div>
              <button
                type="button"
                onClick={() => copyText('lpCreate', loanPulseCreateSnippet)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'lpCreate' ? <Check size={13} className="text-teal-400" /> : <Copy size={13} />}
                Copy Code
              </button>
            </div>
            <pre className="text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
              {loanPulseCreateSnippet}
            </pre>
          </div>

          {/* Code Snippet 2: Webhook Verify */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 text-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-300">
                2. LoanPulse Webhook Receiver — Verify HMAC Signature (Node.js)
              </div>
              <button
                type="button"
                onClick={() => copyText('lpWebhook', loanPulseWebhookSnippet)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'lpWebhook' ? <Check size={13} className="text-teal-400" /> : <Copy size={13} />}
                Copy Code
              </button>
            </div>
            <pre className="text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
              {loanPulseWebhookSnippet}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE API TESTER */}
      {activeTab === 'tester' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Test Live LoanPulse CRM API Calls</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Simulates LoanPulse Collection CRM creating a payment link through <code className="font-mono">/api/v1/crm</code>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                CRM API Key (<code className="font-mono">X-API-Key</code>)
              </label>
              <input
                type="password"
                value={sessionTestApiKey}
                onChange={(e) => setSessionTestApiKey(e.target.value)}
                placeholder="aps_live_..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Borrower Name</label>
                <input
                  type="text"
                  value={testBorrowerName}
                  onChange={(e) => setTestBorrowerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile</label>
                <input
                  type="text"
                  value={testBorrowerMobile}
                  onChange={(e) => setTestBorrowerMobile(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Loan Order No</label>
                <input
                  type="text"
                  value={testLoanNo}
                  onChange={(e) => setTestLoanNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">LoanPulse Case Ref</label>
                <input
                  type="text"
                  value={testCaseId}
                  onChange={(e) => setTestCaseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Link Type</label>
                <select
                  value={testLinkType}
                  onChange={(e) => setTestLinkType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none focus:border-teal-500"
                >
                  <option value="standard">Standard Repayment</option>
                  <option value="settlement">OTS Settlement</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payable Amount (₹)</label>
                <input
                  type="number"
                  value={testAmount}
                  onChange={(e) => setTestAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none focus:border-teal-500"
                />
              </div>
            </div>

            {testLinkType === 'settlement' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Original Loan Amount (₹)
                </label>
                <input
                  type="number"
                  value={testOrigAmount}
                  onChange={(e) => setTestOrigAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none focus:border-teal-500"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={testAllowPartial}
                onChange={(e) => setTestAllowPartial(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Allow Partial / EMI Installments
            </label>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={testRunning}
                onClick={() => runLiveApiTest('health')}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                GET /health
              </button>
              <button
                type="button"
                disabled={testRunning}
                onClick={() => runLiveApiTest('meta')}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                GET /meta
              </button>
              <button
                type="button"
                disabled={testRunning}
                onClick={() => runLiveApiTest('create')}
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Play size={13} />
                POST /links (Create Live Link)
              </button>
            </div>
          </div>

          <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 text-slate-100 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <span className="text-xs font-semibold text-teal-300">Live JSON Response</span>
              {testResultUrl && (
                <a
                  href={testResultUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-teal-400 hover:text-teal-300 font-medium inline-flex items-center gap-1"
                >
                  Open Checkout Link <ExternalLink size={12} />
                </a>
              )}
            </div>
            <pre className="mt-3 text-xs font-mono text-slate-300 overflow-auto max-h-96 flex-1 whitespace-pre-wrap">
              {testResponse || '// Click a test button on the left to inspect the live response...'}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 4: LOGS */}
      {activeTab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Inbound CRM API Logs */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-teal-600" />
              <h3 className="text-sm font-bold text-slate-900">Inbound CRM API Requests ({apiLogs.length})</h3>
            </div>
            {apiLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No CRM API calls recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {apiLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-xl border border-slate-100 bg-slate-50 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono font-semibold text-slate-800">
                        <span className="text-teal-700 mr-1.5">{log.method}</span>
                        {log.path}
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                          log.statusCode >= 200 && log.statusCode < 300
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {log.statusCode}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-1">{log.summary}</div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      {log.connectorName} • {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outbound Webhook Logs */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Webhook size={16} className="text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">Outbound CRM Webhook Deliveries ({webhookLogs.length})</h3>
            </div>
            {webhookLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No webhook callbacks delivered yet.</p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {webhookLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-xl border border-slate-100 bg-slate-50 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-800">{log.event}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          log.success ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {log.success ? `OK (${log.httpStatus})` : `FAILED${log.httpStatus ? ` (${log.httpStatus})` : ''}`}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-1 truncate">{log.webhookUrl}</div>
                    {log.error && <div className="text-rose-600 text-[11px] mt-0.5">{log.error}</div>}
                    <div className="text-[10px] text-slate-400 mt-1">
                      {log.payloadSummary} • {log.durationMs ?? 0}ms • {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {showFormModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Configure CRM Connector' : 'New CRM API Connector'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveConnector} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Connector Name *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="LoanPulse Collection CRM"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">CRM Type</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                  >
                    <option value="loanpulse">LoanPulse Collection CRM</option>
                    <option value="custom">Custom CRM / ERP</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Brand</label>
                  <select
                    value={formDefaultBrandId}
                    onChange={(e) => setFormDefaultBrandId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none focus:border-teal-500"
                  >
                    <option value="">Auto (First Active Brand)</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.slug})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Payment Gateway</label>
                  <select
                    value={formDefaultGatewayId}
                    onChange={(e) => setFormDefaultGatewayId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none focus:border-teal-500"
                  >
                    <option value="">Auto (Manual / Active Gateway)</option>
                    {gateways.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} [{g.adapter}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">API Permission Scopes</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ALL_SCOPES.map((s) => {
                    const checked = formScopes.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 cursor-pointer ${
                          checked ? 'bg-teal-50/70 border-teal-300' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setFormScopes((prev) =>
                              prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                            )
                          }
                          className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        <div>
                          <div className="font-semibold text-slate-900">{s.label}</div>
                          <div className="text-[11px] text-slate-500">{s.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    LoanPulse Webhook Callback URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={formWebhookUrl}
                    onChange={(e) => setFormWebhookUrl(e.target.value)}
                    placeholder="https://your-loanpulse-crm.run.app/api/webhooks/appassist"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono outline-none focus:border-teal-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Public https:// endpoint in LoanPulse to receive instant signed payment status updates.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Webhook Events</label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_WEBHOOK_EVENTS.map((ev) => {
                      const active = formWebhookEvents.includes(ev.id);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() =>
                            setFormWebhookEvents((prev) =>
                              prev.includes(ev.id) ? prev.filter((x) => x !== ev.id) : [...prev, ev.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {ev.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Allowed Browser Origins (Optional CORS Whitelist, one per line)
                  </label>
                  <textarea
                    rows={2}
                    value={formAllowedOrigins}
                    onChange={(e) => setFormAllowedOrigins(e.target.value)}
                    placeholder="https://your-loanpulse-crm.run.app"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                Connector Enabled (accept API requests immediately)
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create & Generate API Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONE-TIME SECRET REVEAL MODAL */}
      {secretReveal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <KeyRound size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Copy Credentials for {secretReveal.connectorName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Save these securely inside LoanPulse Collection CRM now. For security, the full API key is hashed and cannot be viewed again later.
                </p>
              </div>
            </div>

            {secretReveal.apiKey && (
              <div className="bg-slate-950 text-slate-100 rounded-xl p-3.5 space-y-1.5">
                <div className="text-[11px] text-slate-400">API Key (X-API-Key)</div>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-xs font-mono text-teal-300 break-all">{secretReveal.apiKey}</code>
                  <button
                    type="button"
                    onClick={() => copyText('revKey', secretReveal.apiKey!)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs shrink-0 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'revKey' ? <Check size={12} className="text-teal-400" /> : <Copy size={12} />}
                    Copy
                  </button>
                </div>
              </div>
            )}

            {secretReveal.webhookSecret && (
              <div className="bg-slate-950 text-slate-100 rounded-xl p-3.5 space-y-1.5">
                <div className="text-[11px] text-slate-400">Webhook Signing Secret (HMAC-SHA256)</div>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-xs font-mono text-amber-300 break-all">{secretReveal.webhookSecret}</code>
                  <button
                    type="button"
                    onClick={() => copyText('revSec', secretReveal.webhookSecret!)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs shrink-0 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'revSec' ? <Check size={12} className="text-teal-400" /> : <Copy size={12} />}
                    Copy
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => copyText('revEnv', envBlock)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'revEnv' ? <Check size={13} className="text-teal-600" /> : <Copy size={13} />}
                Copy Ready .env Block
              </button>

              <button
                type="button"
                onClick={() => setSecretReveal(null)}
                className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                I Have Saved It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Revoke & Delete Connector?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Deleting <span className="font-semibold text-slate-800">{deleteTarget.name}</span> immediately revokes its API key and stops webhook callbacks to LoanPulse.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConnector}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Revoke & Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
