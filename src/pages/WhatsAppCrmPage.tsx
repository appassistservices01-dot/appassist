import React, { useEffect, useState } from 'react';
import { Bot, Inbox, Megaphone, RefreshCw, Smartphone } from 'lucide-react';
import { api } from '../services/api.js';
import {
  NoticeTemplate,
  WhatsAppAccount,
  WhatsAppAutoRule,
  WhatsAppCampaignRecord,
  WhatsAppChatMessage,
  WhatsAppQuickReply,
} from '../types/index.js';
import { EnrichedThread, WaBusinessInbox } from '../components/whatsapp/WaBusinessInbox.js';
import { WaSendersPool } from '../components/whatsapp/WaSendersPool.js';
import { WaAutomationStudio } from '../components/whatsapp/WaAutomationStudio.js';
import { WaCampaignStudio } from '../components/whatsapp/WaCampaignStudio.js';

type WaSectionTab = 'inbox' | 'senders' | 'automation' | 'campaigns';

export const WhatsAppCrmPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<WaSectionTab>('inbox');
  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [recommendedId, setRecommendedId] = useState<string | null>(null);
  const [crmEnabled, setCrmEnabled] = useState(true);
  const [threads, setThreads] = useState<EnrichedThread[]>([]);
  const [messages, setMessages] = useState<WhatsAppChatMessage[]>([]);
  const [teamMembers, setTeamMembers] = useState<Array<{ id: string; name: string; username: string; role: string }>>([]);
  const [quickReplies, setQuickReplies] = useState<WhatsAppQuickReply[]>([]);
  const [autoRules, setAutoRules] = useState<WhatsAppAutoRule[]>([]);
  const [autoMasterEnabled, setAutoMasterEnabled] = useState(false);
  const [campaigns, setCampaigns] = useState<WhatsAppCampaignRecord[]>([]);
  const [templates, setTemplates] = useState<NoticeTemplate[]>([]);
  const [inboxFilterAccId, setInboxFilterAccId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [accRes, inboxRes, qrRes, rulesRes, campRes, tmplRes] = await Promise.all([
        api.getWaAccounts(),
        api.getWaInbox({ accountId: inboxFilterAccId }),
        api.getWaQuickReplies().catch(() => ({ quickReplies: [] })),
        api.getWaAutoRules().catch(() => ({ masterEnabled: false, rules: [] })),
        api.getWaCampaigns().catch(() => ({ campaigns: [] })),
        api.getNoticeTemplates().catch(() => ({ templates: [] })),
      ]);

      setAccounts(accRes.accounts || []);
      setRecommendedId(accRes.recommendedAccountId || null);
      setCrmEnabled(accRes.enabled !== false);
      setThreads(inboxRes.threads || []);
      setMessages(inboxRes.messages || []);
      setTeamMembers(inboxRes.teamMembers || []);
      setQuickReplies(qrRes.quickReplies || []);
      setAutoRules(rulesRes.rules || []);
      setAutoMasterEnabled(Boolean(rulesRes.masterEnabled));
      setCampaigns(campRes.campaigns || []);
      setTemplates(tmplRes.templates || []);
    } catch (err: any) {
      if (!silent) {
        setNotice({ type: 'error', text: err.message || 'Failed to load WhatsApp CRM data.' });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [inboxFilterAccId]);

  useEffect(() => {
    const hasLiveWork =
      accounts.some(
        (a) =>
          a.status === 'QR_READY' ||
          a.status === 'CONNECTING' ||
          (a.cooldownRemainingSec && a.cooldownRemainingSec > 0)
      ) || campaigns.some((c) => c.status === 'RUNNING');

    if (!hasLiveWork) return;
    const timer = setInterval(() => {
      void loadAll(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [accounts, campaigns]);

  const connectedCount = accounts.filter((a) => a.status === 'CONNECTED').length;
  const readyCount = accounts.filter((a) => a.canSendNow).length;
  const sent24h = accounts.reduce((sum, a) => sum + (a.sentLast24h || 0), 0);
  const unreadTotal = threads.reduce((sum, t) => sum + (t.meta?.unreadCount || 0), 0);

  return (
    <div className="space-y-4">
      {/* Clean Single-Row Executive Header */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-bold text-slate-900">WhatsApp Business CRM</h1>
            {!crmEnabled && (
              <span className="text-xs font-semibold text-amber-700">· Disabled in Feature Control</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1 tabular-nums">
            <span>
              Senders: <strong className="text-slate-900">{connectedCount}/{accounts.length}</strong> connected
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ready now: <strong className="text-emerald-700">{readyCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              24h Sent: <strong className="text-slate-900">{sent24h}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Unread Chats: <strong className="text-slate-900">{unreadTotal}</strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadAll()}
          className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Sync CRM
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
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

      {/* Separated 4-Section Workspace Sub-Tabs inside WhatsApp CRM */}
      <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl overflow-x-auto w-full sm:w-fit">
        {[
          { id: 'inbox', label: `Business Inbox (${threads.length})`, icon: Inbox },
          { id: 'senders', label: `Senders & QR Pool (${accounts.length})`, icon: Smartphone },
          { id: 'automation', label: 'Quick Replies & Auto-Bot', icon: Bot },
          { id: 'campaigns', label: 'Broadcast & Dispatch', icon: Megaphone },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as WaSectionTab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'inbox' && (
        <WaBusinessInbox
          accounts={accounts}
          recommendedId={recommendedId}
          threads={threads}
          messages={messages}
          quickReplies={quickReplies}
          teamMembers={teamMembers}
          inboxFilterAccId={inboxFilterAccId}
          onChangeFilterAccId={setInboxFilterAccId}
          onRefresh={() => loadAll(true)}
          onNotice={setNotice}
        />
      )}

      {activeTab === 'senders' && (
        <WaSendersPool
          accounts={accounts}
          recommendedId={recommendedId}
          onRefresh={() => loadAll(true)}
          onNotice={setNotice}
        />
      )}

      {activeTab === 'automation' && (
        <WaAutomationStudio
          quickReplies={quickReplies}
          autoRules={autoRules}
          masterEnabled={autoMasterEnabled}
          onRefresh={() => loadAll(true)}
          onNotice={setNotice}
        />
      )}

      {activeTab === 'campaigns' && (
        <WaCampaignStudio
          accounts={accounts}
          recommendedId={recommendedId}
          templates={templates}
          campaigns={campaigns}
          onRefresh={() => loadAll(true)}
          onNotice={setNotice}
        />
      )}
    </div>
  );
};
