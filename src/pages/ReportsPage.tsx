import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  RefreshCw,
  Calendar,
  TrendingUp,
  Layers,
  CreditCard,
  Users,
  CheckCircle2,
  Clock,
  XCircle,
  Award,
  ShieldCheck,
  Activity,
  FileText,
  ExternalLink,
  BadgePercent,
  Split,
  Trophy,
  Sliders,
} from 'lucide-react';
import { api } from '../services/api.js';
import { TeamMemberDossierModal } from '../components/TeamMemberDossierModal.js';

export const ReportsPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exportingType, setExportingType] = useState<'payments' | 'settlements' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [selectedDossierMemberId, setSelectedDossierMemberId] = useState<string | null>(null);
  const [editingExecConfig, setEditingExecConfig] = useState(false);
  const [commissionPercent, setCommissionPercent] = useState('2.5');
  const [monthlyTarget, setMonthlyTarget] = useState('100000');
  const [dailyTarget, setDailyTarget] = useState('5000');
  const [weeklyLinksTarget, setWeeklyLinksTarget] = useState('25');
  const [pressureThreshold, setPressureThreshold] = useState('50');
  const [savingExecConfig, setSavingExecConfig] = useState(false);

  const fetchReports = async () => {
    try {
      setLoading(true);
      const res = await api.getReportSummary();
      if (res.success) {
        setData(res.data);
        if (res.data?.executiveConfig) {
          const ec = res.data.executiveConfig;
          setCommissionPercent(String(ec.defaultCommissionPercent ?? ec.commissionPercent ?? 2.5));
          setMonthlyTarget(String(ec.defaultMonthlyTarget ?? ec.monthlyTargetAmount ?? 100000));
          setDailyTarget(String(ec.defaultDailyTarget ?? 5000));
          setWeeklyLinksTarget(String(ec.defaultWeeklyLinksTarget ?? 25));
          setPressureThreshold(String(ec.pressureAlertThresholdPercent ?? 50));
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const handleDownloadCsv = async (type: 'payments' | 'settlements') => {
    setExportError(null);
    setExportingType(type);
    try {
      await api.downloadReportsCsv(type);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Failed to export CSV.');
    } finally {
      setExportingType(null);
    }
  };

  const handleSaveExecConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExecConfig(true);
    try {
      await api.updateSettings({
        executiveConfig: {
          ...(data?.executiveConfig || {}),
          defaultCommissionPercent: Math.max(0, Math.min(100, parseFloat(commissionPercent) || 0)),
          defaultMonthlyTarget: Math.max(0, parseFloat(monthlyTarget) || 0),
          defaultDailyTarget: Math.max(0, parseFloat(dailyTarget) || 0),
          defaultWeeklyLinksTarget: Math.max(0, parseInt(weeklyLinksTarget, 10) || 0),
          pressureAlertThresholdPercent: Math.max(0, Math.min(100, parseFloat(pressureThreshold) || 50)),
        },
      });
      setEditingExecConfig(false);
      await fetchReports();
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Failed to save leaderboard rules.');
    } finally {
      setSavingExecConfig(false);
    }
  };

  const behavior = data?.customerBehavior;
  const teamMembers = data?.teamMemberBreakdown || [];
  const partialMetrics = data?.partialMetrics;
  const settlementMetrics = data?.settlementMetrics;
  const leaderboard = data?.executiveLeaderboard || [];
  const featureFlags = data?.featureFlags || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Operations &amp; Recovery Analytics</h1>
          <p className="text-xs text-slate-500">
            Granular customer behavior analysis, team member performance auditing, and daily settlement tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchReports}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
            title="Refresh Metrics"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleDownloadCsv('settlements')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            {exportingType === 'settlements' ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
            <span>Settlements &amp; UTR CSV</span>
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleDownloadCsv('payments')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-60"
          >
            {exportingType === 'payments' ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
            <span>Export Master CSV</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {exportError}
        </div>
      )}

      {/* KPI Cards: Collection & Customer Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Total Realized Collections
            </span>
            <div className="text-2xl font-black text-slate-900 font-mono mt-1">
              ₹{(behavior?.totalCollected || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-emerald-600 font-semibold mt-0.5 flex items-center gap-1">
              <TrendingUp size={11} />
              <span>{behavior?.overallConversionRate || 0}% overall conversion rate</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Average Ticket Size (AOV)
            </span>
            <div className="text-2xl font-black text-slate-900 font-mono mt-1">
              ₹{(behavior?.avgTicketSize || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-teal-600 font-semibold mt-0.5">
              Across all settled links
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
            <Award size={22} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Borrower Customer Base
            </span>
            <div className="text-2xl font-black text-slate-900 font-mono mt-1">
              {behavior?.totalCustomers || 0}
            </div>
            <div className="text-[10px] text-indigo-600 font-semibold mt-0.5">
              {behavior?.repeatBorrowers || 0} repeat customers (&gt;1 link)
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Users size={22} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Pending vs Settled Ratio
            </span>
            <div className="text-2xl font-black text-slate-900 font-mono mt-1">
              {behavior?.statusDistribution?.SUCCESS || 0} : {behavior?.statusDistribution?.PENDING || 0}
            </div>
            <div className="text-[10px] text-slate-500 font-semibold mt-0.5">
              {behavior?.statusDistribution?.EXPIRED || 0} expired • {behavior?.statusDistribution?.FAILED || 0} failed
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock size={22} />
          </div>
        </div>
      </div>

      {/* Partial EMI & Loan Settlement (OTS) Breakdown */}
      {(featureFlags.partialPaymentsEnabled !== false || featureFlags.settlementModeEnabled !== false) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {featureFlags.partialPaymentsEnabled !== false && partialMetrics && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
                    <Split size={17} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">Partial / EMI Installment Ledger</h3>
                    <p className="text-[11px] text-slate-500">
                      {partialMetrics.activePartiallyPaidCount ?? 0} active partial links • {partialMetrics.enabledLinks ?? 0} EMI-enabled links
                    </p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <span className="text-[10px] font-bold uppercase text-emerald-700">Collected in Partial</span>
                  <div className="text-lg font-extrabold font-mono text-emerald-900 tabular-nums mt-0.5">
                    ₹{Number(partialMetrics.partialCollected || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                  <span className="text-[10px] font-bold uppercase text-amber-700">Pending Installment Balance</span>
                  <div className="text-lg font-extrabold font-mono text-amber-900 tabular-nums mt-0.5">
                    ₹{Number(partialMetrics.partialRemaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {featureFlags.settlementModeEnabled !== false && settlementMetrics && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <BadgePercent size={17} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">One-Time Settlement (OTS) Summary</h3>
                    <p className="text-[11px] text-slate-500">
                      {settlementMetrics.closedSettlementCount ?? 0} closed of {settlementMetrics.totalSettlementLinks ?? 0} OTS settlement offers
                    </p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                  <span className="text-[10px] font-bold uppercase text-indigo-700">Settled Collection</span>
                  <div className="text-lg font-extrabold font-mono text-indigo-950 tabular-nums mt-0.5">
                    ₹{Number(settlementMetrics.settlementCollectedTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-500">Total Waivers Granted</span>
                  <div className="text-lg font-extrabold font-mono text-slate-800 tabular-nums mt-0.5">
                    ₹{Number(settlementMetrics.totalWaiverGranted || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Executive / Recovery Agent Commission Leaderboard */}
      {featureFlags.executiveLeaderboardEnabled !== false && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Trophy size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Executive Targets, Pressure &amp; Commission Leaderboard</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  Commission {data?.executiveConfig?.defaultCommissionPercent ?? 2.5}% · Monthly Target ₹
                  {Number(data?.executiveConfig?.defaultMonthlyTarget ?? 100000).toLocaleString('en-IN')} · Daily Target ₹
                  {Number(data?.executiveConfig?.defaultDailyTarget ?? 5000).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingExecConfig(!editingExecConfig)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <Sliders size={13} />
              <span>{editingExecConfig ? 'Close Rules' : 'Targets & Pressure Rules'}</span>
            </button>
          </div>

          {editingExecConfig && (
            <form onSubmit={handleSaveExecConfig} className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Commission (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={commissionPercent}
                  onChange={(e) => setCommissionPercent(e.target.value)}
                  className="w-28 px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Monthly Target (₹)</label>
                <input
                  type="number"
                  step="500"
                  min="0"
                  value={monthlyTarget}
                  onChange={(e) => setMonthlyTarget(e.target.value)}
                  className="w-36 px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Daily Target (₹)</label>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={dailyTarget}
                  onChange={(e) => setDailyTarget(e.target.value)}
                  className="w-32 px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Weekly Links Quota</label>
                <input
                  type="number"
                  min="0"
                  value={weeklyLinksTarget}
                  onChange={(e) => setWeeklyLinksTarget(e.target.value)}
                  className="w-28 px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pressure Alert (%)</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={pressureThreshold}
                  onChange={(e) => setPressureThreshold(e.target.value)}
                  className="w-28 px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono font-bold tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={savingExecConfig}
                className="px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {savingExecConfig ? 'Saving...' : 'Save Target Rules'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Rank</th>
                  <th className="py-3 px-4">Executive</th>
                  <th className="py-3 px-4">Cases / Weekly Quota</th>
                  <th className="py-3 px-4">Total / Today</th>
                  <th className="py-3 px-4">Target Pace &amp; Deficit</th>
                  <th className="py-3 px-4">Pressure Status</th>
                  <th className="py-3 px-4 text-right">Earned Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      Assign executive names on payment links to populate target tracking &amp; commission leaderboard.
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((row: any, idx: number) => (
                    <tr key={row.executiveName} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 font-mono font-bold text-slate-700">#{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.executiveName}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Pending: ₹{Number(row.pendingReceivable || 0).toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                        <div>
                          {row.fullPaidCases} / {row.totalCases} ({row.conversionRate}%)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          7d links: {row.weeklyLinksCount}/{row.weeklyLinksTarget}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        <div className="font-bold text-emerald-700">
                          ₹{Number(row.totalCollected || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Today: ₹{Number(row.todayCollected || 0).toLocaleString('en-IN')} / ₹{Number(row.dailyTarget || 0).toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.pressureStatus === 'ON_TRACK'
                                  ? 'bg-emerald-600'
                                  : row.pressureStatus === 'AT_RISK'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-600'
                              }`}
                              style={{ width: `${Math.min(100, row.targetAchievementPercent || 0)}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                            {row.targetAchievementPercent ?? 0}%
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          Need ₹{Number(row.requiredDailyRunRate || 0).toLocaleString('en-IN')}/day · Gap ₹
                          {Number(row.deficitGap || 0).toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${
                            row.pressureStatus === 'ON_TRACK'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : row.pressureStatus === 'AT_RISK'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {row.pressureStatus === 'ON_TRACK'
                            ? 'On Track'
                            : row.pressureStatus === 'AT_RISK'
                              ? 'At Risk'
                              : 'Behind Target'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-extrabold text-teal-800 tabular-nums">
                        ₹{Number(row.commissionEarned || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Team Member Auditing & Performance Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Team Member &amp; Agent Performance Audit</h3>
            <p className="text-xs text-slate-500">
              Direct tracking of links generated, collection amounts recovered, and efficiency per staff member
            </p>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
            <Users size={13} />
            <span>{teamMembers.length} Active Staff</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Member Name &amp; User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Total Links</th>
                <th className="py-3 px-4">Created Today</th>
                <th className="py-3 px-4">Created Yesterday</th>
                <th className="py-3 px-4">Settled (Paid)</th>
                <th className="py-3 px-4">Total Collected</th>
                <th className="py-3 px-4">Conversion Rate</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {teamMembers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No team member activity recorded yet.
                  </td>
                </tr>
              ) : (
                teamMembers.map((member: any) => (
                  <tr key={member.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{member.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">@{member.username}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 uppercase">
                        {member.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-800">
                      {member.totalLinks}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-lg border border-teal-100">
                        {member.todayLinks || 0} links
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-100">
                        {member.yesterdayLinks || 0} links
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-600">
                      {member.paidLinks}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      ₹{Number(member.totalCollected).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-teal-500 rounded-full"
                            style={{ width: `${Math.min(member.conversionRate, 100)}%` }}
                          ></div>
                        </div>
                        <span className="font-bold text-slate-700 font-mono text-[11px]">
                          {member.conversionRate}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setSelectedDossierMemberId(member.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shadow-xs transition cursor-pointer"
                        title="View Full Activity & Created Links Dossier"
                      >
                        <Activity size={12} className="text-teal-400" />
                        <span>View Dossier</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daily Collections (Last 7 Days) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Daily Collections (Last 7 Days)</h3>
            <p className="text-xs text-slate-500">Verified paid settlement volumes across all brands</p>
          </div>
          <Calendar size={16} className="text-teal-600" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3">
          {data?.dailyBreakdown?.map((d: any, idx: number) => (
            <div
              key={idx}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between"
            >
              <span className="text-[11px] font-semibold text-slate-500">{d.date}</span>
              <div className="mt-3">
                <div className="text-base font-extrabold text-slate-900 font-mono">
                  ₹{Number(d.collected).toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-teal-600 font-semibold mt-0.5">{d.count} payments</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Brand-Wise & Gateway-Wise Split */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Brand-Wise Collections */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Brand-Wise Performance</h3>
              <p className="text-xs text-slate-500">Breakdown per lending entity</p>
            </div>
            <Layers size={16} className="text-indigo-600" />
          </div>

          <div className="space-y-3">
            {data?.brandBreakdown?.map((b: any) => (
              <div key={b.brandId} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-xs text-slate-900">{b.brandName}</span>
                  <span className="font-mono font-extrabold text-xs text-emerald-600">
                    ₹{Number(b.totalCollected).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{b.paidCount} paid of {b.totalLinks} links generated</span>
                  <span className="font-bold text-slate-700">
                    {b.totalLinks > 0 ? Math.round((b.paidCount / b.totalLinks) * 100) : 0}% recovery rate
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Gateway-Wise Collections */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Gateway-Wise Distribution</h3>
              <p className="text-xs text-slate-500">Routing volume across payment providers</p>
            </div>
            <CreditCard size={16} className="text-teal-600" />
          </div>

          <div className="space-y-3">
            {data?.gatewayBreakdown?.map((g: any) => (
              <div key={g.gatewayId} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-xs text-slate-900">{g.gatewayName}</span>
                  <span className="font-mono font-extrabold text-xs text-emerald-600">
                    ₹{Number(g.totalCollected).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{g.paidCount} completed transactions</span>
                  <span className="font-mono text-[10px] uppercase font-semibold text-slate-500 bg-slate-200/60 px-2 py-0.5 rounded">
                    Adapter: {g.adapter}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Deep-Dive Team Member Dossier Modal */}
      <TeamMemberDossierModal
        memberId={selectedDossierMemberId}
        isOpen={Boolean(selectedDossierMemberId)}
        onClose={() => setSelectedDossierMemberId(null)}
      />
    </div>
  );
};
