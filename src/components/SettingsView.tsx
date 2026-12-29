import { useRef, useState } from 'react';
import { Download, Plus, Printer, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { PrintStation, WaiterProfile } from '../types/restaurant';

export function SettingsView() {
  const {
    db,
    updateSettings,
    updateDisplayModes,
    upsertStation,
    deleteStation,
    sendTestPrint,
    addWaiter,
    deleteWaiter,
    addPresetFoodNote,
    deletePresetFoodNote,
    exportBackupJson,
    importBackupJson,
    resetDemoData,
  } = useRestaurant();

  const [newWaiterName, setNewWaiterName] = useState('');
  const [newWaiterRole, setNewWaiterRole] = useState<WaiterProfile['role']>('سالن‌دار');
  const [newFoodNote, setNewFoodNote] = useState('');

  const [form, setForm] = useState(db.settings);
  const [newStationName, setNewStationName] = useState('');
  const [newStationRole, setNewStationRole] = useState<PrintStation['role']>('custom');
  const [newStationConn, setNewStationConn] = useState<PrintStation['connection']>('lan');
  const [newStationAddr, setNewStationAddr] = useState('192.168.1.30:9100');
  const [newStationWidth, setNewStationWidth] = useState<'80mm' | '58mm'>('80mm');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSaveSettings = () => {
    updateSettings(form);
  };

  const handleAddStation = () => {
    if (!newStationName.trim()) return;
    upsertStation({
      name: newStationName.trim(),
      role: newStationRole,
      connection: newStationConn,
      address: newStationAddr.trim() || 'LOCAL',
      paperWidth: newStationWidth,
      copies: 1,
      active: true,
    });
    setNewStationName('');
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mizban-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importBackupJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Restaurant Profile & Finance */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">مشخصات رستوران، مالیات و باشگاه مشتریان</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            این اطلاعات روی فاکتور مشتری، منوی دیجیتال و کیوسک نمایش داده می‌شوند.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">نام رستوران</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">نام شعبه</label>
            <input
              type="text"
              value={form.branch}
              onChange={(e) => setForm({ ...form, branch: e.target.value })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">تلفن تماس</label>
            <input
              type="text"
              dir="ltr"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full h-10 px-3 text-right border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">نشانی روی فاکتور</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">درصد مالیات بر ارزش افزوده</label>
            <input
              type="number"
              min={0}
              max={30}
              value={form.taxPercent}
              onChange={(e) => setForm({ ...form, taxPercent: Number(e.target.value) })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">درصد حق سرویس سالن</label>
            <input
              type="number"
              min={0}
              max={30}
              value={form.serviceChargePercent}
              onChange={(e) => setForm({ ...form, serviceChargePercent: Number(e.target.value) })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">مبلغ خرید به ازای ۱ امتیاز (تومان)</label>
            <input
              type="number"
              min={1000}
              value={form.spendPerPoint}
              onChange={(e) => setForm({ ...form, spendPerPoint: Number(e.target.value) })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">ارزش نقدی هر امتیاز هنگام خرج (تومان)</label>
            <input
              type="number"
              min={100}
              value={form.pointValue}
              onChange={(e) => setForm({ ...form, pointValue: Number(e.target.value) })}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
        </div>
        <div>
          <button
            onClick={handleSaveSettings}
            className="h-10 px-6 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            ذخیره تنظیمات
          </button>
        </div>
      </div>

      {/* Table Occupancy Overtime & Live Music Fee */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">محاسبه ساعت اشغال میز و هزینه مازاد</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                پس از گذشت زمان مجاز، هزینه مازاد به صورت خودکار در تسویه میز محاسبه می‌شود.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.tableOccupancySettings?.enabled)}
                onChange={(e) => {
                  const next = {
                    enabled: e.target.checked,
                    freeMinutes: form.tableOccupancySettings?.freeMinutes ?? 90,
                    extraBlockMinutes: form.tableOccupancySettings?.extraBlockMinutes ?? 30,
                    extraFeePerBlock: form.tableOccupancySettings?.extraFeePerBlock ?? 120000,
                  };
                  setForm({ ...form, tableOccupancySettings: next });
                  updateSettings({ tableOccupancySettings: next });
                }}
                className="accent-teal-700 w-4 h-4"
              />
              فعال
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">زمان مجاز (دقیقه)</label>
              <input
                type="number"
                min={0}
                value={form.tableOccupancySettings?.freeMinutes ?? 90}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tableOccupancySettings: {
                      enabled: form.tableOccupancySettings?.enabled ?? true,
                      freeMinutes: Math.max(0, Number(e.target.value) || 0),
                      extraBlockMinutes: form.tableOccupancySettings?.extraBlockMinutes ?? 30,
                      extraFeePerBlock: form.tableOccupancySettings?.extraFeePerBlock ?? 120000,
                    },
                  })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">هر بازه مازاد (دقیقه)</label>
              <input
                type="number"
                min={5}
                value={form.tableOccupancySettings?.extraBlockMinutes ?? 30}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tableOccupancySettings: {
                      enabled: form.tableOccupancySettings?.enabled ?? true,
                      freeMinutes: form.tableOccupancySettings?.freeMinutes ?? 90,
                      extraBlockMinutes: Math.max(5, Number(e.target.value) || 30),
                      extraFeePerBlock: form.tableOccupancySettings?.extraFeePerBlock ?? 120000,
                    },
                  })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">تعرفه بازه (تومان)</label>
              <input
                type="number"
                min={0}
                value={form.tableOccupancySettings?.extraFeePerBlock ?? 120000}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tableOccupancySettings: {
                      enabled: form.tableOccupancySettings?.enabled ?? true,
                      freeMinutes: form.tableOccupancySettings?.freeMinutes ?? 90,
                      extraBlockMinutes: form.tableOccupancySettings?.extraBlockMinutes ?? 30,
                      extraFeePerBlock: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <button
            onClick={() => updateSettings({ tableOccupancySettings: form.tableOccupancySettings })}
            className="h-9 px-4 font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            ذخیره قانون زمان اشغال میز
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">ورودی موسیقی زنده</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                در ثبت سفارش سالن و تسویه میز به ازای تعداد نفرات محاسبه و در سند فروش ثبت می‌شود.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.liveMusicSettings?.enabled)}
                onChange={(e) => {
                  const next = {
                    enabled: e.target.checked,
                    title: form.liveMusicSettings?.title ?? 'ورودی موسیقی زنده شبانه',
                    feePerPerson: form.liveMusicSettings?.feePerPerson ?? 150000,
                    applyDefaultInDineIn: form.liveMusicSettings?.applyDefaultInDineIn ?? false,
                  };
                  setForm({ ...form, liveMusicSettings: next });
                  updateSettings({ liveMusicSettings: next });
                }}
                className="accent-teal-700 w-4 h-4"
              />
              فعال
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">عنوان روی فاکتور</label>
              <input
                type="text"
                value={form.liveMusicSettings?.title ?? 'ورودی موسیقی زنده شبانه'}
                onChange={(e) =>
                  setForm({
                    ...form,
                    liveMusicSettings: {
                      enabled: form.liveMusicSettings?.enabled ?? true,
                      title: e.target.value,
                      feePerPerson: form.liveMusicSettings?.feePerPerson ?? 150000,
                      applyDefaultInDineIn: form.liveMusicSettings?.applyDefaultInDineIn ?? false,
                    },
                  })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">مبلغ هر نفر (تومان)</label>
              <input
                type="number"
                min={0}
                value={form.liveMusicSettings?.feePerPerson ?? 150000}
                onChange={(e) =>
                  setForm({
                    ...form,
                    liveMusicSettings: {
                      enabled: form.liveMusicSettings?.enabled ?? true,
                      title: form.liveMusicSettings?.title ?? 'ورودی موسیقی زنده شبانه',
                      feePerPerson: Math.max(0, Number(e.target.value) || 0),
                      applyDefaultInDineIn: form.liveMusicSettings?.applyDefaultInDineIn ?? false,
                    },
                  })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.liveMusicSettings?.applyDefaultInDineIn)}
              onChange={(e) =>
                setForm({
                  ...form,
                  liveMusicSettings: {
                    enabled: form.liveMusicSettings?.enabled ?? true,
                    title: form.liveMusicSettings?.title ?? 'ورودی موسیقی زنده شبانه',
                    feePerPerson: form.liveMusicSettings?.feePerPerson ?? 150000,
                    applyDefaultInDineIn: e.target.checked,
                  },
                })
              }
              className="accent-teal-700 w-3.5 h-3.5"
            />
            به‌صورت پیش‌فرض در سفارش‌های سالن فعال باشد
          </label>
          <div>
            <button
              onClick={() => updateSettings({ liveMusicSettings: form.liveMusicSettings })}
              className="h-9 px-4 font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              ذخیره تنظیمات موسیقی زنده
            </button>
          </div>
        </div>
      </div>

      {/* Reusable Preset Food Notes */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
        <div>
          <h2 className="text-sm font-bold text-slate-900">شرح‌های تکراری غذا (ارسال سریع به کانترها)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            این عبارت‌ها در پوز و سفارش‌گیر اندروید به‌صورت دکمه‌های انتخاب سریع نمایش داده شده و روی فیش کانتر چاپ می‌شوند.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {db.presetFoodNotes.map((note) => (
            <span
              key={note}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800"
            >
              {note}
              <button
                type="button"
                onClick={() => deletePresetFoodNote(note)}
                className="text-slate-400 hover:text-red-600 cursor-pointer"
                title="حذف شرح"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2 max-w-md">
          <input
            type="text"
            value={newFoodNote}
            onChange={(e) => setNewFoodNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newFoodNote.trim()) {
                addPresetFoodNote(newFoodNote);
                setNewFoodNote('');
              }
            }}
            placeholder="افزودن شرح جدید (مثلاً برنج قالبی، بدون گوجه...)"
            className="flex-1 h-10 px-3 border border-slate-200 rounded-lg"
          />
          <button
            onClick={() => {
              if (!newFoodNote.trim()) return;
              addPresetFoodNote(newFoodNote);
              setNewFoodNote('');
            }}
            className="h-10 px-4 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            افزودن
          </button>
        </div>
      </div>

      {/* Display Modes for System, POS & Kiosk */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">مدل نمایشی سیستم، پوز اندروید و کیوسک</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تغییرات بلافاصله در کل نرم‌افزار، ترمینال فروش پوز و صفحه کیوسک مشتریان اعمال می‌شود.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="font-bold text-slate-900">نمای صفحه سیستم (پنل مدیریت)</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['comfortable', 'راحت'],
                ['compact', 'فشرده'],
                ['touch', 'لمسی'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => updateDisplayModes({ system: val })}
                  className={`h-9 rounded-lg font-semibold cursor-pointer ${
                    db.settings.displayModes.system === val
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="font-bold text-slate-900">نمای ترمینال پوز اندروید</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['grid', 'کارت تصویری'],
                ['compact', 'کارت فشرده'],
                ['list', 'لیست سریع'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => updateDisplayModes({ pos: val })}
                  className={`h-9 rounded-lg font-semibold cursor-pointer ${
                    db.settings.displayModes.pos === val
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="font-bold text-slate-900">نمای کیوسک لمسی مشتری</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['cards', 'کارت کلاسیک'],
                ['editorial', 'تصویری بزرگ'],
                ['list', 'فهرست ساده'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => updateDisplayModes({ kiosk: val })}
                  className={`h-9 rounded-lg font-semibold cursor-pointer ${
                    db.settings.displayModes.kiosk === val
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bale Messenger Auto-Dispatch Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">ارسال خودکار فاکتور به پیام‌رسان بله</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              به محض ثبت فاکتور برای مشتری دارای شماره موبایل، پیام فاکتور آماده ارسال شده و در صف بله ثبت می‌گردد.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={form.baleAutoSend}
              onChange={(e) => {
                const next = { ...form, baleAutoSend: e.target.checked };
                setForm(next);
                updateSettings({ baleAutoSend: e.target.checked });
              }}
              className="accent-teal-700 w-4 h-4"
            />
            فعال‌سازی صف خودکار بله
          </label>
        </div>
        <div className="text-xs space-y-2">
          <label className="block font-semibold text-slate-700">پاورقی پیش‌فرض پیام فاکتور در بله</label>
          <textarea
            rows={2}
            value={form.baleMessageTemplate}
            onChange={(e) => setForm({ ...form, baleMessageTemplate: e.target.value })}
            className="w-full p-3 border border-slate-200 rounded-lg leading-relaxed"
            placeholder="پیام تشکر و دعوت به خرید بعدی..."
          />
          <button
            onClick={() => updateSettings({ baleMessageTemplate: form.baleMessageTemplate })}
            className="h-9 px-5 font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            ذخیره قالب پیام بله
          </button>
        </div>
      </div>

      {/* Multi-Counter Printer Routing */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">چاپگرهای کانتر، آشپزخانه و مسیر چاپ جداگانه</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            پشتیبانی از چاپگرهای شبکه (LAN/IP)، بلوتوث پوز اندروید، USB و چاپگر مرورگر در عرض ۵۸ و ۸۰ میلی‌متر.
          </p>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {db.stations.map((st) => (
            <div key={st.id} className="p-4 flex flex-wrap items-center justify-between gap-4 bg-white">
              <div>
                <div className="text-xs font-bold text-slate-900">{st.name}</div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {st.connection.toUpperCase()} · {st.address} · {st.paperWidth}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer ml-2">
                  <input
                    type="checkbox"
                    checked={st.active}
                    onChange={(e) => upsertStation({ ...st, active: e.target.checked })}
                    className="accent-teal-700 w-4 h-4"
                  />
                  فعال
                </label>
                <button
                  onClick={() => sendTestPrint(st.id)}
                  className="h-8 px-3 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  چاپ تست
                </button>
                {st.role !== 'cashier' && (
                  <button
                    onClick={() => deleteStation(st.id)}
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Add New Printer Station */}
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 pt-2 items-end text-xs">
          <input
            type="text"
            value={newStationName}
            onChange={(e) => setNewStationName(e.target.value)}
            placeholder="نام کانتر (مثلاً کانتر دسر)"
            className="sm:col-span-2 h-10 px-3 border border-slate-200 rounded-lg"
          />
          <select
            value={newStationRole}
            onChange={(e) => setNewStationRole(e.target.value as PrintStation['role'])}
            className="h-10 px-2.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="grill">منقل و گریل</option>
            <option value="kitchen">آشپزخانه گرم</option>
            <option value="oven">تنور و پیتزا</option>
            <option value="cold_bar">بار سرد و نوشیدنی</option>
            <option value="custom">سایر کانترها</option>
          </select>
          <select
            value={newStationConn}
            onChange={(e) => setNewStationConn(e.target.value as PrintStation['connection'])}
            className="h-10 px-2.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="lan">شبکه (LAN)</option>
            <option value="bluetooth">بلوتوث پوز</option>
            <option value="usb">USB</option>
            <option value="browser">مرورگر</option>
          </select>
          <input
            type="text"
            dir="ltr"
            value={newStationAddr}
            onChange={(e) => setNewStationAddr(e.target.value)}
            placeholder="192.168.1.30:9100"
            className="h-10 px-3 font-mono border border-slate-200 rounded-lg"
          />
          <div className="flex gap-1.5">
            <select
              value={newStationWidth}
              onChange={(e) => setNewStationWidth(e.target.value as '80mm' | '58mm')}
              className="h-10 px-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="80mm">80mm</option>
              <option value="58mm">58mm</option>
            </select>
            <button
              onClick={handleAddStation}
              className="flex-1 h-10 px-3 font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              افزودن
            </button>
          </div>
        </div>
      </div>

      {/* Waiter / Android Order-Taker Profiles */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">مدیریت سفارش‌گیران اندروید و سالن‌داران</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            نام سفارش‌گیر انتخاب‌شده روی فیش‌های آشپزخانه، کانترها و گزارش فروش ثبت می‌شود.
          </p>
        </div>
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {db.waiters.map((w) => (
            <div key={w.id} className="px-4 py-3 flex items-center justify-between text-xs bg-white">
              <div>
                <span className="font-bold text-slate-900">{w.name}</span>
                <span className="text-slate-400 mx-1.5">·</span>
                <span className="text-slate-600">{w.role}</span>
              </div>
              <button
                onClick={() => deleteWaiter(w.id)}
                className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                title="حذف سفارش‌گیر"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            value={newWaiterName}
            onChange={(e) => setNewWaiterName(e.target.value)}
            placeholder="نام و نام خانوادگی سالن‌دار"
            className="flex-1 min-w-[200px] h-10 px-3 border border-slate-200 rounded-lg"
          />
          <select
            value={newWaiterRole}
            onChange={(e) => setNewWaiterRole(e.target.value as WaiterProfile['role'])}
            className="h-10 px-3 border border-slate-200 rounded-lg bg-white"
          >
            <option value="سالن‌دار">سالن‌دار</option>
            <option value="سرگارسون">سرگارسون</option>
            <option value="مدیر سالن">مدیر سالن</option>
          </select>
          <button
            onClick={() => {
              if (!newWaiterName.trim()) return;
              addWaiter({ name: newWaiterName.trim(), role: newWaiterRole, pinCode: '1234', active: true });
              setNewWaiterName('');
            }}
            className="h-10 px-4 font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            افزودن
          </button>
        </div>
      </div>

      {/* Offline Backup / Restore */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">پشتیبان‌گیری و انتقال اطلاعات بین دستگاه‌ها</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تمام داده‌ها به‌صورت محلی و فوری ذخیره و بین تب‌های باز همگام می‌شوند. برای انتقال به تبلت پوز اندروید یا رایانه دیگر، فایل پشتیبان JSON دریافت کنید.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleDownloadBackup}
            className="h-10 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            دانلود فایل پشتیبان (JSON)
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="h-10 px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            بازیابی از فایل پشتیبان
          </button>
          <input ref={fileRef} type="file" accept=".json" onChange={handleUploadBackup} className="hidden" />
          <button
            onClick={resetDemoData}
            className="h-10 px-4 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            بازنشانی داده‌های نمونه
          </button>
        </div>
      </div>
    </div>
  );
}
