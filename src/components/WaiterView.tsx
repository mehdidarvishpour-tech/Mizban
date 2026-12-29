import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Download, Minus, Plus, Send, ShoppingBag, Smartphone, Trash2, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { MenuItem } from '../types/restaurant';
import { formatNumber, formatShortToman, formatToman, TABLE_STATUS_LABELS } from '../utils/format';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface WaiterCartLine {
  key: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stationId: string;
  note?: string;
}

export function WaiterView() {
  const { db, placeOrder, notify } = useRestaurant();
  const [selectedWaiterId, setSelectedWaiterId] = useState(db.waiters[0]?.id || '');
  const [step, setStep] = useState<'tables' | 'menu' | 'sent'>('tables');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [cart, setCart] = useState<WaiterCartLine[]>([]);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [orderNote, setOrderNote] = useState('');
  const [lastOrderNumber, setLastOrderNumber] = useState('');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const activeWaiter = db.waiters.find((w) => w.id === selectedWaiterId) || db.waiters[0];
  const selectedTable = db.tables.find((t) => t.id === selectedTableId);

  const visibleItems = useMemo(
    () => db.menuItems.filter((m) => m.available && (activeCatId === 'all' || m.categoryId === activeCatId)),
    [db.menuItems, activeCatId]
  );

  const addItem = (item: MenuItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.menuItemId === item.id);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key: item.id,
          menuItemId: item.id,
          name: item.name,
          unitPrice: item.price,
          quantity: 1,
          stationId: item.stationId,
        },
      ];
    });
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const totalCount = cart.reduce((s, l) => s + l.quantity, 0);
  const subtotal = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0);

  const handleSendToKitchen = () => {
    if (!selectedTable || cart.length === 0) return;
    const res = placeOrder({
      type: 'dine_in',
      source: 'waiter_android',
      tableId: selectedTable.id,
      customerName: `میز ${selectedTable.name}`,
      paymentMethod: 'card_pos',
      waiterName: activeWaiter?.name || 'سالن‌دار',
      note: orderNote.trim() || undefined,
      items: cart.map((c) => ({
        menuItemId: c.menuItemId,
        name: c.name,
        unitPrice: c.unitPrice,
        quantity: c.quantity,
        stationId: c.stationId,
        selectedModifiers: [],
        note: c.note,
      })),
    });
    setLastOrderNumber(res.order.orderNumber);
    setCart([]);
    setOrderNote('');
    setCartSheetOpen(false);
    setStep('sent');
  };

  const handleInstallAndroid = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        notify('اپلیکیشن سفارشگیر اندروید روی گوشی نصب شد.');
      }
      setDeferredPrompt(null);
    } else {
      notify('برای نصب روی گوشی اندروید: از منوی مرورگر Chrome گزینه «Add to Home Screen» را بزنید.', 'info');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-24">
      {/* Handheld Header Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold">سفارشگیر موبایلی اندروید</div>
            <div className="text-[11px] text-slate-300">اتصال مستقیم به چاپگر کانترها و آشپزخانه</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedWaiterId}
            onChange={(e) => setSelectedWaiterId(e.target.value)}
            className="h-9 px-2.5 text-xs bg-white/10 text-white border border-white/20 rounded-lg focus:outline-none"
          >
            {db.waiters.map((w) => (
              <option key={w.id} value={w.id} className="text-slate-900">
                {w.name} ({w.role})
              </option>
            ))}
          </select>
          <button
            onClick={handleInstallAndroid}
            className="h-9 px-3 text-xs font-bold bg-teal-600 hover:bg-teal-500 text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            نصب روی اندروید
          </button>
        </div>
      </div>

      {/* Step 1: Select Table */}
      {step === 'tables' && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 px-1">۱. میز مورد نظر را انتخاب کنید</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {db.tables.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedTableId(t.id);
                  setStep('menu');
                }}
                className={`min-h-[96px] p-4 rounded-2xl border text-right flex flex-col justify-between transition-all active:scale-[0.97] cursor-pointer ${
                  t.status === 'available'
                    ? 'bg-white border-slate-200 hover:border-teal-600'
                    : t.status === 'occupied'
                      ? 'bg-amber-50/70 border-amber-200 hover:border-amber-500'
                      : 'bg-teal-50/70 border-teal-200 hover:border-teal-600'
                }`}
              >
                <div className="flex items-start justify-between w-full">
                  <span className="text-base font-extrabold text-slate-900">{t.name}</span>
                  <span className="text-[11px] font-bold text-slate-600">
                    {TABLE_STATUS_LABELS[t.status]}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {t.zone} · {formatNumber(t.capacity)} نفره
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Step 2: Rapid Thumb Menu */}
      {step === 'menu' && selectedTable && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-4 py-3">
            <button
              onClick={() => setStep('tables')}
              className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              تغییر میز
            </button>
            <div className="text-xs font-extrabold text-slate-900">
              {selectedTable.name} · {selectedTable.zone}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveCatId('all')}
              className={`h-11 px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                activeCatId === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              همه
            </button>
            {db.categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveCatId(c.id)}
                className={`h-11 px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeCatId === c.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {visibleItems.map((item) => {
              const line = cart.find((c) => c.menuItemId === item.id);
              return (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 truncate">{item.name}</div>
                    <div className="text-xs font-semibold text-teal-800 tabular-nums mt-0.5">
                      {formatShortToman(item.price)} <span className="text-[10px] font-normal text-slate-500">تومان</span>
                    </div>
                  </div>
                  {line ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => updateQty(line.key, -1)}
                        className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        {line.quantity === 1 ? <Trash2 className="w-4 h-4 text-red-600" /> : <Minus className="w-4 h-4" />}
                      </button>
                      <span className="w-6 text-center text-sm font-extrabold tabular-nums">
                        {formatNumber(line.quantity)}
                      </span>
                      <button
                        onClick={() => updateQty(line.key, 1)}
                        className="w-11 h-11 rounded-xl bg-teal-700 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => addItem(item)}
                      className="h-11 px-5 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      افزودن
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sticky Mobile Send Bar */}
          {cart.length > 0 && (
            <div className="fixed bottom-3 inset-x-3 lg:right-[264px] z-30 max-w-2xl mx-auto">
              <button
                onClick={() => setCartSheetOpen(true)}
                className="w-full h-14 px-5 bg-teal-700 hover:bg-teal-800 text-white rounded-2xl shadow-xl flex items-center justify-between text-sm font-extrabold cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5" />
                  بررسی و ارسال ({formatNumber(totalCount)} قلم)
                </span>
                <span className="tabular-nums">{formatToman(subtotal)}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Confirmation */}
      {step === 'sent' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-teal-700 mx-auto" />
          <h3 className="text-xl font-extrabold text-slate-900">سفارش به آشپزخانه ارسال شد</h3>
          <p className="text-xs text-slate-500">
            شماره سفارش <span className="font-mono font-bold text-slate-900">#{lastOrderNumber}</span> به نام{' '}
            <strong>{activeWaiter?.name}</strong> روی کانترهای مربوطه چاپ گردید و سند حسابداری آن صادر شد.
          </p>
          <button
            onClick={() => setStep('tables')}
            className="h-12 px-8 text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
          >
            سفارش میز بعدی
          </button>
        </div>
      )}

      {/* Cart Confirm Bottom Sheet */}
      {cartSheetOpen && selectedTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                تأیید سفارش {selectedTable.name} ({activeWaiter?.name})
              </div>
              <button onClick={() => setCartSheetOpen(false)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto divide-y divide-slate-100">
              {cart.map((l) => (
                <div key={l.key} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{formatNumber(l.quantity)}× {l.name}</div>
                  </div>
                  <div className="tabular-nums font-bold text-teal-800">{formatToman(l.unitPrice * l.quantity)}</div>
                </div>
              ))}
              <div className="pt-3 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {db.presetFoodNotes.slice(0, 8).map((pn) => {
                    const active = orderNote.includes(pn);
                    return (
                      <button
                        key={pn}
                        type="button"
                        onClick={() => {
                          const parts = orderNote
                            .split('،')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const next = active ? parts.filter((s) => s !== pn) : [...parts, pn];
                          setOrderNote(next.join('، '));
                        }}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                          active
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50'
                        }`}
                      >
                        {pn}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="یادداشت ویژه برای آشپزخانه (مثلاً بدون پیاز)..."
                  className="w-full h-11 px-3 text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
              <div className="flex justify-between text-sm font-extrabold text-slate-900">
                <span>جمع قبل مالیات و سرویس</span>
                <span className="tabular-nums">{formatToman(subtotal)}</span>
              </div>
              <button
                onClick={handleSendToKitchen}
                className="w-full h-13 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                ارسال به کانترها و ثبت در صندوق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
