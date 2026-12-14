import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  Clock,
  AlertTriangle,
  ArrowUpRight,
  Plus,
  RefreshCw,
  ShieldCheck,
  BarChart3,
  User,
  Shield,
  MessageSquare,
  CheckCircle2,
} from 'lucide-react';
import { api, getCachedUser } from '../services/api.js';

interface DashboardProps {
  onNavigate: (tab: string) => void;
}

export const DashboardPage: React.FC<DashboardProps> = ({ onNavigate }) => {
  const currentUser = getCachedUser();
  const isPrivileged =
    currentUser?.role === 'super_admin' ||
    currentUser?.role === 'admin' ||
    currentUser?.role === 'manager';

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState('ALL');
  const [teamMembers, setTeamMembers] = useState<any[]>([]);

  const fetchStats = async () => {
    try {
      setLoading(true);
      setError(null);
      const [statsRes, teamRes] = await Promise.all([
        api.getDashboardStats(selectedMemberId),
        isPrivileged
          ? api.getTeamMembers().catch(() => ({ success: false, team: [] }))
          : Promise.resolve({ success: false, team: [] }),
      ]);

      if (statsRes.success) {
        setStats(statsRes.data);
      }
      if (teamRes.success && teamRes.team) {
        setTeamMembers(teamRes.team);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, [selectedMemberId]);

  if (loading && !stats) {
    return (
      <div className="space-y-6">
        <div className="h-20 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const dailyTarget = Number(stats?.dailyTarget || 0);
  const collectedToday = Number(stats?.collectedToday || 0);
  const dailyPct = dailyTarget > 0 ? Math.min(100, Math.round((collectedToday / dailyTarget) * 100)) : 0;

  const monthlyTarget = Number(stats?.monthlyTarget || 0);
  const totalCollected = Number(stats?.totalCollected || 0);
  const monthlyPct =
    monthlyTarget > 0 ? Math.min(100, Math.round((totalCollected / monthlyTarget) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Executive Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Operations Overview</h1>
          <p className="text-xs text-slate-500 mt-1">
            Collections velocity, proof review queue, WhatsApp sender readiness, and gateway status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isPrivileged ? (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <User size={13} className="text-slate-500 shrink-0" />
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="bg-transparent text-slate-800 font-medium text-xs focus:outline-none cursor-pointer"
                title="Filter Dashboard by Team Member"
              >
                <option value="ALL">All Team Members ({teamMembers.length || 'All'})</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.username} (@{m.username})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium">
              <Shield size={13} className="text-teal-600 shrink-0" />
              <span>{currentUser?.name || currentUser?.username}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs border border-slate-200 transition whitespace-nowrap cursor-pointer"
          >
            <BarChart3 size={14} className="text-slate-500" />
            <span>Reports & Targets</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('payment-links')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition whitespace-nowrap cursor-pointer"
          >
            <Plus size={14} />
            <span>Create Payment Link</span>
          </button>

          <button
            type="button"
            onClick={fetchStats}
            title="Refresh Statistics"
            className="p-2 rounded-lg bg-white hover:bg-slate-50 text-slate-500 border border-slate-200 transition cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between">
          <span>Error loading metrics: {error}</span>
          <button type="button" onClick={fetchStats} className="underline font-semibold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* 4 Crisp Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Collected Revenue</span>
            <TrendingUp size={16} className="text-emerald-600" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
              ₹{stats?.totalCollectedFormatted || '0.00'}
            </div>
            <div className="flex items-center gap-1.5 mt-1.5 text-xs text-slate-500 tabular-nums">
              <span className="font-medium text-emerald-700">
                +₹{Number(collectedToday).toLocaleString('en-IN')} today
              </span>
              <span aria-hidden="true">·</span>
              <span>{stats?.successfulPayments || 0} settled</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('payment-links')}
          className="bg-white p-5 rounded-xl border border-slate-200 hover:border-slate-300 transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-slate-500">Pending Proof Reviews</span>
            <Clock size={16} className={stats?.pendingReviewCount > 0 ? 'text-amber-600' : 'text-slate-400'} />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
              {stats?.pendingReviewCount || 0}
            </div>
            <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500">
              <span>{stats?.pendingPayments || 0} active links</span>
              <span className="text-teal-700 font-medium inline-flex items-center gap-0.5">
                Review Queue <ArrowUpRight size={12} />
              </span>
            </div>
          </div>
        </button>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Overdue DPD Cases</span>
            <AlertTriangle size={16} className={stats?.dpdOverdueCount > 0 ? 'text-rose-600' : 'text-slate-400'} />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
              {stats?.dpdOverdueCount || 0}
            </div>
            <div className="flex items-center gap-1.5 mt-1.5 text-xs text-slate-500 tabular-nums">
              <span>{stats?.partialPaidCount || 0} partial EMIs</span>
              <span aria-hidden="true">·</span>
              <span>{stats?.expiredLinks || 0} expired</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('whatsapp-crm')}
          className="bg-white p-5 rounded-xl border border-slate-200 hover:border-slate-300 transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-slate-500">WhatsApp Senders Ready</span>
            <MessageSquare size={16} className="text-teal-600" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
              {stats?.readyWaCount || 0} / {stats?.totalWaCount || 0}
            </div>
            <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500 tabular-nums">
              <span>{stats?.connectedWaCount || 0} connected online</span>
              <span className="text-teal-700 font-medium inline-flex items-center gap-0.5">
                Open CRM <ArrowUpRight size={12} />
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Recovery Target Attainment + Pending Proof Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recovery Target Progress */}
        <div className="lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Recovery Target Pace</h3>
              <p className="text-xs text-slate-500">Daily and monthly quota attainment</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Team Targets</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-medium text-slate-700">Today vs Daily Quota</span>
                <span className="font-mono text-slate-900">
                  ₹{collectedToday.toLocaleString('en-IN')} / ₹{dailyTarget.toLocaleString('en-IN')} ({dailyPct}%)
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    dailyPct >= 75 ? 'bg-emerald-600' : dailyPct >= 40 ? 'bg-amber-500' : 'bg-rose-600'
                  }`}
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-medium text-slate-700">Cumulative vs Monthly Target</span>
                <span className="font-mono text-slate-900">
                  ₹{totalCollected.toLocaleString('en-IN')} / ₹{monthlyTarget.toLocaleString('en-IN')} ({monthlyPct}%)
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-slate-900 rounded-full transition-all"
                  style={{ width: `${monthlyPct}%` }}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 tabular-nums">
              <span>Links Today: {stats?.linksCreatedToday || 0}</span>
              <span>Yesterday: {stats?.linksCreatedYesterday || 0}</span>
              <span>Success Rate: {stats?.successRate ?? 100}%</span>
            </div>
          </div>
        </div>

        {/* Pending Proof Verification Queue */}
        <div className="lg:col-span-7 bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Manual Proof Review Queue</h3>
              <p className="text-xs text-slate-500">Customer UTRs awaiting verification</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payment-links')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Open Payment Links</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          {stats?.pendingReviewQueue?.length ? (
            <div className="divide-y divide-slate-100">
              {stats.pendingReviewQueue.slice(0, 4).map((q: any) => (
                <div key={q.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {q.customerName}
                      <span className="text-slate-400 font-normal"> · {q.brandName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {q.token} · UTR: {q.utrNumber || 'Screenshot Attached'}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      ₹{q.amountFormatted}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('payment-links')}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium text-[11px] cursor-pointer"
                    >
                      Verify
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <CheckCircle2 size={15} className="text-emerald-600" />
              <span>All submitted customer proofs are cleared.</span>
            </div>
          )}
        </div>
      </div>

      {/* Gateway Health Grid */}
      <div className="bg-white p-5 rounded-xl border border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Payment Gateways & UPI Pool</h3>
            <p className="text-xs text-slate-500">Configured payment adapters and operational state</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('gateway-accounts')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Manage Gateways</span>
            <ArrowUpRight size={13} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {stats?.gatewayHealth?.map((gw: any) => (
            <div
              key={gw.id}
              className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-semibold text-xs text-slate-900 truncate">
                  {gw.name}
                  {gw.isSandbox && <span className="ml-1.5 text-[11px] text-amber-700 font-mono">(Sandbox)</span>}
                </div>
                <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                  {gw.adapter} · {gw.lastTestStatus || 'Ready'}
                </div>
              </div>
              <span
                className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  gw.isActive ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {gw.isActive ? 'Active' : 'Paused'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Transactions & Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Recent Transactions</h3>
              <p className="text-xs text-slate-500">Latest confirmed and active payment orders</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View Ledger</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="pb-2.5 pr-3">Order Ref</th>
                  <th className="pb-2.5 pr-3">Customer</th>
                  <th className="pb-2.5 pr-3">Brand</th>
                  <th className="pb-2.5 pr-3 text-right">Amount</th>
                  <th className="pb-2.5 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {stats?.recentTransactions?.length ? (
                  stats.recentTransactions.map((tx: any) => (
                    <tr key={tx.id} className="hover:bg-slate-50 transition">
                      <td className="py-2.5 pr-3 font-mono font-medium text-slate-800">
                        {tx.merchantOrderNo}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{tx.customerName}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{tx.brandName}</td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 text-right tabular-nums">
                        ₹{Number(tx.amount).toFixed(2)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <span
                          className={`text-[11px] font-semibold ${
                            tx.status === 'SUCCESS'
                              ? 'text-emerald-700'
                              : tx.status === 'FAILED'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      No transactions recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Activity Feed</h3>
            <ShieldCheck size={15} className="text-slate-400" />
          </div>

          <div className="space-y-3">
            {stats?.recentActivity?.slice(0, 6).map((log: any) => (
              <div key={log.id} className="text-xs pb-2.5 border-b border-slate-100 last:border-0 last:pb-0">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5 tabular-nums">
                  <span className="font-semibold text-slate-700">{log.action}</span>
                  <span>{new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="text-slate-600 text-[11px] leading-relaxed line-clamp-2">{log.details}</p>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono">{log.adminUsername}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
