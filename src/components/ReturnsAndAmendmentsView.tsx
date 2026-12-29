import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileEdit,
  PackageX,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  Undo2,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { WarehouseDocLine } from '../types/restaurant';
import {
  formatDateTime,
  formatNumber,
  formatToman,
  RETURN_TYPE_LABELS,
  SYNC_STATUS_LABELS,
  TAX_PATTERN_LABELS,
  WAREHOUSE_DOC_LABELS,
} from '../utils/format';

type ReturnTab = 'sales_return' | 'purchase_return' | 'warehouse_amendment' | 'tax_amendment';

export function ReturnsAndAmendmentsView() {
  const {
    db,
    activeBranchId,
    createSalesReturn,
    createPurchaseReturn,
    createWarehouseAmendment,
    createTaxAmendmentInvoice,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<ReturnTab>('sales_return');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'sales_return' | 'purchase_return'>('all');

  // Sales return state
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [salesReturnQty, setSalesReturnQty] = useState<Record<string, number>>({});
  const [salesReason, setSalesReason] = useState('');

  // Purchase return state
  const [selectedPoId, setSelectedPoId] = useState('');
  const [purchaseReturnQty, setPurchaseReturnQty] = useState<Record<string, number>>({});
  const [purchaseReason, setPurchaseReason] = useState('');

  // Warehouse amendment state
  const [selectedWhDocId, setSelectedWhDocId] = useState('');
  const [whLines, setWhLines] = useState<WarehouseDocLine[]>([]);
  const [whReason, setWhReason] = useState('');

  // Tax amendment state
  const [selectedTaxId, setSelectedTaxId] = useState('');
  const [taxSubtotal, setTaxSubtotal] = useState('');
  const [taxDiscount, setTaxDiscount] = useState('');
  const [taxServiceCharge, setTaxServiceCharge] = useState('');
  const [taxReason, setTaxReason] = useState('');

  const matchesBranch = (branchId?: string) =>
    activeBranchId === 'all' || !branchId || branchId === activeBranchId;

  const eligibleOrders = useMemo(
    () =>
      db.orders
        .filter((o) => o.status !== 'cancelled' && !o.isHidden && matchesBranch(o.branchId))
        .slice(0, 100),
    [db.orders, activeBranchId]
  );

  const eligiblePos = useMemo(
    () =>
      db.purchaseOrders
        .filter((p) => p.status !== 'cancelled' && !p.isReturn && !p.isHidden && matchesBranch(p.branchId))
        .slice(0, 100),
    [db.purchaseOrders, activeBranchId]
  );

  const eligibleWhDocs = useMemo(
    () =>
      db.warehouseDocs
        .filter((d) => !d.isHidden && matchesBranch(d.branchId))
        .slice(0, 100),
    [db.warehouseDocs, activeBranchId]
  );

  const eligibleTaxInvoices = useMemo(
    () =>
      db.taxInvoices
        .filter((inv) => inv.status !== 'cancelled' && !inv.isHidden && matchesBranch(inv.branchId))
        .slice(0, 100),
    [db.taxInvoices, activeBranchId]
  );

  const selectedOrder = eligibleOrders.find((o) => o.id === selectedOrderId);
  const selectedPo = eligiblePos.find((p) => p.id === selectedPoId);
  const selectedWhDoc = eligibleWhDocs.find((d) => d.id === selectedWhDocId);
  const selectedTaxInv = eligibleTaxInvoices.find((inv) => inv.id === selectedTaxId);

  const filteredReturns = useMemo(
    () =>
      db.returns
        .filter((r) => matchesBranch(r.branchId))
        .filter((r) => historyFilter === 'all' || r.type === historyFilter),
    [db.returns, activeBranchId, historyFilter]
  );

  const amendedWhDocs = useMemo(
    () => db.warehouseDocs.filter((d) => Boolean(d.isAmendmentOfId) && matchesBranch(d.branchId)),
    [db.warehouseDocs, activeBranchId]
  );

  const amendedTaxInvoices = useMemo(
    () => db.taxInvoices.filter((inv) => Boolean(inv.isAmendmentOfId) && matchesBranch(inv.branchId)),
    [db.taxInvoices, activeBranchId]
  );

  const totalSalesReturnAmount = useMemo(
    () => db.returns.filter((r) => r.type === 'sales_return' && matchesBranch(r.branchId)).reduce((s, r) => s + r.totalAmount, 0),
    [db.returns, activeBranchId]
  );

  const totalPurchaseReturnAmount = useMemo(
    () => db.returns.filter((r) => r.type === 'purchase_return' && matchesBranch(r.branchId)).reduce((s, r) => s + r.totalAmount, 0),
    [db.returns, activeBranchId]
  );

  const pendingSqlCount = useMemo(
    () =>
      db.returns.filter((r) => r.syncStatus !== 'committed').length +
      amendedWhDocs.filter((d) => d.syncStatus !== 'committed').length +
      amendedTaxInvoices.filter((t) => t.syncStatus !== 'committed').length,
    [db.returns, amendedWhDocs, amendedTaxInvoices]
  );

  const handleSelectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    const ord = eligibleOrders.find((o) => o.id === orderId);
    const initial: Record<string, number> = {};
    if (ord) {
      ord.items.forEach((it) => {
        initial[it.lineId] = 0;
      });
    }
    setSalesReturnQty(initial);
  };

  const salesReturnPreviewSubtotal = useMemo(() => {
    if (!selectedOrder) return 0;
    return selectedOrder.items.reduce((sum, it) => {
      const qty = Math.min(it.quantity, Math.max(0, Number(salesReturnQty[it.lineId] || 0)));
      return sum + qty * it.unitPrice;
    }, 0);
  }, [selectedOrder, salesReturnQty]);

  const salesReturnPreviewTax = Math.round((salesReturnPreviewSubtotal * (db.settings.taxPercent || 0)) / 100);
  const salesReturnPreviewTotal = salesReturnPreviewSubtotal + salesReturnPreviewTax;

  const handleSubmitSalesReturn = () => {
    if (!selectedOrder) {
      notify('لطفاً ابتدا فاکتور فروش را انتخاب کنید.', 'warning');
      return;
    }
    const lines = selectedOrder.items
      .map((it) => ({
        menuItemId: it.menuItemId,
        name: it.name,
        quantity: Math.min(it.quantity, Math.max(0, Number(salesReturnQty[it.lineId] || 0))),
        unitPrice: it.unitPrice,
      }))
      .filter((l) => l.quantity > 0);
    if (lines.length === 0) {
      notify('حداقل تعداد یک قلم کالا برای برگشت باید بیشتر از صفر باشد.', 'warning');
      return;
    }
    if (!salesReason.trim()) {
      notify('ذکر علت برگشت از فروش الزامی است.', 'warning');
      return;
    }
    const created = createSalesReturn({
      orderId: selectedOrder.id,
      reason: salesReason.trim(),
      lines,
    });
    if (created) {
      setSelectedOrderId('');
      setSalesReturnQty({});
      setSalesReason('');
    }
  };

  const handleSelectPo = (poId: string) => {
    setSelectedPoId(poId);
    const po = eligiblePos.find((p) => p.id === poId);
    const initial: Record<string, number> = {};
    if (po) {
      po.lines.forEach((ln) => {
        initial[ln.ingredientId] = 0;
      });
    }
    setPurchaseReturnQty(initial);
  };

  const purchaseReturnPreviewSubtotal = useMemo(() => {
    if (!selectedPo) return 0;
    return selectedPo.lines.reduce((sum, ln) => {
      const qty = Math.min(ln.quantity, Math.max(0, Number(purchaseReturnQty[ln.ingredientId] || 0)));
      return sum + qty * ln.unitCost;
    }, 0);
  }, [selectedPo, purchaseReturnQty]);

  const purchaseReturnPreviewTax = selectedPo?.includeVat
    ? Math.round((purchaseReturnPreviewSubtotal * (db.settings.taxPercent || 0)) / 100)
    : 0;
  const purchaseReturnPreviewTotal = purchaseReturnPreviewSubtotal + purchaseReturnPreviewTax;

  const handleSubmitPurchaseReturn = () => {
    if (!selectedPo) {
      notify('لطفاً ابتدا فاکتور خرید را انتخاب کنید.', 'warning');
      return;
    }
    const lines = selectedPo.lines
      .map((ln) => ({
        ingredientId: ln.ingredientId,
        name: ln.ingredientName,
        unit: ln.unit,
        quantity: Math.min(ln.quantity, Math.max(0, Number(purchaseReturnQty[ln.ingredientId] || 0))),
        unitCost: ln.unitCost,
      }))
      .filter((l) => l.quantity > 0);
    if (lines.length === 0) {
      notify('حداقل مقدار یک قلم برای برگشت از خرید باید بیشتر از صفر باشد.', 'warning');
      return;
    }
    if (!purchaseReason.trim()) {
      notify('ذکر علت برگشت از خرید الزامی است.', 'warning');
      return;
    }
    const created = createPurchaseReturn({
      poId: selectedPo.id,
      reason: purchaseReason.trim(),
      lines,
    });
    if (created) {
      setSelectedPoId('');
      setPurchaseReturnQty({});
      setPurchaseReason('');
    }
  };

  const handleSelectWhDoc = (docId: string) => {
    setSelectedWhDocId(docId);
    const doc = eligibleWhDocs.find((d) => d.id === docId);
    setWhLines(doc ? doc.lines.map((l) => ({ ...l })) : []);
  };

  const handleUpdateWhLineQty = (idx: number, qty: number) => {
    const safeQty = Number.isFinite(qty) ? Math.max(0, qty) : 0;
    setWhLines((prev) =>
      prev.map((l, i) =>
        i === idx ? { ...l, quantity: safeQty, totalCost: Math.round(safeQty * l.unitCost) } : l
      )
    );
  };

  const handleSubmitWhAmendment = () => {
    if (!selectedWhDoc) {
      notify('لطفاً ابتدا حواله یا رسید انبار را انتخاب کنید.', 'warning');
      return;
    }
    if (!whReason.trim()) {
      notify('ذکر علت اصلاح سند انبار الزامی است.', 'warning');
      return;
    }
    createWarehouseAmendment({
      originalDocId: selectedWhDoc.id,
      reason: whReason.trim(),
      lines: whLines,
    });
    setSelectedWhDocId('');
    setWhLines([]);
    setWhReason('');
  };

  const handleSelectTaxInv = (invId: string) => {
    setSelectedTaxId(invId);
    const inv = eligibleTaxInvoices.find((t) => t.id === invId);
    if (inv) {
      setTaxSubtotal(String(inv.subtotal));
      setTaxDiscount(String(inv.discount));
      setTaxServiceCharge(String(inv.serviceCharge));
    } else {
      setTaxSubtotal('');
      setTaxDiscount('');
      setTaxServiceCharge('');
    }
  };

  const taxPreview = useMemo(() => {
    if (!selectedTaxInv) return null;
    const sub = Math.max(0, Number(taxSubtotal) || 0);
    const disc = Math.max(0, Number(taxDiscount) || 0);
    const svc = Math.max(0, Number(taxServiceCharge) || 0);
    const taxable = Math.max(0, sub - disc + svc);
    const vat = Math.round((taxable * selectedTaxInv.vatRate) / 100);
    const municipal = Math.round((taxable * selectedTaxInv.municipalRate) / 100);
    const total = taxable + vat + municipal;
    const diff = total - selectedTaxInv.totalAmount;
    return { taxable, vat, municipal, total, diff };
  }, [selectedTaxInv, taxSubtotal, taxDiscount, taxServiceCharge]);

  const handleSubmitTaxAmendment = () => {
    if (!selectedTaxInv) {
      notify('لطفاً صورتحساب مالیاتی مرجع را انتخاب کنید.', 'warning');
      return;
    }
    if (!taxReason.trim()) {
      notify('ذکر علت صدور صورتحساب اصلاحی مودیان الزامی است.', 'warning');
      return;
    }
    const created = createTaxAmendmentInvoice({
      originalInvoiceId: selectedTaxInv.id,
      reason: taxReason.trim(),
      newSubtotal: Math.max(0, Number(taxSubtotal) || 0),
      newDiscount: Math.max(0, Number(taxDiscount) || 0),
      newServiceCharge: Math.max(0, Number(taxServiceCharge) || 0),
    });
    if (created) {
      setSelectedTaxId('');
      setTaxSubtotal('');
      setTaxDiscount('');
      setTaxServiceCharge('');
      setTaxReason('');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">جمع برگشت از فروش</div>
          <div className="mt-1.5 text-xl font-black text-slate-900 tabular-nums">
            {formatToman(totalSalesReturnAmount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {formatNumber(db.returns.filter((r) => r.type === 'sales_return').length)} سند ثبت‌شده
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">جمع برگشت از خرید</div>
          <div className="mt-1.5 text-xl font-black text-slate-900 tabular-nums">
            {formatToman(totalPurchaseReturnAmount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {formatNumber(db.returns.filter((r) => r.type === 'purchase_return').length)} سند ثبت‌شده
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">اصلاحیه‌های انبار و مالیاتی</div>
          <div className="mt-1.5 text-xl font-black text-slate-900 tabular-nums">
            {formatNumber(amendedWhDocs.length + amendedTaxInvoices.length)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {formatNumber(amendedWhDocs.length)} حواله · {formatNumber(amendedTaxInvoices.length)} مودیان
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">در انتظار شماره سند SQL</div>
          <div className="mt-1.5 text-xl font-black text-amber-700 tabular-nums">
            {formatNumber(pendingSqlCount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            قفل حذف تا تأیید نهایی سرور
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'sales_return', label: 'برگشت از فروش', icon: Undo2 },
            { id: 'purchase_return', label: 'برگشت از خرید', icon: ShoppingBag },
            { id: 'warehouse_amendment', label: 'اصلاح حواله و سند انبار', icon: PackageX },
            { id: 'tax_amendment', label: 'اصلاحیه مالیاتی مودیان', icon: ReceiptText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Sales Return Form */}
      {tab === 'sales_return' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">ثبت سند برگشت از فروش</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                با ثبت برگشت از فروش، سند حسابداری معکوس (حساب ۴۹۸)، رسید برگشت کالا به انبار و صف ارسال به سرور SQL به صورت خودکار ایجاد می‌شود.
              </p>
            </div>
            <RotateCcw className="w-5 h-5 text-teal-700 shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">انتخاب فاکتور فروش مرجع</span>
              <select
                value={selectedOrderId}
                onChange={(e) => handleSelectOrder(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="">-- انتخاب فاکتور --</option>
                {eligibleOrders.map((ord) => (
                  <option key={ord.id} value={ord.id}>
                    #{ord.orderNumber} · {ord.customerName || 'مشتری حضوری'} · {formatToman(ord.total)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">علت برگشت از فروش</span>
              <input
                value={salesReason}
                onChange={(e) => setSalesReason(e.target.value)}
                placeholder="مثلاً: ایراد کیفیت غذا، انصراف مشتری، خطای ثبت..."
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {selectedOrder && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">نام آیتم</th>
                      <th className="py-2.5 px-4">قیمت واحد</th>
                      <th className="py-2.5 px-4">تعداد در فاکتور</th>
                      <th className="py-2.5 px-4 w-36">تعداد برگشتی</th>
                      <th className="py-2.5 px-4 text-left">جمع برگشتی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedOrder.items.map((it) => {
                      const q = Math.min(it.quantity, Math.max(0, Number(salesReturnQty[it.lineId] || 0)));
                      return (
                        <tr key={it.lineId}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{it.name}</td>
                          <td className="py-2.5 px-4 tabular-nums text-slate-600">{formatToman(it.unitPrice)}</td>
                          <td className="py-2.5 px-4 tabular-nums">{formatNumber(it.quantity)}</td>
                          <td className="py-2.5 px-4">
                            <input
                              type="number"
                              min={0}
                              max={it.quantity}
                              value={q}
                              onChange={(e) =>
                                setSalesReturnQty((prev) => ({
                                  ...prev,
                                  [it.lineId]: Math.min(it.quantity, Math.max(0, Number(e.target.value) || 0)),
                                }))
                              }
                              className="w-24 h-8 px-2 text-xs border border-slate-200 rounded-md tabular-nums"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-left font-bold tabular-nums text-slate-900">
                            {formatToman(q * it.unitPrice)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="flex flex-wrap items-center gap-6 text-xs">
                  <div>
                    <span className="text-slate-500">جمع اقلام: </span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatToman(salesReturnPreviewSubtotal)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">مالیات ({formatNumber(db.settings.taxPercent)}٪): </span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatToman(salesReturnPreviewTax)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">مبلغ کل برگشتی: </span>
                    <span className="font-black text-teal-800 text-sm tabular-nums">{formatToman(salesReturnPreviewTotal)}</span>
                  </div>
                </div>
                <button
                  onClick={handleSubmitSalesReturn}
                  className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
                >
                  ثبت سند برگشت از فروش
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Purchase Return Form */}
      {tab === 'purchase_return' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">ثبت سند برگشت از خرید</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                موجودی مواد اولیه از انبار کسر شده و سند حسابداری تعدیل حساب تأمین‌کننده و مالیات خرید ثبت می‌گردد.
              </p>
            </div>
            <ShoppingBag className="w-5 h-5 text-teal-700 shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">انتخاب فاکتور خرید مرجع</span>
              <select
                value={selectedPoId}
                onChange={(e) => handleSelectPo(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="">-- انتخاب فاکتور خرید --</option>
                {eligiblePos.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} · {po.supplierName} · {formatToman(po.totalAmount)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">علت برگشت به تأمین‌کننده</span>
              <input
                value={purchaseReason}
                onChange={(e) => setPurchaseReason(e.target.value)}
                placeholder="مثلاً: تاریخ مصرف نامعتبر، عدم تطابق وزن یا کیفیت..."
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {selectedPo && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">کالا / ماده اولیه</th>
                      <th className="py-2.5 px-4">واحد</th>
                      <th className="py-2.5 px-4">فی خرید</th>
                      <th className="py-2.5 px-4">مقدار خریداری‌شده</th>
                      <th className="py-2.5 px-4 w-36">مقدار برگشتی</th>
                      <th className="py-2.5 px-4 text-left">جمع برگشتی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPo.lines.map((ln) => {
                      const q = Math.min(ln.quantity, Math.max(0, Number(purchaseReturnQty[ln.ingredientId] || 0)));
                      return (
                        <tr key={ln.ingredientId}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{ln.ingredientName}</td>
                          <td className="py-2.5 px-4 text-slate-600">{ln.unit}</td>
                          <td className="py-2.5 px-4 tabular-nums">{formatToman(ln.unitCost)}</td>
                          <td className="py-2.5 px-4 tabular-nums">{formatNumber(ln.quantity)}</td>
                          <td className="py-2.5 px-4">
                            <input
                              type="number"
                              min={0}
                              max={ln.quantity}
                              step="0.1"
                              value={q}
                              onChange={(e) =>
                                setPurchaseReturnQty((prev) => ({
                                  ...prev,
                                  [ln.ingredientId]: Math.min(ln.quantity, Math.max(0, Number(e.target.value) || 0)),
                                }))
                              }
                              className="w-24 h-8 px-2 text-xs border border-slate-200 rounded-md tabular-nums"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-left font-bold tabular-nums text-slate-900">
                            {formatToman(q * ln.unitCost)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="flex flex-wrap items-center gap-6 text-xs">
                  <div>
                    <span className="text-slate-500">خالص برگشتی: </span>
                    <span className="font-bold tabular-nums">{formatToman(purchaseReturnPreviewSubtotal)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">مالیات خرید: </span>
                    <span className="font-bold tabular-nums">{formatToman(purchaseReturnPreviewTax)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">مبلغ کل برگشت از خرید: </span>
                    <span className="font-black text-teal-800 text-sm tabular-nums">{formatToman(purchaseReturnPreviewTotal)}</span>
                  </div>
                </div>
                <button
                  onClick={handleSubmitPurchaseReturn}
                  className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
                >
                  ثبت سند برگشت از خرید
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Warehouse Voucher Amendment */}
      {tab === 'warehouse_amendment' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">اصلاح حواله و رسیدهای صادرشده انبار</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                سند اصلی بدون تغییر آرشیو می‌شود و سند اصلاحی جدید همراه با تعدیل خودکار موجودی کالا و ارسال به صف سرور SQL صادر خواهد شد.
              </p>
            </div>
            <FileEdit className="w-5 h-5 text-teal-700 shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">انتخاب سند انبار (حواله / رسید / ضایعات)</span>
              <select
                value={selectedWhDocId}
                onChange={(e) => handleSelectWhDoc(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="">-- انتخاب سند انبار --</option>
                {eligibleWhDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.docNumber} · {WAREHOUSE_DOC_LABELS[doc.type]} · {formatToman(doc.totalValue)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">علت اصلاح سند انبار</span>
              <input
                value={whReason}
                onChange={(e) => setWhReason(e.target.value)}
                placeholder="مثلاً: مغایرت باسکول هنگام تحویل، اصلاح مقدار مصرفی..."
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {selectedWhDoc && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">کالا</th>
                      <th className="py-2.5 px-4">واحد</th>
                      <th className="py-2.5 px-4">مقدار قبلی</th>
                      <th className="py-2.5 px-4 w-36">مقدار اصلاح‌شده</th>
                      <th className="py-2.5 px-4">تفاوت</th>
                      <th className="py-2.5 px-4 text-left">ارزش جدید</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {whLines.map((ln, idx) => {
                      const origQty = selectedWhDoc.lines[idx]?.quantity ?? 0;
                      const diff = ln.quantity - origQty;
                      return (
                        <tr key={`${ln.ingredientId}-${idx}`}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{ln.ingredientName}</td>
                          <td className="py-2.5 px-4 text-slate-600">{ln.unit}</td>
                          <td className="py-2.5 px-4 tabular-nums">{formatNumber(origQty)}</td>
                          <td className="py-2.5 px-4">
                            <input
                              type="number"
                              min={0}
                              step="0.1"
                              value={ln.quantity}
                              onChange={(e) => handleUpdateWhLineQty(idx, Number(e.target.value))}
                              className="w-24 h-8 px-2 text-xs border border-slate-200 rounded-md tabular-nums"
                            />
                          </td>
                          <td
                            className={`py-2.5 px-4 font-bold tabular-nums ${
                              diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-red-600' : 'text-slate-400'
                            }`}
                          >
                            {diff > 0 ? '+' : ''}
                            {formatNumber(diff)}
                          </td>
                          <td className="py-2.5 px-4 text-left font-bold tabular-nums">
                            {formatToman(ln.totalCost)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={handleSubmitWhAmendment}
                  className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
                >
                  صدور سند اصلاحی حواله / رسید
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tax Invoice Amendment */}
      {tab === 'tax_amendment' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">صدور صورتحساب اصلاحی سامانه مودیان</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                شناسه مالیاتی جدید با مرجعیت صورتحساب اصلی صادر و اختلاف مبلغ و مالیات در دفتر روزنامه ثبت می‌گردد.
              </p>
            </div>
            <ReceiptText className="w-5 h-5 text-teal-700 shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">صورتحساب مالیاتی مرجع</span>
              <select
                value={selectedTaxId}
                onChange={(e) => handleSelectTaxInv(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="">-- انتخاب صورتحساب --</option>
                {eligibleTaxInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    سریال {inv.invoiceSerial} · {inv.buyerName} · {TAX_PATTERN_LABELS[inv.pattern]} · {formatToman(inv.totalAmount)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">علت صدور اصلاحیه مالیاتی</span>
              <input
                value={taxReason}
                onChange={(e) => setTaxReason(e.target.value)}
                placeholder="مثلاً: تغییر تخفیف، اصلاح حق سرویس یا برگشت بخشی از فاکتور..."
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {selectedTaxInv && taxPreview && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">جمع فروش جدید (تومان)</span>
                  <input
                    type="number"
                    min={0}
                    value={taxSubtotal}
                    onChange={(e) => setTaxSubtotal(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">تخفیف جدید (تومان)</span>
                  <input
                    type="number"
                    min={0}
                    value={taxDiscount}
                    onChange={(e) => setTaxDiscount(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">حق سرویس جدید (تومان)</span>
                  <input
                    type="number"
                    min={0}
                    value={taxServiceCharge}
                    onChange={(e) => setTaxServiceCharge(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
                <div className="flex flex-wrap items-center gap-5">
                  <div>
                    <span className="text-slate-500">مبلغ مشمول: </span>
                    <span className="font-bold tabular-nums">{formatToman(taxPreview.taxable)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">مالیات ارزش افزوده: </span>
                    <span className="font-bold tabular-nums">{formatToman(taxPreview.vat)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">عوارض شهرداری: </span>
                    <span className="font-bold tabular-nums">{formatToman(taxPreview.municipal)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">جمع جدید: </span>
                    <span className="font-black text-slate-900 tabular-nums">{formatToman(taxPreview.total)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">اختلاف با سند قبلی: </span>
                    <span
                      className={`font-black tabular-nums ${
                        taxPreview.diff > 0 ? 'text-emerald-700' : taxPreview.diff < 0 ? 'text-red-600' : 'text-slate-500'
                      }`}
                    >
                      {taxPreview.diff > 0 ? '+' : ''}
                      {formatToman(taxPreview.diff)}
                    </span>
                  </div>
                </div>
                <button
                  onClick={handleSubmitTaxAmendment}
                  className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
                >
                  صدور صورتحساب اصلاحی مودیان
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Returns History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-extrabold text-slate-900">تاریخچه اسناد برگشت از خرید و فروش</h3>
          <div className="flex gap-1.5">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'sales_return', label: 'برگشت از فروش' },
                { id: 'purchase_return', label: 'برگشت از خرید' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setHistoryFilter(f.id)}
                className={`h-7 px-3 rounded-md text-[11px] font-bold cursor-pointer ${
                  historyFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 px-4">شماره برگشت</th>
                <th className="py-2.5 px-4">نوع سند</th>
                <th className="py-2.5 px-4">سند مرجع</th>
                <th className="py-2.5 px-4">طرف حساب</th>
                <th className="py-2.5 px-4">علت</th>
                <th className="py-2.5 px-4 text-left">مبلغ کل</th>
                <th className="py-2.5 px-4">وضعیت SQL</th>
                <th className="py-2.5 px-4">زمان ثبت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReturns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    هنوز سند برگشت از خرید یا فروشی ثبت نشده است.
                  </td>
                </tr>
              ) : (
                filteredReturns.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{r.returnNumber}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-700">{RETURN_TYPE_LABELS[r.type]}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{r.originalDocNumber}</td>
                    <td className="py-2.5 px-4 text-slate-800">{r.partyName}</td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">{r.reason}</td>
                    <td className="py-2.5 px-4 text-left font-bold tabular-nums text-slate-900">
                      {formatToman(r.totalAmount)}
                    </td>
                    <td className="py-2.5 px-4">
                      {r.sqlDocNumber ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-mono font-bold text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {r.sqlDocNumber}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-semibold text-[11px]">
                          <Clock className="w-3.5 h-3.5" />
                          {SYNC_STATUS_LABELS[r.syncStatus || 'queued_offline']}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Amended Warehouse & Tax Sub-tables */}
      {(amendedWhDocs.length > 0 || amendedTaxInvoices.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-extrabold text-slate-900">
              اسناد اصلاحی انبار ({formatNumber(amendedWhDocs.length)})
            </div>
            <div className="divide-y divide-slate-100">
              {amendedWhDocs.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">موردی ثبت نشده است.</div>
              ) : (
                amendedWhDocs.slice(0, 20).map((doc) => (
                  <div key={doc.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-slate-900">{doc.docNumber}</div>
                      <div className="text-slate-500 truncate mt-0.5">{doc.reason}</div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="font-bold tabular-nums text-slate-900">{formatToman(doc.totalValue)}</div>
                      <div className="text-[11px] font-mono text-emerald-700">
                        {doc.sqlDocNumber || SYNC_STATUS_LABELS[doc.syncStatus || 'queued_offline']}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-extrabold text-slate-900">
              صورتحساب‌های اصلاحی مودیان ({formatNumber(amendedTaxInvoices.length)})
            </div>
            <div className="divide-y divide-slate-100">
              {amendedTaxInvoices.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">موردی ثبت نشده است.</div>
              ) : (
                amendedTaxInvoices.slice(0, 20).map((inv) => (
                  <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-slate-900">سریال {inv.invoiceSerial}</div>
                      <div className="text-slate-500 truncate mt-0.5">
                        {inv.buyerName} · {inv.notes || 'اصلاحیه مالیاتی'}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="font-bold tabular-nums text-slate-900">{formatToman(inv.totalAmount)}</div>
                      <div className="text-[11px] font-mono text-emerald-700">
                        {inv.sqlDocNumber || SYNC_STATUS_LABELS[inv.syncStatus || 'queued_offline']}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
