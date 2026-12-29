import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FolderCheck,
  HardDrive,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  initializeDatabaseOnServer,
  sanitizeDbNameClient,
  validateNonCDrivePathClient,
  type SystemBootstrapInfo,
} from '../services/systemGuard';

interface FirstRunDatabaseModalProps {
  defaultRestaurantName: string;
  onInitialized: (bootstrap: SystemBootstrapInfo, restaurantName: string) => void;
  onCancel?: () => void;
}

export function FirstRunDatabaseModal({
  defaultRestaurantName,
  onInitialized,
  onCancel,
}: FirstRunDatabaseModalProps) {
  const [restaurantName, setRestaurantName] = useState(defaultRestaurantName || 'رستوران میزبان');
  const [dbName, setDbName] = useState('mizban_main_db');
  const [storageMode, setStorageMode] = useState<'app_folder' | 'custom_drive'>('app_folder');
  const [customPath, setCustomPath] = useState('D:\\Mizban\\Database');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const safeDbName = useMemo(() => sanitizeDbNameClient(dbName), [dbName]);
  const effectivePath =
    storageMode === 'app_folder' ? `./data/databases/${safeDbName}` : customPath.trim();

  const pathCheck = useMemo(() => validateNonCDrivePathClient(effectivePath), [effectivePath]);
  const isCDriveViolation = /^[cC]\s*:/.test(customPath.trim()) && storageMode === 'custom_drive';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!pathCheck.ok) {
      setServerError(pathCheck.error || 'مسیر انتخابی مجاز نیست.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await initializeDatabaseOnServer({
        dbName: safeDbName,
        restaurantName: restaurantName.trim() || 'رستوران میزبان',
        storageMode,
        targetPath: effectivePath,
      });
      if (!result.ok || !result.bootstrap) {
        setServerError(result.error || 'ایجاد بانک اطلاعاتی انجام نشد.');
        return;
      }
      onInitialized(result.bootstrap, restaurantName.trim() || 'رستوران میزبان');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F8] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
              <Database className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight">
                راه‌اندازی اولیه و ایجاد بانک اطلاعاتی میزبان
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                انتخاب مسیر امن خارج از درایو C جهت حفظ دائمی اطلاعات در برابر تعویض ویندوز و بروزرسانی
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleCreate} className="p-6 space-y-5">
          {/* Mandatory Policy Notice */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <div className="font-extrabold mb-1">قانون حفاظتی نگهداری اطلاعات</div>
              ایجاد بانک اطلاعاتی در <span className="font-bold">درایو C به طور کامل مسدود</span> است. توصیه می‌شود بانک اطلاعاتی در داخل <span className="font-bold">پوشه نرم‌افزار</span> یا روی درایو مجزا (مانند <span className="font-mono font-bold" dir="ltr">D:\</span> یا <span className="font-mono font-bold" dir="ltr">E:\</span>) ساخته شود تا هیچ‌یک از اطلاعات حسابداری و فروش در بروزرسانی‌ها تغییر نکند.
            </div>
          </div>

          {/* Restaurant & DB Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">نام رستوران / مجموعه</span>
              <input
                type="text"
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                required
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">نام پوشه بانک اطلاعاتی (لاتین)</span>
              <input
                type="text"
                dir="ltr"
                value={dbName}
                onChange={(e) => setDbName(e.target.value)}
                placeholder="mizban_main_db"
                className="w-full h-10 px-3 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 text-left"
              />
              <div className="text-[11px] text-slate-500">
                نام نهایی پوشه: <span className="font-mono font-bold text-slate-800" dir="ltr">{safeDbName}</span>
              </div>
            </label>
          </div>

          {/* Storage Location Mode */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-700">محل ایجاد بانک اطلاعاتی</div>

            <label
              className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                storageMode === 'app_folder'
                  ? 'border-teal-600 bg-teal-50/40'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="storageMode"
                checked={storageMode === 'app_folder'}
                onChange={() => {
                  setStorageMode('app_folder');
                  setServerError(null);
                }}
                className="mt-1 accent-teal-700"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  <FolderCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>در پوشه نرم‌افزار (پیشنهادی و خارج از درایو C)</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  بانک اطلاعاتی و تمام نسخه‌های پشتیبان در کنار فایل‌های اجرایی برنامه نگهداری می‌شوند.
                </div>
                <div className="mt-1.5 text-[11px] font-mono font-bold text-teal-800 bg-white border border-teal-200 rounded-md px-2.5 py-1 inline-block" dir="ltr">
                  ./data/databases/{safeDbName}
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                storageMode === 'custom_drive'
                  ? isCDriveViolation
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-teal-600 bg-teal-50/40'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="storageMode"
                checked={storageMode === 'custom_drive'}
                onChange={() => {
                  setStorageMode('custom_drive');
                  setServerError(null);
                }}
                className="mt-1 accent-teal-700"
              />
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  <HardDrive className="w-4 h-4 text-slate-700 shrink-0" />
                  <span>مسیر دلخواه در درایو غیر از C</span>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={customPath}
                  onFocus={() => setStorageMode('custom_drive')}
                  onChange={(e) => {
                    setStorageMode('custom_drive');
                    setCustomPath(e.target.value);
                    setServerError(null);
                  }}
                  placeholder="D:\Mizban\Database"
                  className={`w-full h-9 px-3 text-xs font-mono text-left bg-white border rounded-lg focus:outline-none ${
                    isCDriveViolation
                      ? 'border-red-400 text-red-700 focus:ring-2 focus:ring-red-300'
                      : 'border-slate-300 text-slate-900 focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600'
                  }`}
                />
                <div className="text-[11px] text-slate-500">
                  مثال‌های مجاز: <span className="font-mono" dir="ltr">D:\Mizban\Data</span> یا <span className="font-mono" dir="ltr">E:\RestaurantDB</span>
                </div>
              </div>
            </label>
          </div>

          {/* Live Validation Error */}
          {(!pathCheck.ok || serverError) && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs font-semibold text-red-800">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{serverError || pathCheck.error}</span>
            </div>
          )}

          {/* Live Valid Path Confirmation */}
          {pathCheck.ok && !serverError && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center gap-2.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>مسیر انتخابی معتبر و خارج از درایو C است — آماده ایجاد بانک اطلاعاتی.</span>
            </div>
          )}

          {/* Submit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              اطلاعات فعلی شما بدون تغییر حفظ خواهند شد.
            </div>
            <div className="flex items-center gap-2">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  بازگشت
                </button>
              )}
              <button
                type="submit"
                disabled={!pathCheck.ok || submitting}
                className="h-10 px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
              >
                {submitting ? 'در حال ایجاد بانک اطلاعاتی...' : 'ایجاد بانک اطلاعاتی و ورود به سیستم'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
