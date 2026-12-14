import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
  Search,
} from 'lucide-react';
import { api } from '../services/api.js';
import { TelegramBotConfig } from '../types/index.js';

interface DiscoveredChat {
  chatId: string;
  title: string;
  username?: string;
  type: string;
}

const DEFAULT_CONFIG: TelegramBotConfig = {
  enabled: false,
  botToken: '',
  botUsername: '',
  chatIds: [],
  allowInlineApproval: true,
  events: {
    link_created: false,
    proof_submitted: true,
    payment_approved: true,
    payment_rejected: true,
    ots_settled: true,
    risk_alert: true,
    executive_behind_target: true,
    daily_digest: false,
  },
};

export const TelegramBotPage: React.FC = () => {
  const [config, setConfig] = useState<TelegramBotConfig>(DEFAULT_CONFIG);
  const [tokenInput, setTokenInput] = useState('');
  const [newChatId, setNewChatId] = useState('');
  const [discoveredChats, setDiscoveredChats] = useState<DiscoveredChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [settingWebhook, setSettingWebhook] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await api.getSettings();
      if (res.settings?.telegramConfig) {
        setConfig({ ...DEFAULT_CONFIG, ...res.settings.telegramConfig });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to load Telegram settings.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const payload: any = {
        enabled: config.enabled,
        chatIds: config.chatIds,
        allowInlineApproval: config.allowInlineApproval,
        events: config.events,
        botUsername: config.botUsername,
      };
      if (tokenInput.trim()) {
        payload.botToken = tokenInput.trim();
      }
      const res = await api.updateSettings({ telegramConfig: payload });
      if (res.settings?.telegramConfig) {
        setConfig({ ...DEFAULT_CONFIG, ...res.settings.telegramConfig });
      }
      setTokenInput('');
      setNotice({ type: 'success', text: 'Telegram Bot configuration saved securely.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to save Telegram configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDetectChats = async () => {
    setDetecting(true);
    setNotice(null);
    try {
      const res = await api.fetchTelegramChats(tokenInput.trim() || undefined);
      setDiscoveredChats(res.chats || []);
      if ((res.chats || []).length === 0) {
        setNotice({
          type: 'error',
          text: 'No recent messages found. Open your Telegram bot and press /start or send "Hi" in your admin group first.',
        });
      } else {
        setNotice({ type: 'success', text: `Found ${res.chats.length} Telegram chat(s). Click "+ Add" below to authorize.` });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to read bot updates.' });
    } finally {
      setDetecting(false);
    }
  };

  const handleTestAndSend = async (sendSampleMessage: boolean) => {
    setTesting(true);
    setNotice(null);
    try {
      const res = await api.testTelegramBot({
        botToken: tokenInput.trim() || undefined,
        chatIds: config.chatIds,
        sendSampleMessage,
      });
      if (res.bot?.username) {
        setConfig((prev) => ({ ...prev, botUsername: res.bot.username }));
      }
      if (sendSampleMessage && res.messageResult) {
        if (res.messageResult.sentCount > 0) {
          setNotice({
            type: 'success',
            text: `Bot @${res.bot?.username} verified! Test alert delivered to ${res.messageResult.sentCount} chat(s).`,
          });
        } else {
          setNotice({
            type: 'error',
            text: res.messageResult.errors?.[0] || 'Bot connected, but add a Chat ID and press /start first.',
          });
        }
      } else {
        setNotice({
          type: 'success',
          text: `Telegram Bot @${res.bot?.username} verified successfully!`,
        });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Bot verification failed.' });
    } finally {
      setTesting(false);
    }
  };

  const handleRegisterWebhook = async () => {
    setSettingWebhook(true);
    setNotice(null);
    try {
      const res = await api.setTelegramWebhook(window.location.origin);
      setNotice({
        type: 'success',
        text: `Inline Approval Webhook registered at ${res.webhookUrl}`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Webhook registration failed.' });
    } finally {
      setSettingWebhook(false);
    }
  };

  const addChatId = (id: string) => {
    const clean = id.trim();
    if (!clean) return;
    if (!config.chatIds.includes(clean)) {
      setConfig((prev) => ({ ...prev, chatIds: [...prev.chatIds, clean] }));
    }
    setNewChatId('');
  };

  const removeChatId = (id: string) => {
    setConfig((prev) => ({ ...prev, chatIds: prev.chatIds.filter((c) => c !== id) }));
  };

  if (loading) {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-xl text-center text-xs text-slate-500">
        Loading Telegram Admin Bot settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Telegram Admin Alert & Approval Bot</h1>
          <p className="text-xs text-slate-500 mt-1">
            Receive instant customer UTR screenshots, risk warnings, and target alerts in Telegram — with 1-tap Approve / Reject inline buttons.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold cursor-pointer bg-slate-50">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
            />
            Bot Active
          </label>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save size={14} />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline ml-4 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* 3-Step BotFather Visual Guide */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Bot size={16} className="text-teal-600" /> Quick Setup Guide (2 Minutes)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700">Step 1 · Create Bot</div>
            <div className="text-xs font-semibold text-slate-900">Open @BotFather in Telegram</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Send <code className="bg-white px-1 py-0.5 border border-slate-200 rounded">/newbot</code>, choose a name & username ending in <code className="bg-white px-1 py-0.5 border border-slate-200 rounded">_bot</code>, and copy the HTTP API Token.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700">Step 2 · Start Chat / Group</div>
            <div className="text-xs font-semibold text-slate-900">Send /start to Your Bot</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Open your new bot (or add it to an Admin Group) and send <code className="bg-white px-1 py-0.5 border border-slate-200 rounded">/start</code>. Then click <strong>Auto-Detect Chat IDs</strong> below.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700">Step 3 · Register Inline Webhook</div>
            <div className="text-xs font-semibold text-slate-900">Enable 1-Tap Approve/Reject</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Save your token & click <strong>Register Inline Webhook</strong> so Telegram sends button clicks back to approve/reject UTR proofs instantly.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bot Token & Authorized Chats */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Bot Credentials & Admin Chats</h3>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Telegram Bot HTTP API Token
            </label>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder={
                config.hasBotToken
                  ? `Saved (${config.botTokenMasked || '••••••••'}) — paste new token only to replace`
                  : '1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
              }
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
            {config.hasBotToken && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-emerald-700 font-medium">
                <CheckCircle2 size={12} />
                Token configured {config.botUsername ? `(@${config.botUsername})` : ''} — masked for security.
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleTestAndSend(false)}
              disabled={testing}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck size={14} className="text-teal-600" />
              Verify Token
            </button>
            <button
              type="button"
              onClick={handleDetectChats}
              disabled={detecting}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Search size={14} className="text-teal-600" />
              {detecting ? 'Scanning Updates...' : 'Auto-Detect Chat IDs'}
            </button>
            <button
              type="button"
              onClick={() => handleTestAndSend(true)}
              disabled={testing}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={13} />
              Send Test Alert
            </button>
          </div>

          {discoveredChats.length > 0 && (
            <div className="p-3 bg-teal-50/60 border border-teal-200 rounded-lg space-y-2">
              <div className="text-[11px] font-bold text-teal-900">Detected Recent Telegram Chats</div>
              {discoveredChats.map((c) => (
                <div key={c.chatId} className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded border border-slate-200">
                  <div>
                    <span className="font-semibold text-slate-900">{c.title}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-500">{c.chatId}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => addChatId(c.chatId)}
                    className="px-2 py-0.5 text-[11px] font-semibold bg-teal-600 text-white rounded cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Authorized Chat IDs */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-700">Authorized Admin Chat / Group IDs</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newChatId}
                onChange={(e) => setNewChatId(e.target.value)}
                placeholder="e.g. 582910421 or -100192837465"
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => addChatId(newChatId)}
                className="px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {config.chatIds.length === 0 ? (
                <span className="text-xs text-slate-400">No chat IDs added yet.</span>
              ) : (
                config.chatIds.map((cid) => (
                  <span
                    key={cid}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-md text-xs font-mono text-slate-800"
                  >
                    {cid}
                    <button
                      type="button"
                      onClick={() => removeChatId(cid)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Alert Events & Inline Approval Webhook */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Notification Events & Inline Actions</h3>
            <button
              type="button"
              onClick={handleRegisterWebhook}
              disabled={settingWebhook}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Webhook size={14} className="text-teal-600" />
              {settingWebhook ? 'Registering...' : 'Register Inline Webhook'}
            </button>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowInlineApproval}
              onChange={(e) => setConfig({ ...config, allowInlineApproval: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="text-xs font-bold text-slate-900">Inline Approve / Reject Buttons on Proof Alerts</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Attaches interactive Approve Payment and Reject Proof buttons directly below customer screenshot notifications in Telegram.
              </div>
            </div>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {[
              { key: 'proof_submitted', label: 'Proof / Screenshot Submitted' },
              { key: 'payment_approved', label: 'Payment Verified & Approved' },
              { key: 'payment_rejected', label: 'Proof Rejected' },
              { key: 'ots_settled', label: 'OTS Loan Settlement Closed' },
              { key: 'risk_alert', label: 'High / Critical Risk Alert' },
              { key: 'link_created', label: 'New Payment Link Created' },
              { key: 'executive_behind_target', label: 'Executive Behind Target' },
              { key: 'daily_digest', label: 'Daily Summary Digest' },
            ].map((ev) => {
              const k = ev.key as keyof TelegramBotConfig['events'];
              return (
                <label
                  key={ev.key}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(config.events[k])}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        events: { ...config.events, [k]: e.target.checked },
                      })
                    }
                  />
                  {ev.label}
                </label>
              );
            })}
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
            <span>Webhook endpoint path:</span>
            <code className="font-mono text-slate-900">{window.location.origin}/webhooks/telegram</code>
          </div>
        </div>
      </div>
    </div>
  );
};
