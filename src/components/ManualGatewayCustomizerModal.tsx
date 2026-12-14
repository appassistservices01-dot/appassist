import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  FileCheck2,
  ImagePlus,
  Layout,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { api } from '../services/api.js';
import {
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
import { ManualPaymentCheckout } from './ManualPaymentCheckout.js';
import { UPI_APP_META, UpiAppKey, UpiAppLogo } from './UpiAppLogos.js';

interface ManualGatewayCustomizerModalProps {
  account: GatewayAccount | null; // null when creating a new Manual Gateway
  onClose: () => void;
  onSaved: () => void;
}

type TabKey = 'upi' | 'theme' | 'copy' | 'proof';

export const ManualGatewayCustomizerModal: React.FC<ManualGatewayCustomizerModalProps> = ({
  account,
  onClose,
  onSaved,
}) => {
  const isNew = !account;
  const [activeTab, setActiveTab] = useState<TabKey>('upi');
  const [name, setName] = useState(account?.name || 'Manual UPI / QR Gateway');
  const [isActive, setIsActive] = useState(account?.isActive ?? true);

  const [config, setConfig] = useState<ManualGatewayConfig>({
    ...DEFAULT_MANUAL_GATEWAY_CONFIG,
    ...(account?.extraConfig?.manualConfig || {}),
  });

  const [brands, setBrands] = useState<Brand[]>([]);
  const [previewBrandId, setPreviewBrandId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMobilePreview, setShowMobilePreview] = useState(false);
  const [previewScenario, setPreviewScenario] = useState<'split_4390' | 'standard_1500' | 'minimal_missing'>('split_4390');

  useEffect(() => {
    api
      .getBrands()
      .then((res) => {
        if (res.success && Array.isArray(res.brands)) {
          setBrands(res.brands);
          if (res.brands.length > 0) {
            setPreviewBrandId(res.brands[0].id);
          }
        }
      })
      .catch(() => {});
  }, []);

  const updateField = <K extends keyof ManualGatewayConfig>(key: K, value: ManualGatewayConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleQrImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingQr(true);
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 900, 0.85);
      updateField('customQrImageUrl', dataUrl);
      if (config.qrMode === 'dynamic_upi') {
        updateField('qrMode', 'both');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to process QR image.');
    } finally {
      setUploadingQr(false);
    }
  };

  const handleSave = async () => {
    setError(null);
    if (!name.trim()) {
      setError('Gateway account display name is required.');
      return;
    }

    const hasPoolUpi = Boolean(
      config.multiUpiRotationEnabled &&
      Array.isArray(config.upiPool) &&
      config.upiPool.some((p) => p.isActive !== false && Boolean(p.upiId?.trim()))
    );
    const hasDestination =
      Boolean(config.upiId?.trim()) ||
      Boolean(config.customQrImageUrl?.trim()) ||
      hasPoolUpi ||
      Boolean(config.showBankDetails && config.bankAccountNumber?.trim());

    if (!hasDestination) {
      setError('Please enter a UPI ID, add an active Pool UPI, upload a Custom QR Image, or configure Bank Details.');
      setActiveTab('upi');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        adapter: 'manual',
        mchId: config.upiId?.trim() || config.upiPool?.find((p) => p.isActive && p.upiId?.trim())?.upiId.trim() || 'MANUAL_UPI',
        isActive,
        extraConfig: {
          ...(account?.extraConfig || {}),
          manualConfig: {
            ...config,
            upiId: config.upiId.trim(),
          },
        },
      };

      if (isNew) {
        await api.createGatewayAccount(payload);
      } else {
        await api.updateGatewayAccount(account.id, payload);
      }

      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save manual gateway settings.');
    } finally {
      setSaving(false);
    }
  };

  const previewBrand = brands.find((b) => b.id === previewBrandId) || {
    name: 'Samvit',
    slug: 'samvit',
    logoUrl: '',
    primaryColor: '#0f766e',
    secondaryColor: '#0d9488',
    backgroundColor: '#f0fdfa',
    buttonColor: '#0f766e',
    supportEmail: 'support@samvit.com',
    supportPhone: '+91 800-444-2200',
  };

  const isMinimalPreview = previewScenario === 'minimal_missing';
  const previewAmountValue = previewScenario === 'standard_1500' ? 1500 : 4390;

  const previewLink = {
    token: 'PAY8F72K9',
    amount: previewAmountValue,
    amountFormatted: previewAmountValue.toFixed(2),
    currency: 'INR',
    merchantOrderNo: 'ORD-171800101-SAMVIT',
    loanOrderNumber: isMinimalPreview ? undefined : '6307137',
    repaymentDate: isMinimalPreview ? undefined : '25/11/2026',
    panNumber: isMinimalPreview ? undefined : 'ABCDE1234F',
    bankAccount: isMinimalPreview ? undefined : 'HDFC **** 4821',
    executiveName: isMinimalPreview ? undefined : 'Vikram Mehta',
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 72 * 3600000).toISOString(),
  };

  const previewCustomer = {
    name: 'Rajesh Sharma',
    mobile: '9876543210',
    email: 'rajesh@example.com',
    panNumber: isMinimalPreview ? undefined : 'ABCDE1234F',
    bankAccount: isMinimalPreview ? undefined : 'HDFC **** 4821',
    executiveName: isMinimalPreview ? undefined : 'Vikram Mehta',
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
              <QrCode size={18} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                {isNew ? 'Create Manual UPI / QR Gateway' : `Customize: ${account.name}`}
              </h2>
              <p className="text-[11px] text-slate-500">
                100% customizable QR, UPI ID, brand data fields, colors, instructions, and proof verification
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobilePreview(!showMobilePreview)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Eye size={14} />
              <span>{showMobilePreview ? 'Edit Settings' : 'Live Preview'}</span>
            </button>

            <button
              type="button"
              onClick={() => setConfig({ ...DEFAULT_MANUAL_GATEWAY_CONFIG })}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer"
              title="Reset text & theme to recommended defaults"
            >
              <RotateCcw size={13} />
              <span>Reset Defaults</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-70"
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? 'Saving...' : isNew ? 'Create Manual Gateway' : 'Save Changes'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {error && (
          <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
            <AlertTriangle size={15} className="text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Body: Left Editor + Right Live Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT SETTINGS PANE */}
          <div
            className={`lg:col-span-5 border-r border-slate-200 flex flex-col min-h-0 bg-white ${
              showMobilePreview ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Ready-to-Use Manual Checkout Presets Bar */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/90 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <Sparkles size={12} className="text-teal-600" />
                  <span>Ready-to-Use Page Templates</span>
                </span>
                <span className="text-[10px] text-slate-500">Keeps your UPI ID &amp; QR intact</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MANUAL_GATEWAY_PRESETS.map((preset) => {
                  const selected =
                    config.presetKey === preset.key ||
                    (preset.key === 'cashier_pro' && config.layoutStyle === 'cashier_pro');
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          ...preset.patch,
                          upiId: prev.upiId,
                          upiPool: prev.upiPool,
                          customQrImageUrl: prev.customQrImageUrl,
                          multiUpiRotationEnabled: prev.multiUpiRotationEnabled,
                        }))
                      }
                      className={`px-2 py-1.5 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-teal-600 text-white border-teal-600 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-[10px] font-extrabold truncate">{preset.name.split(' (')[0]}</div>
                      <div
                        className={`text-[9px] font-bold truncate ${
                          selected ? 'text-teal-100' : 'text-slate-400'
                        }`}
                      >
                        {preset.badge}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sub-navigation Tabs */}
            <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold">
              {[
                { id: 'upi', label: 'UPI & QR', icon: QrCode },
                { id: 'theme', label: 'Brand & UI', icon: Palette },
                { id: 'copy', label: 'Text & Info', icon: Type },
                { id: 'proof', label: 'Proof & Flow', icon: FileCheck2 },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as TabKey)}
                    className={`py-2.5 px-2 flex flex-col sm:flex-row items-center justify-center gap-1.5 border-b-2 transition cursor-pointer ${
                      active
                        ? 'border-teal-600 text-teal-700 bg-white'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Scrollable Form Fields */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {activeTab === 'upi' && (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800">Gateway Display Name *</label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">Gateway Active</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Manual UPI / QR Gateway"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-teal-500"
                    />
                  </div>

                  {/* UPI Details */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <QrCode size={14} className="text-teal-600" />
                      <span>UPI ID &amp; QR Code Settings</span>
                    </h4>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Merchant UPI ID (VPA) *
                      </label>
                      <input
                        type="text"
                        value={config.upiId}
                        onChange={(e) => updateField('upiId', e.target.value)}
                        placeholder="e.g. yourbusiness@okaxis"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs focus:outline-teal-500"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.useBrandNameAsPayee !== false}
                          onChange={(e) => updateField('useBrandNameAsPayee', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">
                          Auto-fetch Payee Name from Bound Brand (e.g. {previewBrand.name})
                        </span>
                      </label>

                      {config.useBrandNameAsPayee === false && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Custom Payee Display Name
                          </label>
                          <input
                            type="text"
                            value={config.upiPayeeName || ''}
                            onChange={(e) => updateField('upiPayeeName', e.target.value)}
                            placeholder="e.g. AppAssistServices"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                        QR Code Generation Mode
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'dynamic_upi', label: 'Dynamic Amount QR' },
                          { id: 'custom_image', label: 'Uploaded QR' },
                          { id: 'both', label: 'Show Both' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => updateField('qrMode', m.id as ManualGatewayConfig['qrMode'])}
                            className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                              config.qrMode === m.id
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(config.qrMode === 'custom_image' || config.qrMode === 'both') && (
                      <div className="space-y-3 pt-1">
                        <div className="space-y-2">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Custom Merchant QR Image (Upload or Image URL)
                          </label>
                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                              {uploadingQr ? <RefreshCw size={13} className="animate-spin" /> : <ImagePlus size={13} />}
                              <span>{uploadingQr ? 'Processing...' : 'Upload QR'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleQrImageUpload(e.target.files?.[0])}
                              />
                            </label>
                            <input
                              type="text"
                              value={config.customQrImageUrl || ''}
                              onChange={(e) => updateField('customQrImageUrl', e.target.value)}
                              placeholder="Or paste QR image URL..."
                              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-teal-500"
                            />
                            {config.customQrImageUrl && (
                              <button
                                type="button"
                                onClick={() => updateField('customQrImageUrl', '')}
                                className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Clear QR image"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* UPI Gallery QR Split Rules (₹2,000 Limit) */}
                        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h5 className="font-bold text-amber-950 text-xs">
                                UPI Gallery QR Split Rules (₹2,000 Limit)
                              </h5>
                              <p className="text-[11px] text-amber-800/90 mt-0.5">
                                Applies only to Uploaded QR. Dynamic custom-amount QR stays untouched. Turning OFF disables split uploads.
                              </p>
                            </div>
                            <label className="flex items-center gap-1.5 cursor-pointer shrink-0 pt-0.5">
                              <input
                                type="checkbox"
                                checked={config.galleryQrLimitEnabled !== false}
                                onChange={(e) => updateField('galleryQrLimitEnabled', e.target.checked)}
                                className="rounded text-amber-600"
                              />
                              <span className="text-[11px] font-bold text-amber-950">
                                {config.galleryQrLimitEnabled !== false ? 'Enabled' : 'Disabled'}
                              </span>
                            </label>
                          </div>

                          {config.galleryQrLimitEnabled !== false && (
                            <div className="space-y-2.5 pt-2 border-t border-amber-200/80">
                              <div className="flex items-center justify-between gap-3">
                                <label className="text-[11px] font-semibold text-amber-950">
                                  Gallery QR Max Limit per Transfer (₹)
                                </label>
                                <input
                                  type="number"
                                  min={100}
                                  max={100000}
                                  value={config.galleryQrMaxPerTx ?? 2000}
                                  onChange={(e) =>
                                    updateField('galleryQrMaxPerTx', Math.max(100, Number(e.target.value) || 2000))
                                  }
                                  className="w-28 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono text-xs font-bold text-slate-900 text-right focus:outline-amber-500"
                                />
                              </div>

                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={config.galleryQrAllowSingleUpiPay !== false}
                                  onChange={(e) => updateField('galleryQrAllowSingleUpiPay', e.target.checked)}
                                  className="rounded text-amber-600"
                                />
                                <span className="text-[11px] font-semibold text-amber-950">
                                  Keep 1-Transfer UPI ID Option Available Above Limit
                                </span>
                              </label>

                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={config.galleryQrRequireAllScreenshots !== false}
                                  onChange={(e) => updateField('galleryQrRequireAllScreenshots', e.target.checked)}
                                  className="rounded text-amber-600"
                                />
                                <span className="text-[11px] font-semibold text-amber-950">
                                  Require All Split Screenshots (e.g. 3 files for ₹4,390)
                                </span>
                              </label>

                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-semibold text-amber-950">
                                    UPI Guideline Notice Text
                                  </label>
                                  <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                                    {['{{limit}}', '{{amount}}', '{{split.count}}', '{{split.plan}}'].map((v) => (
                                      <button
                                        key={v}
                                        type="button"
                                        onClick={() =>
                                          updateField(
                                            'galleryQrNoticeText',
                                            `${config.galleryQrNoticeText || ''}${config.galleryQrNoticeText ? ' ' : ''}${v}`
                                          )
                                        }
                                        className="px-1.5 py-0.5 rounded bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
                                        title={`Insert ${v}`}
                                      >
                                        {v}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <textarea
                                  rows={2}
                                  value={config.galleryQrNoticeText || ''}
                                  onChange={(e) => updateField('galleryQrNoticeText', e.target.value)}
                                  placeholder="Explain UPI gallery ₹2,000 limit and split upload instructions..."
                                  className="w-full px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-[11px] focus:outline-amber-500"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* QR Placement Mode */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-200">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          QR Display Placement on Page
                        </label>
                        <select
                          value={config.qrPlacement || 'top_card'}
                          onChange={(e) =>
                            updateField('qrPlacement', e.target.value as ManualGatewayConfig['qrPlacement'])
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="top_card">Always Expanded (Top Card)</option>
                          <option value="collapsible_toggle">Hidden Behind Toggle Button</option>
                          <option value="below_upi">Below UPI ID Box</option>
                          <option value="hidden">Hide QR Code Completely</option>
                        </select>
                      </div>
                      {config.qrPlacement === 'collapsible_toggle' && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            QR Reveal Button Text
                          </label>
                          <input
                            type="text"
                            value={config.qrToggleButtonText || 'Show Scan QR Code'}
                            onChange={(e) => updateField('qrToggleButtonText', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                          />
                        </div>
                      )}
                    </div>

                    {/* Manual Transfer Card Badge, Field Labels & Warning */}
                    <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-800">
                          UPI Copy Box, Badge &amp; Warning Line
                        </span>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(config.showRecommendedBadge)}
                            onChange={(e) => updateField('showRecommendedBadge', e.target.checked)}
                            className="rounded text-teal-600"
                          />
                          <span className="text-[11px] font-semibold text-rose-600">Recommended Pill</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={config.upiFieldLabel || 'UPI ID'}
                          onChange={(e) => updateField('upiFieldLabel', e.target.value)}
                          placeholder="Row Label (UPI ID)"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                        <input
                          type="text"
                          value={config.upiCopyButtonText || 'COPY'}
                          onChange={(e) => updateField('upiCopyButtonText', e.target.value)}
                          placeholder="Copy Button (COPY)"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold"
                        />
                        {config.showRecommendedBadge && (
                          <input
                            type="text"
                            value={config.recommendedBadgeText || 'Recommended'}
                            onChange={(e) => updateField('recommendedBadgeText', e.target.value)}
                            placeholder="Badge Text"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        )}
                      </div>

                      <input
                        type="text"
                        value={config.upiWarningText || ''}
                        onChange={(e) => updateField('upiWarningText', e.target.value)}
                        placeholder="Optional warning under UPI box (e.g. Get new UPI every time, do not save.)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>

                    {/* UPI App Quick Tiles */}
                    <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.showUpiApps !== false}
                          onChange={(e) => updateField('showUpiApps', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-bold text-slate-800">
                          Show Quick UPI App Launch Tiles
                        </span>
                      </label>

                      {config.showUpiApps !== false && (
                        <div className="space-y-2.5 pt-1 border-t border-slate-100">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                                UPI Apps Card Title
                              </label>
                              <input
                                type="text"
                                value={config.upiAppsTitle || ''}
                                onChange={(e) => updateField('upiAppsTitle', e.target.value)}
                                placeholder="Pay via UPI App"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                                Tile Grid Columns
                              </label>
                              <select
                                value={config.upiAppsColumns || 4}
                                onChange={(e) => updateField('upiAppsColumns', Number(e.target.value) as 2 | 4)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                              >
                                <option value={2}>2 Large Logo Tiles (Recording Style)</option>
                                <option value={4}>4 Compact Grid Tiles</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                              Visible UPI Apps
                            </label>
                            <div className="flex flex-wrap gap-2">
                              {(['paytm', 'phonepe', 'gpay', 'bhim', 'any_upi'] as UpiAppKey[]).map((appKey) => {
                                const enabledApps = config.enabledUpiApps || ['paytm', 'phonepe', 'gpay', 'any_upi'];
                                const checked = enabledApps.includes(appKey);
                                return (
                                  <label
                                    key={appKey}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                      checked
                                        ? 'border-teal-600 bg-teal-50/60 text-slate-900'
                                        : 'border-slate-200 bg-slate-50 text-slate-500'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        const next = e.target.checked
                                          ? Array.from(new Set([...enabledApps, appKey]))
                                          : enabledApps.filter((a) => a !== appKey);
                                        updateField('enabledUpiApps', next);
                                      }}
                                      className="rounded text-teal-600"
                                    />
                                    <UpiAppLogo app={appKey} className="w-5 h-4 shrink-0" />
                                    <span>{UPI_APP_META[appKey].label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Multi-UPI Pool Rotation & Daily Limits */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900">Multi-UPI Rotation &amp; Daily Limit Pool</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Distribute manual collections across multiple UPI IDs with automatic daily caps.
                        </p>
                      </div>
                      <label className="flex items-center gap-1.5 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={Boolean(config.multiUpiRotationEnabled)}
                          onChange={(e) => updateField('multiUpiRotationEnabled', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-bold text-slate-800">
                          {config.multiUpiRotationEnabled ? 'ON' : 'OFF'}
                        </span>
                      </label>
                    </div>

                    {config.multiUpiRotationEnabled && (
                      <div className="space-y-3 pt-2 border-t border-slate-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Rotation Strategy
                            </label>
                            <select
                              value={config.upiRotationStrategy || 'round_robin'}
                              onChange={(e) =>
                                updateField(
                                  'upiRotationStrategy',
                                  e.target.value as ManualGatewayConfig['upiRotationStrategy']
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                            >
                              <option value="smart_amount_tier">Smart Amount Tier + Load Balance</option>
                              <option value="time_random">Time-Based Random Rotation (Every X Mins)</option>
                              <option value="round_robin">Round Robin (Even Sequential)</option>
                              <option value="least_used">Least Daily Volume First</option>
                              <option value="priority">Strict Priority Order</option>
                            </select>
                          </div>

                          {config.upiRotationStrategy === 'time_random' && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Random Rotate Interval (Minutes)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  max={1440}
                                  value={config.upiRotationIntervalMinutes ?? 10}
                                  onChange={(e) =>
                                    updateField(
                                      'upiRotationIntervalMinutes',
                                      Math.max(1, Math.min(1440, Number(e.target.value) || 10))
                                    )
                                  }
                                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs font-bold tabular-nums"
                                />
                                {[5, 10, 15, 30, 60].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => updateField('upiRotationIntervalMinutes', m)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                      (config.upiRotationIntervalMinutes ?? 10) === m
                                        ? 'bg-teal-600 text-white border-teal-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {m}m
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {account?.id && (config.upiPool || []).length > 1 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-[11px]">
                            <div className="text-slate-600">
                              Active Slot:{' '}
                              <span className="font-mono font-bold text-slate-900">
                                {(config.upiPool || []).find((p) => p.id === account.extraConfig?.currentActivePoolItemId)
                                  ?.upiId || 'Auto-selected on visit'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await api.rotateGatewayUpi(account.id);
                                  if (res.success && res.activeUpi) {
                                    onSaved();
                                  }
                                } catch {
                                  // ignore
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 cursor-pointer"
                            >
                              <RefreshCw size={11} />
                              <span>Rotate UPI Now</span>
                            </button>
                          </div>
                        )}

                        <div className="space-y-2.5">
                          {(config.upiPool || []).map((item: MultiUpiPoolItem, idx: number) => (
                            <div
                              key={item.id || idx}
                              className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-800">
                                  Pool UPI #{idx + 1}
                                  {item.label ? ` — ${item.label}` : ''}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                                    Used today: ₹{Number(item.dailyUsedAmount || 0).toLocaleString('en-IN')}
                                  </span>
                                  <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={item.isActive !== false}
                                      onChange={(e) => {
                                        const next = [...(config.upiPool || [])];
                                        next[idx] = { ...next[idx], isActive: e.target.checked };
                                        updateField('upiPool', next);
                                      }}
                                      className="rounded text-teal-600"
                                    />
                                    <span>Active</span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = (config.upiPool || []).filter((_, i) => i !== idx);
                                      updateField('upiPool', next);
                                    }}
                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                    title="Remove UPI from pool"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={item.label || ''}
                                  onChange={(e) => {
                                    const next = [...(config.upiPool || [])];
                                    next[idx] = { ...next[idx], label: e.target.value };
                                    updateField('upiPool', next);
                                  }}
                                  placeholder="Account Tag (e.g. Axis Primary)"
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                />
                                <input
                                  type="text"
                                  value={item.upiId}
                                  onChange={(e) => {
                                    const next = [...(config.upiPool || [])];
                                    next[idx] = { ...next[idx], upiId: e.target.value };
                                    updateField('upiPool', next);
                                  }}
                                  placeholder="merchant2@okaxis"
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs"
                                />
                                <input
                                  type="text"
                                  value={item.payeeName || ''}
                                  onChange={(e) => {
                                    const next = [...(config.upiPool || [])];
                                    next[idx] = { ...next[idx], payeeName: e.target.value };
                                    updateField('upiPool', next);
                                  }}
                                  placeholder="Payee Name (Optional)"
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={item.dailyLimit}
                                  onChange={(e) => {
                                    const next = [...(config.upiPool || [])];
                                    next[idx] = { ...next[idx], dailyLimit: Math.max(0, Number(e.target.value) || 0) };
                                    updateField('upiPool', next);
                                  }}
                                  placeholder="Daily Cap ₹ (0 = Unlimited)"
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs tabular-nums"
                                />
                              </div>

                              {/* Per-UPI QR Mode + Upload Custom QR */}
                              <div className="pt-1.5 border-t border-slate-100 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-slate-600">QR Mode for This UPI</span>
                                  <select
                                    value={item.qrMode || 'inherit'}
                                    onChange={(e) => {
                                      const next = [...(config.upiPool || [])];
                                      next[idx] = {
                                        ...next[idx],
                                        qrMode: e.target.value as MultiUpiPoolItem['qrMode'],
                                      };
                                      updateField('upiPool', next);
                                    }}
                                    className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold"
                                  >
                                    <option value="inherit">Use Gateway Default QR Mode</option>
                                    <option value="dynamic_upi">Auto Dynamic QR Only</option>
                                    <option value="custom_image">Uploaded Custom QR Only</option>
                                    <option value="both">Both (Dynamic + Uploaded QR)</option>
                                  </select>
                                </div>

                                <div className="flex items-center gap-2">
                                  <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0">
                                    <ImagePlus size={12} />
                                    <span>Upload QR</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        if (!f) return;
                                        try {
                                          const url = await compressImageToDataUrl(f, 900, 0.85);
                                          const next = [...(config.upiPool || [])];
                                          next[idx] = {
                                            ...next[idx],
                                            customQrImageUrl: url,
                                            qrMode:
                                              !next[idx].qrMode || next[idx].qrMode === 'inherit'
                                                ? 'both'
                                                : next[idx].qrMode,
                                          };
                                          updateField('upiPool', next);
                                        } catch {
                                          // ignore
                                        }
                                      }}
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={item.customQrImageUrl || ''}
                                    onChange={(e) => {
                                      const next = [...(config.upiPool || [])];
                                      next[idx] = { ...next[idx], customQrImageUrl: e.target.value };
                                      updateField('upiPool', next);
                                    }}
                                    placeholder="Or paste QR image URL for this UPI..."
                                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-mono"
                                  />
                                  {item.customQrImageUrl && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = [...(config.upiPool || [])];
                                        next[idx] = { ...next[idx], customQrImageUrl: '' };
                                        updateField('upiPool', next);
                                      }}
                                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                      title="Remove custom QR"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const next: MultiUpiPoolItem[] = [
                              ...(config.upiPool || []),
                              {
                                id: `upi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                                label: `UPI #${(config.upiPool || []).length + 1}`,
                                upiId: '',
                                payeeName: '',
                                qrMode: 'inherit',
                                dailyLimit: 50000,
                                dailyUsedAmount: 0,
                                isActive: true,
                              },
                            ];
                            updateField('upiPool', next);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-teal-700 font-bold text-xs cursor-pointer"
                        >
                          <Plus size={13} />
                          <span>Add UPI ID to Pool</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Checkout Open Mode */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h4 className="font-bold text-slate-900">Checkout Flow Behavior</h4>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(config.directOpen)}
                        onChange={(e) => updateField('directOpen', e.target.checked)}
                        className="rounded text-teal-600 mt-0.5"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">
                          Open Manual QR &amp; Proof Page Immediately on Link Visit
                        </div>
                        <p className="text-[11px] text-slate-500">
                          When unchecked, customers see your Brand KYC Summary first and open this QR page on clicking
                          &quot;PAY NOW&quot;.
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Optional Bank Details */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Building2 size={14} className="text-teal-600" />
                        <span>Enable Bank Transfer (IMPS / NEFT)</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(config.showBankDetails)}
                        onChange={(e) => updateField('showBankDetails', e.target.checked)}
                        className="rounded text-teal-600"
                      />
                    </label>

                    {config.showBankDetails && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <input
                          type="text"
                          value={config.bankHolderName || ''}
                          onChange={(e) => updateField('bankHolderName', e.target.value)}
                          placeholder="Account Holder Name"
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                        <input
                          type="text"
                          value={config.bankName || ''}
                          onChange={(e) => updateField('bankName', e.target.value)}
                          placeholder="Bank Name"
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                        <input
                          type="text"
                          value={config.bankAccountNumber || ''}
                          onChange={(e) => updateField('bankAccountNumber', e.target.value)}
                          placeholder="Account Number"
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                        />
                        <input
                          type="text"
                          value={config.bankIfsc || ''}
                          onChange={(e) => updateField('bankIfsc', e.target.value.toUpperCase())}
                          placeholder="IFSC Code"
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'theme' && (
                <>
                  {/* Layout Preset */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Layout size={14} className="text-teal-600" />
                      <span>Page Layout &amp; Theme Source</span>
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[
                        { id: 'cashier_pro', label: 'Cashier Pro (Recording)' },
                        { id: 'split', label: 'Split Two-Column' },
                        { id: 'centered', label: 'Centered Single Card' },
                      ].map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() =>
                            updateField('layoutStyle', l.id as ManualGatewayConfig['layoutStyle'])
                          }
                          className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                            config.layoutStyle === l.id
                              ? 'bg-teal-600 border-teal-600 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Top Header Style
                        </label>
                        <select
                          value={config.headerStyle || 'brand_banner'}
                          onChange={(e) =>
                            updateField('headerStyle', e.target.value as ManualGatewayConfig['headerStyle'])
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="centered_clock_amount">Centered Clock + Big Amount</option>
                          <option value="brand_banner">Full Branded Gradient Banner</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Timer Format
                        </label>
                        <select
                          value={config.timerFormat || 'compact'}
                          onChange={(e) =>
                            updateField('timerFormat', e.target.value as ManualGatewayConfig['timerFormat'])
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="spaced">Spaced (9 : 57)</option>
                          <option value="compact">Compact (09:57)</option>
                        </select>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={config.useBrandTheme !== false}
                        onChange={(e) => updateField('useBrandTheme', e.target.checked)}
                        className="rounded text-teal-600"
                      />
                      <span className="font-semibold text-slate-800">
                        Automatically Sync Colors from Payment Link&apos;s Bound Brand
                      </span>
                    </label>

                    {config.useBrandTheme === false && (
                      <div className="grid grid-cols-2 gap-3 pt-2">
                        {[
                          { key: 'customPrimaryColor', label: 'Primary Color' },
                          { key: 'customSecondaryColor', label: 'Secondary Color' },
                          { key: 'customBackgroundColor', label: 'Page Background' },
                          { key: 'customButtonColor', label: 'Button Color' },
                        ].map((c) => (
                          <div key={c.key}>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">{c.label}</label>
                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2 py-1.5">
                              <input
                                type="color"
                                value={(config[c.key as keyof ManualGatewayConfig] as string) || '#0f766e'}
                                onChange={(e) => updateField(c.key as keyof ManualGatewayConfig, e.target.value)}
                                className="w-6 h-6 rounded cursor-pointer border-0"
                              />
                              <input
                                type="text"
                                value={(config[c.key as keyof ManualGatewayConfig] as string) || '#0f766e'}
                                onChange={(e) => updateField(c.key as keyof ManualGatewayConfig, e.target.value)}
                                className="w-full font-mono text-[11px] text-slate-700 outline-hidden"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Brand & PaymentLink Data Visibility Toggles */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <div>
                      <h4 className="font-bold text-slate-900">Dynamic Brand &amp; Link Fields to Display</h4>
                      <p className="text-[11px] text-slate-500">
                        Choose which fields can appear. If a field (like PAN or Bank A/C) was left empty on the link, its row is automatically hidden.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { key: 'showBrandLogo', label: 'Brand Logo' },
                        { key: 'showBrandName', label: 'Brand Name' },
                        { key: 'showAmount', label: 'Payable Amount' },
                        { key: 'showCustomerName', label: 'Customer Name' },
                        { key: 'showCustomerMobile', label: 'Customer Mobile' },
                        { key: 'showLoanOrderNumber', label: 'Loan Order Number' },
                        { key: 'showOrderNumber', label: 'Payment Ref Order' },
                        { key: 'showRepaymentDate', label: 'Repayment / Due Date' },
                        { key: 'showPanNumber', label: 'PAN Number' },
                        { key: 'showCustomerBankAccount', label: 'Customer Bank A/C' },
                        { key: 'showExecutiveName', label: 'Executive Name' },
                        { key: 'showBrandSupport', label: 'Brand Support Contact' },
                      ].map((item) => (
                        <label
                          key={item.key}
                          className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={config[item.key as keyof ManualGatewayConfig] !== false}
                            onChange={(e) => updateField(item.key as keyof ManualGatewayConfig, e.target.checked)}
                            className="rounded text-teal-600"
                          />
                          <span className="text-xs font-medium text-slate-800">{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Countdown Settings */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="font-bold text-slate-900">Show Session Countdown Timer</span>
                      <input
                        type="checkbox"
                        checked={config.countdownEnabled !== false}
                        onChange={(e) => updateField('countdownEnabled', e.target.checked)}
                        className="rounded text-teal-600"
                      />
                    </label>
                    {config.countdownEnabled !== false && (
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-semibold text-slate-600">Duration (Minutes):</label>
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={config.countdownMinutes || 15}
                          onChange={(e) => updateField('countdownMinutes', Math.max(1, Number(e.target.value) || 15))}
                          className="w-24 px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono text-xs"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'copy' && (
                <>
                  <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 space-y-1.5">
                    <div className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5">
                      <Sparkles size={13} />
                      <span>Dynamic Variables Supported Everywhere:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                      {[
                        '{{brand.name}}',
                        '{{amount}}',
                        '{{customer.name}}',
                        '{{order.no}}',
                        '{{loan.no}}',
                        '{{limit}}',
                        '{{split.count}}',
                        '{{split.plan}}',
                      ].map((v) => (
                        <span key={v} className="bg-white border border-teal-200 text-teal-800 px-2 py-0.5 rounded-md">
                          {v}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Header Page Title</label>
                      <input
                        type="text"
                        value={config.pageTitle || ''}
                        onChange={(e) => updateField('pageTitle', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Header Subtitle</label>
                      <textarea
                        rows={2}
                        value={config.pageSubtitle || ''}
                        onChange={(e) => updateField('pageSubtitle', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">QR Section Heading</label>
                        <input
                          type="text"
                          value={config.qrSectionTitle || ''}
                          onChange={(e) => updateField('qrSectionTitle', e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">UPI ID Heading</label>
                        <input
                          type="text"
                          value={config.upiSectionTitle || ''}
                          onChange={(e) => updateField('upiSectionTitle', e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Optional Alert / Notice Banner (leave empty to hide)
                      </label>
                      <input
                        type="text"
                        value={config.customNoticeBanner || ''}
                        onChange={(e) => updateField('customNoticeBanner', e.target.value)}
                        placeholder="e.g. Pay exact ₹{{amount}} only. Do not pay via credit card."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>

                    <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-bold text-slate-800">Guidelines &amp; Instructions</label>
                        <div className="flex items-center gap-2">
                          <select
                            value={config.instructionsStyle || 'numbered_badge'}
                            onChange={(e) =>
                              updateField(
                                'instructionsStyle',
                                e.target.value as ManualGatewayConfig['instructionsStyle']
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold"
                          >
                            <option value="numbered_badge">Numbered Badges</option>
                            <option value="red_bold_text">Red Bold Lines</option>
                            <option value="clean_bullets">Clean Bullets</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => updateField('instructions', [...(config.instructions || []), ''])}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline cursor-pointer"
                          >
                            <Plus size={12} />
                            <span>Add Step</span>
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={config.instructionsTitle || ''}
                        onChange={(e) => updateField('instructionsTitle', e.target.value)}
                        placeholder="Instructions Section Title"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      />

                      {(config.instructions || []).map((step, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="text-[11px] font-mono text-slate-400 w-4">{idx + 1}.</span>
                          <input
                            type="text"
                            value={step}
                            onChange={(e) => {
                              const next = [...(config.instructions || [])];
                              next[idx] = e.target.value;
                              updateField('instructions', next);
                            }}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (config.instructions || []).filter((_, i) => i !== idx);
                              updateField('instructions', next);
                            }}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Bottom Notice Card Editor */}
                    <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={Boolean(config.showNoticeCard)}
                            onChange={(e) => updateField('showNoticeCard', e.target.checked)}
                            className="rounded text-teal-600"
                          />
                          <span>Show Bottom Gray Notice Card</span>
                        </label>
                        {config.showNoticeCard && (
                          <button
                            type="button"
                            onClick={() => updateField('noticeItems', [...(config.noticeItems || []), ''])}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline cursor-pointer"
                          >
                            <Plus size={12} />
                            <span>Add Line</span>
                          </button>
                        )}
                      </div>

                      {config.showNoticeCard && (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={config.noticeTitle || 'Notice:'}
                            onChange={(e) => updateField('noticeTitle', e.target.value)}
                            placeholder="Notice:"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                          />
                          {(config.noticeItems || []).map((item, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <input
                                type="text"
                                value={item}
                                onChange={(e) => {
                                  const next = [...(config.noticeItems || [])];
                                  next[idx] = e.target.value;
                                  updateField('noticeItems', next);
                                }}
                                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (config.noticeItems || []).filter((_, i) => i !== idx);
                                  updateField('noticeItems', next);
                                }}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Footer Text</label>
                      <input
                        type="text"
                        value={config.footerText || ''}
                        onChange={(e) => updateField('footerText', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'proof' && (
                <>
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="font-bold text-slate-900">UTR &amp; Screenshot Form Customization</h4>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Proof Section Title
                      </label>
                      <input
                        type="text"
                        value={config.proofSectionTitle || ''}
                        onChange={(e) => updateField('proofSectionTitle', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div className="border-t border-slate-200 pt-3 space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.utrRequired !== false}
                          onChange={(e) => updateField('utrRequired', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-800">Require UTR / Reference Number</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={config.utrPrefixTag || ''}
                          onChange={(e) => updateField('utrPrefixTag', e.target.value)}
                          placeholder="Prefix Tag (e.g. * UTR)"
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                        />
                        <input
                          type="text"
                          value={config.utrLabel || ''}
                          onChange={(e) => updateField('utrLabel', e.target.value)}
                          placeholder="UTR Field Label"
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      </div>
                      <input
                        type="text"
                        value={config.utrPlaceholder || ''}
                        onChange={(e) => updateField('utrPlaceholder', e.target.value)}
                        placeholder="UTR Input Placeholder"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div className="border-t border-slate-200 pt-3 space-y-2">
                      <label className="block text-[11px] font-bold text-slate-800">
                        Payment Screenshot Requirement Mode
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'required', label: 'Required (*)' },
                          { id: 'optional', label: 'Optional Upload' },
                          { id: 'hidden', label: 'Hidden (UTR Only)' },
                        ].map((mode) => {
                          const currentMode =
                            config.screenshotMode ||
                            (config.screenshotRequired === false ? 'optional' : 'required');
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => {
                                updateField('screenshotMode', mode.id as 'required' | 'optional' | 'hidden');
                                updateField('screenshotRequired', mode.id === 'required');
                              }}
                              className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer ${
                                currentMode === mode.id
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                      {(config.screenshotMode || (config.screenshotRequired === false ? 'optional' : 'required')) !==
                        'hidden' && (
                        <input
                          type="text"
                          value={config.screenshotLabel || ''}
                          onChange={(e) => updateField('screenshotLabel', e.target.value)}
                          placeholder="Screenshot Upload Label"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      )}
                    </div>

                    <div className="border-t border-slate-200 pt-3 space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.payerUpiFieldEnabled !== false}
                          onChange={(e) => updateField('payerUpiFieldEnabled', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-800">Show Payer UPI ID / Remarks Input</span>
                      </label>
                      {config.payerUpiFieldEnabled !== false && (
                        <input
                          type="text"
                          value={config.payerUpiLabel || ''}
                          onChange={(e) => updateField('payerUpiLabel', e.target.value)}
                          placeholder="Optional Remark Field Label"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      )}
                    </div>

                    <div className="border-t border-slate-200 pt-3">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Submit Button Text</label>
                      <input
                        type="text"
                        value={config.submitButtonText || ''}
                        onChange={(e) => updateField('submitButtonText', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Under Verification Screen Copy */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="font-bold text-slate-900">After-Submit Review Waiting Screen</h4>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Pending Verification Heading
                      </label>
                      <input
                        type="text"
                        value={config.pendingReviewTitle || ''}
                        onChange={(e) => updateField('pendingReviewTitle', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Pending Verification Message
                      </label>
                      <textarea
                        rows={3}
                        value={config.pendingReviewMessage || ''}
                        onChange={(e) => updateField('pendingReviewMessage', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Gateway Pro Fraud Guard, Unique Paisa & Redirects */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h4 className="font-bold text-slate-900">Gateway Pro Controls (Fraud Guard, Fees &amp; Redirect)</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-1">UTR Validation Rule</label>
                        <select
                          value={config.utrValidationMode || 'flexible_min4'}
                          onChange={(e) =>
                            updateField('utrValidationMode', e.target.value as ManualGatewayConfig['utrValidationMode'])
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="flexible_min4">Flexible (Min 4 chars)</option>
                          <option value="alphanumeric_min8">Alphanumeric (8-24 chars)</option>
                          <option value="strict_12_digit">Strict 12-Digit Numeric UPI UTR</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-1">Auto-Redirect URL on Approve</label>
                        <input
                          type="url"
                          value={config.redirectOnApproveUrl || ''}
                          onChange={(e) => updateField('redirectOnApproveUrl', e.target.value)}
                          placeholder="https://your-crm.com/paid?token={{token}}"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.lockUpiOnCheckout !== false}
                          onChange={(e) => updateField('lockUpiOnCheckout', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">Sticky UPI per Order</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.blockDuplicateScreenshotHash !== false}
                          onChange={(e) => updateField('blockDuplicateScreenshotHash', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">Block Duplicate Screenshots</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(config.uniquePaisaEnabled)}
                          onChange={(e) => updateField('uniquePaisaEnabled', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">Unique Paisa Auto-Match</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(config.methodTabsEnabled)}
                          onChange={(e) => updateField('methodTabsEnabled', e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span className="font-semibold text-slate-700">Show Gateway Method Tabs</span>
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* RIGHT LIVE PREVIEW PANE */}
          <div
            className={`lg:col-span-7 bg-slate-100 flex flex-col min-h-0 ${
              showMobilePreview ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <CheckCircle2 size={14} className="text-teal-600" />
                <span>Real-Time Customer Preview</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={previewScenario}
                  onChange={(e) =>
                    setPreviewScenario(e.target.value as 'split_4390' | 'standard_1500' | 'minimal_missing')
                  }
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-teal-500"
                  title="Test checkout preview scenario"
                >
                  <option value="split_4390">₹4,390 Split QR Demo</option>
                  <option value="standard_1500">₹1,500 Standard Demo</option>
                  <option value="minimal_missing">Missing PAN &amp; Bank Demo</option>
                </select>

                <select
                  value={previewBrandId}
                  onChange={(e) => setPreviewBrandId(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-teal-500"
                >
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (/{b.slug})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              <ManualPaymentCheckout
                token="PREVIEW"
                link={previewLink}
                customer={previewCustomer}
                brand={previewBrand}
                manualConfig={config}
                previewMode
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
