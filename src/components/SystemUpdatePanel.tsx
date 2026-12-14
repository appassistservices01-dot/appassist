import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileArchive,
  FileCode2,
  FolderArchive,
  Hammer,
  History,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../services/api.js';

interface UpdateHistoryEntry {
  id: string;
  actionType?: 'update' | 'downgrade' | 'snapshot';
  version: string;
  previousVersion?: string;
  title: string;
  description?: string;
  appliedBy: string;
  appliedAt: string;
  appliedCount: number;
  removedCount?: number;
  backendChanged: boolean;
  frontendChanged: boolean;
  buildRan: boolean;
  buildSuccess?: boolean;
  backupFile?: string;
  sampleFiles: string[];
}

interface BackupItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  previousVersion?: string;
  targetVersion?: string;
  snapshotType?: 'full' | 'partial';
  label?: string;
  fileCount?: number;
}

export const SystemUpdatePanel: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [statusData, setStatusData] = useState<{
    state: { currentVersion: string; lastUpdatedAt: string | null; history: UpdateHistoryEntry[] };
    backups: BackupItem[];
    spec: any;
    environment: string;
    hasBuiltDist: boolean;
  } | null>(null);

  // ZIP Upload & Inspect state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<any>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [createBackup, setCreateBackup] = useState(true);
  const [runBuildMode, setRunBuildMode] = useState<'auto' | 'true' | 'false'>('auto');
  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<any>(null);

  // Full source download options
  const [includeDistInFull, setIncludeDistInFull] = useState(false);
  const [includeDataInFull, setIncludeDataInFull] = useState(false);
  const [downloadingFull, setDownloadingFull] = useState(false);
  const [downloadingStarter, setDownloadingStarter] = useState(false);

  // Snapshot / Downgrade / Delete states
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  const [downgradeTarget, setDowngradeTarget] = useState<BackupItem | null>(null);
  const [cleanAddedFiles, setCleanAddedFiles] = useState(true);
  const [runBuildOnDowngrade, setRunBuildOnDowngrade] = useState(false);
  const [rollingBackFile, setRollingBackFile] = useState<string | null>(null);

  const [inspectedBackup, setInspectedBackup] = useState<{
    filename: string;
    sizeBytes: number;
    createdAt: string;
    meta: any;
    files: { path: string; size: number }[];
  } | null>(null);
  const [inspectingBackupName, setInspectingBackupName] = useState<string | null>(null);

  const [confirmDeleteBackup, setConfirmDeleteBackup] = useState<string | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmClearAllBackups, setConfirmClearAllBackups] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadStatus = async () => {
    try {
      setLoading(true);
      const res = await api.getSystemUpdateStatus();
      if (res.success) {
        setStatusData(res);
      }
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to load system update status.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setInspection(null);
    setInspectError(null);
    setApplyResult(null);
    setActionMsg(null);
    if (!file) return;

    try {
      setInspecting(true);
      const res = await api.inspectSystemUpdateZip(file);
      if (res.success && res.inspection) {
        setInspection(res.inspection);
        setRunBuildMode(res.inspection.recommendsBuild ? 'true' : 'auto');
      }
    } catch (err: any) {
      setInspectError(err.message || 'Failed to inspect update ZIP.');
    } finally {
      setInspecting(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!selectedFile || !inspection?.valid) return;
    try {
      setApplying(true);
      setActionMsg(null);
      setApplyResult(null);
      const res = await api.applySystemUpdateZip(selectedFile, {
        createBackup,
        runBuild: runBuildMode,
      });
      setApplyResult(res);
      setActionMsg({
        type: 'success',
        text: `Update v${res.version} installed (${res.appliedCount} file(s) updated).`,
      });
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to install update.' });
    } finally {
      setApplying(false);
    }
  };

  const handleDownloadFullWebsite = async () => {
    try {
      setDownloadingFull(true);
      setActionMsg(null);
      const res = await api.downloadCodeUpdateStarterZip({
        mode: 'full',
        includeDist: includeDistInFull,
        includeData: includeDataInFull,
      });
      setActionMsg({
        type: 'success',
        text: `Complete website source ZIP downloaded (${res.fileCount} files: ${res.filename}).`,
      });
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Complete source export failed.' });
    } finally {
      setDownloadingFull(false);
    }
  };

  const handleDownloadStarter = async () => {
    try {
      setDownloadingStarter(true);
      setActionMsg(null);
      const res = await api.downloadCodeUpdateStarterZip({ mode: 'starter' });
      setActionMsg({
        type: 'success',
        text: `Update starter ZIP downloaded (${res.fileCount} files: ${res.filename}).`,
      });
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Starter export failed.' });
    } finally {
      setDownloadingStarter(false);
    }
  };

  const handleCreateManualSnapshot = async () => {
    try {
      setCreatingSnapshot(true);
      setActionMsg(null);
      const res = await api.createSystemSnapshot(snapshotLabel.trim() || undefined);
      setSnapshotLabel('');
      setActionMsg({
        type: 'success',
        text: `Restore point saved: ${res.filename} (${res.fileCount} files).`,
      });
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to save restore snapshot.' });
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const handleRebuildFrontend = async () => {
    try {
      setRebuilding(true);
      setActionMsg(null);
      await api.rebuildSystemFrontend();
      setActionMsg({ type: 'success', text: 'Production frontend build (dist/) completed cleanly.' });
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Production build failed.' });
    } finally {
      setRebuilding(false);
    }
  };

  const handleConfirmDowngrade = async () => {
    if (!downgradeTarget) return;
    const filename = downgradeTarget.filename;
    try {
      setRollingBackFile(filename);
      setActionMsg(null);
      const res = await api.rollbackSystemUpdate(filename, {
        cleanAddedFiles,
        runBuild: runBuildOnDowngrade ? true : undefined,
      });
      setDowngradeTarget(null);
      if (res.success) {
        setActionMsg({
          type: 'success',
          text: `Downgraded to v${res.restoredVersion}: restored ${res.restoredCount} file(s)${
            res.removedCount ? `, removed ${res.removedCount} newer file(s)` : ''
          }${res.requiresRestart ? '. Restart server to reload backend code.' : '.'}`,
        });
        await loadStatus();
      }
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Downgrade failed.' });
    } finally {
      setRollingBackFile(null);
    }
  };

  const handleInspectBackup = async (filename: string) => {
    try {
      setInspectingBackupName(filename);
      const res = await api.inspectBackupSnapshot(filename);
      if (res.success && res.backup) {
        setInspectedBackup(res.backup);
      }
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to inspect backup ZIP.' });
    } finally {
      setInspectingBackupName(null);
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    try {
      await api.deleteBackupSnapshot(filename);
      setConfirmDeleteBackup(null);
      setActionMsg({ type: 'success', text: `Deleted snapshot ${filename}.` });
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to delete snapshot.' });
    }
  };

  const handlePruneBackups = async (keepLatest: number) => {
    try {
      const res = await api.pruneBackupSnapshots(keepLatest);
      setConfirmClearAllBackups(false);
      setActionMsg({
        type: 'success',
        text: `Deleted ${res.deletedCount} snapshot file(s)${keepLatest > 0 ? ` (kept latest ${keepLatest})` : ''}.`,
      });
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to prune snapshots.' });
    }
  };

  const handleDeleteHistoryEntry = async (id: string) => {
    try {
      await api.deleteUpdateHistoryEntry(id);
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to delete history record.' });
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await api.clearUpdateHistory();
      setConfirmClearHistory(false);
      setActionMsg({ type: 'success', text: `Cleared ${res.deletedCount} history entry(s).` });
      await loadStatus();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Failed to clear history.' });
    }
  };

  const handleRestartServer = async () => {
    try {
      setConfirmRestartOpen(false);
      setRestarting(true);
      await api.restartSystemServer();
      setActionMsg({
        type: 'success',
        text: 'Server restart triggered. Reloading page in 4 seconds...',
      });
      setTimeout(() => {
        window.location.reload();
      }, 4000);
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message || 'Restart request failed.' });
      setRestarting(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  if (loading && !statusData) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        <RefreshCw size={22} className="animate-spin mx-auto mb-2 text-teal-600" />
        Loading System Update Center...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Status Banner */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 border border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-500/20 text-teal-300 font-mono text-[11px] font-bold border border-teal-500/30">
              <PackageCheck size={13} />
              <span>v{statusData?.state?.currentVersion || '1.0.0'}</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-mono text-[11px] uppercase">
              {statusData?.environment || 'development'}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold border border-emerald-500/25">
              <ShieldCheck size={12} />
              <span>Live data/ &amp; .env Protected</span>
            </span>
            {statusData?.state?.lastUpdatedAt && (
              <span className="text-[11px] text-slate-400">
                Updated: {new Date(statusData.state.lastUpdatedAt).toLocaleString()}
              </span>
            )}
          </div>
          <h3 className="text-base font-bold">Direct Software Update, Complete Export &amp; Downgrade Manager</h3>
          <p className="text-xs text-slate-300 max-w-2xl">
            Install updates via ZIP, export the complete website source code after multiple updates, create manual restore points, downgrade cleanly to any prior version, or delete old snapshots and logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={rebuilding}
            onClick={handleRebuildFrontend}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer disabled:opacity-50"
          >
            {rebuilding ? <RefreshCw size={14} className="animate-spin" /> : <Hammer size={14} />}
            <span>{rebuilding ? 'Building...' : 'Rebuild UI (dist/)'}</span>
          </button>

          {confirmRestartOpen ? (
            <div className="flex items-center gap-1.5 bg-amber-950/90 border border-amber-500/50 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] text-amber-200 font-semibold">Restart Node now?</span>
              <button
                type="button"
                onClick={handleRestartServer}
                className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold cursor-pointer"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmRestartOpen(false)}
                className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={restarting}
              onClick={() => setConfirmRestartOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <Server size={14} />
              <span>{restarting ? 'Restarting...' : 'Restart Server'}</span>
            </button>
          )}
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            actionMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionMsg.type === 'success' ? (
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={16} className="text-rose-600 shrink-0" />
            )}
            <span>{actionMsg.text}</span>
          </div>
          <button type="button" onClick={() => setActionMsg(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Complete Website Source Code Export Center */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700 shrink-0">
              <FolderArchive size={19} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Download Complete Website Source Code &amp; Deployment Archives</h4>
              <p className="text-xs text-slate-500">
                After applying 2, 4, or more updates, export the entire updated codebase as one clean ZIP ready to deploy on any new server, VPS, or Railway account.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={downloadingFull}
              onClick={handleDownloadFullWebsite}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {downloadingFull ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
              <span>{downloadingFull ? 'Packaging Website...' : 'Download Complete Website (.zip)'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingStarter}
              onClick={handleDownloadStarter}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {downloadingStarter ? <RefreshCw size={14} className="animate-spin" /> : <Code2 size={14} />}
              <span>Export Patch Starter (.zip)</span>
            </button>

            <button
              type="button"
              onClick={() => api.downloadManifestTemplate()}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              <FileCode2 size={14} />
              <span>Manifest</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="font-bold text-slate-800">Complete Website Export Options</div>
            <label className="flex items-center gap-2 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={includeDistInFull}
                onChange={(e) => setIncludeDistInFull(e.target.checked)}
                className="rounded text-indigo-600"
              />
              <span>
                Include prebuilt frontend <code>dist/</code> folder (faster startup without running build)
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={includeDataInFull}
                onChange={(e) => setIncludeDataInFull(e.target.checked)}
                className="rounded text-indigo-600"
              />
              <span>
                Include live <code>data/</code> database &amp; settings (<code>.env</code> secrets stay excluded)
              </span>
            </label>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2">
            <div>
              <div className="font-bold text-slate-800">Create Manual Full-Codebase Restore Point</div>
              <p className="text-[11px] text-slate-500">
                Save a snapshot of your current code state before testing changes or installing updates.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder={`Optional label (e.g. Stable v${statusData?.state?.currentVersion || '1.0.0'})`}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              />
              <button
                type="button"
                disabled={creatingSnapshot}
                onClick={handleCreateManualSnapshot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {creatingSnapshot ? <RefreshCw size={13} className="animate-spin" /> : <BookmarkPlus size={13} />}
                <span>Save Snapshot</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 6 Cols: Upload & Apply ZIP */}
        <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="w-10 h-10 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
              <Upload size={19} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Upload Standard Update Package (.zip)</h4>
              <p className="text-xs text-slate-500">
                Dry-run scanned first • Automatic full-codebase rollback snapshot created before install
              </p>
            </div>
          </div>

          <div>
            <input
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              onChange={handleFileChange}
              className="w-full text-xs text-slate-700 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 border border-slate-200 rounded-2xl p-2 bg-slate-50 cursor-pointer"
            />
          </div>

          {inspecting && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
              <RefreshCw size={15} className="animate-spin text-teal-600" />
              <span>Scanning ZIP archive, validating paths, and checking manifest...</span>
            </div>
          )}

          {inspectError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2">
              <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
              <span>{inspectError}</span>
            </div>
          )}

          {inspection && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileArchive size={16} className="text-teal-600" />
                    <span className="font-bold text-slate-900">
                      {inspection.manifest?.title || selectedFile?.name || 'Update Package'}
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-lg bg-teal-100 text-teal-800 font-mono text-[11px] font-bold">
                    v{inspection.manifest?.version || 'patch'}
                  </span>
                </div>

                {inspection.manifest?.description && (
                  <p className="text-[11px] text-slate-600">{inspection.manifest.description}</p>
                )}

                {inspection.wrapperStripped && (
                  <div className="text-[11px] text-teal-800 bg-teal-50 px-2.5 py-1.5 rounded-lg border border-teal-200">
                    Auto-normalized wrapper folder: <code>{inspection.wrapperStripped}</code>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Files</div>
                    <div className="text-sm font-black text-slate-900">{inspection.counts.applicable}</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Frontend</div>
                    <div className="text-sm font-black text-teal-700">
                      {inspection.counts.frontendSrc + inspection.counts.frontendDist}
                    </div>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Backend</div>
                    <div className="text-sm font-black text-indigo-700">{inspection.counts.backendServer}</div>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <div className="text-[10px] text-slate-400 font-semibold">Size</div>
                    <div className="text-sm font-black text-slate-700">
                      {formatBytes(inspection.totalUncompressedBytes)}
                    </div>
                  </div>
                </div>

                <div className="max-h-36 overflow-y-auto bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {inspection.files.slice(0, 60).map((f: any, idx: number) => (
                    <div key={idx} className="px-3 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono text-slate-800 truncate pr-2">{f.targetPath}</span>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">{formatBytes(f.size)}</span>
                    </div>
                  ))}
                  {inspection.files.length > 60 && (
                    <div className="px-3 py-1.5 text-[11px] text-slate-500 text-center">
                      ...and {inspection.files.length - 60} more file(s)
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={createBackup}
                    onChange={(e) => setCreateBackup(e.target.checked)}
                    className="rounded text-teal-600"
                  />
                  <span>Create full-codebase downgrade snapshot before installing (Recommended)</span>
                </label>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-200">
                  <span className="font-semibold text-slate-700">Frontend Build:</span>
                  <select
                    value={runBuildMode}
                    onChange={(e) => setRunBuildMode(e.target.value as 'auto' | 'true' | 'false')}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                  >
                    <option value="auto">Auto (rebuild if src/ changed in production)</option>
                    <option value="true">Always run vite build after update</option>
                    <option value="false">Skip build</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={applying}
                  onClick={handleApplyUpdate}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
                >
                  {applying ? <RefreshCw size={14} className="animate-spin" /> : <PackageCheck size={14} />}
                  <span>{applying ? 'Installing Update & Building...' : 'Install Update Now'}</span>
                </button>
              </div>
            </div>
          )}

          {applyResult && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 text-xs">
              <div className="font-bold text-emerald-950 flex items-center justify-between">
                <span>Update v{applyResult.version} Installed</span>
                <span className="font-mono text-[11px]">{applyResult.appliedCount} file(s)</span>
              </div>
              {applyResult.backupFile && (
                <div className="text-[11px] text-emerald-800">
                  Full Downgrade Snapshot Saved: <code>{applyResult.backupFile}</code>
                </div>
              )}
              {applyResult.buildRan && (
                <div className="space-y-1">
                  <div className={`text-[11px] font-bold ${applyResult.buildSuccess ? 'text-emerald-800' : 'text-rose-700'}`}>
                    Production Build: {applyResult.buildSuccess ? 'Succeeded (dist/ updated)' : 'Failed'}
                  </div>
                  {applyResult.buildLog && (
                    <pre className="p-2.5 rounded-xl bg-slate-900 text-slate-200 font-mono text-[10px] max-h-28 overflow-y-auto whitespace-pre-wrap">
                      {applyResult.buildLog}
                    </pre>
                  )}
                </div>
              )}
              {applyResult.requiresRestart && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-center justify-between gap-2">
                  <span className="text-[11px]">
                    <b>Backend changed:</b> Restart server to reload API logic.
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmRestartOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Restart
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Package Standard Reference */}
          <div className="p-4 rounded-2xl bg-slate-900 text-slate-200 text-[11px] font-mono leading-relaxed space-y-1.5">
            <div className="font-sans font-bold text-xs text-teal-300 mb-1">Standard ZIP Update Format</div>
            <div>update-package.zip</div>
            <div>├── update-manifest.json (version, title, runBuild)</div>
            <div>├── src/ &amp; dist/ (frontend React code / build)</div>
            <div>├── server/ &amp; server.ts (backend routes &amp; services)</div>
            <div>└── index.html / package.json</div>
          </div>
        </div>

        {/* Right 6 Cols: Advanced Snapshots, Downgrade & Delete Controls */}
        <div className="lg:col-span-6 space-y-6">
          {/* Snapshots & Downgrade */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <RotateCcw size={16} className="text-amber-600" />
                <span>Restore Points &amp; Version Downgrade ({statusData?.backups?.length || 0})</span>
              </div>

              {statusData?.backups && statusData.backups.length > 0 && (
                <div className="flex items-center gap-2">
                  {statusData.backups.length > 3 && (
                    <button
                      type="button"
                      onClick={() => handlePruneBackups(3)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Keep Latest 3
                    </button>
                  )}
                  {confirmClearAllBackups ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handlePruneBackups(0)}
                        className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Delete All
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAllBackups(false)}
                        className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAllBackups(true)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Delete All
                    </button>
                  )}
                </div>
              )}
            </div>

            {statusData?.backups && statusData.backups.length > 0 ? (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {statusData.backups.map((b) => (
                  <div
                    key={b.filename}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          {b.previousVersion && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">
                              Restore v{b.previousVersion}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              b.snapshotType === 'full'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {b.snapshotType === 'full' ? 'Full Snapshot' : 'Patch Backup'}
                          </span>
                          {b.fileCount !== undefined && (
                            <span className="text-[10px] text-slate-500 font-medium">{b.fileCount} files</span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] font-bold text-slate-800 truncate">{b.filename}</div>
                        <div className="text-[10px] text-slate-500">
                          {formatBytes(b.sizeBytes)} • {new Date(b.createdAt).toLocaleString()}
                          {b.label ? ` • ${b.label}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInspectBackup(b.filename)}
                          disabled={inspectingBackupName === b.filename}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                        >
                          <Eye size={12} />
                          <span>{inspectingBackupName === b.filename ? 'Reading...' : 'Inspect'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => api.downloadBackupSnapshot(b.filename)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-indigo-700 text-[11px] font-semibold cursor-pointer"
                        >
                          <Download size={12} />
                          <span>ZIP</span>
                        </button>

                        {confirmDeleteBackup === b.filename ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteBackup(b.filename)}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBackup(null)}
                              className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBackup(b.filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-rose-700 text-[11px] font-semibold cursor-pointer"
                          >
                            <Trash2 size={12} />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setCleanAddedFiles(b.snapshotType === 'full');
                          setRunBuildOnDowngrade(false);
                          setDowngradeTarget(b);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer shadow-xs"
                      >
                        <ArrowDownLeft size={13} />
                        <span>Downgrade / Restore</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center text-[11px] text-slate-500">
                No restore snapshots yet. Click <b>Save Snapshot</b> above or install any update ZIP to create one automatically.
              </div>
            )}
          </div>

          {/* History Log with Delete Controls */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <History size={16} className="text-indigo-600" />
                <span>Update &amp; Downgrade Log ({statusData?.state?.history?.length || 0})</span>
              </div>

              {statusData?.state?.history && statusData.state.history.length > 0 && (
                confirmClearHistory ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Confirm Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(false)}
                      className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearHistory(true)}
                    className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Clear History
                  </button>
                )
              )}
            </div>

            {statusData?.state?.history && statusData.state.history.length > 0 ? (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {statusData.state.history.map((h) => {
                  const linkedBackup = h.backupFile
                    ? statusData.backups.find((bk) => bk.filename === h.backupFile)
                    : undefined;
                  return (
                    <div
                      key={h.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              h.actionType === 'downgrade'
                                ? 'bg-amber-100 text-amber-800'
                                : h.actionType === 'snapshot'
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-teal-100 text-teal-800'
                            }`}
                          >
                            {h.actionType || 'update'}
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {h.previousVersion && h.previousVersion !== h.version
                              ? `v${h.previousVersion} → v${h.version}`
                              : `v${h.version}`}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-700 truncate">{h.title}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {h.appliedCount} file(s)
                          {h.removedCount ? ` • ${h.removedCount} newer file(s) removed` : ''} • by {h.appliedBy} •{' '}
                          {new Date(h.appliedAt).toLocaleString()}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {linkedBackup && (
                          <button
                            type="button"
                            onClick={() => {
                              setCleanAddedFiles(linkedBackup.snapshotType === 'full');
                              setDowngradeTarget(linkedBackup);
                            }}
                            title="Downgrade to pre-update snapshot"
                            className="p-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 text-amber-700 cursor-pointer"
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteHistoryEntry(h.id)}
                          title="Delete history entry"
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-rose-600 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-[11px] text-slate-500">
                No update history records yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Downgrade Confirmation Modal */}
      {downgradeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <ArrowDownLeft size={18} className="text-amber-600" />
                <span>Confirm Version Downgrade / Snapshot Restore</span>
              </div>
              <button
                type="button"
                onClick={() => setDowngradeTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
              <div className="font-bold">
                Restoring snapshot: <span className="font-mono">{downgradeTarget.filename}</span>
              </div>
              {downgradeTarget.previousVersion && (
                <div>
                  Current <code>v{statusData?.state?.currentVersion}</code> will downgrade cleanly to{' '}
                  <code>v{downgradeTarget.previousVersion}</code>.
                </div>
              )}
              <div className="text-[11px] text-amber-800">
                Live customer data, links, brands, and gateways inside <code>data/</code> are never overwritten.
              </div>
            </div>

            <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              {downgradeTarget.snapshotType === 'full' && (
                <label className="flex items-start gap-2 cursor-pointer text-slate-800 font-semibold">
                  <input
                    type="checkbox"
                    checked={cleanAddedFiles}
                    onChange={(e) => setCleanAddedFiles(e.target.checked)}
                    className="rounded text-amber-600 mt-0.5"
                  />
                  <span>
                    Remove newer code files added in later updates (clean downgrade across multiple updates)
                  </span>
                </label>
              )}
              <label className="flex items-start gap-2 cursor-pointer text-slate-800 font-semibold">
                <input
                  type="checkbox"
                  checked={runBuildOnDowngrade}
                  onChange={(e) => setRunBuildOnDowngrade(e.target.checked)}
                  className="rounded text-amber-600 mt-0.5"
                />
                <span>Run production frontend build (<code>vite build</code>) after restoring</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDowngradeTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(rollingBackFile)}
                onClick={handleConfirmDowngrade}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {rollingBackFile ? <RefreshCw size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                <span>{rollingBackFile ? 'Downgrading...' : 'Confirm Downgrade'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Snapshot Contents Inspector Modal */}
      {inspectedBackup && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="font-bold text-sm text-slate-900 font-mono">{inspectedBackup.filename}</h4>
                <p className="text-[11px] text-slate-500">
                  {inspectedBackup.files.length} file(s) • {formatBytes(inspectedBackup.sizeBytes)}
                  {inspectedBackup.meta?.previousVersion ? ` • Version v${inspectedBackup.meta.previousVersion}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedBackup(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {inspectedBackup.files.map((f) => (
                <div key={f.path} className="px-3.5 py-2 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-800 truncate pr-3">{f.path}</span>
                  <span className="text-slate-400 font-mono shrink-0">{formatBytes(f.size)}</span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => api.downloadBackupSnapshot(inspectedBackup.filename)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
              >
                <Download size={13} />
                <span>Download Snapshot ZIP</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectedBackup(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
