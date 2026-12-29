import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Edit3,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import { DocumentLayoutModal } from './DocumentLayoutModal';
import { useRestaurant } from '../context/RestaurantContext';
import type {
  Branch,
  Warehouse,
  WarehouseDocLine,
  WarehouseDocType,
  WarehouseType,
} from '../types/restaurant';
import {
  formatNumber,
  formatToman,
  PO_STATUS_LABELS,
  WAREHOUSE_DOC_LABELS,
  WAREHOUSE_TYPE_LABELS,
} from '../utils/format';

type TabId = 'procurement' | 'vouchers' | 'branches';

interface DraftLine {
  ingredientId: string;
  quantity: number;
  unitCost: number;
}

export function ProcurementWarehouseView() {
  const {
    db,
    activeBranchId,
    createPurchaseOrder,
    receivePurchaseOrder,
    createWarehouseDocument,
    upsertBranch,
    upsertWarehouse,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<TabId>('procurement');
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | WarehouseDocType>('all');
  const [layoutDoc, setLayoutDoc] = useState<{ kind: 'warehouse_doc' | 'purchase_order'; id: string; mode: 'view' | 'edit' } | null>(null);

  // Purchase Order Modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poForm, setPoForm] = useState({
    supplierName: '',
    supplierEconomicCode: '',
    branchId: db.branches[0]?.id || '',
    warehouseId: db.warehouses[0]?.id || '',
    paymentAccountCode: '201',
    includeVat: true,
    note: '',
  });
  const [poLines, setPoLines] = useState<DraftLine[]>([
    { ingredientId: db.ingredients[0]?.id || '', quantity: 10, unitCost: db.ingredients[0]?.unitCost || 0 },
  ]);

  // Warehouse Voucher Modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docForm, setDocForm] = useState({
    type: 'receipt' as WarehouseDocType,
    branchId: db.branches[0]?.id || '',
    warehouseId: db.warehouses[0]?.id || '',
    targetWarehouseId: db.warehouses[1]?.id || '',
    supplierName: '',
    reason: '',
    note: '',
  });
  const [docLines, setDocLines] = useState<DraftLine[]>([
    { ingredientId: db.ingredients[0]?.id || '', quantity: 1, unitCost: db.ingredients[0]?.unitCost || 0 },
  ]);

  // Branch Modal
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | undefined>(undefined);
  const [branchForm, setBranchForm] = useState({
    code: '',
    name: '',
    city: 'تهران',
    address: '',
    phone: '',
    manager: '',
    active: true,
  });

  // Warehouse Modal
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [editingWhId, setEditingWhId] = useState<string | undefined>(undefined);
  const [whForm, setWhForm] = useState({
    code: '',
    name: '',
    branchId: db.branches[0]?.id || '',
    type: 'central' as WarehouseType,
    manager: '',
    active: true,
  });

  const branchMap = useMemo(() => new Map(db.branches.map((b) => [b.id, b.name])), [db.branches]);
  const warehouseMap = useMemo(() => new Map(db.warehouses.map((w) => [w.id, w.name])), [db.warehouses]);
  const ingMap = useMemo(() => new Map(db.ingredients.map((i) => [i.id, i])), [db.ingredients]);

  const metrics = useMemo(() => {
    const openPos = db.purchaseOrders.filter((p) => p.status === 'ordered');
    const totalOpenPoValue = openPos.reduce((s, p) => s + p.totalAmount, 0);
    const totalWasteValue = db.warehouseDocs
      .filter((d) => d.type === 'waste')
      .reduce((s, d) => s + d.totalValue, 0);
    return {
      openPos: openPos.length,
      totalOpenPoValue,
      totalWasteValue,
      branchesCount: db.branches.filter((b) => b.active).length,
      warehousesCount: db.warehouses.filter((w) => w.active).length,
    };
  }, [db.purchaseOrders, db.warehouseDocs, db.branches, db.warehouses]);

  const filteredDocs = useMemo(() => {
    return db.warehouseDocs.filter((d) => {
      if (d.isHidden) return false;
      if (activeBranchId !== 'all' && d.branchId !== activeBranchId) return false;
      return docTypeFilter === 'all' ? true : d.type === docTypeFilter;
    });
  }, [db.warehouseDocs, docTypeFilter, activeBranchId]);

  const toEnrichedLines = (drafts: DraftLine[]): WarehouseDocLine[] => {
    const out: WarehouseDocLine[] = [];
    for (const d of drafts) {
      const ing = ingMap.get(d.ingredientId);
      if (!ing || d.quantity <= 0) continue;
      const cost = d.unitCost >= 0 ? d.unitCost : ing.unitCost;
      out.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        quantity: Number(d.quantity),
        unit: ing.unit,
        unitCost: cost,
        totalCost: Math.round(Number(d.quantity) * cost),
      });
    }
    return out;
  };

  const openNewPo = () => {
    const firstIng = db.ingredients[0];
    setPoForm({
      supplierName: firstIng?.supplier || '',
      supplierEconomicCode: '',
      branchId: db.branches[0]?.id || '',
      warehouseId: db.warehouses[0]?.id || '',
      paymentAccountCode: '201',
      includeVat: true,
      note: '',
    });
    setPoLines(firstIng ? [{ ingredientId: firstIng.id, quantity: 10, unitCost: firstIng.unitCost }] : []);
    setPoModalOpen(true);
  };

  const handleSavePo = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = toEnrichedLines(poLines);
    if (!poForm.supplierName.trim() || !lines.length) {
      notify('نام تأمین‌کننده و حداقل یک ردیف کالا الزامی است.', 'error');
      return;
    }
    createPurchaseOrder({
      supplierName: poForm.supplierName.trim(),
      supplierEconomicCode: poForm.supplierEconomicCode.trim() || undefined,
      branchId: poForm.branchId,
      warehouseId: poForm.warehouseId,
      paymentAccountCode: poForm.paymentAccountCode,
      includeVat: poForm.includeVat,
      lines,
      note: poForm.note.trim() || undefined,
    });
    setPoModalOpen(false);
  };

  const openNewDoc = (presetType: WarehouseDocType = 'receipt') => {
    const firstIng = db.ingredients[0];
    setDocForm({
      type: presetType,
      branchId: db.branches[0]?.id || '',
      warehouseId: db.warehouses[0]?.id || '',
      targetWarehouseId: db.warehouses[1]?.id || db.warehouses[0]?.id || '',
      supplierName: '',
      reason: presetType === 'waste' ? 'فساد یا افت دمایی' : presetType === 'transfer' ? 'تأمین آشپزخانه' : '',
      note: '',
    });
    setDocLines(firstIng ? [{ ingredientId: firstIng.id, quantity: 1, unitCost: firstIng.unitCost }] : []);
    setDocModalOpen(true);
  };

  const handleSaveDoc = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = toEnrichedLines(docLines);
    if (!lines.length || !docForm.reason.trim()) {
      notify('ثبت شرح/علت و حداقل یک ردیف کالا الزامی است.', 'error');
      return;
    }
    if (docForm.type === 'transfer' && docForm.warehouseId === docForm.targetWarehouseId) {
      notify('انبار مبدأ و مقصد نباید یکسان باشند.', 'error');
      return;
    }
    createWarehouseDocument({
      type: docForm.type,
      branchId: docForm.branchId,
      warehouseId: docForm.warehouseId,
      targetWarehouseId: docForm.type === 'transfer' ? docForm.targetWarehouseId : undefined,
      supplierName: docForm.supplierName.trim() || undefined,
      reason: docForm.reason.trim(),
      lines,
      note: docForm.note.trim() || undefined,
    });
    setDocModalOpen(false);
  };

  const openNewBranch = () => {
    setEditingBranchId(undefined);
    setBranchForm({
      code: `BR-0${db.branches.length + 1}`,
      name: '',
      city: 'تهران',
      address: '',
      phone: '',
      manager: '',
      active: true,
    });
    setBranchModalOpen(true);
  };

  const openEditBranch = (b: Branch) => {
    setEditingBranchId(b.id);
    setBranchForm({
      code: b.code,
      name: b.name,
      city: b.city,
      address: b.address,
      phone: b.phone,
      manager: b.manager,
      active: b.active,
    });
    setBranchModalOpen(true);
  };

  const handleSaveBranch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchForm.name.trim()) return;
    upsertBranch({ id: editingBranchId, ...branchForm, name: branchForm.name.trim() });
    setBranchModalOpen(false);
  };

  const openNewWarehouse = () => {
    setEditingWhId(undefined);
    setWhForm({
      code: `WH-0${db.warehouses.length + 1}`,
      name: '',
      branchId: db.branches[0]?.id || '',
      type: 'branch_store',
      manager: '',
      active: true,
    });
    setWhModalOpen(true);
  };

  const openEditWarehouse = (w: Warehouse) => {
    setEditingWhId(w.id);
    setWhForm({
      code: w.code,
      name: w.name,
      branchId: w.branchId,
      type: w.type,
      manager: w.manager,
      active: w.active,
    });
    setWhModalOpen(true);
  };

  const handleSaveWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!whForm.name.trim()) return;
    upsertWarehouse({ id: editingWhId, ...whForm, name: whForm.name.trim() });
    setWhModalOpen(false);
  };

  const renderDraftLineEditor = (
    lines: DraftLine[],
    setLines: React.Dispatch<React.SetStateAction<DraftLine[]>>
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-700">اقلام کالا</span>
        <button
          type="button"
          onClick={() => {
            const first = db.ingredients[0];
            if (!first) return;
            setLines((prev) => [...prev, { ingredientId: first.id, quantity: 1, unitCost: first.unitCost }]);
          }}
          className="text-[11px] font-bold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          افزودن ردیف
        </button>
      </div>
      {lines.map((line, idx) => {
        const ing = ingMap.get(line.ingredientId);
        return (
          <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200">
            <div className="col-span-5">
              <select
                value={line.ingredientId}
                onChange={(e) => {
                  const chosen = ingMap.get(e.target.value);
                  setLines((prev) =>
                    prev.map((l, i) =>
                      i === idx
                        ? { ...l, ingredientId: e.target.value, unitCost: chosen?.unitCost ?? l.unitCost }
                        : l
                    )
                  );
                }}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded-md"
              >
                {db.ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-3">
              <input
                type="number"
                step="0.1"
                min="0.01"
                value={line.quantity}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l))
                  )
                }
                placeholder={ing?.unit || 'مقدار'}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded-md tabular-nums"
              />
            </div>
            <div className="col-span-3">
              <input
                type="number"
                min="0"
                value={line.unitCost}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, unitCost: Number(e.target.value) } : l))
                  )
                }
                placeholder="فی واحد"
                className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded-md tabular-nums"
              />
            </div>
            <div className="col-span-1 flex justify-center">
              <button
                type="button"
                onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                className="text-slate-400 hover:text-red-600 cursor-pointer"
                disabled={lines.length === 1}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
      <div className="text-left text-xs font-bold text-slate-900 tabular-nums pt-1">
        جمع کل: {formatToman(toEnrichedLines(lines).reduce((s, l) => s + l.totalCost, 0))}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">سفارش خرید باز</div>
          <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(metrics.openPos)} فقره
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {formatToman(metrics.totalOpenPoValue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">اسناد و حواله‌های ثبت‌شده</div>
          <div className="mt-1.5 text-xl font-extrabold text-teal-700 tabular-nums">
            {formatNumber(db.warehouseDocs.length)} سند
          </div>
          <div className="mt-1 text-[11px] text-slate-400">رسید، حواله، انتقال و ضایعات</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">مجموع ضایعات ثبت‌شده</div>
          <div className="mt-1.5 text-lg font-extrabold text-red-600 tabular-nums">
            {formatToman(metrics.totalWasteValue)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">با ثبت خودکار سند حسابداری ۵۰۵</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">شعب و انبارهای فعال</div>
          <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(metrics.branchesCount)} / {formatNumber(metrics.warehousesCount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">شعبه فعال · انبار متصل</div>
        </div>
      </div>

      {/* Tabs & Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'procurement' as TabId, label: 'خرید کالا و سفارش تأمین', icon: ShoppingCart },
            { id: 'vouchers' as TabId, label: 'رسید، حواله و ضایعات', icon: ArrowLeftRight },
            { id: 'branches' as TabId, label: 'مدیریت شعب و انبارها', icon: Building2 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'procurement' && (
            <button
              onClick={openNewPo}
              className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              ثبت سفارش خرید جدید
            </button>
          )}
          {tab === 'vouchers' && (
            <>
              <button
                onClick={() => openNewDoc('waste')}
                className="h-9 px-3.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                ثبت ضایعات
              </button>
              <button
                onClick={() => openNewDoc('receipt')}
                className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                ثبت رسید / حواله جدید
              </button>
            </>
          )}
          {tab === 'branches' && (
            <>
              <button
                onClick={openNewBranch}
                className="h-9 px-3.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                تعریف شعبه
              </button>
              <button
                onClick={openNewWarehouse}
                className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                تعریف انبار
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: PURCHASE ORDERS */}
      {tab === 'procurement' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">شماره سفارش</th>
                  <th className="py-3 px-4 font-semibold">تأمین‌کننده</th>
                  <th className="py-3 px-4 font-semibold">شعبه / انبار مقصد</th>
                  <th className="py-3 px-4 font-semibold">اقلام</th>
                  <th className="py-3 px-4 font-semibold">مبلغ (با ارزش افزوده)</th>
                  <th className="py-3 px-4 font-semibold">وضعیت</th>
                  <th className="py-3 px-4 font-semibold">اقدام</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.purchaseOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      هنوز سفارش خریدی ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  db.purchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900" dir="ltr">{po.poNumber}</div>
                        <div className="text-[11px] text-slate-500 font-mono" dir="ltr">{po.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{po.supplierName}</div>
                        {po.supplierEconomicCode && (
                          <div className="text-[11px] text-slate-500 font-mono" dir="ltr">{po.supplierEconomicCode}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {branchMap.get(po.branchId) || '—'} · {warehouseMap.get(po.warehouseId) || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-xs">
                        {po.lines.map((l) => `${l.ingredientName} (${formatNumber(l.quantity)} ${l.unit})`).join('، ')}
                      </td>
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900">{formatToman(po.totalAmount)}</div>
                        {po.vatAmount > 0 && (
                          <div className="text-[11px] text-teal-700">شامل {formatToman(po.vatAmount)} مالیات</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            po.status === 'received'
                              ? 'text-emerald-700'
                              : po.status === 'cancelled'
                                ? 'text-slate-400'
                                : 'text-amber-700'
                          }`}
                        >
                          {PO_STATUS_LABELS[po.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {po.status === 'ordered' ? (
                          <button
                            onClick={() => receivePurchaseOrder(po.id)}
                            className="h-8 px-3 text-[11px] font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            رسید کالا و ثبت سند
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">سند و رسید صادر شده</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: WAREHOUSE VOUCHERS (RECEIPT, ISSUE, TRANSFER, WASTE) */}
      {tab === 'vouchers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800">
              دفتر اسناد انبار (رسید، حواله مصرف، انتقال و ضایعات)
            </div>
            <select
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value as 'all' | WarehouseDocType)}
              className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="all">همه اسناد</option>
              <option value="receipt">رسید ورود کالا</option>
              <option value="issue">حواله خروج مصرفی</option>
              <option value="transfer">حواله انتقال بین انبارها</option>
              <option value="waste">سند ضایعات و دورریز</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">شماره سند</th>
                  <th className="py-3 px-4 font-semibold">نوع</th>
                  <th className="py-3 px-4 font-semibold">انبار / مسیر</th>
                  <th className="py-3 px-4 font-semibold">اقلام</th>
                  <th className="py-3 px-4 font-semibold">شرح / علت</th>
                  <th className="py-3 px-4 font-semibold">ارزش ریالی</th>
                  <th className="py-3 px-4 font-semibold text-center">چاپ / ویرایش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      سندی مطابق فیلتر یافت نشد.
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900" dir="ltr">{d.docNumber}</div>
                        <div className="text-[11px] text-slate-500 font-mono" dir="ltr">{d.date}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-bold">
                        <span
                          className={
                            d.type === 'receipt'
                              ? 'text-emerald-700'
                              : d.type === 'waste'
                                ? 'text-red-700'
                                : d.type === 'transfer'
                                  ? 'text-teal-700'
                                  : 'text-amber-700'
                          }
                        >
                          {WAREHOUSE_DOC_LABELS[d.type]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {warehouseMap.get(d.warehouseId) || '—'}
                        {d.targetWarehouseId ? ` ← ${warehouseMap.get(d.targetWarehouseId) || '—'}` : ''}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-xs">
                        {d.lines.map((l) => `${l.ingredientName} (${formatNumber(l.quantity)} ${l.unit})`).join('، ')}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{d.reason}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatToman(d.totalValue)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setLayoutDoc({ kind: 'warehouse_doc', id: d.id, mode: 'view' })}
                            className="h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded-md hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            چاپ
                          </button>
                          <button
                            onClick={() => setLayoutDoc({ kind: 'warehouse_doc', id: d.id, mode: 'edit' })}
                            className="h-7 w-7 inline-flex items-center justify-center bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                            title="ویرایش مشخصات"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BRANCHES & WAREHOUSES */}
      {tab === 'branches' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Branches */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-teal-700" />
              شعب رستوران ({formatNumber(db.branches.length)})
            </h3>
            <div className="space-y-3">
              {db.branches.map((b) => (
                <div key={b.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{b.name}</span>
                      <span className="text-[11px] font-mono text-slate-400" dir="ltr">{b.code}</span>
                    </div>
                    <div className="text-xs text-slate-600">{b.city} · {b.address}</div>
                    <div className="text-[11px] text-slate-500">
                      مدیر: {b.manager} · <span className="font-mono" dir="ltr">{b.phone}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => openEditBranch(b)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Warehouses */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <WarehouseIcon className="w-4 h-4 text-teal-700" />
              انبارهای تعریف‌شده ({formatNumber(db.warehouses.length)})
            </h3>
            <div className="space-y-3">
              {db.warehouses.map((w) => (
                <div key={w.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{w.name}</span>
                      <span className="text-[11px] font-mono text-slate-400" dir="ltr">{w.code}</span>
                    </div>
                    <div className="text-xs text-teal-700 font-semibold">{WAREHOUSE_TYPE_LABELS[w.type]}</div>
                    <div className="text-[11px] text-slate-500">
                      شعبه: {branchMap.get(w.branchId) || '—'} · انباردار: {w.manager}
                    </div>
                  </div>
                  <button
                    onClick={() => openEditWarehouse(w)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PURCHASE ORDER MODAL */}
      {poModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePo}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900">ثبت سفارش خرید کالا</h3>
              <button type="button" onClick={() => setPoModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نام تأمین‌کننده</label>
                  <input
                    required
                    value={poForm.supplierName}
                    onChange={(e) => setPoForm((f) => ({ ...f, supplierName: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">کد اقتصادی تأمین‌کننده</label>
                  <input
                    dir="ltr"
                    value={poForm.supplierEconomicCode}
                    onChange={(e) => setPoForm((f) => ({ ...f, supplierEconomicCode: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">شعبه تحویل‌گیرنده</label>
                  <select
                    value={poForm.branchId}
                    onChange={(e) => setPoForm((f) => ({ ...f, branchId: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    {db.branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">انبار مقصد</label>
                  <select
                    value={poForm.warehouseId}
                    onChange={(e) => setPoForm((f) => ({ ...f, warehouseId: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    {db.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">حساب تسویه / پرداخت</label>
                  <select
                    value={poForm.paymentAccountCode}
                    onChange={(e) => setPoForm((f) => ({ ...f, paymentAccountCode: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    <option value="201">۲۰۱ — حساب پرداختنی تأمین‌کنندگان (نسیه)</option>
                    <option value="102">۱۰۲ — بانک و کارتخوان</option>
                    <option value="101">۱۰۱ — صندوق نقدی</option>
                  </select>
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={poForm.includeVat}
                      onChange={(e) => setPoForm((f) => ({ ...f, includeVat: e.target.checked }))}
                      className="rounded border-slate-300 text-teal-700"
                    />
                    مشمول مالیات بر ارزش افزوده ({formatNumber(db.settings.taxPercent)}٪)
                  </label>
                </div>
              </div>
              {renderDraftLineEditor(poLines, setPoLines)}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPoModalOpen(false)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت سفارش خرید
              </button>
            </div>
          </form>
        </div>
      )}

      {/* WAREHOUSE VOUCHER MODAL */}
      {docModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDoc}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900">ثبت سند انبار (رسید / حواله / انتقال / ضایعات)</h3>
              <button type="button" onClick={() => setDocModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نوع سند</label>
                  <select
                    value={docForm.type}
                    onChange={(e) => setDocForm((f) => ({ ...f, type: e.target.value as WarehouseDocType }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    <option value="receipt">رسید ورود کالا</option>
                    <option value="issue">حواله خروج مصرفی</option>
                    <option value="transfer">حواله انتقال بین انبارها</option>
                    <option value="waste">سند ضایعات و دورریز</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">شعبه</label>
                  <select
                    value={docForm.branchId}
                    onChange={(e) => setDocForm((f) => ({ ...f, branchId: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    {db.branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {docForm.type === 'transfer' ? 'انبار مبدأ' : 'انبار مربوطه'}
                  </label>
                  <select
                    value={docForm.warehouseId}
                    onChange={(e) => setDocForm((f) => ({ ...f, warehouseId: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    {db.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                {docForm.type === 'transfer' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">انبار مقصد</label>
                    <select
                      value={docForm.targetWarehouseId}
                      onChange={(e) => setDocForm((f) => ({ ...f, targetWarehouseId: e.target.value }))}
                      className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                    >
                      {db.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">تأمین‌کننده / تحویل‌گیرنده</label>
                    <input
                      value={docForm.supplierName}
                      onChange={(e) => setDocForm((f) => ({ ...f, supplierName: e.target.value }))}
                      className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">شرح / علت ثبت سند</label>
                  <input
                    required
                    value={docForm.reason}
                    onChange={(e) => setDocForm((f) => ({ ...f, reason: e.target.value }))}
                    placeholder="مثال: ضایعات ناشی از قطعی برق سردخانه"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              {renderDraftLineEditor(docLines, setDocLines)}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDocModalOpen(false)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت سند و صدور خودکار قید مالی
              </button>
            </div>
          </form>
        </div>
      )}

      {/* BRANCH MODAL */}
      {branchModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveBranch} className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{editingBranchId ? 'ویرایش شعبه' : 'تعریف شعبه جدید'}</h3>
              <button type="button" onClick={() => setBranchModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">کد شعبه</label>
                <input required dir="ltr" value={branchForm.code} onChange={(e) => setBranchForm((f) => ({ ...f, code: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">شهر</label>
                <input required value={branchForm.city} onChange={(e) => setBranchForm((f) => ({ ...f, city: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">نام شعبه</label>
                <input required value={branchForm.name} onChange={(e) => setBranchForm((f) => ({ ...f, name: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">آدرس</label>
                <input value={branchForm.address} onChange={(e) => setBranchForm((f) => ({ ...f, address: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تلفن</label>
                <input dir="ltr" value={branchForm.phone} onChange={(e) => setBranchForm((f) => ({ ...f, phone: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">مدیر شعبه</label>
                <input value={branchForm.manager} onChange={(e) => setBranchForm((f) => ({ ...f, manager: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setBranchModalOpen(false)} className="h-9 px-4 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer">انصراف</button>
              <button type="submit" className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">ذخیره شعبه</button>
            </div>
          </form>
        </div>
      )}

      {/* WAREHOUSE MODAL */}
      {whModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveWarehouse} className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{editingWhId ? 'ویرایش انبار' : 'تعریف انبار جدید'}</h3>
              <button type="button" onClick={() => setWhModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">کد انبار</label>
                <input required dir="ltr" value={whForm.code} onChange={(e) => setWhForm((f) => ({ ...f, code: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">نوع انبار</label>
                <select value={whForm.type} onChange={(e) => setWhForm((f) => ({ ...f, type: e.target.value as WarehouseType }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg">
                  {Object.entries(WAREHOUSE_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">نام انبار</label>
                <input required value={whForm.name} onChange={(e) => setWhForm((f) => ({ ...f, name: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">شعبه متصل</label>
                <select value={whForm.branchId} onChange={(e) => setWhForm((f) => ({ ...f, branchId: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg">
                  {db.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">مسئول انبار</label>
                <input value={whForm.manager} onChange={(e) => setWhForm((f) => ({ ...f, manager: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setWhModalOpen(false)} className="h-9 px-4 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer">انصراف</button>
              <button type="submit" className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">ذخیره انبار</button>
            </div>
          </form>
        </div>
      )}

      {layoutDoc && (
        <DocumentLayoutModal
          docKind={layoutDoc.kind}
          docId={layoutDoc.id}
          initialMode={layoutDoc.mode}
          onClose={() => setLayoutDoc(null)}
        />
      )}
    </div>
  );
}
