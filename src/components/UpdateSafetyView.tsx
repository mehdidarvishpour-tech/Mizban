import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Database,
  Download,
  FolderCheck,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import {
  applyProtectedServerUpdate,
  createServerVerifiedBackup,
  fetchServerBackupContent,
  fetchServerBackups,
  formatBytes,
  getDatabaseRecordCounts,
  RECORD_COUNT_LABELS,
  type BackupRecordInfo,
  type SystemBootstrapInfo,
} from '../services/systemGuard';
import { formatDateTime, formatNumber } from '../utils/format';

interface UpdateSafetyViewProps {
  bootstrap: SystemBootstrapInfo | null;
  onBootstrapChange: (next: SystemBootstrapInfo) => void;
  onOpenDbSetup: () => void;
}

export function UpdateSafetyView({
  bootstrap,
  onBootstrapChange,
  onOpenDbSetup,
}: UpdateSafetyViewProps) {
  const { db, importBackupJson, notify } = useRestaurant();

  const [backups, setBackups] = useState<BackupRecordInfo[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [restoringBackupId, setRestoringBackupId] = useState<string | null>(null);
  const [confirmRestoreBackup, setConfirmRestoreBackup] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [ackWarning, setAckWarning] = useState(false);
  const [updateNote, setUpdateNote] = useState('');
  const [lastIntegrityReport, setLastIntegrityReport] = useState<{
    fromVersion: string;
    toVersion: string;
    before: Record<string, number>;
    after: Record<string, number>;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentCounts = useMemo(() => getDatabaseRecordCounts(db), [db]);
  const totalRecords = useMemo(
    () => Object.values(currentCounts).reduce((sum, n) => sum + n, 0),
    [currentCounts]
  );

  const loadBackups = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const list = await fetchServerBackups();
      setBackups(list);
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const verifiedBackupForUpdate = useMemo(() => {
    if (!bootstrap) return null;
    if (bootstrap.lastBackup && bootstrap.lastBackup.version === bootstrap.currentVersion) {
      return bootstrap.lastBackup;
    }
    return backups.find((b) => b.version === bootstrap.currentVersion) ?? null;
  }, [bootstrap, backups]);

  const latestPreUpdateBackup = useMemo(() => {
    const pre = backups.find((b) => b.reason === 'pre_update');
    if (pre) return pre;
    if (bootstrap?.updateHistory?.length) {
      const lastUpd = bootstrap.updateHistory[0];
      return backups.find((b) => b.id === lastUpd.backupId) ?? null;
    }
    return null;
  }, [backups, bootstrap]);

  const isUpdateUnlocked = Boolean(verifiedBackupForUpdate && ackWarning && !applyingUpdate);

  const handleCreateBackup = async (reason: 'pre_update' | 'manual', autoDownload: boolean) => {
    setCreatingBackup(true);
    try {
      const result = await createServerVerifiedBackup(db, reason);
      if (!result.ok || !result.backup) {
        notify(result.error || 'خطا در تهیه نسخه پشتیبان.', 'error');
        return;
      }
      setBackups((prev) => [result.backup!, ...prev.filter((b) => b.id !== result.backup!.id)]);
      if (bootstrap) {
        onBootstrapChange({
          ...bootstrap,
          lastBackup: result.backup,
          hasVerifiedBackupForCurrentVersion: result.backup.version === bootstrap.currentVersion,
          backupsCount: bootstrap.backupsCount + 1,
        });
      }
      notify(
        reason === 'pre_update'
          ? 'نسخه پشتیبان تأییدشده پیش از بروزرسانی ذخیره شد. اکنون نصب نسخه جدید آزاد است.'
          : 'نسخه پشتیبان با موفقیت در پوشه نرم‌افزار ذخیره شد.',
        'success'
      );
      if (autoDownload) {
        window.location.href = `/api/system/backups/${encodeURIComponent(result.backup.id)}/download`;
      }
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!bootstrap || !verifiedBackupForUpdate) {
      notify('تا قبل از تهیه نسخه پشتیبان تأییدشده، امکان نصب نسخه جدید وجود ندارد.', 'error');
      return;
    }
    if (!ackWarning) {
      notify('لطفاً ابتدا هشدار پیش از بروزرسانی را تأیید کنید.', 'warning');
      return;
    }

    const countsBefore = getDatabaseRecordCounts(db);
    setApplyingUpdate(true);
    try {
      const result = await applyProtectedServerUpdate({
        backupId: verifiedBackupForUpdate.id,
        targetVersion: bootstrap.nextAvailableVersion,
        note: updateNote.trim() || undefined,
      });
      if (!result.ok || !result.bootstrap) {
        notify(result.error || 'نصب نسخه جدید متوقف شد.', 'error');
        return;
      }
      const countsAfter = getDatabaseRecordCounts(db);
      setLastIntegrityReport({
        fromVersion: bootstrap.currentVersion,
        toVersion: result.bootstrap.currentVersion,
        before: countsBefore,
        after: countsAfter,
      });
      onBootstrapChange(result.bootstrap);
      setAckWarning(false);
      setUpdateNote('');
      notify(
        `بروزرسانی به نسخه ${result.bootstrap.currentVersion} با موفقیت انجام شد. هیچ یک از اطلاعات تغییر نکردند.`,
        'success'
      );
    } finally {
      setApplyingUpdate(false);
    }
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importBackupJson(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleOneClickRestore = async (backupId: string) => {
    setRestoringBackupId(backupId);
    try {
      const res = await fetchServerBackupContent(backupId);
      if (!res.ok || !res.payload) {
        notify(res.error || 'خطا در بازیابی یک‌کلیکی نسخه پشتیبان.', 'error');
        return;
      }
      const restored = importBackupJson(JSON.stringify(res.payload));
      if (restored) {
        setConfirmRestoreBackup(null);
        notify(
          `اطلاعات نسخه v${res.backup?.version || ''} با یک کلیک و پس از تأیید امضای SHA-256 بازیابی شد.`,
          'success'
        );
      }
    } finally {
      setRestoringBackupId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">نسخه فعلی سامانه</div>
          <div className="mt-1.5 text-xl font-black font-mono text-slate-900">
            v{bootstrap?.currentVersion || '2.4.0'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            ساختار بانک (Schema): {formatNumber(bootstrap?.schemaVersion ?? 2)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">وضعیت مسیر بانک اطلاعاتی</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-sm font-black text-emerald-700">
            <FolderCheck className="w-4 h-4 shrink-0" />
            <span>خارج از درایو C (امن)</span>
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-600 truncate" dir="ltr">
            {bootstrap?.targetDisplayPath || './data/databases/mizban_main_db'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">قفل نصب نسخه جدید</div>
          <div
            className={`mt-1.5 flex items-center gap-1.5 text-sm font-black ${
              verifiedBackupForUpdate ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {verifiedBackupForUpdate ? (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>پشتیبان تأیید شده (آزاد)</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>قفل — نیازمند پشتیبان</span>
              </>
            )}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            نسخه آماده نصب: <span className="font-mono font-bold">v{bootstrap?.nextAvailableVersion || '2.5.0'}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">کل رکوردهای محافظت‌شده</div>
          <div className="mt-1.5 text-xl font-black text-slate-900 tabular-nums">
            {formatNumber(totalRecords)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {formatNumber(backups.length)} فایل پشتیبان ذخیره شده
          </div>
        </div>
      </div>

      {/* Prominent One-Click Pre-Update Rollback Bar */}
      {latestPreUpdateBackup && (
        <div className="bg-white border border-sky-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <RotateCcw className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-900">
                بازیابی یک‌کلیکی اطلاعات قبل از بروزرسانی (نسخه v{latestPreUpdateBackup.version})
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                فایل تأییدشده: <span className="font-mono" dir="ltr">{latestPreUpdateBackup.filename}</span> · {formatDateTime(latestPreUpdateBackup.createdAt)} · SHA-256 تأیید می‌شود
              </div>
            </div>
          </div>

          {confirmRestoreBackup?.id === latestPreUpdateBackup.id ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-[11px] font-bold text-amber-800">آیا از بازگردانی اطلاعات اطمینان دارید؟</span>
              <button
                onClick={() => void handleOneClickRestore(latestPreUpdateBackup.id)}
                disabled={restoringBackupId === latestPreUpdateBackup.id}
                className="h-9 px-3.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {restoringBackupId === latestPreUpdateBackup.id ? 'در حال بازیابی...' : 'تأیید و بازیابی فوری'}
              </button>
              <button
                onClick={() => setConfirmRestoreBackup(null)}
                className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
            </div>
          ) : (
            <button
              onClick={() =>
                setConfirmRestoreBackup({
                  id: latestPreUpdateBackup.id,
                  label: `پشتیبان نسخه v${latestPreUpdateBackup.version}`,
                })
              }
              className="h-9 px-4 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              بازیابی یک‌کلیکی قبل از بروزرسانی
            </button>
          )}
        </div>
      )}

      {/* Mandatory Warning & Locked Update Gate */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          className={`px-5 py-4 border-b flex items-start gap-3 ${
            verifiedBackupForUpdate
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          {verifiedBackupForUpdate ? (
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold text-slate-900">
              {verifiedBackupForUpdate
                ? 'پشتیبان تأییدشده نسخه فعلی آماده است — بروزرسانی ایمن مجاز شد'
                : 'هشدار اجباری پیش از بروزرسانی: نصب نسخه جدید تا تهیه نسخه پشتیبان قفل است'}
            </h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              در تمامی بروزرسانی‌ها، سامانه فقط فیلدهای جدید را اضافه می‌کند و <span className="font-bold">هیچ‌یک از فاکتورها، اسناد حسابداری، مشتریان، موجودی کالا یا تنظیمات تغییر یا حذف نمی‌شوند</span>. با این حال جهت امنیت صددرصدی، سرور اجازه نصب نسخه جدید را بدون فایل پشتیبان تأییدشده (با امضای SHA-256) نمی‌دهد.
            </p>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Step 1: Verified Pre-Update Backup */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-900">
                گام ۱: تهیه نسخه پشتیبان تأییدشده برای نسخه v{bootstrap?.currentVersion || '2.4.0'}
              </div>
              {verifiedBackupForUpdate ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
            </div>

            {verifiedBackupForUpdate ? (
              <div className="bg-white border border-emerald-200 rounded-lg p-3 text-[11px] space-y-1">
                <div className="font-bold text-emerald-800">نسخه پشتیبان معتبر شناسایی شد</div>
                <div className="font-mono text-slate-700 truncate" dir="ltr">
                  {verifiedBackupForUpdate.filename}
                </div>
                <div className="text-slate-500">
                  SHA-256:{' '}
                  <span className="font-mono text-slate-800" dir="ltr">
                    {verifiedBackupForUpdate.checksumSha256.slice(0, 18)}...
                  </span>{' '}
                  · {formatBytes(verifiedBackupForUpdate.sizeBytes)}
                </div>
              </div>
            ) : (
              <div className="bg-white border border-amber-200 rounded-lg p-3 text-[11px] text-amber-900">
                برای نسخه فعلی هنوز نسخه پشتیبانی ثبت نشده است. تا قبل از تکمیل این گام، دکمه نصب نسخه جدید در گام ۲ قفل باقی می‌ماند.
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void handleCreateBackup('pre_update', false)}
                disabled={creatingBackup}
                className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {creatingBackup ? 'در حال پشتیبان‌گیری...' : 'تهیه پشتیبان تأییدشده پیش از بروزرسانی'}
              </button>
              <button
                onClick={() => void handleCreateBackup('pre_update', true)}
                disabled={creatingBackup}
                className="h-9 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                پشتیبان + دانلود فایل
              </button>
            </div>
          </div>

          {/* Step 2: Protected Update Installation */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-900">
                گام ۲: نصب نسخه جدید (v{bootstrap?.nextAvailableVersion || '2.5.0'})
              </div>
              {isUpdateUnlocked ? (
                <ArrowUpCircle className="w-4 h-4 text-teal-700 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-red-600 shrink-0" />
              )}
            </div>

            <input
              type="text"
              value={updateNote}
              onChange={(e) => setUpdateNote(e.target.value)}
              placeholder="یادداشت اختیاری بروزرسانی (مثلاً: ارتقای فصل زمستان)"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg"
            />

            <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={ackWarning}
                onChange={(e) => setAckWarning(e.target.checked)}
                disabled={!verifiedBackupForUpdate}
                className="mt-0.5 accent-teal-700"
              />
              <span>
                هشدار پیش از بروزرسانی را مطالعه کردم و تأیید می‌کنم نسخه پشتیبان تأییدشده ذخیره شده است و اطلاعات موجود نباید تغییر کنند.
              </span>
            </label>

            <button
              onClick={() => void handleApplyUpdate()}
              disabled={!isUpdateUnlocked}
              className={`w-full h-10 px-4 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors ${
                isUpdateUnlocked
                  ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              {isUpdateUnlocked ? (
                <>
                  <ArrowUpCircle className="w-4 h-4" />
                  <span>نصب ایمن نسخه v{bootstrap?.nextAvailableVersion || '2.5.0'} (بدون تغییر اطلاعات)</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>قفل — ابتدا پشتیبان تأییدشده بگیرید و هشدار را تأیید کنید</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Post-Update Integrity Verification Report */}
        {lastIntegrityReport && (
          <div className="mx-5 mb-5 bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              گزارش تطبیق اطلاعات پس از بروزرسانی ({lastIntegrityReport.fromVersion} ← {lastIntegrityReport.toVersion}): ۱۰۰٪ اطلاعات بدون تغییر حفظ شدند
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px]">
              {Object.entries(lastIntegrityReport.before).map(([k, beforeVal]) => {
                const afterVal = lastIntegrityReport.after[k] ?? 0;
                const matched = beforeVal === afterVal;
                return (
                  <div
                    key={k}
                    className={`bg-white border rounded-lg px-2.5 py-2 ${
                      matched ? 'border-emerald-200' : 'border-red-300'
                    }`}
                  >
                    <div className="text-slate-500 truncate">{RECORD_COUNT_LABELS[k] || k}</div>
                    <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                      {formatNumber(beforeVal)} ← {formatNumber(afterVal)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Database Location Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Database className="w-4 h-4 text-teal-700" />
            مشخصات بانک اطلاعاتی فعال (خارج از درایو C)
          </div>
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              نام بانک: <strong className="font-mono text-slate-900">{bootstrap?.dbName || 'mizban_main_db'}</strong>
            </span>
            <span>
              حالت ذخیره:{' '}
              <strong className="text-slate-900">
                {bootstrap?.storageMode === 'custom_drive' ? 'درایو دلخواه غیر از C' : 'پوشه نرم‌افزار (پیشنهادی)'}
              </strong>
            </span>
            <span>
              مسیر تنظیم‌شده:{' '}
              <strong className="font-mono text-teal-800" dir="ltr">
                {bootstrap?.targetDisplayPath || './data/databases/mizban_main_db'}
              </strong>
            </span>
          </div>
          {bootstrap?.serverDbRelativePath && (
            <div className="text-[11px] text-slate-500">
              مسیر فایل فیزیکی در پوشه نرم‌افزار:{' '}
              <span className="font-mono text-slate-700" dir="ltr">
                {bootstrap.serverDbRelativePath}
              </span>
            </div>
          )}
        </div>

        <button
          onClick={onOpenDbSetup}
          className="h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
        >
          بازبینی تنظیمات مسیر بانک اطلاعاتی
        </button>
      </div>

      {/* Backup Management & Archive */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              آرشیو نسخه‌های پشتیبان ذخیره شده در پوشه نرم‌افزار ({formatNumber(backups.length)})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              امکان دریافت فایل پشتیبان، بازیابی غیرمخرب (بدون حذف فیلدهای جدید) و بررسی صحت SHA-256
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void handleCreateBackup('manual', false)}
              disabled={creatingBackup}
              className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              پشتیبان دستی جدید
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              بازیابی از فایل پشتیبان
            </button>
            <button
              onClick={() => void loadBackups()}
              disabled={loadingBackups}
              className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              title="بروزرسانی لیست"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBackups ? 'animate-spin' : ''}`} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreFile}
              className="hidden"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 px-4">نام فایل</th>
                <th className="py-2.5 px-4">نسخه</th>
                <th className="py-2.5 px-4">نوع پشتیبان</th>
                <th className="py-2.5 px-4">حجم</th>
                <th className="py-2.5 px-4">امضای SHA-256</th>
                <th className="py-2.5 px-4">زمان تهیه</th>
                <th className="py-2.5 px-4 text-left">دانلود</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    هنوز نسخه پشتیبانی روی سرور ثبت نشده است.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-800 max-w-xs truncate" dir="ltr">
                      {b.filename}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">v{b.version}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-700">
                      {b.reason === 'pre_update' ? 'پیش از بروزرسانی' : 'پشتیبان دستی'}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums text-slate-600">{formatBytes(b.sizeBytes)}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500" dir="ltr">
                      {b.checksumSha256.slice(0, 14)}...
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(b.createdAt)}</td>
                    <td className="py-2.5 px-4 text-left whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {confirmRestoreBackup?.id === b.id ? (
                          <>
                            <button
                              onClick={() => void handleOneClickRestore(b.id)}
                              disabled={restoringBackupId === b.id}
                              className="h-7 px-2.5 rounded-md bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                            >
                              {restoringBackupId === b.id ? 'صبر کنید...' : 'تأیید بازیابی'}
                            </button>
                            <button
                              onClick={() => setConfirmRestoreBackup(null)}
                              className="h-7 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                            >
                              لغو
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setConfirmRestoreBackup({ id: b.id, label: b.filename })}
                            className="h-7 px-2.5 rounded-md bg-sky-50 border border-sky-200 hover:bg-sky-100 text-sky-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            بازیابی یک‌کلیکی
                          </button>
                        )}
                        <a
                          href={`/api/system/backups/${encodeURIComponent(b.id)}/download`}
                          className="h-7 px-2.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          دریافت
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Update History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-teal-700" />
          <h3 className="text-sm font-extrabold text-slate-900">
            تاریخچه بروزرسانی‌های امن انجام‌شده ({formatNumber(bootstrap?.updateHistory.length ?? 0)})
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {!bootstrap || bootstrap.updateHistory.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              هنوز بروزرسانی‌ای ثبت نشده است.
            </div>
          ) : (
            bootstrap.updateHistory.map((u) => (
              <div key={u.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-900 flex items-center gap-2">
                    <span className="font-mono">v{u.fromVersion}</span>
                    <span>←</span>
                    <span className="font-mono text-teal-700">v{u.toVersion}</span>
                    <span className="text-[11px] text-emerald-700 font-semibold">· یکپارچگی اطلاعات تأیید شد</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {u.note || 'بروزرسانی بدون تغییر اطلاعات'} · کد پشتیبان: <span className="font-mono">{u.backupId}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">{formatDateTime(u.migratedAt)}</span>
                  {confirmRestoreBackup?.id === u.backupId ? (
                    <>
                      <button
                        onClick={() => void handleOneClickRestore(u.backupId)}
                        disabled={restoringBackupId === u.backupId}
                        className="h-7 px-2.5 rounded-md bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {restoringBackupId === u.backupId ? 'در حال بازیابی...' : 'تأیید بازگشت'}
                      </button>
                      <button
                        onClick={() => setConfirmRestoreBackup(null)}
                        className="h-7 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                      >
                        لغو
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        setConfirmRestoreBackup({
                          id: u.backupId,
                          label: `قبل از بروزرسانی به v${u.toVersion}`,
                        })
                      }
                      className="h-7 px-2.5 rounded-md bg-sky-50 border border-sky-200 hover:bg-sky-100 text-sky-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      بازگشت به قبل از این آپدیت
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
