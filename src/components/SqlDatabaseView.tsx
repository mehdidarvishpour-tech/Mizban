import { useEffect, useState } from 'react';
import { Database, Download, Play, Table2 } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { buildSqlDatabase, generateSqlDumpText, SQL_SCHEMA_DDL } from '../services/sqlEngine';
import { formatNumber, todayIsoDate } from '../utils/format';

const SAMPLE_QUERIES = [
  {
    label: 'جمع فروش و مالیات سفارش‌ها',
    sql: `SELECT order_number, table_name, customer_name, waiter_name, subtotal, tax, total FROM orders ORDER BY created_at DESC;`,
  },
  {
    label: 'تراز حساب‌های حسابداری (SQL JOIN)',
    sql: `SELECT a.code, a.name, ROUND(COALESCE(SUM(j.debit),0)) AS total_debit, ROUND(COALESCE(SUM(j.credit),0)) AS total_credit FROM accounts a LEFT JOIN journal_lines j ON a.code = j.account_code GROUP BY a.code, a.name ORDER BY a.code;`,
  },
  {
    label: 'موجودی مواد اولیه بحرانی',
    sql: `SELECT sku, name, stock, min_stock, unit, supplier FROM ingredients WHERE stock <= min_stock ORDER BY stock ASC;`,
  },
  {
    label: 'گزارش صورتحساب‌های مالیاتی',
    sql: `SELECT tax_id, invoice_serial, buyer_name, taxable_amount, vat_amount, total_amount, status FROM tax_invoices;`,
  },
  {
    label: 'پرفروش‌ترین غذاها',
    sql: `SELECT name, SUM(quantity) AS total_qty, SUM(quantity * unit_price) AS revenue FROM order_items GROUP BY name ORDER BY revenue DESC;`,
  },
  {
    label: 'برنامه غذایی سازمانی',
    sql: `SELECT plan_date, day_of_week, corporate_client_name, menu_item_name, planned_count, confirmed_count, status FROM meal_plans ORDER BY plan_date;`,
  },
  {
    label: 'اسناد رسید، حواله و ضایعات',
    sql: `SELECT doc_number, doc_date, type, reason, total_value, operator FROM warehouse_documents ORDER BY doc_date DESC;`,
  },
  {
    label: 'سفارش‌های خرید و شعب',
    sql: `SELECT p.po_number, p.supplier_name, b.name AS branch, p.total_amount, p.status FROM purchase_orders p LEFT JOIN branches b ON p.branch_id = b.id;`,
  },
  {
    label: 'اسناد دریافت و پرداخت',
    sql: `SELECT voucher_number, voucher_date, type, party_name, amount, method, description FROM treasury_vouchers ORDER BY voucher_date DESC;`,
  },
  {
    label: 'جشنواره‌های فعال و ضریب امتیاز',
    sql: `SELECT code, title, discount_percent, fixed_discount, bonus_points_multiplier, start_date, end_date, active FROM festivals;`,
  },
  {
    label: 'درخواست‌های ابطال و لاگ کنترل',
    sql: `SELECT order_number, order_total, requested_by, reason, status, reviewed_by FROM void_requests ORDER BY requested_at DESC;`,
  },
  {
    label: 'پیگیری سفارشات و پیک',
    sql: `SELECT order_number, order_type, status, customer_name, courier_name, delivery_fee, total, payment_status, revision_number FROM orders ORDER BY created_at DESC;`,
  },
  {
    label: 'تسویه حساب با پیک‌ها',
    sql: `SELECT settlement_number, settlement_date, courier_name, order_count, collected_invoice_total, total_delivery_fees, net_amount, direction FROM courier_settlements ORDER BY settlement_date DESC;`,
  },
  {
    label: 'کاربران سیستم و آخرین ورود',
    sql: `SELECT username, full_name, role, active, can_approve_void, can_manage_users, created_at, last_login_at FROM system_users ORDER BY username;`,
  },
];

interface QueryResult {
  columns: string[];
  values: (string | number | Uint8Array | null)[][];
  elapsedMs: number;
}

export function SqlDatabaseView() {
  const { db, notify } = useRestaurant();
  const [tableStats, setTableStats] = useState<{ name: string; count: number }[]>([]);
  const [queryText, setQueryText] = useState(SAMPLE_QUERIES[0].sql);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDdl, setShowDdl] = useState(false);

  useEffect(() => {
    let cancelled = false;
    buildSqlDatabase(db)
      .then((sqlDb) => {
        if (cancelled) {
          sqlDb.close();
          return;
        }
        const tblRes = sqlDb.exec(
          `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;`
        );
        const names = (tblRes[0]?.values || []).map((r) => String(r[0]));
        const stats = names.map((name) => {
          const c = sqlDb.exec(`SELECT COUNT(*) FROM ${name};`);
          return { name, count: Number(c[0]?.values[0]?.[0] || 0) };
        });
        setTableStats(stats);
        sqlDb.close();
      })
      .catch((err) => {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : 'خطا در راه‌اندازی موتور SQL');
      });
    return () => {
      cancelled = true;
    };
  }, [db]);

  const handleRunQuery = async (overrideSql?: string) => {
    const sql = (overrideSql ?? queryText).trim();
    if (!sql) return;
    setErrorMsg(null);
    const t0 = performance.now();
    try {
      const sqlDb = await buildSqlDatabase(db);
      const res = sqlDb.exec(sql);
      const elapsedMs = Math.max(0.1, Number((performance.now() - t0).toFixed(1)));
      sqlDb.close();
      if (!res.length) {
        setResult({ columns: [], values: [], elapsedMs });
      } else {
        setResult({
          columns: res[0].columns,
          values: res[0].values,
          elapsedMs,
        });
      }
    } catch (err) {
      setResult(null);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در اجرای دستور SQL');
    }
  };

  const handleExportSqlite = async () => {
    try {
      const sqlDb = await buildSqlDatabase(db);
      const binary = sqlDb.export();
      sqlDb.close();
      const buffer = new ArrayBuffer(binary.byteLength);
      new Uint8Array(buffer).set(binary);
      const blob = new Blob([buffer], { type: 'application/x-sqlite3' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mizban-restaurant-${todayIsoDate()}.sqlite`;
      a.click();
      URL.revokeObjectURL(url);
      notify('فایل دیتابیس واقعی SQLite دانلود شد.');
    } catch {
      notify('خطا در ایجاد فایل .sqlite', 'error');
    }
  };

  const handleExportSqlDump = async () => {
    try {
      const dump = await generateSqlDumpText(db);
      const blob = new Blob([dump], { type: 'application/sql;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mizban-dump-${todayIsoDate()}.sql`;
      a.click();
      URL.revokeObjectURL(url);
      notify('اسکریپت کامل CREATE / INSERT SQL دانلود شد.');
    } catch {
      notify('خطا در ایجاد خروجی SQL', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">دیتابیس رابطه‌ای SQL (SQLite 3)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تمام جداول مالی، مالیاتی، فروش، انبار و سفارش‌ها هم‌زمان در ساختار SQL نرمال‌شده همگام و قابل کوئری‌گیری و خروجی هستند.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowDdl((v) => !v)}
            className="h-9 px-3.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            {showDdl ? 'مخفی کردن اسکیما' : 'مشاهده اسکیما (DDL)'}
          </button>
          <button
            onClick={handleExportSqlDump}
            className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            دانلود فایل .SQL
          </button>
          <button
            onClick={handleExportSqlite}
            className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            دانلود دیتابیس .SQLITE
          </button>
        </div>
      </div>

      {/* DDL Preview */}
      {showDdl && (
        <div className="bg-slate-900 text-slate-100 rounded-xl p-4 overflow-x-auto">
          <pre className="text-[11px] font-mono leading-relaxed" dir="ltr">
            {SQL_SCHEMA_DDL}
          </pre>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tables List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-2">
            <Table2 className="w-4 h-4 text-teal-700" />
            جداول دیتابیس ({formatNumber(tableStats.length)} جدول)
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {tableStats.map((t) => (
              <button
                key={t.name}
                onClick={() => {
                  const q = `SELECT * FROM ${t.name} LIMIT 50;`;
                  setQueryText(q);
                  handleRunQuery(q);
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs hover:bg-teal-50/60 transition-colors cursor-pointer"
              >
                <span className="font-mono font-semibold text-slate-800" dir="ltr">
                  {t.name}
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {formatNumber(t.count)} ردیف
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Live SQL Query Console */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_QUERIES.map((sq, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setQueryText(sq.sql);
                    handleRunQuery(sq.sql);
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
                >
                  {sq.label}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              dir="ltr"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              className="w-full p-3 font-mono text-xs bg-slate-900 text-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-slate-500">
                {result ? `${formatNumber(result.values.length)} ردیف در ${result.elapsedMs} میلی‌ثانیه` : 'برای اجرا دکمه روبه‌رو را بزنید'}
              </div>
              <button
                onClick={() => handleRunQuery()}
                className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                اجرای کوئری SQL
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl p-3.5 font-mono" dir="ltr">
              {errorMsg}
            </div>
          )}

          {result && result.columns.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-right text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                    <tr>
                      {result.columns.map((col) => (
                        <th key={col} className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap" dir="ltr">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.values.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70">
                        {row.map((val, cIdx) => (
                          <td key={cIdx} className="py-2 px-3 tabular-nums whitespace-nowrap text-slate-800">
                            {val === null ? <span className="text-slate-400">NULL</span> : String(val)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
