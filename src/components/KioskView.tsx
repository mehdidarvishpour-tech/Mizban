import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Minus, Plus, ShoppingBag, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { MenuItem, OrderType } from '../types/restaurant';
import { formatNumber, formatToman } from '../utils/format';
import { DishMedia } from './DishMedia';

interface KioskViewProps {
  onExit: () => void;
}

interface KioskCartLine {
  key: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stationId: string;
  selectedModifiers: { groupTitle: string; optionName: string; priceDelta: number }[];
}

export function KioskView({ onExit }: KioskViewProps) {
  const { db, placeOrder } = useRestaurant();
  const [step, setStep] = useState<'welcome' | 'browse' | 'done'>('welcome');
  const [diningType, setDiningType] = useState<OrderType>('dine_in');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [cart, setCart] = useState<KioskCartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [confirmedOrderNum, setConfirmedOrderNum] = useState('');
  const [modItem, setModItem] = useState<MenuItem | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});

  const visibleItems = useMemo(
    () =>
      db.menuItems.filter(
        (m) => m.available && m.showInKiosk && (activeCatId === 'all' || m.categoryId === activeCatId)
      ),
    [db.menuItems, activeCatId]
  );

  const addToCart = (
    item: MenuItem,
    modifiers: { groupTitle: string; optionName: string; priceDelta: number }[] = []
  ) => {
    const delta = modifiers.reduce((s, m) => s + m.priceDelta, 0);
    const unitPrice = Math.max(0, item.price + delta);
    const key = `${item.id}|${modifiers.map((m) => m.optionName).join(',')}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      return [
        ...prev,
        {
          key,
          menuItemId: item.id,
          name: item.name,
          unitPrice,
          quantity: 1,
          stationId: item.stationId,
          selectedModifiers: modifiers,
        },
      ];
    });
  };

  const handleTap = (item: MenuItem) => {
    if (item.modifiers?.length) {
      const init: Record<string, string> = {};
      for (const g of item.modifiers) {
        if (g.required && g.options[0]) init[g.id] = g.options[0].id;
      }
      setPicked(init);
      setModItem(item);
      return;
    }
    addToCart(item);
  };

  const confirmMod = () => {
    if (!modItem) return;
    const mods: { groupTitle: string; optionName: string; priceDelta: number }[] = [];
    for (const g of modItem.modifiers || []) {
      const opt = g.options.find((o) => o.id === picked[g.id]);
      if (opt) mods.push({ groupTitle: g.title, optionName: opt.name, priceDelta: opt.priceDelta });
    }
    addToCart(modItem, mods);
    setModItem(null);
  };

  const totalCount = cart.reduce((s, l) => s + l.quantity, 0);
  const subtotal = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const serviceCharge =
    diningType === 'dine_in' ? Math.round((subtotal * db.settings.serviceChargePercent) / 100) : 0;
  const tax = Math.round((subtotal * db.settings.taxPercent) / 100);
  const total = subtotal + serviceCharge + tax;

  const submitKioskOrder = () => {
    if (cart.length === 0) return;
    const res = placeOrder({
      type: diningType,
      source: 'kiosk',
      customerPhone: phone.trim() || undefined,
      customerName: phone.trim() ? undefined : 'مهمان کیوسک',
      paymentMethod: 'card_pos',
      items: cart.map(({ key: _k, ...rest }) => rest),
    });
    setConfirmedOrderNum(res.order.orderNumber);
    setCart([]);
    setPhone('');
    setCartOpen(false);
    setStep('done');
  };

  if (step === 'welcome') {
    return (
      <div className="fixed inset-0 z-40 bg-slate-950 text-white flex flex-col justify-between p-6 md:p-12">
        <div className="flex items-center justify-between">
          <div className="text-xl font-extrabold tracking-tight">{db.settings.name}</div>
          <button
            onClick={onExit}
            className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به مدیریت
          </button>
        </div>

        <div className="max-w-3xl mx-auto text-center space-y-8">
          <div className="space-y-3">
            <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight text-balance">
              سفارش خود را سریع و لمسی ثبت کنید
            </h1>
            <p className="text-slate-300 text-base md:text-lg max-w-xl mx-auto">
              نحوه دریافت سفارش را انتخاب نمایید؛ فیش آشپزخانه و بار بلافاصله به کانتر مربوطه ارسال می‌شود.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto">
            <button
              onClick={() => {
                setDiningType('dine_in');
                setStep('browse');
              }}
              className="min-h-[140px] bg-teal-700 hover:bg-teal-600 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 transition-transform active:scale-[0.98] cursor-pointer"
            >
              <UtensilsCrossed className="w-9 h-9" />
              <span className="text-xl font-bold">سرو در سالن</span>
            </button>
            <button
              onClick={() => {
                setDiningType('takeaway');
                setStep('browse');
              }}
              className="min-h-[140px] bg-white text-slate-900 hover:bg-slate-100 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 transition-transform active:scale-[0.98] cursor-pointer"
            >
              <ShoppingBag className="w-9 h-9 text-teal-700" />
              <span className="text-xl font-bold">سفارش بیرون‌بر</span>
            </button>
          </div>
        </div>

        <div className="text-center text-xs text-slate-500">
          کیوسک سفارش‌گیری خودکار · {db.settings.branch}
        </div>
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className="fixed inset-0 z-40 bg-white flex flex-col items-center justify-center p-6 text-center">
        <CheckCircle2 className="w-16 h-16 text-teal-700 mb-4" />
        <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900">سفارش شما ثبت شد</h2>
        <p className="text-sm text-slate-500 mt-2">
          فیش آماده‌سازی به صورت خودکار به کانترهای آشپزخانه ارسال گردید.
        </p>
        <div className="mt-6 bg-slate-50 border border-slate-200 rounded-2xl px-10 py-6">
          <div className="text-xs text-slate-500">شماره پیگیری سفارش شما</div>
          <div className="text-5xl font-mono font-extrabold text-slate-900 mt-2 tracking-wider">
            #{confirmedOrderNum}
          </div>
        </div>
        <div className="mt-8 flex items-center gap-3">
          <button
            onClick={() => setStep('welcome')}
            className="h-12 px-8 text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
          >
            ثبت سفارش جدید
          </button>
          <button
            onClick={onExit}
            className="h-12 px-6 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
          >
            خروج از کیوسک
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 bg-[#F6F7F8] flex flex-col">
      {/* Top Kiosk Header */}
      <header className="h-16 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <span className="text-base font-extrabold text-slate-900 whitespace-nowrap">{db.settings.name}</span>
          <span className="text-xs text-slate-500 whitespace-nowrap">
            {diningType === 'dine_in' ? 'سرو در سالن' : 'بیرون‌بر'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setStep('welcome')}
            className="h-10 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            تغییر نوع سفارش
          </button>
          <button
            onClick={onExit}
            className="h-10 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            مدیریت
          </button>
        </div>
      </header>

      {/* Category Strip */}
      <div className="bg-white border-b border-slate-200 px-5 py-3 flex items-center gap-2 overflow-x-auto shrink-0">
        <button
          onClick={() => setActiveCatId('all')}
          className={`h-11 px-5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            activeCatId === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          همه غذاها
        </button>
        {db.categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setActiveCatId(cat.id)}
            className={`h-11 px-5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeCatId === cat.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      <div className="flex-1 overflow-y-auto p-5 pb-28">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {visibleItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleTap(item)}
              className="bg-white border border-slate-200 hover:border-teal-600 rounded-2xl overflow-hidden text-right flex flex-col transition-all active:scale-[0.98] cursor-pointer"
            >
              <DishMedia src={item.image} alt={item.name} className="aspect-[4/3] w-full" />
              <div className="p-4 flex-1 flex flex-col justify-between w-full">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{item.name}</h3>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">{item.description}</p>
                </div>
                <div className="flex items-center justify-between pt-4 mt-3 border-t border-slate-100">
                  <span className="text-sm font-extrabold text-teal-800 tabular-nums">
                    {formatToman(item.price)}
                  </span>
                  <span className="h-9 px-3 bg-slate-900 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    افزودن
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Sticky Cart Bar */}
      <div className="h-20 bg-white border-t border-slate-200 px-5 flex items-center justify-between gap-4 shrink-0">
        <div>
          <div className="text-xs text-slate-500">جمع سفارش ({formatNumber(totalCount)} قلم)</div>
          <div className="text-xl font-extrabold text-slate-900 tabular-nums">{formatToman(total)}</div>
        </div>
        <button
          disabled={cart.length === 0}
          onClick={() => setCartOpen(true)}
          className="h-13 px-8 text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-xl inline-flex items-center gap-2 cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4" />
          مشاهده سبد و پرداخت
        </button>
      </div>

      {/* Kiosk Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">تأیید و ثبت سفارش</h3>
              <button onClick={() => setCartOpen(false)} className="p-2 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-slate-100">
              {cart.map((line) => (
                <div key={line.key} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{line.name}</div>
                    {line.selectedModifiers.length > 0 && (
                      <div className="text-xs text-slate-500 mt-0.5">
                        {line.selectedModifiers.map((m) => m.optionName).join(' · ')}
                      </div>
                    )}
                    <div className="text-xs font-bold text-teal-800 tabular-nums mt-1">
                      {formatToman(line.unitPrice * line.quantity)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((l) => (l.key === line.key ? { ...l, quantity: l.quantity - 1 } : l))
                            .filter((l) => l.quantity > 0)
                        )
                      }
                      className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                    >
                      {line.quantity === 1 ? <Trash2 className="w-4 h-4 text-red-600" /> : <Minus className="w-4 h-4" />}
                    </button>
                    <span className="w-6 text-center font-bold tabular-nums">{formatNumber(line.quantity)}</span>
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity + 1 } : l))
                        )
                      }
                      className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  شماره موبایل برای ثبت امتیاز باشگاه مشتریان (اختیاری)
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0912..."
                  className="w-full h-11 px-3 text-sm text-right bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
                />
              </div>
              <div className="flex justify-between text-base font-extrabold text-slate-900">
                <span>قابل پرداخت (کارتخوان کیوسک)</span>
                <span className="tabular-nums">{formatToman(total)}</span>
              </div>
              <button
                onClick={submitKioskOrder}
                className="w-full h-13 text-base font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
              >
                پرداخت و دریافت شماره سفارش
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kiosk Modifier Modal */}
      {modItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold">{modItem.name}</h3>
              <button onClick={() => setModItem(null)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {(modItem.modifiers || []).map((g) => (
                <div key={g.id} className="space-y-2">
                  <div className="text-sm font-bold text-slate-800">{g.title}</div>
                  {g.options.map((opt) => {
                    const active = picked[g.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() =>
                          setPicked((prev) => ({
                            ...prev,
                            [g.id]: active && !g.required ? '' : opt.id,
                          }))
                        }
                        className={`w-full min-h-[48px] px-4 rounded-xl border text-sm flex items-center justify-between cursor-pointer ${
                          active
                            ? 'border-teal-700 bg-teal-50 text-teal-900 font-bold'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        <span>{opt.name}</span>
                        <span className="tabular-nums text-xs">
                          {opt.priceDelta === 0 ? 'رایگان' : `${opt.priceDelta > 0 ? '+' : ''}${formatToman(opt.priceDelta)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="px-5 py-4 border-t border-slate-100">
              <button
                onClick={confirmMod}
                className="w-full h-12 text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
              >
                افزودن به سبد سفارش
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
