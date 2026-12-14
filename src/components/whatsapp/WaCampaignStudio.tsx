import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Megaphone, Paperclip, Send, Square, Users, X } from 'lucide-react';
import { api } from '../../services/api.js';
import {
  NoticeTemplate,
  PaymentLink,
  WhatsAppAccount,
  WhatsAppCampaignRecord,
} from '../../types/index.js';

interface WaCampaignStudioProps {
  accounts: WhatsAppAccount[];
  recommendedId: string | null;
  templates: NoticeTemplate[];
  campaigns: WhatsAppCampaignRecord[];
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
}

export const WaCampaignStudio: React.FC<WaCampaignStudioProps> = ({
  accounts,
  recommendedId,
  templates,
  campaigns,
  onRefresh,
  onNotice,
}) => {
  const [mode, setMode] = useState<'single' | 'campaign'>('campaign');

  // Single 1-to-1 Dispatch
  const [qsAccountId, setQsAccountId] = useState(recommendedId || '');
  const [qsPhone, setQsPhone] = useState('');
  const [qsName, setQsName] = useState('');
  const [qsBody, setQsBody] = useState('');
  const [qsSending, setQsSending] = useState(false);
  const [qsAttach, setQsAttach] = useState<{ dataUrl: string; type: 'image' | 'document'; fileName: string } | null>(
    null
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Smart Campaign Builder
  const [allLinks, setAllLinks] = useState<PaymentLink[]>([]);
  const [audienceFilter, setAudienceFilter] = useState<
    'pending_all' | 'overdue_dpd' | 'partial' | 'settlement' | 'manual_list'
  >('pending_all');
  const [campName, setCampName] = useState(`Recovery Follow-Up ${new Date().toLocaleDateString('en-GB')}`);
  const [autoRotatePool, setAutoRotatePool] = useState(true);
  const [campAccountId, setCampAccountId] = useState('');
  const [delaySeconds, setDelaySeconds] = useState(5);
  const [manualNumbers, setManualNumbers] = useState('');
  const [campMessage, setCampMessage] = useState(
    'Dear {{customer_name}}, your {{brand_name}} payment of Rs {{amount}} (Order #{{order_number}}) is due. Pay securely here: {{payment_link}}'
  );
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    api
      .getPaymentLinks({ status: 'ALL' })
      .then((res) => setAllLinks(res.links || []))
      .catch(() => {});
  }, []);

  const campaignTargets = useMemo(() => {
    const origin = window.location.origin;
    if (audienceFilter === 'manual_list') {
      return manualNumbers
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter((s) => s.replace(/\D/g, '').length >= 10)
        .map((phone) => ({
          phone,
          customerName: 'Customer',
          body: campMessage
            .replace(/\{\{customer_name\}\}/gi, 'Customer')
            .replace(/\{\{amount\}\}/gi, '')
            .replace(/\{\{brand_name\}\}/gi, 'AppAssistServices')
            .replace(/\{\{order_number\}\}/gi, '')
            .replace(/\{\{payment_link\}\}/gi, origin),
        }));
    }

    const filtered = allLinks.filter((l) => {
      if (l.isEnabled === false) return false;
      if (!l.customerMobile || l.customerMobile.replace(/\D/g, '').length < 10) return false;
      if (l.status === 'SUCCESS') return false;
      if (audienceFilter === 'overdue_dpd') return (l.dpdInfo?.dpdDays || 0) > 0;
      if (audienceFilter === 'partial') return l.status === 'PARTIALLY_PAID' || Boolean(l.allowPartialPayment);
      if (audienceFilter === 'settlement') return l.linkType === 'settlement';
      return ['CREATED', 'PENDING', 'PARTIALLY_PAID'].includes(l.status);
    });

    const dedup = new Map<string, PaymentLink>();
    for (const l of filtered) {
      const key = l.customerMobile!.replace(/\D/g, '').slice(-10);
      if (!dedup.has(key)) dedup.set(key, l);
    }

    return Array.from(dedup.values()).map((l) => {
      const shortUrl = `${origin}/s/${l.shortCode || l.token}`;
      const rendered = campMessage
        .replace(/\{\{customer_name\}\}/gi, l.customerName || 'Customer')
        .replace(/\{\{amount\}\}/gi, String(l.remainingAmount ?? l.amountFormatted))
        .replace(/\{\{brand_name\}\}/gi, l.brandName || 'AppAssistServices')
        .replace(/\{\{order_number\}\}/gi, l.loanOrderNumber || l.merchantOrderNo)
        .replace(/\{\{payment_link\}\}/gi, shortUrl);
      return {
        phone: l.customerMobile!,
        customerId: l.customerId,
        customerName: l.customerName,
        linkToken: l.token,
        body: rendered,
      };
    });
  }, [allLinks, audienceFilter, manualNumbers, campMessage]);

  const handleQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qsPhone.trim() || (!qsBody.trim() && !qsAttach)) return;
    setQsSending(true);
    onNotice(null);
    try {
      await api.sendWaMessage({
        accountId: qsAccountId || recommendedId || undefined,
        phone: qsPhone.trim(),
        body: qsBody.trim(),
        customerName: qsName.trim() || undefined,
        mediaDataUrl: qsAttach?.dataUrl,
        mediaType: qsAttach?.type,
        fileName: qsAttach?.fileName,
      });
      onNotice({ type: 'success', text: `WhatsApp message dispatched to ${qsPhone}.` });
      setQsBody('');
      setQsAttach(null);
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to send WhatsApp message.' });
    } finally {
      setQsSending(false);
    }
  };

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (campaignTargets.length === 0) {
      onNotice({ type: 'error', text: 'Select an audience with at least 1 valid mobile number.' });
      return;
    }
    setLaunching(true);
    onNotice(null);
    try {
      await api.startWaCampaign({
        name: campName.trim() || 'Recovery Campaign',
        accountId: autoRotatePool ? undefined : campAccountId || undefined,
        autoRotatePool,
        delaySeconds,
        targets: campaignTargets,
      });
      onNotice({
        type: 'success',
        text: `Campaign queued for ${campaignTargets.length} recipients with ${delaySeconds}s anti-ban pacing.`,
      });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to launch campaign.' });
    } finally {
      setLaunching(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      onNotice({ type: 'error', text: 'Attachment must be under 6 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setQsAttach({
        dataUrl: String(reader.result || ''),
        type: file.type.startsWith('image/') ? 'image' : 'document',
        fileName: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setMode('campaign')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
            mode === 'campaign' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Megaphone size={13} /> Smart Pool-Rotated Campaign
        </button>
        <button
          type="button"
          onClick={() => setMode('single')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
            mode === 'single' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Send size={13} /> Single Direct Dispatch
        </button>
      </div>

      {mode === 'single' ? (
        <form onSubmit={handleQuickSend} className="bg-white border border-slate-200 rounded-xl p-5 max-w-2xl space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Direct 1-to-1 WhatsApp Message</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Send text, QR image, or PDF document directly from any connected WhatsApp sender.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sender Number</label>
              <select
                value={qsAccountId}
                onChange={(e) => setQsAccountId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="">Auto-Pick Least-Used Connected Sender</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.status} · {a.sentLast24h || 0}/{a.dailyLimit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Mobile</label>
              <input
                type="text"
                required
                value={qsPhone}
                onChange={(e) => setQsPhone(e.target.value)}
                placeholder="9876543210 or 919876543210"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Name (Optional)</label>
              <input
                type="text"
                value={qsName}
                onChange={(e) => setQsName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Load Template</label>
              <select
                defaultValue=""
                onChange={(e) => {
                  const tmpl = templates.find((t) => t.id === e.target.value);
                  if (tmpl) setQsBody(tmpl.content);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="">-- Optional Notice Template --</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message Caption / Body</label>
            <textarea
              rows={4}
              value={qsBody}
              onChange={(e) => setQsBody(e.target.value)}
              placeholder="Write WhatsApp message..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                className="hidden"
                onChange={handleFilePick}
              />
              {qsAttach ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-slate-100 border border-slate-200 rounded-lg">
                  {qsAttach.type === 'image' ? <ImageIcon size={13} /> : <FileText size={13} />}
                  <span className="truncate max-w-[200px]">{qsAttach.fileName}</span>
                  <button type="button" onClick={() => setQsAttach(null)} className="text-slate-500 hover:text-rose-600 cursor-pointer">
                    <X size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Paperclip size={13} /> Attach Image / PDF
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={qsSending}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={13} /> {qsSending ? 'Sending...' : 'Send Now'}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Campaign Builder */}
          <form onSubmit={handleLaunchCampaign} className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Anti-Ban Pool-Rotated Broadcast</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically pulls borrowers with unpaid links and spreads sends across ready WhatsApp numbers.
                </p>
              </div>
              <div className="text-xs font-semibold text-teal-700 tabular-nums shrink-0 inline-flex items-center gap-1">
                <Users size={14} /> {campaignTargets.length} Recipients
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Campaign Name</label>
                <input
                  type="text"
                  required
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Audience</label>
                <select
                  value={audienceFilter}
                  onChange={(e) => setAudienceFilter(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="pending_all">All Unpaid Payment Links</option>
                  <option value="overdue_dpd">Overdue Borrowers (DPD &gt; 0)</option>
                  <option value="partial">Partial / EMI Follow-Ups</option>
                  <option value="settlement">Settlement (OTS) Offers</option>
                  <option value="manual_list">Custom Mobile List (Paste)</option>
                </select>
              </div>
            </div>

            {audienceFilter === 'manual_list' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Paste Mobile Numbers (one per line or comma-separated)</label>
                <textarea
                  rows={3}
                  value={manualNumbers}
                  onChange={(e) => setManualNumbers(e.target.value)}
                  placeholder="9876543210&#10;9811223344"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 mb-1.5">
                  <input
                    type="checkbox"
                    checked={autoRotatePool}
                    onChange={(e) => setAutoRotatePool(e.target.checked)}
                  />
                  Auto-Rotate Across All Connected Senders (Anti-Ban)
                </label>
                {!autoRotatePool && (
                  <select
                    value={campAccountId}
                    onChange={(e) => setCampAccountId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="">Pick Sender Number</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} ({a.sentLast24h || 0}/{a.dailyLimit})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Delay Between Msgs (Sec)</label>
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Broadcast Message ({'{{customer_name}}, {{amount}}, {{brand_name}}, {{order_number}}, {{payment_link}}'})
              </label>
              <textarea
                rows={4}
                required
                value={campMessage}
                onChange={(e) => setCampMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={launching || campaignTargets.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Megaphone size={14} /> {launching ? 'Starting Queue...' : `Start Broadcast (${campaignTargets.length})`}
            </button>
          </form>

          {/* Campaign Run History */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Recent Campaign Runs</h3>
            {campaigns.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No campaigns executed yet. Launch a paced broadcast on the left to see live delivery progress.
              </div>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto">
                {campaigns.map((camp) => (
                  <div key={camp.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{camp.name}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {new Date(camp.createdAt).toLocaleString()} · by {camp.createdBy}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-semibold ${
                            camp.status === 'COMPLETED'
                              ? 'text-emerald-700'
                              : camp.status === 'RUNNING'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {camp.status}
                        </span>
                        {camp.status === 'RUNNING' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.stopWaCampaign(camp.id);
                              await onRefresh();
                            }}
                            className="p-1 text-rose-700 bg-rose-50 border border-rose-200 rounded cursor-pointer"
                            title="Stop Campaign"
                          >
                            <Square size={11} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-center text-[11px] tabular-nums bg-white p-2 rounded-lg border border-slate-200">
                      <div>
                        <div className="text-slate-400">Total</div>
                        <div className="font-bold text-slate-900">{camp.totalTargets}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Sent</div>
                        <div className="font-bold text-emerald-700">{camp.sentCount}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Skipped</div>
                        <div className="font-bold text-amber-700">{camp.skippedCount}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Failed</div>
                        <div className="font-bold text-rose-700">{camp.failedCount}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
