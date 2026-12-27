import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { TableZone } from '../types/restaurant';
import {
  formatNumber,
  formatToman,
  RESERVATION_STATUS_LABELS,
  TABLE_STATUS_LABELS,
  todayIsoDate,
} from '../utils/format';

interface ReservationsViewProps {
  onOpenTableInPos: (tableId: string) => void;
}

const ZONES: TableZone[] = ['سالن اصلی', 'تراس و فضای باز', 'اتاق VIP'];

export function ReservationsView({ onOpenTableInPos }: ReservationsViewProps) {
  const {
    db,
    settleTable,
    upsertReservation,
    updateReservationStatus,
    seatReservationToTable,
  } = useRestaurant();

  const [zoneFilter, setZoneFilter] = useState<'all' | TableZone>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [partySize, setPartySize] = useState(2);
  const [date, setDate] = useState(todayIsoDate());
  const [time, setTime] = useState('20:30');
  const [tableId, setTableId] = useState(db.tables[0]?.id || '');
  const [deposit, setDeposit] = useState('');
  const [notes, setNotes] = useState('');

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
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {visibleTables.map((table) => {
          const activeOrder = table.currentOrderId
            ? db.orders.find((o) => o.id === table.currentOrderId)
            : undefined;
          const activeRes = table.currentReservationId
            ? db.reservations.find((r) => r.id === table.currentReservationId)
            : undefined;

          return (
            <div
              key={table.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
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

              <div className="text-xs text-slate-600 min-h-[28px]">
                {activeOrder ? (
                  <div className="tabular-nums">
                    سفارش #{activeOrder.orderNumber} · {formatToman(activeOrder.total)}
                  </div>
                ) : activeRes ? (
                  <div>
                    رزرو {activeRes.guestName} · ساعت {activeRes.time}
                  </div>
                ) : (
                  <span className="text-slate-400">آماده پذیرش مهمان</span>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => onOpenTableInPos(table.id)}
                  className="flex-1 h-9 text-[11px] font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  باز کردن در پوز
                </button>
                {table.status === 'occupied' && (
                  <button
                    onClick={() => settleTable(table.id)}
                    className="h-9 px-3 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer"
                  >
                    تسویه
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
