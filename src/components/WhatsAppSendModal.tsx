import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  Send,
  X,
  AlertTriangle,
  Zap,
} from 'lucide-react';
import { api } from '../services/api.js';
import { AlertEventKey, PaymentLink, WhatsAppAccount, WhatsAppQuickReply } from '../types/index.js';

interface WhatsAppSendModalProps {
  link: PaymentLink;
  onClose: () => void;
  onSent?: () => void;
}

export const WhatsAppSendModal: React.FC<WhatsAppSendModalProps> = ({ link, onClose, onSent }) => {
  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [recommendedId, setRecommendedId] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [urlChoice, setUrlChoice] = useState<'short' | 'full' | 'custom'>('short');
  const [templateKey, setTemplateKey] = useState<AlertEventKey>(
    link.linkType === 'settlement' ? 'settlement_closed' : 'link_created'
  );
  const [alertsTemplates, setAlertsTemplates] = useState<Record<string, string>>({});
  const [quickReplies, setQuickReplies] = useState<WhatsAppQuickReply[]>([]);
  const [phone, setPhone] = useState(link.customerMobile || '');
  const [messageBody, setMessageBody] = useState('');
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const origin = window.location.origin;
  const fullUrl = link.publicUrl?.startsWith('http')
    ? link.publicUrl
    : `${origin}${link.publicUrl || `/${link.brandSlug || 'pay'}/pay/${link.token}`}`;
  const shortUrl = link.shortUrl
    ? link.shortUrl.startsWith('http')
      ? link.shortUrl
      : `${origin}${link.shortUrl}`
    : `${origin}/s/${link.shortCode || link.token}`;
  const customUrl = link.customDomainUrl || fullUrl;

  const chosenUrl = urlChoice === 'short' ? shortUrl : urlChoice === 'custom' ? customUrl : fullUrl;

  const renderVariables = (raw: string, targetUrl: string) =>
    raw
      .replace(/\{\{customer_name\}\}/gi, link.customerName || 'Customer')
      .replace(/\{\{amount\}\}/gi, link.amountFormatted || String(link.amount))
      .replace(/\{\{brand_name\}\}/gi, link.brandName || 'AppAssistServices')
      .replace(/\{\{payment_link\}\}/gi, targetUrl)
      .replace(/\{\{order_number\}\}/gi, link.loanOrderNumber || link.merchantOrderNo)
      .replace(/\{\{remaining_amount\}\}/gi, String(link.remainingAmount ?? link.amountFormatted));

  const applyTemplate = (key: AlertEventKey, targetUrl: string, templatesMap: Record<string, string>) => {
    const raw =
      templatesMap[key] ||
      `Dear {{customer_name}}, your payment of Rs {{amount}} ({{brand_name}}) is ready. Pay securely here: {{payment_link}}`;
    setMessageBody(renderVariables(raw, targetUrl));
  };

  useEffect(() => {
    Promise.all([
      api.getWaAccounts(),
      api.getSettings(),
      api.getWaQuickReplies().catch(() => ({ quickReplies: [] })),
    ])
      .then(([waRes, settingsRes, qrRes]) => {
        const list: WhatsAppAccount[] = waRes.accounts || [];
        setAccounts(list);
        setRecommendedId(waRes.recommendedAccountId || null);
        setQuickReplies(qrRes.quickReplies || []);
        if (waRes.recommendedAccountId) {
          setSelectedAccountId(waRes.recommendedAccountId);
        } else if (list[0]) {
          setSelectedAccountId(list[0].id);
        }
        const tplMap = settingsRes.settings?.alertsConfig?.templates || {};
        setAlertsTemplates(tplMap);
        applyTemplate(templateKey, chosenUrl, tplMap);
      })
      .catch(() => {
        applyTemplate(templateKey, chosenUrl, {});
      });
  }, []);

  // Re-render when template or URL type changes
  useEffect(() => {
    applyTemplate(templateKey, chosenUrl, alertsTemplates);
  }, [templateKey, urlChoice]);

  const selectedAcc = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || null,
    [accounts, selectedAccountId]
  );

  const handleInSiteSend = async () => {
    if (!phone.trim() || !messageBody.trim()) return;
    setSending(true);
    setStatusMsg(null);
    try {
      await api.sendWaMessage({
        accountId: selectedAccountId || undefined,
        phone: phone.trim(),
        body: messageBody.trim(),
        customerId: link.customerId,
        customerName: link.customerName,
        linkToken: link.token,
        templateUsed: templateKey,
      });
      setStatusMsg({ type: 'success', text: `Sent successfully via ${selectedAcc?.label || 'WhatsApp CRM'}!` });
      onSent?.();
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to send via WhatsApp CRM.' });
    } finally {
      setSending(false);
    }
  };

  const cleanPhone = phone.replace(/\D/g, '');
  const waMeHref = `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(
    messageBody
  )}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageSquare size={18} className="text-teal-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Send Payment Link on WhatsApp</h3>
              <p className="text-xs text-slate-500">
                {link.customerName} · ₹{link.amountFormatted} · Select sender with healthy 24h quota
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Sender Pool Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-800">
              Available WhatsApp Senders (24h Count & Cooling Period)
            </label>
            {accounts.length === 0 ? (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                <AlertTriangle size={14} />
                No WhatsApp CRM senders connected yet. Pair a number in "WhatsApp Web CRM" or use direct Web WhatsApp fallback below.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {accounts.map((acc) => {
                  const isSel = selectedAccountId === acc.id;
                  const isRec = recommendedId === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setSelectedAccountId(acc.id)}
                      className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                        isSel ? 'border-teal-600 bg-teal-50/50' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{acc.label}</span>
                        {isRec && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-teal-600 text-white rounded inline-flex items-center gap-1 shrink-0">
                            <Zap size={10} /> Best
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 tabular-nums">
                        <span>24h: {acc.sentLast24h || 0}/{acc.dailyLimit}</span>
                        {acc.canSendNow ? (
                          <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 size={11} /> Cooling Ready
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                            <Clock size={11} /> {acc.cooldownRemainingSec ? `${acc.cooldownRemainingSec}s` : acc.status}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recipient + URL Format + Template */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Mobile</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Link URL Format</label>
              <select
                value={urlChoice}
                onChange={(e) => setUrlChoice(e.target.value as any)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="short">Short Link (/s/{link.shortCode || '...'})</option>
                <option value="full">Full Branded URL</option>
                {link.customDomainUrl && <option value="custom">Custom Domain URL</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Message Template</label>
              <select
                value={templateKey}
                onChange={(e) => setTemplateKey(e.target.value as AlertEventKey)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="link_created">New Payment Link</option>
                <option value="payment_reminder">Payment Reminder</option>
                <option value="partial_payment">Partial / EMI Follow-up</option>
                <option value="settlement_closed">Settlement Offer / NOC</option>
              </select>
            </div>
          </div>

          {quickReplies.length > 0 && (
            <div>
              <span className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Quick Reply Shortcuts
              </span>
              <div className="flex flex-wrap gap-1.5">
                {quickReplies.map((qr) => (
                  <button
                    key={qr.id}
                    type="button"
                    onClick={() => setMessageBody(renderVariables(qr.body, chosenUrl))}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-teal-50 hover:text-teal-700 border border-slate-200 hover:border-teal-300 rounded-lg transition cursor-pointer"
                    title={qr.title}
                  >
                    <span className="font-mono text-teal-700">{qr.shortcut}</span> · {qr.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Editable Message Preview</label>
            <textarea
              rows={5}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
          </div>

          {statusMsg && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <a
            href={waMeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5"
          >
            <ExternalLink size={13} /> Open External wa.me
          </a>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={sending || accounts.filter((a) => a.status === 'CONNECTED').length === 0}
              onClick={handleInSiteSend}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={13} />
              {sending ? 'Sending...' : 'Send Inside Portal'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
