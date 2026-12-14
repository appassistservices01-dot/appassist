import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Eye,
  FileCheck2,
  ImagePlus,
  Layout,
  Lock,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  TrendingUp,
  Webhook,
  X,
  XCircle,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { api } from '../services/api.js';
import {
  BankAlertSyncRecord,
  Brand,
  GatewayAccount,
  ManualGatewayConfig,
  MultiUpiPoolItem,
} from '../types/index.js';
import {
  compressImageToDataUrl,
  DEFAULT_MANUAL_GATEWAY_CONFIG,
  MANUAL_GATEWAY_PRESETS,
} from '../utils/manualGatewayDefaults.js';
import { ManualPaymentCheckout } from '../components/ManualPaymentCheckout.js';
import { ManualGatewayCustomizerModal } from '../components/ManualGatewayCustomizerModal.js';
import { UPI_APP_META, UpiAppKey, UpiAppLogo } from '../components/UpiAppLogos.js';

export type ManualHubTab = 'overview' | 'queue' | 'routing' | 'studio' | 'reconcile';

interface ManualGatewayHubPageProps {
  initialTab?: ManualHubTab;
}

interface OverviewKpis {
  totalVolume: number;
  todayVolume: number;
  pendingQueueCount: number;
  approvedCount: number;
  rejectedCount: number;
  approvalRate: number;
  autoMatchedCount: number;
  activeUpiCount: number;
  totalPoolCount: number;
  gatewayCount: number;
}

interface EnrichedPoolItem extends MultiUpiPoolItem {
  hourlyTxCount?: number;
  dailyUsagePercent?: number;
  cooldownRemainingSeconds?: number;
  healthStatus?: 'HEALTHY' | 'COOLING' | 'LIMIT_REACHED' | 'HOURLY_CAPPED' | 'PAUSED';
}

interface OverviewGateway extends GatewayAccount {
  manualConfig: ManualGatewayConfig & { upiPool?: EnrichedPoolItem[] };
  stats: {
    totalLinks: number;
    pendingReviews: number;
    activePoolCount: number;
    healthyPoolCount: number;
  };
}

interface QueueItem {
  linkId: string;
  token: string;
  shortCode?: string;
  merchantOrderNo: string;
  loanOrderNumber?: string;
  status: string;
  amount: number;
  remainingAmount: number;
  exactPayableAmount?: number;
  convenienceFeeAmount?: number;
  uniquePaisaOffset?: number;
  assignedUpiId?: string;
  assignedUpiLabel?: string;
  gatewayId: string;
  gatewayName: string;
  customer: { id: string; fullName: string; mobile: string; email?: string };
  brand: { id: string; name: string; slug: string };
  manualSubmission?: {
    id: string;
    utrNumber: string;
    screenshotDataUrl?: string;
    screenshotHash?: string;
    screenshots?: Array<{
      slotIndex?: number;
      expectedAmount?: number;
      label?: string;
      dataUrl: string;
      fileName?: string;
      utrNumber?: string;
    }>;
    paymentMethodChoice?: string;
    payerNote?: string;
    amountPaid?: string;
    baseAmount?: number;
    convenienceFeeAmount?: number;
    assignedUpiId?: string;
    assignedUpiLabel?: string;
    submittedAt: string;
    status: string;
    reviewedAt?: string;
    reviewedBy?: string;
    reviewNote?: string;
    autoMatchedByBankSync?: boolean;
  };
  historyCount: number;
  riskFlags: {
    duplicateUtr: boolean;
    duplicateScreenshot: boolean;
    highAttempts: boolean;
    amountMismatch: boolean;
  };
  updatedAt: string;
}

type StudioSubTab = 'layout' | 'upi_qr' | 'text' | 'proof';

export const ManualGatewayHubPage: React.FC<ManualGatewayHubPageProps> = ({
  initialTab = 'overview',
}) => {
  const [activeTab, setActiveTab] = useState<ManualHubTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState<OverviewKpis>({
    totalVolume: 0,
    todayVolume: 0,
    pendingQueueCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
    approvalRate: 100,
    autoMatchedCount: 0,
    activeUpiCount: 0,
    totalPoolCount: 0,
    gatewayCount: 0,
  });
  const [gateways, setGateways] = useState<OverviewGateway[]>([]);
  const [selectedGatewayId, setSelectedGatewayId] = useState<string>('');
  const [brands, setBrands] = useState<Brand[]>([]);

  // Editable draft of the currently selected Manual Gateway
  const [draftName, setDraftName] = useState('');
  const [draftActive, setDraftActive] = useState(true);
  const [draftConfig, setDraftConfig] = useState<ManualGatewayConfig>({
    ...DEFAULT_MANUAL_GATEWAY_CONFIG,
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  // Simulator state (Overview Tab)
  const [simAmount, setSimAmount] = useState('2500');
  const [simBrandId, setSimBrandId] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<any | null>(null);

  // Queue state (Queue Tab)
  const [queueStatus, setQueueStatus] = useState<'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING_REVIEW');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [inspectItem, setInspectItem] = useState<QueueItem | null>(null);
  const [verifyUtr, setVerifyUtr] = useState('');
  const [verifyAmount, setVerifyAmount] = useState('');
  const [verifyNote, setVerifyNote] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [zoomImgSrc, setZoomImgSrc] = useState<string | null>(null);

  // Studio sub-tab & preview controls
  const [studioSubTab, setStudioSubTab] = useState<StudioSubTab>('layout');
  const [previewBrandId, setPreviewBrandId] = useState('');
  const [previewScenario, setPreviewScenario] = useState<'split_4390' | 'standard_1500' | 'under_review' | 'minimal_missing'>('standard_1500');
  const [uploadingQr, setUploadingQr] = useState(false);

  // Bank SMS Reconcile state
  const [smsText, setSmsText] = useState('');
  const [smsAutoApprove, setSmsAutoApprove] = useState(true);
  const [runningSync, setRunningSync] = useState(false);
  const [syncResult, setSyncResult] = useState<any | null>(null);
  const [syncLogs, setSyncLogs] = useState<BankAlertSyncRecord[]>([]);

  const selectedGateway = useMemo(
    () => gateways.find((g) => g.id === selectedGatewayId) || gateways[0],
    [gateways, selectedGatewayId]
  );

  const loadOverview = async () => {
    try {
      setLoading(true);
      const [ovRes, brRes] = await Promise.all([
        api.getManualGatewayOverview(),
        api.getBrands(),
      ]);
      if (ovRes.success) {
        setKpis(ovRes.kpis);
        setGateways(ovRes.gateways || []);
        if (ovRes.gateways?.length > 0) {
          const keepExisting = ovRes.gateways.find((g: OverviewGateway) => g.id === selectedGatewayId);
          const target: OverviewGateway = keepExisting || ovRes.gateways[0];
          setSelectedGatewayId(target.id);
          setDraftName(target.name);
          setDraftActive(target.isActive);
          setDraftConfig({
            ...DEFAULT_MANUAL_GATEWAY_CONFIG,
            ...(target.manualConfig || {}),
          });
        }
      }
      if (brRes.success && Array.isArray(brRes.brands)) {
        setBrands(brRes.brands);
        if (!previewBrandId && brRes.brands.length > 0) {
          setPreviewBrandId(brRes.brands[0].id);
        }
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to load manual gateway overview.',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadQueue = async (statusOverride?: typeof queueStatus) => {
    try {
      setQueueLoading(true);
      const res = await api.getManualVerificationQueue({
        status: statusOverride || queueStatus,
        search: queueSearch,
      });
      if (res.success) {
        setQueueItems(res.items || []);
        setSelectedIds(new Set());
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to load verification queue.',
      });
    } finally {
      setQueueLoading(false);
    }
  };

  const loadSyncLogs = async () => {
    try {
      const res = await api.getBankSyncLogs();
      if (res.success && Array.isArray(res.logs)) {
        setSyncLogs(res.logs);
      }
    } catch {}
  };

  useEffect(() => {
    loadOverview();
    loadQueue('PENDING_REVIEW');
    loadSyncLogs();
  }, []);

  useEffect(() => {
    if (!selectedGateway) return;
    setDraftName(selectedGateway.name);
    setDraftActive(selectedGateway.isActive);
    setDraftConfig({
      ...DEFAULT_MANUAL_GATEWAY_CONFIG,
      ...(selectedGateway.manualConfig || {}),
    });
  }, [selectedGatewayId]);

  const updateCfg = <K extends keyof ManualGatewayConfig>(key: K, val: ManualGatewayConfig[K]) => {
    setDraftConfig((prev) => ({ ...prev, [key]: val }));
  };

  const handleSaveGateway = async () => {
    if (!selectedGateway) return;
    setFeedback(null);

    const hasPoolUpi = Boolean(
      draftConfig.multiUpiRotationEnabled &&
      Array.isArray(draftConfig.upiPool) &&
      draftConfig.upiPool.some((p) => p.isActive !== false && Boolean(p.upiId?.trim()))
    );
    const hasDestination =
      Boolean(draftConfig.upiId?.trim()) ||
      Boolean(draftConfig.customQrImageUrl?.trim()) ||
      hasPoolUpi ||
      Boolean(draftConfig.showBankDetails && draftConfig.bankAccountNumber?.trim());

    if (!hasDestination) {
      setFeedback({
        type: 'error',
        msg: 'Gateway requires a primary UPI ID, an active Pool UPI, a Custom QR image, or Bank Details.',
      });
      return;
    }

    setSavingConfig(true);
    try {
      // Strip derived UI health fields before saving pool items
      const cleanPool = (draftConfig.upiPool || []).map((p: EnrichedPoolItem) => {
        const {
          hourlyTxCount: _h,
          dailyUsagePercent: _d,
          cooldownRemainingSeconds: _c,
          healthStatus: _hs,
          ...rest
        } = p;
        return rest;
      });

      await api.updateGatewayAccount(selectedGateway.id, {
        name: draftName.trim() || selectedGateway.name,
        mchId: draftConfig.upiId?.trim() || cleanPool.find((p) => p.isActive && p.upiId?.trim())?.upiId?.trim() || 'MANUAL_UPI',
        isActive: draftActive,
        extraConfig: {
          ...(selectedGateway.extraConfig || {}),
          manualConfig: {
            ...draftConfig,
            upiId: (draftConfig.upiId || '').trim(),
            upiPool: cleanPool,
          },
        },
      });
      setFeedback({ type: 'success', msg: `Saved configuration for "${draftName || selectedGateway.name}".` });
      await loadOverview();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to save configuration.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTogglePoolItem = async (poolItemId: string) => {
    if (!selectedGateway) return;
    try {
      await api.toggleManualPoolItem(selectedGateway.id, poolItemId);
      await loadOverview();
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed to toggle VPA.' });
    }
  };

  const handleResetPoolUsage = async (poolItemId?: string) => {
    if (!selectedGateway) return;
    try {
      await api.resetManualPoolUsage(selectedGateway.id, poolItemId);
      setFeedback({
        type: 'success',
        msg: poolItemId ? 'Pool VPA counters & cooldown reset.' : 'All pool counters & cooldowns reset for today.',
      });
      await loadOverview();
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed to reset counters.' });
    }
  };

  const handleRotateNow = async () => {
    if (!selectedGateway) return;
    try {
      const res = await api.rotateGatewayUpi(selectedGateway.id);
      if (res.success) {
        setFeedback({
          type: 'success',
          msg: `Rotated active UPI slot to ${res.activeUpi?.upiId || 'next candidate'}.`,
        });
        await loadOverview();
      }
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed to rotate UPI.' });
    }
  };

  const handleSimulateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGateway) return;
    setSimulating(true);
    try {
      const res = await api.simulateManualRoute(selectedGateway.id, {
        amount: Math.max(1, Number(simAmount || 1000)),
        brandId: simBrandId || undefined,
      });
      setSimResult(res);
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Simulation failed.' });
    } finally {
      setSimulating(false);
    }
  };

  const openInspector = (item: QueueItem) => {
    setInspectItem(item);
    setVerifyUtr(item.manualSubmission?.utrNumber || '');
    setVerifyAmount(
      item.manualSubmission?.amountPaid ||
        String(item.exactPayableAmount || item.remainingAmount || item.amount)
    );
    setVerifyNote('');
  };

  const handleVerifySingle = async (action: 'approve' | 'reject') => {
    if (!inspectItem) return;
    setVerifying(true);
    try {
      await api.verifyManualQueueItem(inspectItem.linkId, {
        action,
        utrNumber: verifyUtr.trim() || undefined,
        approvedAmount: verifyAmount ? Number(verifyAmount) : undefined,
        note: verifyNote.trim() || undefined,
      });
      setInspectItem(null);
      setFeedback({
        type: 'success',
        msg: action === 'approve'
          ? `Approved ${inspectItem.merchantOrderNo} and updated ledger/CRM webhooks.`
          : `Rejected proof on ${inspectItem.merchantOrderNo}; link reopened for resubmission.`,
      });
      await Promise.all([loadQueue(), loadOverview()]);
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setVerifying(false);
    }
  };

  const handleBulkVerify = async (action: 'approve' | 'reject') => {
    if (selectedIds.size === 0) return;
    setVerifying(true);
    try {
      const res = await api.bulkVerifyManualQueue({
        linkIds: Array.from(selectedIds),
        action,
      });
      setFeedback({
        type: 'success',
        msg: `Bulk ${action}: ${res.succeeded} succeeded${res.failed > 0 ? `, ${res.failed} failed` : ''}.`,
      });
      await Promise.all([loadQueue(), loadOverview()]);
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Bulk action failed.' });
    } finally {
      setVerifying(false);
    }
  };

  const handleRunSmsSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsText.trim()) return;
    setRunningSync(true);
    setSyncResult(null);
    try {
      const res = await api.runBankUtrSync({ rawText: smsText.trim(), autoApprove: smsAutoApprove });
      setSyncResult(res);
      await Promise.all([loadSyncLogs(), loadQueue(), loadOverview()]);
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Bank UTR sync failed.' });
    } finally {
      setRunningSync(false);
    }
  };

  const handleUploadQr = async (file: File | undefined, poolIndex?: number) => {
    if (!file) return;
    setUploadingQr(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 900, 0.85);
      if (poolIndex !== undefined) {
        const next = [...(draftConfig.upiPool || [])];
        next[poolIndex] = { ...next[poolIndex], customQrImageUrl: dataUrl };
        updateCfg('upiPool', next);
      } else {
        updateCfg('customQrImageUrl', dataUrl);
        if (draftConfig.qrMode === 'dynamic_upi') updateCfg('qrMode', 'both');
      }
    } catch (err: unknown) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'QR upload failed.' });
    } finally {
      setUploadingQr(false);
    }
  };

  const previewBrand = brands.find((b) => b.id === previewBrandId) || {
    name: 'Samvit Finance',
    slug: 'samvit',
    logoUrl: '',
    primaryColor: '#0f766e',
    secondaryColor: '#0d9488',
    backgroundColor: '#f8fafc',
    buttonColor: '#0f766e',
    supportEmail: 'support@samvit.com',
    supportPhone: '+91 8004442200',
  };

  const studioPreviewAmt = previewScenario === 'split_4390' ? 4390 : 1500;
  const studioMinimal = previewScenario === 'minimal_missing';
  const studioPreviewLink = {
    token: 'PAYPRO882',
    amount: studioPreviewAmt,
    amountFormatted: studioPreviewAmt.toFixed(2),
    currency: 'INR',
    merchantOrderNo: 'ORD-PRO-202612',
    loanOrderNumber: studioMinimal ? undefined : 'LN-774021',
    repaymentDate: studioMinimal ? undefined : '03/12/2026',
    panNumber: studioMinimal ? undefined : 'ABCDE1234F',
    bankAccount: studioMinimal ? undefined : 'HDFC **** 4821',
    executiveName: studioMinimal ? undefined : 'Vikram Mehta',
    status: previewScenario === 'under_review' ? 'REVIEW_REQUIRED' : 'PENDING',
    manualSubmission:
      previewScenario === 'under_review'
        ? {
            utrNumber: '428910553129',
            amountPaid: studioPreviewAmt.toFixed(2),
            submittedAt: new Date().toISOString(),
            status: 'PENDING_REVIEW' as const,
          }
        : undefined,
    expiresAt: new Date(Date.now() + 72 * 3600000).toISOString(),
  };

  const addPoolSlot = () => {
    const idx = (draftConfig.upiPool || []).length + 1;
    const item: MultiUpiPoolItem = {
      id: `upi_${Date.now()}_${idx}`,
      label: `Merchant UPI #${idx}`,
      upiId: '',
      payeeName: '',
      bankName: '',
      vpaProvider: 'Other',
      dailyLimit: 50000,
      dailyUsedAmount: 0,
      dailyTxCount: 0,
      hourlyTxLimit: 20,
      cooldownSeconds: 0,
      minAmount: 0,
      maxAmount: 0,
      priority: idx * 10,
      isActive: true,
      qrMode: 'inherit',
      brandIds: [],
    };
    updateCfg('multiUpiRotationEnabled', true);
    updateCfg('upiPool', [...(draftConfig.upiPool || []), item]);
  };

  const webhookOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-5">
      {/* Top Gateway Control Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Cpu size={19} />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 tracking-tight truncate">
              Manual Gateway Pro — Sovereign Payment Engine
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Zero 3rd-party fees • Smart VPA Pool Routing • Fraud Guard • Unique Paisa Auto-Reconciliation
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {gateways.length > 0 && (
            <select
              value={selectedGateway?.id || ''}
              onChange={(e) => setSelectedGatewayId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
            >
              {gateways.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.stats.healthyPoolCount}/{Math.max(1, g.manualConfig.upiPool?.length || 0)} healthy)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={14} />
            <span>New Manual Gateway</span>
          </button>

          {(activeTab === 'routing' || activeTab === 'studio') && selectedGateway && (
            <button
              type="button"
              onClick={handleSaveGateway}
              disabled={savingConfig}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {savingConfig ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{savingConfig ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadQueue();
              loadSyncLogs();
            }}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer shrink-0"
            title="Refresh all metrics"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle size={15} className="text-rose-600 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 hover:opacity-70 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 px-3 flex items-center gap-1 overflow-x-auto">
        {[
          { id: 'overview', label: 'Control Hub & Pool', icon: Activity },
          { id: 'queue', label: `Verification Queue (${kpis.pendingQueueCount})`, icon: ShieldCheck },
          { id: 'routing', label: 'Smart Routing, Fees & Fraud Guard', icon: Sliders },
          { id: 'studio', label: 'Checkout Page Studio', icon: Layout },
          { id: 'reconcile', label: 'Auto-Reconcile & SMS Bridge', icon: Zap },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as ManualHubTab)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Empty State when no manual gateway exists */}
      {!loading && gateways.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
            <QrCode size={24} />
          </div>
          <h2 className="text-base font-bold text-slate-900">No Manual Gateway Configured Yet</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create your first Sovereign Manual UPI / QR Gateway to accept direct customer payments with smart VPA rotation, fraud guard, and automated bank SMS reconciliation.
          </p>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <Plus size={14} />
            <span>Create Manual Gateway Now</span>
          </button>
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB 1: CONTROL HUB & POOL HEALTH                                      */}
      {/* ===================================================================== */}
      {activeTab === 'overview' && selectedGateway && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
              <div className="text-xs font-medium text-slate-500">Manual Volume (Verified)</div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                ₹{kpis.totalVolume.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] font-mono text-emerald-700 tabular-nums">
                Today: ₹{kpis.todayVolume.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
              <div className="text-xs font-medium text-slate-500">Pending Proof Queue</div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {kpis.pendingQueueCount}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('queue')}
                  className="text-xs font-semibold text-slate-900 underline cursor-pointer whitespace-nowrap"
                >
                  Open Queue
                </button>
              </div>
              <div className="text-[11px] text-slate-500">
                {kpis.approvedCount} approved • {kpis.rejectedCount} rejected
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
              <div className="text-xs font-medium text-slate-500">VPA Pool Health</div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {kpis.activeUpiCount} / {kpis.totalPoolCount}
              </div>
              <div className="text-[11px] text-slate-500">
                Healthy active UPIs across {kpis.gatewayCount} gateway(s)
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
              <div className="text-xs font-medium text-slate-500">Approval &amp; Auto-Match Rate</div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {kpis.approvalRate}%
              </div>
              <div className="text-[11px] text-emerald-700 font-mono tabular-nums">
                {kpis.autoMatchedCount} instant Bank SMS matches
              </div>
            </div>
          </div>

          {/* Active Policy Summary + Quick Controls */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs flex-1">
              <div>
                <div className="text-[11px] text-slate-500">Primary Strategy</div>
                <div className="font-semibold text-slate-900 mt-0.5 capitalize">
                  {(selectedGateway.manualConfig.upiRotationStrategy || 'round_robin').replace(/_/g, ' ')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Sticky VPA Lock</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {selectedGateway.manualConfig.lockUpiOnCheckout !== false ? 'Locked Per Order' : 'Dynamic Rotate'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">UTR Fraud Shield</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {selectedGateway.manualConfig.utrValidationMode === 'strict_12_digit'
                    ? 'Strict 12-Digit + Hash Dedup'
                    : selectedGateway.manualConfig.utrValidationMode === 'alphanumeric_min8'
                    ? 'Alphanumeric 8+ Chars'
                    : 'Flexible + Dedup'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Unique Paisa Match</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {selectedGateway.manualConfig.uniquePaisaEnabled ? 'Active (₹0.11–0.89)' : 'Off'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Convenience Fee</div>
                <div className="font-semibold text-slate-900 mt-0.5 font-mono tabular-nums">
                  {selectedGateway.manualConfig.convenienceFeeEnabled
                    ? selectedGateway.manualConfig.convenienceFeeType === 'flat'
                      ? `₹${selectedGateway.manualConfig.convenienceFeeValue}`
                      : `${selectedGateway.manualConfig.convenienceFeeValue}%`
                    : 'Zero Fee'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRotateNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Rotate UPI Now</span>
              </button>
              <button
                type="button"
                onClick={() => handleResetPoolUsage()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reset Today Counters</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('routing')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Sliders size={13} />
                <span>Configure Pool &amp; Rules</span>
              </button>
            </div>
          </div>

          {/* Live VPA Pool Health Table & Route Simulator */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">UPI Pool Health &amp; Capacity</h2>
                  <p className="text-[11px] text-slate-500">
                    Real-time daily volume caps, hourly velocity windows, cooldown timers, and instant toggle controls
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
                  {(selectedGateway.manualConfig.upiPool || []).length} VPA slots
                </span>
              </div>

              {(selectedGateway.manualConfig.upiPool || []).length === 0 ? (
                <div className="p-6 text-center space-y-2 text-xs text-slate-500">
                  <div>
                    Using single primary UPI: <span className="font-mono font-bold text-slate-900">{selectedGateway.manualConfig.upiId || 'Not set'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('routing');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-800 font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>Add Pool VPAs for Load Balancing</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">VPA / Bank</th>
                        <th className="px-4 py-2.5">Amount Tier</th>
                        <th className="px-4 py-2.5">Daily Cap</th>
                        <th className="px-4 py-2.5">Hourly Velocity</th>
                        <th className="px-4 py-2.5">Health</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedGateway.manualConfig.upiPool || []).map((item) => {
                        const statusColor =
                          item.healthStatus === 'HEALTHY'
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : item.healthStatus === 'COOLING'
                            ? 'text-amber-700 bg-amber-50 border-amber-200'
                            : item.healthStatus === 'PAUSED'
                            ? 'text-slate-600 bg-slate-100 border-slate-200'
                            : 'text-rose-700 bg-rose-50 border-rose-200';
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{item.label || 'Pool VPA'}</div>
                              <div className="font-mono text-[11px] text-slate-600">{item.upiId}</div>
                              {(item.bankName || item.vpaProvider) && (
                                <div className="text-[10px] text-slate-400">
                                  {[item.bankName, item.vpaProvider].filter(Boolean).join(' • ')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                              {item.minAmount || item.maxAmount
                                ? `₹${item.minAmount || 0} – ${item.maxAmount ? `₹${item.maxAmount}` : '∞'}`
                                : 'All Amounts'}
                            </td>
                            <td className="px-4 py-3 min-w-[150px]">
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                                <span className="font-semibold text-slate-900">
                                  ₹{(item.dailyUsedAmount || 0).toLocaleString('en-IN')}
                                </span>
                                <span className="text-slate-500">
                                  / {item.dailyLimit ? `₹${item.dailyLimit.toLocaleString('en-IN')}` : '∞'}
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${
                                    (item.dailyUsagePercent || 0) >= 90
                                      ? 'bg-rose-600'
                                      : (item.dailyUsagePercent || 0) >= 65
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-600'
                                  }`}
                                  style={{ width: `${item.dailyUsagePercent || 0}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                              <span className="font-semibold text-slate-900">{item.hourlyTxCount || 0}</span>
                              <span className="text-slate-500"> / {item.hourlyTxLimit || '∞'} hr</span>
                              {item.cooldownRemainingSeconds ? (
                                <div className="text-[10px] text-amber-700">
                                  Cool: {item.cooldownRemainingSeconds}s
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${statusColor}`}>
                                {(item.healthStatus || 'HEALTHY').replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                              <button
                                type="button"
                                onClick={() => handleTogglePoolItem(item.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                              >
                                {item.isActive ? <Pause size={11} /> : <Play size={11} />}
                                <span>{item.isActive ? 'Pause' : 'Resume'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResetPoolUsage(item.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                                title="Reset daily/hourly/cooldown counters for this VPA"
                              >
                                <RotateCcw size={11} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Interactive Smart Route & Pricing Dry-Run Simulator */}
            <div className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <TrendingUp size={15} className="text-slate-700" />
                  <span>Smart Route &amp; Fee Simulator</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Dry-run which VPA wins and how convenience fee + unique paisa calculate without mutating counters
                </p>
              </div>

              <form onSubmit={handleSimulateRoute} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Test Order Amount (₹)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={simAmount}
                    onChange={(e) => setSimAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono font-semibold text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brand Filter (Optional)</label>
                  <select
                    value={simBrandId}
                    onChange={(e) => setSimBrandId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium"
                  >
                    <option value="">Any Brand</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={simulating}
                  className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {simulating ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
                  <span>Simulate Routing &amp; Pricing</span>
                </button>
              </form>

              {simResult?.resolved && (
                <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Winning VPA</span>
                    <span className="font-mono font-bold text-slate-900">{simResult.resolved.upiId}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Pool Label</span>
                    <span className="font-semibold text-slate-800">{simResult.resolved.poolLabel || 'Primary'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Exact Customer Payable</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      ₹{Number(simResult.pricing?.exactPayableAmount || 0).toFixed(2)}
                    </span>
                  </div>
                  {(simResult.pricing?.convenienceFeeAmount > 0 || simResult.pricing?.uniquePaisaOffset > 0) && (
                    <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200 tabular-nums">
                      Base ₹{simResult.pricing.baseAmount.toFixed(2)} + Fee ₹{simResult.pricing.convenienceFeeAmount.toFixed(2)} + Paisa ₹{simResult.pricing.uniquePaisaOffset.toFixed(2)}
                    </div>
                  )}
                  {Array.isArray(simResult.resolved.diagnostics?.skipped) && simResult.resolved.diagnostics.skipped.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-1">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">Skipped Pool Slots</div>
                      {simResult.resolved.diagnostics.skipped.map((s: any, idx: number) => (
                        <div key={idx} className="flex justify-between text-[11px] text-slate-600">
                          <span className="truncate">{s.label}</span>
                          <span className="text-amber-700 font-medium shrink-0">{s.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: VERIFICATION QUEUE (REVIEW + ZOOM + BULK APPROVE/REJECT)       */}
      {/* ===================================================================== */}
      {activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setQueueStatus(st);
                    loadQueue(st);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap cursor-pointer ${
                    queueStatus === st
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadQueue()}
                  placeholder="Search UTR, order, customer..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-56"
                />
              </div>
              <button
                type="button"
                onClick={() => loadQueue()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Search
              </button>
            </div>
          </div>

          {selectedIds.size > 0 && (
            <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
              <span className="font-semibold">{selectedIds.size} item(s) selected</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => handleBulkVerify('approve')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  Bulk Approve Selected
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => handleBulkVerify('reject')}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  Bulk Reject Selected
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {queueLoading ? (
              <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <RefreshCw size={16} className="animate-spin" />
                <span>Loading verification queue...</span>
              </div>
            ) : queueItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No payment proof submissions found under {queueStatus.replace('_', ' ')}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 w-8">
                        <input
                          type="checkbox"
                          checked={selectedIds.size > 0 && selectedIds.size === queueItems.length}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(new Set(queueItems.map((i) => i.linkId)));
                            } else {
                              setSelectedIds(new Set());
                            }
                          }}
                          className="rounded"
                        />
                      </th>
                      <th className="px-3 py-2.5">Customer &amp; Order</th>
                      <th className="px-3 py-2.5">Declared / Expected</th>
                      <th className="px-3 py-2.5">UTR &amp; Assigned VPA</th>
                      <th className="px-3 py-2.5">Screenshot &amp; Risk Signals</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {queueItems.map((item) => {
                      const sub = item.manualSubmission;
                      const thumb = sub?.screenshotDataUrl || sub?.screenshots?.[0]?.dataUrl;
                      const isChecked = selectedIds.has(item.linkId);
                      return (
                        <tr key={item.linkId} className="hover:bg-slate-50/60">
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const next = new Set(selectedIds);
                                if (e.target.checked) next.add(item.linkId);
                                else next.delete(item.linkId);
                                setSelectedIds(next);
                              }}
                              className="rounded"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">{item.customer.fullName}</div>
                            <div className="text-[11px] font-mono text-slate-500">{item.customer.mobile}</div>
                            <div className="text-[11px] font-mono text-slate-600">
                              {item.loanOrderNumber || item.merchantOrderNo} • {item.brand.name}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-slate-900">
                              ₹{Number(sub?.amountPaid || item.exactPayableAmount || item.remainingAmount).toFixed(2)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Due: ₹{Number(item.exactPayableAmount || item.remainingAmount).toFixed(2)}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-mono font-bold text-slate-900">{sub?.utrNumber || 'N/A'}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              To: {sub?.assignedUpiId || item.assignedUpiId || 'Primary'}
                            </div>
                            {sub?.submittedAt && (
                              <div className="text-[10px] text-slate-400">
                                {new Date(sub.submittedAt).toLocaleString('en-IN')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              {thumb ? (
                                <button
                                  type="button"
                                  onClick={() => setZoomImgSrc(thumb)}
                                  className="relative group cursor-pointer shrink-0"
                                >
                                  <img
                                    src={thumb}
                                    alt="Proof"
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                                  />
                                  <span className="absolute inset-0 bg-black/40 text-white rounded-lg opacity-0 group-hover:opacity-100 flex items-center justify-center">
                                    <ZoomIn size={13} />
                                  </span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">No image</span>
                              )}
                              <div className="flex flex-wrap gap-1">
                                {sub?.autoMatchedByBankSync && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                                    BANK AUTO
                                  </span>
                                )}
                                {item.riskFlags.duplicateUtr && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                                    DUP UTR
                                  </span>
                                )}
                                {item.riskFlags.duplicateScreenshot && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                                    DUP IMG
                                  </span>
                                )}
                                {item.riskFlags.amountMismatch && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold">
                                    AMT DIFF
                                  </span>
                                )}
                                {item.riskFlags.highAttempts && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold">
                                    {item.historyCount + 1} TRIES
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                item.status === 'REVIEW_REQUIRED'
                                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                                  : item.status === 'SUCCESS' || sub?.status === 'APPROVED'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-rose-50 border-rose-200 text-rose-700'
                              }`}
                            >
                              {item.status === 'REVIEW_REQUIRED' ? 'PENDING REVIEW' : sub?.status || item.status}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openInspector(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Eye size={12} />
                              <span>{item.status === 'REVIEW_REQUIRED' ? 'Verify' : 'Inspect'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: SMART ROUTING, VPA POOL, FEES & FRAUD GUARD                    */}
      {/* ===================================================================== */}
      {activeTab === 'routing' && selectedGateway && (
        <div className="space-y-5 text-xs">
          {/* Gateway Metadata + Strategy */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">1. Gateway Identity &amp; Routing Policy</h2>
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draftActive}
                  onChange={(e) => setDraftActive(e.target.checked)}
                  className="rounded text-slate-900"
                />
                <span>Gateway Active</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gateway Display Name</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Primary Fallback UPI ID</label>
                <input
                  type="text"
                  value={draftConfig.upiId || ''}
                  onChange={(e) => updateCfg('upiId', e.target.value)}
                  placeholder="merchant@okaxis"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pool Routing Algorithm</label>
                <select
                  value={draftConfig.upiRotationStrategy || 'round_robin'}
                  onChange={(e) =>
                    updateCfg('upiRotationStrategy', e.target.value as ManualGatewayConfig['upiRotationStrategy'])
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                >
                  <option value="smart_amount_tier">Smart Amount Tier + Load Balance</option>
                  <option value="round_robin">Round Robin (Even Sequential)</option>
                  <option value="least_used">Least Daily Volume First</option>
                  <option value="priority">Strict Priority Order</option>
                  <option value="time_random">Time-Based Random Rotation</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draftConfig.multiUpiRotationEnabled !== false}
                  onChange={(e) => updateCfg('multiUpiRotationEnabled', e.target.checked)}
                  className="rounded"
                />
                <span>Enable Multi-UPI Smart Pool Rotation</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draftConfig.lockUpiOnCheckout !== false}
                  onChange={(e) => updateCfg('lockUpiOnCheckout', e.target.checked)}
                  className="rounded"
                />
                <span>Sticky UPI Lock Per Link (Prevent VPA change on page refresh)</span>
              </label>

              {draftConfig.upiRotationStrategy === 'time_random' && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-600 font-semibold">Interval (min):</span>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={draftConfig.upiRotationIntervalMinutes ?? 10}
                    onChange={(e) => updateCfg('upiRotationIntervalMinutes', Number(e.target.value) || 10)}
                    className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 font-mono font-bold tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Multi-UPI Pool Cards */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">2. Multi-UPI Pool Slots &amp; Micro-Limits</h2>
                <p className="text-[11px] text-slate-500">
                  Set per-VPA amount brackets (e.g., VPA #1 for ₹1–₹2,000, VPA #2 for ₹2,001–₹50,000), hourly velocity, cooldown &amp; brand rules
                </p>
              </div>
              <button
                type="button"
                onClick={addPoolSlot}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus size={13} />
                <span>Add Pool VPA</span>
              </button>
            </div>

            <div className="space-y-3">
              {(draftConfig.upiPool || []).map((item, idx) => (
                <div key={item.id || idx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900">
                      Slot #{idx + 1} {item.label ? `— ${item.label}` : ''}
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={item.isActive !== false}
                          onChange={(e) => {
                            const next = [...(draftConfig.upiPool || [])];
                            next[idx] = { ...next[idx], isActive: e.target.checked };
                            updateCfg('upiPool', next);
                          }}
                          className="rounded"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => updateCfg('upiPool', (draftConfig.upiPool || []).filter((_, i) => i !== idx))}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        title="Delete slot"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Slot Label</label>
                      <input
                        type="text"
                        value={item.label || ''}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], label: e.target.value };
                          updateCfg('upiPool', next);
                        }}
                        placeholder="e.g. HDFC Primary"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">UPI ID (VPA) *</label>
                      <input
                        type="text"
                        value={item.upiId}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], upiId: e.target.value };
                          updateCfg('upiPool', next);
                        }}
                        placeholder="name@okhdfcbank"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Payee Name</label>
                      <input
                        type="text"
                        value={item.payeeName || ''}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], payeeName: e.target.value };
                          updateCfg('upiPool', next);
                        }}
                        placeholder="Merchant Name"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Bank / Provider</label>
                      <input
                        type="text"
                        value={item.bankName || ''}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], bankName: e.target.value };
                          updateCfg('upiPool', next);
                        }}
                        placeholder="HDFC / PhonePe Biz"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Min Amt (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={item.minAmount ?? 0}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], minAmount: Number(e.target.value) || 0 };
                          updateCfg('upiPool', next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Max Amt (₹, 0=∞)</label>
                      <input
                        type="number"
                        min={0}
                        value={item.maxAmount ?? 0}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], maxAmount: Number(e.target.value) || 0 };
                          updateCfg('upiPool', next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Daily Cap (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={item.dailyLimit ?? 0}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], dailyLimit: Number(e.target.value) || 0 };
                          updateCfg('upiPool', next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Hourly Cap (tx/hr)</label>
                      <input
                        type="number"
                        min={0}
                        value={item.hourlyTxLimit ?? 0}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], hourlyTxLimit: Number(e.target.value) || 0 };
                          updateCfg('upiPool', next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Cooldown (sec)</label>
                      <input
                        type="number"
                        min={0}
                        value={item.cooldownSeconds ?? 0}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], cooldownSeconds: Number(e.target.value) || 0 };
                          updateCfg('upiPool', next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Priority (1=Top)</label>
                      <input
                        type="number"
                        min={1}
                        value={item.priority ?? 100}
                        onChange={(e) => {
                          const next = [...(draftConfig.upiPool || [])];
                          next[idx] = { ...next[idx], priority: Number(e.target.value) || 100 };
                          updateCfg('upiPool', next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Per-VPA Brand Lock & Custom QR */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-500 mr-1">Restrict to Brands (none = all):</span>
                      {brands.map((b) => {
                        const selected = (item.brandIds || []).includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              const next = [...(draftConfig.upiPool || [])];
                              const curr = next[idx].brandIds || [];
                              next[idx] = {
                                ...next[idx],
                                brandIds: selected ? curr.filter((x) => x !== b.id) : [...curr, b.id],
                              };
                              updateCfg('upiPool', next);
                            }}
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                              selected
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            {b.name}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold cursor-pointer">
                        <ImagePlus size={12} />
                        <span>{item.customQrImageUrl ? 'Replace Slot QR' : 'Upload Slot QR'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleUploadQr(e.target.files?.[0], idx)}
                        />
                      </label>
                      {item.customQrImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...(draftConfig.upiPool || [])];
                            next[idx] = { ...next[idx], customQrImageUrl: '' };
                            updateCfg('upiPool', next);
                          }}
                          className="text-[11px] text-rose-600 font-semibold cursor-pointer"
                        >
                          Clear QR
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Fraud Guard + 4. Unique Paisa & Convenience Fee */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                <ShieldAlert size={15} className="text-slate-700" />
                <span>3. UTR &amp; Proof Fraud Guard Engine</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">UTR Validation Strictness</label>
                  <select
                    value={draftConfig.utrValidationMode || 'flexible_min4'}
                    onChange={(e) =>
                      updateCfg('utrValidationMode', e.target.value as ManualGatewayConfig['utrValidationMode'])
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    <option value="flexible_min4">Flexible (Min 4 characters)</option>
                    <option value="alphanumeric_min8">Alphanumeric Bank Ref (8–24 chars)</option>
                    <option value="strict_12_digit">Strict 12-Digit Numeric UPI UTR Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Max Proof Attempts / Link (0=∞)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={draftConfig.maxProofAttemptsPerLink ?? 5}
                    onChange={(e) => updateCfg('maxProofAttemptsPerLink', Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftConfig.blockDuplicateUtrPending !== false}
                    onChange={(e) => updateCfg('blockDuplicateUtrPending', e.target.checked)}
                    className="rounded mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-800">Block Duplicate Pending UTRs Across Orders</div>
                    <div className="text-[11px] text-slate-500">
                      Prevents fraudsters from submitting the same UTR across multiple unpaid links while in review.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftConfig.blockDuplicateScreenshotHash !== false}
                    onChange={(e) => updateCfg('blockDuplicateScreenshotHash', e.target.checked)}
                    className="rounded mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-800">SHA-256 Duplicate Screenshot Detection</div>
                    <div className="text-[11px] text-slate-500">
                      Automatically rejects re-uploaded payment screenshots used on any other order.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                <Sparkles size={15} className="text-slate-700" />
                <span>4. Unique Paisa Auto-Match, Fees &amp; Redirects</span>
              </h2>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900">
                    <input
                      type="checkbox"
                      checked={Boolean(draftConfig.uniquePaisaEnabled)}
                      onChange={(e) => updateCfg('uniquePaisaEnabled', e.target.checked)}
                      className="rounded"
                    />
                    <span>Unique Paisa Fingerprinting (+₹0.11–₹0.89)</span>
                  </label>
                  {draftConfig.uniquePaisaEnabled && (
                    <select
                      value={draftConfig.uniquePaisaMode || 'deterministic_link'}
                      onChange={(e) =>
                        updateCfg('uniquePaisaMode', e.target.value as ManualGatewayConfig['uniquePaisaMode'])
                      }
                      className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-semibold"
                    >
                      <option value="deterministic_link">Deterministic Per Order</option>
                      <option value="add_random">Random Per Checkout</option>
                    </select>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Converts ₹1,500 into e.g. ₹1,500.37 so incoming Bank SMS credits auto-match &amp; auto-approve the exact order instantly without manual checking!
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={Boolean(draftConfig.convenienceFeeEnabled)}
                    onChange={(e) => updateCfg('convenienceFeeEnabled', e.target.checked)}
                    className="rounded"
                  />
                  <span>Add Convenience / Processing Fee on Customer Checkout</span>
                </label>

                {draftConfig.convenienceFeeEnabled && (
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={draftConfig.convenienceFeeType || 'percent'}
                      onChange={(e) => updateCfg('convenienceFeeType', e.target.value as 'percent' | 'flat')}
                      className="px-2.5 py-1.5 rounded border border-slate-200 bg-white font-semibold"
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="flat">Flat (₹)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      value={draftConfig.convenienceFeeValue ?? 0}
                      onChange={(e) => updateCfg('convenienceFeeValue', Number(e.target.value) || 0)}
                      className="px-2.5 py-1.5 rounded border border-slate-200 bg-white font-mono tabular-nums"
                    />
                    <input
                      type="text"
                      value={draftConfig.convenienceFeeLabel || ''}
                      onChange={(e) => updateCfg('convenienceFeeLabel', e.target.value)}
                      placeholder="Fee Label"
                      className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Post-Approval Return URL (CRM / App Callback)
                  </label>
                  <input
                    type="url"
                    value={draftConfig.redirectOnApproveUrl || ''}
                    onChange={(e) => updateCfg('redirectOnApproveUrl', e.target.value)}
                    placeholder="https://crm.yourdomain.com/thank-you?token={{token}}"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Delay (sec) / Poll (sec)</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={draftConfig.redirectDelaySeconds ?? 4}
                      onChange={(e) => updateCfg('redirectDelaySeconds', Number(e.target.value) || 4)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 font-mono text-center"
                      title="Redirect Delay Seconds"
                    />
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={draftConfig.autoPollStatusSeconds ?? 4}
                      onChange={(e) => updateCfg('autoPollStatusSeconds', Number(e.target.value) || 4)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 font-mono text-center"
                      title="Review Screen Auto-Poll Seconds"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: CHECKOUT PAGE STUDIO & LIVE SIMULATOR                          */}
      {/* ===================================================================== */}
      {activeTab === 'studio' && selectedGateway && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Studio Controls */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2">
              <div className="text-[11px] font-bold text-slate-700">1-Click Ready-to-Use Templates</div>
              <div className="grid grid-cols-3 gap-1.5">
                {MANUAL_GATEWAY_PRESETS.map((preset) => {
                  const selected =
                    draftConfig.presetKey === preset.key ||
                    (preset.key === 'cashier_pro' && draftConfig.layoutStyle === 'cashier_pro');
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          ...preset.patch,
                          upiId: prev.upiId,
                          upiPool: prev.upiPool,
                          customQrImageUrl: prev.customQrImageUrl,
                          multiUpiRotationEnabled: prev.multiUpiRotationEnabled,
                        }))
                      }
                      className={`px-2 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-[10px] font-bold truncate">{preset.name.split(' (')[0]}</div>
                      <div className={`text-[9px] truncate ${selected ? 'text-slate-300' : 'text-slate-400'}`}>
                        {preset.badge}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/60 text-[11px] font-semibold">
              {[
                { id: 'layout', label: 'Layout & Theme' },
                { id: 'upi_qr', label: 'QR, Apps & Bank' },
                { id: 'text', label: 'Text & Notice' },
                { id: 'proof', label: 'Proof & Support' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStudioSubTab(s.id as StudioSubTab)}
                  className={`py-2.5 px-2 border-b-2 transition cursor-pointer whitespace-nowrap ${
                    studioSubTab === s.id
                      ? 'border-slate-900 text-slate-900 bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="p-4 space-y-4 text-xs max-h-[680px] overflow-y-auto">
              {studioSubTab === 'layout' && (
                <>
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-700">Checkout Layout Mode</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'cashier_pro', label: 'Cashier Pro' },
                        { id: 'single', label: 'Classic Single' },
                        { id: 'split', label: 'Wide Split' },
                      ].map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => updateCfg('layoutStyle', l.id as ManualGatewayConfig['layoutStyle'])}
                          className={`py-2 px-2 rounded-lg border font-semibold cursor-pointer ${
                            draftConfig.layoutStyle === l.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(draftConfig.methodTabsEnabled)}
                      onChange={(e) => updateCfg('methodTabsEnabled', e.target.checked)}
                      className="rounded"
                    />
                    <span>Show Gateway Payment Method Tabs (UPI QR / UPI ID / Bank)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={Boolean(draftConfig.directOpen)}
                      onChange={(e) => updateCfg('directOpen', e.target.checked)}
                      className="rounded"
                    />
                    <span>Open Manual Cashier Directly (Skip Brand Summary Screen)</span>
                  </label>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={draftConfig.useBrandTheme !== false}
                        onChange={(e) => updateCfg('useBrandTheme', e.target.checked)}
                        className="rounded"
                      />
                      <span>Sync Colors &amp; Branding Automatically from Active Brand</span>
                    </label>

                    {draftConfig.useBrandTheme === false && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        {[
                          { key: 'customPrimaryColor', label: 'Primary Color', def: '#0f766e' },
                          { key: 'customSecondaryColor', label: 'Secondary Color', def: '#0d9488' },
                          { key: 'customBackgroundColor', label: 'Page Background', def: '#f8fafc' },
                          { key: 'customButtonColor', label: 'Action Button', def: '#0f172a' },
                        ].map((c) => (
                          <div key={c.key} className="flex items-center justify-between border border-slate-200 rounded-lg px-2.5 py-1.5">
                            <span className="text-[11px] font-medium text-slate-700">{c.label}</span>
                            <input
                              type="color"
                              value={String((draftConfig as any)[c.key] || c.def)}
                              onChange={(e) => updateCfg(c.key as keyof ManualGatewayConfig, e.target.value as any)}
                              className="w-7 h-6 rounded cursor-pointer border-0"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Header Mode</label>
                      <select
                        value={draftConfig.headerStyle || 'centered_clock_amount'}
                        onChange={(e) => updateCfg('headerStyle', e.target.value as ManualGatewayConfig['headerStyle'])}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                      >
                        <option value="centered_clock_amount">Centered Clock &amp; Amount</option>
                        <option value="brand_gradient">Brand Banner Header</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Timer (Minutes)</label>
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={draftConfig.countdownMinutes ?? 15}
                        onChange={(e) => updateCfg('countdownMinutes', Number(e.target.value) || 15)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono"
                      />
                    </div>
                  </div>
                </>
              )}

              {studioSubTab === 'upi_qr' && (
                <>
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-700">QR Mode &amp; Placement</label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={draftConfig.qrMode}
                        onChange={(e) => updateCfg('qrMode', e.target.value as ManualGatewayConfig['qrMode'])}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                      >
                        <option value="dynamic_upi">Dynamic Amount QR</option>
                        <option value="custom_image">Uploaded QR</option>
                        <option value="both">Dual Switch (Both)</option>
                      </select>
                      <select
                        value={draftConfig.qrPlacement || 'top_card'}
                        onChange={(e) => updateCfg('qrPlacement', e.target.value as ManualGatewayConfig['qrPlacement'])}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                      >
                        <option value="top_card">Top Card Expanded</option>
                        <option value="collapsible_toggle">Toggle Button</option>
                        <option value="below_upi">Below UPI ID</option>
                        <option value="hidden">Hide QR</option>
                      </select>
                    </div>
                  </div>

                  {(draftConfig.qrMode === 'custom_image' || draftConfig.qrMode === 'both') && (
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold cursor-pointer">
                        {uploadingQr ? <RefreshCw size={12} className="animate-spin" /> : <ImagePlus size={12} />}
                        <span>Upload QR</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleUploadQr(e.target.files?.[0])}
                        />
                      </label>
                      <input
                        type="text"
                        value={draftConfig.customQrImageUrl || ''}
                        onChange={(e) => updateCfg('customQrImageUrl', e.target.value)}
                        placeholder="Custom QR image URL..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={draftConfig.showUpiApps !== false}
                          onChange={(e) => updateCfg('showUpiApps', e.target.checked)}
                          className="rounded"
                        />
                        <span>UPI App Launch Tiles</span>
                      </label>
                      <select
                        value={draftConfig.upiAppsColumns || 4}
                        onChange={(e) => updateCfg('upiAppsColumns', Number(e.target.value) as 2 | 4)}
                        className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-semibold"
                      >
                        <option value={2}>2 Large Tiles</option>
                        <option value={4}>4 Compact Tiles</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['paytm', 'phonepe', 'gpay', 'bhim', 'any_upi'] as UpiAppKey[]).map((k) => {
                        const apps = draftConfig.enabledUpiApps || ['paytm', 'phonepe', 'gpay', 'any_upi'];
                        const checked = apps.includes(k);
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() =>
                              updateCfg(
                                'enabledUpiApps',
                                checked ? apps.filter((x) => x !== k) : [...apps, k]
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              checked ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <UpiAppLogo app={k} className="w-4 h-3.5" />
                            <span>{UPI_APP_META[k].label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(draftConfig.showBankDetails)}
                        onChange={(e) => updateCfg('showBankDetails', e.target.checked)}
                        className="rounded"
                      />
                      <span>Enable IMPS / NEFT Bank Account Card</span>
                    </label>
                    {draftConfig.showBankDetails && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={draftConfig.bankHolderName || ''}
                          onChange={(e) => updateCfg('bankHolderName', e.target.value)}
                          placeholder="Account Holder Name"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                        />
                        <input
                          type="text"
                          value={draftConfig.bankName || ''}
                          onChange={(e) => updateCfg('bankName', e.target.value)}
                          placeholder="Bank Name"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                        />
                        <input
                          type="text"
                          value={draftConfig.bankAccountNumber || ''}
                          onChange={(e) => updateCfg('bankAccountNumber', e.target.value)}
                          placeholder="Account Number"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono"
                        />
                        <input
                          type="text"
                          value={draftConfig.bankIfsc || ''}
                          onChange={(e) => updateCfg('bankIfsc', e.target.value.toUpperCase())}
                          placeholder="IFSC Code"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {studioSubTab === 'text' && (
                <>
                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-bold text-slate-700">Editable Copy &amp; Placeholders</label>
                    <input
                      type="text"
                      value={draftConfig.pageTitle || ''}
                      onChange={(e) => updateCfg('pageTitle', e.target.value)}
                      placeholder="Page Heading ({{brandName}})"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 font-semibold"
                    />
                    <input
                      type="text"
                      value={draftConfig.upiSectionTitle || ''}
                      onChange={(e) => updateCfg('upiSectionTitle', e.target.value)}
                      placeholder="Transfer Section Title"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={draftConfig.upiFieldLabel || 'UPI ID'}
                        onChange={(e) => updateCfg('upiFieldLabel', e.target.value)}
                        placeholder="UPI Row Label"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                      <input
                        type="text"
                        value={draftConfig.upiCopyButtonText || 'COPY'}
                        onChange={(e) => updateCfg('upiCopyButtonText', e.target.value)}
                        placeholder="Copy Button"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold"
                      />
                    </div>
                    <input
                      type="text"
                      value={draftConfig.upiWarningText || ''}
                      onChange={(e) => updateCfg('upiWarningText', e.target.value)}
                      placeholder="UPI Warning Line (e.g. Get new UPI every time, do not save.)"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                    <input
                      type="text"
                      value={draftConfig.customNoticeBanner || ''}
                      onChange={(e) => updateCfg('customNoticeBanner', e.target.value)}
                      placeholder="Optional Top Alert Banner"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700">Instructions Lines</label>
                      <button
                        type="button"
                        onClick={() => updateCfg('instructions', [...(draftConfig.instructions || []), ''])}
                        className="text-[11px] font-bold text-slate-900 underline cursor-pointer"
                      >
                        + Add Line
                      </button>
                    </div>
                    {(draftConfig.instructions || []).map((line, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={line}
                          onChange={(e) => {
                            const next = [...(draftConfig.instructions || [])];
                            next[i] = e.target.value;
                            updateCfg('instructions', next);
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => updateCfg('instructions', (draftConfig.instructions || []).filter((_, x) => x !== i))}
                          className="p-1.5 text-rose-600 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Footer Text</label>
                    <input
                      type="text"
                      value={draftConfig.footerText || ''}
                      onChange={(e) => updateCfg('footerText', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>
                </>
              )}

              {studioSubTab === 'proof' && (
                <>
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={draftConfig.proofSectionTitle || ''}
                      onChange={(e) => updateCfg('proofSectionTitle', e.target.value)}
                      placeholder="Proof Heading (e.g. 12-digit UTR)"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 font-semibold"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={draftConfig.utrPrefixTag || ''}
                        onChange={(e) => updateCfg('utrPrefixTag', e.target.value)}
                        placeholder="Prefix (* UTR)"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold"
                      />
                      <input
                        type="text"
                        value={draftConfig.utrPlaceholder || ''}
                        onChange={(e) => updateCfg('utrPlaceholder', e.target.value)}
                        placeholder="Input placeholder"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['required', 'optional', 'hidden'] as const).map((m) => {
                        const curr = draftConfig.screenshotMode || (draftConfig.screenshotRequired === false ? 'optional' : 'required');
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              updateCfg('screenshotMode', m);
                              updateCfg('screenshotRequired', m === 'required');
                            }}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold capitalize cursor-pointer ${
                              curr === m ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {m} Screenshot
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={draftConfig.submitButtonText || ''}
                      onChange={(e) => updateCfg('submitButtonText', e.target.value)}
                      placeholder="Submit Button Text"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(draftConfig.showNeedHelpWhatsapp)}
                        onChange={(e) => updateCfg('showNeedHelpWhatsapp', e.target.checked)}
                        className="rounded"
                      />
                      <span>Show "Need Help? Chat on WhatsApp" Support CTA</span>
                    </label>
                    {draftConfig.showNeedHelpWhatsapp && (
                      <input
                        type="text"
                        value={draftConfig.helpWhatsappLabel || ''}
                        onChange={(e) => updateCfg('helpWhatsappLabel', e.target.value)}
                        placeholder="Need Help? Chat on WhatsApp"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Live Checkout Simulator */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>Live Interactive Checkout Preview</span>
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={previewScenario}
                  onChange={(e) => setPreviewScenario(e.target.value as any)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="standard_1500">₹1,500 Standard Pay</option>
                  <option value="split_4390">₹4,390 Gallery Split Demo</option>
                  <option value="under_review">Under Review Screen</option>
                  <option value="minimal_missing">Missing Optional Fields</option>
                </select>
                <select
                  value={previewBrandId}
                  onChange={(e) => setPreviewBrandId(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="p-4 bg-slate-100 max-h-[720px] overflow-y-auto">
              <ManualPaymentCheckout
                token="STUDIO-PREVIEW"
                link={studioPreviewLink}
                customer={{ name: 'Rajesh Sharma', mobile: '9876543210' }}
                brand={previewBrand}
                manualConfig={draftConfig}
                previewMode={previewScenario !== 'under_review'}
              />
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: AUTO-RECONCILE & BANK SMS / EMAIL BRIDGE                       */}
      {/* ===================================================================== */}
      {activeTab === 'reconcile' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Zap size={15} className="text-slate-700" />
                <span>Paste Bank Credit SMS / Email Batch</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Automatically extracts ₹ amounts (including Unique Paisa fingerprints like ₹1,500.37) &amp; 12-digit UTRs and marks matched Manual Gateway orders PAID!
              </p>
            </div>

            <form onSubmit={handleRunSmsSync} className="space-y-3 text-xs">
              <textarea
                rows={6}
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                placeholder={'Example SMS lines:\nRs. 1500.37 credited to A/c XX4821 via UPI Ref 428910553129 on 03-12-26.\nINR 2500.00 deposited via UTR 428910998877.'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-xs"
              />
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={smsAutoApprove}
                  onChange={(e) => setSmsAutoApprove(e.target.checked)}
                  className="rounded"
                />
                <span>Auto-Approve Exact UTR &amp; Unique Paisa Matches Immediately</span>
              </label>
              <button
                type="submit"
                disabled={runningSync || !smsText.trim()}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {runningSync ? <RefreshCw size={14} className="animate-spin" /> : <Zap size={14} />}
                <span>{runningSync ? 'Parsing & Matching...' : 'Run Auto-Reconciliation'}</span>
              </button>
            </form>

            {syncResult?.summary && (
              <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 grid grid-cols-4 gap-2 text-center font-mono text-xs tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-500">Auto-Paid</div>
                  <div className="font-bold text-emerald-700">{syncResult.summary.autoApproved}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Review Hit</div>
                  <div className="font-bold text-amber-700">{syncResult.summary.matchedReview}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Unmatched</div>
                  <div className="font-bold text-slate-700">{syncResult.summary.noMatch}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Invalid</div>
                  <div className="font-bold text-rose-700">{syncResult.summary.invalid}</div>
                </div>
              </div>
            )}

            <div className="bg-slate-50 rounded-lg border border-slate-200 p-3.5 space-y-1.5 text-[11px] text-slate-600">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <Webhook size={13} />
                <span>24x7 Automated Android SMS Forwarder Endpoint</span>
              </div>
              <div>
                POST SMS payloads to{' '}
                <code className="font-mono text-slate-900 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                  {webhookOrigin}/api/system/bank-utr-webhook
                </code>{' '}
                with <code className="font-mono">{`{ "text": "{{sms_body}}" }`}</code> and your <code className="font-mono">x-bank-sync-secret</code> header.
              </div>
            </div>
          </div>

          <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Recent Auto-Reconciliation Logs</h2>
              <span className="text-xs font-mono text-slate-500">{syncLogs.length} entries</span>
            </div>
            {syncLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No bank alert sync logs recorded yet.</div>
            ) : (
              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Outcome</th>
                      <th className="px-3 py-2">Amount / UTR</th>
                      <th className="px-3 py-2">Matched Link &amp; Details</th>
                      <th className="px-3 py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {syncLogs.slice(0, 30).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                              log.outcome === 'AUTO_APPROVED'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : log.outcome === 'MATCHED_REVIEW'
                                ? 'bg-amber-50 border-amber-200 text-amber-700'
                                : 'bg-slate-100 border-slate-200 text-slate-600'
                            }`}
                          >
                            {log.outcome}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap">
                          <div className="font-bold text-slate-900">
                            {log.extractedAmount ? `₹${log.extractedAmount.toFixed(2)}` : '—'}
                          </div>
                          <div className="text-slate-500">{log.extractedUtr || 'No UTR'}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-700">
                          {log.matchedToken && (
                            <span className="font-mono font-bold text-slate-900 mr-1.5">{log.matchedToken}</span>
                          )}
                          <span>{log.details}</span>
                        </td>
                        <td className="px-3 py-2.5 text-[10px] text-slate-400 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PROOF INSPECTOR MODAL                                                 */}
      {/* ===================================================================== */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Verify Payment Proof — {inspectItem.loanOrderNumber || inspectItem.merchantOrderNo}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {inspectItem.customer.fullName} ({inspectItem.customer.mobile}) • {inspectItem.brand.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Screenshots Gallery */}
              {(inspectItem.manualSubmission?.screenshots?.length || inspectItem.manualSubmission?.screenshotDataUrl) ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {inspectItem.manualSubmission?.screenshots && inspectItem.manualSubmission.screenshots.length > 0 ? (
                    inspectItem.manualSubmission.screenshots.map((part, idx) => (
                      <div key={idx} className="border border-slate-200 rounded-lg p-2 space-y-1.5 bg-slate-50">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>{part.label || `Part #${idx + 1}`}</span>
                          <span className="font-mono">{part.utrNumber || ''}</span>
                        </div>
                        <img
                          src={part.dataUrl}
                          alt="Split proof"
                          onClick={() => setZoomImgSrc(part.dataUrl)}
                          className="w-full h-44 object-contain bg-white rounded border border-slate-200 cursor-zoom-in"
                        />
                      </div>
                    ))
                  ) : (
                    <div className="sm:col-span-2 border border-slate-200 rounded-lg p-2 bg-slate-50">
                      <img
                        src={inspectItem.manualSubmission!.screenshotDataUrl}
                        alt="Payment screenshot"
                        onClick={() => setZoomImgSrc(inspectItem.manualSubmission!.screenshotDataUrl!)}
                        className="w-full max-h-64 object-contain bg-white rounded border border-slate-200 cursor-zoom-in"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-center">
                  No screenshot image attached to this submission.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Verified UTR Number</label>
                  <input
                    type="text"
                    value={verifyUtr}
                    onChange={(e) => setVerifyUtr(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Approved Amount (₹) — Remaining Due: ₹{inspectItem.remainingAmount.toFixed(2)}
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    value={verifyAmount}
                    onChange={(e) => setVerifyAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Admin Verification / Rejection Note</label>
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="Optional remark or rejection reason for customer..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
            </div>

            {inspectItem.status === 'REVIEW_REQUIRED' && (
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => handleVerifySingle('reject')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                >
                  <XCircle size={14} />
                  <span>Reject &amp; Ask Re-upload</span>
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => handleVerifySingle('approve')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  <span>Approve &amp; Settle Payment</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {zoomImgSrc && (
        <div
          onClick={() => setZoomImgSrc(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img src={zoomImgSrc} alt="Zoomed proof" className="max-w-full max-h-[92vh] rounded-xl object-contain" />
        </div>
      )}

      {/* Create New Manual Gateway Modal */}
      {createModalOpen && (
        <ManualGatewayCustomizerModal
          account={null}
          onClose={() => setCreateModalOpen(false)}
          onSaved={() => {
            setCreateModalOpen(false);
            loadOverview();
          }}
        />
      )}
    </div>
  );
};
