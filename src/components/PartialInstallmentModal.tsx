import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  IndianRupee,
  Wallet,
  Calendar,
  AlertCircle,
  Loader2,
  Save,
} from 'lucide-react';
import { api } from '../services/api';
import { PaymentLink } from '../types/index';

interface PartialInstallmentModalProps {
  link: PaymentLink;
  canEdit: boolean;
  onClose: () => void;
  onUpdated: (updatedLink: PaymentLink) => void;
}

export const PartialInstallmentModal: React.FC<PartialInstallmentModalProps> = ({
  link,
  canEdit,
  onClose,
  onUpdated,
}) => {
  const [currentLink, setCurrentLink] = useState<PaymentLink>(link);
  const [allowPartial, setAllowPartial] = useState<boolean>(Boolean(link.allowPartialPayment));
  const [minPartial, setMinPartial] = useState<string>(
    String(link.minPartialAmount || Math.min(500, link.amount))
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const paidAmount = Number(
    currentLink.paidAmount ?? (currentLink.status === 'SUCCESS' ? currentLink.amount : 0)
  );
  const remainingAmount = Math.max(
    0,
    Number(currentLink.remainingAmount ?? Math.round((currentLink.amount - paidAmount) * 100) / 100)
  );
  const progressPct =
    currentLink.amount > 0 ? Math.min(100, Math.round((paidAmount / currentLink.amount) * 100)) : 0;

  // Record installment form
  const [instAmount, setInstAmount] = useState<string>(
    remainingAmount > 0 ? String(Math.min(remainingAmount, Math.round((remainingAmount / 2) * 100) / 100 || remainingAmount)) : ''
  );
  const [instUtr, setInstUtr] = useState('');
  const [instMethod, setInstMethod] = useState<'admin_manual' | 'manual_upi' | 'gateway'>('admin_manual');
  const [instNote, setInstNote] = useState('');
  const [recording, setRecording] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const installments = Array.isArray(currentLink.installments) ? currentLink.installments : [];

  const handleSavePartialConfig = async () => {
    setSavingSettings(true);
    setFeedback(null);
    try {
      const res = await api.updatePaymentLink(currentLink.id, {
        allowPartialPayment: allowPartial,
        minPartialAmount: allowPartial ? Math.max(1, Number(minPartial) || 1) : undefined,
      });
      if (res.success && res.link) {
        setCurrentLink(res.link);
        onUpdated(res.link);
        setFeedback({ type: 'success', text: 'Partial payment policy saved.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update partial policy.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRecordInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amtNum = parseFloat(instAmount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setFeedback({ type: 'error', text: 'Please enter a valid positive installment amount.' });
      return;
    }
    setRecording(true);
    setFeedback(null);
    try {
      const res = await api.recordInstallment(currentLink.id, {
        amount: amtNum,
        utrOrRef: instUtr.trim() || undefined,
        method: instMethod,
        note: instNote.trim() || undefined,
      });
      if (res.success && res.link) {
        setCurrentLink(res.link);
        onUpdated(res.link);
        const nextRem = Math.max(
          0,
          Number(res.link.remainingAmount ?? res.link.amount - (res.link.paidAmount || 0))
        );
        setInstAmount(nextRem > 0 ? String(nextRem) : '');
        setInstUtr('');
        setInstNote('');
        setFeedback({
          type: 'success',
          text:
            res.link.status === 'SUCCESS'
              ? `Installment recorded. Full balance settled (SUCCESS)!`
              : `Recorded ₹${amtNum.toFixed(2)}. Remaining balance: ₹${nextRem.toFixed(2)}.`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to record installment.' });
    } finally {
      setRecording(false);
    }
  };

  const handleDeleteInstallment = async (instId: string) => {
    setDeletingId(instId);
    setFeedback(null);
    try {
      const res = await api.deleteInstallment(currentLink.id, instId);
      if (res.success && res.link) {
        setCurrentLink(res.link);
        onUpdated(res.link);
        setConfirmDeleteId(null);
        const nextRem = Math.max(
          0,
          Number(res.link.remainingAmount ?? res.link.amount - (res.link.paidAmount || 0))
        );
        setInstAmount(nextRem > 0 ? String(nextRem) : '');
        setFeedback({ type: 'success', text: 'Installment removed and balance recalculated.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to remove installment.' });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Partial / EMI Installment Ledger
              </h3>
              <p className="text-xs text-slate-500">
                {currentLink.customerName || 'Customer'} • <span className="font-mono">{currentLink.token}</span>
                {currentLink.linkType === 'settlement' && ' • OTS Settlement'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {feedback && (
            <div
              className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Total Payable
              </div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                ₹{currentLink.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              {currentLink.linkType === 'settlement' && currentLink.settlementMeta && (
                <div className="text-[11px] text-amber-700 font-medium mt-0.5 tabular-nums">
                  Orig: ₹{currentLink.settlementMeta.originalLoanAmount.toLocaleString('en-IN')}
                </div>
              )}
            </div>
            <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wide">
                Paid So Far
              </div>
              <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                ₹{paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-emerald-600 mt-0.5">{progressPct}% recovered</div>
            </div>
            <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200">
              <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">
                Remaining Due
              </div>
              <div className="text-lg font-bold text-amber-700 tabular-nums mt-0.5">
                ₹{remainingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">
                Status: {currentLink.status}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div>
            <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
              <span>Recovery Progress</span>
              <span className="tabular-nums font-semibold">{progressPct}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Customer Partial Policy Controls */}
          {canEdit && currentLink.status !== 'SUCCESS' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-800">
                    Customer Checkout Partial Payment Option
                  </div>
                  <p className="text-xs text-slate-500">
                    Allow the borrower to pay a custom partial installment (e.g. ₹2,000 of ₹5,000) directly on this link.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowPartial}
                    onChange={(e) => setAllowPartial(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    {allowPartial ? 'Enabled' : 'Disabled'}
                  </span>
                </label>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {allowPartial && (
                  <div className="w-48">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Minimum Partial Amount (₹)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={currentLink.amount}
                      step="1"
                      value={minPartial}
                      onChange={(e) => setMinPartial(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleSavePartialConfig}
                  disabled={savingSettings}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save Policy
                </button>
              </div>
            </div>
          )}

          {/* Record New Installment Form */}
          {canEdit && remainingAmount > 0 && currentLink.status !== 'SUCCESS' && (
            <form
              onSubmit={handleRecordInstallment}
              className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3"
            >
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600" />
                Record Installment / Part Payment Received
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Amount Paid (₹) *
                  </label>
                  <div className="relative">
                    <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max={remainingAmount}
                      required
                      value={instAmount}
                      onChange={(e) => setInstAmount(e.target.value)}
                      className="w-full pl-7 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white tabular-nums"
                      placeholder="e.g. 2000"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    UTR / Ref No
                  </label>
                  <input
                    type="text"
                    value={instUtr}
                    onChange={(e) => setInstUtr(e.target.value)}
                    placeholder="12-digit UTR or Receipt #"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Payment Channel
                  </label>
                  <select
                    value={instMethod}
                    onChange={(e) => setInstMethod(e.target.value as any)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="admin_manual">Admin Desk Entry / Cash / NEFT</option>
                    <option value="manual_upi">Manual UPI Transfer</option>
                    <option value="gateway">Online Gateway</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={instNote}
                  onChange={(e) => setInstNote(e.target.value)}
                  placeholder="Optional remark (e.g. 1st EMI part received via UPI)"
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  disabled={recording}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {recording ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  Add Installment
                </button>
              </div>
            </form>
          )}

          {/* Installment History List */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
              Installment History ({installments.length})
            </h4>
            {installments.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                <Clock className="w-5 h-5 mx-auto text-slate-400 mb-1.5" />
                No installments recorded yet. Record one above or wait for borrower payment.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                {installments.map((inst, idx) => (
                  <div
                    key={inst.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500">#{idx + 1}</span>
                        <span className="text-sm font-bold text-emerald-700 tabular-nums">
                          ₹{Number(inst.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                          {inst.method.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {new Date(inst.paidAt).toLocaleString('en-IN')}
                        </span>
                        {inst.utrOrRef && (
                          <span className="font-mono text-slate-700">Ref: {inst.utrOrRef}</span>
                        )}
                        {inst.recordedBy && <span>By: {inst.recordedBy}</span>}
                      </div>
                      {inst.note && <div className="text-xs text-slate-600">{inst.note}</div>}
                    </div>

                    {canEdit && (
                      <div>
                        {confirmDeleteId === inst.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteInstallment(inst.id)}
                              disabled={deletingId === inst.id}
                              className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 disabled:opacity-50"
                            >
                              {deletingId === inst.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px] font-medium hover:bg-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(inst.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Remove installment entry"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
