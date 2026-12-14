import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  FileText,
  Image as ImageIcon,
  Inbox,
  Link as LinkIcon,
  MessageSquare,
  Paperclip,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  Star,
  StickyNote,
  Tag,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../../services/api.js';
import {
  WhatsAppAccount,
  WhatsAppChatMessage,
  WhatsAppQuickReply,
  WhatsAppThreadMeta,
} from '../../types/index.js';

export interface EnrichedThread {
  threadKey: string;
  remotePhone: string;
  remoteName: string;
  lastMessage: string;
  lastDirection: 'inbound' | 'outbound';
  lastTimestamp: string;
  waAccountId: string;
  waAccountLabel: string;
  messageCount: number;
  customerId?: string;
  meta: WhatsAppThreadMeta;
  hasPendingPayment?: boolean;
  customer?: {
    id: string;
    fullName: string;
    mobile: string;
    email?: string;
    panNumber?: string;
    executiveName?: string;
  } | null;
  paymentLinks?: Array<{
    id: string;
    token: string;
    shortCode?: string;
    status: string;
    linkType: string;
    amount: number;
    amountFormatted: string;
    remainingAmount: number;
    brandName: string;
    brandSlug: string;
    loanOrderNumber: string;
    publicPath: string;
    shortPath: string;
    shortFullUrl: string;
    dpdDays: number;
    lateFeeAmount: number;
    riskLevel: string;
    createdAt: string;
  }>;
}

interface WaBusinessInboxProps {
  accounts: WhatsAppAccount[];
  recommendedId: string | null;
  threads: EnrichedThread[];
  messages: WhatsAppChatMessage[];
  quickReplies: WhatsAppQuickReply[];
  teamMembers: Array<{ id: string; name: string; username: string; role: string }>;
  inboxFilterAccId: string;
  onChangeFilterAccId: (accId: string) => void;
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
}

const CRM_LABELS = ['PTP', 'Follow-Up', 'Hot Lead', 'Paid', 'Callback', 'Dispute', 'VIP'];

export const WaBusinessInbox: React.FC<WaBusinessInboxProps> = ({
  accounts,
  recommendedId,
  threads,
  messages,
  quickReplies,
  teamMembers,
  inboxFilterAccId,
  onChangeFilterAccId,
  onRefresh,
  onNotice,
}) => {
  const [queueFilter, setQueueFilter] = useState<'all' | 'unread' | 'open' | 'resolved' | 'pending_pay'>('all');
  const [labelFilter, setLabelFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedThreadKey, setSelectedThreadKey] = useState<string | null>(null);
  const [showCrmDrawer, setShowCrmDrawer] = useState(true);

  // Composer state
  const [composerMode, setComposerMode] = useState<'whatsapp' | 'note'>('whatsapp');
  const [replyAccountId, setReplyAccountId] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [showQuickReplyMenu, setShowQuickReplyMenu] = useState(false);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [attachment, setAttachment] = useState<{
    dataUrl: string;
    type: 'image' | 'document';
    fileName: string;
  } | null>(null);

  // New chat modal
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');
  const [newChatMsg, setNewChatMsg] = useState('');
  const [startingChat, setStartingChat] = useState(false);

  // PTP state synced with active thread
  const [ptpDate, setPtpDate] = useState('');
  const [ptpAmount, setPtpAmount] = useState('');
  const [ptpNote, setPtpNote] = useState('');
  const [savingPtp, setSavingPtp] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedThreadKey && threads.length > 0) {
      setSelectedThreadKey(threads[0].threadKey);
    }
  }, [threads, selectedThreadKey]);

  useEffect(() => {
    if (!replyAccountId && recommendedId) {
      setReplyAccountId(recommendedId);
    }
  }, [recommendedId, replyAccountId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.threadKey === selectedThreadKey) || null,
    [threads, selectedThreadKey]
  );

  useEffect(() => {
    if (activeThread) {
      setPtpDate(activeThread.meta?.ptpDate || '');
      setPtpAmount(
        activeThread.meta?.ptpAmount !== undefined && activeThread.meta?.ptpAmount !== null
          ? String(activeThread.meta.ptpAmount)
          : ''
      );
      setPtpNote(activeThread.meta?.ptpNote || '');
    }
  }, [activeThread?.threadKey, activeThread?.meta?.ptpDate, activeThread?.meta?.ptpAmount, activeThread?.meta?.ptpNote]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (queueFilter === 'unread' && (t.meta?.unreadCount || 0) <= 0) return false;
      if (queueFilter === 'open' && t.meta?.status === 'resolved') return false;
      if (queueFilter === 'resolved' && t.meta?.status !== 'resolved') return false;
      if (queueFilter === 'pending_pay' && !t.hasPendingPayment) return false;
      if (labelFilter !== 'ALL' && !(t.meta?.labels || []).includes(labelFilter)) return false;
      if (!q) return true;
      return (
        t.remotePhone.toLowerCase().includes(q) ||
        t.remoteName.toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q) ||
        (t.meta?.labels || []).some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [threads, queueFilter, labelFilter, search]);

  const threadMessages = useMemo(() => {
    if (!selectedThreadKey) return [];
    return messages
      .filter((m) => (m.remotePhone.slice(-10) || m.remotePhone) === selectedThreadKey)
      .slice()
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }, [messages, selectedThreadKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length, selectedThreadKey]);

  const handleSelectThread = async (t: EnrichedThread) => {
    setSelectedThreadKey(t.threadKey);
    if ((t.meta?.unreadCount || 0) > 0) {
      try {
        await api.updateWaThreadMeta(t.threadKey, { markRead: true });
        await onRefresh();
      } catch {}
    }
  };

  const applyVariables = (raw: string) => {
    const latestLink = activeThread?.paymentLinks?.[0];
    const origin = window.location.origin;
    const payUrl = latestLink
      ? `${origin}${latestLink.shortPath}`
      : '';
    return raw
      .replace(/\{\{customer_name\}\}/gi, activeThread?.remoteName || 'Customer')
      .replace(/\{\{amount\}\}/gi, latestLink ? String(latestLink.remainingAmount ?? latestLink.amountFormatted) : '0.00')
      .replace(/\{\{brand_name\}\}/gi, latestLink?.brandName || 'AppAssistServices')
      .replace(/\{\{order_number\}\}/gi, latestLink?.loanOrderNumber || 'N/A')
      .replace(/\{\{payment_link\}\}/gi, payUrl || '[Payment Link]');
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      onNotice({ type: 'error', text: 'File size must be under 6 MB for WhatsApp dispatch.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const isImage = file.type.startsWith('image/');
      setAttachment({
        dataUrl,
        type: isImage ? 'image' : 'document',
        fileName: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    if (!replyText.trim() && !attachment) return;
    setSending(true);
    onNotice(null);
    try {
      await api.sendWaMessage({
        accountId: composerMode === 'whatsapp' ? replyAccountId || recommendedId || undefined : undefined,
        phone: activeThread.remotePhone,
        body: replyText.trim(),
        customerId: activeThread.customerId,
        customerName: activeThread.remoteName,
        isInternalNote: composerMode === 'note',
        mediaDataUrl: composerMode === 'whatsapp' ? attachment?.dataUrl : undefined,
        mediaType: composerMode === 'whatsapp' ? attachment?.type : undefined,
        fileName: composerMode === 'whatsapp' ? attachment?.fileName : undefined,
      });
      setReplyText('');
      setAttachment(null);
      setShowQuickReplyMenu(false);
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to send message.' });
    } finally {
      setSending(false);
    }
  };

  const updateMeta = async (patch: any) => {
    if (!activeThread) return;
    try {
      await api.updateWaThreadMeta(activeThread.threadKey, patch);
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to update conversation.' });
    }
  };

  const toggleLabel = (lbl: string) => {
    if (!activeThread) return;
    const current = activeThread.meta?.labels || [];
    const next = current.includes(lbl) ? current.filter((x) => x !== lbl) : [...current, lbl];
    void updateMeta({ labels: next });
  };

  const handleSavePtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    setSavingPtp(true);
    try {
      await api.updateWaThreadMeta(activeThread.threadKey, {
        ptpDate,
        ptpAmount: ptpAmount ? Number(ptpAmount) : undefined,
        ptpNote,
      });
      onNotice({ type: 'success', text: 'Promise-to-Pay commitment saved.' });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to save PTP.' });
    } finally {
      setSavingPtp(false);
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChatPhone.trim() || !newChatMsg.trim()) return;
    setStartingChat(true);
    onNotice(null);
    try {
      await api.sendWaMessage({
        accountId: replyAccountId || recommendedId || undefined,
        phone: newChatPhone.trim(),
        customerName: newChatName.trim() || undefined,
        body: newChatMsg.trim(),
      });
      const digits = newChatPhone.replace(/\D/g, '').slice(-10);
      setShowNewChat(false);
      setNewChatPhone('');
      setNewChatName('');
      setNewChatMsg('');
      await onRefresh();
      if (digits) setSelectedThreadKey(digits);
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to initiate chat.' });
    } finally {
      setStartingChat(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const unreadTotal = threads.reduce((acc, t) => acc + (t.meta?.unreadCount || 0), 0);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[640px]">
      {/* LEFT PANE: CONVERSATIONS & SMART FILTERS */}
      <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-3 border-b border-slate-200 space-y-2.5 bg-slate-50">
          <div className="flex items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, phone, tag..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              title="Start New WhatsApp Chat"
              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={13} /> New
            </button>
          </div>

          {/* Queue Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {[
              { id: 'all', label: `All (${threads.length})` },
              { id: 'unread', label: `Unread (${unreadTotal})` },
              { id: 'open', label: 'Open' },
              { id: 'pending_pay', label: 'Due Links' },
              { id: 'resolved', label: 'Resolved' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQueueFilter(f.id as any)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  queueFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Channel + Label Filter */}
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={inboxFilterAccId}
              onChange={(e) => onChangeFilterAccId(e.target.value)}
              className="px-2 py-1.5 text-[11px] border border-slate-200 rounded-lg bg-white truncate"
            >
              <option value="ALL">All Senders ({accounts.length})</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
            <select
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
              className="px-2 py-1.5 text-[11px] border border-slate-200 rounded-lg bg-white truncate"
            >
              <option value="ALL">All Labels</option>
              {CRM_LABELS.map((lbl) => (
                <option key={lbl} value={lbl}>
                  Tag: {lbl}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Thread List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[540px]">
          {filteredThreads.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 space-y-2">
              <Inbox size={24} className="mx-auto opacity-50" />
              <p>No conversations match this filter.</p>
            </div>
          ) : (
            filteredThreads.map((t) => {
              const isSel = selectedThreadKey === t.threadKey;
              const unread = t.meta?.unreadCount || 0;
              return (
                <button
                  key={t.threadKey}
                  type="button"
                  onClick={() => handleSelectThread(t)}
                  className={`w-full text-left p-3 hover:bg-slate-50 transition cursor-pointer ${
                    isSel ? 'bg-teal-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {t.meta?.starred && <Star size={11} className="text-amber-500 fill-amber-500 shrink-0" />}
                      <span className="text-xs font-semibold text-slate-900 truncate">{t.remoteName}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {new Date(t.lastTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-slate-500">
                    <span className="font-mono truncate">+{t.remotePhone}</span>
                    <span className="truncate shrink-0 text-slate-500">
                      {t.waAccountLabel}
                      {unread > 0 ? ` · ${unread} new` : ''}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 truncate mt-1">
                    {t.lastDirection === 'outbound' ? 'You: ' : ''}
                    {t.lastMessage}
                  </p>

                  {(t.meta?.labels?.length > 0 || t.meta?.status === 'resolved' || t.hasPendingPayment) && (
                    <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500 truncate">
                      {t.meta?.status === 'resolved' && <span className="text-emerald-700 font-medium">Resolved</span>}
                      {t.hasPendingPayment && t.meta?.status !== 'resolved' && (
                        <span className="text-amber-700 font-medium">Due</span>
                      )}
                      {t.meta?.labels?.slice(0, 2).map((lbl) => (
                        <span key={lbl} className="text-slate-600">
                          · {lbl}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* CENTER PANE: LIVE CONVERSATION & COMPOSER */}
      <div
        className={`${
          showCrmDrawer && activeThread ? 'lg:col-span-5 xl:col-span-6' : 'lg:col-span-8 xl:col-span-9'
        } flex flex-col bg-slate-50/40 border-b lg:border-b-0 ${
          showCrmDrawer && activeThread ? 'lg:border-r border-slate-200' : ''
        }`}
      >
        {!activeThread ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400 text-xs space-y-2">
            <MessageSquare size={28} className="opacity-50" />
            <p>Select a customer conversation or click &ldquo;New&rdquo; to start chatting.</p>
          </div>
        ) : (
          <>
            {/* Conversation Toolbar */}
            <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">{activeThread.remoteName}</span>
                  <span className="text-xs font-mono text-slate-500">+{activeThread.remotePhone}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Channel: {activeThread.waAccountLabel}
                  {activeThread.meta?.assignedAdminName ? ` · Assigned to ${activeThread.meta.assignedAdminName}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={activeThread.meta?.assignedAdminId || ''}
                  onChange={(e) => updateMeta({ assignedAdminId: e.target.value })}
                  title="Assign conversation to team member"
                  className="px-2 py-1.5 text-[11px] border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="">Unassigned</option>
                  {teamMembers.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      Assign: {tm.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => updateMeta({ starred: !activeThread.meta?.starred })}
                  title={activeThread.meta?.starred ? 'Unstar' : 'Star / Pin'}
                  className={`p-1.5 border rounded-lg cursor-pointer ${
                    activeThread.meta?.starred
                      ? 'border-amber-300 bg-amber-50 text-amber-600'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  <Star size={14} className={activeThread.meta?.starred ? 'fill-amber-500' : ''} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateMeta({ status: activeThread.meta?.status === 'resolved' ? 'open' : 'resolved' })
                  }
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    activeThread.meta?.status === 'resolved'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <CheckCircle2 size={13} />
                  {activeThread.meta?.status === 'resolved' ? 'Reopen' : 'Resolve'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowCrmDrawer(!showCrmDrawer)}
                  title="Toggle Customer 360° Panel"
                  className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {showCrmDrawer ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
                </button>
              </div>
            </div>

            {/* Chat Timeline */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[420px]">
              {threadMessages.map((msg) => {
                if (msg.isInternalNote) {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                          <StickyNote size={12} />
                          <span>Internal Team Note · {msg.sentByAdminUsername || 'Staff'}</span>
                          <span className="text-amber-700 font-normal tabular-nums">
                            · {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div className="whitespace-pre-wrap">{msg.body}</div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.direction === 'outbound' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap border space-y-2 ${
                        msg.direction === 'outbound'
                          ? 'bg-teal-700 text-white border-teal-800'
                          : 'bg-white text-slate-800 border-slate-200'
                      }`}
                    >
                      {msg.mediaType === 'image' && msg.mediaDataUrl && (
                        <img
                          src={msg.mediaDataUrl}
                          alt={msg.fileName || 'WhatsApp Attachment'}
                          className="max-h-48 rounded-lg border border-black/10 object-contain bg-white"
                        />
                      )}
                      {msg.mediaType === 'document' && (
                        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/10 text-[11px] font-medium">
                          <FileText size={14} />
                          <span className="truncate">{msg.fileName || 'Document.pdf'}</span>
                        </div>
                      )}
                      {msg.body && <div>{msg.body}</div>}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1.5 tabular-nums">
                      <span>{msg.isAutoReply ? 'Auto-Bot' : msg.waAccountLabel}</span>
                      <span>·</span>
                      <span>{new Date(msg.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                      {msg.direction === 'outbound' && (
                        <>
                          {msg.status === 'DELIVERED' ? (
                            <CheckCheck size={12} className="text-sky-600" />
                          ) : msg.status === 'FAILED' ? (
                            <span className="text-rose-600 font-medium">Failed</span>
                          ) : (
                            <Check size={12} className="text-slate-400" />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Business Composer */}
            <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-200 space-y-2 relative">
              {/* Quick Reply Slash Popover */}
              {showQuickReplyMenu && (
                <div className="absolute bottom-full left-3 right-3 mb-2 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto z-20 divide-y divide-slate-100">
                  <div className="px-3 py-2 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Quick Replies (Click to insert with live variables)</span>
                    <button type="button" onClick={() => setShowQuickReplyMenu(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                      <X size={14} />
                    </button>
                  </div>
                  {quickReplies.map((qr) => (
                    <button
                      key={qr.id}
                      type="button"
                      onClick={() => {
                        setReplyText(applyVariables(qr.body));
                        setShowQuickReplyMenu(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-teal-50/60 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-teal-700">{qr.shortcut}</span>
                        <span className="text-[11px] text-slate-500">{qr.title}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 truncate mt-0.5">{qr.body}</p>
                    </button>
                  ))}
                </div>
              )}

              {/* Payment Link Attachment Popover */}
              {showLinkPicker && (
                <div className="absolute bottom-full left-3 right-3 mb-2 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto z-20 divide-y divide-slate-100">
                  <div className="px-3 py-2 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Insert Customer Payment Link</span>
                    <button type="button" onClick={() => setShowLinkPicker(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                      <X size={14} />
                    </button>
                  </div>
                  {(activeThread.paymentLinks || []).length === 0 ? (
                    <div className="p-3 text-xs text-slate-500">No payment links found for this customer mobile.</div>
                  ) : (
                    activeThread.paymentLinks!.map((lnk) => {
                      const shortUrl = `${window.location.origin}${lnk.shortPath}`;
                      return (
                        <button
                          key={lnk.id}
                          type="button"
                          onClick={() => {
                            const snippet = `Dear ${activeThread.remoteName}, pay Rs ${lnk.remainingAmount} (${lnk.brandName}) here: ${shortUrl}`;
                            setReplyText((prev) => (prev ? `${prev}\n${shortUrl}` : snippet));
                            setShowLinkPicker(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">
                              {lnk.brandName} · ₹{lnk.remainingAmount} ({lnk.status})
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">{shortUrl}</div>
                          </div>
                          <span className="text-[11px] font-semibold text-teal-700 shrink-0">Insert</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {/* Top Composer Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setComposerMode('whatsapp')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      composerMode === 'whatsapp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    WhatsApp Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('note')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer ${
                      composerMode === 'note' ? 'bg-amber-100 text-amber-900' : 'text-slate-600'
                    }`}
                  >
                    <StickyNote size={11} /> Staff Note
                  </button>
                </div>

                {composerMode === 'whatsapp' && (
                  <select
                    value={replyAccountId}
                    onChange={(e) => setReplyAccountId(e.target.value)}
                    className="text-[11px] border border-slate-200 rounded-lg px-2 py-1 bg-slate-50 max-w-[230px] truncate"
                  >
                    <option value="">Auto-Pick Ready Sender</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id} disabled={a.status !== 'CONNECTED'}>
                        {a.label} ({a.status === 'CONNECTED' ? `${a.sentLast24h || 0}/${a.dailyLimit}` : a.status})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {attachment && (
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 truncate">
                    {attachment.type === 'image' ? <ImageIcon size={13} /> : <FileText size={13} />}
                    <span className="truncate">{attachment.fileName}</span>
                  </span>
                  <button type="button" onClick={() => setAttachment(null)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <div className="flex items-center gap-1 pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLinkPicker(false);
                      setShowQuickReplyMenu(!showQuickReplyMenu);
                    }}
                    title="Quick Replies (/)"
                    className="p-2 text-slate-600 hover:text-teal-700 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    <Zap size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickReplyMenu(false);
                      setShowLinkPicker(!showLinkPicker);
                    }}
                    title="Attach Customer Payment Link"
                    className="p-2 text-slate-600 hover:text-teal-700 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    <LinkIcon size={14} />
                  </button>
                  {composerMode === 'whatsapp' && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        className="hidden"
                        onChange={handleFilePick}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Attach Image or PDF Receipt/NOC"
                        className="p-2 text-slate-600 hover:text-teal-700 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
                      >
                        <Paperclip size={14} />
                      </button>
                    </>
                  )}
                </div>

                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setReplyText(val);
                    if (val === '/') {
                      setShowQuickReplyMenu(true);
                    }
                  }}
                  placeholder={
                    composerMode === 'note'
                      ? 'Write a private team note (never sent to customer)...'
                      : 'Type message or "/" for Quick Replies...'
                  }
                  className={`flex-1 px-3 py-2 text-xs border rounded-lg resize-none ${
                    composerMode === 'note'
                      ? 'bg-amber-50/50 border-amber-300'
                      : 'bg-white border-slate-200'
                  }`}
                />

                <button
                  type="submit"
                  disabled={sending || (!replyText.trim() && !attachment)}
                  className={`px-4 py-2.5 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
                    composerMode === 'note'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-teal-600 hover:bg-teal-700'
                  }`}
                >
                  <Send size={13} />
                  {sending ? 'Sending...' : composerMode === 'note' ? 'Save Note' : 'Send'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* RIGHT PANE: CUSTOMER 360° & LOAN RECOVERY CONTEXT */}
      {showCrmDrawer && activeThread && (
        <div className="lg:col-span-3 bg-white p-4 space-y-5 overflow-y-auto max-h-[640px]">
          {/* Labels */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Tag size={13} className="text-teal-600" /> CRM Labels
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CRM_LABELS.map((lbl) => {
                const active = (activeThread.meta?.labels || []).includes(lbl);
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => toggleLabel(lbl)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer transition ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Promise-to-Pay (PTP) Commitment */}
          <form onSubmit={handleSavePtp} className="space-y-2 pt-3 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Calendar size={13} className="text-teal-600" /> Promise to Pay (PTP)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={ptpDate}
                onChange={(e) => setPtpDate(e.target.value)}
                className="px-2 py-1.5 text-[11px] border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                placeholder="₹ Amount"
                value={ptpAmount}
                onChange={(e) => setPtpAmount(e.target.value)}
                className="px-2 py-1.5 text-[11px] border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <input
              type="text"
              placeholder="PTP remarks..."
              value={ptpNote}
              onChange={(e) => setPtpNote(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[11px] border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={savingPtp}
              className="w-full py-1.5 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              {savingPtp ? 'Saving...' : 'Save PTP Commitment'}
            </button>
          </form>

          {/* Borrower Profile */}
          <div className="space-y-1.5 pt-3 border-t border-slate-200 text-xs">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <UserCheck size={13} className="text-teal-600" /> Customer Profile
            </div>
            {activeThread.customer ? (
              <div className="space-y-1 text-[11px] text-slate-600">
                <div>Name: <span className="font-semibold text-slate-900">{activeThread.customer.fullName}</span></div>
                <div className="font-mono">Mobile: {activeThread.customer.mobile}</div>
                {activeThread.customer.panNumber && (
                  <div className="font-mono">PAN: {activeThread.customer.panNumber}</div>
                )}
                {activeThread.customer.executiveName && (
                  <div>Officer: {activeThread.customer.executiveName}</div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">Unmatched mobile number. Create a payment link to sync profile.</p>
            )}
          </div>

          {/* Linked Payment Links */}
          <div className="space-y-2 pt-3 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <LinkIcon size={13} className="text-teal-600" />
              Payment Links ({activeThread.paymentLinks?.length || 0})
            </div>
            {(activeThread.paymentLinks || []).length === 0 ? (
              <p className="text-[11px] text-slate-500">No payment links linked to +{activeThread.remotePhone}.</p>
            ) : (
              <div className="space-y-2">
                {activeThread.paymentLinks!.map((lnk) => {
                  const fullShort = `${window.location.origin}${lnk.shortPath}`;
                  return (
                    <div key={lnk.id} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-900 truncate">{lnk.brandName}</span>
                        <span className="font-semibold text-slate-700">{lnk.status}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 tabular-nums">
                        <span>Due: ₹{lnk.remainingAmount}</span>
                        {lnk.dpdDays > 0 && <span className="text-rose-700 font-medium">{lnk.dpdDays} DPD</span>}
                      </div>
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setReplyText(
                              `Dear ${activeThread.remoteName}, pay Rs ${lnk.remainingAmount} (${lnk.brandName}) securely: ${fullShort}`
                            )
                          }
                          className="flex-1 py-1 text-[11px] font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded cursor-pointer"
                        >
                          Insert Link
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(lnk.id, fullShort)}
                          className="px-2 py-1 text-[11px] font-medium border border-slate-200 bg-white rounded hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy size={11} />
                          {copiedId === lnk.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* NEW CHAT MODAL */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleStartNewChat} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Start New WhatsApp Chat</h3>
              <button type="button" onClick={() => setShowNewChat(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Mobile Number</label>
              <input
                type="text"
                required
                value={newChatPhone}
                onChange={(e) => setNewChatPhone(e.target.value)}
                placeholder="9876543210 or 919876543210"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Name (Optional)</label>
              <input
                type="text"
                value={newChatName}
                onChange={(e) => setNewChatName(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Message</label>
              <textarea
                required
                rows={3}
                value={newChatMsg}
                onChange={(e) => setNewChatMsg(e.target.value)}
                placeholder="Hello, regarding your loan account..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={startingChat}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
              >
                {startingChat ? 'Sending...' : 'Send & Open Chat'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
