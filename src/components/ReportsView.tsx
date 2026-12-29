import { useMemo, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import {
  downloadCsv,
  formatNumber,
  formatToman,
  ORDER_SOURCE_LABELS,
  PAYMENT_METHOD_LABELS,
  todayIsoDate,
} from '../utils/format';

export function ReportsView() {
  const { db, activeBranchId } = useRestaurant();
  const [tab, setTab] = useState<'executive' | 'sales' | 'inventory' | 'tax_couriers'>('executive');
  const [includeHidden, setIncludeHidden] = useState(false);

  const filteredOrders = useMemo(
    () =>
      db.orders.filter((o) => {
        if (o.status === 'cancelled') return false;
        if (!includeHidden && o.isHidden) return false;
        if (activeBranchId !== 'all' && o.branchId && o.branchId !== activeBranchId) return false;
        return true;
      }),
    [db.orders, includeHidden, activeBranchId]
  );

  const filteredJEs = useMemo(
    () =>
      db.journalEntries.filter((je) => {
        if (!includeHidden && je.isHidden) return false;
        if (activeBranchId !== 'all' && je.branchId && je.branchId !== activeBranchId) return false;
        return true;
      }),
    [db.journalEntries, includeHidden, activeBranchId]
  );

  const filteredTaxInvoices = useMemo(
    () =>
      db.taxInvoices.filter((inv) => {
        if (inv.status === 'cancelled') return false;
        if (!includeHidden && inv.isHidden) return false;
        if (activeBranchId !== 'all' && inv.branchId && inv.branchId !== activeBranchId) return false;
        return true;
      }),
    [db.taxInvoices, includeHidden, activeBranchId]
  );

  // Account totals for P&L and Balance Sheet
  const accountTotals = useMemo(() => {
    const map = new Map<string, { debit: number; credit: number }>();
    for (const je of filteredJEs) {
      for (const l of je.lines) {
        const cur = map.get(l.accountCode) || { debit: 0, credit: 0 };
        cur.debit += Number(l.debit) || 0;
        cur.credit += Number(l.credit) || 0;
        map.set(l.accountCode, cur);
      }
    }
    return map;
  }, [filteredJEs]);

  const sumCodeNet = (code: string, side: 'debit' | 'credit') => {
    const t = accountTotals.get(code) || { debit: 0, credit: 0 };
    return side === 'debit' ? t.debit - t.credit : t.credit - t.debit;
  };

  const netSales = sumCodeNet('401', 'credit') + sumCodeNet('402', 'credit') + sumCodeNet('403', 'credit') - sumCodeNet('499', 'debit');
  const cogs = sumCodeNet('501', 'debit');
  const grossProfit = netSales - cogs;
  const opEx = db.accounts
    .filter((a) => a.type === 'expense' && a.code !== '501' && a.level !== 'group')
    .reduce((s, a) => s + sumCodeNet(a.code, 'debit'), 0);
  const netProfit = grossProfit - opEx;
  const grossMarginPct = netSales > 0 ? Math.round((grossProfit / netSales) * 100) : 0;

  const totalAssets = db.accounts
    .filter((a) => a.type === 'asset' && a.level !== 'group' && a.level !== 'general')
    .reduce((s, a) => s + sumCodeNet(a.code, 'debit'), 0);
  const totalLiabilities = db.accounts
    .filter((a) => a.type === 'liability' && a.level !== 'group' && a.level !== 'general')
    .reduce((s, a) => s + sumCodeNet(a.code, 'credit'), 0);
  const totalEquity = totalAssets - totalLiabilities;

  // Sales breakdowns
  const topDishes = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number; cost: number }>();
    for (const o of filteredOrders) {
      for (const it of o.items) {
        const cur = map.get(it.name) || { name: it.name, qty: 0, revenue: 0, cost: 0 };
        cur.qty += it.quantity;
        cur.revenue += it.unitPrice * it.quantity;
        cur.cost += it.unitCost * it.quantity;
        map.set(it.name, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
  }, [filteredOrders]);

  const byChannel = useMemo(() => {
    const map = new Map<string, { label: string; count: number; total: number }>();
    for (const o of filteredOrders) {
      const label = ORDER_SOURCE_LABELS[o.source];
      const cur = map.get(o.source) || { label, count: 0, total: 0 };
      cur.count += 1;
      cur.total += o.total;
      map.set(o.source, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredOrders]);

  const byPayment = useMemo(() => {
    const map = new Map<string, { label: string; count: number; total: number }>();
    for (const o of filteredOrders) {
      const label = PAYMENT_METHOD_LABELS[o.paymentMethod];
      const cur = map.get(o.paymentMethod) || { label, count: 0, total: 0 };
      cur.count += 1;
      cur.total += o.total;
      map.set(o.paymentMethod, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredOrders]);

  const byBranch = useMemo(() => {
    return db.branches.map((b) => {
      const orders = filteredOrders.filter((o) => (o.branchId || db.branches[0]?.id) === b.id);
      return {
        name: b.name,
        count: orders.length,
        total: orders.reduce((s, o) => s + o.total, 0),
      };
    });
  }, [db.branches, filteredOrders]);

  const inventoryValue = db.ingredients.reduce((s, i) => s + i.stock * i.unitCost, 0);
  const wasteTotal = db.stockMovements
    .filter((m) => m.type === 'waste')
    .reduce((s, m) => s + Math.abs(m.quantityChange) * m.unitCost, 0);
  const lowStockItems = db.ingredients.filter((i) => i.stock <= i.minStock);

  const outputVat = filteredTaxInvoices.reduce((s, i) => s + i.vatAmount, 0);
  const inputVat = db.taxPurchases.reduce((s, p) => s + p.vatAmount, 0);
  const netVat = outputVat - inputVat;

  const courierStats = useMemo(() => {
    return db.couriers.map((c) => {
      const delivered = filteredOrders.filter((o) => o.courierId === c.id);
      return {
        name: c.name,
        count: delivered.length,
        fees: delivered.reduce((s, o) => s + (o.deliveryFee || 0), 0),
        cod: delivered.filter((o) => o.paymentStatus === 'cod').reduce((s, o) => s + o.total, 0),
      };
    });
  }, [db.couriers, filteredOrders]);

  const exportExecutiveCsv = () => {
    downloadCsv(
      `executive-report-${todayIsoDate()}.csv`,
      ['شاخص', 'مقدار (تومان / تعداد)'],
      [
        ['تعداد سفارشات فعال', filteredOrders.length],
        ['فروش خالص', netSales],
        ['بهای تمام‌شده', cogs],
        ['سود ناخالص', grossProfit],
        ['هزینه‌های عملیاتی', opEx],
        ['سود خالص', netProfit],
        ['ارزش موجودی انبار', inventoryValue],
        ['ارزش ضایعات', wasteTotal],
        ['خالص مالیات ارزش افزوده', netVat],
      ]
    );
  };

  const maxDishRev = Math.max(1, ...topDishes.map((d) => d.revenue));
  const maxChannelRev = Math.max(1, ...byChannel.map((c) => c.total));
  const totalHiddenAny =
    db.journalEntries.filter((x) => x.isHidden).length +
    db.orders.filter((x) => x.isHidden).length +
    db.taxInvoices.filter((x) => x.isHidden).length;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {([
            ['executive', 'مدیریتی، سود و زیان و ترازنامه'],
            ['sales', 'تحلیل فروش، کانال و شعب'],
            ['inventory', 'ارزش انبار و ضایعات'],
            ['tax_couriers', 'مالیات مودیان و پیک‌ها'],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                tab === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-medium text-slate-600 inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-9 px-3 cursor-pointer">
            <input
              type="checkbox"
              checked={includeHidden}
              onChange={(e) => setIncludeHidden(e.target.checked)}
              className="accent-teal-700"
            />
            شامل اسناد مخفی ({formatNumber(totalHiddenAny)})
          </label>
          <button
            onClick={exportExecutiveCsv}
            className="h-9 px-3 text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            خروجی CSV
          </button>
          <button
            onClick={() => window.print()}
            className="h-9 px-3.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            چاپ گزارش
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">فروش خالص دوره</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">{formatToman(netSales)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">{formatNumber(filteredOrders.length)} سفارش مؤثر</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">سود ناخالص و حاشیه</div>
          <div className="text-xl font-bold text-teal-800 tabular-nums mt-2">{formatToman(grossProfit)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">حاشیه سود ناخالص: {formatNumber(grossMarginPct)}٪</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">سود / (زیان) خالص</div>
          <div className={`text-xl font-bold tabular-nums mt-2 ${netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {formatToman(netProfit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">هزینه‌های عملیاتی: {formatToman(opEx)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">خالص دارایی‌ها (حقوق مالکانه)</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">{formatToman(totalEquity)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">موجودی انبار: {formatToman(inventoryValue)}</div>
        </div>
      </div>

      {/* Tab 1: Executive P&L + Balance Sheet */}
      {tab === 'executive' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-700" />
              خلاصه صورت سود و زیان
            </h3>
            <div className="flex justify-between"><span>فروش خالص</span><strong className="tabular-nums">{formatToman(netSales)}</strong></div>
            <div className="flex justify-between text-amber-800"><span>بهای تمام‌شده (COGS)</span><strong className="tabular-nums">-{formatToman(cogs)}</strong></div>
            <div className="flex justify-between pt-2 border-t border-slate-100 text-teal-800 font-bold"><span>سود ناخالص</span><span className="tabular-nums">{formatToman(grossProfit)}</span></div>
            <div className="flex justify-between text-slate-600"><span>هزینه‌های عملیاتی</span><strong className="tabular-nums">-{formatToman(opEx)}</strong></div>
            <div className="flex justify-between pt-2.5 border-t-2 border-slate-900 font-extrabold text-sm">
              <span>سود خالص</span>
              <span className={`tabular-nums ${netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatToman(netProfit)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">خلاصه ترازنامه (وضعیت مالی)</h3>
            <div className="flex justify-between"><span>مجموع دارایی‌ها</span><strong className="tabular-nums text-slate-900">{formatToman(totalAssets)}</strong></div>
            <div className="flex justify-between"><span>مجموع بدهی‌ها</span><strong className="tabular-nums text-amber-700">{formatToman(totalLiabilities)}</strong></div>
            <div className="flex justify-between pt-2.5 border-t-2 border-slate-900 font-extrabold text-sm">
              <span>حقوق صاحبان سهام (دارایی − بدهی)</span>
              <span className="tabular-nums text-teal-800">{formatToman(totalEquity)}</span>
            </div>
            {/* Inline SVG Ratio Bar */}
            <div className="pt-3">
              <div className="text-[11px] text-slate-500 mb-1.5">ترکیب تأمین مالی دارایی‌ها</div>
              <svg viewBox="0 0 300 18" className="w-full h-4 rounded-full overflow-hidden bg-slate-100">
                <rect
                  x="0"
                  y="0"
                  width={totalAssets > 0 ? Math.max(0, Math.min(300, (Math.max(0, totalLiabilities) / totalAssets) * 300)) : 0}
                  height="18"
                  fill="#d97706"
                />
                <rect
                  x={totalAssets > 0 ? Math.max(0, Math.min(300, (Math.max(0, totalLiabilities) / totalAssets) * 300)) : 0}
                  y="0"
                  width={totalAssets > 0 ? Math.max(0, Math.min(300, (Math.max(0, totalEquity) / totalAssets) * 300)) : 300}
                  height="18"
                  fill="#0f766e"
                />
              </svg>
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>بدهی‌ها</span>
                <span>حقوق مالکانه</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Sales Breakdown */}
      {tab === 'sales' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">پرفروش‌ترین غذاها و حاشیه سود</h3>
            <div className="space-y-2.5 text-xs">
              {topDishes.map((d) => {
                const margin = d.revenue > 0 ? Math.round(((d.revenue - d.cost) / d.revenue) * 100) : 0;
                const w = Math.round((d.revenue / maxDishRev) * 100);
                return (
                  <div key={d.name} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-800">{d.name} <span className="text-slate-400 font-normal">({formatNumber(d.qty)} پرس)</span></span>
                      <span className="tabular-nums font-bold">{formatToman(d.revenue)} · سود {formatNumber(margin)}٪</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-teal-700 rounded-full" style={{ width: `${w}%` }} />
                    </div>
                  </div>
                );
              })}
              {topDishes.length === 0 && <div className="text-center py-6 text-slate-400">سفارشی ثبت نشده است.</div>}
            </div>
          </div>

          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">فروش بر اساس کانال سفارش</h3>
              {byChannel.map((c) => (
                <div key={c.label} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold">{c.label} ({formatNumber(c.count)})</span>
                    <span className="tabular-nums font-bold">{formatToman(c.total)}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-800 rounded-full" style={{ width: `${Math.round((c.total / maxChannelRev) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <h4 className="font-bold text-slate-900">تفکیک روش پرداخت</h4>
                {byPayment.map((p) => (
                  <div key={p.label} className="flex justify-between">
                    <span className="text-slate-600">{p.label}</span>
                    <strong className="tabular-nums">{formatToman(p.total)}</strong>
                  </div>
                ))}
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <h4 className="font-bold text-slate-900">فروش به تفکیک شعبه</h4>
                {byBranch.map((b) => (
                  <div key={b.name} className="flex justify-between">
                    <span className="text-slate-600">{b.name}</span>
                    <strong className="tabular-nums">{formatToman(b.total)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Inventory & Waste */}
      {tab === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">خلاصه ارزش ریالی انبار و ضایعات</h3>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>ارزش کل موجودی فعلی انبار</span><strong className="tabular-nums">{formatToman(inventoryValue)}</strong></div>
            <div className="flex justify-between py-2 border-b border-slate-100 text-red-700"><span>مجموع ارزش ضایعات ثبت‌شده</span><strong className="tabular-nums">{formatToman(wasteTotal)}</strong></div>
            <div className="flex justify-between py-2"><span>اقلام نزدیک یا زیر نقطه سفارش</span><strong className="tabular-nums text-amber-700">{formatNumber(lowStockItems.length)} قلم</strong></div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900 mb-2">اقلام نیازمند تأمین فوری</h3>
            {lowStockItems.length === 0 ? (
              <div className="text-emerald-700 font-semibold py-4 text-center">موجودی تمام اقلام در سطح ایمن است.</div>
            ) : (
              lowStockItems.map((i) => (
                <div key={i.id} className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="font-semibold text-slate-800">{i.name}</span>
                  <span className="tabular-nums text-red-700">موجودی: {formatNumber(i.stock)} / حداقل: {formatNumber(i.minStock)} {i.unit}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Tax & Couriers */}
      {tab === 'tax_couriers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">خلاصه مالیات بر ارزش افزوده (سامانه مودیان)</h3>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>مالیات فروش (مؤثر)</span><strong className="tabular-nums">{formatToman(outputVat)}</strong></div>
            <div className="flex justify-between py-2 border-b border-slate-100 text-emerald-700"><span>اعتبار مالیاتی خرید</span><strong className="tabular-nums">-{formatToman(inputVat)}</strong></div>
            <div className="flex justify-between py-2 font-extrabold text-sm"><span>خالص قابل پرداخت</span><span className="tabular-nums text-amber-700">{formatToman(Math.max(0, netVat))}</span></div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900 mb-2">عملکرد پیک‌ها و دلیوری</h3>
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2">نام پیک</th>
                  <th className="py-2 text-center">سفارش</th>
                  <th className="py-2 text-left">کرایه</th>
                  <th className="py-2 text-left">وصولی در محل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courierStats.map((c) => (
                  <tr key={c.name}>
                    <td className="py-2 font-semibold">{c.name}</td>
                    <td className="py-2 text-center tabular-nums">{formatNumber(c.count)}</td>
                    <td className="py-2 text-left tabular-nums">{formatToman(c.fees)}</td>
                    <td className="py-2 text-left tabular-nums font-bold">{formatToman(c.cod)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
