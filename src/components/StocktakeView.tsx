import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { formatNumber, formatToman } from '../utils/format';

export function StocktakeView() {
  const { db, createStocktakeSession, updateStocktakeCount, approveStocktake } = useRestaurant();

  const [selectedId, setSelectedId] = useState<string>(db.stocktakes[0]?.id || '');
  const [modalOpen, setModalOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    warehouseId: db.warehouses[0]?.id || '',
    countedBy: db.settings.operatorName || 'سرپرست انبار',
    note: '',
  });

  const activeSession = useMemo(() => {
    return db.stocktakes.find((s) => s.id === selectedId) || db.stocktakes[0] || null;
  }, [db.stocktakes, selectedId]);

  const summary = useMemo(() => {
    if (!activeSession) return { shortages: 0, surpluses: 0, shortageVal: 0, surplusVal: 0 };
    let shortages = 0;
    let surpluses = 0;
    let shortageVal = 0;
    let surplusVal = 0;
    for (const l of activeSession.lines) {
      if (l.varianceQty < 0) {
        shortages++;
        shortageVal += l.varianceValue;
      } else if (l.varianceQty > 0) {
        surpluses++;
        surplusVal += l.varianceValue;
      }
    }
    return { shortages, surpluses, shortageVal, surplusVal };
  }, [activeSession]);

  const handleStartSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.warehouseId) return;
    const id = createStocktakeSession(newForm.warehouseId, newForm.countedBy, newForm.note.trim() || undefined);
    setSelectedId(id);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">سیستم انبارگردانی فیزیکی و تعدیل مغایرت</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              شمارش عینی اقلام، محاسبه کسری و اضافات و صدور خودکار سند حسابداری تعدیل (۵۰۵ / ۱۰۳).
            </p>
          </div>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          شروع دوره انبارگردانی جدید
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Session History Sidebar */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 text-xs font-bold text-slate-700">
            برگه‌های انبارگردانی ({formatNumber(db.stocktakes.length)})
          </div>
          <div className="divide-y divide-slate-100">
            {db.stocktakes.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">هنوز برگه‌ای ثبت نشده است.</div>
            ) : (
              db.stocktakes.map((s) => {
                const isSelected = activeSession?.id === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`w-full text-right px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900" dir="ltr">{s.code}</span>
                      <span
                        className={`text-[11px] font-bold ${
                          s.status === 'approved' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {s.status === 'approved' ? 'تأیید‌شده' : 'در حال شمارش'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-1">{s.warehouseName}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 flex items-center justify-between">
                      <span>{s.countedBy}</span>
                      <span className="font-mono" dir="ltr">{s.date}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Count Sheet */}
        <div className="xl:col-span-9 space-y-4">
          {!activeSession ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              یک برگه انبارگردانی انتخاب کنید یا دوره جدیدی شروع نمایید.
            </div>
          ) : (
            <>
              {/* Active Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <div className="text-[10px] font-semibold text-slate-500">اقلام کسری</div>
                  <div className="mt-1 text-base font-extrabold text-red-600 tabular-nums">
                    {formatNumber(summary.shortages)} قلم
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">{formatToman(Math.abs(summary.shortageVal))}</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <div className="text-[10px] font-semibold text-slate-500">اقلام اضافی</div>
                  <div className="mt-1 text-base font-extrabold text-emerald-700 tabular-nums">
                    {formatNumber(summary.surpluses)} قلم
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">{formatToman(summary.surplusVal)}</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <div className="text-[10px] font-semibold text-slate-500">خالص مغایرت ریالی</div>
                  <div
                    className={`mt-1 text-base font-extrabold tabular-nums ${
                      activeSession.netVarianceValue < 0
                        ? 'text-red-600'
                        : activeSession.netVarianceValue > 0
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                    }`}
                  >
                    {formatToman(activeSession.netVarianceValue)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {activeSession.netVarianceValue < 0 ? 'خالص کسری' : activeSession.netVarianceValue > 0 ? 'خالص اضافات' : 'بدون مغایرت'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-center">
                  {activeSession.status === 'counting' ? (
                    <button
                      onClick={() => approveStocktake(activeSession.id)}
                      className="w-full h-10 px-3 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      تأیید، تعدیل و صدور سند
                    </button>
                  ) : (
                    <div className="text-center">
                      <div className="text-xs font-bold text-emerald-700">تأیید و تعدیل شده</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">سند مغایرت ثبت گردید</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Count Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-3 px-4 font-semibold">ماده اولیه</th>
                        <th className="py-3 px-3 font-semibold">موجودی سیستم</th>
                        <th className="py-3 px-3 font-semibold">شمارش واقعی</th>
                        <th className="py-3 px-3 font-semibold">مغایرت مقداری</th>
                        <th className="py-3 px-3 font-semibold">نرخ واحد</th>
                        <th className="py-3 px-4 font-semibold">ارزش مغایرت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeSession.lines.map((line) => (
                        <tr
                          key={line.ingredientId}
                          className={
                            line.varianceQty < 0
                              ? 'bg-red-50/40'
                              : line.varianceQty > 0
                                ? 'bg-emerald-50/40'
                                : ''
                          }
                        >
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{line.ingredientName}</td>
                          <td className="py-2.5 px-3 tabular-nums text-slate-600">
                            {formatNumber(line.systemQty)} {line.unit}
                          </td>
                          <td className="py-2.5 px-3">
                            {activeSession.status === 'counting' ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  value={line.countedQty}
                                  onChange={(e) =>
                                    updateStocktakeCount(
                                      activeSession.id,
                                      line.ingredientId,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-24 h-8 px-2 text-xs font-bold bg-white border border-slate-300 rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                                />
                                <span className="text-[11px] text-slate-500">{line.unit}</span>
                              </div>
                            ) : (
                              <span className="font-bold tabular-nums">
                                {formatNumber(line.countedQty)} {line.unit}
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2.5 px-3 tabular-nums font-bold ${
                              line.varianceQty < 0
                                ? 'text-red-700'
                                : line.varianceQty > 0
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                            }`}
                          >
                            {line.varianceQty > 0 ? `+${formatNumber(line.varianceQty)}` : formatNumber(line.varianceQty)} {line.unit}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums text-slate-500">
                            {formatToman(line.unitCost)}
                          </td>
                          <td
                            className={`py-2.5 px-4 tabular-nums font-bold whitespace-nowrap ${
                              line.varianceValue < 0
                                ? 'text-red-700'
                                : line.varianceValue > 0
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                            }`}
                          >
                            {formatToman(line.varianceValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* New Session Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleStartSession} className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">شروع دوره انبارگردانی جدید</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">انتخاب انبار</label>
                <select
                  required
                  value={newForm.warehouseId}
                  onChange={(e) => setNewForm((f) => ({ ...f, warehouseId: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                >
                  {db.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">نام شمارش‌گر / سرپرست تیم</label>
                <input
                  required
                  value={newForm.countedBy}
                  onChange={(e) => setNewForm((f) => ({ ...f, countedBy: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">یادداشت دوره</label>
                <input
                  value={newForm.note}
                  onChange={(e) => setNewForm((f) => ({ ...f, note: e.target.value }))}
                  placeholder="مثال: شمارش پایان ماه"
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="h-9 px-4 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer">انصراف</button>
              <button type="submit" className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">ایجاد برگه شمارش</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
