import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Download,
  FileCheck2,
  Plus,
  Printer,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type {
  ChequeRecord,
  ChequeStatus,
  ChequeType,
  TreasuryPaymentMethod,
  TreasuryVoucherType,
} from '../types/restaurant';
import {
  CHEQUE_STATUS_LABELS,
  CHEQUE_TYPE_LABELS,
  downloadCsv,
  formatNumber,
  formatToman,
  todayIsoDate,
  TREASURY_METHOD_LABELS,
} from '../utils/format';
import { DocumentLayoutModal } from './DocumentLayoutModal';

export function TreasuryView() {
  const {
    db,
    activeBranchId,
    createTreasuryVoucher,
    upsertCheque,
    updateChequeStatus,
    deleteCheque,
    transferBetweenTreasuryAccounts,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<'overview' | 'vouchers' | 'cheques' | 'reports'>('overview');
  const [printVoucherId, setPrintVoucherId] = useState<string | null>(null);

  // Receipt / Payment Modal
  const [tvOpen, setTvOpen] = useState<TreasuryVoucherType | null>(null);
  const [tvDate, setTvDate] = useState(todayIsoDate());
  const [tvParty, setTvParty] = useState('');
  const [tvAmount, setTvAmount] = useState('');
  const [tvCashBank, setTvCashBank] = useState('1021');
  const [tvContra, setTvContra] = useState('104');
  const [tvMethod, setTvMethod] = useState<TreasuryPaymentMethod>('bank_transfer');
  const [tvTracking, setTvTracking] = useState('');
  const [tvDesc, setTvDesc] = useState('');

  // Transfer Modal
  const [trOpen, setTrOpen] = useState(false);
  const [trFrom, setTrFrom] = useState('101');
  const [trTo, setTrTo] = useState('1021');
  const [trAmount, setTrAmount] = useState('');
  const [trDate, setTrDate] = useState(todayIsoDate());
  const [trTracking, setTrTracking] = useState('');
  const [trDesc, setTrDesc] = useState('');

  // Cheque Modal
  const [chOpen, setChOpen] = useState(false);
  const [chType, setChType] = useState<ChequeType>('receivable');
  const [chNumber, setChNumber] = useState('');
  const [chSayadi, setChSayadi] = useState('');
  const [chBank, setChBank] = useState('بانک ملت');
  const [chBranch, setChBranch] = useState('شعبه مرکزی');
  const [chParty, setChParty] = useState('');
  const [chIssueDate, setChIssueDate] = useState(todayIsoDate());
  const [chDueDate, setChDueDate] = useState(todayIsoDate());
  const [chAmount, setChAmount] = useState('');
  const [chAccCode, setChAccCode] = useState('1021');
  const [chDesc, setChDesc] = useState('');

  const cashBankAccounts = useMemo(
    () =>
      db.accounts
        .filter((a) => (a.code === '101' || a.code === '102' || a.code.startsWith('102')) && a.level !== 'group')
        .sort((a, b) => a.code.localeCompare(b.code)),
    [db.accounts]
  );

  // Exclude hidden documents strictly from treasury balances & analytics
  const activeJEs = useMemo(
    () =>
      db.journalEntries.filter((je) => {
        if (je.isHidden) return false;
        if (activeBranchId !== 'all' && je.branchId && je.branchId !== activeBranchId) return false;
        return true;
      }),
    [db.journalEntries, activeBranchId]
  );

  const activeVouchers = useMemo(
    () =>
      db.treasuryVouchers.filter((v) => {
        if (v.isHidden) return false;
        if (activeBranchId !== 'all' && v.branchId && v.branchId !== activeBranchId) return false;
        return true;
      }),
    [db.treasuryVouchers, activeBranchId]
  );

  const activeCheques = useMemo(
    () =>
      db.cheques.filter((c) => {
        if (activeBranchId !== 'all' && c.branchId && c.branchId !== activeBranchId) return false;
        return true;
      }),
    [db.cheques, activeBranchId]
  );

  const accountBalances = useMemo(() => {
    const totals = new Map<string, { debit: number; credit: number }>();
    for (const je of activeJEs) {
      for (const l of je.lines) {
        const cur = totals.get(l.accountCode) || { debit: 0, credit: 0 };
        cur.debit += Number(l.debit) || 0;
        cur.credit += Number(l.credit) || 0;
        totals.set(l.accountCode, cur);
      }
    }
    return cashBankAccounts.map((acc) => {
      const t = totals.get(acc.code) || { debit: 0, credit: 0 };
      return {
        ...acc,
        inflow: t.debit,
        outflow: t.credit,
        balance: t.debit - t.credit,
      };
    });
  }, [activeJEs, cashBankAccounts]);

  const totalCashLiquidity = accountBalances.reduce((s, a) => s + a.balance, 0);
  const totalReceipts = activeVouchers.filter((v) => v.type === 'receipt').reduce((s, v) => s + v.amount, 0);
  const totalPayments = activeVouchers.filter((v) => v.type === 'payment').reduce((s, v) => s + v.amount, 0);
  const pendingReceivableCheques = activeCheques
    .filter((c) => c.type === 'receivable' && (c.status === 'pending' || c.status === 'deposited'))
    .reduce((s, c) => s + c.amount, 0);
  const pendingPayableCheques = activeCheques
    .filter((c) => c.type === 'payable' && (c.status === 'pending' || c.status === 'deposited'))
    .reduce((s, c) => s + c.amount, 0);

  const methodBreakdown = useMemo(() => {
    const map = new Map<TreasuryPaymentMethod, { receipt: number; payment: number; count: number }>();
    for (const v of activeVouchers) {
      const cur = map.get(v.method) || { receipt: 0, payment: 0, count: 0 };
      if (v.type === 'receipt') cur.receipt += v.amount;
      else cur.payment += v.amount;
      cur.count += 1;
      map.set(v.method, cur);
    }
    return Array.from(map.entries()).map(([method, data]) => ({ method, ...data }));
  }, [activeVouchers]);

  const handleSaveCheque = () => {
    const amount = Number(chAmount) || 0;
    if (!chNumber.trim() || !chParty.trim() || amount <= 0) {
      notify('شماره چک، طرف حساب و مبلغ معتبر الزامی است.', 'warning');
      return;
    }
    upsertCheque({
      chequeNumber: chNumber.trim(),
      sayadiId: chSayadi.trim() || 'نامشخص',
      type: chType,
      bankName: chBank.trim() || 'بانک',
      branchName: chBranch.trim() || 'مرکزی',
      partyName: chParty.trim(),
      issueDate: chIssueDate,
      dueDate: chDueDate,
      amount,
      accountCode: chAccCode,
      branchId: activeBranchId !== 'all' ? activeBranchId : db.branches[0]?.id,
      status: 'pending',
      description: chDesc.trim() || undefined,
    });
    setChOpen(false);
    setChNumber('');
    setChSayadi('');
    setChParty('');
    setChAmount('');
    setChDesc('');
  };

  const handleTransfer = () => {
    const amount = Number(trAmount) || 0;
    const ok = transferBetweenTreasuryAccounts({
      fromAccountCode: trFrom,
      toAccountCode: trTo,
      amount,
      date: trDate,
      trackingCode: trTracking.trim() || undefined,
      description: trDesc.trim() || 'انتقال وجه بین حساب‌های خزانه',
      branchId: activeBranchId !== 'all' ? activeBranchId : db.branches[0]?.id,
    });
    if (ok) {
      setTrOpen(false);
      setTrAmount('');
      setTrTracking('');
      setTrDesc('');
    }
  };

  const exportVouchersCsv = () => {
    downloadCsv(
      `treasury-vouchers-${todayIsoDate()}.csv`,
      ['شماره سند', 'تاریخ', 'نوع', 'طرف حساب', 'حساب خزانه', 'حساب مقابل', 'روش پرداخت', 'مبلغ', 'شرح'],
      activeVouchers.map((v) => [
        v.voucherNumber,
        v.date,
        v.type === 'receipt' ? 'دریافت' : 'پرداخت',
        v.partyName,
        v.cashBankAccountCode,
        `${v.contraAccountCode} - ${v.contraAccountName}`,
        TREASURY_METHOD_LABELS[v.method],
        v.amount,
        v.description,
      ])
    );
  };

  const chequeStatusColor = (s: ChequeStatus) =>
    s === 'cleared'
      ? 'text-emerald-700'
      : s === 'bounced'
        ? 'text-red-700'
        : s === 'deposited'
          ? 'text-teal-700'
          : 'text-amber-700';

  const maxBarValue = Math.max(1, totalReceipts, totalPayments, ...accountBalances.map((a) => Math.abs(a.balance)));

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>مجموع نقدینگی و بانک‌ها</span>
            <Wallet className="w-4 h-4 text-teal-700" />
          </div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
            {formatToman(totalCashLiquidity)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {formatNumber(accountBalances.length)} حساب صندوق و بانکی فعال
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">دریافتی‌های دوره</div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-2">
            {formatToman(totalReceipts)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            خالص جریان خزانه: {formatToman(totalReceipts - totalPayments)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">پرداختی‌های دوره</div>
          <div className="text-xl font-bold text-amber-700 tabular-nums mt-2">
            {formatToman(totalPayments)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {formatNumber(activeVouchers.filter((v) => v.type === 'payment').length)} قبض پرداخت فعال
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">چک‌های در جریان (صیادی)</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
            {formatToman(pendingReceivableCheques)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            پرداختنی: {formatToman(pendingPayableCheques)}
          </div>
        </div>
      </div>

      {/* Tabs + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {([
            ['overview', 'صندوق‌ها و بانک‌ها'],
            ['vouchers', 'دریافت و پرداخت'],
            ['cheques', 'مدیریت چک‌های صیادی'],
            ['reports', 'گزارش‌های تحلیلی خزانه'],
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
            className="h-9 px-3 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            دریافت وجه
          </button>
          <button
            onClick={() => {
              setTvOpen('payment');
              setTvContra('201');
              setTvParty('');
              setTvAmount('');
              setTvDesc('');
            }}
            className="h-9 px-3 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            پرداخت وجه
          </button>
          <button
            onClick={() => setTrOpen(true)}
            className="h-9 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            انتقال بین حساب‌ها
          </button>
          <button
            onClick={() => setChOpen(true)}
            className="h-9 px-3.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            ثبت چک صیادی
          </button>
        </div>
      </div>

      {/* Overview: Bank Accounts & Safes */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accountBalances.map((acc) => (
            <div key={acc.code} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">کد {acc.code}</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{acc.name}</div>
                </div>
                <Banknote className="w-5 h-5 text-teal-700 shrink-0" />
              </div>
              <div className={`text-xl font-extrabold tabular-nums ${acc.balance >= 0 ? 'text-slate-900' : 'text-red-700'}`}>
                {formatToman(acc.balance)}
              </div>
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <div className="text-slate-400">ورودی (بدهکار)</div>
                  <div className="font-semibold text-emerald-700 tabular-nums mt-0.5">{formatToman(acc.inflow)}</div>
                </div>
                <div>
                  <div className="text-slate-400">خروجی (بستانکار)</div>
                  <div className="font-semibold text-amber-700 tabular-nums mt-0.5">{formatToman(acc.outflow)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Vouchers Ledger */}
      {tab === 'vouchers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-900">
              دفتر قبوض دریافت و پرداخت خزانه ({formatNumber(activeVouchers.length)} سند)
            </div>
            <button
              onClick={exportVouchersCsv}
              className="h-8 px-3 text-[11px] font-semibold bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              خروجی CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                <tr>
                  <th className="py-3 px-4">شماره / تاریخ</th>
                  <th className="py-3 px-4">نوع</th>
                  <th className="py-3 px-4">طرف حساب</th>
                  <th className="py-3 px-4">حساب خزانه</th>
                  <th className="py-3 px-4">حساب مقابل</th>
                  <th className="py-3 px-4">روش پرداخت</th>
                  <th className="py-3 px-4">مبلغ</th>
                  <th className="py-3 px-4 text-center">چاپ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeVouchers.map((tv) => (
                  <tr key={tv.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900">{tv.voucherNumber}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{tv.date}</div>
                    </td>
                    <td className="py-2.5 px-4 font-bold whitespace-nowrap">
                      <span className={tv.type === 'receipt' ? 'text-emerald-700' : 'text-amber-700'}>
                        {tv.type === 'receipt' ? 'دریافت' : 'پرداخت'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{tv.partyName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{tv.cashBankAccountCode}</td>
                    <td className="py-2.5 px-4 text-slate-600">{tv.contraAccountCode} — {tv.contraAccountName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{TREASURY_METHOD_LABELS[tv.method]}</td>
                    <td className="py-2.5 px-4 font-bold tabular-nums whitespace-nowrap">{formatToman(tv.amount)}</td>
                    <td className="py-2.5 px-4 text-center">
                      <button
                        onClick={() => setPrintVoucherId(tv.id)}
                        className="h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded-md hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        چاپ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cheques Registry */}
      {tab === 'cheques' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-teal-700" />
              دفتر چک‌های دریافتنی و پرداختنی صیادی ({formatNumber(activeCheques.length)})
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                <tr>
                  <th className="py-3 px-4">شماره چک / صیادی</th>
                  <th className="py-3 px-4">نوع</th>
                  <th className="py-3 px-4">طرف حساب</th>
                  <th className="py-3 px-4">بانک / شعبه</th>
                  <th className="py-3 px-4">سررسید</th>
                  <th className="py-3 px-4">مبلغ</th>
                  <th className="py-3 px-4">وضعیت</th>
                  <th className="py-3 px-4 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeCheques.map((ch: ChequeRecord) => (
                  <tr key={ch.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900">{ch.chequeNumber}</div>
                      <div className="text-[10px] font-mono text-slate-400" dir="ltr">{ch.sayadiId}</div>
                    </td>
                    <td className="py-2.5 px-4 font-semibold whitespace-nowrap">
                      <span className={ch.type === 'receivable' ? 'text-emerald-700' : 'text-amber-700'}>
                        {CHEQUE_TYPE_LABELS[ch.type]}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{ch.partyName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{ch.bankName} · {ch.branchName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">{ch.dueDate}</td>
                    <td className="py-2.5 px-4 font-bold tabular-nums whitespace-nowrap">{formatToman(ch.amount)}</td>
                    <td className={`py-2.5 px-4 font-bold whitespace-nowrap ${chequeStatusColor(ch.status)}`}>
                      {CHEQUE_STATUS_LABELS[ch.status]}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <select
                          value={ch.status}
                          onChange={(e) => updateChequeStatus(ch.id, e.target.value as ChequeStatus)}
                          className="h-7 px-2 text-[11px] bg-white border border-slate-200 rounded-md"
                        >
                          {(Object.keys(CHEQUE_STATUS_LABELS) as ChequeStatus[]).map((st) => (
                            <option key={st} value={st}>{CHEQUE_STATUS_LABELS[st]}</option>
                          ))}
                        </select>
                        <button
                          onClick={() => deleteCheque(ch.id)}
                          className="h-7 w-7 inline-flex items-center justify-center border border-slate-200 rounded-md hover:bg-red-50 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {activeCheques.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">چکی ثبت نشده است.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Analytical Treasury Reports */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">توزیع نقدینگی در صندوق و حساب‌های بانکی</h3>
            <div className="space-y-3">
              {accountBalances.map((acc) => {
                const pct = Math.min(100, Math.round((Math.abs(acc.balance) / maxBarValue) * 100));
                return (
                  <div key={acc.code} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-800">{acc.code} — {acc.name}</span>
                      <span className="tabular-nums font-bold text-slate-900">{formatToman(acc.balance)}</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${acc.balance >= 0 ? 'bg-teal-700' : 'bg-red-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">تفکیک عملیات خزانه بر اساس روش پرداخت</h3>
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2">روش پرداخت</th>
                  <th className="py-2 text-center">تعداد</th>
                  <th className="py-2 text-left">جمع دریافت</th>
                  <th className="py-2 text-left">جمع پرداخت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {methodBreakdown.map((m) => (
                  <tr key={m.method}>
                    <td className="py-2.5 font-semibold text-slate-800">{TREASURY_METHOD_LABELS[m.method]}</td>
                    <td className="py-2.5 text-center tabular-nums">{formatNumber(m.count)}</td>
                    <td className="py-2.5 text-left tabular-nums text-emerald-700 font-semibold">{formatToman(m.receipt)}</td>
                    <td className="py-2.5 text-left tabular-nums text-amber-700 font-semibold">{formatToman(m.payment)}</td>
                  </tr>
                ))}
                {methodBreakdown.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400">سندی برای گزارش‌گیری ثبت نشده است.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receipt / Payment Modal */}
      {tvOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{tvOpen === 'receipt' ? 'ثبت دریافت وجه خزانه' : 'ثبت پرداخت وجه خزانه'}</h3>
              <button onClick={() => setTvOpen(null)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="date" value={tvDate} onChange={(e) => setTvDate(e.target.value)} className="h-10 px-3 border border-slate-200 rounded-lg" />
              <select value={tvMethod} onChange={(e) => setTvMethod(e.target.value as TreasuryPaymentMethod)} className="h-10 px-2.5 border border-slate-200 rounded-lg bg-white">
                {Object.entries(TREASURY_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <input value={tvParty} onChange={(e) => setTvParty(e.target.value)} placeholder="نام طرف حساب" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <input type="number" min={1} value={tvAmount} onChange={(e) => setTvAmount(e.target.value)} placeholder="مبلغ (تومان)" className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
            <select value={tvCashBank} onChange={(e) => setTvCashBank(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
              {cashBankAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
            <select value={tvContra} onChange={(e) => setTvContra(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
              {db.accounts.filter((a) => a.level !== 'group' && a.code !== '101' && a.code !== '102').map((a) => (
                <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
              ))}
            </select>
            <input value={tvTracking} onChange={(e) => setTvTracking(e.target.value)} placeholder="شماره پیگیری (اختیاری)" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <input value={tvDesc} onChange={(e) => setTvDesc(e.target.value)} placeholder="شرح سند..." className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => {
                  const amount = Number(tvAmount) || 0;
                  if (!tvParty.trim() || amount <= 0) {
                    notify('طرف حساب و مبلغ الزامی است.', 'warning');
                    return;
                  }
                  createTreasuryVoucher({
                    type: tvOpen,
                    date: tvDate,
                    partyName: tvParty.trim(),
                    amount,
                    cashBankAccountCode: tvCashBank,
                    contraAccountCode: tvContra,
                    method: tvMethod,
                    trackingCode: tvTracking.trim() || undefined,
                    description: tvDesc.trim() || 'ثبت از خزانه‌داری',
                  });
                  setTvOpen(null);
                  setTab('vouchers');
                }}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت نهایی و صدور سند
              </button>
              <button onClick={() => setTvOpen(null)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}

      {/* Inter-Account Transfer Modal */}
      {trOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">انتقال وجه بین صندوق و بانک‌ها</h3>
              <button onClick={() => setTrOpen(false)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">از حساب (مبدأ)</label>
              <select value={trFrom} onChange={(e) => setTrFrom(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
                {cashBankAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">به حساب (مقصد)</label>
              <select value={trTo} onChange={(e) => setTrTo(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
                {cashBankAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="date" value={trDate} onChange={(e) => setTrDate(e.target.value)} className="h-10 px-3 border border-slate-200 rounded-lg" />
              <input type="number" min={1} value={trAmount} onChange={(e) => setTrAmount(e.target.value)} placeholder="مبلغ (تومان)" className="h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
            </div>
            <input value={trTracking} onChange={(e) => setTrTracking(e.target.value)} placeholder="شماره پیگیری / فیش واریز" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <input value={trDesc} onChange={(e) => setTrDesc(e.target.value)} placeholder="شرح انتقال وجه" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="flex gap-2 pt-1">
              <button onClick={handleTransfer} className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">
                ثبت انتقال و سند مالی
              </button>
              <button onClick={() => setTrOpen(false)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}

      {/* Register Cheque Modal */}
      {chOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ثبت چک صیادی</h3>
              <button onClick={() => setChOpen(false)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select value={chType} onChange={(e) => setChType(e.target.value as ChequeType)} className="h-10 px-3 border border-slate-200 rounded-lg bg-white">
                <option value="receivable">چک دریافتنی (از مشتری)</option>
                <option value="payable">چک پرداختنی (به تأمین‌کننده)</option>
              </select>
              <input value={chNumber} onChange={(e) => setChNumber(e.target.value)} placeholder="شماره برگ چک" className="h-10 px-3 border border-slate-200 rounded-lg font-mono" />
            </div>
            <input dir="ltr" value={chSayadi} onChange={(e) => setChSayadi(e.target.value)} placeholder="شناسه ۱۶ رقمی صیادی" className="w-full h-10 px-3 border border-slate-200 rounded-lg font-mono text-right" />
            <div className="grid grid-cols-2 gap-3">
              <input value={chBank} onChange={(e) => setChBank(e.target.value)} placeholder="نام بانک" className="h-10 px-3 border border-slate-200 rounded-lg" />
              <input value={chBranch} onChange={(e) => setChBranch(e.target.value)} placeholder="شعبه" className="h-10 px-3 border border-slate-200 rounded-lg" />
            </div>
            <input value={chParty} onChange={(e) => setChParty(e.target.value)} placeholder="نام طرف حساب (صادرکننده / ذی‌نفع)" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">تاریخ صدور</label>
                <input type="date" value={chIssueDate} onChange={(e) => setChIssueDate(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">تاریخ سررسید</label>
                <input type="date" value={chDueDate} onChange={(e) => setChDueDate(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={1} value={chAmount} onChange={(e) => setChAmount(e.target.value)} placeholder="مبلغ (تومان)" className="h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
              <select value={chAccCode} onChange={(e) => setChAccCode(e.target.value)} className="h-10 px-3 border border-slate-200 rounded-lg bg-white">
                {cashBankAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <input value={chDesc} onChange={(e) => setChDesc(e.target.value)} placeholder="توضیحات / بابت" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="flex gap-2 pt-1">
              <button onClick={handleSaveCheque} className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">
                ثبت چک و صدور قید مالی
              </button>
              <button onClick={() => setChOpen(false)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}

      {printVoucherId && (
        <DocumentLayoutModal
          docKind="treasury_voucher"
          docId={printVoucherId}
          initialMode="view"
          onClose={() => setPrintVoucherId(null)}
        />
      )}
    </div>
  );
}
