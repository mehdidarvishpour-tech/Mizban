import { useMemo, useState } from 'react';
import {
  DatabaseZap,
  Edit3,
  Eye,
  EyeOff,
  Filter,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { WorkbenchDocKind } from '../types/restaurant';
import { formatNumber, formatToman, makeId, WORKBENCH_KIND_LABELS } from '../utils/format';
import { DocumentLayoutModal } from './DocumentLayoutModal';

type FilterField = 'title' | 'number' | 'party' | 'amount' | 'date' | 'status' | 'visibility' | 'branch';
type FilterOp = 'contains' | 'equals' | 'gt' | 'lt' | 'gte' | 'lte' | 'not_equals';

interface FilterRule {
  id: string;
  field: FilterField;
  op: FilterOp;
  value: string;
}

interface UnifiedDocRow {
  id: string;
  kind: WorkbenchDocKind;
  docNumber: string;
  date: string;
  title: string;
  party: string;
  amount: number;
  status: string;
  branchId: string;
  branchName: string;
  isHidden: boolean;
  hiddenReason?: string;
}

const FIELD_LABELS: Record<FilterField, string> = {
  title: 'شرح / عنوان',
  number: 'شماره سند',
  party: 'طرف حساب / کاربر',
  amount: 'مبلغ (تومان)',
  date: 'تاریخ (YYYY-MM-DD)',
  status: 'وضعیت',
  visibility: 'وضعیت نمایش (visible / hidden)',
  branch: 'نام شعبه',
};

const OP_LABELS: Record<FilterOp, string> = {
  contains: 'شامل باشد',
  equals: 'برابر باشد با',
  not_equals: 'مخالف باشد با',
  gt: 'بزرگ‌تر از',
  gte: 'بزرگ‌تر یا مساوی',
  lt: 'کوچک‌تر از',
  lte: 'کوچک‌تر یا مساوی',
};

function matchesRule(row: UnifiedDocRow, rule: FilterRule): boolean {
  const val = rule.value.trim().toLowerCase();
  if (!val) return true;
  if (rule.field === 'amount') {
    const target = Number(val);
    if (!Number.isFinite(target)) return true;
    switch (rule.op) {
      case 'gt': return row.amount > target;
      case 'gte': return row.amount >= target;
      case 'lt': return row.amount < target;
      case 'lte': return row.amount <= target;
      case 'equals': return Math.abs(row.amount - target) < 1;
      case 'not_equals': return Math.abs(row.amount - target) >= 1;
      default: return String(row.amount).includes(val);
    }
  }
  const raw =
    rule.field === 'title'
      ? row.title
      : rule.field === 'number'
        ? row.docNumber
        : rule.field === 'party'
          ? row.party
          : rule.field === 'date'
            ? row.date
            : rule.field === 'status'
              ? row.status
              : rule.field === 'visibility'
                ? row.isHidden ? 'hidden' : 'visible'
                : row.branchName;
  const hay = raw.toLowerCase();
  switch (rule.op) {
    case 'contains': return hay.includes(val);
    case 'equals': return hay === val;
    case 'not_equals': return hay !== val;
    case 'gt': return hay > val;
    case 'gte': return hay >= val;
    case 'lt': return hay < val;
    case 'lte': return hay <= val;
  }
}

export function DocumentWorkbenchView() {
  const {
    db,
    activeBranchId,
    setDocumentsHidden,
    transferDocumentsToAuditDb,
    notify,
  } = useRestaurant();

  const [kind, setKind] = useState<WorkbenchDocKind>('journal_entry');
  const [search, setSearch] = useState('');
  const [combinator, setCombinator] = useState<'AND' | 'OR'>('AND');
  const [rules, setRules] = useState<FilterRule[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hideReason, setHideReason] = useState('بررسی داخلی کارتابل');
  const [targetAuditDbId, setTargetAuditDbId] = useState(db.auditDatabases[0]?.id || '');
  const [layoutDoc, setLayoutDoc] = useState<{ kind: WorkbenchDocKind; id: string; mode: 'view' | 'edit' } | null>(null);

  const branchNameById = useMemo(
    () => new Map(db.branches.map((b) => [b.id, b.name])),
    [db.branches]
  );

  const allRows = useMemo<UnifiedDocRow[]>(() => {
    const getBName = (bid?: string) => (bid && branchNameById.get(bid)) || db.branches[0]?.name || 'شعبه مرکزی';
    switch (kind) {
      case 'journal_entry':
        return db.journalEntries.map((je) => ({
          id: je.id,
          kind,
          docNumber: je.entryNumber,
          date: je.date,
          title: je.description,
          party: je.createdBy,
          amount: je.lines.reduce((s, l) => s + l.debit, 0),
          status: je.source,
          branchId: je.branchId || db.branches[0]?.id || '',
          branchName: getBName(je.branchId),
          isHidden: Boolean(je.isHidden),
          hiddenReason: je.hiddenReason,
        }));
      case 'order':
        return db.orders.map((o) => ({
          id: o.id,
          kind,
          docNumber: o.orderNumber,
          date: o.createdAt.slice(0, 10),
          title: `فاکتور فروش ${o.items.length} قلم`,
          party: o.customerName || 'مشتری حضوری',
          amount: o.total,
          status: o.status,
          branchId: o.branchId || db.branches[0]?.id || '',
          branchName: getBName(o.branchId),
          isHidden: Boolean(o.isHidden),
          hiddenReason: o.hiddenReason,
        }));
      case 'treasury_voucher':
        return db.treasuryVouchers.map((v) => ({
          id: v.id,
          kind,
          docNumber: v.voucherNumber,
          date: v.date,
          title: v.description,
          party: v.partyName,
          amount: v.amount,
          status: v.type === 'receipt' ? 'دریافت' : 'پرداخت',
          branchId: v.branchId || db.branches[0]?.id || '',
          branchName: getBName(v.branchId),
          isHidden: Boolean(v.isHidden),
          hiddenReason: v.hiddenReason,
        }));
      case 'warehouse_doc':
        return db.warehouseDocs.map((d) => ({
          id: d.id,
          kind,
          docNumber: d.docNumber,
          date: d.date,
          title: d.reason,
          party: d.supplierName || d.operator,
          amount: d.totalValue,
          status: d.type,
          branchId: d.branchId,
          branchName: getBName(d.branchId),
          isHidden: Boolean(d.isHidden),
          hiddenReason: d.hiddenReason,
        }));
      case 'purchase_order':
        return db.purchaseOrders.map((p) => ({
          id: p.id,
          kind,
          docNumber: p.poNumber,
          date: p.date,
          title: `خرید ${p.lines.length} قلم کالا`,
          party: p.supplierName,
          amount: p.totalAmount,
          status: p.status,
          branchId: p.branchId,
          branchName: getBName(p.branchId),
          isHidden: Boolean(p.isHidden),
          hiddenReason: p.hiddenReason,
        }));
      case 'tax_invoice':
        return db.taxInvoices.map((t) => ({
          id: t.id,
          kind,
          docNumber: t.invoiceSerial,
          date: t.date,
          title: `مالیاتی ${t.taxId.slice(0, 10)}…`,
          party: t.buyerName,
          amount: t.totalAmount,
          status: t.status,
          branchId: t.branchId || db.branches[0]?.id || '',
          branchName: getBName(t.branchId),
          isHidden: Boolean(t.isHidden),
          hiddenReason: t.hiddenReason,
        }));
    }
  }, [db, kind, branchNameById]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (activeBranchId !== 'all' && row.branchId && row.branchId !== activeBranchId) return false;
      if (q) {
        const hit =
          row.docNumber.toLowerCase().includes(q) ||
          row.title.toLowerCase().includes(q) ||
          row.party.toLowerCase().includes(q) ||
          row.status.toLowerCase().includes(q) ||
          row.date.includes(q);
        if (!hit) return false;
      }
      if (rules.length > 0) {
        if (combinator === 'AND') return rules.every((r) => matchesRule(row, r));
        return rules.some((r) => matchesRule(row, r));
      }
      return true;
    });
  }, [allRows, activeBranchId, search, rules, combinator]);

  const hiddenCount = filteredRows.filter((r) => r.isHidden).length;
  const visibleSum = filteredRows.filter((r) => !r.isHidden).reduce((s, r) => s + r.amount, 0);
  const hiddenSum = filteredRows.filter((r) => r.isHidden).reduce((s, r) => s + r.amount, 0);

  const toggleAll = () => {
    if (selectedIds.length === filteredRows.length) setSelectedIds([]);
    else setSelectedIds(filteredRows.map((r) => r.id));
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const addRule = () => {
    setRules((prev) => [...prev, { id: makeId('rl'), field: 'amount', op: 'gt', value: '' }]);
  };

  const handleBulkHide = (hidden: boolean) => {
    if (selectedIds.length === 0) {
      notify('ابتدا حداقل یک سند را انتخاب کنید.', 'warning');
      return;
    }
    setDocumentsHidden(kind, selectedIds, hidden, hideReason.trim() || undefined);
    setSelectedIds([]);
  };

  const handleBulkTransfer = (mode: 'copy' | 'move') => {
    if (selectedIds.length === 0 || !targetAuditDbId) {
      notify('اسناد و بانک اطلاعاتی حسابرسی مقصد را انتخاب کنید.', 'warning');
      return;
    }
    transferDocumentsToAuditDb({
      targetDbId: targetAuditDbId,
      kind,
      ids: selectedIds,
      mode,
      note: 'انتقال از کارتابل اسناد',
    });
    setSelectedIds([]);
  };

  return (
    <div className="space-y-5">
      {/* Doc Kind Selector */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
        {(Object.keys(WORKBENCH_KIND_LABELS) as WorkbenchDocKind[]).map((k) => (
          <button
            key={k}
            onClick={() => {
              setKind(k);
              setSelectedIds([]);
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
              kind === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {WORKBENCH_KIND_LABELS[k]}
          </button>
        ))}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">جمع اسناد فعال (نمایش در مالی)</div>
          <div className="text-lg font-bold text-teal-800 tabular-nums mt-1">{formatToman(visibleSum)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {formatNumber(filteredRows.length - hiddenCount)} سند فعال
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">جمع اسناد مخفی‌شده (حذف از گزارشات)</div>
          <div className="text-lg font-bold text-amber-700 tabular-nums mt-1">{formatToman(hiddenSum)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {formatNumber(hiddenCount)} سند مخفی
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">اسناد انتخاب‌شده در کارتابل</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums mt-1">{formatNumber(selectedIds.length)} سند</div>
          <div className="text-[11px] text-slate-500 mt-0.5">آماده مخفی‌سازی یا انتقال به بانک حسابرسی</div>
        </div>
      </div>

      {/* Search & Conditional Filter Builder */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی فوری در شماره، شرح، طرف حساب، وضعیت و تاریخ..."
              className="w-full h-9 pr-9 pl-3 border border-slate-200 rounded-lg"
            />
          </div>

          <select
            value={combinator}
            onChange={(e) => setCombinator(e.target.value as 'AND' | 'OR')}
            className="h-9 px-2.5 border border-slate-200 rounded-lg bg-white font-semibold"
          >
            <option value="AND">همه شرط‌ها برقرار (AND)</option>
            <option value="OR">حداقل یک شرط (OR)</option>
          </select>

          <button
            onClick={addRule}
            className="h-9 px-3 font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5" />
            افزودن شرط فیلتر
          </button>

          {rules.length > 0 && (
            <button
              onClick={() => setRules([])}
              className="h-9 px-3 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              پاک کردن شروط
            </button>
          )}
        </div>

        {rules.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {rules.map((r) => (
              <div key={r.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <select
                  value={r.field}
                  onChange={(e) => setRules((p) => p.map((x) => (x.id === r.id ? { ...x, field: e.target.value as FilterField } : x)))}
                  className="sm:col-span-3 h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
                >
                  {(Object.keys(FIELD_LABELS) as FilterField[]).map((f) => (
                    <option key={f} value={f}>{FIELD_LABELS[f]}</option>
                  ))}
                </select>
                <select
                  value={r.op}
                  onChange={(e) => setRules((p) => p.map((x) => (x.id === r.id ? { ...x, op: e.target.value as FilterOp } : x)))}
                  className="sm:col-span-3 h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
                >
                  {(Object.keys(OP_LABELS) as FilterOp[]).map((op) => (
                    <option key={op} value={op}>{OP_LABELS[op]}</option>
                  ))}
                </select>
                <input
                  value={r.value}
                  onChange={(e) => setRules((p) => p.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)))}
                  placeholder="مقدار شرط..."
                  className="sm:col-span-5 h-9 px-3 border border-slate-200 rounded-lg"
                />
                <button
                  onClick={() => setRules((p) => p.filter((x) => x.id !== r.id))}
                  className="sm:col-span-1 h-9 flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-slate-900 text-white rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">{formatNumber(selectedIds.length)} سند انتخاب شده</span>
            <input
              value={hideReason}
              onChange={(e) => setHideReason(e.target.value)}
              placeholder="دلیل مخفی‌سازی"
              className="h-8 px-2.5 rounded-md bg-slate-800 border border-slate-700 text-white text-[11px] w-44"
            />
            <button
              onClick={() => handleBulkHide(true)}
              className="h-8 px-3 bg-amber-600 hover:bg-amber-700 font-bold rounded-md inline-flex items-center gap-1 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              مخفی‌سازی از مالی
            </button>
            <button
              onClick={() => handleBulkHide(false)}
              className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 font-bold rounded-md inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              بازگردانی نمایش
            </button>
          </div>
          {db.auditDatabases.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={targetAuditDbId}
                onChange={(e) => setTargetAuditDbId(e.target.value)}
                className="h-8 px-2 rounded-md bg-slate-800 border border-slate-700 text-white text-[11px]"
              >
                {db.auditDatabases.map((ad) => (
                  <option key={ad.id} value={ad.id}>{ad.name} ({ad.code})</option>
                ))}
              </select>
              <button
                onClick={() => handleBulkTransfer('copy')}
                className="h-8 px-3 bg-teal-600 hover:bg-teal-700 font-bold rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <DatabaseZap className="w-3.5 h-3.5" />
                کپی به حسابرسی
              </button>
              <button
                onClick={() => handleBulkTransfer('move')}
                className="h-8 px-3 bg-slate-700 hover:bg-slate-600 font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                انتقال و مخفی‌سازی
              </button>
            </div>
          )}
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
              <tr>
                <th className="py-3 px-3 w-10">
                  <input
                    type="checkbox"
                    checked={filteredRows.length > 0 && selectedIds.length === filteredRows.length}
                    onChange={toggleAll}
                    className="accent-teal-700 w-3.5 h-3.5"
                  />
                </th>
                <th className="py-3 px-3">شماره / تاریخ</th>
                <th className="py-3 px-3">عنوان / شرح</th>
                <th className="py-3 px-3">طرف حساب</th>
                <th className="py-3 px-3">شعبه</th>
                <th className="py-3 px-3 text-left">مبلغ</th>
                <th className="py-3 px-3">نمایش در سیستم</th>
                <th className="py-3 px-3 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => (
                <tr key={row.id} className={row.isHidden ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}>
                  <td className="py-2.5 px-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(row.id)}
                      onChange={() => toggleOne(row.id)}
                      className="accent-teal-700 w-3.5 h-3.5"
                    />
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-mono font-bold text-slate-900">#{row.docNumber}</div>
                    <div className="text-[11px] text-slate-400 font-mono">{row.date}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-800">{row.title}</div>
                    {row.hiddenReason && <div className="text-[10px] text-amber-700">{row.hiddenReason}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{row.party}</td>
                  <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{row.branchName}</td>
                  <td className="py-2.5 px-3 text-left font-bold tabular-nums whitespace-nowrap">{formatToman(row.amount)}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {row.isHidden ? (
                      <span className="text-amber-700 font-bold">مخفی از مالی</span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">فعال</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => setLayoutDoc({ kind: row.kind, id: row.id, mode: 'view' })}
                        className="h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded-md hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        چاپ
                      </button>
                      {(row.kind === 'journal_entry' || row.kind === 'warehouse_doc' || row.kind === 'treasury_voucher') && (
                        <button
                          onClick={() => setLayoutDoc({ kind: row.kind, id: row.id, mode: 'edit' })}
                          className="h-7 w-7 inline-flex items-center justify-center bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                          title="ویرایش"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        onClick={() => setDocumentsHidden(row.kind, [row.id], !row.isHidden, hideReason)}
                        className="h-7 w-7 inline-flex items-center justify-center bg-white border border-slate-200 rounded-md hover:bg-amber-50 text-amber-700 cursor-pointer"
                        title={row.isHidden ? 'نمایش در مالی' : 'مخفی کردن از مالی'}
                      >
                        {row.isHidden ? <Eye className="w-3 h-3 text-emerald-700" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    هیچ سندی با این شرایط فیلتر پیدا نشد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add-on quick hint if no filter rules */}
      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
        <Plus className="w-3.5 h-3.5" />
        اسناد مخفی‌شده در این کارتابل به‌صورت خودکار از تراز آزمایشی، سود و زیان، گزارشات مدیریتی، داشبورد و سامانه مالیاتی کنار گذاشته می‌شوند.
      </div>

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
