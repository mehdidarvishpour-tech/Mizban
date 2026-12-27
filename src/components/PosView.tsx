import { useMemo, useState } from 'react';
import { Minus, Plus, Printer, Search, Trash2, UserPlus, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { MenuItem, OrderType, PaymentMethod } from '../types/restaurant';
import { formatNumber, formatShortToman, formatToman, ORDER_TYPE_LABELS } from '../utils/format';
import { DishMedia } from './DishMedia';

interface CartLine {
  lineKey: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stationId: string;
  selectedModifiers: { groupTitle: string; optionName: string; priceDelta: number }[];
  note?: string;
}

interface PosViewProps {
  initialTableId?: string;
}

export function PosView({ initialTableId }: PosViewProps) {
  const { db, placeOrder, openPrintPreview, upsertCustomer, notify } = useRestaurant();

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>(initialTableId || db.tables[1]?.id || '');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNote, setOrderNote] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card_pos');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [customerPhoneInput, setCustomerPhoneInput] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [quickCustModal, setQuickCustModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [modifierTarget, setModifierTarget] = useState<MenuItem | null>(null);
  const [pickedModifiers, setPickedModifiers] = useState<Record<string, string>>({});
  const [itemNote, setItemNote] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const selectedCustomer = useMemo(
    () => db.customers.find((c) => c.id === selectedCustomerId),
    [db.customers, selectedCustomerId]
  );

  const filteredItems = useMemo(() => {
    return db.menuItems.filter((item) => {
      if (!item.available) return false;
      if (activeCatId !== 'all' && item.categoryId !== activeCatId) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          (item.subtitle || '').toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.menuItems, activeCatId, searchQuery]);

  const stationName = (id: string) => db.stations.find((s) => s.id === id)?.name || 'آشپزخانه';

  const addLineToCart = (
    item: MenuItem,
    modifiers: { groupTitle: string; optionName: string; priceDelta: number }[] = [],
    note?: string
  ) => {
    const modDelta = modifiers.reduce((s, m) => s + m.priceDelta, 0);
    const unitPrice = Math.max(0, item.price + modDelta);
    const key = `${item.id}|${modifiers.map((m) => m.optionName).join(',')}|${note || ''}`;

    setCart((prev) => {
      const existing = prev.find((l) => l.lineKey === key);
      if (existing) {
        return prev.map((l) => (l.lineKey === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          lineKey: key,
          menuItemId: item.id,
          name: item.name,
          unitPrice,
          quantity: 1,
          stationId: item.stationId,
          selectedModifiers: modifiers,
          note: note?.trim() || undefined,
        },
      ];
    });
  };

  const handleTapItem = (item: MenuItem) => {
    if (item.modifiers && item.modifiers.length > 0) {
      const defaults: Record<string, string> = {};
      for (const g of item.modifiers) {
        if (g.required && g.options[0]) defaults[g.id] = g.options[0].id;
      }
      setPickedModifiers(defaults);
      setItemNote('');
      setModifierTarget(item);
      return;
    }
    addLineToCart(item);
  };

  const confirmModifierAdd = () => {
    if (!modifierTarget) return;
    const chosen: { groupTitle: string; optionName: string; priceDelta: number }[] = [];
    for (const g of modifierTarget.modifiers || []) {
      const optId = pickedModifiers[g.id];
      const opt = g.options.find((o) => o.id === optId);
      if (opt) chosen.push({ groupTitle: g.title, optionName: opt.name, priceDelta: opt.priceDelta });
    }
    addLineToCart(modifierTarget, chosen, itemNote);
    setModifierTarget(null);
  };

  const updateQty = (lineKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.lineKey === lineKey ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const subtotal = cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const discount = Math.min(subtotal, Math.max(0, Number(discountInput) || 0));
  const safeRedeemPoints = Math.min(redeemPoints, selectedCustomer?.points || 0);
  const loyaltyAmount = Math.min(
    Math.max(0, subtotal - discount),
    safeRedeemPoints * db.settings.pointValue
  );
  const net = Math.max(0, subtotal - discount - loyaltyAmount);
  const serviceCharge =
    orderType === 'dine_in' ? Math.round((net * db.settings.serviceChargePercent) / 100) : 0;
  const tax = Math.round((net * db.settings.taxPercent) / 100);
  const grandTotal = net + serviceCharge + tax;
  const cartItemCount = cart.reduce((s, l) => s + l.quantity, 0);

  const handleLookupPhone = () => {
    const clean = customerPhoneInput.trim();
    if (!clean) return;
    const found = db.customers.find((c) => c.phone === clean);
    if (found) {
      setSelectedCustomerId(found.id);
      setRedeemPoints(0);
      notify(`مشتری «${found.name}» با ${formatNumber(found.points)} امتیاز انتخاب شد.`, 'info');
    } else {
      setNewCustPhone(clean);
      setNewCustName('');
      setQuickCustModal(true);
    }
  };

  const handleCreateQuickCustomer = () => {
    if (!newCustName.trim() || !newCustPhone.trim()) return;
    const created = upsertCustomer({
      name: newCustName.trim(),
      phone: newCustPhone.trim(),
    });
    setSelectedCustomerId(created.id);
    setCustomerPhoneInput(created.phone);
    setQuickCustModal(false);
  };

  const handleCheckout = (shouldPrintPreview: boolean) => {
    if (cart.length === 0) {
      notify('سبد سفارش خالی است.', 'warning');
      return;
    }
    const result = placeOrder({
      type: orderType,
      source: 'pos',
      tableId: orderType === 'dine_in' ? selectedTableId || undefined : undefined,
      customerId: selectedCustomer?.id,
      customerName: selectedCustomer?.name,
      customerPhone: selectedCustomer?.phone,
      discount,
      loyaltyPointsToRedeem: safeRedeemPoints,
      paymentMethod,
      note: orderNote.trim() || undefined,
      items: cart.map(({ lineKey: _k, ...rest }) => rest),
    });

    setCart([]);
    setDiscountInput('');
    setRedeemPoints(0);
    setOrderNote('');
    setMobileCartOpen(false);
    if (shouldPrintPreview) {
      openPrintPreview(result.tickets);
    }
  };

  const renderCartPanel = () => (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Order Type Segmented Control */}
      <div className="p-3.5 border-b border-slate-100 space-y-3">
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          {(['dine_in', 'takeaway', 'delivery'] as OrderType[]).map((t) => (
            <button
              key={t}
              onClick={() => setOrderType(t)}
              className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                orderType === t
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {ORDER_TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        {orderType === 'dine_in' && (
          <select
            value={selectedTableId}
            onChange={(e) => setSelectedTableId(e.target.value)}
            className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          >
            {db.tables.map((tbl) => (
              <option key={tbl.id} value={tbl.id}>
                {tbl.name} · {tbl.zone} ({formatNumber(tbl.capacity)} نفر)
                {tbl.status === 'occupied' ? ' — اشغال' : tbl.status === 'reserved' ? ' — رزرو' : ''}
              </option>
            ))}
          </select>
        )}

        {/* Customer Phone Lookup */}
        <div className="flex gap-1.5">
          <input
            type="tel"
            dir="ltr"
            value={customerPhoneInput}
            onChange={(e) => setCustomerPhoneInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleLookupPhone()}
            placeholder="شماره همراه مشتری (باشگاه)"
            className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-right focus:outline-none focus:border-teal-600"
          />
          <button
            onClick={handleLookupPhone}
            className="h-9 px-3 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            جستجو
          </button>
        </div>
        {selectedCustomer && (
          <div className="flex items-center justify-between text-[11px] bg-teal-50/70 border border-teal-200/70 rounded-lg px-3 py-2">
            <div>
              <span className="font-bold text-teal-900">{selectedCustomer.name}</span>
              <span className="text-teal-700 mx-1.5">·</span>
              <span className="text-teal-800 tabular-nums">
                {formatNumber(selectedCustomer.points)} امتیاز ({selectedCustomer.tier})
              </span>
            </div>
            <button
              onClick={() => {
                setSelectedCustomerId('');
                setRedeemPoints(0);
              }}
              className="text-teal-700 hover:text-red-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto px-3.5 py-2 divide-y divide-slate-100">
        {cart.length === 0 ? (
          <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4 text-slate-400">
            <p className="text-xs font-medium text-slate-500">سبد سفارش خالی است</p>
            <p className="text-[11px] mt-1">برای افزودن، روی هر غذا از لیست کلیک کنید.</p>
          </div>
        ) : (
          cart.map((line) => (
            <div key={line.lineKey} className="py-2.5 flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900">{line.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  مسیر چاپ: {stationName(line.stationId)}
                  {line.selectedModifiers.length > 0
                    ? ` · ${line.selectedModifiers.map((m) => m.optionName).join('، ')}`
                    : ''}
                </div>
                {line.note && (
                  <div className="text-[11px] text-amber-700 mt-0.5">یادداشت: {line.note}</div>
                )}
                <div className="text-xs font-semibold text-teal-800 tabular-nums mt-1">
                  {formatToman(line.unitPrice * line.quantity)}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => updateQty(line.lineKey, -1)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  {line.quantity === 1 ? <Trash2 className="w-3.5 h-3.5 text-red-600" /> : <Minus className="w-3.5 h-3.5" />}
                </button>
                <span className="w-6 text-center text-xs font-bold tabular-nums">
                  {formatNumber(line.quantity)}
                </span>
                <button
                  onClick={() => updateQty(line.lineKey, 1)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Discount, Note & Checkout */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            placeholder="تخفیف دستی (تومان)"
            className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
          />
          <input
            type="text"
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            placeholder="یادداشت سفارش..."
            className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>

        {selectedCustomer && selectedCustomer.points > 0 && (
          <div className="flex items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-600">
              استفاده از امتیاز (هر امتیاز {formatToman(db.settings.pointValue)}):
            </span>
            <input
              type="number"
              min={0}
              max={selectedCustomer.points}
              value={redeemPoints}
              onChange={(e) => setRedeemPoints(Math.max(0, Math.min(selectedCustomer.points, Number(e.target.value) || 0)))}
              className="w-16 h-7 px-2 text-center bg-slate-50 border border-slate-200 rounded tabular-nums"
            />
          </div>
        )}

        <div className="text-xs space-y-1 pt-1">
          <div className="flex justify-between text-slate-600">
            <span>جمع اقلام</span>
            <span className="tabular-nums">{formatToman(subtotal)}</span>
          </div>
          {discount + loyaltyAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>تخفیف و امتیاز</span>
              <span className="tabular-nums">-{formatToman(discount + loyaltyAmount)}</span>
            </div>
          )}
          {serviceCharge > 0 && (
            <div className="flex justify-between text-slate-500">
              <span>حق سرویس ({formatNumber(db.settings.serviceChargePercent)}٪)</span>
              <span className="tabular-nums">{formatToman(serviceCharge)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-500">
            <span>مالیات ({formatNumber(db.settings.taxPercent)}٪)</span>
            <span className="tabular-nums">{formatToman(tax)}</span>
          </div>
          <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
            <span>مبلغ قابل پرداخت</span>
            <span className="tabular-nums">{formatToman(grandTotal)}</span>
          </div>
        </div>

        {/* Payment Methods */}
        <div className="grid grid-cols-3 gap-1">
          {([
            ['card_pos', 'کارتخوان پوز'],
            ['cash', 'نقدی'],
            ['mixed', 'ترکیبی'],
          ] as [PaymentMethod, string][]).map(([pm, label]) => (
            <button
              key={pm}
              onClick={() => setPaymentMethod(pm)}
              className={`h-9 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                paymentMethod === pm
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={() => handleCheckout(true)}
          disabled={cart.length === 0}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          ثبت و چاپ فیش کانترها
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-[calc(100vh-116px)] flex flex-col lg:flex-row gap-5">
      {/* Left: Touch Menu Grid */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Search + Category Bar */}
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی نام غذا یا کد..."
              className="w-full h-11 pr-9 pl-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveCatId('all')}
              className={`h-11 px-4 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeCatId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              همه اقلام
            </button>
            {db.categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCatId(cat.id)}
                className={`h-11 px-4 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeCatId === cat.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Touch Grid */}
        <div className="flex-1 overflow-y-auto pl-1 pb-20 lg:pb-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredItems.map((item) => {
              const inCartQty = cart
                .filter((c) => c.menuItemId === item.id)
                .reduce((s, c) => s + c.quantity, 0);
              return (
                <button
                  key={item.id}
                  onClick={() => handleTapItem(item)}
                  className="text-right bg-white border border-slate-200 hover:border-teal-600 rounded-xl overflow-hidden flex flex-col transition-all active:scale-[0.98] cursor-pointer"
                >
                  <div className="relative">
                    <DishMedia src={item.image} alt={item.name} className="aspect-[4/3] w-full" />
                    {inCartQty > 0 && (
                      <div className="absolute top-2 left-2 bg-teal-700 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center tabular-nums">
                        {formatNumber(inCartQty)}
                      </div>
                    )}
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between w-full">
                    <div>
                      <div className="text-xs font-bold text-slate-900 line-clamp-1">{item.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {stationName(item.stationId)}
                      </div>
                    </div>
                    <div className="text-xs font-extrabold text-teal-800 tabular-nums mt-2">
                      {formatShortToman(item.price)} <span className="font-normal text-[10px] text-slate-500">تومان</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Desktop Cart Sidebar */}
      <div className="hidden lg:block w-[360px] shrink-0 h-full">{renderCartPanel()}</div>

      {/* Mobile Floating Cart Trigger */}
      <div className="lg:hidden fixed bottom-3 inset-x-3 z-30">
        <button
          onClick={() => setMobileCartOpen(true)}
          className="w-full h-12 bg-slate-900 text-white rounded-xl px-4 flex items-center justify-between text-sm font-bold shadow-lg cursor-pointer"
        >
          <span>سبد سفارش ({formatNumber(cartItemCount)})</span>
          <span className="tabular-nums">{formatToman(grandTotal)}</span>
        </button>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/60 flex flex-col justify-end">
          <div className="h-[88vh] bg-white rounded-t-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-sm font-bold">سبد سفارش جاری</span>
              <button onClick={() => setMobileCartOpen(false)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden p-2">{renderCartPanel()}</div>
          </div>
        </div>
      )}

      {/* Modifier Selection Modal */}
      {modifierTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{modifierTarget.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{formatToman(modifierTarget.price)}</p>
              </div>
              <button onClick={() => setModifierTarget(null)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
              {(modifierTarget.modifiers || []).map((group) => (
                <div key={group.id} className="space-y-2">
                  <div className="text-xs font-bold text-slate-800">{group.title}</div>
                  <div className="space-y-1.5">
                    {group.options.map((opt) => {
                      const active = pickedModifiers[group.id] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() =>
                            setPickedModifiers((prev) => ({
                              ...prev,
                              [group.id]: active && !group.required ? '' : opt.id,
                            }))
                          }
                          className={`w-full min-h-[42px] px-3.5 rounded-lg border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                            active
                              ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{opt.name}</span>
                          <span className="tabular-nums text-[11px]">
                            {opt.priceDelta === 0
                              ? 'بدون تغییر'
                              : `${opt.priceDelta > 0 ? '+' : ''}${formatToman(opt.priceDelta)}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">توضیح برای آشپزخانه</label>
                <input
                  type="text"
                  value={itemNote}
                  onChange={(e) => setItemNote(e.target.value)}
                  placeholder="مثلاً بدون پیاز، تندتر..."
                  className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={confirmModifierAdd}
                className="flex-1 h-11 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                افزودن به سبد سفارش
              </button>
              <button
                onClick={() => setModifierTarget(null)}
                className="h-11 px-4 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Customer Add Modal */}
      {quickCustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl w-full max-w-sm border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">ثبت سریع مشتری جدید در باشگاه</h3>
            <div className="space-y-3">
              <input
                type="text"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="نام و نام خانوادگی"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
              <input
                type="tel"
                dir="ltr"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="0912..."
                className="w-full h-10 px-3 text-xs text-right border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleCreateQuickCustomer}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت و انتخاب
              </button>
              <button
                onClick={() => setQuickCustModal(false)}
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
