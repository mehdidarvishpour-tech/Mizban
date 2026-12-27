import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Gift,
  LayoutGrid,
  List,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Square,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { KioskDisplayMode, MenuItem, OrderType } from '../types/restaurant';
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
  const { db, placeOrder, updateDisplayModes } = useRestaurant();
  const [step, setStep] = useState<'welcome' | 'browse' | 'done'>('welcome');
  const [diningType, setDiningType] = useState<OrderType>('dine_in');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [cart, setCart] = useState<KioskCartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [confirmedOrderNum, setConfirmedOrderNum] = useState('');
  const [confirmedPointsEarned, setConfirmedPointsEarned] = useState(0);
  const [confirmedBaleQueued, setConfirmedBaleQueued] = useState(false);
  const [modItem, setModItem] = useState<MenuItem | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});

  const displayMode: KioskDisplayMode = db.settings.displayModes.kiosk;

  const matchedCustomer = useMemo(() => {
    const clean = phone.trim();
    if (!clean) return undefined;
    return db.customers.find((c) => c.phone === clean);
  }, [db.customers, phone]);

  const activeFestivals = useMemo(
    () => db.festivals.filter((f) => f.active),
    [db.festivals]
  );

  // Recommended items based on matched customer order history, fallback to bestsellers
  const recommended = useMemo(() => {
    const counts = new Map<string, number>();
    const targetOrders = matchedCustomer
      ? db.orders.filter(
          (o) =>
            o.status !== 'cancelled' &&
            (o.customerId === matchedCustomer.id || o.customerPhone === matchedCustomer.phone)
        )
      : db.orders.filter((o) => o.status !== 'cancelled');

    for (const o of targetOrders) {
      for (const it of o.items) {
        counts.set(it.menuItemId, (counts.get(it.menuItemId) || 0) + it.quantity);
      }
    }

    const items = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => db.menuItems.find((m) => m.id === id && m.available && m.showInKiosk))
      .filter((m): m is MenuItem => Boolean(m))
      .slice(0, 4);

    return {
      isPersonal: Boolean(matchedCustomer && targetOrders.length > 0 && items.length > 0),
      items,
    };
  }, [db.orders, db.menuItems, matchedCustomer]);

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

  // Best eligible active festival auto-apply
  const bestFestival = useMemo(() => {
    if (subtotal <= 0 || activeFestivals.length === 0) return null;
    let best: { fest: (typeof activeFestivals)[number]; discount: number } | null = null;
    for (const f of activeFestivals) {
      if (subtotal < f.minOrderAmount) continue;
      const eligible = f.applicableCategoryId
        ? cart.reduce((s, l) => {
            const mi = db.menuItems.find((m) => m.id === l.menuItemId);
            return mi && mi.categoryId === f.applicableCategoryId ? s + l.unitPrice * l.quantity : s;
          }, 0)
        : subtotal;
      if (eligible <= 0) continue;
      const discount = Math.min(eligible, Math.round((eligible * f.discountPercent) / 100) + f.fixedDiscount);
      if (!best || discount > best.discount) best = { fest: f, discount };
    }
    return best;
  }, [activeFestivals, subtotal, cart, db.menuItems]);

  const festivalDiscount = bestFestival?.discount || 0;
  const bonusPointsMultiplier = bestFestival?.fest.bonusPointsMultiplier || 1;
  const maxRedeemByTotal = Math.floor(
    Math.max(0, subtotal - festivalDiscount) / Math.max(1, db.settings.pointValue)
  );
  const safeRedeemPoints = matchedCustomer
    ? Math.min(redeemPoints, matchedCustomer.points, maxRedeemByTotal)
    : 0;
  const loyaltyAmount = safeRedeemPoints * db.settings.pointValue;
  const net = Math.max(0, subtotal - festivalDiscount - loyaltyAmount);
  const serviceCharge =
    diningType === 'dine_in' ? Math.round((net * db.settings.serviceChargePercent) / 100) : 0;
  const tax = Math.round((net * db.settings.taxPercent) / 100);
  const total = net + serviceCharge + tax;
  const estimatedPoints =
    db.settings.spendPerPoint > 0 && total > 0
      ? Math.floor((total / db.settings.spendPerPoint) * bonusPointsMultiplier)
      : 0;

  const submitKioskOrder = () => {
    if (cart.length === 0) return;
    const res = placeOrder({
      type: diningType,
      source: 'kiosk',
      customerId: matchedCustomer?.id,
      customerPhone: phone.trim() || undefined,
      customerName: matchedCustomer?.name || (phone.trim() ? undefined : 'مهمان کیوسک'),
      discount: festivalDiscount,
      loyaltyPointsToRedeem: safeRedeemPoints,
      bonusPointsMultiplier,
      festivalTitle: bestFestival?.fest.title,
      paymentMethod: 'card_pos',
      items: cart.map(({ key: _k, ...rest }) => rest),
    });
    setConfirmedOrderNum(res.order.orderNumber);
    setConfirmedPointsEarned(res.order.pointsEarned);
    setConfirmedBaleQueued(Boolean(res.baleMessage));
    setCart([]);
    setPhone('');
    setRedeemPoints(0);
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
              نحوه دریافت سفارش را انتخاب نمایید؛ فیش آشپزخانه بلافاصله چاپ و امتیاز خرید در باشگاه ثبت می‌شود.
            </p>
            {activeFestivals.length > 0 && (
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300 pt-1">
                <Gift className="w-4 h-4" />
                <span>
                  جشنواره فعال: {activeFestivals[0].title}
                  {activeFestivals[0].discountPercent > 0 ? ` (${formatNumber(activeFestivals[0].discountPercent)}٪ تخفیف)` : ''}
                </span>
              </div>
            )}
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
        <div className="mt-6 bg-slate-50 border border-slate-200 rounded-2xl px-10 py-6 space-y-2">
          <div className="text-xs text-slate-500">شماره پیگیری سفارش شما</div>
          <div className="text-5xl font-mono font-extrabold text-slate-900 tracking-wider">
            #{confirmedOrderNum}
          </div>
          {confirmedPointsEarned > 0 && (
            <div className="text-xs font-bold text-teal-700 pt-1">
              +{formatNumber(confirmedPointsEarned)} امتیاز به حساب باشگاه شما اضافه شد
            </div>
          )}
          {confirmedBaleQueued && (
            <div className="text-xs text-emerald-700">
              فاکتور دیجیتال برای ارسال در پیام‌رسان بله آماده شد.
            </div>
          )}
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
          {/* Kiosk Display Mode Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => updateDisplayModes({ kiosk: 'cards' })}
              title="کارت کلاسیک"
              className={`p-1.5 rounded-md cursor-pointer ${
                displayMode === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => updateDisplayModes({ kiosk: 'editorial' })}
              title="تصویری بزرگ"
              className={`p-1.5 rounded-md cursor-pointer ${
                displayMode === 'editorial' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Square className="w-4 h-4" />
            </button>
            <button
              onClick={() => updateDisplayModes({ kiosk: 'list' })}
              title="فهرست ساده"
              className={`p-1.5 rounded-md cursor-pointer ${
                displayMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
          <button
            onClick={() => setStep('welcome')}
            className="h-10 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            تغییر نوع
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

      {/* Product Browser */}
      <div className="flex-1 overflow-y-auto p-5 pb-28 space-y-5">
        {/* Recommended Strip */}
        {recommended.items.length > 0 && (
          <div className="max-w-7xl mx-auto bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-800">
              <Sparkles className="w-4 h-4" />
              {recommended.isPersonal
                ? `سفارش پیشنهادی برای ${matchedCustomer?.name}:`
                : 'پیشنهاد ویژه رستوران:'}
            </span>
            {recommended.items.map((item) => (
              <button
                key={item.id}
                onClick={() => handleTap(item)}
                className="h-9 px-3.5 text-xs font-bold bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-teal-500 rounded-xl cursor-pointer"
              >
                {item.name} · {formatToman(item.price)}
              </button>
            ))}
          </div>
        )}

        {/* Mode: Cards (default) */}
        {displayMode === 'cards' && (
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
        )}

        {/* Mode: Editorial (Large showcase cards) */}
        {displayMode === 'editorial' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleTap(item)}
                className="bg-white border border-slate-200 hover:border-teal-600 rounded-3xl overflow-hidden text-right flex flex-col transition-all active:scale-[0.99] cursor-pointer"
              >
                <DishMedia src={item.image} alt={item.name} className="aspect-[16/9] w-full" />
                <div className="p-6 flex items-end justify-between gap-4 w-full">
                  <div>
                    <h3 className="text-xl font-extrabold text-slate-900">{item.name}</h3>
                    <p className="text-sm text-slate-500 mt-1 leading-relaxed">{item.description}</p>
                  </div>
                  <div className="shrink-0 text-left">
                    <div className="text-lg font-extrabold text-teal-800 tabular-nums">
                      {formatToman(item.price)}
                    </div>
                    <span className="mt-2 h-10 px-4 bg-teal-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1">
                      <Plus className="w-4 h-4" />
                      انتخاب
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Mode: List */}
        {displayMode === 'list' && (
          <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleTap(item)}
                className="w-full p-4 flex items-center justify-between gap-4 text-right hover:bg-teal-50/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <DishMedia src={item.image} alt={item.name} className="w-20 h-16 rounded-xl shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{item.name}</h3>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{item.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className="text-base font-extrabold text-teal-800 tabular-nums">
                    {formatToman(item.price)}
                  </span>
                  <span className="h-10 px-4 bg-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1">
                    <Plus className="w-4 h-4" />
                    افزودن
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Sticky Cart Bar */}
      <div className="h-20 bg-white border-t border-slate-200 px-5 flex items-center justify-between gap-4 shrink-0">
        <div>
          <div className="text-xs text-slate-500">
            جمع سفارش ({formatNumber(totalCount)} قلم)
            {bestFestival ? ` · جشنواره ${bestFestival.fest.title}` : ''}
          </div>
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
                  شماره موبایل برای امتیاز باشگاه و دریافت فاکتور در بله (اختیاری)
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setRedeemPoints(0);
                  }}
                  placeholder="0912..."
                  className="w-full h-11 px-3 text-sm text-right bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
                />
                {matchedCustomer && (
                  <div className="mt-2 bg-teal-50 border border-teal-200 rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-teal-900">
                        {matchedCustomer.name} ({matchedCustomer.tier})
                      </span>
                      <span className="font-semibold text-teal-800 tabular-nums">
                        {formatNumber(matchedCustomer.points)} امتیاز
                      </span>
                    </div>
                    {matchedCustomer.points > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-teal-800">خرج امتیاز به‌عنوان تخفیف:</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => setRedeemPoints(Math.min(matchedCustomer.points, maxRedeemByTotal))}
                            className="h-7 px-2.5 text-[11px] font-bold bg-teal-700 text-white rounded-lg cursor-pointer"
                          >
                            همه
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={matchedCustomer.points}
                            value={redeemPoints}
                            onChange={(e) =>
                              setRedeemPoints(
                                Math.max(0, Math.min(matchedCustomer.points, Number(e.target.value) || 0))
                              )
                            }
                            className="w-16 h-7 px-2 text-center bg-white border border-teal-300 rounded-lg tabular-nums"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="text-xs space-y-1">
                {festivalDiscount > 0 && bestFestival && (
                  <div className="flex justify-between text-teal-700">
                    <span>تخفیف جشنواره {bestFestival.fest.title}</span>
                    <span className="tabular-nums">-{formatToman(festivalDiscount)}</span>
                  </div>
                )}
                {loyaltyAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>تخفیف امتیاز باشگاه</span>
                    <span className="tabular-nums">-{formatToman(loyaltyAmount)}</span>
                  </div>
                )}
                {estimatedPoints > 0 && (
                  <div className="flex justify-between text-teal-700 font-semibold">
                    <span>امتیاز هدیه این خرید</span>
                    <span className="tabular-nums">+{formatNumber(estimatedPoints)} امتیاز</span>
                  </div>
                )}
              </div>

              <div className="flex justify-between text-base font-extrabold text-slate-900 pt-1 border-t border-slate-200">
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
