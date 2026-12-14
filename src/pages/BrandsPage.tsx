import React, { useEffect, useState } from 'react';
import {
  Palette,
  Plus,
  Code2,
  Check,
  AlertTriangle,
  Copy,
  Save,
  RefreshCw,
  Sparkles,
  Sliders,
  HelpCircle,
  X,
  Smartphone,
  Tag,
  Layout,
  ChevronDown,
  ChevronUp,
  Layers,
  Eye,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api.js';
import { Brand, BrandPageConfig } from '../types/index.js';
import { BRAND_PAGE_PRESETS, DEFAULT_BRAND_PAGE_CONFIG } from '../utils/brandPageDefaults.js';
import { BrandVisualCheckoutView } from '../components/BrandVisualCheckoutView.js';

// Preset 1: Clean loan card matching user screenshot
const KARYALOAN_PRESET = `<div class="karya-checkout-container max-w-md mx-auto space-y-3 font-sans">
  <!-- Top Rounded Header Card with Brand Gradient -->
  <div class="rounded-3xl shadow-lg overflow-hidden border border-slate-100 bg-white">
    <!-- Curved Header -->
    <div class="px-6 py-5 text-white text-center rounded-t-3xl" style="background: linear-gradient(135deg, {{brand.primary_color}}, {{brand.secondary_color}});">
      <div class="inline-flex items-center justify-center gap-2 mb-1 bg-white/10 px-3 py-1 rounded-2xl backdrop-blur-sm">
        <span class="text-xl font-bold tracking-tight text-white">{{brand.name}}</span>
      </div>
      <div class="text-xs text-white/90 font-medium">Mobile Number: <span class="font-mono">{{customer.masked_mobile}}</span></div>
    </div>

    <!-- Amounts and Due Date Row -->
    <div class="p-5">
      <div class="grid grid-cols-2 gap-4 pb-4">
        <div>
          <span class="text-[11px] font-semibold text-slate-400">Total Payable Amount</span>
          <div class="text-2xl font-extrabold font-mono mt-1" style="color: {{brand.primary_color}};">
            ₹ {{payment.amount}}
          </div>
        </div>
        <div class="border-l border-slate-100 pl-4">
          <span class="text-[11px] font-semibold text-slate-400">Repayment Date</span>
          <div class="text-xl font-bold font-mono text-slate-800 mt-1">
            {{payment.repayment_date}}
          </div>
        </div>
      </div>

      <div class="pt-3 border-t border-dashed border-slate-200 flex items-center justify-between">
        <div class="text-xs text-slate-500">
          Order NO. <span class="font-mono font-medium text-slate-700 ml-1">{{payment.loan_order_number}}</span>
        </div>
        <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-200">
          {{payment.status}}
        </span>
      </div>
    </div>
  </div>

  <!-- Second Card: KYC & Loan Details -->
  <div class="bg-white rounded-3xl shadow-lg border border-slate-100 p-5 space-y-3.5">
    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-800 pb-1">KYC &amp; Loan Details</h3>

    <div class="space-y-2.5 text-xs">
      <div class="flex items-center justify-between">
        <span class="text-slate-500 font-medium">Customer Name</span>
        <span class="font-bold text-slate-900 uppercase">{{customer.name}}</span>
      </div>

      <div class="flex items-center justify-between">
        <span class="text-slate-500 font-medium">PAN Number</span>
        <span class="font-mono font-bold text-slate-900">{{customer.pan}}</span>
      </div>

      <div class="flex items-center justify-between">
        <span class="text-slate-500 font-medium">Bank Account</span>
        <span class="font-medium text-slate-900 font-mono text-right text-[11px]">{{customer.bank_account}}</span>
      </div>
    </div>

    <div class="pt-3 border-t border-dashed border-slate-200 space-y-2 text-xs">
      <div class="flex items-center justify-between text-slate-700">
        <span class="font-medium">{{brand.name}} ({{payment.loan_order_number}})</span>
        <span class="font-mono font-bold">₹ {{payment.amount}}</span>
      </div>
    </div>

    <div class="pt-3 border-t border-slate-200 space-y-2 text-xs">
      <div class="flex items-center justify-between">
        <span class="font-bold text-slate-900">Total Payable</span>
        <span class="text-sm font-extrabold font-mono" style="color: {{brand.primary_color}};">₹ {{payment.amount}}</span>
      </div>

      <div class="flex items-center justify-between text-slate-500">
        <span>Executive Name</span>
        <span class="font-medium text-slate-800">{{customer.executive_name}}</span>
      </div>
    </div>

    <p class="text-[10px] text-slate-400 text-center pt-2 leading-relaxed">
      I have read and agreed to {{brand.name}}'s <span class="underline" style="color: {{brand.primary_color}};">Sanction Letter</span> and <span class="underline" style="color: {{brand.primary_color}};">Loan Service Contract</span>.
    </p>
  </div>
</div>`;

// Preset 2: Template with Embedded Dynamic Pay Button
const EMBEDDED_BUTTON_PRESET = `<div class="max-w-md mx-auto space-y-3 font-sans">
  <div class="bg-white rounded-3xl shadow-xl overflow-hidden border border-slate-100">
    <div class="p-6 text-white text-center" style="background: linear-gradient(135deg, {{brand.primary_color}}, {{brand.secondary_color}});">
      <div class="inline-flex items-center gap-2 mb-2 bg-white/10 px-3 py-1 rounded-full backdrop-blur-sm">
        <span class="text-lg font-bold">{{brand.name}}</span>
      </div>
      <div class="text-xs uppercase tracking-widest text-white/80">Direct Repayment Portal</div>
      <div class="text-3xl font-black mt-2 font-mono">₹ {{payment.amount}}</div>
    </div>

    <div class="p-6 space-y-4">
      <div class="bg-slate-50 rounded-2xl p-4 text-xs space-y-2.5 border border-slate-100">
        <div class="flex justify-between text-slate-600"><span>Customer:</span><strong class="text-slate-900 uppercase">{{customer.name}}</strong></div>
        <div class="flex justify-between text-slate-600"><span>Contact:</span><span class="font-mono">{{customer.masked_mobile}}</span></div>
        <div class="flex justify-between text-slate-600"><span>Loan Order Ref:</span><span class="font-mono font-bold">{{payment.loan_order_number}}</span></div>
        <div class="flex justify-between text-slate-600"><span>Repayment Date:</span><span>{{payment.repayment_date}}</span></div>
      </div>

      <!-- Embedded Payment Button Variable -->
      <div class="pt-2">
        {{payment.button}}
      </div>
    </div>
  </div>
</div>`;

// Preset 3: Minimal Voucher Card
const MINIMAL_PRESET = `<div class="max-w-md mx-auto bg-white rounded-3xl shadow-xl overflow-hidden border border-slate-100 font-sans">
  <div class="p-6 text-white text-center" style="background: linear-gradient(135deg, {{brand.primary_color}}, {{brand.secondary_color}});">
    <div class="text-2xl font-black mb-1">{{brand.name}}</div>
    <div class="text-xs uppercase tracking-widest text-white/80">Repayment Voucher</div>
  </div>
  <div class="p-6 space-y-4">
    <div class="text-center pb-4 border-b border-slate-100">
      <div class="text-xs uppercase font-bold text-slate-400">Total Payable Amount</div>
      <div class="text-4xl font-black mt-1 font-mono" style="color: {{brand.primary_color}};">₹ {{payment.amount}}</div>
      <div class="text-xs text-slate-500 mt-1">Ref: <span class="font-mono">{{payment.loan_order_number}}</span></div>
    </div>
    <div class="bg-slate-50 rounded-2xl p-4 text-xs space-y-2 border border-slate-100">
      <div class="flex justify-between"><span>Customer:</span><strong class="text-slate-900 uppercase">{{customer.name}}</strong></div>
      <div class="flex justify-between"><span>Mobile:</span><span class="font-mono">{{customer.masked_mobile}}</span></div>
      <div class="flex justify-between"><span>Due Date:</span><span>{{payment.repayment_date}}</span></div>
      <div class="flex justify-between"><span>Status:</span><span class="text-blue-600 font-bold">{{payment.status}}</span></div>
    </div>
  </div>
</div>`;

// Master Prompt template that the user can pass to any AI with their screenshot
const MASTER_AI_PROMPT = `I am building a customized customer checkout / loan repayment card for my payment platform.
Here is an image/screenshot of the exact card design I want to reproduce.

Please generate the HTML and Tailwind CSS code matching the design in this screenshot as closely as possible.

CRITICAL REQUIREMENTS:
1. Output ONLY the raw HTML code inside a single code block (no <html> or <body> tags, no markdown commentary, no explanations).
2. Use Tailwind CSS classes for all styling, colors, gradients, rounded corners, padding, and layout.
3. The root container MUST have classes: "max-w-md mx-auto space-y-3 font-sans".
4. You MUST use the following exact handlebars placeholders for all dynamic data fields shown in the screenshot:
   - {{payment.amount}} : Total payable / repayment amount (e.g. 5,000.00)
   - {{payment.repayment_date}} : Due date or repayment date
   - {{payment.loan_order_number}} : Order or Loan reference number
   - {{payment.status}} : Status badge text (e.g. CREATED, PENDING)
   - {{customer.name}} : Customer full name
   - {{customer.masked_mobile}} : Masked phone number (e.g. 98****3210)
   - {{customer.pan}} : Customer PAN number
   - {{customer.bank_account}} : Customer Bank account or UPI ID
   - {{customer.executive_name}} : Loan officer or executive name
   - {{brand.name}} : Brand / Company name
   - {{brand.logo}} : Brand logo image URL
   - {{brand.primary_color}} : Primary brand gradient hex (used in styles)
   - {{brand.secondary_color}} : Secondary brand gradient hex
   - {{payment.button}} : Optional embedded dynamic Pay Now button (or standard button with onclick="window.__initiatePay && window.__initiatePay()")

Please analyze the attached screenshot and produce the exact HTML card now.`;

const COMMON_TAGS = [
  { tag: '{{payment.amount}}', label: 'Amount' },
  { tag: '{{payment.repayment_date}}', label: 'Due Date' },
  { tag: '{{payment.loan_order_number}}', label: 'Order No.' },
  { tag: '{{payment.status}}', label: 'Status' },
  { tag: '{{customer.name}}', label: 'Customer Name' },
  { tag: '{{customer.masked_mobile}}', label: 'Masked Mobile' },
  { tag: '{{customer.pan}}', label: 'PAN' },
  { tag: '{{customer.bank_account}}', label: 'Bank/UPI' },
  { tag: '{{customer.executive_name}}', label: 'Executive' },
  { tag: '{{brand.name}}', label: 'Brand Name' },
  { tag: '{{brand.primary_color}}', label: 'Primary Color' },
  { tag: '{{payment.button}}', label: 'Pay Button' },
];

export const BrandsPage: React.FC = () => {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);

  // Active brand & editor states
  const [activeBrand, setActiveBrand] = useState<Brand | null>(null);
  const [templateHtml, setTemplateHtml] = useState<string>('');
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'visual' | 'editor' | 'settings'>('visual');

  // Visual Page Builder state
  const [pageConfig, setPageConfig] = useState<BrandPageConfig>({ ...DEFAULT_BRAND_PAGE_CONFIG });
  const [previewStage, setPreviewStage] = useState<'summary' | 'prepay' | 'init'>('summary');
  const [previewScenario, setPreviewScenario] = useState<'full_breakdown' | 'standard_invoice' | 'partial_paid'>('full_breakdown');
  const [openVisualSection, setOpenVisualSection] = useState<
    'header' | 'amounts' | 'details' | 'legal' | 'cta' | 'prepay' | 'init'
  >('header');
  const [savingVisual, setSavingVisual] = useState(false);

  // Brand settings form state
  const [editBrandName, setEditBrandName] = useState('');
  const [editBrandLogo, setEditBrandLogo] = useState('');
  const [editBrandPrimary, setEditBrandPrimary] = useState('#6366f1');
  const [editBrandSecondary, setEditBrandSecondary] = useState('#818cf8');
  const [editBackgroundColor, setEditBackgroundColor] = useState('#f5f6fa');
  const [editButtonColor, setEditButtonColor] = useState('#6366f1');
  const [editButtonText, setEditButtonText] = useState('PAY NOW');
  const [editSuccessTitle, setEditSuccessTitle] = useState('Payment Successful');
  const [editSuccessMsg, setEditSuccessMsg] = useState('Your payment has been received and verified successfully.');
  const [editPendingTitle, setEditPendingTitle] = useState('Payment Processing');
  const [editPendingMsg, setEditPendingMsg] = useState('Your payment is currently being verified with the banking system.');
  const [editFailedTitle, setEditFailedTitle] = useState('Payment Unsuccessful');
  const [editFailedMsg, setEditFailedMsg] = useState('Transaction could not be completed. Please try again.');
  const [editSupportEmail, setEditSupportEmail] = useState('');
  const [editSupportPhone, setEditSupportPhone] = useState('');
  const [editOgTitle, setEditOgTitle] = useState('');
  const [editOgDescription, setEditOgDescription] = useState('');
  const [editOgImageUrl, setEditOgImageUrl] = useState('');
  const [editCustomDomain, setEditCustomDomain] = useState('');
  const [savingBrandSettings, setSavingBrandSettings] = useState(false);

  // New Brand modal
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandSlug, setNewBrandSlug] = useState('');
  const [newBrandPrimaryColor, setNewBrandPrimaryColor] = useState('#6366f1');
  const [newBrandError, setNewBrandError] = useState<string | null>(null);

  const fetchBrands = async () => {
    try {
      setLoading(true);
      const res = await api.getBrands();
      if (res.success) {
        setBrands(res.brands);
        if (!activeBrand && res.brands.length > 0) {
          selectBrandForTemplate(res.brands[0]);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const selectBrandForTemplate = async (brand: Brand) => {
    setActiveBrand(brand);
    setStatusMessage(null);
    setPreviewStage('summary');

    setEditBrandName(brand.name);
    setEditBrandLogo(brand.logoUrl || '');
    setEditBrandPrimary(brand.primaryColor || '#6366f1');
    setEditBrandSecondary(brand.secondaryColor || '#818cf8');
    setEditBackgroundColor(brand.backgroundColor || '#f5f6fa');
    setEditButtonColor(brand.buttonColor || brand.primaryColor || '#6366f1');
    setEditButtonText(brand.buttonText || 'PAY NOW');
    setEditSuccessTitle(brand.successTitle || 'Payment Successful');
    setEditSuccessMsg(brand.successMessage || 'Your payment has been received and verified successfully.');
    setEditPendingTitle(brand.pendingTitle || 'Payment Processing');
    setEditPendingMsg(brand.pendingMessage || 'Your payment is currently being verified with the banking system.');
    setEditFailedTitle(brand.failedTitle || 'Payment Unsuccessful');
    setEditFailedMsg(brand.failedMessage || 'Transaction could not be completed. Please try again.');
    setEditSupportEmail(brand.supportEmail || '');
    setEditSupportPhone(brand.supportPhone || '');
    setEditOgTitle(brand.ogTitle || '{{brandName}} - Secure Payment Request ({{amount}})');
    setEditOgDescription(brand.ogDescription || 'Official payment link for {{customerName}} • Ref: #{{orderNo}}. Click to pay safely.');
    setEditOgImageUrl(brand.ogImageUrl || brand.logoUrl || 'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?w=800&auto=format&fit=crop&q=80');
    setEditCustomDomain(brand.customDomain || '');

    setPageConfig({
      ...DEFAULT_BRAND_PAGE_CONFIG,
      ...(brand.pageConfig || {}),
      initSteps:
        Array.isArray(brand.pageConfig?.initSteps) && brand.pageConfig.initSteps.length > 0
          ? brand.pageConfig.initSteps
          : DEFAULT_BRAND_PAGE_CONFIG.initSteps,
    });

    // Immediate default preset so HTML editor is never empty
    const fallbackContent = KARYALOAN_PRESET;
    setTemplateHtml(fallbackContent);
    triggerPreview(fallbackContent, brand.id);

    try {
      const res = await api.getBrandTemplate(brand.id);
      if (res.success && res.template && res.template.htmlContent) {
        setTemplateHtml(res.template.htmlContent);
        triggerPreview(res.template.htmlContent, brand.id);
      }
    } catch (err) {
      console.error('Template load fallback:', err);
    }
  };

  const updatePageCfg = <K extends keyof BrandPageConfig>(key: K, value: BrandPageConfig[K]) => {
    setPageConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleApplyVisualPreset = (presetKey: 'vardan_funds' | 'samvit_classic' | 'minimal_express') => {
    const preset = BRAND_PAGE_PRESETS.find((p) => p.key === presetKey);
    if (!preset) return;
    setPageConfig({ ...preset.config });
    setEditBrandPrimary(preset.suggestedBrandColors.primaryColor);
    setEditBrandSecondary(preset.suggestedBrandColors.secondaryColor);
    setEditBackgroundColor(preset.suggestedBrandColors.backgroundColor);
    setEditButtonColor(preset.suggestedBrandColors.buttonColor);
    if (preset.config.primaryButtonText) {
      setEditButtonText(preset.config.primaryButtonText);
    }
    setPreviewStage('summary');
    setStatusMessage({
      type: 'success',
      text: `Loaded "${preset.name}" preset! Fine-tune any field below or click "Save Visual Page" to go live.`,
    });
  };

  const handleSaveVisualPage = async () => {
    if (!activeBrand) return;
    setSavingVisual(true);
    setStatusMessage(null);
    try {
      const res = await api.updateBrand(activeBrand.id, {
        name: editBrandName.trim() || activeBrand.name,
        logoUrl: editBrandLogo,
        pageConfig,
        primaryColor: editBrandPrimary,
        secondaryColor: editBrandSecondary,
        backgroundColor: editBackgroundColor,
        buttonColor: editButtonColor,
        buttonText: pageConfig.primaryButtonText || editButtonText,
      });
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `Visual Brand Page saved live for ${activeBrand.name}!`,
        });
        if (res.brand) {
          setActiveBrand(res.brand);
          setBrands((prev) => prev.map((b) => (b.id === res.brand.id ? res.brand : b)));
        } else {
          fetchBrands();
        }
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'Failed to save visual page.' });
      }
    } catch (err: unknown) {
      setStatusMessage({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSavingVisual(false);
    }
  };

  const triggerPreview = async (html: string, brandId?: string) => {
    if (!html || html.trim() === '') {
      html = KARYALOAN_PRESET;
    }
    setPreviewLoading(true);
    try {
      const res = await api.previewTemplate(html, brandId || activeBrand?.id);
      if (res.success && res.html) {
        setPreviewHtml(res.html);
      } else {
        // Local render fallback if server preview fails
        setPreviewHtml(html);
      }
    } catch (err) {
      console.error('Preview error:', err);
      setPreviewHtml(html);
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    fetchBrands();
  }, []);

  const handleApplyPreset = (presetHtml: string) => {
    setTemplateHtml(presetHtml);
    triggerPreview(presetHtml, activeBrand?.id);
    setStatusMessage({ type: 'success', text: 'Preset loaded! Click "Save Template" to apply.' });
  };

  const handleInsertTag = (tag: string) => {
    const textarea = document.getElementById('template-textarea') as HTMLTextAreaElement | null;
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const current = templateHtml;
      const next = current.substring(0, start) + tag + current.substring(end);
      setTemplateHtml(next);
      triggerPreview(next, activeBrand?.id);
      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + tag.length, start + tag.length);
      }, 50);
    } else {
      setTemplateHtml((prev) => prev + ' ' + tag);
    }
  };

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(MASTER_AI_PROMPT);
    setCopiedPrompt(true);
    setStatusMessage({
      type: 'success',
      text: 'AI Master Prompt copied! Paste this prompt along with your screenshot in ChatGPT or Claude.',
    });
    setTimeout(() => setCopiedPrompt(false), 3000);
  };

  const handleSaveTemplate = async () => {
    if (!activeBrand) return;
    setSavingTemplate(true);
    setStatusMessage(null);

    try {
      const res = await api.updateBrandTemplate(activeBrand.id, templateHtml, 'Manual update via editor');
      if (res.success) {
        setStatusMessage({ type: 'success', text: 'Template saved and published successfully!' });
        triggerPreview(templateHtml, activeBrand.id);
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'Failed to save template' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to publish template';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleSaveBrandSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBrand) return;
    setSavingBrandSettings(true);
    setStatusMessage(null);

    try {
      const res = await api.updateBrand(activeBrand.id, {
        name: editBrandName,
        logoUrl: editBrandLogo,
        primaryColor: editBrandPrimary,
        secondaryColor: editBrandSecondary,
        backgroundColor: editBackgroundColor,
        buttonColor: editButtonColor,
        buttonText: editButtonText,
        successTitle: editSuccessTitle,
        successMessage: editSuccessMsg,
        pendingTitle: editPendingTitle,
        pendingMessage: editPendingMsg,
        failedTitle: editFailedTitle,
        failedMessage: editFailedMsg,
        supportEmail: editSupportEmail,
        supportPhone: editSupportPhone,
        ogTitle: editOgTitle,
        ogDescription: editOgDescription,
        ogImageUrl: editOgImageUrl,
        customDomain: editCustomDomain.trim() || undefined,
        pageConfig,
      });

      if (res.success) {
        setStatusMessage({ type: 'success', text: 'Brand settings updated successfully!' });
        fetchBrands();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setSavingBrandSettings(false);
    }
  };

  const [creatingBrand, setCreatingBrand] = useState(false);

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewBrandError(null);
    if (!newBrandName.trim() || !newBrandSlug.trim()) {
      setNewBrandError('Brand Name and URL Slug are required.');
      return;
    }
    setCreatingBrand(true);
    try {
      const res = await api.createBrand({
        name: newBrandName.trim(),
        slug: newBrandSlug.trim(),
        primaryColor: newBrandPrimaryColor,
        buttonText: 'PAY NOW',
      });

      if (res.success) {
        setBrandModalOpen(false);
        setNewBrandName('');
        setNewBrandSlug('');
        setNewBrandError(null);
        setStatusMessage({ type: 'success', text: `Brand "${newBrandName}" created successfully!` });
        const refreshed = await api.getBrands();
        if (refreshed.success && refreshed.brands) {
          setBrands(refreshed.brands);
          const found = refreshed.brands.find((b: Brand) => b.id === res.brand?.id || b.slug === newBrandSlug.trim());
          if (found) {
            selectBrandForTemplate(found);
          }
        }
      } else {
        setNewBrandError(res.error || 'Failed to create brand.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Creation failed';
      setNewBrandError(msg);
    } finally {
      setCreatingBrand(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Palette className="text-indigo-600" size={26} />
            <span>Brand &amp; Template Studio</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Customize checkout screens, upload AI screenshot designs, and configure brand theme colors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Brand Selector */}
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-semibold text-slate-500">Active Brand:</span>
            <select
              value={activeBrand?.id || ''}
              onChange={(e) => {
                const b = brands.find((brand) => brand.id === e.target.value);
                if (b) selectBrandForTemplate(b);
              }}
              className="text-xs font-bold text-slate-800 bg-transparent outline-hidden cursor-pointer"
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} (/{b.slug})
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => {
              setNewBrandError(null);
              setBrandModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition shadow-xs"
          >
            <Plus size={14} />
            <span>New Brand</span>
          </button>

          {/* Quick AI Prompt Button */}
          <button
            onClick={handleCopyPrompt}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black shadow-sm transition active:scale-95"
            title="Click to copy prompt for ChatGPT / Claude with your design screenshot"
          >
            <Sparkles size={14} />
            <span>{copiedPrompt ? 'Copied Prompt!' : 'Copy AI Prompt'}</span>
          </button>

          <button
            onClick={() => setAiModalOpen(true)}
            className="p-2 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 transition"
            title="How to make custom design using AI screenshot"
          >
            <HelpCircle size={16} />
          </button>
        </div>
      </div>

      {/* Status notification toast */}
      {statusMessage && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-xs transition ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}
            <span>{statusMessage.text}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="text-slate-400 hover:text-slate-600">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('visual')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'visual'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layout size={15} />
          <span>Visual Page Builder</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('editor')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'editor'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Code2 size={15} />
          <span>HTML Template Override</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Sliders size={15} />
          <span>Brand Settings &amp; WhatsApp Card</span>
        </button>
      </div>

      {activeTab === 'visual' ? (
        <div className="space-y-4">
          {/* Ready-to-Use Templates + Mode + Save Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Layers size={15} className="text-indigo-600" />
                  <span>Ready-to-Use Checkout Templates</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Load a 1-click template (including the exact screen-recording layout) and customize every text, badge, breakdown row, drawer &amp; loader visually.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() => updatePageCfg('renderMode', 'visual_builder')}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      pageConfig.renderMode !== 'custom_html'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Visual Builder Active
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePageCfg('renderMode', 'custom_html')}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      pageConfig.renderMode === 'custom_html'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Custom HTML Active
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveVisualPage}
                  disabled={savingVisual}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer disabled:opacity-60"
                >
                  {savingVisual ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>{savingVisual ? 'Saving...' : 'Save Visual Page'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {BRAND_PAGE_PRESETS.map((preset) => {
                const isSelected = pageConfig.presetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handleApplyVisualPreset(preset.key)}
                    className={`text-left p-3 rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-extrabold text-slate-900">{preset.name}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          preset.key === 'vardan_funds'
                            ? 'bg-purple-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {preset.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Builder Split: Controls Left (7 cols) + Live Mobile Preview Right (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: Granular Accordion Sections */}
            <div className="lg:col-span-7 space-y-3 text-xs">
              {/* 1. Header, Logo & Page Palette */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenVisualSection(openVisualSection === 'header' ? 'amounts' : 'header')}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>1. Header Gradient, Card Radius, Logo &amp; Background</span>
                  {openVisualSection === 'header' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'header' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brand Display Name</label>
                        <input
                          type="text"
                          value={editBrandName}
                          onChange={(e) => setEditBrandName(e.target.value)}
                          placeholder="e.g. VardanFunds"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brand Logo URL</label>
                        <input
                          type="text"
                          value={editBrandLogo}
                          onChange={(e) => setEditBrandLogo(e.target.value)}
                          placeholder="https://.../logo.png"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Currency Symbol</label>
                        <input
                          type="text"
                          value={pageConfig.currencySymbol ?? '₹'}
                          onChange={(e) => updatePageCfg('currencySymbol', e.target.value)}
                          placeholder="₹"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Header Style</label>
                        <select
                          value={pageConfig.headerStyle || 'gradient_rounded'}
                          onChange={(e) => updatePageCfg('headerStyle', e.target.value as BrandPageConfig['headerStyle'])}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="gradient_rounded">Gradient Hero Card</option>
                          <option value="solid_banner">Solid Color Banner</option>
                          <option value="minimal_white">Minimal White Top</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Logo Frame Style</label>
                        <select
                          value={pageConfig.logoContainerStyle || 'square_rounded'}
                          onChange={(e) => updatePageCfg('logoContainerStyle', e.target.value as BrandPageConfig['logoContainerStyle'])}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="square_rounded">White Square App Icon</option>
                          <option value="pill_glass">Translucent Pill Badge</option>
                          <option value="plain">Clean No Frame</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Card Corner Radius</label>
                        <select
                          value={pageConfig.cardRadius || 'rounded-2xl'}
                          onChange={(e) => updatePageCfg('cardRadius', e.target.value as BrandPageConfig['cardRadius'])}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="rounded-3xl">Large Rounded (3xl)</option>
                          <option value="rounded-2xl">Standard Rounded (2xl)</option>
                          <option value="rounded-xl">Crisp Compact (xl)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Header Start</label>
                        <div className="flex items-center gap-1.5 border border-slate-200 rounded-xl p-1.5">
                          <input
                            type="color"
                            value={pageConfig.headerGradientFrom || editBrandPrimary}
                            onChange={(e) => {
                              updatePageCfg('headerGradientFrom', e.target.value);
                              setEditBrandPrimary(e.target.value);
                            }}
                            className="w-7 h-7 rounded cursor-pointer border-0"
                          />
                          <input
                            type="text"
                            value={pageConfig.headerGradientFrom || editBrandPrimary}
                            onChange={(e) => {
                              updatePageCfg('headerGradientFrom', e.target.value);
                              setEditBrandPrimary(e.target.value);
                            }}
                            className="w-full font-mono text-[11px] outline-hidden"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Header End</label>
                        <div className="flex items-center gap-1.5 border border-slate-200 rounded-xl p-1.5">
                          <input
                            type="color"
                            value={pageConfig.headerGradientTo || editBrandSecondary}
                            onChange={(e) => {
                              updatePageCfg('headerGradientTo', e.target.value);
                              setEditBrandSecondary(e.target.value);
                            }}
                            className="w-7 h-7 rounded cursor-pointer border-0"
                          />
                          <input
                            type="text"
                            value={pageConfig.headerGradientTo || editBrandSecondary}
                            onChange={(e) => {
                              updatePageCfg('headerGradientTo', e.target.value);
                              setEditBrandSecondary(e.target.value);
                            }}
                            className="w-full font-mono text-[11px] outline-hidden"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Page Background</label>
                        <div className="flex items-center gap-1.5 border border-slate-200 rounded-xl p-1.5">
                          <input
                            type="color"
                            value={editBackgroundColor}
                            onChange={(e) => setEditBackgroundColor(e.target.value)}
                            className="w-7 h-7 rounded cursor-pointer border-0"
                          />
                          <input
                            type="text"
                            value={editBackgroundColor}
                            onChange={(e) => setEditBackgroundColor(e.target.value)}
                            className="w-full font-mono text-[11px] outline-hidden"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mobile Prefix</label>
                        <input
                          type="text"
                          value={pageConfig.mobilePrefixLabel ?? 'Mobile Number:'}
                          onChange={(e) => updatePageCfg('mobilePrefixLabel', e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Header Subtitle (Optional)
                        </label>
                        <input
                          type="text"
                          value={pageConfig.headerSubtitle || ''}
                          onChange={(e) => updatePageCfg('headerSubtitle', e.target.value)}
                          placeholder="e.g. Verified NBFC Repayment Desk"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-4 pt-4">
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={pageConfig.showHeaderLogo !== false}
                            onChange={(e) => updatePageCfg('showHeaderLogo', e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Show Brand Logo Icon</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={pageConfig.showMaskedMobile !== false}
                            onChange={(e) => updatePageCfg('showMaskedMobile', e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Show Masked Mobile</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Amount, Due Date, Order Row & Status Pill */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenVisualSection(openVisualSection === 'amounts' ? 'details' : 'amounts')}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>2. Payable Amount, Date Labels, Order NO. &amp; Status Badge Pill</span>
                  {openVisualSection === 'amounts' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'amounts' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Amount Column Label</label>
                        <input
                          type="text"
                          value={pageConfig.payableAmountLabel || ''}
                          onChange={(e) => updatePageCfg('payableAmountLabel', e.target.value)}
                          placeholder="Payable Amount"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date Column Label</label>
                        <input
                          type="text"
                          value={pageConfig.dueDateLabel || ''}
                          onChange={(e) => updatePageCfg('dueDateLabel', e.target.value)}
                          placeholder="Repayment Date"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Order Number Prefix</label>
                        <input
                          type="text"
                          value={pageConfig.orderNoPrefix || ''}
                          onChange={(e) => updatePageCfg('orderNoPrefix', e.target.value)}
                          placeholder="Order NO."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Badge Text</label>
                        <input
                          type="text"
                          value={pageConfig.statusBadgeText || ''}
                          onChange={(e) => updatePageCfg('statusBadgeText', e.target.value)}
                          placeholder="Overdue or AUTO"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Pill Style</label>
                        <select
                          value={pageConfig.statusBadgeStyle || 'red_outline'}
                          onChange={(e) => updatePageCfg('statusBadgeStyle', e.target.value as BrandPageConfig['statusBadgeStyle'])}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="red_outline">Red Outline (Overdue)</option>
                          <option value="blue_soft">Soft Blue (Pending)</option>
                          <option value="amber_solid">Amber Solid (Due Today)</option>
                          <option value="emerald_soft">Soft Emerald</option>
                          <option value="hidden">Hide Status Pill</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Divider Line Style</label>
                        <select
                          value={pageConfig.gridDividerStyle || 'dashed'}
                          onChange={(e) => updatePageCfg('gridDividerStyle', e.target.value as 'dashed' | 'solid')}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="dashed">Dashed Line</option>
                          <option value="solid">Solid Hairline</option>
                        </select>
                      </div>
                      <div className="flex items-end pb-2">
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={pageConfig.showDecimals !== false}
                            onChange={(e) => updatePageCfg('showDecimals', e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Show .00 Decimals</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          AUTO Fallback Text (Pending)
                        </label>
                        <input
                          type="text"
                          value={pageConfig.statusPendingText || ''}
                          onChange={(e) => updatePageCfg('statusPendingText', e.target.value)}
                          placeholder="Link Pending"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          AUTO Fallback Text (Partial)
                        </label>
                        <input
                          type="text"
                          value={pageConfig.statusPartialText || ''}
                          onChange={(e) => updatePageCfg('statusPartialText', e.target.value)}
                          placeholder="Partial Paid"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Receipt Button Label
                        </label>
                        <input
                          type="text"
                          value={pageConfig.receiptButtonText || ''}
                          onChange={(e) => updatePageCfg('receiptButtonText', e.target.value)}
                          placeholder="Receipt"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Loan Breakdown & KYC Details Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenVisualSection(openVisualSection === 'details' ? 'legal' : 'details')}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>3. Loan Breakdown Rows (Principal, Disbursed, Term, Interest, Fee) &amp; KYC Rows</span>
                  {openVisualSection === 'details' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'details' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={pageConfig.showDetailsCard !== false}
                          onChange={(e) => updatePageCfg('showDetailsCard', e.target.checked)}
                          className="rounded text-indigo-600"
                        />
                        <span>Show Second Card (Loan &amp; KYC Details)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Card Heading:</span>
                        <input
                          type="text"
                          value={pageConfig.detailsCardTitle || ''}
                          onChange={(e) => updatePageCfg('detailsCardTitle', e.target.value)}
                          placeholder="Loan Details"
                          className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      {[
                        { toggle: 'showLoanAmount', labelKey: 'loanAmountLabel', name: 'Loan Amount' },
                        { toggle: 'showDisbursedAmount', labelKey: 'disbursedAmountLabel', name: 'Disbursed Amount' },
                        { toggle: 'showLoanTerm', labelKey: 'loanTermLabel', name: 'Loan Term' },
                        { toggle: 'showInterest', labelKey: 'interestLabel', name: 'Interest' },
                        { toggle: 'showOverdueFee', labelKey: 'overdueFeeLabel', name: 'Overdue Fee' },
                        { toggle: 'showCustomerName', labelKey: 'customerNameLabel', name: 'Customer Name' },
                        { toggle: 'showPan', labelKey: 'panLabel', name: 'PAN Number' },
                        { toggle: 'showBankAccount', labelKey: 'bankAccountLabel', name: 'Bank Account' },
                        { toggle: 'showExecutive', labelKey: 'executiveLabel', name: 'Executive Name' },
                      ].map((row) => (
                        <div key={row.toggle} className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                          <input
                            type="checkbox"
                            checked={pageConfig[row.toggle as keyof BrandPageConfig] !== false}
                            onChange={(e) => updatePageCfg(row.toggle as keyof BrandPageConfig, e.target.checked as any)}
                            className="rounded text-indigo-600 shrink-0"
                          />
                          <input
                            type="text"
                            value={String(pageConfig[row.labelKey as keyof BrandPageConfig] || row.name)}
                            onChange={(e) => updatePageCfg(row.labelKey as keyof BrandPageConfig, e.target.value as any)}
                            className="flex-1 text-xs font-medium text-slate-800 outline-hidden"
                          />
                        </div>
                      ))}

                      <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                        <span className="text-[11px] text-slate-500 shrink-0">Default Term:</span>
                        <input
                          type="text"
                          value={pageConfig.defaultLoanTerm || ''}
                          onChange={(e) => updatePageCfg('defaultLoanTerm', e.target.value)}
                          placeholder="7 Days"
                          className="flex-1 text-xs font-semibold outline-hidden"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={pageConfig.showOrderSummaryRow === true}
                          onChange={(e) => updatePageCfg('showOrderSummaryRow', e.target.checked)}
                          className="rounded text-indigo-600"
                        />
                        <span>Show Brand Order Summary Sub-Row</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={pageConfig.showTotalPayableRow === true}
                          onChange={(e) => updatePageCfg('showTotalPayableRow', e.target.checked)}
                          className="rounded text-indigo-600"
                        />
                        <span>Show Bottom Total Payable Sub-Row</span>
                      </label>
                    </div>

                    {pageConfig.showOrderSummaryRow === true && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Order Summary Row Format (Variables: {'{{brand.name}}'}, {'{{order.no}}'})
                        </label>
                        <input
                          type="text"
                          value={pageConfig.orderSummaryFormat || ''}
                          onChange={(e) => updatePageCfg('orderSummaryFormat', e.target.value)}
                          placeholder="{{brand.name}} ({{order.no}})"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 4. Legal Consent Links & Modals */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenVisualSection(openVisualSection === 'legal' ? 'cta' : 'legal')}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>4. Legal Consent Text, Link Labels &amp; Popup Agreements</span>
                  {openVisualSection === 'legal' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'legal' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={pageConfig.showConsentLine !== false}
                        onChange={(e) => updatePageCfg('showConsentLine', e.target.checked)}
                        className="rounded text-indigo-600"
                      />
                      <span>Show Agreement Consent Line Inside Card</span>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Consent Prefix</label>
                        <input
                          type="text"
                          value={pageConfig.consentPrefixText || ''}
                          onChange={(e) => updatePageCfg('consentPrefixText', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Document Link 1</label>
                        <input
                          type="text"
                          value={pageConfig.sanctionLinkText || ''}
                          onChange={(e) => updatePageCfg('sanctionLinkText', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Document Link 2</label>
                        <input
                          type="text"
                          value={pageConfig.contractLinkText || ''}
                          onChange={(e) => updatePageCfg('contractLinkText', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sanction Letter Popup Text</label>
                        <textarea
                          rows={2}
                          value={pageConfig.sanctionModalBody || ''}
                          onChange={(e) => updatePageCfg('sanctionModalBody', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Contract Agreement Popup Text</label>
                        <textarea
                          rows={2}
                          value={pageConfig.contractModalBody || ''}
                          onChange={(e) => updatePageCfg('contractModalBody', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Link Connector Text (&quot;and&quot;)
                        </label>
                        <input
                          type="text"
                          value={pageConfig.consentAndText || ''}
                          onChange={(e) => updatePageCfg('consentAndText', e.target.value)}
                          placeholder="and"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Agreement Modal Confirm Button
                        </label>
                        <input
                          type="text"
                          value={pageConfig.legalModalButtonText || ''}
                          onChange={(e) => updatePageCfg('legalModalButtonText', e.target.value)}
                          placeholder="I Understand"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 5. CTA Buttons, 95% Choices Badge & Promo Note */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenVisualSection(openVisualSection === 'cta' ? 'prepay' : 'cta')}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>5. CTA Buttons (Single / Dual Split), &quot;95% Choices&quot; Badge &amp; Promo Note</span>
                  {openVisualSection === 'cta' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'cta' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'dual_split', label: 'Dual Split Buttons (Repayment + Discount)' },
                        { id: 'single', label: 'Single Full-Width PAY NOW Button' },
                      ].map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => updatePageCfg('ctaLayout', mode.id as 'single' | 'dual_split')}
                          className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                            pageConfig.ctaLayout === mode.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Primary CTA Label</label>
                        <input
                          type="text"
                          value={pageConfig.primaryButtonText || ''}
                          onChange={(e) => updatePageCfg('primaryButtonText', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Primary Gradient Start</label>
                        <input
                          type="color"
                          value={pageConfig.primaryButtonGradientFrom || editButtonColor}
                          onChange={(e) => {
                            updatePageCfg('primaryButtonGradientFrom', e.target.value);
                            setEditButtonColor(e.target.value);
                          }}
                          className="w-full h-9 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Primary Gradient End</label>
                        <input
                          type="color"
                          value={pageConfig.primaryButtonGradientTo || editBrandSecondary}
                          onChange={(e) => updatePageCfg('primaryButtonGradientTo', e.target.value)}
                          className="w-full h-9 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                        />
                      </div>
                    </div>

                    {pageConfig.ctaLayout === 'dual_split' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Left Button Label</label>
                          <input
                            type="text"
                            value={pageConfig.secondaryButtonText || ''}
                            onChange={(e) => updatePageCfg('secondaryButtonText', e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Left Button Fill</label>
                          <input
                            type="color"
                            value={pageConfig.secondaryButtonBg || '#ede9fe'}
                            onChange={(e) => updatePageCfg('secondaryButtonBg', e.target.value)}
                            className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Left Text Color</label>
                          <input
                            type="color"
                            value={pageConfig.secondaryButtonTextColor || '#6d28d9'}
                            onChange={(e) => updatePageCfg('secondaryButtonTextColor', e.target.value)}
                            className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(pageConfig.showHotBadge)}
                            onChange={(e) => updatePageCfg('showHotBadge', e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Show Floating Flame Pill Badge</span>
                        </label>
                        {pageConfig.showHotBadge && (
                          <input
                            type="text"
                            value={pageConfig.hotBadgeText || ''}
                            onChange={(e) => updatePageCfg('hotBadgeText', e.target.value)}
                            placeholder="95% Choices"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(pageConfig.showPromoNote)}
                            onChange={(e) => updatePageCfg('showPromoNote', e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Show Limit Promo Note Under CTA</span>
                        </label>
                        {pageConfig.showPromoNote && (
                          <input
                            type="text"
                            value={pageConfig.promoNoteText || ''}
                            onChange={(e) => updatePageCfg('promoNoteText', e.target.value)}
                            placeholder="Repay from APP will help you to get Higher Limit"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                          />
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={pageConfig.showEncryptedFooter !== false}
                          onChange={(e) => updatePageCfg('showEncryptedFooter', e.target.checked)}
                          className="rounded text-indigo-600"
                        />
                        <span>Show Security Footer Under CTA</span>
                      </label>
                      {pageConfig.showEncryptedFooter !== false && (
                        <input
                          type="text"
                          value={pageConfig.encryptedFooterText || ''}
                          onChange={(e) => updatePageCfg('encryptedFooterText', e.target.value)}
                          placeholder="256-Bit Encrypted Checkout • {{brand.name}}"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 6. Screen 2: Slide-Up Pre-Payment Drawer */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const next = openVisualSection === 'prepay' ? 'init' : 'prepay';
                    setOpenVisualSection(next);
                    if (next === 'prepay') setPreviewStage('prepay');
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>6. Screen 2: Slide-Up Pre-Payment Sheet (Wallet Shortfall &amp; UPI Repay Drawer)</span>
                  {openVisualSection === 'prepay' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'prepay' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={Boolean(pageConfig.showPrePaySheet)}
                          onChange={(e) => updatePageCfg('showPrePaySheet', e.target.checked)}
                          className="rounded text-indigo-600"
                        />
                        <span>Enable Slide-Up Pre-Payment Confirmation Sheet</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setPreviewStage('prepay')}
                        className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={12} />
                        <span>Preview Sheet</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sheet Header Title</label>
                        <input
                          type="text"
                          value={pageConfig.prePayTitle || ''}
                          onChange={(e) => updatePageCfg('prePayTitle', e.target.value)}
                          placeholder="Pay to {{brand.name}}"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Confirm Button Text &amp; Color</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={pageConfig.prePayButtonText || ''}
                            onChange={(e) => updatePageCfg('prePayButtonText', e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold"
                          />
                          <input
                            type="color"
                            value={pageConfig.prePayButtonColor || '#0284c7'}
                            onChange={(e) => updatePageCfg('prePayButtonColor', e.target.value)}
                            className="w-9 h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                          />
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={pageConfig.showWalletShortfallAlert !== false}
                        onChange={(e) => updatePageCfg('showWalletShortfallAlert', e.target.checked)}
                        className="rounded text-indigo-600"
                      />
                      <span>Show Red Wallet Balance Shortfall Alert</span>
                    </label>
                    {pageConfig.showWalletShortfallAlert !== false && (
                      <textarea
                        rows={2}
                        value={pageConfig.walletShortfallText || ''}
                        onChange={(e) => updatePageCfg('walletShortfallText', e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                      />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Wallet Row Label</label>
                        <input
                          type="text"
                          value={pageConfig.walletLabel || ''}
                          onChange={(e) => updatePageCfg('walletLabel', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Wallet Amount Text</label>
                        <input
                          type="text"
                          value={pageConfig.walletBalanceText || ''}
                          onChange={(e) => updatePageCfg('walletBalanceText', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Wallet Available Subtext</label>
                        <input
                          type="text"
                          value={pageConfig.walletAvailableText || ''}
                          onChange={(e) => updatePageCfg('walletAvailableText', e.target.value)}
                          placeholder="Available balance: ₹0"
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">UPI Option &amp; Badge Pill</label>
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            value={pageConfig.upiBadgeText || ''}
                            onChange={(e) => updatePageCfg('upiBadgeText', e.target.value)}
                            placeholder="UPI"
                            className="px-2 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-center"
                          />
                          <input
                            type="text"
                            value={pageConfig.upiOptionLabel || ''}
                            onChange={(e) => updatePageCfg('upiOptionLabel', e.target.value)}
                            placeholder="UPI"
                            className="col-span-2 px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 7. Screen 3: Payment Initialization Loader */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const next = openVisualSection === 'init' ? 'header' : 'init';
                    setOpenVisualSection(next);
                    if (next === 'init') setPreviewStage('init');
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <span>7. Screen 3: Payment Initialization Stepper Card (Before Payment Page)</span>
                  {openVisualSection === 'init' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {openVisualSection === 'init' && (
                  <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={Boolean(pageConfig.showInitScreen)}
                          onChange={(e) => updatePageCfg('showInitScreen', e.target.checked)}
                          className="rounded text-indigo-600"
                        />
                        <span>Show 4-Step Payment Initialization Loader Before Payment</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setPreviewStage('init')}
                        className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={12} />
                        <span>Preview Stepper</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Loader Title</label>
                        <input
                          type="text"
                          value={pageConfig.initTitle || ''}
                          onChange={(e) => updatePageCfg('initTitle', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Duration (ms)</label>
                        <input
                          type="number"
                          min={800}
                          max={5000}
                          step={200}
                          value={pageConfig.initDurationMs ?? 1800}
                          onChange={(e) => updatePageCfg('initDurationMs', Number(e.target.value) || 1800)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Accent Color</label>
                        <input
                          type="color"
                          value={pageConfig.initAccentColor || '#2563eb'}
                          onChange={(e) => updatePageCfg('initAccentColor', e.target.value)}
                          className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Loader Subtitle (Optional)
                      </label>
                      <input
                        type="text"
                        value={pageConfig.initSubtitle || ''}
                        onChange={(e) => updatePageCfg('initSubtitle', e.target.value)}
                        placeholder="Please wait while we prepare your secure payment session..."
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-[11px] font-semibold text-slate-600">Loader Step Lines</label>
                        <button
                          type="button"
                          onClick={() =>
                            updatePageCfg('initSteps', [
                              ...(pageConfig.initSteps || DEFAULT_BRAND_PAGE_CONFIG.initSteps),
                              'Preparing secure gateway...',
                            ])
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                        >
                          <Plus size={12} />
                          <span>Add Step</span>
                        </button>
                      </div>
                      {(pageConfig.initSteps || DEFAULT_BRAND_PAGE_CONFIG.initSteps).map((st, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="text-[11px] font-mono text-slate-400 w-4">{idx + 1}.</span>
                          <input
                            type="text"
                            value={st}
                            onChange={(e) => {
                              const next = [...(pageConfig.initSteps || DEFAULT_BRAND_PAGE_CONFIG.initSteps)];
                              next[idx] = e.target.value;
                              updatePageCfg('initSteps', next);
                            }}
                            className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                          />
                          {(pageConfig.initSteps || DEFAULT_BRAND_PAGE_CONFIG.initSteps).length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = (pageConfig.initSteps || DEFAULT_BRAND_PAGE_CONFIG.initSteps).filter(
                                  (_, i) => i !== idx
                                );
                                updatePageCfg('initSteps', next);
                              }}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                              title="Remove step"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Sticky Live Interactive Mobile Frame Preview */}
            <div className="lg:col-span-5 lg:sticky lg:top-4 bg-slate-900 rounded-3xl p-4 shadow-xl border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white pb-2 border-b border-slate-800">
                <span className="font-bold flex items-center gap-1.5">
                  <Smartphone size={14} className="text-emerald-400" />
                  <span>Live Mobile Preview ({editBrandName || activeBrand?.name})</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={previewScenario}
                    onChange={(e) =>
                      setPreviewScenario(e.target.value as 'full_breakdown' | 'standard_invoice' | 'partial_paid')
                    }
                    className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200 outline-hidden cursor-pointer"
                  >
                    <option value="full_breakdown">Loan Breakdown</option>
                    <option value="standard_invoice">Standard Slip</option>
                    <option value="partial_paid">Partial Paid</option>
                  </select>
                  <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-xl text-[10px]">
                    {[
                      { id: 'summary', label: '1. Card' },
                      { id: 'prepay', label: '2. Drawer' },
                      { id: 'init', label: '3. Init' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setPreviewStage(st.id as 'summary' | 'prepay' | 'init')}
                        className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                          previewStage === st.id
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className="rounded-2xl p-3 sm:p-4 overflow-y-auto max-h-[650px] border border-slate-700/60"
                style={{ backgroundColor: editBackgroundColor }}
              >
                <BrandVisualCheckoutView
                  previewMode
                  previewStage={previewStage}
                  onPreviewStageChange={setPreviewStage}
                  onOpenReceipt={() => {}}
                  brand={{
                    name: editBrandName || activeBrand?.name || 'VardanFunds',
                    logoUrl: editBrandLogo,
                    primaryColor: editBrandPrimary,
                    secondaryColor: editBrandSecondary,
                    backgroundColor: editBackgroundColor,
                    buttonColor: editButtonColor,
                    buttonText: pageConfig.primaryButtonText || editButtonText,
                  }}
                  pageConfig={pageConfig}
                  link={{
                    amount: previewScenario === 'standard_invoice' ? 369 : 11471,
                    loanAmount: previewScenario === 'standard_invoice' ? undefined : 6600,
                    disbursedAmount: previewScenario === 'standard_invoice' ? undefined : 3960,
                    loanTerm: pageConfig.defaultLoanTerm || '7 Days',
                    interestAmount: previewScenario === 'standard_invoice' ? undefined : 317,
                    overdueFeeAmount: previewScenario === 'standard_invoice' ? undefined : 4554,
                    paidAmount: previewScenario === 'partial_paid' ? 5000 : 0,
                    remainingAmount: previewScenario === 'partial_paid' ? 6471 : previewScenario === 'standard_invoice' ? 369 : 11471,
                    loanOrderNumber: '80316709361',
                    repaymentDate: '26/09/2026',
                    status: previewScenario === 'partial_paid' ? 'PARTIALLY_PAID' : 'PENDING',
                    panNumber: 'ABCDE1234F',
                    bankAccount: 'HDFC **** 4821',
                    executiveName: 'Vikram Mehta',
                  }}
                  customer={{
                    name: 'RAJESH SHARMA',
                    mobile: '7080000913',
                    panNumber: 'ABCDE1234F',
                    bankAccount: 'HDFC **** 4821',
                    executiveName: 'Vikram Mehta',
                  }}
                  activePayAmount={previewScenario === 'partial_paid' ? 6471 : previewScenario === 'standard_invoice' ? 369 : 11471}
                  onProceedPay={() => {}}
                />
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'editor' ? (
        <div className="space-y-4">
          {/* Quick Presets Bar */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 mr-1">Load Ready Preset:</span>
              <button
                onClick={() => handleApplyPreset(KARYALOAN_PRESET)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition"
              >
                ★ Loan Card (Photo Matching)
              </button>
              <button
                onClick={() => handleApplyPreset(EMBEDDED_BUTTON_PRESET)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
              >
                Card with Pay Button
              </button>
              <button
                onClick={() => handleApplyPreset(MINIMAL_PRESET)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
              >
                Minimal Repayment Slip
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => triggerPreview(templateHtml, activeBrand?.id)}
                disabled={previewLoading}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
              >
                <RefreshCw size={13} className={previewLoading ? 'animate-spin' : ''} />
                <span>Refresh Preview</span>
              </button>

              <button
                onClick={handleSaveTemplate}
                disabled={savingTemplate}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95"
              >
                <Save size={14} />
                <span>{savingTemplate ? 'Saving...' : 'Save Template'}</span>
              </button>
            </div>
          </div>

          {/* Variable quick-insert chips */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <Tag size={12} />
                <span>Click to Insert Placeholders at Cursor:</span>
              </span>
              <span className="text-[11px] text-slate-400">All fields automatically populate per customer &amp; link</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_TAGS.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => handleInsertTag(t.tag)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-600 text-xs font-mono font-medium transition shadow-2xs"
                  title={`Insert ${t.tag}`}
                >
                  {t.label} <span className="text-slate-400 text-[10px]">({t.tag})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Editor & Preview Split Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Code Editor */}
            <div className="bg-slate-900 rounded-3xl p-4 shadow-xl border border-slate-800 flex flex-col space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-800">
                <span className="font-mono font-bold text-emerald-400">Template HTML (Tailwind CSS)</span>
                <span className="text-[11px] text-slate-500">Supports pure HTML &amp; standard inline styles</span>
              </div>

              <textarea
                id="template-textarea"
                value={templateHtml}
                onChange={(e) => {
                  setTemplateHtml(e.target.value);
                  triggerPreview(e.target.value, activeBrand?.id);
                }}
                rows={22}
                className="w-full bg-slate-950 text-emerald-300 font-mono text-xs p-4 rounded-2xl border border-slate-800 outline-hidden resize-none leading-relaxed focus:border-indigo-500 transition selection:bg-indigo-500 selection:text-white"
                placeholder="Paste your HTML template code here..."
                spellCheck={false}
              />

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-400">
                  {templateHtml.length} characters • {templateHtml.split('\n').length} lines
                </span>
                <button
                  onClick={handleSaveTemplate}
                  disabled={savingTemplate}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95"
                >
                  <Save size={14} />
                  <span>{savingTemplate ? 'Saving...' : 'Save & Publish Template'}</span>
                </button>
              </div>
            </div>

            {/* Right: Live Preview */}
            <div className="bg-slate-100 rounded-3xl p-4 border border-slate-200 flex flex-col space-y-2">
              <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200">
                <span className="font-bold text-slate-700 flex items-center gap-1.5">
                  <Smartphone size={14} className="text-slate-500" />
                  <span>Live Card Preview ({activeBrand?.name})</span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Real-time Render
                </span>
              </div>

              <div className="flex-1 bg-white rounded-2xl p-4 shadow-sm border border-slate-200 overflow-y-auto max-h-[580px] flex items-center justify-center">
                {previewLoading ? (
                  <div className="flex flex-col items-center gap-2 py-12 text-slate-400">
                    <RefreshCw className="animate-spin" size={24} />
                    <span className="text-xs font-semibold">Updating preview...</span>
                  </div>
                ) : previewHtml ? (
                  <div className="w-full" dangerouslySetInnerHTML={{ __html: previewHtml }} />
                ) : (
                  <div className="text-center py-12 text-xs text-slate-400">
                    No template loaded. Click a preset above to load a card layout.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Brand Settings & Color Form */
        <form onSubmit={handleSaveBrandSettings} className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">Brand Identity &amp; Colors</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Set brand name, logo, primary gradient colors, and custom status text shown to customers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Brand Name</label>
              <input
                type="text"
                value={editBrandName}
                onChange={(e) => setEditBrandName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold outline-hidden focus:border-indigo-500"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Logo Image URL</label>
              <input
                type="text"
                value={editBrandLogo}
                onChange={(e) => setEditBrandLogo(e.target.value)}
                placeholder="https://example.com/logo.png"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs outline-hidden focus:border-indigo-500 font-mono"
              />
            </div>

            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-bold text-slate-700">
                Brand Custom Domain (Optional — Default Domain Also Always Works)
              </label>
              <input
                type="text"
                value={editCustomDomain}
                onChange={(e) => setEditCustomDomain(e.target.value)}
                placeholder="pay.yourbrand.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs outline-hidden focus:border-indigo-500 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Primary Theme Color</label>
              <div className="flex gap-2">
                <input
                  type="color"
                  value={editBrandPrimary}
                  onChange={(e) => setEditBrandPrimary(e.target.value)}
                  className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                />
                <input
                  type="text"
                  value={editBrandPrimary}
                  onChange={(e) => setEditBrandPrimary(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Secondary Gradient Color</label>
              <div className="flex gap-2">
                <input
                  type="color"
                  value={editBrandSecondary}
                  onChange={(e) => setEditBrandSecondary(e.target.value)}
                  className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                />
                <input
                  type="text"
                  value={editBrandSecondary}
                  onChange={(e) => setEditBrandSecondary(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Pay Button Color</label>
              <div className="flex gap-2">
                <input
                  type="color"
                  value={editButtonColor}
                  onChange={(e) => setEditButtonColor(e.target.value)}
                  className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                />
                <input
                  type="text"
                  value={editButtonColor}
                  onChange={(e) => setEditButtonColor(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Pay Button Text</label>
              <input
                type="text"
                value={editButtonText}
                onChange={(e) => setEditButtonText(e.target.value)}
                placeholder="PAY NOW"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold outline-hidden focus:border-indigo-500 uppercase"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Customer Post-Payment Screens</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Success Screen Title</label>
                <input
                  type="text"
                  value={editSuccessTitle}
                  onChange={(e) => setEditSuccessTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Success Screen Subtitle</label>
                <input
                  type="text"
                  value={editSuccessMsg}
                  onChange={(e) => setEditSuccessMsg(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Failed Screen Title</label>
                <input
                  type="text"
                  value={editFailedTitle}
                  onChange={(e) => setEditFailedTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Failed Screen Subtitle</label>
                <input
                  type="text"
                  value={editFailedMsg}
                  onChange={(e) => setEditFailedMsg(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>
          </div>

          {/* ============================================================== */}
          {/* WHATSAPP & SOCIAL SHARE LINK PREVIEW CUSTOMIZATION             */}
          {/* ============================================================== */}
          <div className="border-t border-slate-100 pt-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  WhatsApp &amp; Social Share Card Customization
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize the exact preview card title, snippet, and image that shows when links are shared on WhatsApp or social networks.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold border border-emerald-200">
                OpenGraph 2.0 Live
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Form Fields (7 cols) */}
              <div className="lg:col-span-7 space-y-3.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">WhatsApp Preview Title</label>
                    <span className="text-[10px] text-slate-400">Supports &#123;&#123;brandName&#125;&#125;, &#123;&#123;amount&#125;&#125;</span>
                  </div>
                  <input
                    type="text"
                    value={editOgTitle}
                    onChange={(e) => setEditOgTitle(e.target.value)}
                    placeholder="{{brandName}} - Secure Payment Request ({{amount}})"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">WhatsApp Preview Description</label>
                    <span className="text-[10px] text-slate-400">Supports &#123;&#123;customerName&#125;&#125;, &#123;&#123;orderNo&#125;&#125;</span>
                  </div>
                  <textarea
                    rows={2}
                    value={editOgDescription}
                    onChange={(e) => setEditOgDescription(e.target.value)}
                    placeholder="Official payment link for {{customerName}} • Ref: #{{orderNo}}. Click to pay safely."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs outline-hidden focus:border-emerald-500 leading-relaxed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Thumbnail / Card Image URL</label>
                  <input
                    type="text"
                    value={editOgImageUrl}
                    onChange={(e) => setEditOgImageUrl(e.target.value)}
                    placeholder="https://images.unsplash.com/... or brand logo URL"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono outline-hidden focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 block">Recommended aspect ratio: 1.91:1 (e.g. 1200x630 or 800x420)</span>
                </div>
              </div>

              {/* Live WhatsApp Card Simulator (5 cols) */}
              <div className="lg:col-span-5 bg-slate-900 rounded-2xl p-4 border border-slate-800 text-slate-100 shadow-md space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
                  <span>WhatsApp Chat Bubble Simulator</span>
                  <span className="text-slate-400">Preview</span>
                </div>

                {/* WhatsApp Chat Bubble */}
                <div className="bg-[#054740]/80 rounded-2xl p-3 border border-emerald-900/50 shadow-inner space-y-2 text-slate-200">
                  {/* Card Thumbnail */}
                  {editOgImageUrl ? (
                    <div className="h-32 w-full rounded-xl overflow-hidden bg-slate-950 border border-emerald-800/40 relative">
                      <img
                        src={editOgImageUrl}
                        alt="WhatsApp Card Preview"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    </div>
                  ) : (
                    <div className="h-28 w-full rounded-xl bg-slate-950 flex items-center justify-center text-slate-600 text-xs border border-emerald-800/40">
                      No Preview Image Set
                    </div>
                  )}

                  {/* Card Content Snippet */}
                  <div className="bg-[#022c22]/90 p-2.5 rounded-xl border border-emerald-800/50 space-y-1">
                    <div className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                      {window.location.hostname || 'payment.portal'}
                    </div>
                    <div className="text-xs font-bold text-white line-clamp-2">
                      {editOgTitle
                        ? editOgTitle
                            .replace(/{{brandName}}/g, editBrandName || 'Samvit')
                            .replace(/{{customerName}}/g, 'Rajesh Sharma')
                            .replace(/{{amount}}/g, '₹2,500.00')
                            .replace(/{{orderNo}}/g, 'ORD-9821A')
                        : `${editBrandName || 'Samvit'} - Secure Payment Request (₹2,500.00)`}
                    </div>
                    <div className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                      {editOgDescription
                        ? editOgDescription
                            .replace(/{{brandName}}/g, editBrandName || 'Samvit')
                            .replace(/{{customerName}}/g, 'Rajesh Sharma')
                            .replace(/{{amount}}/g, '₹2,500.00')
                            .replace(/{{orderNo}}/g, 'ORD-9821A')
                        : 'Official payment link for Rajesh Sharma • Ref: #ORD-9821A. Click to pay safely.'}
                    </div>
                  </div>

                  {/* Link Text Message */}
                  <div className="text-[11px] text-emerald-300 font-mono break-all pt-1">
                    https://{window.location.host || 'your-domain'}/{activeBrand?.slug || 'pay'}/PAY8F72K9
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingBrandSettings}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition flex items-center gap-2 shadow-xs"
            >
              <Save size={14} />
              <span>{savingBrandSettings ? 'Saving...' : 'Save Brand Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* AI Master Prompt Guide Modal */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-purple-700 font-black">
                <Sparkles size={20} />
                <span className="text-base">Convert Any Screenshot to Template with AI</span>
              </div>
              <button onClick={() => setAiModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <p className="font-semibold text-slate-800">Follow these 3 simple steps to create any custom design:</p>
              <ol className="list-decimal pl-4 space-y-1.5 font-medium">
                <li>Take a screenshot or photo of any loan card / payment UI design you want.</li>
                <li>
                  Open <strong>ChatGPT</strong>, <strong>Claude</strong>, or <strong>Gemini</strong>, attach your screenshot, and paste the Master Prompt below.
                </li>
                <li>Copy the AI's generated HTML code and paste it right into this editor, then click <strong>Save Template</strong>!</li>
              </ol>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Master Prompt (Copy &amp; Paste with Screenshot):</label>
              <textarea
                readOnly
                value={MASTER_AI_PROMPT}
                rows={11}
                className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-700 outline-hidden resize-none leading-relaxed select-all"
              />
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleCopyPrompt();
                  setAiModalOpen(false);
                }}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm"
              >
                <Copy size={13} />
                <span>Copy Master Prompt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create New Brand Modal */}
      {brandModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Create New Brand</h3>
              <button onClick={() => setBrandModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBrand} className="space-y-3.5">
              {newBrandError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{newBrandError}</span>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Brand Name</label>
                <input
                  type="text"
                  placeholder="e.g. Karya Loan"
                  value={newBrandName}
                  onChange={(e) => {
                    setNewBrandName(e.target.value);
                    if (!newBrandSlug) {
                      setNewBrandSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''));
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold outline-hidden focus:border-indigo-500"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">URL Slug</label>
                <input
                  type="text"
                  placeholder="e.g. karyaloan"
                  value={newBrandSlug}
                  onChange={(e) => setNewBrandSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono outline-hidden focus:border-indigo-500"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Primary Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={newBrandPrimaryColor}
                    onChange={(e) => setNewBrandPrimaryColor(e.target.value)}
                    className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                  />
                  <input
                    type="text"
                    value={newBrandPrimaryColor}
                    onChange={(e) => setNewBrandPrimaryColor(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBrandModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingBrand}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition active:scale-95 flex items-center gap-1.5"
                >
                  {creatingBrand ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Creating Brand...</span>
                    </>
                  ) : (
                    <span>Create Brand</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
