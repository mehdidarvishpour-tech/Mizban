import { useMemo, useState } from 'react';
import { Download, Plus, Printer, Send, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import {
  downloadCsv,
  formatNumber,
  formatToman,
  TAX_PATTERN_LABELS,
  TAX_STATUS_LABELS,
  todayIsoDate,
} from '../utils/format';
import { DocumentLayoutModal } from './DocumentLayoutModal';

export function TaxView() {
  const { db, activeBranchId, updateTaxInvoiceStatus, addTaxPurchase, updateSettings } = useRestaurant();
  const [tab, setTab] = useState<'invoices' | 'purchases' | 'profile'>('invoices');
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [printTaxId, setPrintTaxId] = useState<string | null>(null);

  // Purchase form
  const [invNum, setInvNum] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierEco, setSupplierEco] = useState('');
  const [desc, setDesc] = useState('');
  const [taxable, setTaxable] = useState('');
  const [vatRate, setVatRate] = useState(String(db.settings.taxPercent));
  const [paidAcc, setPaidAcc] = useState('102');

  // Tax profile form
  const [profile, setProfile] = useState(
    db.settings.taxProfile || {
      fiscalMemoryId: 'A48M92',
      economicCode: '',
      nationalId: '',
      postalCode: '',
      municipalDutyPercent: 0,
      fiscalYear: '۱۴۰۵',
      autoIssueTaxInvoice: true,
    }
  );

  const visibleInvoices = useMemo(
    () =>
      db.taxInvoices.filter(
        (i) =>
          !i.isHidden &&
          (activeBranchId === 'all' || !i.branchId || i.branchId === activeBranchId)
      ),
    [db.taxInvoices, activeBranchId]
  );

  const summary = useMemo(() => {
    const activeInvoices = visibleInvoices.filter((i) => i.status !== 'cancelled');
    const outputVat = activeInvoices.reduce((s, i) => s + i.vatAmount, 0);
    const totalTaxableSales = activeInvoices.reduce((s, i) => s + i.taxableAmount, 0);
    const inputVatCredit = db.taxPurchases.reduce((s, p) => s + p.vatAmount, 0);
    const totalTaxablePurchases = db.taxPurchases.reduce((s, p) => s + p.taxableAmount, 0);
    const netPayable = outputVat - inputVatCredit;
    const draftCount = visibleInvoices.filter((i) => i.status === 'draft').length;
    const sentCount = visibleInvoices.filter((i) => i.status === 'sent').length;
    return {
      outputVat,
      totalTaxableSales,
      inputVatCredit,
      totalTaxablePurchases,
      netPayable,
      draftCount,
      sentCount,
    };
  }, [visibleInvoices, db.taxPurchases]);

  const handleSavePurchase = () => {
    const amount = Number(taxable) || 0;
    if (!supplierName.trim() || amount <= 0) return;
    const vatAmount = Math.round((amount * (Number(vatRate) || 0)) / 100);
    addTaxPurchase({
      invoiceNumber: invNum.trim() || `PO-${Date.now().toString().slice(-4)}`,
      date: todayIsoDate(),
      supplierName: supplierName.trim(),
      supplierEconomicCode: supplierEco.trim() || undefined,
      description: desc.trim() || 'خرید مواد اولیه مشمول مالیات',
      taxableAmount: amount,
      vatAmount,
      paidAccountCode: paidAcc,
    });
    setInvNum('');
    setSupplierName('');
    setSupplierEco('');
    setDesc('');
    setTaxable('');
    setPurchaseOpen(false);
  };

  const handleSaveProfile = () => {
    updateSettings({ taxProfile: profile });
  };

  const handleExportTaxCsv = () => {
    downloadCsv(
      `moadian-invoices-${todayIsoDate()}.csv`,
      ['شماره مالیاتی ۲۲ رقمی', 'سریال', 'تاریخ', 'الگو', 'خریدار', 'مبلغ مشمول', 'نرخ ارزش افزوده', 'مالیات', 'جمع کل', 'وضعیت'],
      db.taxInvoices.map((i) => [
        i.taxId,
        i.invoiceSerial,
        i.date,
        TAX_PATTERN_LABELS[i.pattern],
        i.buyerName,
        i.taxableAmount,
        i.vatRate,
        i.vatAmount,
        i.totalAmount,
        TAX_STATUS_LABELS[i.status],
      ])
    );
  };

  const handleSendAllDrafts = () => {
    for (const inv of db.taxInvoices) {
      if (inv.status === 'draft') {
        updateTaxInvoiceStatus(inv.id, 'sent');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* VAT Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">مالیات فروش (بدهی ارزش افزوده)</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
            {formatToman(summary.outputVat)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            فروش مشمول: {formatToman(summary.totalTaxableSales)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">اعتبار مالیاتی خرید (قابل کسر)</div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-2">
            {formatToman(summary.inputVatCredit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            خرید مشمول: {formatToman(summary.totalTaxablePurchases)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">خالص مالیات قابل پرداخت فصلی</div>
          <div className={`text-xl font-bold tabular-nums mt-2 ${summary.netPayable >= 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {formatToman(Math.abs(summary.netPayable))}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {summary.netPayable >= 0 ? 'بدهی به سازمان امور مالیاتی' : 'بستانکار / قابل انتقال به دوره بعد'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">وضعیت کارپوشه مودیان</div>
          <div className="text-xl font-bold text-teal-800 tabular-nums mt-2">
            {formatNumber(summary.sentCount)} <span className="text-sm font-medium text-slate-500">ارسال‌شده</span>
          </div>
          <div className="text-[11px] text-amber-700 font-medium mt-1 tabular-nums">
            {formatNumber(summary.draftCount)} صورتحساب در صف تأیید
          </div>
        </div>
      </div>

      {/* Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {([
            ['invoices', 'صورتحساب‌های الکترونیکی فروش'],
            ['purchases', 'دفتر خریدهای مشمول مالیات'],
            ['profile', 'تنظیمات پرونده و حافظه مالیاتی'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                tab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {tab === 'invoices' && (
            <>
              <button
                onClick={handleExportTaxCsv}
                className="h-10 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                خروجی اظهارنامه CSV
              </button>
              {summary.draftCount > 0 && (
                <button
                  onClick={handleSendAllDrafts}
                  className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  تأیید و ثبت همه ({formatNumber(summary.draftCount)})
                </button>
              )}
            </>
          )}
          {tab === 'purchases' && (
            <button
              onClick={() => setPurchaseOpen(true)}
              className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              ثبت فاکتور خرید مشمول مالیات
            </button>
          )}
        </div>
      </div>

      {/* Invoices Table */}
      {tab === 'invoices' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-3 px-4">شماره مالیاتی ۲۲ رقمی</th>
                  <th className="py-3 px-4">خریدار / الگو</th>
                  <th className="py-3 px-4 text-left">مبلغ مشمول</th>
                  <th className="py-3 px-4 text-left">ارزش افزوده</th>
                  <th className="py-3 px-4 text-left">جمع صورتحساب</th>
                  <th className="py-3 px-4">وضعیت</th>
                  <th className="py-3 px-4 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] font-bold text-slate-900" dir="ltr">
                        {inv.taxId}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        سریال #{inv.invoiceSerial} · {inv.date}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{inv.buyerName}</div>
                      <div className="text-[11px] text-slate-500">{TAX_PATTERN_LABELS[inv.pattern]}</div>
                    </td>
                    <td className="py-3 px-4 text-left tabular-nums">{formatToman(inv.taxableAmount)}</td>
                    <td className="py-3 px-4 text-left tabular-nums font-semibold text-amber-700">
                      {formatToman(inv.vatAmount)} ({formatNumber(inv.vatRate)}٪)
                    </td>
                    <td className="py-3 px-4 text-left tabular-nums font-bold text-slate-900">
                      {formatToman(inv.totalAmount)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          inv.status === 'sent'
                            ? 'text-emerald-700'
                            : inv.status === 'cancelled'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {TAX_STATUS_LABELS[inv.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex justify-center gap-1.5">
                        <button
                          onClick={() => setPrintTaxId(inv.id)}
                          className="h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          چاپ
                        </button>
                        {inv.status === 'draft' && (
                          <>
                            <button
                              onClick={() => updateTaxInvoiceStatus(inv.id, 'sent')}
                              className="h-7 px-2.5 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded cursor-pointer"
                            >
                              ثبت نهایی
                            </button>
                            <button
                              onClick={() => updateTaxInvoiceStatus(inv.id, 'cancelled')}
                              className="h-7 px-2 text-[11px] font-medium text-red-700 bg-red-50 rounded cursor-pointer"
                            >
                              ابطال
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Purchases VAT Credit Table */}
      {tab === 'purchases' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-3 px-4">شماره فاکتور / تاریخ</th>
                  <th className="py-3 px-4">تأمین‌کننده و کد اقتصادی</th>
                  <th className="py-3 px-4">شرح خرید</th>
                  <th className="py-3 px-4 text-left">مبلغ مشمول</th>
                  <th className="py-3 px-4 text-left">اعتبار مالیاتی</th>
                  <th className="py-3 px-4 text-left">جمع کل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.taxPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-slate-900">{p.invoiceNumber}</div>
                      <div className="text-[11px] text-slate-400 tabular-nums">{p.date}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{p.supplierName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{p.supplierEconomicCode || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{p.description}</td>
                    <td className="py-3 px-4 text-left tabular-nums">{formatToman(p.taxableAmount)}</td>
                    <td className="py-3 px-4 text-left tabular-nums font-bold text-emerald-700">
                      {formatToman(p.vatAmount)}
                    </td>
                    <td className="py-3 px-4 text-left tabular-nums font-bold text-slate-900">
                      {formatToman(p.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tax Profile Settings */}
      {tab === 'profile' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-4 text-xs">
          <h3 className="text-sm font-bold text-slate-900">اطلاعات پرونده مالیاتی و سامانه مودیان</h3>
          <p className="text-slate-500 leading-relaxed">
            شناسه یکتای حافظه مالیاتی ۶ کاراکتری در تولید شماره منحصر‌به‌فرد ۲۲ رقمی صورتحساب‌های الکترونیکی استفاده می‌شود.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">شناسه یکتای حافظه مالیاتی (۶ کاراکتر)</label>
              <input
                type="text"
                dir="ltr"
                maxLength={6}
                value={profile.fiscalMemoryId}
                onChange={(e) => setProfile({ ...profile, fiscalMemoryId: e.target.value.toUpperCase() })}
                className="w-full h-10 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">کد اقتصادی جدید (۱۴ رقمی)</label>
              <input
                type="text"
                dir="ltr"
                value={profile.economicCode}
                onChange={(e) => setProfile({ ...profile, economicCode: e.target.value })}
                className="w-full h-10 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">شناسه ملی / کد ملی</label>
              <input
                type="text"
                dir="ltr"
                value={profile.nationalId}
                onChange={(e) => setProfile({ ...profile, nationalId: e.target.value })}
                className="w-full h-10 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">کد پستی محل رستوران</label>
              <input
                type="text"
                dir="ltr"
                value={profile.postalCode}
                onChange={(e) => setProfile({ ...profile, postalCode: e.target.value })}
                className="w-full h-10 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">سال مالی</label>
              <input
                type="text"
                value={profile.fiscalYear}
                onChange={(e) => setProfile({ ...profile, fiscalYear: e.target.value })}
                className="w-full h-10 px-3 border border-slate-200 rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.autoIssueTaxInvoice}
                onChange={(e) => setProfile({ ...profile, autoIssueTaxInvoice: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="font-semibold text-slate-800">صدور خودکار صورتحساب مالیاتی پس از هر فروش</span>
            </label>
          </div>
          <button
            onClick={handleSaveProfile}
            className="h-10 px-6 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            ذخیره پرونده مالیاتی
          </button>
        </div>
      )}

      {/* Add VAT Purchase Modal */}
      {purchaseOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ثبت فاکتور خرید مشمول ارزش افزوده</h3>
              <button onClick={() => setPurchaseOpen(false)} className="text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={invNum}
              onChange={(e) => setInvNum(e.target.value)}
              placeholder="شماره فاکتور فروشنده"
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="نام تأمین‌کننده / شرکت"
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              dir="ltr"
              value={supplierEco}
              onChange={(e) => setSupplierEco(e.target.value)}
              placeholder="کد اقتصادی فروشنده"
              className="w-full h-10 px-3 font-mono text-right border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="شرح کالا یا خدمات خریداری‌شده"
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                value={taxable}
                onChange={(e) => setTaxable(e.target.value)}
                placeholder="مبلغ قبل مالیات (تومان)"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
              <input
                type="number"
                value={vatRate}
                onChange={(e) => setVatRate(e.target.value)}
                placeholder="نرخ مالیات (٪)"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <select
              value={paidAcc}
              onChange={(e) => setPaidAcc(e.target.value)}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
            >
              <option value="102">پرداخت از بانک / کارتخوان</option>
              <option value="101">پرداخت نقدی از صندوق</option>
              <option value="201">نسیه (حساب پرداختنی تأمین‌کنندگان)</option>
            </select>
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSavePurchase}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت و کسر از بدهی مالیات
              </button>
              <button
                onClick={() => setPurchaseOpen(false)}
                className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {printTaxId && (
        <DocumentLayoutModal
          docKind="tax_invoice"
          docId={printTaxId}
          initialMode="view"
          onClose={() => setPrintTaxId(null)}
        />
      )}
    </div>
  );
}
