import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Plus,
  QrCode,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { api } from '../../services/api.js';
import { WhatsAppAccount } from '../../types/index.js';

interface WaSendersPoolProps {
  accounts: WhatsAppAccount[];
  recommendedId: string | null;
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
}

export const WaSendersPool: React.FC<WaSendersPoolProps> = ({
  accounts,
  recommendedId,
  onRefresh,
  onNotice,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newDailyLimit, setNewDailyLimit] = useState(250);
  const [newCooldownSec, setNewCooldownSec] = useState(25);
  const [newBurstCount, setNewBurstCount] = useState(8);
  const [newBurstMin, setNewBurstMin] = useState(4);
  const [newIsDefault, setNewIsDefault] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);

  // Pairing Modal state (QR or 8-digit phone code)
  const [pairingAccountId, setPairingAccountId] = useState<string | null>(null);
  const [pairMethod, setPairMethod] = useState<'qr' | 'code'>('qr');
  const [pairingPhoneInput, setPairingPhoneInput] = useState('');
  const [requestingCode, setRequestingCode] = useState(false);

  // Edit Limits modal
  const [editingAcc, setEditingAcc] = useState<WhatsAppAccount | null>(null);

  const pairingAccount = useMemo(
    () => accounts.find((a) => a.id === pairingAccountId) || null,
    [accounts, pairingAccountId]
  );

  const handleStartPairing = async (accId: string, phoneForCode?: string) => {
    onNotice(null);
    setPairingAccountId(accId);
    try {
      await api.pairWaAccount(accId, phoneForCode);
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to initiate pairing.' });
    }
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    setSavingAccount(true);
    onNotice(null);
    try {
      const res = await api.createWaAccount({
        label: newLabel.trim(),
        dailyLimit: newDailyLimit,
        cooldownSeconds: newCooldownSec,
        burstLimitCount: newBurstCount,
        burstCooldownMinutes: newBurstMin,
        isDefault: newIsDefault,
      });
      setShowAddModal(false);
      setNewLabel('');
      await onRefresh();
      if (res.account?.id) {
        setPairMethod('qr');
        await handleStartPairing(res.account.id);
      }
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message || 'Failed to add WhatsApp sender.' });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleRequestPhoneCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairingAccountId || !pairingPhoneInput.trim()) return;
    setRequestingCode(true);
    try {
      await handleStartPairing(pairingAccountId, pairingPhoneInput.trim());
    } finally {
      setRequestingCode(false);
    }
  };

  const handleDisconnect = async (acc: WhatsAppAccount, clearAuth: boolean) => {
    onNotice(null);
    try {
      await api.disconnectWaAccount(acc.id, clearAuth);
      onNotice({
        type: 'success',
        text: clearAuth ? `"${acc.label}" logged out and session cleared.` : `"${acc.label}" disconnected.`,
      });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message });
    }
  };

  const handleDeleteAccount = async (acc: WhatsAppAccount) => {
    onNotice(null);
    try {
      await api.deleteWaAccount(acc.id);
      onNotice({ type: 'success', text: `Sender "${acc.label}" removed.` });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message });
    }
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAcc) return;
    try {
      await api.updateWaAccount(editingAcc.id, {
        label: editingAcc.label,
        dailyLimit: editingAcc.dailyLimit,
        cooldownSeconds: editingAcc.cooldownSeconds,
        burstLimitCount: editingAcc.burstLimitCount,
        burstCooldownMinutes: editingAcc.burstCooldownMinutes,
        isDefault: editingAcc.isDefault,
      });
      setEditingAcc(null);
      onNotice({ type: 'success', text: 'Anti-ban limits and sender configuration updated.' });
      await onRefresh();
    } catch (err: any) {
      onNotice({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Multi-Number WhatsApp Pool &amp; Anti-Ban Limits</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Link multiple office or officer WhatsApp numbers via QR scan or 8-digit phone pairing code. Cooling delays and 24h limits protect numbers from blocks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus size={14} /> Add WhatsApp Sender
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Smartphone size={30} className="mx-auto text-slate-400" />
          <h3 className="text-sm font-bold text-slate-900">No WhatsApp Senders Connected</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Add one or more WhatsApp numbers, link via QR or phone code, and route customer chats safely across multiple numbers.
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Add First WhatsApp Number
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const used = acc.sentLast24h || 0;
            const pct = acc.dailyLimit > 0 ? Math.min(100, Math.round((used / acc.dailyLimit) * 100)) : 0;
            const isRecommended = recommendedId === acc.id;

            return (
              <div
                key={acc.id}
                className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-4 ${
                  isRecommended ? 'border-teal-500' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{acc.label}</div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">
                        {acc.phoneNumber ? `+${acc.phoneNumber}` : 'Not linked yet'}
                        {isRecommended ? ' · Recommended' : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        acc.status === 'CONNECTED'
                          ? 'text-emerald-700'
                          : acc.status === 'QR_READY'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {acc.status.replace('_', ' ')}
                    </span>
                  </div>

                  {/* 24h Quota */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">24h Quota Used</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {used} / {acc.dailyLimit}
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-teal-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Cooling & Stats */}
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Cooling Status</span>
                      {acc.canSendNow ? (
                        <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 size={12} /> Ready Now
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold inline-flex items-center gap-1 tabular-nums">
                          <Clock size={12} />
                          {acc.cooldownRemainingSec ? `${acc.cooldownRemainingSec}s wait` : acc.blockReason || 'Paused'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>Gap: {acc.cooldownSeconds}s / msg</span>
                      <span>Burst: {acc.burstLimitCount} / {acc.burstCooldownMinutes}m</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>Sent Total: {acc.totalSentAllTime || 0}</span>
                      <span>Received: {acc.totalReceivedAllTime || 0}</span>
                    </div>
                    {acc.lastError && acc.status !== 'CONNECTED' && (
                      <div className="text-[11px] text-rose-600 pt-1 border-t border-slate-200 flex items-start gap-1">
                        <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                        <span>{acc.lastError}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {acc.status !== 'CONNECTED' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPairMethod('qr');
                        void handleStartPairing(acc.id);
                      }}
                      className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <QrCode size={14} /> Link Device
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDisconnect(acc, false)}
                        className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Unplug size={13} /> Disconnect
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDisconnect(acc, true)}
                        className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                      >
                        Logout
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingAcc(acc)}
                    title="Edit Anti-Ban Limits"
                    className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Settings2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc)}
                    title="Delete Sender"
                    className="p-1.5 text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ADD SENDER MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleAddAccount} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add WhatsApp Sender Account</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Account Label / Officer Name</label>
              <input
                type="text"
                required
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Desk-1 Recovery / Amit WA"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">24h Daily Limit</label>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  value={newDailyLimit}
                  onChange={(e) => setNewDailyLimit(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cooldown (Sec)</label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={newCooldownSec}
                  onChange={(e) => setNewCooldownSec(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Burst Limit (Msgs)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={newBurstCount}
                  onChange={(e) => setNewBurstCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Burst Rest (Min)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={newBurstMin}
                  onChange={(e) => setNewBurstMin(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={newIsDefault} onChange={(e) => setNewIsDefault(e.target.checked)} />
              Set as preferred default sender
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAccount}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
              >
                {savingAccount ? 'Creating...' : 'Create & Link Device'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR / 8-DIGIT PAIRING CODE MODAL */}
      {pairingAccountId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Link: {pairingAccount?.label || 'WhatsApp'}</h3>
              <button type="button" onClick={() => setPairingAccountId(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>

            {pairingAccount?.status === 'CONNECTED' ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <CheckCircle2 size={28} className="mx-auto text-emerald-600" />
                <div className="text-sm font-bold text-emerald-900">Connected Successfully</div>
                <div className="text-xs font-mono text-emerald-700">+{pairingAccount.phoneNumber}</div>
                <button
                  type="button"
                  onClick={() => setPairingAccountId(null)}
                  className="mt-2 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPairMethod('qr')}
                    className={`py-1.5 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer ${
                      pairMethod === 'qr' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <QrCode size={13} /> Scan QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setPairMethod('code')}
                    className={`py-1.5 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer ${
                      pairMethod === 'code' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <KeyRound size={13} /> Phone Code
                  </button>
                </div>

                {pairMethod === 'qr' ? (
                  <div className="text-center space-y-3">
                    {pairingAccount?.qrDataUrl ? (
                      <div className="p-2.5 bg-white border border-slate-200 rounded-xl inline-block">
                        <img src={pairingAccount.qrDataUrl} alt="WhatsApp QR" className="w-52 h-52 mx-auto" />
                      </div>
                    ) : (
                      <div className="h-52 flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-xl gap-2">
                        <RefreshCw size={22} className="animate-spin text-teal-600" />
                        <span className="text-xs text-slate-500">Generating QR code...</span>
                      </div>
                    )}
                    <div className="text-xs text-slate-600 text-left bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
                      <div className="font-semibold text-slate-800 flex items-center gap-1">
                        <ShieldCheck size={13} className="text-teal-600" /> On your phone
                      </div>
                      <p>WhatsApp → Linked Devices → Link a Device → Scan QR</p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleRequestPhoneCode} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        WhatsApp Phone Number (with country code)
                      </label>
                      <input
                        type="text"
                        required
                        value={pairingPhoneInput}
                        onChange={(e) => setPairingPhoneInput(e.target.value)}
                        placeholder="919876543210"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={requestingCode}
                      className="w-full py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                    >
                      {requestingCode ? 'Generating 8-Digit Code...' : 'Get 8-Digit Pairing Code'}
                    </button>
                    {pairingAccount?.pairingCode && (
                      <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-center space-y-1">
                        <div className="text-[11px] font-semibold text-teal-800">Enter this code on WhatsApp Mobile:</div>
                        <div className="text-xl font-mono font-bold tracking-widest text-teal-900">
                          {pairingAccount.pairingCode}
                        </div>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500">
                      Best when linking on the same mobile: WhatsApp → Linked Devices → Link with phone number instead.
                    </p>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* EDIT ANTI-BAN LIMITS MODAL */}
      {editingAcc && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveLimits} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Edit Sender Anti-Ban Quotas</h3>
              <button type="button" onClick={() => setEditingAcc(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Label</label>
              <input
                type="text"
                value={editingAcc.label}
                onChange={(e) => setEditingAcc({ ...editingAcc, label: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">24h Daily Limit</label>
                <input
                  type="number"
                  value={editingAcc.dailyLimit}
                  onChange={(e) => setEditingAcc({ ...editingAcc, dailyLimit: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Msg Cooldown (Sec)</label>
                <input
                  type="number"
                  value={editingAcc.cooldownSeconds}
                  onChange={(e) => setEditingAcc({ ...editingAcc, cooldownSeconds: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Burst Count</label>
                <input
                  type="number"
                  value={editingAcc.burstLimitCount}
                  onChange={(e) => setEditingAcc({ ...editingAcc, burstLimitCount: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Burst Rest (Min)</label>
                <input
                  type="number"
                  value={editingAcc.burstCooldownMinutes}
                  onChange={(e) => setEditingAcc({ ...editingAcc, burstCooldownMinutes: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(editingAcc.isDefault)}
                onChange={(e) => setEditingAcc({ ...editingAcc, isDefault: e.target.checked })}
              />
              Preferred default sender
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingAcc(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
              >
                Save Quotas
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
