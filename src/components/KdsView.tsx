import { useMemo, useState } from 'react';
import { Check, Printer, RotateCcw } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { TicketStatus } from '../types/restaurant';
import {
  AMENDMENT_TYPE_LABELS,
  formatMinutesAgo,
  formatNumber,
  ORDER_SOURCE_LABELS,
  ORDER_TYPE_LABELS,
  TICKET_STATUS_LABELS,
} from '../utils/format';

export function KdsView() {
  const { db, updateTicketStatus, reprintTicket, openPrintPreview } = useRestaurant();
  const [stationFilter, setStationFilter] = useState<string>('all');
  const [showServed, setShowServed] = useState(false);

  const prepStations = useMemo(
    () => db.stations.filter((s) => s.role !== 'cashier'),
    [db.stations]
  );

  const tickets = useMemo(() => {
    return db.tickets.filter((t) => {
      if (t.isCustomerReceipt) return false;
      if (!showServed && t.status === 'served') return false;
      if (stationFilter !== 'all' && t.stationId !== stationFilter) return false;
      return true;
    });
  }, [db.tickets, stationFilter, showServed]);

  const nextAction = (status: TicketStatus): { label: string; next: TicketStatus } | null => {
    if (status === 'queued' || status === 'printing' || status === 'printed') {
      return { label: 'شروع آماده‌سازی', next: 'preparing' };
    }
    if (status === 'preparing') {
      return { label: 'آماده تحویل', next: 'ready' };
    }
    if (status === 'ready') {
      return { label: 'تحویل داده شد', next: 'served' };
    }
    return null;
  };

  return (
    <div className="space-y-5">
      {/* Station Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setStationFilter('all')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              stationFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            همه کانترها
          </button>
          {prepStations.map((st) => {
            const count = db.tickets.filter(
              (t) => !t.isCustomerReceipt && t.stationId === st.id && t.status !== 'served'
            ).length;
            return (
              <button
                key={st.id}
                onClick={() => setStationFilter(st.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  stationFilter === st.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {st.name} ({formatNumber(count)})
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showServed}
            onChange={(e) => setShowServed(e.target.checked)}
            className="w-4 h-4 accent-teal-700"
          />
          نمایش فیش‌های تحویل‌شده
        </label>
      </div>

      {/* Tickets Grid */}
      {tickets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm font-semibold text-slate-700">فیش بازی در صف این کانتر وجود ندارد.</p>
          <p className="text-xs text-slate-500 mt-1">
            با ثبت سفارش جدید در پوز یا کیوسک، فیش هر بخش به صورت خودکار اینجا ظاهر می‌شود.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {tickets.map((ticket) => {
            const action = nextAction(ticket.status);
            return (
              <div
                key={ticket.id}
                className={`bg-white border rounded-xl overflow-hidden flex flex-col ${
                  ticket.isAmendment ? 'border-amber-500 ring-1 ring-amber-400/50' : 'border-slate-200'
                }`}
              >
                {/* Amendment / Reprint Alert Header */}
                {ticket.isAmendment && (
                  <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-[11px] font-extrabold text-amber-950">
                    فاکتور اصلاحی — نسخه {formatNumber(ticket.revisionNumber || 2)}
                    {ticket.amendedBy ? ` · ${ticket.amendedBy}` : ''}
                  </div>
                )}
                {!ticket.isAmendment && ticket.printCount > 1 && (
                  <div className="bg-slate-200 border-b border-slate-300 px-4 py-1.5 text-[11px] font-bold text-slate-800">
                    چاپ مجدد (بار {formatNumber(ticket.printCount)}) — بدون پخت تکراری
                  </div>
                )}

                {/* Ticket Header */}
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/80 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        #{ticket.orderNumber}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {ticket.ticketCode}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {ticket.stationName}
                      <span className="text-slate-400 mx-1">·</span>
                      {ticket.tableName || ORDER_TYPE_LABELS[ticket.orderType]}
                      {ticket.courierName ? ` (${ticket.courierName})` : ''}
                    </div>
                  </div>
                  <div className="text-left">
                    <div
                      className={`text-[11px] font-bold ${
                        ticket.status === 'ready'
                          ? 'text-emerald-700'
                          : ticket.status === 'preparing'
                            ? 'text-amber-700'
                            : ticket.status === 'served'
                              ? 'text-slate-400'
                              : 'text-teal-700'
                      }`}
                    >
                      {TICKET_STATUS_LABELS[ticket.status]}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {formatMinutesAgo(ticket.createdAt)}
                    </div>
                  </div>
                </div>

                {/* Amendment Diff Summary */}
                {ticket.isAmendment && (ticket.amendmentChanges?.length || 0) > 0 && (
                  <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200 space-y-1 text-[11px] text-amber-950">
                    {ticket.amendmentChanges!.map((ch, idx) => (
                      <div key={idx} className="leading-snug">
                        <span className="font-extrabold">
                          {ch.type === 'added' ? '+ ' : ch.type === 'removed' ? '− ' : '✎ '}
                          {AMENDMENT_TYPE_LABELS[ch.type]}:
                        </span>{' '}
                        <span className="font-bold">{ch.itemName}</span>
                        {ch.type === 'qty_changed' && (
                          <span className="tabular-nums font-extrabold">
                            {' '}
                            ({formatNumber(ch.oldQty || 0)} ← {formatNumber(ch.newQty || 0)})
                          </span>
                        )}
                        {ch.type === 'added' && ch.newQty !== undefined && (
                          <span className="tabular-nums"> ×{formatNumber(ch.newQty)}</span>
                        )}
                        {ch.type === 'removed' && ch.oldQty !== undefined && (
                          <span className="line-through tabular-nums"> ×{formatNumber(ch.oldQty)}</span>
                        )}
                        {ch.type === 'note_changed' && (
                          <span className="block text-[10px] text-amber-900 pr-2">
                            یادداشت جدید: «{ch.newNote || '—'}»
                          </span>
                        )}
                      </div>
                    ))}
                    {ticket.amendmentReason && (
                      <div className="text-[10px] font-semibold text-amber-900 pt-0.5">
                        علت: {ticket.amendmentReason}
                      </div>
                    )}
                  </div>
                )}

                {/* Items List */}
                <div className="p-4 flex-1 space-y-2.5">
                  {ticket.items.map((it, idx) => (
                    <div key={idx} className="text-xs border-b border-slate-100 last:border-b-0 pb-2 last:pb-0">
                      <div className="flex items-start justify-between gap-2 font-bold text-slate-900">
                        <span>{it.name}</span>
                        <span className="tabular-nums text-teal-800 shrink-0">
                          ×{formatNumber(it.quantity)}
                        </span>
                      </div>
                      {it.modifiers.length > 0 && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {it.modifiers.join(' · ')}
                        </div>
                      )}
                      {it.note && (
                        <div className="text-[11px] font-semibold text-amber-800 mt-0.5">
                          یادداشت: {it.note}
                        </div>
                      )}
                    </div>
                  ))}
                  {ticket.note && (
                    <div className="text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                      توضیح سفارش: {ticket.note}
                    </div>
                  )}
                </div>

                {/* Meta & Actions */}
                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{ORDER_SOURCE_LABELS[ticket.orderSource]}</span>
                    <span className="tabular-nums">چاپ: {formatNumber(ticket.printCount)} بار</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {action ? (
                      <button
                        onClick={() => updateTicketStatus(ticket.id, action.next)}
                        className="flex-1 h-9 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {action.label}
                      </button>
                    ) : (
                      <button
                        onClick={() => updateTicketStatus(ticket.id, 'ready')}
                        className="flex-1 h-9 text-xs font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        بازگردانی
                      </button>
                    )}
                    <button
                      onClick={() => reprintTicket(ticket.id)}
                      title="چاپ مجدد این فیش کانتر"
                      className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cashier Customer Receipts Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">فیش‌های صندوق و فاکتورهای مشتری</h3>
          <span className="text-xs text-slate-500">چاپگر مرکزی ۸۰ میلی‌متر</span>
        </div>
        <div className="divide-y divide-slate-100">
          {db.tickets
            .filter((t) => t.isCustomerReceipt)
            .slice(0, 6)
            .map((t) => (
              <div key={t.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-900">#{t.orderNumber}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-700">{t.customerName || 'مشتری حضوری'}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-500">{formatMinutesAgo(t.createdAt)}</span>
                </div>
                <button
                  onClick={() => openPrintPreview([t])}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  مشاهده و چاپ فاکتور
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
