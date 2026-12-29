import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type {
  JournalLine,
  PrintTemplate,
  PrintTemplateDocType,
  WorkbenchDocKind,
} from '../types/restaurant';
import {
  formatDateTime,
  formatNumber,
  formatToman,
  JOURNAL_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  PO_STATUS_LABELS,
  TAX_PATTERN_LABELS,
  TAX_STATUS_LABELS,
  TREASURY_METHOD_LABELS,
  WAREHOUSE_DOC_LABELS,
  WORKBENCH_KIND_LABELS,
} from '../utils/format';

interface DocumentLayoutModalProps {
  docKind: WorkbenchDocKind;
  docId: string;
  initialMode?: 'view' | 'edit';
  onClose: () => void;
}

const KIND_TO_TEMPLATE_TYPE: Record<WorkbenchDocKind, PrintTemplateDocType> = {
  journal_entry: 'journal_entry',
  order: 'sale_invoice',
  treasury_voucher: 'treasury_voucher',
  warehouse_doc: 'warehouse_voucher',
  purchase_order: 'warehouse_voucher',
  tax_invoice: 'tax_invoice',
};

export function DocumentLayoutModal({
  docKind,
  docId,
  initialMode = 'view',
  onClose,
}: DocumentLayoutModalProps) {
  const {
    db,
    updateJournalEntry,
    updateWarehouseDocMeta,
    updateTreasuryVoucherMeta,
    setDocumentsHidden,
    notify,
  } = useRestaurant();

  const [mode, setMode] = useState<'view' | 'edit'>(initialMode);
  const templateDocType = KIND_TO_TEMPLATE_TYPE[docKind];
  const compatibleTemplates = useMemo(
    () => db.printTemplates.filter((t) => t.docType === templateDocType),
    [db.printTemplates, templateDocType]
  );
  const defaultTemplate = useMemo(
    () =>
      compatibleTemplates.find((t) => t.isDefault) ||
      compatibleTemplates[0] ||
      db.printTemplates[0],
    [compatibleTemplates, db.printTemplates]
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(defaultTemplate?.id || '');

  useEffect(() => {
    if (!selectedTemplateId && defaultTemplate) {
      setSelectedTemplateId(defaultTemplate.id);
    }
  }, [defaultTemplate, selectedTemplateId]);

  const activeTemplate: PrintTemplate | undefined =
    db.printTemplates.find((t) => t.id === selectedTemplateId) || defaultTemplate;

  const docData = useMemo(() => {
    switch (docKind) {
      case 'journal_entry':
        return db.journalEntries.find((x) => x.id === docId) || null;
      case 'order':
        return db.orders.find((x) => x.id === docId) || null;
      case 'treasury_voucher':
        return db.treasuryVouchers.find((x) => x.id === docId) || null;
      case 'warehouse_doc':
        return db.warehouseDocs.find((x) => x.id === docId) || null;
      case 'purchase_order':
        return db.purchaseOrders.find((x) => x.id === docId) || null;
      case 'tax_invoice':
        return db.taxInvoices.find((x) => x.id === docId) || null;
    }
  }, [db, docKind, docId]);

  // Edit states
  const [jeDate, setJeDate] = useState('');
  const [jeDesc, setJeDesc] = useState('');
  const [jeRef, setJeRef] = useState('');
  const [jeBranchId, setJeBranchId] = useState('');
  const [jeLines, setJeLines] = useState<{ accountCode: string; debit: string; credit: string; description?: string }[]>([]);

  const [metaDate, setMetaDate] = useState('');
  const [metaParty, setMetaParty] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [metaRef, setMetaRef] = useState('');

  useEffect(() => {
    if (!docData) return;
    if (docKind === 'journal_entry') {
      const je = docData as (typeof db.journalEntries)[number];
      setJeDate(je.date);
      setJeDesc(je.description);
      setJeRef(je.reference || '');
      setJeBranchId(je.branchId || db.branches[0]?.id || '');
      setJeLines(
        je.lines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.debit > 0 ? String(l.debit) : '',
          credit: l.credit > 0 ? String(l.credit) : '',
          description: l.description || '',
        }))
      );
    } else if (docKind === 'warehouse_doc') {
      const wd = docData as (typeof db.warehouseDocs)[number];
      setMetaDate(wd.date);
      setMetaParty(wd.supplierName || '');
      setMetaDesc(wd.reason);
      setMetaRef(wd.note || '');
    } else if (docKind === 'treasury_voucher') {
      const tv = docData as (typeof db.treasuryVouchers)[number];
      setMetaDate(tv.date);
      setMetaParty(tv.partyName);
      setMetaDesc(tv.description);
      setMetaRef(tv.trackingCode || '');
    }
  }, [docData, docKind, db.branches]);

  if (!docData) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-sm w-full text-center space-y-3">
          <div className="text-sm font-bold text-slate-800">سند مورد نظر یافت نشد</div>
          <button
            onClick={onClose}
            className="h-9 px-4 text-xs font-bold bg-slate-900 text-white rounded-lg cursor-pointer"
          >
            بستن
          </button>
        </div>
      </div>
    );
  }

  const canEdit = docKind === 'journal_entry' || docKind === 'warehouse_doc' || docKind === 'treasury_voucher';
  const isHidden = Boolean((docData as { isHidden?: boolean }).isHidden);
  const accent = activeTemplate?.accentColor || '#0F766E';
  const paperWidthClass =
    activeTemplate?.paperSize === '58mm'
      ? 'max-w-[260px]'
      : activeTemplate?.paperSize === '80mm'
        ? 'max-w-[340px]'
        : activeTemplate?.paperSize === 'A5'
          ? 'max-w-[580px]'
          : 'max-w-[820px]';
  const fontSizeClass =
    activeTemplate?.fontScale === 'sm'
      ? 'text-[11px]'
      : activeTemplate?.fontScale === 'lg'
        ? 'text-sm'
        : 'text-xs';

  const branchId = (docData as { branchId?: string }).branchId;
  const branch = branchId ? db.branches.find((b) => b.id === branchId) : db.branches[0];

  const handleSaveEdit = () => {
    if (docKind === 'journal_entry') {
      const accMap = new Map(db.accounts.map((a) => [a.code, a.name]));
      const lines: JournalLine[] = jeLines.map((l) => ({
        accountCode: l.accountCode,
        accountName: accMap.get(l.accountCode) || l.accountCode,
        debit: Number(l.debit) || 0,
        credit: Number(l.credit) || 0,
        description: l.description?.trim() || undefined,
      }));
      const ok = updateJournalEntry(docId, {
        date: jeDate,
        description: jeDesc.trim() || 'سند حسابداری',
        reference: jeRef.trim() || undefined,
        branchId: jeBranchId || undefined,
        lines,
      });
      if (ok) {
        setMode('view');
      }
    } else if (docKind === 'warehouse_doc') {
      updateWarehouseDocMeta(docId, {
        date: metaDate,
        supplierName: metaParty.trim() || undefined,
        reason: metaDesc.trim(),
        note: metaRef.trim() || undefined,
      });
      setMode('view');
    } else if (docKind === 'treasury_voucher') {
      updateTreasuryVoucherMeta(docId, {
        date: metaDate,
        partyName: metaParty.trim(),
        description: metaDesc.trim(),
        trackingCode: metaRef.trim() || undefined,
      });
      setMode('view');
    }
  };

  const handlePrint = () => {
    window.print();
    notify('دستور چاپ سند صادر شد.', 'info');
  };

  const jeDebitTotal = jeLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const jeCreditTotal = jeLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const jeBalanced = jeDebitTotal > 0 && Math.abs(jeDebitTotal - jeCreditTotal) < 1;

  const renderDocBody = () => {
    const tableClass = `w-full text-right border-collapse ${
      activeTemplate?.borderedTable ? 'border border-slate-300' : ''
    }`;
    const cellBorder = activeTemplate?.borderedTable ? 'border border-slate-300' : 'border-b border-slate-100';

    if (docKind === 'journal_entry') {
      const je = docData as (typeof db.journalEntries)[number];
      const totalD = je.lines.reduce((s, l) => s + l.debit, 0);
      const totalC = je.lines.reduce((s, l) => s + l.credit, 0);
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 rounded-lg p-3 border border-slate-200">
            <div><span className="text-slate-500">شماره سند: </span><strong className="font-mono">#{je.entryNumber}</strong></div>
            <div><span className="text-slate-500">تاریخ: </span><strong className="font-mono">{je.date}</strong></div>
            <div><span className="text-slate-500">منبع: </span><strong>{JOURNAL_SOURCE_LABELS[je.source]}</strong></div>
            <div><span className="text-slate-500">ثبت‌کننده: </span><strong>{je.createdBy}</strong></div>
          </div>
          <div className="text-xs font-semibold text-slate-800">
            شرح سند: {je.description}
            {je.reference ? <span className="text-slate-500 font-normal mr-2">(عطف: {je.reference})</span> : null}
          </div>
          <table className={tableClass}>
            <thead>
              <tr style={{ backgroundColor: `${accent}15`, color: accent }}>
                <th className={`py-2 px-3 ${cellBorder}`}>کد حساب</th>
                <th className={`py-2 px-3 ${cellBorder}`}>عنوان حساب</th>
                <th className={`py-2 px-3 text-left ${cellBorder}`}>بدهکار</th>
                <th className={`py-2 px-3 text-left ${cellBorder}`}>بستانکار</th>
              </tr>
            </thead>
            <tbody>
              {je.lines.map((line, i) => (
                <tr key={i} className={activeTemplate?.stripedRows && i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                  <td className={`py-2 px-3 font-mono ${cellBorder}`}>{line.accountCode}</td>
                  <td className={`py-2 px-3 ${cellBorder}`}>
                    <div className="font-medium text-slate-900">{line.accountName}</div>
                    {line.description && <div className="text-[10px] text-slate-500">{line.description}</div>}
                  </td>
                  <td className={`py-2 px-3 text-left tabular-nums font-semibold ${cellBorder}`}>
                    {line.debit > 0 ? formatToman(line.debit) : '—'}
                  </td>
                  <td className={`py-2 px-3 text-left tabular-nums font-semibold ${cellBorder}`}>
                    {line.credit > 0 ? formatToman(line.credit) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold bg-slate-100 text-slate-900">
                <td colSpan={2} className={`py-2 px-3 ${cellBorder}`}>جمع کل سند</td>
                <td className={`py-2 px-3 text-left tabular-nums ${cellBorder}`}>{formatToman(totalD)}</td>
                <td className={`py-2 px-3 text-left tabular-nums ${cellBorder}`}>{formatToman(totalC)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
    }

    if (docKind === 'order') {
      const o = docData as (typeof db.orders)[number];
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-3 border border-slate-200">
            <div><span className="text-slate-500">شماره فاکتور: </span><strong className="font-mono">#{o.orderNumber}</strong></div>
            <div><span className="text-slate-500">نوع / وضعیت: </span><strong>{ORDER_TYPE_LABELS[o.type]} · {ORDER_STATUS_LABELS[o.status]}</strong></div>
            <div><span className="text-slate-500">مشتری: </span><strong>{o.customerName || 'حضوری'}</strong></div>
            <div><span className="text-slate-500">پرداخت: </span><strong>{PAYMENT_METHOD_LABELS[o.paymentMethod]}</strong></div>
            <div className="col-span-2"><span className="text-slate-500">زمان ثبت: </span><span className="tabular-nums">{formatDateTime(o.createdAt)}</span></div>
          </div>
          <table className={tableClass}>
            <thead>
              <tr style={{ backgroundColor: `${accent}15`, color: accent }}>
                <th className={`py-2 px-2 ${cellBorder}`}>شرح کالا</th>
                <th className={`py-2 px-2 text-center ${cellBorder}`}>تعداد</th>
                <th className={`py-2 px-2 text-left ${cellBorder}`}>فی</th>
                <th className={`py-2 px-2 text-left ${cellBorder}`}>جمع</th>
              </tr>
            </thead>
            <tbody>
              {o.items.map((it, i) => (
                <tr key={it.lineId} className={activeTemplate?.stripedRows && i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                  <td className={`py-1.5 px-2 ${cellBorder}`}>
                    <div className="font-medium text-slate-900">{it.name}</div>
                    {it.note && <div className="text-[10px] text-slate-500">{it.note}</div>}
                  </td>
                  <td className={`py-1.5 px-2 text-center tabular-nums ${cellBorder}`}>{formatNumber(it.quantity)}</td>
                  <td className={`py-1.5 px-2 text-left tabular-nums ${cellBorder}`}>{formatNumber(it.unitPrice)}</td>
                  <td className={`py-1.5 px-2 text-left tabular-nums font-semibold ${cellBorder}`}>{formatNumber(it.unitPrice * it.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1 text-[11px] pt-2 border-t border-slate-200">
            <div className="flex justify-between"><span>جمع اقلام</span><span className="tabular-nums">{formatToman(o.subtotal)}</span></div>
            {activeTemplate?.showDiscount !== false && (o.discount + o.loyaltyRedeemedAmount) > 0 && (
              <div className="flex justify-between text-red-700"><span>تخفیف و امتیاز</span><span className="tabular-nums">-{formatToman(o.discount + o.loyaltyRedeemedAmount)}</span></div>
            )}
            {o.serviceCharge > 0 && <div className="flex justify-between"><span>حق سرویس</span><span className="tabular-nums">{formatToman(o.serviceCharge)}</span></div>}
            {o.deliveryFee ? <div className="flex justify-between"><span>هزینه ارسال</span><span className="tabular-nums">{formatToman(o.deliveryFee)}</span></div> : null}
            {activeTemplate?.showTaxBlock !== false && (
              <div className="flex justify-between"><span>مالیات ارزش افزوده</span><span className="tabular-nums">{formatToman(o.tax)}</span></div>
            )}
            <div className="flex justify-between font-extrabold text-sm pt-2 border-t border-slate-800" style={{ color: accent }}>
              <span>مبلغ قابل پرداخت</span>
              <span className="tabular-nums">{formatToman(o.total)}</span>
            </div>
          </div>
        </div>
      );
    }

    if (docKind === 'treasury_voucher') {
      const tv = docData as (typeof db.treasuryVouchers)[number];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-lg p-3 border border-slate-200 text-[11px]">
            <div><span className="text-slate-500">شماره قبض: </span><strong className="font-mono">{tv.voucherNumber}</strong></div>
            <div><span className="text-slate-500">تاریخ: </span><strong className="font-mono">{tv.date}</strong></div>
            <div><span className="text-slate-500">نوع عملیات: </span><strong>{tv.type === 'receipt' ? 'دریافت وجه' : 'پرداخت وجه'}</strong></div>
            <div><span className="text-slate-500">روش پرداخت: </span><strong>{TREASURY_METHOD_LABELS[tv.method]}</strong></div>
            <div><span className="text-slate-500">طرف حساب: </span><strong>{tv.partyName}</strong></div>
            <div><span className="text-slate-500">کد پیگیری: </span><strong className="font-mono">{tv.trackingCode || '—'}</strong></div>
          </div>
          <div className="p-4 rounded-xl border-2 text-center" style={{ borderColor: accent, backgroundColor: `${accent}0D` }}>
            <div className="text-[11px] text-slate-600">مبلغ {tv.type === 'receipt' ? 'دریافت‌شده' : 'پرداخت‌شده'}</div>
            <div className="text-2xl font-extrabold tabular-nums mt-1" style={{ color: accent }}>{formatToman(tv.amount)}</div>
          </div>
          <div className="text-xs text-slate-700 space-y-1">
            <div><span className="text-slate-500">حساب خزانه: </span><span className="font-mono">{tv.cashBankAccountCode}</span></div>
            <div><span className="text-slate-500">حساب مقابل: </span><span className="font-mono">{tv.contraAccountCode}</span> — {tv.contraAccountName}</div>
            <div><span className="text-slate-500">بابت / شرح: </span>{tv.description}</div>
          </div>
        </div>
      );
    }

    if (docKind === 'warehouse_doc') {
      const wd = docData as (typeof db.warehouseDocs)[number];
      const wh = db.warehouses.find((w) => w.id === wd.warehouseId);
      const targetWh = wd.targetWarehouseId ? db.warehouses.find((w) => w.id === wd.targetWarehouseId) : undefined;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-lg p-3 border border-slate-200">
            <div><span className="text-slate-500">شماره سند: </span><strong className="font-mono">{wd.docNumber}</strong></div>
            <div><span className="text-slate-500">نوع: </span><strong>{WAREHOUSE_DOC_LABELS[wd.type]}</strong></div>
            <div><span className="text-slate-500">تاریخ: </span><strong className="font-mono">{wd.date}</strong></div>
            <div><span className="text-slate-500">انبار مبدا: </span><strong>{wh?.name || wd.warehouseId}</strong></div>
            {targetWh && <div><span className="text-slate-500">انبار مقصد: </span><strong>{targetWh.name}</strong></div>}
            {wd.supplierName && <div><span className="text-slate-500">تأمین‌کننده: </span><strong>{wd.supplierName}</strong></div>}
          </div>
          <div className="text-xs text-slate-800"><strong>بابت:</strong> {wd.reason} {wd.note ? `· ${wd.note}` : ''}</div>
          <table className={tableClass}>
            <thead>
              <tr style={{ backgroundColor: `${accent}15`, color: accent }}>
                <th className={`py-2 px-3 ${cellBorder}`}>نام کالا</th>
                <th className={`py-2 px-3 text-center ${cellBorder}`}>مقدار</th>
                <th className={`py-2 px-3 text-left ${cellBorder}`}>فی واحد</th>
                <th className={`py-2 px-3 text-left ${cellBorder}`}>ارزش کل</th>
              </tr>
            </thead>
            <tbody>
              {wd.lines.map((l, i) => (
                <tr key={i} className={activeTemplate?.stripedRows && i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                  <td className={`py-2 px-3 font-medium ${cellBorder}`}>{l.ingredientName}</td>
                  <td className={`py-2 px-3 text-center tabular-nums ${cellBorder}`}>{formatNumber(l.quantity)} {l.unit}</td>
                  <td className={`py-2 px-3 text-left tabular-nums ${cellBorder}`}>{formatToman(l.unitCost)}</td>
                  <td className={`py-2 px-3 text-left tabular-nums font-semibold ${cellBorder}`}>{formatToman(l.totalCost)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold bg-slate-100">
                <td colSpan={3} className={`py-2 px-3 ${cellBorder}`}>جمع ارزش ریالی سند</td>
                <td className={`py-2 px-3 text-left tabular-nums ${cellBorder}`}>{formatToman(wd.totalValue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
    }

    if (docKind === 'purchase_order') {
      const po = docData as (typeof db.purchaseOrders)[number];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-lg p-3 border border-slate-200">
            <div><span className="text-slate-500">شماره فاکتور خرید: </span><strong className="font-mono">{po.poNumber}</strong></div>
            <div><span className="text-slate-500">تاریخ: </span><strong className="font-mono">{po.date}</strong></div>
            <div><span className="text-slate-500">وضعیت: </span><strong>{PO_STATUS_LABELS[po.status]}</strong></div>
            <div className="col-span-2"><span className="text-slate-500">فروشنده: </span><strong>{po.supplierName}</strong></div>
            <div><span className="text-slate-500">تسویه با کد: </span><strong className="font-mono">{po.paymentAccountCode}</strong></div>
          </div>
          <table className={tableClass}>
            <thead>
              <tr style={{ backgroundColor: `${accent}15`, color: accent }}>
                <th className={`py-2 px-3 ${cellBorder}`}>شرح کالا</th>
                <th className={`py-2 px-3 text-center ${cellBorder}`}>مقدار</th>
                <th className={`py-2 px-3 text-left ${cellBorder}`}>فی</th>
                <th className={`py-2 px-3 text-left ${cellBorder}`}>مبلغ کل</th>
              </tr>
            </thead>
            <tbody>
              {po.lines.map((l, i) => (
                <tr key={i} className={activeTemplate?.stripedRows && i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                  <td className={`py-2 px-3 font-medium ${cellBorder}`}>{l.ingredientName}</td>
                  <td className={`py-2 px-3 text-center tabular-nums ${cellBorder}`}>{formatNumber(l.quantity)} {l.unit}</td>
                  <td className={`py-2 px-3 text-left tabular-nums ${cellBorder}`}>{formatToman(l.unitCost)}</td>
                  <td className={`py-2 px-3 text-left tabular-nums font-semibold ${cellBorder}`}>{formatToman(l.totalCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1 text-xs pt-2 border-t border-slate-200 max-w-xs mr-auto">
            <div className="flex justify-between"><span>جمع ناخالص</span><span className="tabular-nums">{formatToman(po.subtotal)}</span></div>
            <div className="flex justify-between"><span>مالیات ارزش افزوده</span><span className="tabular-nums">{formatToman(po.vatAmount)}</span></div>
            <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-slate-800" style={{ color: accent }}>
              <span>مبلغ نهایی</span>
              <span className="tabular-nums">{formatToman(po.totalAmount)}</span>
            </div>
          </div>
        </div>
      );
    }

    // tax_invoice
    const ti = docData as (typeof db.taxInvoices)[number];
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-3 border border-slate-200">
          <div className="sm:col-span-2">
            <span className="text-slate-500">شماره منحصر به فرد مالیاتی: </span>
            <strong className="font-mono tracking-wider" dir="ltr">{ti.taxId}</strong>
          </div>
          <div><span className="text-slate-500">سریال صورتحساب: </span><strong className="font-mono">{ti.invoiceSerial}</strong></div>
          <div><span className="text-slate-500">تاریخ: </span><strong className="font-mono">{ti.date}</strong></div>
          <div><span className="text-slate-500">الگو: </span><strong>{TAX_PATTERN_LABELS[ti.pattern]}</strong></div>
          <div><span className="text-slate-500">وضعیت سامانه: </span><strong>{TAX_STATUS_LABELS[ti.status]}</strong></div>
          <div><span className="text-slate-500">خریدار: </span><strong>{ti.buyerName}</strong></div>
          <div><span className="text-slate-500">کد اقتصادی خریدار: </span><strong className="font-mono">{ti.buyerEconomicCode || '—'}</strong></div>
        </div>
        <div className="space-y-1.5 text-xs border border-slate-200 rounded-lg p-4">
          <div className="flex justify-between"><span>مبلغ کل پیش از تخفیف</span><span className="tabular-nums">{formatToman(ti.subtotal)}</span></div>
          <div className="flex justify-between text-red-700"><span>تخفیفات</span><span className="tabular-nums">-{formatToman(ti.discount)}</span></div>
          <div className="flex justify-between font-semibold"><span>مبلغ مشمول مالیات</span><span className="tabular-nums">{formatToman(ti.taxableAmount)}</span></div>
          <div className="flex justify-between"><span>مالیات بر ارزش افزوده ({formatNumber(ti.vatRate)}٪)</span><span className="tabular-nums">{formatToman(ti.vatAmount)}</span></div>
          {ti.municipalAmount > 0 && (
            <div className="flex justify-between"><span>عوارض شهرداری ({formatNumber(ti.municipalRate)}٪)</span><span className="tabular-nums">{formatToman(ti.municipalAmount)}</span></div>
          )}
          {ti.serviceCharge > 0 && (
            <div className="flex justify-between"><span>حق سرویس</span><span className="tabular-nums">{formatToman(ti.serviceCharge)}</span></div>
          )}
          <div className="flex justify-between font-extrabold text-sm pt-2 border-t border-slate-800" style={{ color: accent }}>
            <span>جمع کل صورتحساب الکترونیکی</span>
            <span className="tabular-nums">{formatToman(ti.totalAmount)}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 print:static print:bg-white print:p-0">
      <div className="bg-slate-100 rounded-2xl border border-slate-300 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl print:max-h-none print:border-0 print:shadow-none print:bg-white">
        {/* Toolbar (hidden in print) */}
        <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-teal-700" />
            <span className="text-sm font-bold text-slate-900">
              لایوت نمایش و چاپ — {WORKBENCH_KIND_LABELS[docKind]}
            </span>
            {isHidden && (
              <span className="text-[11px] font-bold text-amber-700">· مخفی از گزارشات</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              aria-label="قالب چاپی"
            >
              {compatibleTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.paperSize})
                </option>
              ))}
              {db.printTemplates
                .filter((t) => t.docType !== templateDocType)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.paperSize})
                  </option>
                ))}
            </select>

            {canEdit && (
              <button
                onClick={() => setMode(mode === 'view' ? 'edit' : 'view')}
                className={`h-9 px-3 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                  mode === 'edit'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {mode === 'edit' ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                {mode === 'edit' ? 'پیش‌نمایش چاپ' : 'ویرایش سند'}
              </button>
            )}

            <button
              onClick={() => setDocumentsHidden(docKind, [docId], !isHidden, isHidden ? '' : 'تغییر وضعیت از لایوت سند')}
              className="h-9 px-3 text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isHidden ? <Eye className="w-3.5 h-3.5 text-emerald-700" /> : <EyeOff className="w-3.5 h-3.5 text-amber-700" />}
              {isHidden ? 'نمایش در سیستم' : 'مخفی‌سازی'}
            </button>

            <button
              onClick={handlePrint}
              className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              چاپ سند
            </button>

            <button
              onClick={onClose}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:p-0 print:overflow-visible">
          {mode === 'edit' && canEdit ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 max-w-3xl mx-auto space-y-4 text-xs">
              <div className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2.5">
                ویرایش {WORKBENCH_KIND_LABELS[docKind]}
              </div>

              {docKind === 'journal_entry' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">تاریخ سند</label>
                      <input type="date" value={jeDate} onChange={(e) => setJeDate(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">شماره عطف</label>
                      <input value={jeRef} onChange={(e) => setJeRef(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">شعبه</label>
                      <select value={jeBranchId} onChange={(e) => setJeBranchId(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
                        {db.branches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">شرح سند</label>
                    <input value={jeDesc} onChange={(e) => setJeDesc(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                  </div>
                  <div className="space-y-2">
                    {jeLines.map((line, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <select
                          value={line.accountCode}
                          onChange={(e) => setJeLines((p) => p.map((x, i) => (i === idx ? { ...x, accountCode: e.target.value } : x)))}
                          className="col-span-5 h-9 px-2 border border-slate-200 rounded-lg bg-white"
                        >
                          {db.accounts.filter((a) => a.level !== 'group').map((a) => (
                            <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          placeholder="بدهکار"
                          value={line.debit}
                          onChange={(e) => setJeLines((p) => p.map((x, i) => (i === idx ? { ...x, debit: e.target.value, credit: e.target.value ? '' : x.credit } : x)))}
                          className="col-span-3 h-9 px-2 border border-slate-200 rounded-lg tabular-nums"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="بستانکار"
                          value={line.credit}
                          onChange={(e) => setJeLines((p) => p.map((x, i) => (i === idx ? { ...x, credit: e.target.value, debit: e.target.value ? '' : x.debit } : x)))}
                          className="col-span-3 h-9 px-2 border border-slate-200 rounded-lg tabular-nums"
                        />
                        <button
                          onClick={() => setJeLines((p) => (p.length > 2 ? p.filter((_, i) => i !== idx) : p))}
                          className="col-span-1 flex justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() => setJeLines((p) => [...p, { accountCode: '102', debit: '', credit: '' }])}
                      className="text-xs font-semibold text-teal-700 cursor-pointer"
                    >
                      + افزودن آرتیکل
                    </button>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                    <span>بدهکار: <strong className="tabular-nums">{formatToman(jeDebitTotal)}</strong></span>
                    <span>بستانکار: <strong className="tabular-nums">{formatToman(jeCreditTotal)}</strong></span>
                    <span className={`font-bold ${jeBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
                      {jeBalanced ? 'متوازن' : `اختلاف: ${formatToman(Math.abs(jeDebitTotal - jeCreditTotal))}`}
                    </span>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">تاریخ سند</label>
                    <input type="date" value={metaDate} onChange={(e) => setMetaDate(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {docKind === 'warehouse_doc' ? 'نام تأمین‌کننده' : 'طرف حساب'}
                    </label>
                    <input value={metaParty} onChange={(e) => setMetaParty(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {docKind === 'warehouse_doc' ? 'علت / شرح حواله یا رسید' : 'شرح قبض خزانه'}
                    </label>
                    <input value={metaDesc} onChange={(e) => setMetaDesc(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {docKind === 'warehouse_doc' ? 'یادداشت تکمیلی' : 'شماره پیگیری / چک'}
                    </label>
                    <input value={metaRef} onChange={(e) => setMetaRef(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleSaveEdit}
                  disabled={docKind === 'journal_entry' && !jeBalanced}
                  className="h-10 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  ذخیره تغییرات سند
                </button>
                <button
                  onClick={() => setMode('view')}
                  className="h-10 px-4 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`mx-auto bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8 print:shadow-none print:border-0 print:rounded-none ${paperWidthClass} ${fontSizeClass}`}
            >
              {/* Print Header */}
              <div className="pb-4 mb-4 border-b-2 flex items-start justify-between gap-4" style={{ borderColor: accent }}>
                <div className="flex items-center gap-3">
                  {activeTemplate?.showLogo !== false && (
                    <div
                      className="w-11 h-11 rounded-lg flex items-center justify-center text-white font-extrabold text-lg shrink-0"
                      style={{ backgroundColor: accent }}
                    >
                      م
                    </div>
                  )}
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      {activeTemplate?.headerTitle || db.settings.name}
                    </h2>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {activeTemplate?.headerSubtitle || WORKBENCH_KIND_LABELS[docKind]}
                    </div>
                  </div>
                </div>
                {activeTemplate?.showBranchInfo !== false && branch && (
                  <div className="text-left text-[10px] text-slate-500 leading-5">
                    <div className="font-bold text-slate-700">{branch.name}</div>
                    <div>{branch.phone}</div>
                    <div>{branch.city}</div>
                  </div>
                )}
              </div>

              {/* Hidden Stamp */}
              {isHidden && (
                <div className="mb-3 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                  این سند در کارتابل مخفی شده است و در محاسبات مالی و گزارشات لحاظ نمی‌شود.
                </div>
              )}

              {/* Content */}
              {renderDocBody()}

              {/* Signatures */}
              {activeTemplate?.showSignatures && (
                <div className="grid grid-cols-2 gap-8 mt-10 pt-4 text-center text-[11px] text-slate-600">
                  <div>
                    <div className="h-12 border-b border-dashed border-slate-300" />
                    <div className="mt-1.5 font-semibold">{activeTemplate.signatureLabels[0] || 'تنظیم‌کننده'}</div>
                  </div>
                  <div>
                    <div className="h-12 border-b border-dashed border-slate-300" />
                    <div className="mt-1.5 font-semibold">{activeTemplate.signatureLabels[1] || 'تأیید و امضا'}</div>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="mt-6 pt-3 border-t border-slate-200 flex items-center justify-between gap-4 text-[10px] text-slate-500">
                <div>{activeTemplate?.footerText || db.settings.receiptFooter}</div>
                {activeTemplate?.showQr && (
                  <div className="w-12 h-12 border border-slate-300 rounded grid grid-cols-3 grid-rows-3 p-1 gap-0.5 shrink-0" aria-hidden="true">
                    {[1, 1, 0, 1, 0, 1, 0, 1, 1].map((v, i) => (
                      <div key={i} className={v ? 'bg-slate-800 rounded-[1px]' : 'bg-transparent'} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
