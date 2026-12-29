import { useEffect, useState } from 'react';
import { Clock, Edit3, Minus, Music, Plus, Trash2, Wallet, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { DiningTable, Order, PaymentMethod, TableZone } from '../types/restaurant';
import {
  calculateTableOvertimeFee,
  formatDurationMinutes,
  formatNumber,
  formatToman,
  RESERVATION_STATUS_LABELS,
  TABLE_STATUS_LABELS,
  todayIsoDate,
} from '../utils/format';

interface ReservationsViewProps {
  onOpenTableInPos: (tableId: string) => void;
}

interface TableAmendLine {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stationId: string;
  selectedModifiers: { groupTitle: string; optionName: string; priceDelta: number }[];
  note: string;
}

const ZONES: TableZone[] = ['سالن اصلی', 'تراس و فضای باز', 'اتاق VIP'];

export function ReservationsView({ onOpenTableInPos }: ReservationsViewProps) {
  const {
    db,
    settleTableWithCharges,
    amendOrder,
    openPrintPreview,
    upsertReservation,
    updateReservationStatus,
    seatReservationToTable,
    notify,
  } = useRestaurant();

  const [zoneFilter, setZoneFilter] = useState<'all' | TableZone>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [modalOpen, setModalOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [partySize, setPartySize] = useState(2);
  const [date, setDate] = useState(todayIsoDate());
  const [time, setTime] = useState('20:30');
  const [tableId, setTableId] = useState(db.tables[0]?.id || '');
  const [deposit, setDeposit] = useState('');
  const [notes, setNotes] = useState('');

  // Settle-by-Table Modal State
  const [settleTarget, setSettleTarget] = useState<{ table: DiningTable; order?: Order } | null>(null);
  const [settlePaymentMethod, setSettlePaymentMethod] = useState<PaymentMethod>('card_pos');
  const [settleOvertimeFee, setSettleOvertimeFee] = useState('0');
  const [settleOvertimeMinutes, setSettleOvertimeMinutes] = useState(0);
  const [settleLiveMusicOn, setSettleLiveMusicOn] = useState(false);
  const [settleLiveMusicGuests, setSettleLiveMusicGuests] = useState(2);
  const [settleServicePercent, setSettleServicePercent] = useState(String(db.settings.serviceChargePercent));
  const [settleNote, setSettleNote] = useState('');

  // Direct Table Invoice Amendment Modal State
  const [amendTarget, setAmendTarget] = useState<{ table: DiningTable; order: Order } | null>(null);
  const [amendLines, setAmendLines] = useState<TableAmendLine[]>([]);
  const [amendAddItemId, setAmendAddItemId] = useState('');
  const [amendReason, setAmendReason] = useState('');

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const visibleTables = db.tables.filter((t) => zoneFilter === 'all' || t.zone === zoneFilter);

  const handleSaveReservation = () => {
    if (!guestName.trim() || !guestPhone.trim() || !tableId) return;
    upsertReservation({
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      partySize: Math.max(1, partySize),
      date,
      time,
      tableId,
      status: 'confirmed',
      deposit: Math.max(0, Number(deposit) || 0),
      notes: notes.trim() || undefined,
    });
    setGuestName('');
    setGuestPhone('');
    setPartySize(2);
    setDeposit('');
    setNotes('');
    setModalOpen(false);
  };

  const handleSeat = (resId: string) => {
    const tblId = seatReservationToTable(resId);
    if (tblId) onOpenTableInPos(tblId);
  };

  const openSettleModal = (table: DiningTable, order?: Order) => {
    const seatedAt = table.occupiedAt || order?.tableSeatedAt || order?.createdAt;
    const overtime = calculateTableOvertimeFee(seatedAt, db.settings.tableOccupancySettings, Date.now());
    setSettleTarget({ table, order });
    setSettlePaymentMethod(order?.paymentMethod || 'card_pos');
    setSettleOvertimeMinutes(overtime.overtimeMinutes);
    setSettleOvertimeFee(String(order?.overtimeFee ?? overtime.fee));
    setSettleLiveMusicOn(Boolean((order?.liveMusicGuests || 0) > 0 || db.settings.liveMusicSettings?.applyDefaultInDineIn));
    setSettleLiveMusicGuests(order?.liveMusicGuests || table.capacity || 2);
    setSettleServicePercent(String(order?.serviceChargeOverridePercent ?? db.settings.serviceChargePercent));
    setSettleNote('');
  };

  const handleConfirmSettle = () => {
    if (!settleTarget) return;
    const musicUnit = db.settings.liveMusicSettings?.feePerPerson || 0;
    const liveMusicFee = settleLiveMusicOn && db.settings.liveMusicSettings?.enabled
      ? Math.max(0, settleLiveMusicGuests) * musicUnit
      : 0;
    settleTableWithCharges({
      tableId: settleTarget.table.id,
      paymentMethod: settlePaymentMethod,
      overtimeMinutes: settleOvertimeMinutes,
      overtimeFee: Math.max(0, Number(settleOvertimeFee) || 0),
      liveMusicGuests: settleLiveMusicOn ? Math.max(0, settleLiveMusicGuests) : 0,
      liveMusicFee,
      serviceChargePercent: Math.max(0, Number(settleServicePercent) || 0),
      note: settleNote.trim() || undefined,
    });
    setSettleTarget(null);
  };

  const openAmendModal = (table: DiningTable, order: Order) => {
    setAmendTarget({ table, order });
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
  };

  const handleSubmitAmend = () => {
    if (!amendTarget) return;
    if (amendLines.length === 0) {
      notify('حداقل یک قلم باید در فاکتور باقی بماند.', 'warning');
      return;
    }
    if (!amendReason.trim()) {
      notify('لطفاً علت اصلاح فاکتور را برای کانترها وارد کنید.', 'warning');
      return;
    }
    const tickets = amendOrder({
      orderId: amendTarget.order.id,
      items: amendLines.map((l) => ({ ...l, note: l.note.trim() || undefined })),
      reason: amendReason.trim(),
    });
    if (tickets.length > 0) openPrintPreview(tickets);
    setAmendTarget(null);
  };

  const settleCalc = (() => {
    if (!settleTarget?.order) return null;
    const o = settleTarget.order;
    const netFood = Math.max(0, o.subtotal - o.discount - o.loyaltyRedeemedAmount);
    const service = Math.round((netFood * Math.max(0, Number(settleServicePercent) || 0)) / 100);
    const overtime = Math.max(0, Number(settleOvertimeFee) || 0);
    const musicUnit = db.settings.liveMusicSettings?.feePerPerson || 0;
    const liveMusic = settleLiveMusicOn && db.settings.liveMusicSettings?.enabled
      ? Math.max(0, settleLiveMusicGuests) * musicUnit
      : 0;
    const finalTotal = netFood + service + overtime + liveMusic + o.tax;
    return { netFood, service, overtime, liveMusic, tax: o.tax, finalTotal };
  })();

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(['all', ...ZONES] as const).map((z) => (
            <button
              key={z}
              onClick={() => setZoneFilter(z)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                zoneFilter === z ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {z === 'all' ? 'همه فضاهای سالن' : z}
            </button>
          ))}
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          ثبت رزرو جدید
        </button>
      </div>

      {/* Floor Plan Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {visibleTables.map((table) => {
          const activeOrder = table.currentOrderId
            ? db.orders.find((o) => o.id === table.currentOrderId)
            : undefined;
          const activeRes = table.currentReservationId
            ? db.reservations.find((r) => r.id === table.currentReservationId)
            : undefined;
          const seatedAt = table.occupiedAt || activeOrder?.tableSeatedAt || activeOrder?.createdAt;
          const overtime = table.status === 'occupied'
            ? calculateTableOvertimeFee(seatedAt, db.settings.tableOccupancySettings, nowMs)
            : null;

          return (
            <div
              key={table.id}
              className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                table.status === 'occupied' && overtime && overtime.fee > 0
                  ? 'border-amber-300'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">{table.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {table.zone} · {formatNumber(table.capacity)} نفره
                  </div>
                </div>
                <span
                  className={`text-xs font-bold ${
                    table.status === 'available'
                      ? 'text-emerald-700'
                      : table.status === 'occupied'
                        ? 'text-amber-700'
                        : 'text-teal-700'
                  }`}
                >
                  {TABLE_STATUS_LABELS[table.status]}
                </span>
              </div>

              <div className="text-xs text-slate-600 space-y-1.5 min-h-[44px]">
                {activeOrder ? (
                  <>
                    <div className="tabular-nums font-semibold text-slate-800">
                      سفارش #{activeOrder.orderNumber} · {formatToman(activeOrder.total)}
                    </div>
                    {overtime && (
                      <div
                        className={`text-[11px] flex items-center justify-between gap-1 ${
                          overtime.fee > 0 ? 'text-amber-800 font-bold' : 'text-slate-500'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDurationMinutes(overtime.elapsedMinutes)}
                        </span>
                        {overtime.fee > 0 && (
                          <span className="tabular-nums">+{formatToman(overtime.fee)}</span>
                        )}
                      </div>
                    )}
                  </>
                ) : activeRes ? (
                  <div>
                    رزرو {activeRes.guestName} · ساعت {activeRes.time}
                  </div>
                ) : (
                  <span className="text-slate-400">آماده پذیرش مهمان</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                <button
                  onClick={() => onOpenTableInPos(table.id)}
                  className="flex-1 h-9 text-[11px] font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap px-2"
                >
                  سفارش / پوز
                </button>
                {table.status === 'occupied' && activeOrder && (
                  <button
                    onClick={() => openAmendModal(table, activeOrder)}
                    title="ویرایش فاکتور و ارسال اصلاحیه به کانترها"
                    className="h-9 px-2.5 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg cursor-pointer inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    اصلاح
                  </button>
                )}
                {table.status === 'occupied' && (
                  <button
                    onClick={() => openSettleModal(table, activeOrder)}
                    className="h-9 px-2.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer inline-flex items-center gap-1"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    تسویه میز
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Reservations List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">فهرست رزرواسیون</h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {formatNumber(db.reservations.length)} مورد ثبت‌شده
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                <th className="py-3 px-4">کد / مهمان</th>
                <th className="py-3 px-4">میز و ظرفیت</th>
                <th className="py-3 px-4">تاریخ و ساعت</th>
                <th className="py-3 px-4">بیعانه</th>
                <th className="py-3 px-4">وضعیت</th>
                <th className="py-3 px-4 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.reservations.map((res) => (
                <tr key={res.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900">
                      {res.guestName} <span className="font-mono text-[11px] text-slate-400">({res.code})</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                      {res.guestPhone}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    {res.tableName} · {formatNumber(res.partySize)} نفر
                  </td>
                  <td className="py-3 px-4 tabular-nums text-slate-700">
                    {res.date} · ساعت {res.time}
                  </td>
                  <td className="py-3 px-4 tabular-nums text-slate-700">
                    {res.deposit > 0 ? formatToman(res.deposit) : '—'}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold ${
                        res.status === 'confirmed'
                          ? 'text-teal-700'
                          : res.status === 'seated'
                            ? 'text-emerald-700'
                            : res.status === 'cancelled' || res.status === 'no_show'
                              ? 'text-red-700'
                              : 'text-amber-700'
                      }`}
                    >
                      {RESERVATION_STATUS_LABELS[res.status]}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-center gap-1.5">
                      {(res.status === 'pending' || res.status === 'confirmed') && (
                        <>
                          <button
                            onClick={() => handleSeat(res.id)}
                            className="h-8 px-3 text-[11px] font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                          >
                            پذیرش روی میز
                          </button>
                          <button
                            onClick={() => updateReservationStatus(res.id, 'cancelled')}
                            className="h-8 px-2.5 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                          >
                            لغو
                          </button>
                        </>
                      )}
                      {res.status === 'pending' && (
                        <button
                          onClick={() => updateReservationStatus(res.id, 'confirmed')}
                          className="h-8 px-2.5 text-[11px] font-medium text-teal-800 bg-teal-50 rounded-md cursor-pointer"
                        >
                          تأیید
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Settle Table Modal (Overtime + Live Music + Service Charge) */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md border border-slate-200 overflow-hidden text-xs">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">تسویه نهایی {settleTarget.table.name}</h3>
                {settleTarget.order && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    سفارش #{settleTarget.order.orderNumber} · {settleTarget.order.customerName}
                  </div>
                )}
              </div>
              <button onClick={() => setSettleTarget(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              {settleTarget.order && settleCalc && (
                <>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-600">خالص اقلام غذا و نوشیدنی</span>
                      <span className="tabular-nums font-semibold">{formatToman(settleCalc.netFood)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">مالیات بر ارزش افزوده</span>
                      <span className="tabular-nums">{formatToman(settleCalc.tax)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        هزینه مازاد اشغال ({formatNumber(settleOvertimeMinutes)} دقیقه)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={settleOvertimeFee}
                        onChange={(e) => setSettleOvertimeFee(e.target.value)}
                        className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">درصد حق سرویس</label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={settleServicePercent}
                        onChange={(e) => setSettleServicePercent(e.target.value)}
                        className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                      />
                    </div>
                  </div>

                  {db.settings.liveMusicSettings?.enabled && (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settleLiveMusicOn}
                          onChange={(e) => setSettleLiveMusicOn(e.target.checked)}
                          className="accent-teal-700 w-4 h-4"
                        />
                        <Music className="w-3.5 h-3.5 text-teal-700" />
                        {db.settings.liveMusicSettings.title}
                      </label>
                      {settleLiveMusicOn && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">تعداد نفر:</span>
                          <input
                            type="number"
                            min={1}
                            value={settleLiveMusicGuests}
                            onChange={(e) => setSettleLiveMusicGuests(Math.max(1, Number(e.target.value) || 1))}
                            className="w-14 h-8 text-center bg-white border border-slate-200 rounded tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm font-extrabold text-slate-900">
                    <span>مبلغ نهایی قابل دریافت</span>
                    <span className="tabular-nums text-teal-800">{formatToman(settleCalc.finalTotal)}</span>
                  </div>
                </>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">روش پرداخت</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    ['card_pos', 'کارتخوان پوز'],
                    ['cash', 'نقدی'],
                    ['mixed', 'ترکیبی'],
                  ] as [PaymentMethod, string][]).map(([pm, label]) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setSettlePaymentMethod(pm)}
                      className={`h-9 rounded-lg font-semibold border cursor-pointer ${
                        settlePaymentMethod === pm
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                placeholder="توضیحات تسویه (اختیاری)..."
                className="w-full h-9 px-3 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={handleConfirmSettle}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت تسویه نهایی و آزادسازی میز
              </button>
              <button
                onClick={() => setSettleTarget(null)}
                className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct Table Invoice Amendment Modal */}
      {amendTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-lg border border-slate-200 overflow-hidden text-xs">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  اصلاح فاکتور {amendTarget.table.name} (#{amendTarget.order.orderNumber})
                </h3>
                <div className="text-[11px] text-amber-700 mt-0.5">
                  تغییرات به‌صورت فیش اصلاحی مشخص به کانترها و آشپزخانه ارسال می‌شود.
                </div>
              </div>
              <button onClick={() => setAmendTarget(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[60vh] overflow-y-auto">
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {amendLines.map((l, idx) => (
                  <div key={`${l.menuItemId}-${idx}`} className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{l.name}</span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() =>
                            setAmendLines((prev) =>
                              prev
                                .map((row, i) => (i === idx ? { ...row, quantity: row.quantity - 1 } : row))
                                .filter((row) => row.quantity > 0)
                            )
                          }
                          className="w-7 h-7 bg-slate-100 rounded flex items-center justify-center cursor-pointer"
                        >
                          {l.quantity === 1 ? <Trash2 className="w-3.5 h-3.5 text-red-600" /> : <Minus className="w-3 h-3" />}
                        </button>
                        <span className="w-6 text-center font-bold tabular-nums">{formatNumber(l.quantity)}</span>
                        <button
                          onClick={() =>
                            setAmendLines((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, quantity: row.quantity + 1 } : row))
                            )
                          }
                          className="w-7 h-7 bg-slate-100 rounded flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={l.note}
                      onChange={(e) =>
                        setAmendLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, note: e.target.value } : row))
                        )
                      }
                      placeholder="شرح غذا برای کانتر (مثلاً بدون پیاز، کم‌نمک)..."
                      className="w-full h-8 px-2.5 bg-slate-50 border border-slate-200 rounded text-[11px]"
                    />
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <select
                  value={amendAddItemId}
                  onChange={(e) => setAmendAddItemId(e.target.value)}
                  className="flex-1 h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
                >
                  {db.menuItems.filter((m) => m.available).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {formatToman(m.price)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => {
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
                  }}
                  className="h-9 px-3 font-bold text-white bg-slate-900 rounded-lg cursor-pointer"
                >
                  افزودن قلم
                </button>
              </div>

              <input
                type="text"
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="علت اصلاح فاکتور (الزامی برای نمایش در فیش آشپزخانه)..."
                className="w-full h-10 px-3 border border-amber-300 bg-amber-50/40 rounded-lg"
              />
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={handleSubmitAmend}
                className="flex-1 h-10 font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
              >
                ثبت اصلاحیه و چاپ فیش کانترها
              </button>
              <button
                onClick={() => setAmendTarget(null)}
                className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Reservation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ثبت رزرو میز جدید</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="نام و نام خانوادگی مهمان"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg"
              />
              <input
                type="tel"
                dir="ltr"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="شماره تماس (0912...)"
                className="w-full h-10 px-3 text-right border border-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">تاریخ</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">ساعت</label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">تعداد نفرات</label>
                  <input
                    type="number"
                    min={1}
                    value={partySize}
                    onChange={(e) => setPartySize(Number(e.target.value))}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">بیعانه (تومان)</label>
                  <input
                    type="number"
                    min={0}
                    value={deposit}
                    onChange={(e) => setDeposit(e.target.value)}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <select
                value={tableId}
                onChange={(e) => setTableId(e.target.value)}
                className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
              >
                {db.tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.zone} ({formatNumber(t.capacity)} نفره)
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مناسبت یا درخواست ویژه مهمان..."
                className="w-full p-3 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={handleSaveReservation}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت نهایی رزرو
              </button>
              <button
                onClick={() => setModalOpen(false)}
                className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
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
