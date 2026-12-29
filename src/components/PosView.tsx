import { useMemo, useState } from 'react';
import {
  Clock,
  Gift,
  LayoutGrid,
  List,
  Minus,
  Music,
  Plus,
  Printer,
  Rows3,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { MenuItem, OrderPaymentStatus, OrderType, PaymentMethod, PosDisplayMode } from '../types/restaurant';
import {
  calculateTableOvertimeFee,
  formatDurationMinutes,
  formatNumber,
  formatShortToman,
  formatToman,
  ORDER_TYPE_LABELS,
} from '../utils/format';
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
  const { db, placeOrder, openPrintPreview, upsertCustomer, updateDisplayModes, notify } = useRestaurant();

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>(initialTableId || db.tables[1]?.id || '');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNote, setOrderNote] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [selectedFestivalId, setSelectedFestivalId] = useState<string>('auto');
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
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('45000');
  const [deliveryCourierId, setDeliveryCourierId] = useState('');
  const [deliveryPaymentStatus, setDeliveryPaymentStatus] = useState<OrderPaymentStatus>('cod');
  const [estimatedDeliveryTime, setEstimatedDeliveryTime] = useState('');
  const [liveMusicEnabled, setLiveMusicEnabled] = useState(
    Boolean(db.settings.liveMusicSettings?.enabled && db.settings.liveMusicSettings?.applyDefaultInDineIn)
  );
  const [liveMusicGuests, setLiveMusicGuests] = useState(2);
  const [serviceOverrideInput, setServiceOverrideInput] = useState('');
  const [noteEditLineKey, setNoteEditLineKey] = useState<string | null>(null);

  const displayMode: PosDisplayMode = db.settings.displayModes.pos;

  const selectedCustomer = useMemo(
    () => db.customers.find((c) => c.id === selectedCustomerId),
    [db.customers, selectedCustomerId]
  );

  const activeFestivals = useMemo(
    () => db.festivals.filter((f) => f.active),
    [db.festivals]
  );

  // Smart recommendations from selected customer's history, fallback to overall bestsellers
  const recommendedItems = useMemo(() => {
    const counts = new Map<string, number>();
    const relevantOrders = selectedCustomer
      ? db.orders.filter(
          (o) =>
            o.status !== 'cancelled' &&
            (o.customerId === selectedCustomer.id || o.customerPhone === selectedCustomer.phone)
        )
      : db.orders.filter((o) => o.status !== 'cancelled');

    for (const o of relevantOrders) {
      for (const it of o.items) {
        counts.set(it.menuItemId, (counts.get(it.menuItemId) || 0) + it.quantity);
      }
    }

    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id, qty]) => ({ item: db.menuItems.find((m) => m.id === id && m.available), qty }))
      .filter((x): x is { item: MenuItem; qty: number } => Boolean(x.item))
      .slice(0, 4);

    if (ranked.length === 0 && selectedCustomer) {
      // Fallback to bestsellers if customer has no prior order history yet
      const fallbackCounts = new Map<string, number>();
      for (const o of db.orders.filter((ord) => ord.status !== 'cancelled')) {
        for (const it of o.items) {
          fallbackCounts.set(it.menuItemId, (fallbackCounts.get(it.menuItemId) || 0) + it.quantity);
        }
      }
      return {
        isPersonal: false,
        items: Array.from(fallbackCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([id, qty]) => ({ item: db.menuItems.find((m) => m.id === id && m.available), qty }))
          .filter((x): x is { item: MenuItem; qty: number } => Boolean(x.item))
          .slice(0, 4),
      };
    }

    return {
      isPersonal: Boolean(selectedCustomer && ranked.length > 0),
      items: ranked,
    };
  }, [db.orders, db.menuItems, selectedCustomer]);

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

  const appendCartLineNote = (lineKey: string, noteText: string) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.lineKey !== lineKey) return l;
        const parts = (l.note || '')
          .split('،')
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.includes(noteText)) {
          const next = parts.filter((p) => p !== noteText).join('، ');
          return { ...l, note: next || undefined };
        }
        return { ...l, note: [...parts, noteText].join('، ') };
      })
    );
  };

  const subtotal = cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

  // Calculate festival discount & points multiplier
  const appliedFestival = useMemo(() => {
    if (selectedFestivalId === 'none' || subtotal === 0) return null;
    const computeFestDiscount = (fest: (typeof activeFestivals)[number]) => {
      if (subtotal < fest.minOrderAmount) return -1;
      const eligibleSubtotal = fest.applicableCategoryId
        ? cart.reduce((s, line) => {
            const mi = db.menuItems.find((m) => m.id === line.menuItemId);
            return mi && mi.categoryId === fest.applicableCategoryId ? s + line.unitPrice * line.quantity : s;
          }, 0)
        : subtotal;
      if (eligibleSubtotal <= 0) return -1;
      return Math.min(
        eligibleSubtotal,
        Math.round((eligibleSubtotal * fest.discountPercent) / 100) + fest.fixedDiscount
      );
    };

    if (selectedFestivalId === 'auto') {
      let best: { fest: (typeof activeFestivals)[number]; amount: number } | null = null;
      for (const f of activeFestivals) {
        const amt = computeFestDiscount(f);
        if (amt >= 0 && (!best || amt > best.amount)) {
          best = { fest: f, amount: amt };
        }
      }
      return best;
    }

    const chosen = activeFestivals.find((f) => f.id === selectedFestivalId);
    if (!chosen) return null;
    const amt = computeFestDiscount(chosen);
    return amt >= 0 ? { fest: chosen, amount: amt } : null;
  }, [selectedFestivalId, activeFestivals, subtotal, cart, db.menuItems]);

  const festivalDiscount = appliedFestival?.amount || 0;
  const bonusPointsMultiplier = appliedFestival?.fest.bonusPointsMultiplier || 1;
  const manualDiscount = Math.min(Math.max(0, subtotal - festivalDiscount), Math.max(0, Number(discountInput) || 0));
  const totalDiscount = festivalDiscount + manualDiscount;

  const maxPointsRedeemableByTotal = Math.floor(
    Math.max(0, subtotal - totalDiscount) / Math.max(1, db.settings.pointValue)
  );
  const safeRedeemPoints = Math.min(redeemPoints, selectedCustomer?.points || 0, maxPointsRedeemableByTotal);
  const loyaltyAmount = Math.min(
    Math.max(0, subtotal - totalDiscount),
    safeRedeemPoints * db.settings.pointValue
  );
  const net = Math.max(0, subtotal - totalDiscount - loyaltyAmount);
  const effectiveServicePercent =
    orderType === 'dine_in'
      ? serviceOverrideInput.trim() !== ''
        ? Math.max(0, Number(serviceOverrideInput) || 0)
        : db.settings.serviceChargePercent
      : 0;
  const serviceCharge =
    orderType === 'dine_in' ? Math.round((net * effectiveServicePercent) / 100) : 0;
  const liveMusicUnitFee = db.settings.liveMusicSettings?.feePerPerson || 0;
  const liveMusicFee =
    orderType === 'dine_in' && liveMusicEnabled && db.settings.liveMusicSettings?.enabled
      ? Math.max(0, liveMusicGuests) * liveMusicUnitFee
      : 0;
  const deliveryFee =
    orderType === 'delivery' ? Math.max(0, Number(deliveryFeeInput) || 0) : 0;
  const tax = Math.round((net * db.settings.taxPercent) / 100);
  const grandTotal = net + serviceCharge + liveMusicFee + tax + deliveryFee;
  const cartItemCount = cart.reduce((s, l) => s + l.quantity, 0);
  const selectedTableObj = useMemo(
    () => (orderType === 'dine_in' ? db.tables.find((t) => t.id === selectedTableId) : undefined),
    [db.tables, orderType, selectedTableId]
  );
  const selectedTableOvertime = useMemo(
    () => calculateTableOvertimeFee(selectedTableObj?.occupiedAt, db.settings.tableOccupancySettings),
    [selectedTableObj?.occupiedAt, db.settings.tableOccupancySettings]
  );

  const estimatedPointsEarned =
    db.settings.spendPerPoint > 0 && grandTotal > 0
      ? Math.floor((grandTotal / db.settings.spendPerPoint) * bonusPointsMultiplier)
      : 0;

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

  const handleRedeemAllPoints = () => {
    if (!selectedCustomer) return;
    setRedeemPoints(Math.min(selectedCustomer.points, maxPointsRedeemableByTotal));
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
      customerPhone: selectedCustomer?.phone || customerPhoneInput.trim() || undefined,
      discount: totalDiscount,
      loyaltyPointsToRedeem: safeRedeemPoints,
      paymentMethod,
      note: orderNote.trim() || undefined,
      bonusPointsMultiplier,
      festivalTitle: appliedFestival?.fest.title,
      deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() || undefined : undefined,
      deliveryFee: orderType === 'delivery' ? deliveryFee : undefined,
      courierId: orderType === 'delivery' ? deliveryCourierId || undefined : undefined,
      paymentStatus: orderType === 'delivery' ? deliveryPaymentStatus : 'paid',
      estimatedDeliveryTime: orderType === 'delivery' ? estimatedDeliveryTime.trim() || undefined : undefined,
      liveMusicGuests: orderType === 'dine_in' && liveMusicEnabled ? liveMusicGuests : undefined,
      liveMusicFee: orderType === 'dine_in' && liveMusicEnabled ? liveMusicFee : undefined,
      serviceChargeOverridePercent:
        orderType === 'dine_in' && serviceOverrideInput.trim() !== ''
          ? effectiveServicePercent
          : undefined,
      items: cart.map(({ lineKey: _k, ...rest }) => rest),
    });

    if (result.baleMessage) {
      notify(`فاکتور #${result.order.orderNumber} آماده ارسال خودکار در صف پیام‌رسان بله قرار گرفت.`, 'info');
    }

    setCart([]);
    setDiscountInput('');
    setRedeemPoints(0);
    setOrderNote('');
    setDeliveryAddress('');
    setDeliveryCourierId('');
    setEstimatedDeliveryTime('');
    setServiceOverrideInput('');
    setMobileCartOpen(false);
    if (shouldPrintPreview) {
      openPrintPreview(result.tickets);
    }
  };

  const renderCartPanel = () => (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Order Type Segmented Control */}
      <div className="p-3.5 border-b border-slate-100 space-y-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          {(['dine_in', 'takeaway', 'delivery'] as OrderType[]).map((t) => (
            <button
              key={t}
              onClick={() => setOrderType(t)}
              className={`min-h-[36px] text-xs font-semibold rounded-md transition-colors cursor-pointer ${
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
          <div className="space-y-1.5">
            <select
              value={selectedTableId}
              onChange={(e) => setSelectedTableId(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            >
              {db.tables.map((tbl) => (
                <option key={tbl.id} value={tbl.id}>
                  {tbl.name} · {tbl.zone} ({formatNumber(tbl.capacity)} نفر)
                  {tbl.status === 'occupied' ? ' — اشغال' : tbl.status === 'reserved' ? ' — رزرو' : ''}
                </option>
              ))}
            </select>
            {selectedTableObj?.occupiedAt && (
              <div className="flex items-center justify-between text-[11px] bg-amber-50 border border-amber-200/80 text-amber-900 rounded-lg px-2.5 py-1.5">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Clock className="w-3 h-3" />
                  اشغال: {formatDurationMinutes(selectedTableOvertime.elapsedMinutes)}
                </span>
                {selectedTableOvertime.fee > 0 && (
                  <span className="font-bold tabular-nums">
                    مازاد: {formatToman(selectedTableOvertime.fee)}
                  </span>
                )}
              </div>
            )}
            {db.settings.liveMusicSettings?.enabled && (
              <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={liveMusicEnabled}
                    onChange={(e) => setLiveMusicEnabled(e.target.checked)}
                    className="accent-teal-700 w-3.5 h-3.5"
                  />
                  <Music className="w-3 h-3 text-teal-700" />
                  {db.settings.liveMusicSettings.title}
                </label>
                {liveMusicEnabled && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-500">نفر:</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={liveMusicGuests}
                      onChange={(e) => setLiveMusicGuests(Math.max(1, Number(e.target.value) || 1))}
                      className="w-11 h-6 text-center bg-white border border-slate-200 rounded tabular-nums"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {orderType === 'delivery' && (
          <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px]">
            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="نشانی دقیق تحویل (پیک)..."
              className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-md"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={deliveryCourierId}
                onChange={(e) => {
                  setDeliveryCourierId(e.target.value);
                  const c = db.couriers.find((x) => x.id === e.target.value);
                  if (c) setDeliveryFeeInput(String(c.defaultFee));
                }}
                className="h-8 px-2 bg-white border border-slate-200 rounded-md"
              >
                <option value="">انتخاب پیک (بعداً)</option>
                {db.couriers
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.vehicleType})
                    </option>
                  ))}
              </select>
              <input
                type="number"
                min={0}
                value={deliveryFeeInput}
                onChange={(e) => setDeliveryFeeInput(e.target.value)}
                placeholder="کرایه ارسال"
                className="h-8 px-2 bg-white border border-slate-200 rounded-md tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={deliveryPaymentStatus}
                onChange={(e) => setDeliveryPaymentStatus(e.target.value as OrderPaymentStatus)}
                className="h-8 px-2 bg-white border border-slate-200 rounded-md"
              >
                <option value="cod">پرداخت در محل (پیک)</option>
                <option value="paid">پرداخت‌شده هنگام ثبت</option>
              </select>
              <input
                type="time"
                value={estimatedDeliveryTime}
                onChange={(e) => setEstimatedDeliveryTime(e.target.value)}
                title="ساعت تحویل تخمینی"
                className="h-8 px-2 bg-white border border-slate-200 rounded-md tabular-nums"
              />
            </div>
          </div>
        )}

        {/* Customer Phone Lookup */}
        <div className="flex gap-1.5">
          <input
            type="tel"
            dir="ltr"
            value={customerPhoneInput}
            onChange={(e) => setCustomerPhoneInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleLookupPhone()}
            placeholder="شماره همراه مشتری (باشگاه و بله)"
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
          <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center px-4 text-slate-400">
            <p className="text-xs font-medium text-slate-500">سبد سفارش خالی است</p>
            <p className="text-[11px] mt-1">برای افزودن، روی هر غذا یا سفارش پیشنهادی کلیک کنید.</p>
          </div>
        ) : (
          cart.map((line) => (
            <div key={line.lineKey} className="py-2.5 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900">{line.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    مسیر چاپ: {stationName(line.stationId)}
                    {line.selectedModifiers.length > 0
                      ? ` · ${line.selectedModifiers.map((m) => m.optionName).join('، ')}`
                      : ''}
                  </div>
                  {line.note && (
                    <div className="text-[11px] text-amber-800 mt-0.5 font-medium">شرح: {line.note}</div>
                  )}
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs font-semibold text-teal-800 tabular-nums">
                      {formatToman(line.unitPrice * line.quantity)}
                    </span>
                    <button
                      onClick={() =>
                        setNoteEditLineKey(noteEditLineKey === line.lineKey ? null : line.lineKey)
                      }
                      className="text-[10px] font-semibold text-slate-500 hover:text-teal-700 underline underline-offset-2 cursor-pointer"
                    >
                      {noteEditLineKey === line.lineKey ? 'بستن شرح' : 'شرح سریع غذا'}
                    </button>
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
              {noteEditLineKey === line.lineKey && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {db.presetFoodNotes.map((pn) => {
                    const active = (line.note || '').includes(pn);
                    return (
                      <button
                        key={pn}
                        type="button"
                        onClick={() => appendCartLineNote(line.lineKey, pn)}
                        className={`px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer ${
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
              )}
            </div>
          ))
        )}
      </div>

      {/* Festival, Loyalty, Discount & Checkout */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/70 space-y-2">
        {activeFestivals.length > 0 && (
          <div className="flex items-center gap-1.5 text-[11px]">
            <Gift className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <select
              value={selectedFestivalId}
              onChange={(e) => setSelectedFestivalId(e.target.value)}
              className="flex-1 h-8 px-2 bg-white border border-slate-200 rounded-lg text-[11px]"
            >
              <option value="auto">اعمال خودکار بهترین جشنواره</option>
              <option value="none">بدون جشنواره</option>
              {activeFestivals.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title} ({f.discountPercent > 0 ? `${formatNumber(f.discountPercent)}٪` : formatToman(f.fixedDiscount)} · {formatNumber(f.bonusPointsMultiplier)}× امتیاز)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            placeholder="تخفیف دستی (تومان)"
            className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
          />
          <input
            type="text"
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            placeholder="یادداشت سفارش..."
            className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>

        {selectedCustomer && selectedCustomer.points > 0 && (
          <div className="flex items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-600 truncate">
              خرج امتیاز ({formatToman(db.settings.pointValue)}/امتیاز)
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={handleRedeemAllPoints}
                className="h-6 px-2 text-[10px] font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded cursor-pointer"
              >
                همه
              </button>
              <input
                type="number"
                min={0}
                max={selectedCustomer.points}
                value={redeemPoints}
                onChange={(e) =>
                  setRedeemPoints(
                    Math.max(0, Math.min(selectedCustomer.points, Number(e.target.value) || 0))
                  )
                }
                className="w-14 h-6 px-1.5 text-center bg-slate-50 border border-slate-200 rounded tabular-nums"
              />
            </div>
          </div>
        )}

        <div className="text-xs space-y-1 pt-0.5">
          <div className="flex justify-between text-slate-600">
            <span>جمع اقلام</span>
            <span className="tabular-nums">{formatToman(subtotal)}</span>
          </div>
          {festivalDiscount > 0 && appliedFestival && (
            <div className="flex justify-between text-teal-700">
              <span>جشنواره {appliedFestival.fest.title}</span>
              <span className="tabular-nums">-{formatToman(festivalDiscount)}</span>
            </div>
          )}
          {manualDiscount + loyaltyAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>تخفیف دستی و امتیاز</span>
              <span className="tabular-nums">-{formatToman(manualDiscount + loyaltyAmount)}</span>
            </div>
          )}
          {orderType === 'dine_in' && (
            <div className="flex items-center justify-between text-slate-500">
              <div className="flex items-center gap-1.5">
                <span>حق سرویس</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={serviceOverrideInput !== '' ? serviceOverrideInput : db.settings.serviceChargePercent}
                  onChange={(e) => setServiceOverrideInput(e.target.value)}
                  className="w-11 h-5 px-1 text-[10px] text-center bg-white border border-slate-200 rounded tabular-nums"
                />
                <span>٪</span>
              </div>
              <span className="tabular-nums">{formatToman(serviceCharge)}</span>
            </div>
          )}
          {liveMusicFee > 0 && (
            <div className="flex justify-between text-teal-800">
              <span>ورودی موسیقی زنده ({formatNumber(liveMusicGuests)} نفر)</span>
              <span className="tabular-nums">{formatToman(liveMusicFee)}</span>
            </div>
          )}
          {deliveryFee > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>هزینه ارسال پیک</span>
              <span className="tabular-nums">{formatToman(deliveryFee)}</span>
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
          {estimatedPointsEarned > 0 && (
            <div className="flex justify-between text-[11px] text-teal-700 font-semibold">
              <span>
                امتیاز قابل دریافت{bonusPointsMultiplier > 1 ? ` (ضریب ${formatNumber(bonusPointsMultiplier)}×)` : ''}
              </span>
              <span className="tabular-nums">+{formatNumber(estimatedPointsEarned)} امتیاز</span>
            </div>
          )}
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
              className={`h-8 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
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
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          ثبت، صف بله و چاپ کانترها
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-[calc(100vh-116px)] flex flex-col lg:flex-row gap-5">
      {/* Left: Touch Menu Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Search + Display Mode + Categories */}
        <div className="flex flex-col gap-2.5 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی نام غذا یا کد..."
                className="w-full h-10 pr-9 pl-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
              />
            </div>

            {/* POS Display Mode Switcher */}
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg mr-auto">
              <button
                onClick={() => updateDisplayModes({ pos: 'grid' })}
                title="کارت تصویری"
                className={`p-1.5 rounded-md cursor-pointer ${
                  displayMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => updateDisplayModes({ pos: 'compact' })}
                title="کارت فشرده"
                className={`p-1.5 rounded-md cursor-pointer ${
                  displayMode === 'compact' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                <Rows3 className="w-4 h-4" />
              </button>
              <button
                onClick={() => updateDisplayModes({ pos: 'list' })}
                title="لیست سریع"
                className={`p-1.5 rounded-md cursor-pointer ${
                  displayMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveCatId('all')}
              className={`h-9 px-3.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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
                className={`h-9 px-3.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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

        {/* Smart Recommended Order Bar */}
        {recommendedItems.items.length > 0 && (
          <div className="mb-3 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-800 shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              {recommendedItems.isPersonal
                ? `پیشنهادی برای ${selectedCustomer?.name}:`
                : 'پرفروش‌ترین و پیشنهادی:'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {recommendedItems.items.map(({ item, qty }) => (
                <button
                  key={item.id}
                  onClick={() => handleTapItem(item)}
                  className="h-7 px-2.5 text-[11px] font-semibold bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-teal-400 text-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{item.name}</span>
                  <span className="text-[10px] text-slate-400 tabular-nums">({formatNumber(qty)}×)</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Menu Items View based on POS Display Mode */}
        <div className="flex-1 overflow-y-auto pl-1 pb-20 lg:pb-2">
          {displayMode === 'grid' && (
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
                        {formatShortToman(item.price)}{' '}
                        <span className="font-normal text-[10px] text-slate-500">تومان</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {displayMode === 'compact' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-2.5">
              {filteredItems.map((item) => {
                const inCartQty = cart
                  .filter((c) => c.menuItemId === item.id)
                  .reduce((s, c) => s + c.quantity, 0);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleTapItem(item)}
                    className="relative text-right bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-3 flex flex-col justify-between min-h-[86px] transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {inCartQty > 0 && (
                      <span className="absolute top-2 left-2 bg-teal-700 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center tabular-nums">
                        {formatNumber(inCartQty)}
                      </span>
                    )}
                    <div>
                      <div className="text-xs font-bold text-slate-900 line-clamp-2 pl-5">{item.name}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {stationName(item.stationId)}
                      </div>
                    </div>
                    <div className="text-xs font-extrabold text-teal-800 tabular-nums mt-2">
                      {formatShortToman(item.price)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {displayMode === 'list' && (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
              {filteredItems.map((item) => {
                const inCartQty = cart
                  .filter((c) => c.menuItemId === item.id)
                  .reduce((s, c) => s + c.quantity, 0);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleTapItem(item)}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-teal-50/50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900">{item.name}</span>
                      <span className="text-[11px] text-slate-400 mx-1.5">·</span>
                      <span className="text-[11px] text-slate-500">{stationName(item.stationId)}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {inCartQty > 0 && (
                        <span className="text-xs font-bold text-teal-700 tabular-nums">
                          {formatNumber(inCartQty)}×
                        </span>
                      )}
                      <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                        {formatToman(item.price)}
                      </span>
                      <Plus className="w-4 h-4 text-teal-700" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Cart Sidebar */}
      <div className="hidden lg:block w-[368px] shrink-0 h-full">{renderCartPanel()}</div>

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
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">توضیح و شرح‌های تکراری برای آشپزخانه</label>
                <div className="flex flex-wrap gap-1.5">
                  {db.presetFoodNotes.map((pn) => {
                    const active = itemNote.includes(pn);
                    return (
                      <button
                        key={pn}
                        type="button"
                        onClick={() => {
                          const parts = itemNote
                            .split('،')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const next = active ? parts.filter((s) => s !== pn) : [...parts, pn];
                          setItemNote(next.join('، '));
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
