import React from 'react';
import { Award, Stamp, Upload } from 'lucide-react';
import { NocDesignerConfig } from '../types/index.js';

interface NocDesignerPanelProps {
  config: NocDesignerConfig;
  onChange: (updated: NocDesignerConfig) => void;
}

export const NocDesignerPanel: React.FC<NocDesignerPanelProps> = ({ config, onChange }) => {
  const handleImageUpload = (
    field: 'customStampImageUrl' | 'customSignatureImageUrl',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...config, [field]: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const previewBody = (config.nocBodyTemplate || '')
    .replace(/\{\{customer_name\}\}/g, 'Rajesh Kumar')
    .replace(/\{\{loan_number\}\}/g, 'LN-2026-8841')
    .replace(/\{\{paid_amount\}\}/g, '3,000.00')
    .replace(/\{\{original_amount\}\}/g, '5,000.00')
    .replace(/\{\{brand_name\}\}/g, 'Samvit FinServe')
    .replace(/\{\{utr_number\}\}/g, '412345678901');

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Controls */}
      <div className="xl:col-span-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Standard Receipt Title</label>
            <input
              type="text"
              value={config.receiptTitle}
              onChange={(e) => onChange({ ...config, receiptTitle: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">OTS Settlement NOC Title</label>
            <input
              type="text"
              value={config.nocTitle}
              onChange={(e) => onChange({ ...config, nocTitle: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Sub-Header Line</label>
            <input
              type="text"
              value={config.subHeader}
              onChange={(e) => onChange({ ...config, subHeader: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Watermark Text</label>
            <input
              type="text"
              value={config.watermarkText || ''}
              onChange={(e) => onChange({ ...config, watermarkText: e.target.value })}
              placeholder="e.g. OFFICIAL CLEARANCE"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            NOC Clearance Body Template
          </label>
          <textarea
            rows={3}
            value={config.nocBodyTemplate}
            onChange={(e) => onChange({ ...config, nocBodyTemplate: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
          <p className="text-[11px] text-slate-400 mt-1">
            Available tags: {'{{customer_name}}'}, {'{{loan_number}}'}, {'{{paid_amount}}'}, {'{{original_amount}}'}, {'{{brand_name}}'}, {'{{utr_number}}'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Official Stamp Style</label>
            <select
              value={config.stampStyle}
              onChange={(e) => onChange({ ...config, stampStyle: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            >
              <option value="circular_seal">Circular Company Seal</option>
              <option value="rectangular_approved">Rectangular Approved Stamp</option>
              <option value="double_ring_paid">Double Ring Paid Seal</option>
              <option value="custom_image">Custom Uploaded Stamp Image</option>
              <option value="none">No Stamp</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Stamp Text</label>
            <input
              type="text"
              value={config.stampLabel}
              onChange={(e) => onChange({ ...config, stampLabel: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Border & Theme</label>
            <div className="flex gap-2">
              <select
                value={config.borderStyle}
                onChange={(e) => onChange({ ...config, borderStyle: e.target.value as any })}
                className="flex-1 px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="executive_double">Executive Double</option>
                <option value="classic_legal">Classic Legal</option>
                <option value="modern_minimal">Modern Minimal</option>
              </select>
              <input
                type="color"
                value={config.accentColor}
                onChange={(e) => onChange({ ...config, accentColor: e.target.value })}
                className="w-9 h-9 p-0.5 border border-slate-200 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Signatory Name</label>
            <input
              type="text"
              value={config.authorizedSignatoryName}
              onChange={(e) => onChange({ ...config, authorizedSignatoryName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Signatory Designation</label>
            <input
              type="text"
              value={config.signatureTitle}
              onChange={(e) => onChange({ ...config, signatureTitle: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Stamp size={14} /> Upload Custom Stamp PNG
            </span>
            <input type="file" accept="image/*" onChange={(e) => handleImageUpload('customStampImageUrl', e)} className="hidden" />
            <span className="text-[11px] text-teal-700 font-semibold">Browse</span>
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Upload size={14} /> Upload Signature PNG
            </span>
            <input type="file" accept="image/*" onChange={(e) => handleImageUpload('customSignatureImageUrl', e)} className="hidden" />
            <span className="text-[11px] text-teal-700 font-semibold">Browse</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Footer Terms & Disclaimer</label>
          <input
            type="text"
            value={config.termsFooter}
            onChange={(e) => onChange({ ...config, termsFooter: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
      </div>

      {/* Live Preview */}
      <div className="xl:col-span-6">
        <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
          Live Document Preview (Settlement NOC)
        </div>
        <div
          className={`bg-white p-6 rounded-xl relative overflow-hidden ${
            config.borderStyle === 'executive_double'
              ? 'border-4 border-double'
              : config.borderStyle === 'classic_legal'
              ? 'border-2'
              : 'border'
          }`}
          style={{ borderColor: config.accentColor || '#0f766e' }}
        >
          {config.watermarkText && (
            <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.05] -rotate-12 text-3xl font-black tracking-widest uppercase">
              {config.watermarkText}
            </div>
          )}

          <div className="relative z-10 space-y-4">
            <div className="flex items-start justify-between border-b pb-3" style={{ borderColor: `${config.accentColor}30` }}>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: config.accentColor }}>
                  {config.subHeader}
                </div>
                <h4 className="text-base font-extrabold text-slate-900 mt-0.5">{config.nocTitle}</h4>
              </div>
              <Award size={24} style={{ color: config.accentColor }} />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-500">Borrower:</span>{' '}
                <strong className="text-slate-900">Rajesh Kumar</strong>
              </div>
              <div>
                <span className="text-slate-500">Loan Ref:</span>{' '}
                <strong className="font-mono text-slate-900">LN-2026-8841</strong>
              </div>
              <div>
                <span className="text-slate-500">Settled Paid:</span>{' '}
                <strong className="font-mono text-emerald-700">₹3,000.00</strong>
              </div>
              <div>
                <span className="text-slate-500">Waiver Benefit:</span>{' '}
                <strong className="font-mono text-slate-900">₹2,000.00</strong>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{previewBody}</p>

            <div className="flex items-end justify-between pt-4 border-t border-slate-100">
              {/* Stamp Preview */}
              <div>
                {config.stampStyle === 'custom_image' && config.customStampImageUrl ? (
                  <img src={config.customStampImageUrl} alt="Stamp" className="h-16 object-contain opacity-90" />
                ) : config.stampStyle === 'rectangular_approved' ? (
                  <div
                    className="px-3 py-1.5 border-2 rounded font-black text-[11px] tracking-widest uppercase -rotate-6 inline-block"
                    style={{ borderColor: config.accentColor, color: config.accentColor }}
                  >
                    {config.stampLabel}
                  </div>
                ) : config.stampStyle !== 'none' ? (
                  <div
                    className={`w-20 h-20 rounded-full flex items-center justify-center text-center p-2 -rotate-12 ${
                      config.stampStyle === 'double_ring_paid' ? 'border-4 border-double' : 'border-2'
                    }`}
                    style={{ borderColor: config.accentColor, color: config.accentColor }}
                  >
                    <span className="text-[9px] font-black uppercase leading-tight">{config.stampLabel}</span>
                  </div>
                ) : null}
              </div>

              {/* Signature Preview */}
              <div className="text-right">
                {config.customSignatureImageUrl && (
                  <img src={config.customSignatureImageUrl} alt="Signature" className="h-10 ml-auto mb-1 object-contain" />
                )}
                <div className="text-xs font-bold text-slate-900">{config.authorizedSignatoryName}</div>
                <div className="text-[11px] text-slate-500">{config.signatureTitle}</div>
              </div>
            </div>

            <div className="text-[10px] text-slate-400 border-t border-slate-100 pt-2">{config.termsFooter}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
