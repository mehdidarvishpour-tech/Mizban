import { useState } from 'react';
import { Printer, Send, ShieldAlert, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { PrintTicket } from '../types/restaurant';
import {
  AMENDMENT_TYPE_LABELS,
  formatDateTime,
  formatNumber,
  formatToman,
  ORDER_SOURCE_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
} from '../utils/format';

export function ReceiptPreviewModal() {
  const {
    activePrintTickets,
    closePrintPreview,
    db,
    queueBaleInvoiceForOrder,
    updateBaleMessageStatus,
    requestOrderVoid,
    notify,
  } = useRestaurant();
  const [selectedIndex, setSelectedIndex] = useState<number | 'all'>('all');
  const [balePromptOpen, setBalePromptOpen] = useState(false);
  const [balePhoneInput, setBalePhoneInput] = useState('');
  const [voidPromptOpen, setVoidPromptOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');

  if (!activePrintTickets || activePrintTickets.length === 0) return null;

  const visibleTickets: PrintTicket[] =
    selectedIndex === 'all' ? activePrintTickets : [activePrintTickets[selectedIndex] || activePrintTickets[0]];

  const primaryOrderId = activePrintTickets[0].orderId;
  const primaryOrder = db.orders.find((o) => o.id === primaryOrderId);
  const existingBale = db.baleMessages.find((m) => m.orderId === primaryOrderId);

  const getStation = (stationId: string) => db.stations.find((s) => s.id === stationId);

  const handleSendToBale = () => {
    const phone = balePhoneInput.trim() || primaryOrder?.customerPhone || '';
    if (!phone) {
      setVoidPromptOpen(false);
      setBalePromptOpen(true);
      return;
    }
    const msg = existingBale || queueBaleInvoiceForOrder(primaryOrderId, phone);
    if (msg) {
      navigator.clipboard?.writeText(msg.message).catch(() => {});
      updateBaleMessageStatus(msg.id, 'opened');
      const url = msg.baleId
        ? `https://ble.ir/${encodeURIComponent(msg.baleId.replace(/^@/, ''))}`
        : 'https://ble.ir/';
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      notify('متن فاکتور کپی شد و پیام‌رسان بله آماده ارسال است.');
    }
    setBalePromptOpen(false);
    setBalePhoneInput('');
  };

  const handleSubmitVoidRequest = () => {
    if (!voidReason.trim()) {
      notify('ثبت علت درخواست ابطال فاکتور الزامی است.', 'warning');
      return;
    }
    requestOrderVoid(primaryOrderId, voidReason.trim());
    setVoidReason('');
    setVoidPromptOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header (hidden on print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">پیش‌نمایش چاپ فیش و مسیر کانترها</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatNumber(activePrintTickets.length)} فیش مجزا آماده ارسال به چاپگر حرارتی (۸۰ / ۵۸ میلی‌متر)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {primaryOrder && primaryOrder.status !== 'cancelled' && (
              <>
                <button
                  onClick={handleSendToBale}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  ارسال به بله مشتری
                </button>
                <button
                  onClick={() => {
                    setBalePromptOpen(false);
                    setVoidPromptOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  درخواست ابطال فاکتور
                </button>
              </>
            )}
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

        {/* Inline Bale Phone Prompt */}
        {balePromptOpen && (
          <div className="no-print px-5 py-3 bg-teal-50 border-b border-teal-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-teal-900">شماره همراه مشتری برای ارسال فاکتور در بله:</span>
            <input
              type="tel"
              dir="ltr"
              value={balePhoneInput}
              onChange={(e) => setBalePhoneInput(e.target.value)}
              placeholder="0912..."
              className="h-8 w-44 px-2.5 text-right bg-white border border-teal-200 rounded-lg"
            />
            <button
              onClick={handleSendToBale}
              className="h-8 px-3 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              تولید و باز کردن بله
            </button>
            <button
              onClick={() => setBalePromptOpen(false)}
              className="h-8 px-2.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              انصراف
            </button>
          </div>
        )}

        {/* Inline Void Request Prompt */}
        {voidPromptOpen && (
          <div className="no-print px-5 py-3 bg-amber-50 border-b border-amber-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-amber-900">
              حذف مستقیم فاکتور مجاز نیست؛ درخواست ابطال برای تأیید مدیریت ثبت می‌شود:
            </span>
            <input
              type="text"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="دلیل ابطال فاکتور (الزامی)..."
              className="flex-1 min-w-[200px] h-8 px-2.5 bg-white border border-amber-200 rounded-lg"
            />
            <button
              onClick={handleSubmitVoidRequest}
              className="h-8 px-3 font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
            >
              ثبت درخواست ابطال
            </button>
            <button
              onClick={() => setVoidPromptOpen(false)}
              className="h-8 px-2.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              انصراف
            </button>
          </div>
        )}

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
                  className={`thermal-sheet ${is58 ? 'thermal-sheet-58 w-[260px]' : 'w-[320px]'} bg-white border ${
                    ticket.isAmendment ? 'border-2 border-amber-700' : 'border-slate-300'
                  } text-slate-900 p-5 shadow-sm`}
                >
                  {/* High-Visibility Amendment or Reprint Banner */}
                  {ticket.isAmendment && (
                    <div className="mb-3 border-2 border-slate-900 bg-amber-100 text-slate-950 px-2.5 py-2 text-center">
                      <div className="text-xs font-black tracking-wide">
                        ★ فاکتور اصلاحی — نسخه {formatNumber(ticket.revisionNumber || 2)} ★
                      </div>
                      <div className="text-[10px] font-bold mt-0.5">
                        فقط تغییرات زیر را نسبت به فیش قبلی اعمال نمایید
                      </div>
                    </div>
                  )}
                  {!ticket.isAmendment && ticket.printCount > 1 && (
                    <div className="mb-3 border border-dashed border-slate-900 bg-slate-100 text-slate-900 px-2 py-1.5 text-center text-[11px] font-extrabold">
                      چاپ مجدد (نسخه {formatNumber(ticket.printCount)}) — از پخت تکراری خودداری شود
                    </div>
                  )}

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
                          {ticket.isAmendment ? 'فیش اصلاحی کانتر' : 'فیش سفارش کانتر'}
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
                      <span className="font-mono font-bold text-sm">
                        {ticket.orderNumber}
                        {(ticket.revisionNumber || 1) > 1 ? ` (R${ticket.revisionNumber})` : ''}
                      </span>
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
                    {ticket.courierName && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">پیک:</span>
                        <span className="font-bold">{ticket.courierName}</span>
                      </div>
                    )}
                    {ticket.deliveryAddress && (
                      <div className="text-[11px] text-slate-700 pt-0.5 leading-snug">
                        <span className="font-semibold">نشانی ارسال: </span>
                        {ticket.deliveryAddress}
                      </div>
                    )}
                    {ticket.waiterName && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">سفارش‌گیر:</span>
                        <span className="font-semibold">{ticket.waiterName}</span>
                      </div>
                    )}
                    {ticket.isAmendment && ticket.amendedBy && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">ثبت‌کننده اصلاح:</span>
                        <span className="font-bold">{ticket.amendedBy}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">زمان:</span>
                      <span className="tabular-nums">{formatDateTime(ticket.createdAt)}</span>
                    </div>
                  </div>

                  {/* Exact Amendment Diff Box */}
                  {ticket.isAmendment && (ticket.amendmentChanges?.length || 0) > 0 && (
                    <div className="mb-3 border border-slate-900 rounded p-2.5 bg-amber-50/70 space-y-1.5 text-[11px]">
                      <div className="font-black text-slate-950 border-b border-dashed border-slate-400 pb-1">
                        خلاصه تغییرات نسبت به نسخه قبل:
                      </div>
                      {ticket.amendmentChanges!.map((ch, idx) => (
                        <div key={idx} className="leading-snug">
                          <span className="font-extrabold">
                            [{ch.type === 'added' ? '+' : ch.type === 'removed' ? '−' : '✎'}{' '}
                            {AMENDMENT_TYPE_LABELS[ch.type]}]
                          </span>{' '}
                          <span className="font-bold">{ch.itemName}</span>
                          {ch.type === 'added' && ch.newQty !== undefined && (
                            <span className="tabular-nums"> (×{formatNumber(ch.newQty)})</span>
                          )}
                          {ch.type === 'removed' && ch.oldQty !== undefined && (
                            <span className="line-through tabular-nums"> (×{formatNumber(ch.oldQty)})</span>
                          )}
                          {ch.type === 'qty_changed' && (
                            <span className="font-extrabold tabular-nums">
                              {' '}
                              ({formatNumber(ch.oldQty || 0)} ← {formatNumber(ch.newQty || 0)})
                            </span>
                          )}
                          {ch.type === 'note_changed' && (
                            <div className="text-[10px] pr-2 text-slate-700">
                              قبلی: «{ch.oldNote || '—'}» ← جدید: «{ch.newNote || '—'}»
                            </div>
                          )}
                        </div>
                      ))}
                      {ticket.amendmentReason && (
                        <div className="pt-1 border-t border-dashed border-slate-400 text-[10px] font-bold">
                          علت اصلاح: {ticket.amendmentReason}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Full Current Items List */}
                  <div className="space-y-2 border-b border-dashed border-slate-400 pb-3 mb-3">
                    {ticket.isAmendment && (
                      <div className="text-[10px] font-bold text-slate-500">
                        لیست کامل و نهایی اقلام این کانتر:
                      </div>
                    )}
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
                      {(ticket.deliveryFee || 0) > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-600">هزینه ارسال پیک:</span>
                          <span className="tabular-nums">{formatToman(ticket.deliveryFee || 0)}</span>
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
