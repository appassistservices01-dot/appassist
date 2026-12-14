import React, { useState } from 'react';
import { Bot, Plus, Power, Trash2, Zap, X } from 'lucide-react';
import { api } from '../../services/api.js';
import { WhatsAppAutoRule, WhatsAppQuickReply } from '../../types/index.js';

interface WaAutomationStudioProps {
  quickReplies: WhatsAppQuickReply[];
  autoRules: WhatsAppAutoRule[];
  masterEnabled: boolean;
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
}

export const WaAutomationStudio: React.FC<WaAutomationStudioProps> = ({
  quickReplies,
  autoRules,
  masterEnabled,
  onRefresh,
  onNotice,
}) => {
  // Quick Reply Form
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrShortcut, setQrShortcut] = useState('/');
  const [qrTitle, setQrTitle] = useState('');
  const [qrCat, setQrCat] = useState<'payment' | 'followup' | 'settlement' | 'noc' | 'support'>('payment');
  const [qrBody, setQrBody] = useState('');
  const [savingQr, setSavingQr] = useState(false);

  // Auto Rule Form
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<'keyword' | 'first_message' | 'payment_query'>('keyword');
  const [ruleKeywords, setRuleKeywords] = useState('');
  const [ruleMatchMode, setRuleMatchMode] = useState<'contains' | 'exact'>('contains');
  const [ruleBody, setRuleBody] = useState('');
  const [ruleAttachLink, setRuleAttachLink] = useState(true);
  const [ruleCooldown, setRuleCooldown] = useState(15);
  const [savingRule, setSavingRule] = useState(false);

  const toggleMasterAutoBot = async () => {
    try {
      await api.setWaAutoMaster(!masterEnabled);
      onNotice({
        type: 'success',
        text: `WhatsApp Smart Auto-Responder turned ${!masterEnabled ? 'ON' : 'OFF'}.`,
      });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to update auto-bot state.' });
    }
  };

  const toggleRule = async (rule: WhatsAppAutoRule) => {
    try {
      await api.updateWaAutoRule(rule.id, { enabled: !rule.enabled });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message });
    }
  };

  const handleCreateQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrShortcut.trim() || !qrTitle.trim() || !qrBody.trim()) return;
    setSavingQr(true);
    try {
      await api.createWaQuickReply({
        shortcut: qrShortcut.trim(),
        title: qrTitle.trim(),
        category: qrCat,
        body: qrBody.trim(),
      });
      setShowQrModal(false);
      setQrShortcut('/');
      setQrTitle('');
      setQrBody('');
      onNotice({ type: 'success', text: 'Quick reply shortcut saved.' });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to save quick reply.' });
    } finally {
      setSavingQr(false);
    }
  };

  const handleCreateAutoRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !ruleBody.trim()) return;
    setSavingRule(true);
    try {
      await api.createWaAutoRule({
        name: ruleName.trim(),
        triggerType: ruleType,
        keywords: ruleKeywords,
        matchMode: ruleMatchMode,
        replyTemplate: ruleBody.trim(),
        attachActivePaymentLink: ruleAttachLink,
        cooldownMinutes: ruleCooldown,
      });
      setShowRuleModal(false);
      setRuleName('');
      setRuleKeywords('');
      setRuleBody('');
      onNotice({ type: 'success', text: 'Auto-responder rule created.' });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to save auto-reply rule.' });
    } finally {
      setSavingRule(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      {/* LEFT: QUICK REPLIES (/SHORTCUT) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Zap size={15} className="text-teal-600" />
              Quick Replies (/Shortcuts)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Type &ldquo;/&rdquo; in Business Inbox to insert canned messages with live customer name, amount, and payment link.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={13} /> Add Reply
          </button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {quickReplies.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No quick replies created yet.</div>
          ) : (
            quickReplies.map((qr) => (
              <div key={qr.id} className="p-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/60">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-teal-700">{qr.shortcut}</span>
                    <span className="font-semibold text-slate-900">{qr.title}</span>
                    <span className="text-[11px] text-slate-400 capitalize">· {qr.category}</span>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-wrap">{qr.body}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteWaQuickReply(qr.id);
                    await onRefresh();
                  }}
                  title="Delete shortcut"
                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg shrink-0 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* RIGHT: SMART AUTO-RESPONDER BOT */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Bot size={15} className="text-teal-600" />
              Smart Auto-Responder Bot
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automatically replies to incoming customer messages using keywords or fetches their active payment link.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMasterAutoBot}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                masterEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <Power size={13} /> Bot: {masterEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setShowRuleModal(true)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={13} /> Add Rule
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {autoRules.map((rule) => (
            <div key={rule.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">{rule.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    Trigger: {rule.triggerType.replace('_', ' ')} · Cooldown: {rule.cooldownMinutes}m · Hits: {rule.hitCount || 0}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleRule(rule)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                      rule.enabled
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    {rule.enabled ? 'Enabled' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteWaAutoRule(rule.id);
                      await onRefresh();
                    }}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {rule.keywords?.length > 0 && (
                <div className="text-[11px] text-slate-600 font-mono">
                  Keywords ({rule.matchMode}): {rule.keywords.join(', ')}
                </div>
              )}
              <p className="text-xs text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200 whitespace-pre-wrap">
                {rule.replyTemplate}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ADD QUICK REPLY MODAL */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateQuickReply} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Create Quick Reply Shortcut</h3>
              <button type="button" onClick={() => setShowQrModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shortcut (e.g. /emi)</label>
                <input
                  type="text"
                  required
                  value={qrShortcut}
                  onChange={(e) => setQrShortcut(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={qrCat}
                  onChange={(e) => setQrCat(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="payment">Payment</option>
                  <option value="followup">Follow-Up</option>
                  <option value="settlement">Settlement</option>
                  <option value="noc">NOC / Receipt</option>
                  <option value="support">Support</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
              <input
                type="text"
                required
                value={qrTitle}
                onChange={(e) => setQrTitle(e.target.value)}
                placeholder="e.g. EMI Reminder with Link"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Message Body (Variables: {'{{customer_name}}, {{amount}}, {{payment_link}}, {{order_number}}'})
              </label>
              <textarea
                required
                rows={4}
                value={qrBody}
                onChange={(e) => setQrBody(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowQrModal(false)} className="px-3.5 py-2 text-xs font-semibold text-slate-600 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingQr} className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer">
                {savingQr ? 'Saving...' : 'Save Shortcut'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD AUTO RULE MODAL */}
      {showRuleModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateAutoRule} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Create Auto-Responder Rule</h3>
              <button type="button" onClick={() => setShowRuleModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rule Name</label>
              <input
                type="text"
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="e.g. Auto NOC Help"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trigger Type</label>
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="keyword">Keyword Match</option>
                  <option value="payment_query">Payment Link Query</option>
                  <option value="first_message">First Message Greeting</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cooldown (Min)</label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={ruleCooldown}
                  onChange={(e) => setRuleCooldown(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
            {ruleType !== 'first_message' && (
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Keywords (comma separated)</label>
                  <input
                    type="text"
                    value={ruleKeywords}
                    onChange={(e) => setRuleKeywords(e.target.value)}
                    placeholder="link, pay, qr, noc"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Match</label>
                  <select
                    value={ruleMatchMode}
                    onChange={(e) => setRuleMatchMode(e.target.value as any)}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="contains">Contains</option>
                    <option value="exact">Exact</option>
                  </select>
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Auto-Reply Text</label>
              <textarea
                required
                rows={4}
                value={ruleBody}
                onChange={(e) => setRuleBody(e.target.value)}
                placeholder="Hello {{customer_name}}, here is your link: {{payment_link}}"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={ruleAttachLink}
                onChange={(e) => setRuleAttachLink(e.target.checked)}
              />
              Auto-resolve customer&apos;s latest active payment link for {'{{payment_link}}'}
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRuleModal(false)} className="px-3.5 py-2 text-xs font-semibold text-slate-600 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingRule} className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer">
                {savingRule ? 'Saving...' : 'Save Rule'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
