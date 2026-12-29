import { ArrowLeft, Printer } from 'lucide-react';
import { useMemo } from 'react';
import { useRestaurant } from '../context/RestaurantContext';
import type { AppView } from '../types/restaurant';
import {
  formatMinutesAgo,
  formatNumber,
  formatToman,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
} from '../utils/format';

interface DashboardViewProps {
  onNavigate: (view: AppView) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { db, activeBranchId, openPrintPreview } = useRestaurant();

  const metrics = useMemo(() => {
    const activeOrders = db.orders.filter(
      (o) =>
        o.status !== 'cancelled' &&
        !o.isHidden &&
        (activeBranchId === 'all' || !o.branchId || o.branchId === activeBranchId)
    );
    const totalRevenue = activeOrders.reduce((s, o) => s + o.total, 0);
    const totalCost = activeOrders.reduce((s, o) => s + o.totalCost, 0);
    const grossProfit = Math.max(0, totalRevenue - totalCost);
    const marginPercent = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 100) : 0;
    const avgTicket = activeOrders.length > 0 ? Math.round(totalRevenue / activeOrders.length) : 0;
    const openKitchenTickets = db.tickets.filter(
      (t) => !t.isCustomerReceipt && t.status !== 'served'
    ).length;
    const lowStockItems = db.ingredients.filter((i) => i.stock <= i.minStock);
    const occupiedTables = db.tables.filter((t) => t.status === 'occupied').length;
    const reservedTables = db.tables.filter((t) => t.status === 'reserved').length;

    // Sales by category
    const itemCatMap = new Map(db.menuItems.map((m) => [m.id, m.categoryId]));
    const catTotals = new Map<string, number>();
    for (const o of activeOrders) {
      for (const it of o.items) {
        const catId = itemCatMap.get(it.menuItemId) || 'other';
        catTotals.set(catId, (catTotals.get(catId) || 0) + it.unitPrice * it.quantity);
      }
    }
    const categoryStats = db.categories
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        revenue: catTotals.get(cat.id) || 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);
    const maxCatRev = Math.max(1, ...categoryStats.map((c) => c.revenue));

    // Order source breakdown
    const sourceMap: Record<string, number> = { pos: 0, waiter_android: 0, kiosk: 0, digital_menu: 0 };
    for (const o of activeOrders) {
      sourceMap[o.source] = (sourceMap[o.source] || 0) + o.total;
    }

    // Top dishes
    const dishCounts = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of activeOrders) {
      for (const it of o.items) {
        const prev = dishCounts.get(it.menuItemId) || { name: it.name, qty: 0, revenue: 0 };
        dishCounts.set(it.menuItemId, {
          name: it.name,
          qty: prev.qty + it.quantity,
          revenue: prev.revenue + it.unitPrice * it.quantity,
        });
      }
    }
    const topDishes = Array.from(dishCounts.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return {
      orderCount: activeOrders.length,
      totalRevenue,
      grossProfit,
      marginPercent,
      avgTicket,
      openKitchenTickets,
      lowStockItems,
      occupiedTables,
      reservedTables,
      categoryStats,
      maxCatRev,
      sourceMap,
      topDishes,
    };
  }, [db, activeBranchId]);

  const handleOpenOrderTickets = (orderId: string) => {
    const tickets = db.tickets.filter((t) => t.orderId === orderId);
    if (tickets.length) openPrintPreview(tickets);
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">فروش ثبت‌شده</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {formatToman(metrics.totalRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {formatNumber(metrics.orderCount)} سفارش فعال · میانگین {formatToman(metrics.avgTicket)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">سود ناخالص (بر اساس فرمول)</div>
          <div className="text-2xl font-bold text-teal-800 tabular-nums mt-2">
            {formatToman(metrics.grossProfit)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            حاشیه سود تخمینی {formatNumber(metrics.marginPercent)}٪ از فروش
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">وضعیت سالن و آشپزخانه</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {formatNumber(metrics.occupiedTables)} <span className="text-sm font-medium text-slate-500">میز اشغال</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {formatNumber(metrics.reservedTables)} رزرو امروز · {formatNumber(metrics.openKitchenTickets)} فیش باز کانتر
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">هشدار موجودی انبار</div>
          <div
            className={`text-2xl font-bold tabular-nums mt-2 ${
              metrics.lowStockItems.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatNumber(metrics.lowStockItems.length)}{' '}
            <span className="text-sm font-medium text-slate-500">قلم رو به اتمام</span>
          </div>
          <button
            onClick={() => onNavigate('inventory')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 mt-1.5 inline-flex items-center gap-1 cursor-pointer"
          >
            بررسی انبار و تولید
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">فروش به تفکیک دسته‌بندی منو</h2>
              <p className="text-xs text-slate-500 mt-0.5">جمع ناخالص اقلام در سفارش‌های ثبت‌شده</p>
            </div>
            <button
              onClick={() => onNavigate('menu')}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              مدیریت منو
            </button>
          </div>
          <div className="space-y-4">
            {metrics.categoryStats.map((cat) => {
              const pct = Math.max(2, Math.round((cat.revenue / metrics.maxCatRev) * 100));
              return (
                <div key={cat.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{cat.name}</span>
                    <span className="tabular-nums text-slate-600">{formatToman(cat.revenue)}</span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full transition-all duration-300"
                      style={{ width: cat.revenue > 0 ? `${pct}%` : '0%' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">سهم کانال‌های سفارش‌گیری</h2>
            <p className="text-xs text-slate-500 mt-0.5">صندوق پوز، سفارشگیر اندروید، کیوسک و منوی دیجیتال</p>
            <div className="mt-5 divide-y divide-slate-100">
              {(['pos', 'waiter_android', 'kiosk', 'digital_menu'] as const).map((src) => {
                const amount = metrics.sourceMap[src] || 0;
                const share =
                  metrics.totalRevenue > 0 ? Math.round((amount / metrics.totalRevenue) * 100) : 0;
                return (
                  <div key={src} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">{ORDER_SOURCE_LABELS[src]}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        {formatNumber(share)}٪ از کل فروش
                      </div>
                    </div>
                    <div className="text-xs font-bold text-slate-900 tabular-nums">
                      {formatToman(amount)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 grid grid-cols-2 gap-2">
            <button
              onClick={() => onNavigate('pos')}
              className="py-2.5 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              ثبت سفارش در پوز
            </button>
            <button
              onClick={() => onNavigate('kiosk')}
              className="py-2.5 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              اجرای حالت کیوسک
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Orders + Low Stock & Top Dishes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">آخرین سفارش‌ها</h2>
              <p className="text-xs text-slate-500 mt-0.5">همگام با صندوق، کیوسک و صف چاپ کانترها</p>
            </div>
            <button
              onClick={() => onNavigate('kds')}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              نمایشگر آشپزخانه
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">شماره</th>
                  <th className="py-2.5 px-4">کانال و نوع</th>
                  <th className="py-2.5 px-4">مشتری / میز</th>
                  <th className="py-2.5 px-4">وضعیت</th>
                  <th className="py-2.5 px-4 text-left">مبلغ کل</th>
                  <th className="py-2.5 px-4 text-center">فیش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.orders
                  .filter(
                    (o) =>
                      !o.isHidden &&
                      (activeBranchId === 'all' || !o.branchId || o.branchId === activeBranchId)
                  )
                  .slice(0, 7)
                  .map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      #{order.orderNumber}
                      <div className="font-sans text-[11px] font-normal text-slate-400 mt-0.5">
                        {formatMinutesAgo(order.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {ORDER_TYPE_LABELS[order.type]}
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-slate-500">{ORDER_SOURCE_LABELS[order.source]}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {order.tableName ? `${order.tableName} · ` : ''}
                      {order.customerName || 'مشتری حضوری'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          order.status === 'completed'
                            ? 'text-emerald-700'
                            : order.status === 'ready'
                              ? 'text-teal-700'
                              : order.status === 'cancelled'
                                ? 'text-red-700'
                                : 'text-amber-700'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-left font-semibold tabular-nums text-slate-900">
                      {formatToman(order.total)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => handleOpenOrderTickets(order.id)}
                        title="مشاهده و چاپ فیش‌های این سفارش"
                        className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3">اقلام پرفروش</h2>
            {metrics.topDishes.length === 0 ? (
              <p className="text-xs text-slate-500">هنوز سفارشی ثبت نشده است.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {metrics.topDishes.map((dish, i) => (
                  <div key={i} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{dish.name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        {formatNumber(dish.qty)} عدد فروش
                      </div>
                    </div>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      {formatToman(dish.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">مواد نیازمند تأمین یا تولید</h2>
              <button
                onClick={() => onNavigate('inventory')}
                className="text-xs text-teal-700 hover:text-teal-900 cursor-pointer"
              >
                مشاهده همه
              </button>
            </div>
            {metrics.lowStockItems.length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium">موجودی تمام اقلام بالاتر از نقطه سفارش است.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {metrics.lowStockItems.slice(0, 4).map((ing) => (
                  <div key={ing.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{ing.name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        حداقل مجاز: {formatNumber(ing.minStock)} {ing.unit}
                      </div>
                    </div>
                    <span className="font-semibold text-amber-700 tabular-nums shrink-0">
                      {formatNumber(ing.stock)} {ing.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
