import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Unlock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import {
  formatDateTime,
  formatNumber,
  formatToman,
  SYNC_OP_KIND_LABELS,
  SYNC_STATUS_LABELS,
} from '../utils/format';

interface LedgerEntryRow {
  clientOpId: string;
  sqlDocNumber: string;
  sequence: number;
  kind: string;
  docId: string;
  docNumber: string;
  amount: number;
  summary: string;
  branchId?: string;
  createdAt: string;
  committedAt: string;
}

export function SyncCenterView() {
  const {
    syncQueue,
    isOnline,
    simulatedOffline,
    setSimulatedOffline,
    serverSyncStatus,
    flushSyncQueue,
    notify,
  } = useRestaurant();

  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntryRow[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [flushing, setFlushing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'committed' | 'failed'>('all');

  const effectivelyOnline = isOnline && !simulatedOffline;

  const loadServerLedger = useCallback(async (silent = false) => {
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const res = await fetch('/api/sync/ledger?limit=100');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ok?: boolean; entries?: LedgerEntryRow[] };
      if (Array.isArray(data.entries)) {
        setLedgerEntries(data.entries);
        if (!silent) notify('دفتر ثبت نهایی سرور SQL بروزرسانی شد.', 'info');
      }
    } catch {
      setLedgerError('ارتباط با سرور SQL برقرار نشد. در صورت آنلاین شدن، دوباره تلاش کنید.');
    } finally {
      setLedgerLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (effectivelyOnline) {
      void loadServerLedger(true);
    }
  }, [effectivelyOnline, loadServerLedger]);

  const counts = useMemo(() => {
    const queued = syncQueue.filter((q) => q.status === 'queued_offline').length;
    const sending = syncQueue.filter((q) => q.status === 'sending').length;
    const failed = syncQueue.filter((q) => q.status === 'failed').length;
    const committed = syncQueue.filter((q) => q.status === 'committed').length;
    return { queued, sending, failed, committed, pending: queued + sending + failed };
  }, [syncQueue]);

  const filteredQueue = useMemo(() => {
    const sorted = [...syncQueue].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (statusFilter === 'pending') return sorted.filter((q) => q.status !== 'committed');
    if (statusFilter === 'committed') return sorted.filter((q) => q.status === 'committed');
    if (statusFilter === 'failed') return sorted.filter((q) => q.status === 'failed');
    return sorted;
  }, [syncQueue, statusFilter]);

  const handleManualFlush = async () => {
    if (!effectivelyOnline) {
      notify('سیستم در حالت آفلاین است. ابتدا حالت آفلاین را غیرفعال کنید.', 'warning');
      return;
    }
    setFlushing(true);
    try {
      await flushSyncQueue(false);
      await loadServerLedger(true);
    } finally {
      setFlushing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>وضعیت اتصال شبکه</span>
            {effectivelyOnline ? (
              <Wifi className="w-4 h-4 text-emerald-600" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div
            className={`mt-1.5 text-lg font-black ${
              effectivelyOnline ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {simulatedOffline ? 'شبیه‌سازی آفلاین' : isOnline ? 'آنلاین و متصل' : 'آفلاین (قطعی شبکه)'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {serverSyncStatus?.serverId || 'SQL-SRV-MIZBAN-01'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">عملیات در صف ارسال (قفل حذف)</div>
          <div className="mt-1.5 text-2xl font-black text-amber-700 tabular-nums">
            {formatNumber(counts.pending)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {formatNumber(counts.queued)} صف آفلاین · {formatNumber(counts.failed)} خطادار
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">دریافت‌کننده شماره سند SQL</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">
            {formatNumber(counts.committed)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            ثبت‌شده در صف محلی کلاینت
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">سریال بعدی سرور SQL</div>
          <div className="mt-1.5 text-lg font-black font-mono text-slate-900">
            {serverSyncStatus
              ? `SQL-1405-${String(serverSyncStatus.nextSequence).padStart(5, '0')}`
              : '---'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            کل اسناد سرور: {formatNumber(serverSyncStatus?.committedCount ?? ledgerEntries.length)}
          </div>
        </div>
      </div>

      {/* Controls & Delete-Lock Policy */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            سیاست کار در زمان قطعی شبکه و قفل حذف اسناد
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
            در زمان قطعی شبکه یا فعال‌بودن حالت آفلاین، تمام فاکتورها، اسناد حسابداری، حواله‌های انبار و برگشت‌ها در صف پایدار ذخیره می‌شوند و امکان حذف آن‌ها تا زمان ارسال و دریافت شماره سند دائمی از سرور SQL به طور کامل مسدود است.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => setSimulatedOffline(!simulatedOffline)}
            className={`h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-2 border transition-colors cursor-pointer ${
              simulatedOffline
                ? 'bg-amber-600 border-amber-600 text-white hover:bg-amber-700'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
            }`}
          >
            {simulatedOffline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {simulatedOffline ? 'اتصال مجدد به شبکه' : 'شبیه‌سازی قطعی شبکه (آفلاین)'}
          </button>

          <button
            onClick={handleManualFlush}
            disabled={flushing || !effectivelyOnline}
            className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {flushing ? 'در حال ارسال صف...' : 'ارسال و همگام‌سازی فوری صف'}
          </button>

          <button
            onClick={() => void loadServerLedger(false)}
            disabled={ledgerLoading}
            className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${ledgerLoading ? 'animate-spin' : ''}`} />
            بروزرسانی دفتر SQL
          </button>
        </div>
      </div>

      {/* Client Outbox Queue Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              صف عملیات و پایش چرخه ثبت در SQL سرور ({formatNumber(syncQueue.length)})
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              مسیر ثبت: صف آفلاین ← در حال ارسال به SQL ← ثبت نهایی و تخصیص شماره سند دائمی
            </p>
          </div>
          <div className="flex gap-1.5">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'pending', label: `در انتظار (${formatNumber(counts.pending)})` },
                { id: 'committed', label: `نهایی‌شده (${formatNumber(counts.committed)})` },
                { id: 'failed', label: `خطادار (${formatNumber(counts.failed)})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`h-7 px-3 rounded-md text-[11px] font-bold cursor-pointer ${
                  statusFilter === f.id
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
                <th className="py-2.5 px-4">نوع عملیات</th>
                <th className="py-2.5 px-4">شماره محلی</th>
                <th className="py-2.5 px-4">شرح عملیات</th>
                <th className="py-2.5 px-4 text-left">مبلغ</th>
                <th className="py-2.5 px-4">وضعیت چرخه</th>
                <th className="py-2.5 px-4">شماره سند SQL</th>
                <th className="py-2.5 px-4">وضعیت حذف</th>
                <th className="py-2.5 px-4">تلاش</th>
                <th className="py-2.5 px-4">زمان ثبت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredQueue.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    صف عملیات خالی است. با ثبت هر سفارش یا سند جدید، چرخه ارسال به سرور SQL در اینجا نمایش داده می‌شود.
                  </td>
                </tr>
              ) : (
                filteredQueue.map((item) => {
                  const locked = item.status !== 'committed' || !item.sqlDocNumber;
                  return (
                    <tr key={item.clientOpId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {SYNC_OP_KIND_LABELS[item.kind]}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{item.docNumber}</td>
                      <td className="py-2.5 px-4 text-slate-700 max-w-xs truncate">{item.summary}</td>
                      <td className="py-2.5 px-4 text-left font-bold tabular-nums text-slate-900">
                        {formatToman(item.amount)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {item.status === 'committed' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {SYNC_STATUS_LABELS.committed}
                          </span>
                        )}
                        {item.status === 'queued_offline' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold text-[11px]">
                            <Clock className="w-3.5 h-3.5" />
                            {SYNC_STATUS_LABELS.queued_offline}
                          </span>
                        )}
                        {item.status === 'sending' && (
                          <span className="inline-flex items-center gap-1 text-sky-700 font-bold text-[11px]">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            {SYNC_STATUS_LABELS.sending}
                          </span>
                        )}
                        {item.status === 'failed' && (
                          <span
                            title={item.errorMessage}
                            className="inline-flex items-center gap-1 text-red-600 font-bold text-[11px]"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {SYNC_STATUS_LABELS.failed}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-900">
                        {item.sqlDocNumber || <span className="text-slate-400 font-sans font-normal">در انتظار</span>}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {locked ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold text-[11px]">
                            <Lock className="w-3 h-3" />
                            قفل حذف
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500 text-[11px]">
                            <Unlock className="w-3 h-3" />
                            آزاد
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-500">
                        {formatNumber(item.attempts)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                        {formatDateTime(item.createdAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Server SQL Committed Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-extrabold text-slate-900">
              دفتر ثبت نهایی سرور SQL ({formatNumber(ledgerEntries.length)} رکورد اخیر)
            </h2>
          </div>
          {serverSyncStatus?.lastCommitAt && (
            <span className="text-[11px] text-slate-500">
              آخرین ثبت سرور: {formatDateTime(serverSyncStatus.lastCommitAt)}
            </span>
          )}
        </div>

        {ledgerError ? (
          <div className="p-8 text-center text-xs text-amber-700 bg-amber-50/40">{ledgerError}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">شماره سند SQL</th>
                  <th className="py-2.5 px-4">ردیف</th>
                  <th className="py-2.5 px-4">نوع عملیات</th>
                  <th className="py-2.5 px-4">شماره محلی</th>
                  <th className="py-2.5 px-4">شرح</th>
                  <th className="py-2.5 px-4 text-left">مبلغ</th>
                  <th className="py-2.5 px-4">زمان ثبت در سرور</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      هنوز سندی در دفتر مرکزی سرور SQL ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  ledgerEntries.map((row) => (
                    <tr key={row.clientOpId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-bold text-emerald-700">{row.sqlDocNumber}</td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-500">{formatNumber(row.sequence)}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-700">
                        {SYNC_OP_KIND_LABELS[row.kind as keyof typeof SYNC_OP_KIND_LABELS] || row.kind}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{row.docNumber}</td>
                      <td className="py-2.5 px-4 text-slate-700 max-w-xs truncate">{row.summary}</td>
                      <td className="py-2.5 px-4 text-left font-bold tabular-nums text-slate-900">
                        {formatToman(row.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                        {formatDateTime(row.committedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
