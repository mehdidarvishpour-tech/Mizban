import type { RestaurantDatabase } from '../types/restaurant';

export interface BackupRecordInfo {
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

export interface UpdateHistoryInfo {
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

export interface SystemBootstrapInfo {
  initialized: boolean;
  dbName: string;
  restaurantName: string;
  storageMode: 'app_folder' | 'custom_drive';
  targetDisplayPath: string;
  serverDbRelativePath: string;
  createdAt: string | null;
  currentVersion: string;
  schemaVersion: number;
  lastBackup: BackupRecordInfo | null;
  hasVerifiedBackupForCurrentVersion: boolean;
  nextAvailableVersion: string;
  backupsCount: number;
  updateHistory: UpdateHistoryInfo[];
}

export function validateNonCDrivePathClient(rawPath: string): { ok: boolean; error?: string } {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'مسیر ذخیره بانک اطلاعاتی الزامی است.' };
  }
  if (/^[cC]\s*:/.test(trimmed)) {
    return {
      ok: false,
      error: 'ذخیره بانک اطلاعاتی در درایو C مجاز نیست. لطفاً پوشه نرم‌افزار یا درایو دیگری (مثل D: یا E:) انتخاب کنید.',
    };
  }
  const normalizedSlashes = trimmed.replace(/\\/g, '/');
  if (normalizedSlashes.split('/').some((seg) => seg === '..')) {
    return { ok: false, error: 'استفاده از مسیر بازگشتی (..) مجاز نیست.' };
  }
  return { ok: true };
}

export function sanitizeDbNameClient(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 48) || 'mizban_main_db'
  );
}

export function getDatabaseRecordCounts(db: RestaurantDatabase): Record<string, number> {
  return {
    menuItems: db.menuItems.length,
    categories: db.categories.length,
    ingredients: db.ingredients.length,
    orders: db.orders.length,
    customers: db.customers.length,
    journalEntries: db.journalEntries.length,
    accounts: db.accounts.length,
    treasuryVouchers: db.treasuryVouchers.length,
    cheques: db.cheques.length,
    taxInvoices: db.taxInvoices.length,
    warehouseDocs: db.warehouseDocs.length,
    purchaseOrders: db.purchaseOrders.length,
    branches: db.branches.length,
    warehouses: db.warehouses.length,
    users: db.users.length,
    returns: db.returns.length,
  };
}

export const RECORD_COUNT_LABELS: Record<string, string> = {
  menuItems: 'آیتم‌های منو',
  categories: 'دسته‌بندی‌ها',
  ingredients: 'مواد اولیه',
  orders: 'فاکتورهای فروش',
  customers: 'مشتریان',
  journalEntries: 'اسناد حسابداری',
  accounts: 'حساب‌های کدینگ',
  treasuryVouchers: 'اسناد خزانه',
  cheques: 'چک‌ها',
  taxInvoices: 'صورتحساب مالیاتی',
  warehouseDocs: 'اسناد انبار',
  purchaseOrders: 'فاکتورهای خرید',
  branches: 'شعب',
  warehouses: 'انبارها',
  users: 'کاربران',
  returns: 'اسناد برگشت',
};

export async function fetchSystemBootstrap(): Promise<SystemBootstrapInfo | null> {
  try {
    const res = await fetch('/api/system/bootstrap');
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; bootstrap?: SystemBootstrapInfo };
    return data.ok && data.bootstrap ? data.bootstrap : null;
  } catch {
    return null;
  }
}

export async function initializeDatabaseOnServer(input: {
  dbName: string;
  restaurantName: string;
  storageMode: 'app_folder' | 'custom_drive';
  targetPath: string;
}): Promise<{ ok: boolean; bootstrap?: SystemBootstrapInfo; error?: string }> {
  try {
    const res = await fetch('/api/system/init-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as { ok?: boolean; bootstrap?: SystemBootstrapInfo; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'خطا در ایجاد بانک اطلاعاتی.' };
    }
    return { ok: true, bootstrap: data.bootstrap };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برای ایجاد بانک اطلاعاتی برقرار نشد.' };
  }
}

export async function fetchServerBackups(): Promise<BackupRecordInfo[]> {
  try {
    const res = await fetch('/api/system/backups');
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; backups?: BackupRecordInfo[] };
    return data.ok && Array.isArray(data.backups) ? data.backups : [];
  } catch {
    return [];
  }
}

export async function createServerVerifiedBackup(
  db: RestaurantDatabase,
  reason: 'pre_update' | 'manual'
): Promise<{ ok: boolean; backup?: BackupRecordInfo; error?: string }> {
  try {
    const res = await fetch('/api/system/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, data: db }),
    });
    const data = (await res.json()) as { ok?: boolean; backup?: BackupRecordInfo; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'تهیه نسخه پشتیبان ناموفق بود.' };
    }
    return { ok: true, backup: data.backup };
  } catch {
    return { ok: false, error: 'ارتباط با سرور جهت ثبت پشتیبان برقرار نشد.' };
  }
}

export async function applyProtectedServerUpdate(input: {
  backupId: string;
  targetVersion: string;
  note?: string;
}): Promise<{ ok: boolean; bootstrap?: SystemBootstrapInfo; update?: UpdateHistoryInfo; error?: string }> {
  try {
    const res = await fetch('/api/system/apply-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      bootstrap?: SystemBootstrapInfo;
      update?: UpdateHistoryInfo;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'بروزرسانی متوقف شد.' };
    }
    return { ok: true, bootstrap: data.bootstrap, update: data.update };
  } catch {
    return { ok: false, error: 'خطا در ارتباط با سرور هنگام اجرای بروزرسانی.' };
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '۰ بایت';
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} مگابایت`;
}

export async function fetchServerBackupContent(backupId: string): Promise<{
  ok: boolean;
  backup?: BackupRecordInfo;
  payload?: Record<string, unknown>;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/system/backups/${encodeURIComponent(backupId)}/content`);
    const data = (await res.json()) as {
      ok?: boolean;
      backup?: BackupRecordInfo;
      payload?: Record<string, unknown>;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.payload) {
      return { ok: false, error: data.error || 'خواندن فایل پشتیبان ناموفق بود.' };
    }
    return { ok: true, backup: data.backup, payload: data.payload };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برای بازیابی یک‌کلیکی برقرار نشد.' };
  }
}

export async function cleanupTestBotServerLedger(runId?: string): Promise<{
  ok: boolean;
  removedCount?: number;
  remainingCount?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/sync/cleanup-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(runId ? { runId } : {}),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      removedCount?: number;
      remainingCount?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'پاکسازی رکوردهای تستی از سرور انجام نشد.' };
    }
    return {
      ok: true,
      removedCount: data.removedCount ?? 0,
      remainingCount: data.remainingCount ?? 0,
    };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برای پاکسازی رکوردهای تستی برقرار نشد.' };
  }
}
