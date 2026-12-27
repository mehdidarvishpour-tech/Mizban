import { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { PrintTicket } from '../types/restaurant';
import {
  formatDateTime,
  formatNumber,
  formatToman,
  ORDER_SOURCE_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
} from '../utils/format';

export function ReceiptPreviewModal() {
  const { activePrintTickets, closePrintPreview, db } = useRestaurant();
  const [selectedIndex, setSelectedIndex] = useState<number | 'all'>('all');

  if (!activePrintTickets || activePrintTickets.length === 0) return null;

  const visibleTickets: PrintTicket[] =
    selectedIndex === 'all' ? activePrintTickets : [activePrintTickets[selectedIndex] || activePrintTickets[0]];

  const getStation = (stationId: string) => db.stations.find((s) => s.id === stationId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header (hidden on print) */}
        <div className="no-print flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">پیش‌نمایش چاپ فیش و مسیر کانترها</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatNumber(activePrintTickets.length)} فیش مجزا آماده ارسال به چاپگر حرارتی (۸۰ / ۵۸ میلی‌متر)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              چاپ هم‌اکنون
            </button>
            <button
              onClick={closePrintPreview}
              aria-label="بستن"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Station Filter Tabs */}
        {activePrintTickets.length > 1 && (
          <div className="no-print flex items-center gap-1.5 px-5 py-2.5 border-b border-slate-100 bg-slate-50 overflow-x-auto">
            <button
              onClick={() => setSelectedIndex('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedIndex === 'all'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              همه فیش‌ها ({formatNumber(activePrintTickets.length)})
            </button>
            {activePrintTickets.map((t, idx) => (
              <button
                key={t.id}
                onClick={() => setSelectedIndex(idx)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedIndex === idx
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.isCustomerReceipt ? 'فاکتور مشتری' : t.stationName} ({t.ticketCode})
              </button>
            ))}
          </div>
        )}

        {/* Thermal Sheets Grid */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
          <div className="flex flex-wrap justify-center gap-6">
            {visibleTickets.map((ticket) => {
              const station = getStation(ticket.stationId);
              const is58 = station?.paperWidth === '58mm';
              return (
                <div
                  key={ticket.id}
                  className={`thermal-sheet ${is58 ? 'thermal-sheet-58 w-[260px]' : 'w-[320px]'} bg-white border border-slate-300 text-slate-900 p-5 shadow-sm`}
                >
                  {/* Ticket Header */}
                  <div className="text-center border-b border-dashed border-slate-400 pb-3 mb-3">
                    {ticket.isCustomerReceipt ? (
                      <>
                        <div className="text-base font-extrabold">{db.settings.name}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{db.settings.address}</div>
                        <div className="text-[11px] font-mono text-slate-600 mt-0.5">{db.settings.phone}</div>
                      </>
                    ) : (
                      <>
                        <div className="text-[11px] font-semibold tracking-wide text-slate-600">
                          فیش سفارش کانتر
                        </div>
                        <div className="text-base font-extrabold mt-0.5">{ticket.stationName}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          {station?.connection.toUpperCase() || 'LAN'} · {station?.address || 'LOCAL'}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Order Meta */}
                  <div className="text-xs space-y-1 border-b border-dashed border-slate-400 pb-3 mb-3">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">شماره سفارش:</span>
                      <span className="font-mono font-bold text-sm">{ticket.orderNumber}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">کد فیش:</span>
                      <span className="font-mono">{ticket.ticketCode}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">نوع / منبع:</span>
                      <span>
                        {ORDER_TYPE_LABELS[ticket.orderType]} · {ORDER_SOURCE_LABELS[ticket.orderSource]}
                      </span>
                    </div>
                    {ticket.tableName && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">میز:</span>
                        <span className="font-bold">{ticket.tableName}</span>
                      </div>
                    )}
                    {ticket.customerName && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">مشتری:</span>
                        <span>{ticket.customerName}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">زمان:</span>
                      <span className="tabular-nums">{formatDateTime(ticket.createdAt)}</span>
                    </div>
                  </div>

                  {/* Items */}
                  <div className="space-y-2 border-b border-dashed border-slate-400 pb-3 mb-3">
                    {ticket.items.map((item, i) => (
                      <div key={i} className="text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold">
                            {formatNumber(item.quantity)}× {item.name}
                          </span>
                          {ticket.isCustomerReceipt && item.unitPrice !== undefined && (
                            <span className="tabular-nums whitespace-nowrap shrink-0">
                              {formatToman(item.unitPrice * item.quantity)}
                            </span>
                          )}
                        </div>
                        {item.modifiers.length > 0 && (
                          <div className="text-[11px] text-slate-600 pr-3 mt-0.5">
                            {item.modifiers.join(' · ')}
                          </div>
                        )}
                        {item.note && (
                          <div className="text-[11px] font-semibold text-slate-800 pr-3 mt-0.5">
                            یادداشت: {item.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Order Note */}
                  {ticket.note && (
                    <div className="text-[11px] font-semibold border-b border-dashed border-slate-400 pb-2.5 mb-3">
                      توضیحات سفارش: {ticket.note}
                    </div>
                  )}

                  {/* Customer Totals */}
                  {ticket.isCustomerReceipt && ticket.total !== undefined && (
                    <div className="text-xs space-y-1 border-b border-dashed border-slate-400 pb-3 mb-3">
                      {ticket.subtotal !== undefined && (
                        <div className="flex justify-between">
                          <span className="text-slate-600">جمع اقلام:</span>
                          <span className="tabular-nums">{formatToman(ticket.subtotal)}</span>
                        </div>
                      )}
                      {(ticket.discount || 0) > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-600">تخفیف و امتیاز:</span>
                          <span className="tabular-nums">-{formatToman(ticket.discount || 0)}</span>
                        </div>
                      )}
                      {(ticket.serviceCharge || 0) > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-600">حق سرویس:</span>
                          <span className="tabular-nums">{formatToman(ticket.serviceCharge || 0)}</span>
                        </div>
                      )}
                      {(ticket.tax || 0) > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-600">مالیات:</span>
                          <span className="tabular-nums">{formatToman(ticket.tax || 0)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-extrabold text-sm pt-1">
                        <span>قابل پرداخت:</span>
                        <span className="tabular-nums">{formatToman(ticket.total)}</span>
                      </div>
                      {ticket.paymentMethod && (
                        <div className="flex justify-between text-[11px] text-slate-600 pt-0.5">
                          <span>روش پرداخت:</span>
                          <span>{PAYMENT_METHOD_LABELS[ticket.paymentMethod]}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="text-center text-[10px] text-slate-500">
                    {ticket.isCustomerReceipt
                      ? db.settings.receiptFooter
                      : `نسخه چاپ: ${formatNumber(ticket.printCount)} · عرض کاغذ ${station?.paperWidth || '80mm'}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
