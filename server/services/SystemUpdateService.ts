import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import JSZip from 'jszip';

const execFileAsync = promisify(execFile);

export interface UpdateManifest {
  packageType: 'appassist-update';
  version: string;
  title?: string;
  description?: string;
  author?: string;
  createdAt?: string;
  runBuild?: boolean;
}

export interface UpdateHistoryEntry {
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

export interface UpdateState {
  currentVersion: string;
  lastUpdatedAt: string | null;
  history: UpdateHistoryEntry[];
}

export interface BackupItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  previousVersion?: string;
  targetVersion?: string;
  snapshotType?: 'full' | 'partial';
  label?: string;
  fileCount?: number;
}

export interface ClassifiedZipEntry {
  rawName: string;
  targetPath: string;
  category: 'frontend_src' | 'frontend_dist' | 'backend_server' | 'root_config' | 'public_asset' | 'ignored' | 'rejected';
  reason?: string;
  size: number;
}

export interface ZipInspectionResult {
  valid: boolean;
  error?: string;
  wrapperStripped: string | null;
  manifest: UpdateManifest | null;
  counts: {
    totalFiles: number;
    applicable: number;
    frontendSrc: number;
    frontendDist: number;
    backendServer: number;
    rootConfig: number;
    publicAsset: number;
    ignored: number;
    rejected: number;
  };
  totalUncompressedBytes: number;
  requiresServerRestart: boolean;
  recommendsBuild: boolean;
  files: ClassifiedZipEntry[];
  rejectedFiles: ClassifiedZipEntry[];
}

const PROJECT_ROOT = path.resolve(process.cwd());
const DATA_DIR = path.resolve(PROJECT_ROOT, 'data');
const BACKUP_DIR = path.resolve(DATA_DIR, 'update-backups');
const UPDATE_STATE_FILE = path.resolve(DATA_DIR, 'update_state.json');

const MAX_ENTRIES = 5000;
const MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024; // 150 MB
const MAX_BACKUPS_TO_KEEP = 20;

const ALLOWED_DIR_PREFIXES = ['src/', 'server/', 'dist/', 'public/'];
const ALLOWED_ROOT_FILES = new Set([
  'server.ts',
  'index.html',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'postcss.config.js',
  'tailwind.config.js',
  'metadata.json',
  'update-manifest.json',
]);

const PROTECTED_PREFIXES = ['data/', 'node_modules/', '.git/', 'backups/', '__MACOSX/'];

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function getPackageJsonVersion(): string {
  try {
    const pkgPath = path.resolve(PROJECT_ROOT, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      if (pkg.version && pkg.version !== '0.0.0') return String(pkg.version);
    }
  } catch {}
  return '1.0.0';
}

function normalizePosix(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
}

function isProtectedPath(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  if (PROTECTED_PREFIXES.some((prefix) => lower.startsWith(prefix.toLowerCase()))) return true;
  const base = path.posix.basename(lower);
  // Protect .env and .env.* (never protect .env.example during full export; update ZIPs reject .env*)
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example') || base === '.ds_store' || base.endsWith('.log')) {
    return true;
  }
  return false;
}

function isSensitiveSecretFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const base = path.posix.basename(lower);
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) return true;
  if (base === '.ds_store' || base.endsWith('.log') || base.endsWith('.pid')) return true;
  if (lower.startsWith('node_modules/') || lower.startsWith('.git/') || lower.startsWith('__macosx/')) return true;
  if (lower.startsWith('data/update-backups/') || lower.startsWith('backups/')) return true;
  return false;
}

function detectWrapperPrefix(entryNames: string[]): string | null {
  const meaningful = entryNames
    .map(normalizePosix)
    .filter((n) => n && !n.endsWith('/') && !n.startsWith('__MACOSX/') && path.posix.basename(n) !== '.DS_Store');

  if (meaningful.length === 0) return null;

  const firstSegments = new Set<string>();
  for (const name of meaningful) {
    const idx = name.indexOf('/');
    if (idx === -1) {
      return null;
    }
    firstSegments.add(name.slice(0, idx));
  }

  if (firstSegments.size !== 1) return null;
  const candidate = Array.from(firstSegments)[0];
  if (['src', 'server', 'dist', 'public', 'data', 'node_modules', 'scripts'].includes(candidate.toLowerCase())) {
    return null;
  }
  return `${candidate}/`;
}

function classifyRelativePath(relPath: string): ClassifiedZipEntry['category'] {
  if (!relPath || relPath.includes('\0')) return 'rejected';
  const parts = relPath.split('/');
  if (parts.some((seg) => seg === '..' || seg === '.' || seg === '')) return 'rejected';
  if (isProtectedPath(relPath)) return 'ignored';

  const resolved = path.resolve(PROJECT_ROOT, relPath);
  if (resolved !== PROJECT_ROOT && !resolved.startsWith(PROJECT_ROOT + path.sep)) {
    return 'rejected';
  }

  if (relPath.startsWith('src/')) return 'frontend_src';
  if (relPath.startsWith('dist/')) return 'frontend_dist';
  if (relPath.startsWith('server/')) return 'backend_server';
  if (relPath.startsWith('public/')) return 'public_asset';
  if (!relPath.includes('/') && ALLOWED_ROOT_FILES.has(relPath)) return 'root_config';

  return 'ignored';
}

function listFilesUnderDir(relDir: string): string[] {
  const absDir = path.resolve(PROJECT_ROOT, relDir);
  if (!fs.existsSync(absDir)) return [];
  const results: string[] = [];

  const walk = (currentAbs: string, currentRel: string) => {
    for (const item of fs.readdirSync(currentAbs)) {
      const full = path.join(currentAbs, item);
      const rel = normalizePosix(path.join(currentRel, item));
      if (isProtectedPath(rel) || isSensitiveSecretFile(rel)) continue;
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        walk(full, rel);
      } else if (stat.isFile()) {
        results.push(rel);
      }
    }
  };

  walk(absDir, relDir);
  return results;
}

export class SystemUpdateService {
  public static getStandardSpec() {
    return {
      packageType: 'appassist-update',
      manifestFile: 'update-manifest.json',
      allowedDirectories: ALLOWED_DIR_PREFIXES,
      allowedRootFiles: Array.from(ALLOWED_ROOT_FILES),
      protectedPaths: ['data/*', '.env*', 'node_modules/*', '.git/*'],
      maxZipSizeMb: 60,
      sampleManifest: {
        packageType: 'appassist-update',
        version: '1.1.0',
        title: 'Feature Update',
        description: 'Describe features or fixes included in this package',
        author: 'Admin',
        createdAt: new Date().toISOString(),
        runBuild: true,
      } as UpdateManifest,
    };
  }

  public static getUpdateState(): UpdateState {
    ensureDirectories();
    if (fs.existsSync(UPDATE_STATE_FILE)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(UPDATE_STATE_FILE, 'utf-8'));
        return {
          currentVersion: parsed.currentVersion || getPackageJsonVersion(),
          lastUpdatedAt: parsed.lastUpdatedAt || null,
          history: Array.isArray(parsed.history) ? parsed.history : [],
        };
      } catch {}
    }
    return {
      currentVersion: getPackageJsonVersion(),
      lastUpdatedAt: null,
      history: [],
    };
  }

  private static saveUpdateState(state: UpdateState): void {
    ensureDirectories();
    fs.writeFileSync(UPDATE_STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  }

  public static getSafeBackupPath(backupFilename: string): string | null {
    ensureDirectories();
    const safeBase = path.basename(String(backupFilename || '').trim());
    if (!safeBase || !safeBase.endsWith('.zip')) return null;
    const backupPath = path.resolve(BACKUP_DIR, safeBase);
    if (!backupPath.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(backupPath)) {
      return null;
    }
    return backupPath;
  }

  public static async listBackups(): Promise<BackupItem[]> {
    ensureDirectories();
    try {
      const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.zip'));
      const items = await Promise.all(
        files.map(async (filename) => {
          const full = path.join(BACKUP_DIR, filename);
          const stat = fs.statSync(full);
          const item: BackupItem = {
            filename,
            sizeBytes: stat.size,
            createdAt: stat.mtime.toISOString(),
          };
          try {
            const zip = await JSZip.loadAsync(fs.readFileSync(full));
            const metaEntry = zip.file('backup-meta.json');
            if (metaEntry) {
              const meta = JSON.parse(await metaEntry.async('string'));
              item.previousVersion = meta.previousVersion || undefined;
              item.targetVersion = meta.targetVersion || undefined;
              item.snapshotType = meta.snapshotType === 'full' ? 'full' : 'partial';
              item.label = meta.label || undefined;
              item.fileCount = typeof meta.fileCount === 'number' ? meta.fileCount : undefined;
            }
          } catch {}
          return item;
        })
      );

      return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch {
      return [];
    }
  }

  public static async inspectBackupZip(backupFilename: string): Promise<{
    success: boolean;
    error?: string;
    backup?: {
      filename: string;
      sizeBytes: number;
      createdAt: string;
      meta: any;
      files: { path: string; size: number }[];
    };
  }> {
    const safePath = this.getSafeBackupPath(backupFilename);
    if (!safePath) {
      return { success: false, error: 'Backup snapshot file not found.' };
    }
    try {
      const stat = fs.statSync(safePath);
      const zip = await JSZip.loadAsync(fs.readFileSync(safePath));
      let meta: any = null;
      const metaEntry = zip.file('backup-meta.json');
      if (metaEntry) {
        try {
          meta = JSON.parse(await metaEntry.async('string'));
        } catch {}
      }

      const files: { path: string; size: number }[] = [];
      for (const [name, entry] of Object.entries(zip.files)) {
        if (entry.dir || name === 'backup-meta.json') continue;
        const buf = await entry.async('nodebuffer');
        files.push({ path: name, size: buf.length });
      }
      files.sort((a, b) => a.path.localeCompare(b.path));

      return {
        success: true,
        backup: {
          filename: path.basename(safePath),
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          meta,
          files,
        },
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to inspect backup snapshot.',
      };
    }
  }

  public static async inspectZipBuffer(buffer: Buffer): Promise<ZipInspectionResult> {
    if (!buffer || buffer.length === 0) {
      return {
        valid: false,
        error: 'Uploaded file is empty.',
        wrapperStripped: null,
        manifest: null,
        counts: {
          totalFiles: 0,
          applicable: 0,
          frontendSrc: 0,
          frontendDist: 0,
          backendServer: 0,
          rootConfig: 0,
          publicAsset: 0,
          ignored: 0,
          rejected: 0,
        },
        totalUncompressedBytes: 0,
        requiresServerRestart: false,
        recommendsBuild: false,
        files: [],
        rejectedFiles: [],
      };
    }

    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch {
      return {
        valid: false,
        error: 'Invalid or corrupted .zip archive.',
        wrapperStripped: null,
        manifest: null,
        counts: {
          totalFiles: 0,
          applicable: 0,
          frontendSrc: 0,
          frontendDist: 0,
          backendServer: 0,
          rootConfig: 0,
          publicAsset: 0,
          ignored: 0,
          rejected: 0,
        },
        totalUncompressedBytes: 0,
        requiresServerRestart: false,
        recommendsBuild: false,
        files: [],
        rejectedFiles: [],
      };
    }

    const fileEntries = Object.values(zip.files).filter((f) => !f.dir);
    if (fileEntries.length > MAX_ENTRIES) {
      return {
        valid: false,
        error: `ZIP contains too many files (${fileEntries.length}). Maximum allowed is ${MAX_ENTRIES}.`,
        wrapperStripped: null,
        manifest: null,
        counts: {
          totalFiles: fileEntries.length,
          applicable: 0,
          frontendSrc: 0,
          frontendDist: 0,
          backendServer: 0,
          rootConfig: 0,
          publicAsset: 0,
          ignored: 0,
          rejected: 0,
        },
        totalUncompressedBytes: 0,
        requiresServerRestart: false,
        recommendsBuild: false,
        files: [],
        rejectedFiles: [],
      };
    }

    const wrapperPrefix = detectWrapperPrefix(fileEntries.map((f) => f.name));
    let manifest: UpdateManifest | null = null;
    let totalUncompressedBytes = 0;

    const files: ClassifiedZipEntry[] = [];
    const rejectedFiles: ClassifiedZipEntry[] = [];
    const counts = {
      totalFiles: 0,
      applicable: 0,
      frontendSrc: 0,
      frontendDist: 0,
      backendServer: 0,
      rootConfig: 0,
      publicAsset: 0,
      ignored: 0,
      rejected: 0,
    };

    for (const entry of fileEntries) {
      let rel = normalizePosix(entry.name);
      if (wrapperPrefix && rel.startsWith(wrapperPrefix)) {
        rel = rel.slice(wrapperPrefix.length);
      }
      if (!rel) continue;

      const dataBuf = await entry.async('nodebuffer');
      totalUncompressedBytes += dataBuf.length;
      if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
        return {
          valid: false,
          error: `Uncompressed ZIP size exceeds ${Math.round(MAX_UNCOMPRESSED_BYTES / (1024 * 1024))} MB safety limit.`,
          wrapperStripped: wrapperPrefix,
          manifest,
          counts,
          totalUncompressedBytes,
          requiresServerRestart: false,
          recommendsBuild: false,
          files,
          rejectedFiles,
        };
      }

      if (rel === 'update-manifest.json') {
        try {
          const parsedManifest = JSON.parse(dataBuf.toString('utf-8'));
          if (parsedManifest && typeof parsedManifest === 'object') {
            manifest = {
              packageType: 'appassist-update',
              version: String(parsedManifest.version || '1.0.0'),
              title: parsedManifest.title ? String(parsedManifest.title) : undefined,
              description: parsedManifest.description ? String(parsedManifest.description) : undefined,
              author: parsedManifest.author ? String(parsedManifest.author) : undefined,
              createdAt: parsedManifest.createdAt ? String(parsedManifest.createdAt) : undefined,
              runBuild: parsedManifest.runBuild !== undefined ? Boolean(parsedManifest.runBuild) : undefined,
            };
          }
        } catch {}
      }

      counts.totalFiles++;
      const category = classifyRelativePath(rel);
      const item: ClassifiedZipEntry = {
        rawName: entry.name,
        targetPath: rel,
        category,
        size: dataBuf.length,
        reason:
          category === 'rejected'
            ? 'Unsafe path traversal or invalid target path'
            : category === 'ignored'
            ? 'Protected database/env/dependency or unallowlisted file (skipped safely)'
            : undefined,
      };

      if (category === 'rejected') {
        counts.rejected++;
        rejectedFiles.push(item);
      } else if (category === 'ignored') {
        counts.ignored++;
      } else {
        counts.applicable++;
        if (category === 'frontend_src') counts.frontendSrc++;
        if (category === 'frontend_dist') counts.frontendDist++;
        if (category === 'backend_server') counts.backendServer++;
        if (category === 'root_config') counts.rootConfig++;
        if (category === 'public_asset') counts.publicAsset++;
        files.push(item);
      }
    }

    if (rejectedFiles.length > 0) {
      return {
        valid: false,
        error: `Rejected ${rejectedFiles.length} unsafe file path(s) inside ZIP archive.`,
        wrapperStripped: wrapperPrefix,
        manifest,
        counts,
        totalUncompressedBytes,
        requiresServerRestart: false,
        recommendsBuild: false,
        files,
        rejectedFiles,
      };
    }

    if (counts.applicable === 0) {
      return {
        valid: false,
        error:
          'No valid application update files found in ZIP. Expected src/, server/, dist/, server.ts, index.html, or update-manifest.json.',
        wrapperStripped: wrapperPrefix,
        manifest,
        counts,
        totalUncompressedBytes,
        requiresServerRestart: false,
        recommendsBuild: false,
        files,
        rejectedFiles,
      };
    }

    const requiresServerRestart =
      counts.backendServer > 0 || files.some((f) => f.targetPath === 'server.ts' || f.targetPath === 'package.json');
    const recommendsBuild =
      (counts.frontendSrc > 0 || files.some((f) => f.targetPath === 'index.html')) && counts.frontendDist === 0;

    return {
      valid: true,
      wrapperStripped: wrapperPrefix,
      manifest,
      counts,
      totalUncompressedBytes,
      requiresServerRestart,
      recommendsBuild,
      files,
      rejectedFiles,
    };
  }

  private static collectFullCodebasePaths(): string[] {
    const paths = new Set<string>();
    for (const dir of ['src', 'server', 'public']) {
      for (const f of listFilesUnderDir(dir)) {
        paths.add(f);
      }
    }
    for (const rootFile of ALLOWED_ROOT_FILES) {
      if (rootFile === 'update-manifest.json') continue;
      const full = path.resolve(PROJECT_ROOT, rootFile);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        paths.add(rootFile);
      }
    }
    return Array.from(paths).sort();
  }

  private static async createRollbackBackup(
    targetPaths: string[],
    options: {
      previousVersion: string;
      targetVersion: string;
      fullSnapshot?: boolean;
      label?: string;
    }
  ): Promise<string> {
    ensureDirectories();
    const backupZip = new JSZip();
    const backedUpList: string[] = [];

    const allPaths = new Set<string>(targetPaths);
    if (options.fullSnapshot !== false) {
      for (const p of this.collectFullCodebasePaths()) {
        allPaths.add(p);
      }
    }

    for (const rel of allPaths) {
      if (isProtectedPath(rel) || isSensitiveSecretFile(rel)) continue;
      const full = path.resolve(PROJECT_ROOT, rel);
      if (full !== PROJECT_ROOT && !full.startsWith(PROJECT_ROOT + path.sep)) continue;
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        backupZip.file(rel, fs.readFileSync(full));
        backedUpList.push(rel);
      }
    }

    backupZip.file(
      'backup-meta.json',
      JSON.stringify(
        {
          createdAt: new Date().toISOString(),
          previousVersion: options.previousVersion,
          targetVersion: options.targetVersion,
          snapshotType: options.fullSnapshot !== false ? 'full' : 'partial',
          label: options.label || `Before v${options.targetVersion}`,
          fileCount: backedUpList.length,
          files: backedUpList,
        },
        null,
        2
      )
    );

    const buf = await backupZip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const safePrev = options.previousVersion.replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeTarget = options.targetVersion.replace(/[^a-zA-Z0-9._-]/g, '_');
    const prefix = options.label === 'manual' ? `snapshot-v${safePrev}` : `rollback-v${safePrev}-to-v${safeTarget}`;
    const filename = `${prefix}-${Date.now()}.zip`;
    fs.writeFileSync(path.join(BACKUP_DIR, filename), buf);

    // Prune older backups cleanly
    const allBackups = await this.listBackups();
    if (allBackups.length > MAX_BACKUPS_TO_KEEP) {
      for (const old of allBackups.slice(MAX_BACKUPS_TO_KEEP)) {
        try {
          fs.unlinkSync(path.join(BACKUP_DIR, path.basename(old.filename)));
        } catch {}
      }
    }

    return filename;
  }

  public static async createManualSnapshot(
    label: string,
    adminUsername: string
  ): Promise<{ success: boolean; filename: string; fileCount: number; state: UpdateState }> {
    const state = this.getUpdateState();
    const cleanLabel = String(label || '').trim() || `Manual Restore Point (v${state.currentVersion})`;
    const filename = await this.createRollbackBackup([], {
      previousVersion: state.currentVersion,
      targetVersion: state.currentVersion,
      fullSnapshot: true,
      label: 'manual',
    });

    const backups = await this.listBackups();
    const createdMeta = backups.find((b) => b.filename === filename);

    state.history.unshift({
      id: 'snp_' + Date.now().toString(36),
      actionType: 'snapshot',
      version: state.currentVersion,
      previousVersion: state.currentVersion,
      title: cleanLabel,
      description: `Manual full-codebase restore snapshot (${createdMeta?.fileCount || 0} files)`,
      appliedBy: adminUsername,
      appliedAt: new Date().toISOString(),
      appliedCount: createdMeta?.fileCount || 0,
      backendChanged: false,
      frontendChanged: false,
      buildRan: false,
      backupFile: filename,
      sampleFiles: [],
    });
    state.history = state.history.slice(0, 40);
    this.saveUpdateState(state);

    return {
      success: true,
      filename,
      fileCount: createdMeta?.fileCount || 0,
      state,
    };
  }

  public static async runProductionViteBuild(): Promise<{ success: boolean; log: string }> {
    const viteBin = path.resolve(PROJECT_ROOT, 'node_modules/vite/bin/vite.js');
    if (!fs.existsSync(viteBin)) {
      return { success: false, log: 'Vite CLI binary not found in node_modules/vite/bin/vite.js' };
    }
    try {
      const { stdout, stderr } = await execFileAsync(process.execPath, [viteBin, 'build'], {
        cwd: PROJECT_ROOT,
        timeout: 120000,
        maxBuffer: 4 * 1024 * 1024,
      });
      return {
        success: true,
        log: [stdout, stderr].filter(Boolean).join('\n').trim().slice(-2500),
      };
    } catch (err: any) {
      const out = [err?.stdout, err?.stderr, err?.message].filter(Boolean).join('\n');
      return {
        success: false,
        log: out.trim().slice(-2500),
      };
    }
  }

  public static async applyUpdateZip(
    buffer: Buffer,
    options: {
      createBackup?: boolean;
      runBuild?: 'auto' | 'true' | 'false';
      adminUsername: string;
    }
  ): Promise<{
    success: boolean;
    error?: string;
    version?: string;
    previousVersion?: string;
    appliedCount?: number;
    ignoredCount?: number;
    backendChanged?: boolean;
    frontendChanged?: boolean;
    requiresRestart?: boolean;
    buildRan?: boolean;
    buildSuccess?: boolean;
    buildLog?: string;
    backupFile?: string;
    state?: UpdateState;
  }> {
    const inspection = await this.inspectZipBuffer(buffer);
    if (!inspection.valid) {
      return { success: false, error: inspection.error || 'Update ZIP validation failed.' };
    }

    const zip = await JSZip.loadAsync(buffer);
    const state = this.getUpdateState();
    const previousVersion = state.currentVersion;
    const nextVersion = inspection.manifest?.version || `patch-${new Date().toISOString().slice(0, 10)}`;

    let backupFile: string | undefined;
    if (options.createBackup !== false) {
      backupFile = await this.createRollbackBackup(
        inspection.files.map((f) => f.targetPath),
        {
          previousVersion,
          targetVersion: nextVersion,
          fullSnapshot: true,
        }
      );
    }

    let appliedCount = 0;
    const appliedNames: string[] = [];

    for (const item of inspection.files) {
      if (item.targetPath === 'update-manifest.json') continue;
      const entry = zip.files[item.rawName];
      if (!entry || entry.dir) continue;

      const resolvedTarget = path.resolve(PROJECT_ROOT, item.targetPath);
      if (resolvedTarget !== PROJECT_ROOT && !resolvedTarget.startsWith(PROJECT_ROOT + path.sep)) {
        continue;
      }

      const dir = path.dirname(resolvedTarget);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const content = await entry.async('nodebuffer');
      fs.writeFileSync(resolvedTarget, content);
      appliedCount++;
      appliedNames.push(item.targetPath);
    }

    const backendChanged = inspection.requiresServerRestart;
    const frontendChanged = inspection.counts.frontendSrc > 0 || inspection.counts.frontendDist > 0;

    let buildRan = false;
    let buildSuccess: boolean | undefined;
    let buildLog: string | undefined;

    const shouldRunBuild =
      options.runBuild === 'true' ||
      (options.runBuild !== 'false' &&
        (inspection.manifest?.runBuild === true ||
          (inspection.recommendsBuild && (process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve(PROJECT_ROOT, 'dist'))))));

    if (shouldRunBuild) {
      buildRan = true;
      const buildRes = await this.runProductionViteBuild();
      buildSuccess = buildRes.success;
      buildLog = buildRes.log;
    }

    const historyEntry: UpdateHistoryEntry = {
      id: 'upd_' + Date.now().toString(36),
      actionType: 'update',
      version: nextVersion,
      previousVersion,
      title: inspection.manifest?.title || 'ZIP Package Update',
      description: inspection.manifest?.description,
      appliedBy: options.adminUsername,
      appliedAt: new Date().toISOString(),
      appliedCount,
      backendChanged,
      frontendChanged,
      buildRan,
      buildSuccess,
      backupFile,
      sampleFiles: appliedNames.slice(0, 12),
    };

    state.currentVersion = nextVersion;
    state.lastUpdatedAt = historyEntry.appliedAt;
    state.history = [historyEntry, ...state.history].slice(0, 40);
    this.saveUpdateState(state);

    return {
      success: true,
      version: nextVersion,
      previousVersion,
      appliedCount,
      ignoredCount: inspection.counts.ignored,
      backendChanged,
      frontendChanged,
      requiresRestart: backendChanged,
      buildRan,
      buildSuccess,
      buildLog,
      backupFile,
      state,
    };
  }

  public static async rollbackFromBackup(
    backupFilename: string,
    adminUsername: string,
    options: { cleanAddedFiles?: boolean; runBuild?: boolean } = {}
  ): Promise<{
    success: boolean;
    error?: string;
    restoredVersion?: string;
    restoredCount?: number;
    removedCount?: number;
    buildRan?: boolean;
    buildSuccess?: boolean;
    requiresRestart?: boolean;
    state?: UpdateState;
  }> {
    const backupPath = this.getSafeBackupPath(backupFilename);
    if (!backupPath) {
      return { success: false, error: 'Selected rollback snapshot file was not found.' };
    }

    const safeBase = path.basename(backupPath);
    const zip = await JSZip.loadAsync(fs.readFileSync(backupPath));

    let meta: any = null;
    const metaEntry = zip.file('backup-meta.json');
    if (metaEntry) {
      try {
        meta = JSON.parse(await metaEntry.async('string'));
      } catch {}
    }

    let restoredCount = 0;
    let removedCount = 0;
    const restoredNames: string[] = [];
    const snapshotPathSet = new Set<string>();
    let backendChanged = false;
    let frontendSrcChanged = false;
    let frontendDistRestored = false;

    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir || entryName === 'backup-meta.json') continue;
      const rel = normalizePosix(entryName);
      const cat = classifyRelativePath(rel);
      if (cat === 'rejected' || cat === 'ignored') continue;

      const resolvedTarget = path.resolve(PROJECT_ROOT, rel);
      if (resolvedTarget !== PROJECT_ROOT && !resolvedTarget.startsWith(PROJECT_ROOT + path.sep)) continue;

      const dir = path.dirname(resolvedTarget);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(resolvedTarget, await entry.async('nodebuffer'));
      restoredCount++;
      restoredNames.push(rel);
      snapshotPathSet.add(rel);

      if (cat === 'backend_server' || rel === 'server.ts') backendChanged = true;
      if (cat === 'frontend_src') frontendSrcChanged = true;
      if (cat === 'frontend_dist') frontendDistRestored = true;
    }

    // If this is a full-codebase snapshot, remove files inside src/, server/, public/ added in later updates
    if (meta?.snapshotType === 'full' && options.cleanAddedFiles !== false) {
      for (const dir of ['src', 'server', 'public']) {
        const currentFiles = listFilesUnderDir(dir);
        for (const rel of currentFiles) {
          if (!snapshotPathSet.has(rel)) {
            const abs = path.resolve(PROJECT_ROOT, rel);
            if (abs.startsWith(PROJECT_ROOT + path.sep) && fs.existsSync(abs)) {
              try {
                fs.unlinkSync(abs);
                removedCount++;
                if (dir === 'server') backendChanged = true;
                if (dir === 'src') frontendSrcChanged = true;
              } catch {}
            }
          }
        }
      }
    }

    let buildRan = false;
    let buildSuccess: boolean | undefined;
    if (
      options.runBuild === true ||
      (frontendSrcChanged && !frontendDistRestored && fs.existsSync(path.resolve(PROJECT_ROOT, 'dist')))
    ) {
      buildRan = true;
      const buildRes = await this.runProductionViteBuild();
      buildSuccess = buildRes.success;
    }

    const state = this.getUpdateState();
    const prevVer = state.currentVersion;
    const restoredVersion = meta?.previousVersion ? String(meta.previousVersion) : prevVer;

    state.currentVersion = restoredVersion;
    state.lastUpdatedAt = new Date().toISOString();
    state.history.unshift({
      id: 'rbk_' + Date.now().toString(36),
      actionType: 'downgrade',
      version: restoredVersion,
      previousVersion: prevVer,
      title: meta?.previousVersion ? `Downgraded to v${restoredVersion}` : 'Snapshot Restored',
      description: `Restored ${restoredCount} file(s)${removedCount > 0 ? ` and removed ${removedCount} newer file(s)` : ''} from ${safeBase}`,
      appliedBy: adminUsername,
      appliedAt: state.lastUpdatedAt,
      appliedCount: restoredCount,
      removedCount,
      backendChanged,
      frontendChanged: frontendSrcChanged || frontendDistRestored,
      buildRan,
      buildSuccess,
      sampleFiles: restoredNames.slice(0, 12),
    });
    state.history = state.history.slice(0, 40);
    this.saveUpdateState(state);

    return {
      success: true,
      restoredVersion,
      restoredCount,
      removedCount,
      buildRan,
      buildSuccess,
      requiresRestart: backendChanged,
      state,
    };
  }

  public static deleteBackup(backupFilename: string): { success: boolean; error?: string } {
    const backupPath = this.getSafeBackupPath(backupFilename);
    if (!backupPath) {
      return { success: false, error: 'Backup snapshot file not found.' };
    }
    const safeBase = path.basename(backupPath);
    fs.unlinkSync(backupPath);

    // Clear dangling backupFile references in history
    const state = this.getUpdateState();
    let changed = false;
    for (const h of state.history) {
      if (h.backupFile === safeBase) {
        h.backupFile = undefined;
        changed = true;
      }
    }
    if (changed) this.saveUpdateState(state);

    return { success: true };
  }

  public static async pruneBackups(keepLatest = 0): Promise<{ deletedCount: number }> {
    const allBackups = await this.listBackups();
    const toDelete = keepLatest <= 0 ? allBackups : allBackups.slice(keepLatest);
    const deletedNames = new Set<string>();

    for (const b of toDelete) {
      const p = this.getSafeBackupPath(b.filename);
      if (p) {
        try {
          fs.unlinkSync(p);
          deletedNames.add(b.filename);
        } catch {}
      }
    }

    if (deletedNames.size > 0) {
      const state = this.getUpdateState();
      for (const h of state.history) {
        if (h.backupFile && deletedNames.has(h.backupFile)) {
          h.backupFile = undefined;
        }
      }
      this.saveUpdateState(state);
    }

    return { deletedCount: deletedNames.size };
  }

  public static deleteHistoryEntry(id: string): { success: boolean; error?: string; state: UpdateState } {
    const state = this.getUpdateState();
    const before = state.history.length;
    state.history = state.history.filter((h) => h.id !== id);
    if (state.history.length === before) {
      return { success: false, error: 'History entry not found.', state };
    }
    this.saveUpdateState(state);
    return { success: true, state };
  }

  public static clearHistory(): { deletedCount: number; state: UpdateState } {
    const state = this.getUpdateState();
    const deletedCount = state.history.length;
    state.history = [];
    this.saveUpdateState(state);
    return { deletedCount, state };
  }

  public static async exportCodeZip(options: {
    mode?: 'starter' | 'full';
    includeDist?: boolean;
    includeData?: boolean;
  } = {}): Promise<{ buffer: Buffer; fileCount: number; filename: string }> {
    const mode = options.mode === 'full' ? 'full' : 'starter';
    const zip = new JSZip();
    const state = this.getUpdateState();
    const safeVer = String(state.currentVersion || '1.0.0').replace(/[^a-zA-Z0-9._-]/g, '_');
    let fileCount = 0;

    if (mode === 'starter') {
      const addFolderRecursive = (dirPath: string, zipFolderPrefix: string) => {
        if (!fs.existsSync(dirPath)) return;
        for (const item of fs.readdirSync(dirPath)) {
          const full = path.join(dirPath, item);
          const rel = normalizePosix(path.join(zipFolderPrefix, item));
          if (isProtectedPath(rel) || isSensitiveSecretFile(rel)) continue;
          const stat = fs.statSync(full);
          if (stat.isDirectory()) {
            addFolderRecursive(full, rel);
          } else if (stat.isFile()) {
            zip.file(rel, fs.readFileSync(full));
            fileCount++;
          }
        }
      };

      addFolderRecursive(path.resolve(PROJECT_ROOT, 'src'), 'src');
      addFolderRecursive(path.resolve(PROJECT_ROOT, 'server'), 'server');
      addFolderRecursive(path.resolve(PROJECT_ROOT, 'public'), 'public');

      for (const rootFile of ALLOWED_ROOT_FILES) {
        if (rootFile === 'update-manifest.json') continue;
        const full = path.resolve(PROJECT_ROOT, rootFile);
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          zip.file(rootFile, fs.readFileSync(full));
          fileCount++;
        }
      }

      const manifest: UpdateManifest = {
        packageType: 'appassist-update',
        version: state.currentVersion || '1.0.0',
        title: 'AppAssistServices Update Starter Package',
        description: 'Edit files inside src/ or server/, bump version, re-zip, and upload in Settings -> System Updates.',
        createdAt: new Date().toISOString(),
        runBuild: true,
      };
      zip.file('update-manifest.json', JSON.stringify(manifest, null, 2));
      fileCount++;

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      return {
        buffer,
        fileCount,
        filename: `appassist-update-starter-v${safeVer}-${new Date().toISOString().slice(0, 10)}.zip`,
      };
    }

    // FULL COMPLETE WEBSITE SOURCE CODE EXPORT
    const walkFullProject = (dirAbs: string, relPrefix: string) => {
      for (const item of fs.readdirSync(dirAbs)) {
        const full = path.join(dirAbs, item);
        const rel = normalizePosix(relPrefix ? `${relPrefix}/${item}` : item);

        // Always exclude heavy/secret system directories & env secrets
        if (
          rel === 'node_modules' ||
          rel.startsWith('node_modules/') ||
          rel === '.git' ||
          rel.startsWith('.git/') ||
          rel === '__MACOSX' ||
          rel.startsWith('__MACOSX/') ||
          rel === 'backups' ||
          rel.startsWith('backups/') ||
          rel === 'data/update-backups' ||
          rel.startsWith('data/update-backups/')
        ) {
          continue;
        }

        if (rel === 'dist' || rel.startsWith('dist/')) {
          if (!options.includeDist) continue;
        }
        if (rel === 'data' || rel.startsWith('data/')) {
          if (!options.includeData) continue;
        }

        if (isSensitiveSecretFile(rel)) continue;

        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          walkFullProject(full, rel);
        } else if (stat.isFile()) {
          zip.file(rel, fs.readFileSync(full));
          fileCount++;
        }
      }
    };

    walkFullProject(PROJECT_ROOT, '');

    const manifest: UpdateManifest = {
      packageType: 'appassist-update',
      version: state.currentVersion || '1.0.0',
      title: 'AppAssistServices Complete Website Source Archive',
      description: `Complete website codebase exported at v${state.currentVersion || '1.0.0'}${options.includeDist ? ' + dist/' : ''}${options.includeData ? ' + data/' : ''}`,
      createdAt: new Date().toISOString(),
      runBuild: !options.includeDist,
    };
    zip.file('update-manifest.json', JSON.stringify(manifest, null, 2));
    fileCount++;

    zip.file(
      'COMPLETE_SOURCE_DEPLOY_GUIDE.txt',
      [
        `AppAssistServices — Complete Website Source Code Export`,
        `Exported Version : v${state.currentVersion || '1.0.0'}`,
        `Exported At      : ${new Date().toISOString()}`,
        `Includes dist/   : ${options.includeDist ? 'YES' : 'NO (run npm run build)'}`,
        `Includes data/   : ${options.includeData ? 'YES (live database included)' : 'NO (fresh database / import backup JSON)'}`,
        ``,
        `How to Deploy Anywhere (Railway / VPS / Render / Local):`,
        `1. Extract this ZIP archive.`,
        `2. Copy .env.example to .env and configure PORT / secrets if needed.`,
        `3. Run: npm install`,
        `4. Run: npm run build`,
        `5. Run: npm start  (or tsx server.ts in dev)`,
        ``,
        `You can also re-upload this ZIP inside Settings -> System Updates (ZIP) to restore or migrate code!`,
      ].join('\n')
    );
    fileCount++;

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    return {
      buffer,
      fileCount,
      filename: `appassist-complete-source-v${safeVer}-${new Date().toISOString().slice(0, 10)}.zip`,
    };
  }

  public static async exportCurrentCodeZip(): Promise<Buffer> {
    const res = await this.exportCodeZip({ mode: 'starter' });
    return res.buffer;
  }
}
