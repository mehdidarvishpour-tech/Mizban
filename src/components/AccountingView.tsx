import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { AccountType, JournalEntrySource, JournalLine, TreasuryPaymentMethod, TreasuryVoucherType } from '../types/restaurant';
import {
  ACCOUNT_TYPE_LABELS,
  downloadCsv,
  formatNumber,
  formatToman,
  JOURNAL_SOURCE_LABELS,
  todayIsoDate,
  TREASURY_METHOD_LABELS,
} from '../utils/format';

export function AccountingView() {
  const { db, addAccount, addJournalEntry, createTreasuryVoucher, createPurchaseOrder, receivePurchaseOrder, notify } = useRestaurant();
  const [tab, setTab] = useState<'journal' | 'treasury' | 'trial' | 'pnl' | 'accounts'>('journal');

  // Treasury Receipt / Payment modal
  const [tvOpen, setTvOpen] = useState<TreasuryVoucherType | null>(null);
  const [tvDate, setTvDate] = useState(todayIsoDate());
  const [tvParty, setTvParty] = useState('');
  const [tvAmount, setTvAmount] = useState('');
  const [tvCashBank, setTvCashBank] = useState('102');
  const [tvContra, setTvContra] = useState('104');
  const [tvMethod, setTvMethod] = useState<TreasuryPaymentMethod>('bank_transfer');
  const [tvTracking, setTvTracking] = useState('');
  const [tvDesc, setTvDesc] = useState('');

  // Quick Purchase Invoice modal
  const [piOpen, setPiOpen] = useState(false);
  const [piSupplier, setPiSupplier] = useState('');
  const [piIngId, setPiIngId] = useState(db.ingredients[0]?.id || '');
  const [piQty, setPiQty] = useState('10');
  const [piUnitCost, setPiUnitCost] = useState(String(db.ingredients[0]?.unitCost || 0));
  const [piPayAcc, setPiPayAcc] = useState('201');
  const [piVat, setPiVat] = useState(true);

  // Manual Journal Voucher modal
  const [jeOpen, setJeOpen] = useState(false);
  const [jeDate, setJeDate] = useState(todayIsoDate());
  const [jeDesc, setJeDesc] = useState('');
  const [jeRef, setJeRef] = useState('');
  const [jeSource, setJeSource] = useState<JournalEntrySource>('expense');
  const [draftLines, setDraftLines] = useState<{ accountCode: string; debit: string; credit: string }[]>([
    { accountCode: '502', debit: '', credit: '' },
    { accountCode: '102', debit: '', credit: '' },
  ]);

  // New Account modal
  const [accOpen, setAccOpen] = useState(false);
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('expense');
  const [accDesc, setAccDesc] = useState('');

  // Account totals calculation (Trial Balance)
  const trialBalance = useMemo(() => {
    const map = new Map<string, { code: string; name: string; type: AccountType; debit: number; credit: number }>();
    for (const a of db.accounts) {
      map.set(a.code, { code: a.code, name: a.name, type: a.type, debit: 0, credit: 0 });
    }
    for (const je of db.journalEntries) {
      for (const l of je.lines) {
        const cur = map.get(l.accountCode) || {
          code: l.accountCode,
          name: l.accountName,
          type: 'expense' as AccountType,
          debit: 0,
          credit: 0,
        };
        cur.debit += Number(l.debit) || 0;
        cur.credit += Number(l.credit) || 0;
        map.set(l.accountCode, cur);
      }
    }
    const rows = Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
    const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
    const totalCredit = rows.reduce((s, r) => s + r.credit, 0);
    return { rows, totalDebit, totalCredit };
  }, [db.accounts, db.journalEntries]);

  // Profit & Loss Statement
  const pnl = useMemo(() => {
    const getBal = (code: string) => {
      const r = trialBalance.rows.find((x) => x.code === code);
      return r ? { debit: r.debit, credit: r.credit } : { debit: 0, credit: 0 };
    };
    const salesGross = getBal('401').credit;
    const serviceRevenue = getBal('402').credit;
    const discounts = getBal('499').debit;
    const netRevenue = salesGross + serviceRevenue - discounts;

    const cogs = getBal('501').debit - getBal('501').credit;
    const grossProfit = netRevenue - cogs;

    const opExpenses = trialBalance.rows
      .filter((r) => r.type === 'expense' && r.code !== '501')
      .map((r) => ({ code: r.code, name: r.name, amount: r.debit - r.credit }));
    const totalOpEx = opExpenses.reduce((s, e) => s + e.amount, 0);
    const netIncome = grossProfit - totalOpEx;

    return { salesGross, serviceRevenue, discounts, netRevenue, cogs, grossProfit, opExpenses, totalOpEx, netIncome };
  }, [trialBalance]);

  const draftDebitSum = draftLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const draftCreditSum = draftLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced = draftDebitSum > 0 && Math.abs(draftDebitSum - draftCreditSum) < 1;

  const handleSubmitJournal = () => {
    const accMap = new Map(db.accounts.map((a) => [a.code, a.name]));
    const lines: JournalLine[] = draftLines.map((l) => ({
      accountCode: l.accountCode,
      accountName: accMap.get(l.accountCode) || l.accountCode,
      debit: Number(l.debit) || 0,
      credit: Number(l.credit) || 0,
    }));
    const ok = addJournalEntry({
      date: jeDate,
      description: jeDesc.trim() || 'ثبت سند حسابداری',
      source: jeSource,
      reference: jeRef.trim() || undefined,
      lines,
    });
    if (ok) {
      setJeOpen(false);
      setJeDesc('');
      setJeRef('');
      setDraftLines([
        { accountCode: '502', debit: '', credit: '' },
        { accountCode: '102', debit: '', credit: '' },
      ]);
    }
  };

  const handleAddAccount = () => {
    if (!accCode.trim() || !accName.trim()) return;
    addAccount({
      code: accCode.trim(),
      name: accName.trim(),
      type: accType,
      description: accDesc.trim() || undefined,
    });
    setAccCode('');
    setAccName('');
    setAccDesc('');
    setAccOpen(false);
  };

  const handleExportTrialCsv = () => {
    downloadCsv(
      `trial-balance-${todayIsoDate()}.csv`,
      ['کد حساب', 'نام حساب', 'ماهیت', 'گردش بدهکار', 'گردش بستانکار', 'مانده بدهکار', 'مانده بستانکار'],
      trialBalance.rows.map((r) => [
        r.code,
        r.name,
        ACCOUNT_TYPE_LABELS[r.type],
        r.debit,
        r.credit,
        r.debit > r.credit ? r.debit - r.credit : 0,
        r.credit > r.debit ? r.credit - r.debit : 0,
      ])
    );
  };

  const cashBal = (trialBalance.rows.find((r) => r.code === '101')?.debit || 0) - (trialBalance.rows.find((r) => r.code === '101')?.credit || 0);
  const bankBal = (trialBalance.rows.find((r) => r.code === '102')?.debit || 0) - (trialBalance.rows.find((r) => r.code === '102')?.credit || 0);
  const vatPayable = (trialBalance.rows.find((r) => r.code === '202')?.credit || 0) - (trialBalance.rows.find((r) => r.code === '202')?.debit || 0);

  return (
    <div className="space-y-6">
      {/* Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">موجودی نقدی و بانک (پوز)</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
            {formatToman(cashBal + bankBal)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            صندوق: {formatToman(cashBal)} · بانک: {formatToman(bankBal)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">درآمد خالص عملیاتی</div>
          <div className="text-xl font-bold text-teal-800 tabular-nums mt-2">
            {formatToman(pnl.netRevenue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            بهای تمام‌شده: {formatToman(pnl.cogs)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">سود / زیان خالص دوره</div>
          <div className={`text-xl font-bold tabular-nums mt-2 ${pnl.netIncome >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {formatToman(pnl.netIncome)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            هزینه‌های عملیاتی: {formatToman(pnl.totalOpEx)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">مانده مالیات ارزش افزوده</div>
          <div className="text-xl font-bold text-amber-700 tabular-nums mt-2">
            {formatToman(Math.max(0, vatPayable))}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            کد حساب ۲۰۲ (بستانکار پس از کسر اعتبار)
          </div>
        </div>
      </div>

      {/* Tabs + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {([
            ['journal', 'دفتر روزنامه و اسناد'],
            ['treasury', 'دریافت، پرداخت و خرید'],
            ['trial', 'تراز آزمایشی'],
            ['pnl', 'صورت سود و زیان'],
            ['accounts', 'کدینگ حساب‌ها'],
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setTvOpen('receipt');
              setTvContra('104');
              setTvParty('');
              setTvAmount('');
              setTvDesc('');
            }}
            className="h-10 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            دریافت
          </button>
          <button
            onClick={() => {
              setTvOpen('payment');
              setTvContra('201');
              setTvParty('');
              setTvAmount('');
              setTvDesc('');
            }}
            className="h-10 px-3 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            پرداخت
          </button>
          <button
            onClick={() => {
              const first = db.ingredients[0];
              setPiSupplier(first?.supplier || '');
              setPiIngId(first?.id || '');
              setPiUnitCost(String(first?.unitCost || 0));
              setPiOpen(true);
            }}
            className="h-10 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            فاکتور خرید
          </button>
          {tab === 'trial' && (
            <button
              onClick={handleExportTrialCsv}
              className="h-10 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              خروجی CSV
            </button>
          )}
          {tab === 'accounts' ? (
            <button
              onClick={() => setAccOpen(true)}
              className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              تعریف حساب جدید
            </button>
          ) : (
            <button
              onClick={() => setJeOpen(true)}
              className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              ثبت سند حسابداری
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Journal Entries */}
      {tab === 'journal' && (
        <div className="space-y-4">
          {db.journalEntries.map((je) => {
            const sumD = je.lines.reduce((s, l) => s + l.debit, 0);
            const sumC = je.lines.reduce((s, l) => s + l.credit, 0);
            return (
              <div key={je.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-slate-900">سند #{je.entryNumber}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="font-semibold text-slate-800">{je.description}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {JOURNAL_SOURCE_LABELS[je.source]}
                    <span className="mx-1.5">·</span>
                    <span className="tabular-nums">{je.date}</span>
                    <span className="mx-1.5">·</span>
                    <span>ثبت: {je.createdBy}</span>
                  </div>
                </div>
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-2 px-5 w-24">کد</th>
                      <th className="py-2 px-5">نام حساب</th>
                      <th className="py-2 px-5 text-left w-44">بدهکار</th>
                      <th className="py-2 px-5 text-left w-44">بستانکار</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {je.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="py-2 px-5 font-mono text-slate-500">{line.accountCode}</td>
                        <td className="py-2 px-5 font-medium text-slate-800">
                          {line.accountName}
                          {line.description && (
                            <span className="text-[11px] text-slate-400 mr-2">({line.description})</span>
                          )}
                        </td>
                        <td className="py-2 px-5 text-left tabular-nums font-semibold text-slate-900">
                          {line.debit > 0 ? formatToman(line.debit) : '—'}
                        </td>
                        <td className="py-2 px-5 text-left tabular-nums font-semibold text-slate-900">
                          {line.credit > 0 ? formatToman(line.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50/70 border-t border-slate-100 font-bold text-slate-700">
                      <td colSpan={2} className="py-2 px-5 text-[11px]">
                        جمع سند ({Math.abs(sumD - sumC) < 1 ? 'متوازن' : 'نامتوازن'})
                      </td>
                      <td className="py-2 px-5 text-left tabular-nums">{formatToman(sumD)}</td>
                      <td className="py-2 px-5 text-left tabular-nums">{formatToman(sumC)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab: Treasury Vouchers (Receipts, Payments & Purchase Invoices) */}
      {tab === 'treasury' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-900">
              دفتر اسناد دریافت و پرداخت خزانه‌داری ({formatNumber(db.treasuryVouchers.length)} سند)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-3 px-4">شماره / تاریخ</th>
                    <th className="py-3 px-4">نوع</th>
                    <th className="py-3 px-4">طرف حساب</th>
                    <th className="py-3 px-4">حساب مقابل</th>
                    <th className="py-3 px-4">روش / پیگیری</th>
                    <th className="py-3 px-4">مبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.treasuryVouchers.map((tv) => (
                    <tr key={tv.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{tv.voucherNumber}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{tv.date}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-bold">
                        <span className={tv.type === 'receipt' ? 'text-emerald-700' : 'text-amber-700'}>
                          {tv.type === 'receipt' ? 'دریافت وجه' : 'پرداخت وجه'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{tv.partyName}</td>
                      <td className="py-2.5 px-4 text-slate-600">{tv.contraAccountCode} — {tv.contraAccountName}</td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {TREASURY_METHOD_LABELS[tv.method]}
                        {tv.trackingCode ? ` · ${tv.trackingCode}` : ''}
                      </td>
                      <td className="py-2.5 px-4 font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatToman(tv.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-900">
              فاکتورهای خرید ثبت‌شده ({formatNumber(db.purchaseOrders.length)})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-3 px-4">شماره فاکتور</th>
                    <th className="py-3 px-4">تأمین‌کننده</th>
                    <th className="py-3 px-4">اقلام</th>
                    <th className="py-3 px-4">مبلغ کل</th>
                    <th className="py-3 px-4">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.purchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-bold">{po.poNumber}</td>
                      <td className="py-2.5 px-4 font-semibold">{po.supplierName}</td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {po.lines.map((l) => `${l.ingredientName} (${formatNumber(l.quantity)} ${l.unit})`).join('، ')}
                      </td>
                      <td className="py-2.5 px-4 font-bold tabular-nums">{formatToman(po.totalAmount)}</td>
                      <td className="py-2.5 px-4">
                        {po.status === 'ordered' ? (
                          <button
                            onClick={() => receivePurchaseOrder(po.id)}
                            className="h-7 px-2.5 text-[11px] font-bold bg-emerald-700 text-white rounded-md cursor-pointer"
                          >
                            رسید و ثبت سند
                          </button>
                        ) : (
                          <span className="text-emerald-700 font-semibold">رسید و ثبت‌شده</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Trial Balance */}
      {tab === 'trial' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-3 px-4">کد</th>
                  <th className="py-3 px-4">نام حساب</th>
                  <th className="py-3 px-4">ماهیت</th>
                  <th className="py-3 px-4 text-left">گردش بدهکار</th>
                  <th className="py-3 px-4 text-left">گردش بستانکار</th>
                  <th className="py-3 px-4 text-left">مانده بدهکار</th>
                  <th className="py-3 px-4 text-left">مانده بستانکار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trialBalance.rows.map((r) => (
                  <tr key={r.code} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-500">{r.code}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                    <td className="py-2.5 px-4 text-slate-500">{ACCOUNT_TYPE_LABELS[r.type]}</td>
                    <td className="py-2.5 px-4 text-left tabular-nums">{formatNumber(r.debit)}</td>
                    <td className="py-2.5 px-4 text-left tabular-nums">{formatNumber(r.credit)}</td>
                    <td className="py-2.5 px-4 text-left tabular-nums font-bold text-slate-900">
                      {r.debit > r.credit ? formatNumber(r.debit - r.credit) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-left tabular-nums font-bold text-teal-800">
                      {r.credit > r.debit ? formatNumber(r.credit - r.debit) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-900 text-white font-bold">
                  <td colSpan={3} className="py-3 px-4">
                    جمع کل تراز ({Math.abs(trialBalance.totalDebit - trialBalance.totalCredit) < 1 ? 'متوازن' : 'نیاز به بررسی'})
                  </td>
                  <td className="py-3 px-4 text-left tabular-nums">{formatNumber(trialBalance.totalDebit)}</td>
                  <td className="py-3 px-4 text-left tabular-nums">{formatNumber(trialBalance.totalCredit)}</td>
                  <td colSpan={2} className="py-3 px-4 text-left text-[11px] font-normal text-slate-300">
                    ارقام به تومان
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Income Statement / P&L */}
      {tab === 'pnl' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-5 text-xs">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-900">صورت سود و زیان رستوران</h3>
            <p className="text-slate-500 mt-0.5">بر اساس اسناد دفتر روزنامه ثبت‌شده تا این لحظه</p>
          </div>
          <div className="space-y-2.5">
            <div className="flex justify-between">
              <span className="text-slate-700">فروش ناخالص غذا و نوشیدنی</span>
              <span className="tabular-nums font-semibold">{formatToman(pnl.salesGross)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-700">درآمد حق سرویس سالن</span>
              <span className="tabular-nums font-semibold">{formatToman(pnl.serviceRevenue)}</span>
            </div>
            <div className="flex justify-between text-red-700">
              <span>کسر: تخفیفات فروش و امتیاز باشگاه</span>
              <span className="tabular-nums">-{formatToman(pnl.discounts)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-slate-900 text-sm">
              <span>فروش خالص</span>
              <span className="tabular-nums">{formatToman(pnl.netRevenue)}</span>
            </div>
            <div className="flex justify-between text-amber-800 pt-2">
              <span>کسر: بهای تمام‌شده کالای فروش‌رفته (فرمولاسیون)</span>
              <span className="tabular-nums">-{formatToman(pnl.cogs)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-teal-800 text-sm">
              <span>سود ناخالص</span>
              <span className="tabular-nums">{formatToman(pnl.grossProfit)}</span>
            </div>
            <div className="pt-3 space-y-1.5">
              <div className="font-bold text-slate-500">هزینه‌های عملیاتی</div>
              {pnl.opExpenses.map((ex) => (
                <div key={ex.code} className="flex justify-between pr-3">
                  <span className="text-slate-600">{ex.name}</span>
                  <span className="tabular-nums">{formatToman(ex.amount)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between pt-3 border-t-2 border-slate-900 font-extrabold text-base">
              <span>سود / (زیان) خالص دوره</span>
              <span className={`tabular-nums ${pnl.netIncome >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                {formatToman(pnl.netIncome)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Chart of Accounts */}
      {tab === 'accounts' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                <th className="py-3 px-4 w-24">کد حساب</th>
                <th className="py-3 px-4">عنوان حساب</th>
                <th className="py-3 px-4">گروه / ماهیت</th>
                <th className="py-3 px-4">توضیحات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.accounts.map((a) => (
                <tr key={a.code} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{a.code}</td>
                  <td className="py-2.5 px-4 font-semibold text-slate-800">{a.name}</td>
                  <td className="py-2.5 px-4 text-teal-800 font-medium">{ACCOUNT_TYPE_LABELS[a.type]}</td>
                  <td className="py-2.5 px-4 text-slate-500">{a.description || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Manual Journal Entry Modal */}
      {jeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ثبت سند حسابداری دوطرفه / هزینه</h3>
              <button onClick={() => setJeOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="date"
                  value={jeDate}
                  onChange={(e) => setJeDate(e.target.value)}
                  className="h-10 px-3 border border-slate-200 rounded-lg"
                />
                <select
                  value={jeSource}
                  onChange={(e) => setJeSource(e.target.value as JournalEntrySource)}
                  className="h-10 px-3 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="expense">ثبت هزینه عملیاتی</option>
                  <option value="manual">سند دستی / اصلاحی</option>
                  <option value="purchase">خرید مواد اولیه</option>
                  <option value="tax_payment">پرداخت مالیات</option>
                </select>
                <input
                  type="text"
                  value={jeRef}
                  onChange={(e) => setJeRef(e.target.value)}
                  placeholder="شماره فاکتور / عطف"
                  className="h-10 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <input
                type="text"
                value={jeDesc}
                onChange={(e) => setJeDesc(e.target.value)}
                placeholder="شرح سند (مثلاً پرداخت حقوق پرسنل آشپزخانه)"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg"
              />
              <div className="space-y-2">
                {draftLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.accountCode}
                      onChange={(e) =>
                        setDraftLines((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, accountCode: e.target.value } : p))
                        )
                      }
                      className="col-span-5 h-10 px-2.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {db.accounts.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      placeholder="بدهکار"
                      value={line.debit}
                      onChange={(e) =>
                        setDraftLines((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, debit: e.target.value, credit: e.target.value ? '' : p.credit } : p))
                        )
                      }
                      className="col-span-3 h-10 px-2.5 border border-slate-200 rounded-lg tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="بستانکار"
                      value={line.credit}
                      onChange={(e) =>
                        setDraftLines((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, credit: e.target.value, debit: e.target.value ? '' : p.debit } : p))
                        )
                      }
                      className="col-span-3 h-10 px-2.5 border border-slate-200 rounded-lg tabular-nums"
                    />
                    <button
                      onClick={() => setDraftLines((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== idx) : prev))}
                      className="col-span-1 flex justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => setDraftLines((prev) => [...prev, { accountCode: '102', debit: '', credit: '' }])}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  + افزودن ردیف سند
                </button>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                <span>جمع بدهکار: <strong className="tabular-nums">{formatToman(draftDebitSum)}</strong></span>
                <span>جمع بستانکار: <strong className="tabular-nums">{formatToman(draftCreditSum)}</strong></span>
                <span className={`font-bold ${isBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
                  {isBalanced ? 'سند متوازن است' : 'اختلاف: ' + formatToman(Math.abs(draftDebitSum - draftCreditSum))}
                </span>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={handleSubmitJournal}
                disabled={!isBalanced}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
              >
                ثبت نهایی سند
              </button>
              <button
                onClick={() => setJeOpen(false)}
                className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Account Modal */}
      {accOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-sm p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">تعریف حساب جدید در کدینگ</h3>
            <input
              type="text"
              dir="ltr"
              value={accCode}
              onChange={(e) => setAccCode(e.target.value)}
              placeholder="کد حساب (مثلاً 506)"
              className="w-full h-10 px-3 font-mono text-right border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="نام حساب (مثلاً هزینه پیک و ارسال)"
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <select
              value={accType}
              onChange={(e) => setAccType(e.target.value as AccountType)}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
            >
              {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
                <option key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</option>
              ))}
            </select>
            <input
              type="text"
              value={accDesc}
              onChange={(e) => setAccDesc(e.target.value)}
              placeholder="توضیحات..."
              className="w-full h-10 px-3 border border-slate-200 rounded-lg"
            />
            <div className="flex gap-2 pt-1">
              <button
                onClick={handleAddAccount}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره حساب
              </button>
              <button onClick={() => setAccOpen(false)} className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer">
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Treasury Receipt / Payment Modal */}
      {tvOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {tvOpen === 'receipt' ? 'ثبت سند دریافت وجه' : 'ثبت سند پرداخت وجه'}
              </h3>
              <button onClick={() => setTvOpen(null)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="date" value={tvDate} onChange={(e) => setTvDate(e.target.value)} className="h-10 px-3 border border-slate-200 rounded-lg" />
              <select value={tvMethod} onChange={(e) => setTvMethod(e.target.value as TreasuryPaymentMethod)} className="h-10 px-2.5 border border-slate-200 rounded-lg bg-white">
                {Object.entries(TREASURY_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <input value={tvParty} onChange={(e) => setTvParty(e.target.value)} placeholder={tvOpen === 'receipt' ? 'نام پرداخت‌کننده / مشتری / شرکت' : 'نام دریافت‌کننده / تأمین‌کننده / پرسنل'} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <input type="number" min={1} value={tvAmount} onChange={(e) => setTvAmount(e.target.value)} placeholder="مبلغ (تومان)" className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
            <select value={tvCashBank} onChange={(e) => setTvCashBank(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
              <option value="102">۱۰۲ — بانک و کارتخوان پوز</option>
              <option value="101">۱۰۱ — صندوق نقدی رستوران</option>
            </select>
            <select value={tvContra} onChange={(e) => setTvContra(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
              {db.accounts.filter((a) => a.code !== '101' && a.code !== '102').map((a) => (
                <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
              ))}
            </select>
            <input value={tvTracking} onChange={(e) => setTvTracking(e.target.value)} placeholder="شماره پیگیری / چک (اختیاری)" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <input value={tvDesc} onChange={(e) => setTvDesc(e.target.value)} placeholder="شرح سند..." className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => {
                  const amount = Number(tvAmount) || 0;
                  if (!tvParty.trim() || amount <= 0) {
                    notify('نام طرف حساب و مبلغ معتبر الزامی است.', 'warning');
                    return;
                  }
                  createTreasuryVoucher({
                    type: tvOpen,
                    date: tvDate,
                    partyName: tvParty,
                    amount,
                    cashBankAccountCode: tvCashBank,
                    contraAccountCode: tvContra,
                    method: tvMethod,
                    trackingCode: tvTracking,
                    description: tvDesc,
                  });
                  setTvOpen(null);
                  setTab('treasury');
                }}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت سند و صدور قید مالی
              </button>
              <button onClick={() => setTvOpen(null)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Purchase Invoice Modal */}
      {piOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ثبت سریع فاکتور خرید کالا</h3>
              <button onClick={() => setPiOpen(false)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <input value={piSupplier} onChange={(e) => setPiSupplier(e.target.value)} placeholder="نام فروشنده / تأمین‌کننده" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <select
              value={piIngId}
              onChange={(e) => {
                setPiIngId(e.target.value);
                const ing = db.ingredients.find((i) => i.id === e.target.value);
                if (ing) setPiUnitCost(String(ing.unitCost));
              }}
              className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
            >
              {db.ingredients.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={0.1} step="any" value={piQty} onChange={(e) => setPiQty(e.target.value)} placeholder="مقدار" className="h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
              <input type="number" min={0} value={piUnitCost} onChange={(e) => setPiUnitCost(e.target.value)} placeholder="فی واحد (تومان)" className="h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
            </div>
            <select value={piPayAcc} onChange={(e) => setPiPayAcc(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
              <option value="201">۲۰۱ — حساب پرداختنی (نسیه)</option>
              <option value="102">۱۰۲ — بانک و کارتخوان</option>
              <option value="101">۱۰۱ — صندوق نقدی</option>
            </select>
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={piVat} onChange={(e) => setPiVat(e.target.checked)} className="accent-teal-700 w-4 h-4" />
              مشمول مالیات ارزش افزوده ({formatNumber(db.settings.taxPercent)}٪)
            </label>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => {
                  const ing = db.ingredients.find((i) => i.id === piIngId);
                  const qty = Number(piQty) || 0;
                  const unitCost = Number(piUnitCost) || 0;
                  if (!piSupplier.trim() || !ing || qty <= 0) return;
                  createPurchaseOrder({
                    supplierName: piSupplier.trim(),
                    branchId: db.branches[0]?.id || 'br_central',
                    warehouseId: db.warehouses[0]?.id || 'wh_central',
                    paymentAccountCode: piPayAcc,
                    includeVat: piVat,
                    lines: [{ ingredientId: ing.id, ingredientName: ing.name, quantity: qty, unit: ing.unit, unitCost, totalCost: Math.round(qty * unitCost) }],
                    note: 'ثبت مستقیم فاکتور خرید از حسابداری',
                  });
                  setPiOpen(false);
                  setTab('treasury');
                }}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت فاکتور خرید
              </button>
              <button onClick={() => setPiOpen(false)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
