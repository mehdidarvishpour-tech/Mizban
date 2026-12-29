import { useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Minus,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type {
  Courier,
  CourierVehicleType,
  Order,
  OrderPaymentStatus,
  OrderStatus,
  OrderType,
  TreasuryPaymentMethod,
} from '../types/restaurant';
import {
  COURIER_STATUS_LABELS,
  formatDateTime,
  formatNumber,
  formatToman,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
  TREASURY_METHOD_LABELS,
} from '../utils/format';

type DispatchTab = 'tracking' | 'couriers';

interface AmendDraftLine {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stationId: string;
  selectedModifiers: { groupTitle: string; optionName: string; priceDelta: number }[];
  note: string;
}

const LIFECYCLE_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'pending', label: 'دریافت' },
  { status: 'preparing', label: 'آماده‌سازی' },
  { status: 'ready', label: 'آماده' },
  { status: 'out_for_delivery', label: 'ارسال پیک' },
  { status: 'delivered', label: 'تحویل' },
  { status: 'completed', label: 'تسویه' },
];

export function CouriersDispatchView() {
  const {
    db,
    updateOrderStatus,
    markOrderPaid,
    assignOrderCourier,
    updateOrderCourierStatus,
    upsertCourier,
    toggleCourier,
    deleteCourier,
    settleCourier,
    amendOrder,
    openPrintPreview,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<DispatchTab>('tracking');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | OrderType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Assign Courier Modal
  const [assignTarget, setAssignTarget] = useState<Order | null>(null);
  const [assignCourierId, setAssignCourierId] = useState('');
  const [assignFee, setAssignFee] = useState('');
  const [assignAddress, setAssignAddress] = useState('');
  const [assignPayStatus, setAssignPayStatus] = useState<OrderPaymentStatus>('cod');
  const [assignEta, setAssignEta] = useState('');

  // Amend Order Modal
  const [amendTarget, setAmendTarget] = useState<Order | null>(null);
  const [amendLines, setAmendLines] = useState<AmendDraftLine[]>([]);
  const [amendAddItemId, setAmendAddItemId] = useState('');
  const [amendReason, setAmendReason] = useState('');
  const [amendNote, setAmendNote] = useState('');
  const [amendFee, setAmendFee] = useState('');

  // Courier CRUD Modal
  const [courierModalOpen, setCourierModalOpen] = useState(false);
  const [editCourierId, setEditCourierId] = useState<string | undefined>(undefined);
  const [curName, setCurName] = useState('');
  const [curPhone, setCurPhone] = useState('');
  const [curVehicle, setCurVehicle] = useState<CourierVehicleType>('موتور');
  const [curPlate, setCurPlate] = useState('');
  const [curDefaultFee, setCurDefaultFee] = useState('45000');
  const [curNotes, setCurNotes] = useState('');

  // Settlement Modal
  const [settleCourierObj, setSettleCourierObj] = useState<Courier | null>(null);
  const [selectedSettleOrderIds, setSelectedSettleOrderIds] = useState<string[]>([]);
  const [settleAccountCode, setSettleAccountCode] = useState('101');
  const [settleMethod, setSettleMethod] = useState<TreasuryPaymentMethod>('cash');
  const [settleNote, setSettleNote] = useState('');

  const filteredOrders = useMemo(() => {
    return db.orders.filter((o) => {
      if (typeFilter !== 'all' && o.type !== typeFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          (o.customerName || '').toLowerCase().includes(q) ||
          (o.customerPhone || '').includes(q) ||
          (o.courierName || '').toLowerCase().includes(q) ||
          (o.deliveryAddress || '').toLowerCase().includes(q) ||
          (o.tableName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.orders, typeFilter, statusFilter, search]);

  const kpis = useMemo(() => {
    const activeCount = db.orders.filter((o) =>
      ['pending', 'preparing', 'ready'].includes(o.status)
    ).length;
    const onWayCount = db.orders.filter((o) => o.status === 'out_for_delivery').length;
    const unsettledOrders = db.orders.filter(
      (o) => o.type === 'delivery' && o.courierId && !o.courierSettled && o.status !== 'cancelled'
    );
    const unsettledCodTotal = unsettledOrders.reduce(
      (s, o) => (o.paymentStatus === 'cod' ? s + o.total : s),
      0
    );
    const unsettledFeesTotal = unsettledOrders.reduce((s, o) => s + (o.deliveryFee || 0), 0);
    return { activeCount, onWayCount, unsettledCount: unsettledOrders.length, unsettledCodTotal, unsettledFeesTotal };
  }, [db.orders]);

  const stepIndexOf = (order: Order) => {
    if (order.status === 'cancelled') return -1;
    const idx = LIFECYCLE_STEPS.findIndex((s) => s.status === order.status);
    return idx >= 0 ? idx : 0;
  };

  const nextStepForOrder = (order: Order): { label: string; status: OrderStatus } | null => {
    if (order.status === 'pending') return { label: 'شروع آماده‌سازی', status: 'preparing' };
    if (order.status === 'preparing') return { label: 'آماده تحویل', status: 'ready' };
    if (order.status === 'ready') {
      return order.type === 'delivery'
        ? { label: 'تحویل به پیک', status: 'out_for_delivery' }
        : { label: 'تحویل و تسویه', status: 'completed' };
    }
    if (order.status === 'out_for_delivery') return { label: 'تحویل به مشتری', status: 'delivered' };
    if (order.status === 'delivered') return { label: 'تکمیل و تسویه', status: 'completed' };
    return null;
  };

  const openAssignModal = (order: Order) => {
    setAssignTarget(order);
    const defaultCur = order.courierId || db.couriers.find((c) => c.active)?.id || '';
    const curObj = db.couriers.find((c) => c.id === defaultCur);
    setAssignCourierId(defaultCur);
    setAssignFee(String(order.deliveryFee ?? curObj?.defaultFee ?? 45000));
    setAssignAddress(order.deliveryAddress || '');
    setAssignPayStatus(order.paymentStatus || 'cod');
    setAssignEta(order.estimatedDeliveryTime || '');
  };

  const handleSaveAssign = () => {
    if (!assignTarget || !assignCourierId) {
      notify('لطفاً یک پیک انتخاب کنید.', 'warning');
      return;
    }
    assignOrderCourier(
      assignTarget.id,
      assignCourierId,
      Number(assignFee) || 0,
      assignAddress,
      assignPayStatus,
      assignEta
    );
    setAssignTarget(null);
  };

  const openAmendModal = (order: Order) => {
    setAmendTarget(order);
    setAmendLines(
      order.items.map((it) => ({
        menuItemId: it.menuItemId,
        name: it.name,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        stationId: it.stationId,
        selectedModifiers: it.selectedModifiers,
        note: it.note || '',
      }))
    );
    setAmendAddItemId(db.menuItems.find((m) => m.available)?.id || '');
    setAmendReason('');
    setAmendNote(order.note || '');
    setAmendFee(String(order.deliveryFee || 0));
  };

  const handleAddAmendItem = () => {
    const mi = db.menuItems.find((m) => m.id === amendAddItemId);
    if (!mi) return;
    setAmendLines((prev) => [
      ...prev,
      {
        menuItemId: mi.id,
        name: mi.name,
        unitPrice: mi.price,
        quantity: 1,
        stationId: mi.stationId,
        selectedModifiers: [],
        note: '',
      },
    ]);
  };

  const handleSubmitAmend = () => {
    if (!amendTarget) return;
    if (amendLines.length === 0) {
      notify('فاکتور اصلاحی باید حداقل یک قلم غذا داشته باشد؛ برای حذف کامل از درخواست ابطال استفاده کنید.', 'warning');
      return;
    }
    if (!amendReason.trim()) {
      notify('ثبت علت اصلاح فاکتور جهت درج روی فیش آشپزخانه الزامی است.', 'warning');
      return;
    }
    amendOrder({
      orderId: amendTarget.id,
      items: amendLines.map((l) => ({
        ...l,
        note: l.note.trim() || undefined,
      })),
      note: amendNote.trim() || undefined,
      deliveryFee: amendTarget.type === 'delivery' ? Number(amendFee) || 0 : undefined,
      reason: amendReason.trim(),
    });
    setAmendTarget(null);
  };

  const handlePrintOrderTickets = (order: Order) => {
    const tickets = db.tickets.filter((t) => t.orderId === order.id);
    if (tickets.length === 0) {
      notify('فیشی برای این سفارش یافت نشد.', 'warning');
      return;
    }
    openPrintPreview(tickets);
  };

  const openNewCourier = () => {
    setEditCourierId(undefined);
    setCurName('');
    setCurPhone('');
    setCurVehicle('موتور');
    setCurPlate('');
    setCurDefaultFee('45000');
    setCurNotes('');
    setCourierModalOpen(true);
  };

  const openEditCourier = (c: Courier) => {
    setEditCourierId(c.id);
    setCurName(c.name);
    setCurPhone(c.phone);
    setCurVehicle(c.vehicleType);
    setCurPlate(c.plateNumber || '');
    setCurDefaultFee(String(c.defaultFee));
    setCurNotes(c.notes || '');
    setCourierModalOpen(true);
  };

  const handleSaveCourier = () => {
    if (!curName.trim() || !curPhone.trim()) return;
    upsertCourier({
      id: editCourierId,
      name: curName.trim(),
      phone: curPhone.trim(),
      vehicleType: curVehicle,
      plateNumber: curPlate.trim() || undefined,
      defaultFee: Math.max(0, Number(curDefaultFee) || 0),
      active: true,
      notes: curNotes.trim() || undefined,
    });
    setCourierModalOpen(false);
  };

  const openSettleModal = (courier: Courier) => {
    const unsettled = db.orders.filter(
      (o) => o.courierId === courier.id && !o.courierSettled && o.status !== 'cancelled'
    );
    setSettleCourierObj(courier);
    setSelectedSettleOrderIds(unsettled.map((o) => o.id));
    setSettleAccountCode('101');
    setSettleMethod('cash');
    setSettleNote('');
  };

  const settlePreview = useMemo(() => {
    if (!settleCourierObj) return { orders: [], cod: 0, fees: 0, net: 0, direction: 'even' as const };
    const orders = db.orders.filter(
      (o) =>
        o.courierId === settleCourierObj.id &&
        !o.courierSettled &&
        o.status !== 'cancelled' &&
        selectedSettleOrderIds.includes(o.id)
    );
    const cod = orders.reduce((s, o) => (o.paymentStatus === 'cod' ? s + o.total : s), 0);
    const fees = orders.reduce((s, o) => s + (o.deliveryFee || settleCourierObj.defaultFee), 0);
    const diff = cod - fees;
    return {
      orders,
      cod,
      fees,
      net: Math.abs(diff),
      direction:
        diff > 0
          ? ('courier_pays_restaurant' as const)
          : diff < 0
            ? ('restaurant_pays_courier' as const)
            : ('even' as const),
    };
  }, [db.orders, settleCourierObj, selectedSettleOrderIds]);

  const handleConfirmSettle = () => {
    if (!settleCourierObj || selectedSettleOrderIds.length === 0) return;
    settleCourier({
      courierId: settleCourierObj.id,
      orderIds: selectedSettleOrderIds,
      accountCode: settleAccountCode,
      method: settleMethod,
      note: settleNote,
    });
    setSettleCourierObj(null);
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">سفارشات در صف پخت و آماده‌سازی</div>
          <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
            {formatNumber(kpis.activeCount)} سفارش
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">در مسیر ارسال با پیک</div>
          <div className="text-xl font-extrabold text-teal-800 tabular-nums mt-1">
            {formatNumber(kpis.onWayCount)} سفارش
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">
            فاکتورهای تسویه‌نشده پیک ({formatNumber(kpis.unsettledCount)} سفارش)
          </div>
          <div className="text-xl font-extrabold text-amber-700 tabular-nums mt-1">
            {formatToman(kpis.unsettledCodTotal)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">جمع کرایه ارسال تسویه‌نشده</div>
          <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
            {formatToman(kpis.unsettledFeesTotal)}
          </div>
        </div>
      </div>

      {/* Tabs & Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            onClick={() => setTab('tracking')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
              tab === 'tracking' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            پیگیری همه سفارشات ({formatNumber(db.orders.length)})
          </button>
          <button
            onClick={() => setTab('couriers')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
              tab === 'couriers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Bike className="w-3.5 h-3.5" />
            مدیریت پیک و تسویه حساب ({formatNumber(db.couriers.length)})
          </button>
        </div>

        {tab === 'couriers' && (
          <button
            onClick={openNewCourier}
            className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            تعریف پیک جدید
          </button>
        )}
      </div>

      {/* TAB 1: FULL ORDER LIFECYCLE TRACKING */}
      {tab === 'tracking' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی شماره فاکتور، مشتری، پیک..."
                className="w-full h-10 pr-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | OrderType)}
              className="h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">همه انواع سفارش</option>
              <option value="delivery">ارسال با پیک</option>
              <option value="dine_in">سالن</option>
              <option value="takeaway">بیرون‌بر</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
              className="h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">همه وضعیت‌ها</option>
              {Object.entries(ORDER_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {filteredOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
                سفارشی با این فیلتر یافت نشد.
              </div>
            ) : (
              filteredOrders.map((order) => {
                const curIdx = stepIndexOf(order);
                const next = nextStepForOrder(order);
                const expanded = expandedOrderId === order.id;
                const visibleSteps =
                  order.type === 'delivery'
                    ? LIFECYCLE_STEPS
                    : LIFECYCLE_STEPS.filter((s) => s.status !== 'out_for_delivery' && s.status !== 'delivered');
                const activeStepIdx =
                  order.status === 'cancelled'
                    ? -1
                    : visibleSteps.findIndex((s) => s.status === order.status);

                return (
                  <div
                    key={order.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-extrabold text-slate-900">
                              #{order.orderNumber}
                            </span>
                            {(order.revisionNumber || 1) > 1 && (
                              <span className="text-[11px] font-bold text-amber-800">
                                اصلاحی نسخه {formatNumber(order.revisionNumber || 1)}
                              </span>
                            )}
                            <span className="text-slate-300">·</span>
                            <span className="text-xs font-semibold text-slate-700">
                              {ORDER_TYPE_LABELS[order.type]}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-xs text-slate-500">
                              {ORDER_SOURCE_LABELS[order.source]}
                            </span>
                            {order.tableName && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-xs font-semibold text-slate-700">{order.tableName}</span>
                              </>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-semibold text-slate-900">{order.customerName || 'مهمان'}</span>
                            {order.customerPhone && (
                              <span className="font-mono text-[11px] text-slate-500" dir="ltr">
                                {order.customerPhone}
                              </span>
                            )}
                            {order.deliveryAddress && (
                              <span className="text-[11px] text-slate-500 truncate max-w-md">
                                · نشانی: {order.deliveryAddress}
                              </span>
                            )}
                          </div>
                          {order.type === 'delivery' && (
                            <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2 pt-0.5">
                              <span className="font-semibold text-teal-800">
                                پیک: {order.courierName || 'تخصیص نیافته'}
                              </span>
                              {order.courierStatus && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span>{COURIER_STATUS_LABELS[order.courierStatus]}</span>
                                </>
                              )}
                              <span className="text-slate-300">·</span>
                              <span className="tabular-nums">
                                کرایه ارسال: {formatToman(order.deliveryFee || 0)}
                              </span>
                              {order.courierSettled && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-emerald-700 font-bold">تسویه پیک انجام شد</span>
                                </>
                              )}
                              {order.estimatedDeliveryTime && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="tabular-nums text-slate-700">
                                    تحویل تخمینی: {order.estimatedDeliveryTime}
                                  </span>
                                </>
                              )}
                              {order.pickedUpAt && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="tabular-nums text-slate-500">
                                    خروج پیک: {formatDateTime(order.pickedUpAt)}
                                  </span>
                                </>
                              )}
                              {order.deliveredAt && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="tabular-nums text-emerald-700">
                                    تحویل: {formatDateTime(order.deliveredAt)}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="text-left space-y-1">
                          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatToman(order.total)}
                          </div>
                          <div className="text-[11px] font-semibold flex items-center justify-end gap-1.5">
                            <span
                              className={
                                order.status === 'cancelled'
                                  ? 'text-red-700'
                                  : order.status === 'completed'
                                    ? 'text-emerald-700'
                                    : 'text-teal-700'
                              }
                            >
                              {ORDER_STATUS_LABELS[order.status]}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span
                              className={
                                order.paymentStatus === 'paid'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }
                            >
                              {PAYMENT_STATUS_LABELS[order.paymentStatus || 'paid']}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            ثبت: {formatDateTime(order.createdAt)}
                            {order.settledAt ? ` · تسویه: ${formatDateTime(order.settledAt)}` : ''}
                          </div>
                          {order.sqlDocNumber ? (
                            <div className="text-[10px] font-mono text-emerald-700 font-bold">
                              {order.sqlDocNumber}
                            </div>
                          ) : order.syncStatus === 'queued_offline' ? (
                            <div className="text-[10px] text-amber-700 font-semibold">
                              در انتظار شماره سند SQL
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Visual Lifecycle Progress Bar */}
                      {curIdx >= 0 && (
                        <div className="flex items-center gap-1 pt-1">
                          {visibleSteps.map((st, i) => {
                            const done = i <= activeStepIdx;
                            return (
                              <div key={st.status} className="flex-1 flex flex-col gap-1">
                                <div
                                  className={`h-1.5 rounded-full transition-colors ${
                                    done ? 'bg-teal-700' : 'bg-slate-200'
                                  }`}
                                />
                                <span
                                  className={`text-[10px] truncate ${
                                    i === activeStepIdx
                                      ? 'font-bold text-teal-800'
                                      : done
                                        ? 'text-slate-600'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Actions Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {next && order.status !== 'cancelled' && (
                            <button
                              onClick={() => updateOrderStatus(order.id, next.status)}
                              className="h-8 px-3 text-[11px] font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {next.label}
                            </button>
                          )}
                          {order.status !== 'cancelled' && (
                            <button
                              onClick={() => openAssignModal(order)}
                              className="h-8 px-3 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Bike className="w-3.5 h-3.5" />
                              {order.courierName ? 'تغییر پیک / کرایه' : 'تخصیص پیک'}
                            </button>
                          )}
                          {order.type === 'delivery' && order.courierId && order.status !== 'cancelled' && (
                            <select
                              value={order.courierStatus || 'assigned'}
                              onChange={(e) =>
                                updateOrderCourierStatus(
                                  order.id,
                                  e.target.value as NonNullable<Order['courierStatus']>
                                )
                              }
                              className="h-8 px-2 text-[11px] bg-white border border-slate-200 rounded-lg"
                            >
                              <option value="assigned">تخصیص به پیک</option>
                              <option value="picked_up">تحویل پیک شد</option>
                              <option value="delivered">تحویل به مشتری</option>
                              <option value="returned">برگشتی</option>
                            </select>
                          )}
                          {order.paymentStatus !== 'paid' && order.status !== 'cancelled' && (
                            <button
                              onClick={() => markOrderPaid(order.id, order.paymentMethod)}
                              className="h-8 px-3 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              ثبت تسویه فاکتور
                            </button>
                          )}
                          {order.status !== 'cancelled' && (
                            <button
                              onClick={() => openAmendModal(order)}
                              className="h-8 px-3 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              فاکتور اصلاحی
                            </button>
                          )}
                          <button
                            onClick={() => handlePrintOrderTickets(order)}
                            className="h-8 px-2.5 text-[11px] font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            فیش‌ها
                          </button>
                        </div>

                        <button
                          onClick={() => setExpandedOrderId(expanded ? null : order.id)}
                          className="h-8 px-2.5 text-[11px] font-semibold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                        >
                          اقلام و تاریخچه
                          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Details: Items + Timestamped Lifecycle History */}
                    {expanded && (
                      <div className="bg-slate-50 border-t border-slate-200 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div>
                          <div className="font-bold text-slate-800 mb-2">اقلام سفارش</div>
                          <div className="divide-y divide-slate-200/70 bg-white border border-slate-200 rounded-lg px-3">
                            {order.items.map((it) => (
                              <div key={it.lineId} className="py-2 flex items-start justify-between gap-2">
                                <div>
                                  <span className="font-semibold text-slate-900">
                                    {formatNumber(it.quantity)}× {it.name}
                                  </span>
                                  {it.note && (
                                    <div className="text-[11px] text-amber-700">یادداشت: {it.note}</div>
                                  )}
                                </div>
                                <span className="tabular-nums text-slate-700">
                                  {formatToman(it.unitPrice * it.quantity)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="font-bold text-slate-800 mb-2">تاریخچه زمانی مراحل سفارش</div>
                          <div className="space-y-2 bg-white border border-slate-200 rounded-lg p-3">
                            {(order.statusHistory || []).length === 0 ? (
                              <div className="text-slate-400">تاریخچه‌ای ثبت نشده است.</div>
                            ) : (
                              (order.statusHistory || []).map((h, i) => (
                                <div key={i} className="flex items-start justify-between gap-2 text-[11px]">
                                  <div>
                                    <span className="font-bold text-slate-900">
                                      {ORDER_STATUS_LABELS[h.status]}
                                    </span>
                                    <span className="text-slate-400 mx-1">·</span>
                                    <span className="text-slate-600">{h.by}</span>
                                    {h.note && <div className="text-slate-500 mt-0.5">{h.note}</div>}
                                  </div>
                                  <span className="tabular-nums text-slate-400 whitespace-nowrap">
                                    {formatDateTime(h.at)}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COURIERS & SETTLEMENT */}
      {tab === 'couriers' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {db.couriers.map((courier) => {
              const unsettled = db.orders.filter(
                (o) => o.courierId === courier.id && !o.courierSettled && o.status !== 'cancelled'
              );
              const codTotal = unsettled.reduce(
                (s, o) => (o.paymentStatus === 'cod' ? s + o.total : s),
                0
              );
              const feesTotal = unsettled.reduce(
                (s, o) => s + (o.deliveryFee || courier.defaultFee),
                0
              );
              const net = codTotal - feesTotal;

              return (
                <div
                  key={courier.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                    courier.active ? 'border-slate-200' : 'border-slate-200 opacity-65'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{courier.name}</h3>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono" dir="ltr">{courier.phone}</span>
                          <span className="mx-1.5">·</span>
                          <span>{courier.vehicleType}</span>
                          {courier.plateNumber && <span> ({courier.plateNumber})</span>}
                        </div>
                      </div>
                      <button
                        onClick={() => toggleCourier(courier.id)}
                        className={`text-[11px] font-bold cursor-pointer ${
                          courier.active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {courier.active ? 'فعال' : 'غیرفعال'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 bg-slate-50 border border-slate-100 rounded-lg p-3 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-500">سفارشات تسویه‌نشده</div>
                        <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                          {formatNumber(unsettled.length)} سفارش
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">کرایه پیش‌فرض</div>
                        <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                          {formatToman(courier.defaultFee)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">وصولی در محل (COD)</div>
                        <div className="font-bold text-amber-700 tabular-nums mt-0.5">
                          {formatToman(codTotal)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">جمع کرایه ارسال</div>
                        <div className="font-bold text-teal-800 tabular-nums mt-0.5">
                          {formatToman(feesTotal)}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs flex items-center justify-between pt-1">
                      <span className="text-slate-600">
                        {net > 0
                          ? 'مبلغ قابل دریافت از پیک:'
                          : net < 0
                            ? 'مبلغ قابل پرداخت به پیک:'
                            : 'مانده تسویه:'}
                      </span>
                      <span
                        className={`font-extrabold tabular-nums ${
                          net > 0 ? 'text-emerald-700' : net < 0 ? 'text-red-700' : 'text-slate-500'
                        }`}
                      >
                        {formatToman(Math.abs(net))}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => openSettleModal(courier)}
                      disabled={unsettled.length === 0}
                      className="flex-1 h-9 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      تسویه حساب
                    </button>
                    <button
                      onClick={() => openEditCourier(courier)}
                      className="h-9 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
                      title="ویرایش"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteCourier(courier.id)}
                      className="h-9 px-3 bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-700 rounded-lg cursor-pointer"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Settlement History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 text-xs font-bold text-slate-800">
              سوابق تسویه حساب با پیک‌ها
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 font-medium">
                    <th className="py-3 px-4">شماره سند</th>
                    <th className="py-3 px-4">نام پیک</th>
                    <th className="py-3 px-4">سفارشات</th>
                    <th className="py-3 px-4">مبلغ فاکتور وصولی</th>
                    <th className="py-3 px-4">جمع کرایه ارسال</th>
                    <th className="py-3 px-4">خالص تسویه</th>
                    <th className="py-3 px-4">روش / زمان</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.courierSettlements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        هنوز تسویه‌ای با پیک ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    db.courierSettlements.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{st.settlementNumber}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{st.courierName}</td>
                        <td className="py-3 px-4 tabular-nums text-slate-600">
                          {formatNumber(st.orderCount)} ({st.orderNumbers.map((n) => `#${n}`).join('، ')})
                        </td>
                        <td className="py-3 px-4 tabular-nums">{formatToman(st.collectedInvoiceTotal)}</td>
                        <td className="py-3 px-4 tabular-nums">{formatToman(st.totalDeliveryFees)}</td>
                        <td className="py-3 px-4 tabular-nums font-bold">
                          <span
                            className={
                              st.direction === 'courier_pays_restaurant'
                                ? 'text-emerald-700'
                                : st.direction === 'restaurant_pays_courier'
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }
                          >
                            {formatToman(st.netAmount)}{' '}
                            <span className="font-normal text-[10px]">
                              (
                              {st.direction === 'courier_pays_restaurant'
                                ? 'دریافت از پیک'
                                : st.direction === 'restaurant_pays_courier'
                                  ? 'پرداخت به پیک'
                                  : 'سر‌به‌سر'}
                              )
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {TREASURY_METHOD_LABELS[st.method]} · {formatDateTime(st.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ASSIGN COURIER MODAL */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md border border-slate-200 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                تخصیص پیک و کرایه ارسال — سفارش #{assignTarget.orderNumber}
              </h3>
              <button onClick={() => setAssignTarget(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">انتخاب پیک</label>
                <select
                  value={assignCourierId}
                  onChange={(e) => {
                    setAssignCourierId(e.target.value);
                    const c = db.couriers.find((x) => x.id === e.target.value);
                    if (c) setAssignFee(String(c.defaultFee));
                  }}
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">انتخاب کنید...</option>
                  {db.couriers
                    .filter((c) => c.active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.vehicleType} (کرایه پیش‌فرض {formatToman(c.defaultFee)})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">هزینه ارسال (تومان)</label>
                  <input
                    type="number"
                    min={0}
                    value={assignFee}
                    onChange={(e) => setAssignFee(e.target.value)}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">وضعیت پرداخت</label>
                  <select
                    value={assignPayStatus}
                    onChange={(e) => setAssignPayStatus(e.target.value as OrderPaymentStatus)}
                    className="w-full h-10 px-2.5 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="cod">پرداخت در محل (وصول توسط پیک)</option>
                    <option value="paid">قبلاً پرداخت شده</option>
                    <option value="unpaid">نسیه / تسویه‌نشده</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ساعت تحویل تخمینی</label>
                <input
                  type="time"
                  value={assignEta}
                  onChange={(e) => setAssignEta(e.target.value)}
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">نشانی تحویل</label>
                <textarea
                  rows={2}
                  value={assignAddress}
                  onChange={(e) => setAssignAddress(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg"
                  placeholder="آدرس دقیق مشتری..."
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSaveAssign}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره و تخصیص پیک
              </button>
              <button
                onClick={() => setAssignTarget(null)}
                className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AMEND ORDER MODAL (Creates clearly marked Kitchen & Receipt Amendment Tickets) */}
      {amendTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  صدور فاکتور اصلاحی — سفارش #{amendTarget.orderNumber} (نسخه بعدی:{' '}
                  {formatNumber((amendTarget.revisionNumber || 1) + 1)})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  تغییرات دقیق (اضافه‌شده، حذف‌شده، تغییر تعداد و یادداشت) در فیش چاپ مجدد آشپزخانه و سایر کانترها مشخص می‌شود.
                </p>
              </div>
              <button onClick={() => setAmendTarget(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Current Items Editor */}
              <div className="space-y-2">
                {amendLines.map((line, idx) => (
                  <div
                    key={idx}
                    className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">{line.name}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatToman(line.unitPrice)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            setAmendLines((prev) =>
                              prev
                                .map((l, i) => (i === idx ? { ...l, quantity: l.quantity - 1 } : l))
                                .filter((l) => l.quantity > 0)
                            )
                          }
                          className="w-8 h-8 bg-white border border-slate-200 rounded-lg flex items-center justify-center cursor-pointer"
                        >
                          {line.quantity === 1 ? (
                            <Trash2 className="w-3.5 h-3.5 text-red-600" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="w-6 text-center font-bold tabular-nums">
                          {formatNumber(line.quantity)}
                        </span>
                        <button
                          onClick={() =>
                            setAmendLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l))
                            )
                          }
                          className="w-8 h-8 bg-white border border-slate-200 rounded-lg flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={line.note}
                      onChange={(e) =>
                        setAmendLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, note: e.target.value } : l))
                        )
                      }
                      placeholder="یادداشت پخت برای آشپزخانه (مثلاً کم‌نمک، بدون سس)..."
                      className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>

              {/* Add Item Row */}
              <div className="flex gap-2">
                <select
                  value={amendAddItemId}
                  onChange={(e) => setAmendAddItemId(e.target.value)}
                  className="flex-1 h-9 px-3 border border-slate-200 rounded-lg bg-white"
                >
                  {db.menuItems
                    .filter((m) => m.available)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} — {formatToman(m.price)}
                      </option>
                    ))}
                </select>
                <button
                  onClick={handleAddAmendItem}
                  className="h-9 px-4 font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن قلم
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-amber-900 mb-1">
                    علت اصلاح فاکتور (روی فیش آشپزخانه چاپ می‌شود) *
                  </label>
                  <input
                    type="text"
                    value={amendReason}
                    onChange={(e) => setAmendReason(e.target.value)}
                    placeholder="مثلاً تماس مشتری برای اضافه کردن یک پرس کوبیده و تغییر یادداشت"
                    className="w-full h-10 px-3 border border-amber-300 bg-amber-50/40 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">توضیحات کلی سفارش</label>
                  <input
                    type="text"
                    value={amendNote}
                    onChange={(e) => setAmendNote(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  />
                </div>
                {amendTarget.type === 'delivery' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">هزینه ارسال (تومان)</label>
                    <input
                      type="number"
                      min={0}
                      value={amendFee}
                      onChange={(e) => setAmendFee(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex gap-2">
              <button
                onClick={handleSubmitAmend}
                className="flex-1 h-10 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                ثبت اصلاحیه و چاپ فیش متمایز کانترها
              </button>
              <button
                onClick={() => setAmendTarget(null)}
                className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COURIER ADD/EDIT MODAL */}
      {courierModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-sm border border-slate-200 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              {editCourierId ? 'ویرایش مشخصات پیک' : 'تعریف پیک جدید'}
            </h3>
            <input
              type="text"
              value={curName}
              onChange={(e) => setCurName(e.target.value)}
              placeholder="نام و نام خانوادگی پیک"
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <input
              type="tel"
              dir="ltr"
              value={curPhone}
              onChange={(e) => setCurPhone(e.target.value)}
              placeholder="0912..."
              className="w-full h-10 px-3 text-right border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={curVehicle}
                onChange={(e) => setCurVehicle(e.target.value as CourierVehicleType)}
                className="h-10 px-2.5 border border-slate-200 rounded-lg bg-white"
              >
                <option value="موتور">موتور</option>
                <option value="خودرو">خودرو</option>
                <option value="دوچرخه">دوچرخه</option>
                <option value="پیک اینترنتی">پیک اینترنتی</option>
              </select>
              <input
                type="text"
                value={curPlate}
                onChange={(e) => setCurPlate(e.target.value)}
                placeholder="پلاک (اختیاری)"
                className="h-10 px-3 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">کرایه پیش‌فرض هر ارسال (تومان)</label>
              <input
                type="number"
                min={0}
                value={curDefaultFee}
                onChange={(e) => setCurDefaultFee(e.target.value)}
                className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <input
              type="text"
              value={curNotes}
              onChange={(e) => setCurNotes(e.target.value)}
              placeholder="یادداشت یا محدوده فعالیت..."
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <div className="flex gap-2 pt-1">
              <button
                onClick={handleSaveCourier}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره پیک
              </button>
              <button
                onClick={() => setCourierModalOpen(false)}
                className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COURIER SETTLEMENT MODAL */}
      {settleCourierObj && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  تسویه حساب با پیک — {settleCourierObj.name}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  جمع مبالغ فاکتور وصولی با کرایه ارسال سفارشات محاسبه و سند حسابداری دوطرفه خودکار ثبت می‌شود.
                </p>
              </div>
              <button onClick={() => setSettleCourierObj(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {db.orders
                  .filter(
                    (o) =>
                      o.courierId === settleCourierObj.id &&
                      !o.courierSettled &&
                      o.status !== 'cancelled'
                  )
                  .map((o) => {
                    const checked = selectedSettleOrderIds.includes(o.id);
                    return (
                      <label
                        key={o.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedSettleOrderIds((prev) =>
                                e.target.checked
                                  ? [...prev, o.id]
                                  : prev.filter((id) => id !== o.id)
                              )
                            }
                            className="accent-teal-700 w-4 h-4"
                          />
                          <div>
                            <div className="font-bold text-slate-900">
                              #{o.orderNumber} · {o.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {PAYMENT_STATUS_LABELS[o.paymentStatus || 'cod']} · کرایه:{' '}
                              {formatToman(o.deliveryFee || settleCourierObj.defaultFee)}
                            </div>
                          </div>
                        </div>
                        <div className="text-left font-bold tabular-nums text-slate-900">
                          {o.paymentStatus === 'cod' ? formatToman(o.total) : '۰ تومان (پرداخت‌شده)'}
                        </div>
                      </label>
                    );
                  })}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">جمع فاکتورهای وصول‌شده در محل (بدهکاری پیک):</span>
                  <span className="font-bold tabular-nums">{formatToman(settlePreview.cod)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">جمع کرایه ارسال (بستانکاری پیک):</span>
                  <span className="font-bold tabular-nums text-teal-800">
                    -{formatToman(settlePreview.fees)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-extrabold">
                  <span>
                    {settlePreview.direction === 'courier_pays_restaurant'
                      ? 'خالص دریافتی رستوران از پیک:'
                      : settlePreview.direction === 'restaurant_pays_courier'
                        ? 'خالص پرداختی رستوران به پیک:'
                        : 'تسویه سر‌به‌سر:'}
                  </span>
                  <span
                    className={`tabular-nums ${
                      settlePreview.direction === 'courier_pays_restaurant'
                        ? 'text-emerald-700'
                        : settlePreview.direction === 'restaurant_pays_courier'
                          ? 'text-red-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {formatToman(settlePreview.net)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">حساب صندوق / بانک</label>
                  <select
                    value={settleAccountCode}
                    onChange={(e) => setSettleAccountCode(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="101">101 · صندوق نقدی رستوران</option>
                    <option value="102">102 · بانک و کارتخوان پوز</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">روش تسویه</label>
                  <select
                    value={settleMethod}
                    onChange={(e) => setSettleMethod(e.target.value as TreasuryPaymentMethod)}
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
                  >
                    {Object.entries(TREASURY_METHOD_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                placeholder="یادداشت یا کد رهگیری تسویه..."
                className="w-full h-9 px-3 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex gap-2">
              <button
                onClick={handleConfirmSettle}
                disabled={selectedSettleOrderIds.length === 0}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
              >
                ثبت تسویه و صدور سند حسابداری
              </button>
              <button
                onClick={() => setSettleCourierObj(null)}
                className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
