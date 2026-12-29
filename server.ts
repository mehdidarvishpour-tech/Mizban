import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

interface ServerLedgerEntry {
  clientOpId: string;
  sqlDocNumber: string;
  sequence: number;
  kind: string;
  docId: string;
  docNumber: string;
  amount: number;
  summary: string;
  branchId?: string;
  createdAt: string;
  committedAt: string;
  isTest?: boolean;
}

interface ServerLedgerState {
  serverId: string;
  nextSequence: number;
  entries: ServerLedgerEntry[];
}

const LEDGER_DIR = path.resolve(__dirname, 'data');
const LEDGER_PATH = path.join(LEDGER_DIR, 'sql_server_ledger.json');
const ALLOWED_SYNC_KINDS = new Set([
  'order',
  'table_settlement',
  'journal_entry',
  'warehouse_doc',
  'purchase_order',
  'treasury_voucher',
  'tax_invoice',
  'sales_return',
  'purchase_return',
  'tax_amendment',
  'voucher_amendment',
  'courier_settlement',
]);

function loadLedger(): ServerLedgerState {
  try {
    if (fs.existsSync(LEDGER_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf-8')) as Partial<ServerLedgerState>;
      if (parsed && typeof parsed.nextSequence === 'number' && Array.isArray(parsed.entries)) {
        return {
          serverId: typeof parsed.serverId === 'string' ? parsed.serverId : 'SQL-SRV-MIZBAN-01',
          nextSequence: Math.max(1, Math.floor(parsed.nextSequence)),
          entries: parsed.entries,
        };
      }
    }
  } catch {
    // Initialize fresh ledger if unreadable
  }
  return { serverId: 'SQL-SRV-MIZBAN-01', nextSequence: 1, entries: [] };
}

function saveLedger(state: ServerLedgerState): void {
  fs.mkdirSync(LEDGER_DIR, { recursive: true });
  const tmpPath = `${LEDGER_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpPath, LEDGER_PATH);
}

const ledgerState = loadLedger();

interface BackupRecord {
  id: string;
  filename: string;
  createdAt: string;
  version: string;
  schemaVersion: number;
  reason: 'pre_update' | 'manual';
  checksumSha256: string;
  sizeBytes: number;
  recordSummary: Record<string, number>;
  dbName: string;
}

interface UpdateHistoryEntry {
  id: string;
  fromVersion: string;
  toVersion: string;
  schemaFrom: number;
  schemaTo: number;
  backupId: string;
  backupChecksum: string;
  migratedAt: string;
  integrityStatus: 'passed';
  recordCountsBefore: Record<string, number>;
  note?: string;
}

interface DatabaseBootstrapState {
  initialized: boolean;
  dbName: string;
  restaurantName: string;
  storageMode: 'app_folder' | 'custom_drive';
  targetDisplayPath: string;
  serverDbRelativePath: string;
  createdAt: string | null;
  currentVersion: string;
  schemaVersion: number;
  lastBackupId: string | null;
  backups: BackupRecord[];
  updateHistory: UpdateHistoryEntry[];
}

const BOOTSTRAP_PATH = path.join(LEDGER_DIR, 'db_bootstrap.json');
const DATABASES_ROOT = path.resolve(LEDGER_DIR, 'databases');
const BACKUPS_ROOT = path.resolve(LEDGER_DIR, 'backups');

function defaultBootstrapState(): DatabaseBootstrapState {
  return {
    initialized: false,
    dbName: 'mizban_main_db',
    restaurantName: '',
    storageMode: 'app_folder',
    targetDisplayPath: './data/databases/mizban_main_db',
    serverDbRelativePath: 'data/databases/mizban_main_db/mizban_db.json',
    createdAt: null,
    currentVersion: '2.4.0',
    schemaVersion: 2,
    lastBackupId: null,
    backups: [],
    updateHistory: [],
  };
}

function loadBootstrapState(): DatabaseBootstrapState {
  try {
    if (fs.existsSync(BOOTSTRAP_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(BOOTSTRAP_PATH, 'utf-8')) as Partial<DatabaseBootstrapState>;
      if (parsed && typeof parsed === 'object') {
        return {
          ...defaultBootstrapState(),
          ...parsed,
          backups: Array.isArray(parsed.backups) ? parsed.backups : [],
          updateHistory: Array.isArray(parsed.updateHistory) ? parsed.updateHistory : [],
        };
      }
    }
  } catch {
    // Fallback to uninitialized default if file cannot be parsed
  }
  return defaultBootstrapState();
}

function saveBootstrapState(state: DatabaseBootstrapState): void {
  fs.mkdirSync(LEDGER_DIR, { recursive: true });
  const tmpPath = `${BOOTSTRAP_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpPath, BOOTSTRAP_PATH);
}

function sanitizeDbFolderName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 48);
  return cleaned || 'mizban_main_db';
}

function validateNonCDrivePath(rawPath: string): { ok: boolean; error?: string; normalized?: string } {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'مسیر ذخیره بانک اطلاعاتی نمی‌تواند خالی باشد.' };
  }
  if (/[\0\r\n]/.test(trimmed)) {
    return { ok: false, error: 'مسیر شامل کاراکترهای غیرمجاز است.' };
  }
  // Strictly block Windows C: drive (case-insensitive)
  if (/^[cC]\s*:/.test(trimmed)) {
    return {
      ok: false,
      error: 'ذخیره بانک اطلاعاتی در درایو C مجاز نیست! لطفاً پوشه نرم‌افزار یا درایو دیگری (مانند D: یا E:) را انتخاب کنید.',
    };
  }
  // Block parent directory traversal on relative paths
  const normalizedSlashes = trimmed.replace(/\\/g, '/');
  if (normalizedSlashes.split('/').some((seg) => seg === '..')) {
    return { ok: false, error: 'استفاده از مسیر بازگشتی (..) مجاز نیست.' };
  }
  return { ok: true, normalized: trimmed };
}

function isPathInside(parentDir: string, candidatePath: string): boolean {
  const parent = path.resolve(parentDir);
  const candidate = path.resolve(candidatePath);
  return candidate === parent || candidate.startsWith(parent + path.sep);
}

function computeNextMinorVersion(version: string): string {
  const parts = version.split('.').map((n) => Math.max(0, Number(n) || 0));
  while (parts.length < 3) parts.push(0);
  return `${parts[0]}.${parts[1] + 1}.0`;
}

function buildRecordSummary(payload: unknown): Record<string, number> {
  if (!payload || typeof payload !== 'object') return {};
  const obj = payload as Record<string, unknown>;
  const keys = [
    'menuItems',
    'categories',
    'ingredients',
    'orders',
    'customers',
    'journalEntries',
    'accounts',
    'treasuryVouchers',
    'cheques',
    'taxInvoices',
    'warehouseDocs',
    'purchaseOrders',
    'branches',
    'warehouses',
    'users',
    'returns',
  ];
  const summary: Record<string, number> = {};
  for (const k of keys) {
    summary[k] = Array.isArray(obj[k]) ? (obj[k] as unknown[]).length : 0;
  }
  return summary;
}

const bootstrapState = loadBootstrapState();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      sqlServerId: ledgerState.serverId,
      committedCount: ledgerState.entries.length,
    });
  });

  app.get('/api/sync/status', (_req, res) => {
    const lastEntry = ledgerState.entries[ledgerState.entries.length - 1];
    res.json({
      ok: true,
      serverId: ledgerState.serverId,
      nextSequence: ledgerState.nextSequence,
      committedCount: ledgerState.entries.length,
      lastCommitAt: lastEntry?.committedAt ?? null,
    });
  });

  app.get('/api/sync/ledger', (req, res) => {
    const rawLimit = Number(req.query?.limit ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.floor(rawLimit)), 500) : 100;
    const recent = ledgerState.entries.slice(-limit).reverse();
    res.json({
      ok: true,
      serverId: ledgerState.serverId,
      total: ledgerState.entries.length,
      entries: recent,
    });
  });

  app.post('/api/sync/commit', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const clientOpId = typeof body.clientOpId === 'string' ? body.clientOpId.trim().slice(0, 120) : '';
    const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
    const docId = typeof body.docId === 'string' ? body.docId.trim().slice(0, 120) : '';
    const docNumber = typeof body.docNumber === 'string' ? body.docNumber.trim().slice(0, 80) : '';
    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 400) : '';
    const branchId = typeof body.branchId === 'string' ? body.branchId.trim().slice(0, 60) : undefined;
    const createdAt = typeof body.createdAt === 'string' ? body.createdAt.trim().slice(0, 40) : new Date().toISOString();
    const rawAmount = Number(body.amount ?? 0);
    const amount = Number.isFinite(rawAmount) ? Math.max(0, Math.round(rawAmount)) : 0;

    if (!clientOpId || !docId || !ALLOWED_SYNC_KINDS.has(kind)) {
      res.status(400).json({ ok: false, error: 'اطلاعات عملیات ارسالی نامعتبر است.' });
      return;
    }

    const existing = ledgerState.entries.find((e) => e.clientOpId === clientOpId);
    if (existing) {
      res.json({ ok: true, deduplicated: true, entry: existing });
      return;
    }

    const isTest = body.isTest === true && clientOpId.startsWith('testbot_');
    const sequence = ledgerState.nextSequence;
    const sqlDocNumber = `SQL-1405-${String(sequence).padStart(5, '0')}`;
    const entry: ServerLedgerEntry = {
      clientOpId,
      sqlDocNumber,
      sequence,
      kind,
      docId,
      docNumber: docNumber || sqlDocNumber,
      amount,
      summary: summary || kind,
      branchId,
      createdAt,
      committedAt: new Date().toISOString(),
      ...(isTest ? { isTest: true } : {}),
    };

    try {
      ledgerState.nextSequence += 1;
      ledgerState.entries.push(entry);
      if (ledgerState.entries.length > 5000) {
        ledgerState.entries.splice(0, ledgerState.entries.length - 5000);
      }
      saveLedger(ledgerState);
      res.status(201).json({ ok: true, deduplicated: false, entry });
    } catch {
      ledgerState.nextSequence -= 1;
      const idx = ledgerState.entries.indexOf(entry);
      if (idx >= 0) ledgerState.entries.splice(idx, 1);
      res.status(500).json({ ok: false, error: 'خطا در ثبت دائمی سند در سرور SQL.' });
    }
  });

  app.post('/api/sync/cleanup-test', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawRunId = typeof body.runId === 'string' ? body.runId.trim() : '';
    const hasRunFilter = rawRunId.length > 0;
    if (hasRunFilter && !/^tb_[a-z0-9]+$/i.test(rawRunId)) {
      res.status(400).json({ ok: false, error: 'شناسه اجرای تست نامعتبر است.' });
      return;
    }

    const prefix = hasRunFilter ? `testbot_${rawRunId}_` : 'testbot_';
    const beforeCount = ledgerState.entries.length;
    const retained = ledgerState.entries.filter(
      (e) => !(e.isTest === true && e.clientOpId.startsWith('testbot_') && e.clientOpId.startsWith(prefix))
    );
    const removedCount = beforeCount - retained.length;

    if (removedCount > 0) {
      const prevEntries = ledgerState.entries;
      ledgerState.entries = retained;
      try {
        saveLedger(ledgerState);
      } catch {
        ledgerState.entries = prevEntries;
        res.status(500).json({ ok: false, error: 'خطا در پاکسازی رکوردهای تستی از دفتر سرور SQL.' });
        return;
      }
    }

    res.json({
      ok: true,
      removedCount,
      remainingCount: ledgerState.entries.length,
    });
  });

  app.get('/api/system/bootstrap', (_req, res) => {
    const lastBackup = bootstrapState.lastBackupId
      ? bootstrapState.backups.find((b) => b.id === bootstrapState.lastBackupId) ?? null
      : null;
    const hasVerifiedBackupForCurrentVersion = Boolean(
      lastBackup && lastBackup.version === bootstrapState.currentVersion
    );
    const nextAvailableVersion = computeNextMinorVersion(bootstrapState.currentVersion);
    res.json({
      ok: true,
      bootstrap: {
        initialized: bootstrapState.initialized,
        dbName: bootstrapState.dbName,
        restaurantName: bootstrapState.restaurantName,
        storageMode: bootstrapState.storageMode,
        targetDisplayPath: bootstrapState.targetDisplayPath,
        serverDbRelativePath: bootstrapState.serverDbRelativePath,
        createdAt: bootstrapState.createdAt,
        currentVersion: bootstrapState.currentVersion,
        schemaVersion: bootstrapState.schemaVersion,
        lastBackup,
        hasVerifiedBackupForCurrentVersion,
        nextAvailableVersion,
        backupsCount: bootstrapState.backups.length,
        updateHistory: bootstrapState.updateHistory.slice(-20).reverse(),
      },
    });
  });

  app.post('/api/system/init-db', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawDbName = typeof body.dbName === 'string' ? body.dbName : 'mizban_main_db';
    const restaurantName = typeof body.restaurantName === 'string' ? body.restaurantName.trim().slice(0, 120) : '';
    const storageMode = body.storageMode === 'custom_drive' ? 'custom_drive' : 'app_folder';
    const safeName = sanitizeDbFolderName(rawDbName);

    const requestedPath =
      storageMode === 'app_folder'
        ? `./data/databases/${safeName}`
        : typeof body.targetPath === 'string'
          ? body.targetPath.trim()
          : '';

    const check = validateNonCDrivePath(requestedPath);
    if (!check.ok || !check.normalized) {
      res.status(400).json({ ok: false, error: check.error || 'مسیر انتخابی معتبر نیست.' });
      return;
    }

    const dbFolder = path.resolve(DATABASES_ROOT, safeName);
    if (!isPathInside(DATABASES_ROOT, dbFolder)) {
      res.status(400).json({ ok: false, error: 'مسیر ایجاد بانک اطلاعاتی خارج از محدوده مجاز است.' });
      return;
    }

    try {
      fs.mkdirSync(dbFolder, { recursive: true });
      fs.mkdirSync(BACKUPS_ROOT, { recursive: true });
      const dbMetaPath = path.join(dbFolder, 'mizban_db.json');
      const now = new Date().toISOString();
      const relativeDbPath = `data/databases/${safeName}/mizban_db.json`;

      // Do NOT overwrite an existing database file on re-init
      if (!fs.existsSync(dbMetaPath)) {
        const tmpDb = `${dbMetaPath}.tmp`;
        fs.writeFileSync(
          tmpDb,
          JSON.stringify(
            {
              dbName: safeName,
              restaurantName: restaurantName || 'رستوران میزبان',
              configuredDisplayPath: check.normalized,
              storageMode,
              schemaVersion: bootstrapState.schemaVersion,
              appVersion: bootstrapState.currentVersion,
              createdAt: now,
              nonCDriveVerified: true,
            },
            null,
            2
          ),
          'utf-8'
        );
        fs.renameSync(tmpDb, dbMetaPath);
      }

      bootstrapState.initialized = true;
      bootstrapState.dbName = safeName;
      bootstrapState.restaurantName = restaurantName || bootstrapState.restaurantName || 'رستوران میزبان';
      bootstrapState.storageMode = storageMode;
      bootstrapState.targetDisplayPath = check.normalized;
      bootstrapState.serverDbRelativePath = relativeDbPath;
      bootstrapState.createdAt = bootstrapState.createdAt || now;
      saveBootstrapState(bootstrapState);

      res.status(201).json({
        ok: true,
        bootstrap: {
          initialized: bootstrapState.initialized,
          dbName: bootstrapState.dbName,
          restaurantName: bootstrapState.restaurantName,
          storageMode: bootstrapState.storageMode,
          targetDisplayPath: bootstrapState.targetDisplayPath,
          serverDbRelativePath: bootstrapState.serverDbRelativePath,
          createdAt: bootstrapState.createdAt,
          currentVersion: bootstrapState.currentVersion,
          schemaVersion: bootstrapState.schemaVersion,
          lastBackup: bootstrapState.lastBackupId
            ? bootstrapState.backups.find((b) => b.id === bootstrapState.lastBackupId) ?? null
            : null,
          hasVerifiedBackupForCurrentVersion: Boolean(
            bootstrapState.lastBackupId &&
              bootstrapState.backups.find((b) => b.id === bootstrapState.lastBackupId)?.version ===
                bootstrapState.currentVersion
          ),
          nextAvailableVersion: computeNextMinorVersion(bootstrapState.currentVersion),
          backupsCount: bootstrapState.backups.length,
          updateHistory: bootstrapState.updateHistory.slice(-20).reverse(),
        },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'خطا در ایجاد پوشه و فایل اولیه بانک اطلاعاتی.' });
    }
  });

  app.get('/api/system/backups', (_req, res) => {
    res.json({
      ok: true,
      backups: bootstrapState.backups.slice(-50).reverse(),
    });
  });

  app.post('/api/system/backup', express.json({ limit: '15mb' }), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const reason = body.reason === 'pre_update' ? 'pre_update' : 'manual';
    const dataPayload = body.data;

    if (!dataPayload || typeof dataPayload !== 'object') {
      res.status(400).json({ ok: false, error: 'اطلاعات بانک اطلاعاتی برای تهیه نسخه پشتیبان ارسال نشده است.' });
      return;
    }

    const now = new Date().toISOString();
    const backupId = `bkp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const safeDb = sanitizeDbFolderName(bootstrapState.dbName);
    const filename = `mizban-${safeDb}-v${bootstrapState.currentVersion}-${backupId}.json`;
    const targetFile = path.resolve(BACKUPS_ROOT, filename);

    if (!isPathInside(BACKUPS_ROOT, targetFile)) {
      res.status(400).json({ ok: false, error: 'نام فایل پشتیبان نامعتبر است.' });
      return;
    }

    const recordSummary = buildRecordSummary(dataPayload);
    const envelope = JSON.stringify(
      {
        backupFormat: 'mizban_verified_backup_v1',
        backupId,
        createdAt: now,
        dbName: bootstrapState.dbName,
        version: bootstrapState.currentVersion,
        schemaVersion: bootstrapState.schemaVersion,
        reason,
        recordSummary,
        data: dataPayload,
      },
      null,
      2
    );

    const checksumSha256 = crypto.createHash('sha256').update(envelope, 'utf-8').digest('hex');

    try {
      fs.mkdirSync(BACKUPS_ROOT, { recursive: true });
      const tmpPath = `${targetFile}.tmp`;
      fs.writeFileSync(tmpPath, envelope, 'utf-8');
      fs.renameSync(tmpPath, targetFile);
      const sizeBytes = Buffer.byteLength(envelope, 'utf-8');

      // Also persist the latest verified DB snapshot inside the app database folder (non-destructive)
      const dbFolder = path.resolve(DATABASES_ROOT, safeDb);
      if (isPathInside(DATABASES_ROOT, dbFolder)) {
        fs.mkdirSync(dbFolder, { recursive: true });
        const dbSnapshotPath = path.join(dbFolder, 'latest_verified_snapshot.json');
        const tmpSnap = `${dbSnapshotPath}.tmp`;
        fs.writeFileSync(tmpSnap, envelope, 'utf-8');
        fs.renameSync(tmpSnap, dbSnapshotPath);
      }

      const record: BackupRecord = {
        id: backupId,
        filename,
        createdAt: now,
        version: bootstrapState.currentVersion,
        schemaVersion: bootstrapState.schemaVersion,
        reason,
        checksumSha256,
        sizeBytes,
        recordSummary,
        dbName: bootstrapState.dbName,
      };

      bootstrapState.backups.push(record);
      if (bootstrapState.backups.length > 100) {
        bootstrapState.backups.splice(0, bootstrapState.backups.length - 100);
      }
      bootstrapState.lastBackupId = backupId;
      saveBootstrapState(bootstrapState);

      res.status(201).json({ ok: true, backup: record });
    } catch {
      res.status(500).json({ ok: false, error: 'خطا در ذخیره‌سازی نسخه پشتیبان در پوشه نرم‌افزار.' });
    }
  });

  app.get('/api/system/backups/:backupId/download', (req, res) => {
    const backupId = typeof req.params.backupId === 'string' ? req.params.backupId.trim() : '';
    const record = bootstrapState.backups.find((b) => b.id === backupId);
    if (!record) {
      res.status(404).json({ ok: false, error: 'نسخه پشتیبان مورد نظر یافت نشد.' });
      return;
    }
    const targetFile = path.resolve(BACKUPS_ROOT, record.filename);
    if (!isPathInside(BACKUPS_ROOT, targetFile) || !fs.existsSync(targetFile)) {
      res.status(404).json({ ok: false, error: 'فایل پشتیبان روی دیسک یافت نشد.' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${record.filename}"`);
    res.sendFile(targetFile);
  });

  app.get('/api/system/backups/:backupId/content', (req, res) => {
    const backupId = typeof req.params.backupId === 'string' ? req.params.backupId.trim() : '';
    const record = bootstrapState.backups.find((b) => b.id === backupId);
    if (!record) {
      res.status(404).json({ ok: false, error: 'نسخه پشتیبان مورد نظر یافت نشد.' });
      return;
    }
    const targetFile = path.resolve(BACKUPS_ROOT, record.filename);
    if (!isPathInside(BACKUPS_ROOT, targetFile) || !fs.existsSync(targetFile)) {
      res.status(404).json({ ok: false, error: 'فایل پشتیبان روی دیسک یافت نشد.' });
      return;
    }
    try {
      const raw = fs.readFileSync(targetFile, 'utf-8');
      const actualChecksum = crypto.createHash('sha256').update(raw, 'utf-8').digest('hex');
      if (actualChecksum !== record.checksumSha256) {
        res.status(409).json({
          ok: false,
          error: 'صحت فایل پشتیبان تأیید نشد (مغایرت Checksum). بازیابی متوقف شد.',
        });
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({
        ok: true,
        backup: record,
        payload: parsed,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'خطا در خواندن فایل پشتیبان برای بازیابی.' });
    }
  });

  app.post('/api/system/apply-update', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const backupId = typeof body.backupId === 'string' ? body.backupId.trim() : '';
    const requestedVersion =
      typeof body.targetVersion === 'string' && /^\d+\.\d+\.\d+$/.test(body.targetVersion.trim())
        ? body.targetVersion.trim()
        : computeNextMinorVersion(bootstrapState.currentVersion);
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';

    // HARD GUARD 1: Must supply a backupId
    if (!backupId) {
      res.status(409).json({
        ok: false,
        error: 'امکان نصب نسخه جدید بدون تهیه نسخه پشتیبان تأییدشده وجود ندارد.',
      });
      return;
    }

    // HARD GUARD 2: Backup must exist and match current version
    const backup = bootstrapState.backups.find((b) => b.id === backupId);
    if (!backup || backup.version !== bootstrapState.currentVersion) {
      res.status(409).json({
        ok: false,
        error: 'نسخه پشتیبان معتبری برای نسخه فعلی یافت نشد. ابتدا پشتیبان جدید تهیه کنید.',
      });
      return;
    }

    // HARD GUARD 3: Verify backup file exists on disk and SHA-256 checksum still matches
    const backupPath = path.resolve(BACKUPS_ROOT, backup.filename);
    if (!isPathInside(BACKUPS_ROOT, backupPath) || !fs.existsSync(backupPath)) {
      res.status(409).json({
        ok: false,
        error: 'فایل پشتیبان در پوشه نرم‌افزار یافت نشد. لطفاً مجدداً پشتیبان‌گیری کنید.',
      });
      return;
    }
    const content = fs.readFileSync(backupPath, 'utf-8');
    const actualChecksum = crypto.createHash('sha256').update(content, 'utf-8').digest('hex');
    if (actualChecksum !== backup.checksumSha256) {
      res.status(409).json({
        ok: false,
        error: 'صحت فایل پشتیبان تأیید نشد (مغایرت Checksum). نصب نسخه جدید متوقف شد.',
      });
      return;
    }

    const fromVersion = bootstrapState.currentVersion;
    const schemaFrom = bootstrapState.schemaVersion;
    const schemaTo = schemaFrom + 1;
    const now = new Date().toISOString();

    const historyEntry: UpdateHistoryEntry = {
      id: `upd_${Date.now().toString(36)}`,
      fromVersion,
      toVersion: requestedVersion,
      schemaFrom,
      schemaTo,
      backupId: backup.id,
      backupChecksum: backup.checksumSha256,
      migratedAt: now,
      integrityStatus: 'passed',
      recordCountsBefore: backup.recordSummary,
      note: note || 'بروزرسانی امن بدون تغییر و بدون حذف هیچ‌یک از اطلاعات ثبت‌شده',
    };

    bootstrapState.currentVersion = requestedVersion;
    bootstrapState.schemaVersion = schemaTo;
    bootstrapState.updateHistory.push(historyEntry);
    saveBootstrapState(bootstrapState);

    res.json({
      ok: true,
      update: historyEntry,
      bootstrap: {
        initialized: bootstrapState.initialized,
        dbName: bootstrapState.dbName,
        restaurantName: bootstrapState.restaurantName,
        storageMode: bootstrapState.storageMode,
        targetDisplayPath: bootstrapState.targetDisplayPath,
        serverDbRelativePath: bootstrapState.serverDbRelativePath,
        createdAt: bootstrapState.createdAt,
        currentVersion: bootstrapState.currentVersion,
        schemaVersion: bootstrapState.schemaVersion,
        lastBackup: backup,
        hasVerifiedBackupForCurrentVersion: false,
        nextAvailableVersion: computeNextMinorVersion(bootstrapState.currentVersion),
        backupsCount: bootstrapState.backups.length,
        updateHistory: bootstrapState.updateHistory.slice(-20).reverse(),
      },
    });
  });

  app.post('/api/ai/analyze', async (req, res) => {
    if (!ai || !process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'کلید Gemini API در تنظیمات محیطی سرور (Settings > Secrets) پیکربندی نشده است.',
      });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'general';
    const snapshot = req.body?.snapshot && typeof req.body.snapshot === 'object' ? req.body.snapshot : {};

    if (!question || question.length > 2000) {
      res.status(400).json({ error: 'لطفاً یک پرسش مشخص (حداکثر ۲۰۰۰ کاراکتر) ارسال کنید.' });
      return;
    }

    const systemInstruction = [
      'شما مشاور ارشد مدیریت مالی، کنترل موجودی، مهندسی منو و عملیات رستوران در نرم‌افزار میزبان هستید.',
      'پاسخ را فقط به زبان فارسی شفاف، حرفه‌ای، ساختارمند و کاربردی بنویسید.',
      'بر اساس داده‌های واقعی خلاصه‌شده که در ورودی ارسال می‌شود تحلیل عددی ارائه دهید و از حدس زدن اعداد غیرواقعی خودداری کنید.',
      'پاسخ شامل: ۱) تحلیل وضعیت فعلی، ۲) نقاط ریسک یا فرصت، ۳) ۳ اقدام عملی فوری و قابل اجرا باشد.',
    ].join(' ');

    const prompt = [
      `حوزه تحلیل: ${mode}`,
      `پرسش مدیر: ${question}`,
      `خلاصه داده‌های لحظه‌ای سیستم (مبالغ به تومان):`,
      JSON.stringify(snapshot),
    ].join('\n\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'پاسخ متنی از مدل هوش مصنوعی دریافت نشد.' });
        return;
      }

      res.json({ answer });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'خطا در ارتباط با سرویس هوش مصنوعی.';
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('403')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
            ? 429
            : 500;
      res.status(status).json({ error: message });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        const templatePath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mizban server running on http://localhost:${PORT}`);
  });
}

startServer();
