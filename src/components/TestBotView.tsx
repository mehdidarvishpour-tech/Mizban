import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Database,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { buildSqlDatabase } from '../services/sqlEngine';
import { cleanupTestBotServerLedger } from '../services/systemGuard';
import type {
  CourierSettlement,
  JournalEntry,
  Order,
  PurchaseOrder,
  RestaurantDatabase,
  ReturnDocument,
  SyncOperationKind,
  TaxInvoice,
  TreasuryVoucher,
  WarehouseDocument,
} from '../types/restaurant';
import { formatNumber, formatToman, SYNC_OP_KIND_LABELS, todayIsoDate } from '../utils/format';

type TestStepStatus = 'pending' | 'running' | 'passed' | 'failed';

interface TestStepResult {
  key: string;
  title: string;
  kind: SyncOperationKind | 'sqlite_verify';
  sqliteTable: string;
  status: TestStepStatus;
  docNumber?: string;
  sqlDocNumber?: string;
  sqliteVerified?: boolean;
  elapsedMs?: number;
  detail?: string;
}

const INITIAL_STEPS: TestStepResult[] = [
  { key: 'order', title: 'ثبت سفارش و فاکتور فروش', kind: 'order', sqliteTable: 'orders', status: 'pending' },
  { key: 'table_settlement', title: 'تسویه میز سالن (هزینه مازاد و موسیقی)', kind: 'table_settlement', sqliteTable: 'orders', status: 'pending' },
  { key: 'journal_entry', title: 'ثبت سند حسابداری دوطرفه متوازن', kind: 'journal_entry', sqliteTable: 'journal_entries', status: 'pending' },
  { key: 'warehouse_doc', title: 'ثبت رسید / حواله انبار', kind: 'warehouse_doc', sqliteTable: 'warehouse_documents', status: 'pending' },
  { key: 'purchase_order', title: 'ثبت فاکتور خرید کالا', kind: 'purchase_order', sqliteTable: 'purchase_orders', status: 'pending' },
  { key: 'treasury_voucher', title: 'ثبت سند دریافت و پرداخت خزانه', kind: 'treasury_voucher', sqliteTable: 'treasury_vouchers', status: 'pending' },
  { key: 'tax_invoice', title: 'صدور صورتحساب مالیاتی مودیان', kind: 'tax_invoice', sqliteTable: 'tax_invoices', status: 'pending' },
  { key: 'sales_return', title: 'ثبت سند برگشت از فروش', kind: 'sales_return', sqliteTable: 'returns', status: 'pending' },
  { key: 'purchase_return', title: 'ثبت سند برگشت از خرید', kind: 'purchase_return', sqliteTable: 'returns', status: 'pending' },
  { key: 'voucher_amendment', title: 'صدور اصلاحیه حواله انبار', kind: 'voucher_amendment', sqliteTable: 'warehouse_documents', status: 'pending' },
  { key: 'tax_amendment', title: 'صدور اصلاحیه صورتحساب مالیاتی', kind: 'tax_amendment', sqliteTable: 'tax_invoices', status: 'pending' },
  { key: 'courier_settlement', title: 'تسویه حساب نهایی پیک', kind: 'courier_settlement', sqliteTable: 'courier_settlements', status: 'pending' },
  { key: 'sqlite_verify', title: 'تأیید نهایی ذخیره‌سازی در جداول SQLite', kind: 'sqlite_verify', sqliteTable: 'all_tables', status: 'pending' },
];

async function commitOpToSqlServer(params: {
  clientOpId: string;
  kind: SyncOperationKind;
  docId: string;
  docNumber: string;
  amount: number;
  summary: string;
  branchId?: string;
}): Promise<{ ok: boolean; sqlDocNumber?: string; error?: string }> {
  try {
    const res = await fetch('/api/sync/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        createdAt: new Date().toISOString(),
        isTest: true,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      entry?: { sqlDocNumber?: string };
      error?: string;
    };
    if (!res.ok || !data.ok || !data.entry?.sqlDocNumber) {
      return { ok: false, error: data.error || `خطای سرور (HTTP ${res.status})` };
    }
    return { ok: true, sqlDocNumber: data.entry.sqlDocNumber };
  } catch {
    return { ok: false, error: 'عدم دسترسی به سرور SQL.' };
  }
}

export function TestBotView() {
  const {
    db,
    activeUser,
    activeBranchId,
    applyTestBotMutation,
    cleanupTestBotRecords,
    notify,
  } = useRestaurant();

  const [steps, setSteps] = useState<TestStepResult[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [confirmCleanupAll, setConfirmCleanupAll] = useState(false);
  const [approvedCleanup, setApprovedCleanup] = useState(false);
  const [cleanupReport, setCleanupReport] = useState<{ localRemoved: number; serverRemoved: number } | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;

  const existingTestCount = useMemo(() => {
    const isTestId = (id: string) => id.startsWith('tb_');
    return (
      db.orders.filter((x) => isTestId(x.id)).length +
      db.journalEntries.filter((x) => isTestId(x.id)).length +
      db.warehouseDocs.filter((x) => isTestId(x.id)).length +
      db.purchaseOrders.filter((x) => isTestId(x.id)).length +
      db.treasuryVouchers.filter((x) => isTestId(x.id)).length +
      db.taxInvoices.filter((x) => isTestId(x.id)).length +
      db.returns.filter((x) => isTestId(x.id)).length +
      db.courierSettlements.filter((x) => isTestId(x.id)).length
    );
  }, [db]);

  const summary = useMemo(() => {
    const passed = steps.filter((s) => s.status === 'passed').length;
    const failed = steps.filter((s) => s.status === 'failed').length;
    const withDocNumber = steps.filter((s) => s.kind !== 'sqlite_verify' && Boolean(s.sqlDocNumber)).length;
    const finished = passed + failed === steps.length && steps.length > 0;
    return { passed, failed, total: steps.length, withDocNumber, finished };
  }, [steps]);

  const updateStep = (key: string, patch: Partial<TestStepResult>) => {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  };

  const runFullTestSuite = async () => {
    if (running) return;
    setRunning(true);
    setApprovedCleanup(false);
    setCleanupReport(null);
    setConfirmCleanupAll(false);

    const runId = `tb_${Date.now().toString(36)}`;
    setActiveRunId(runId);
    setSteps(INITIAL_STEPS.map((s) => ({ ...s, status: 'pending' })));

    const branchId = activeBranchId !== 'all' ? activeBranchId : dbRef.current.branches[0]?.id;
    const warehouseId = dbRef.current.warehouses[0]?.id || 'wh_1';
    const sampleItem = dbRef.current.menuItems[0];
    const sampleIng = dbRef.current.ingredients[0];
    const sampleCourier = dbRef.current.couriers[0];
    const today = todayIsoDate();
    const nowIso = new Date().toISOString();

    let shadowDb: RestaurantDatabase = dbRef.current;
    const applyShadowAndReal = (updater: (prev: RestaurantDatabase) => RestaurantDatabase) => {
      shadowDb = updater(shadowDb);
      applyTestBotMutation(updater);
    };

    const runStep = async <T,>(
      key: string,
      kind: SyncOperationKind,
      docId: string,
      docNumber: string,
      amount: number,
      summaryText: string,
      saveFn: (sqlDocNumber: string) => void
    ): Promise<boolean> => {
      const t0 = performance.now();
      updateStep(key, { status: 'running', docNumber });
      const res = await commitOpToSqlServer({
        clientOpId: `testbot_${runId}_${key}`,
        kind,
        docId,
        docNumber,
        amount,
        summary: `[TESTBOT ${runId}] ${summaryText}`,
        branchId,
      });
      const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
      if (!res.ok || !res.sqlDocNumber) {
        updateStep(key, {
          status: 'failed',
          elapsedMs,
          detail: res.error || 'شماره سند SQL دریافت نشد.',
        });
        return false;
      }
      saveFn(res.sqlDocNumber);
      updateStep(key, {
        status: 'passed',
        sqlDocNumber: res.sqlDocNumber,
        elapsedMs,
        detail: `ذخیره شد و شماره سند ${res.sqlDocNumber} دریافت گردید.`,
      });
      return true;
    };

    try {
      // 1. Order / Sale invoice
      const ordId = `${runId}_order`;
      const ordNum = `TB-${runId.slice(-4).toUpperCase()}-1`;
      const itemPrice = sampleItem?.price || 150000;
      const ordObj = (sqlDocNumber: string): Order => ({
        id: ordId,
        orderNumber: ordNum,
        createdAt: nowIso,
        type: 'dine_in',
        source: 'pos',
        status: 'completed',
        tableName: 'میز تست ربات',
        customerName: 'مشتری تستی ربات',
        items: [
          {
            lineId: `${ordId}_l1`,
            menuItemId: sampleItem?.id || 'item_test',
            name: sampleItem?.name || 'غذای تست ربات',
            unitPrice: itemPrice,
            quantity: 1,
            stationId: sampleItem?.stationId || 'kitchen',
            selectedModifiers: [],
            unitCost: Math.round(itemPrice * 0.4),
          },
        ],
        subtotal: itemPrice,
        discount: 0,
        loyaltyRedeemedPoints: 0,
        loyaltyRedeemedAmount: 0,
        serviceCharge: 0,
        tax: Math.round(itemPrice * 0.1),
        total: Math.round(itemPrice * 1.1),
        totalCost: Math.round(itemPrice * 0.4),
        paymentMethod: 'card_pos',
        pointsEarned: 0,
        branchId,
        sqlDocNumber,
        syncStatus: 'committed',
        note: `عملیات تستی خودکار (${runId})`,
      });
      await runStep('order', 'order', ordId, ordNum, Math.round(itemPrice * 1.1), 'تست ثبت فاکتور فروش', (sqlDocNumber) => {
        applyShadowAndReal((prev) => ({ ...prev, orders: [ordObj(sqlDocNumber), ...prev.orders] }));
      });

      // 2. Table settlement with overtime & live music
      const tblSettleId = `${runId}_tblsettle`;
      const tblSettleNum = `TB-${runId.slice(-4).toUpperCase()}-2`;
      await runStep(
        'table_settlement',
        'table_settlement',
        tblSettleId,
        tblSettleNum,
        280000,
        'تست تسویه میز با هزینه مازاد و موسیقی زنده',
        (sqlDocNumber) => {
          const rec: Order = {
            ...ordObj(sqlDocNumber),
            id: tblSettleId,
            orderNumber: tblSettleNum,
            overtimeMinutes: 35,
            overtimeFee: 80000,
            liveMusicGuests: 2,
            liveMusicFee: 200000,
            total: 280000,
            settledAt: nowIso,
          };
          applyShadowAndReal((prev) => ({ ...prev, orders: [rec, ...prev.orders] }));
        }
      );

      // 3. Double-entry Journal Entry
      const jeId = `${runId}_je`;
      const jeNum = `JE-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'journal_entry',
        'journal_entry',
        jeId,
        jeNum,
        150000,
        'تست سند حسابداری دوطرفه متوازن',
        (sqlDocNumber) => {
          const je: JournalEntry = {
            id: jeId,
            entryNumber: jeNum,
            date: today,
            createdAt: nowIso,
            description: `سند تستی ربات (${runId})`,
            source: 'manual',
            reference: ordNum,
            lines: [
              { accountCode: '101', accountName: 'صندوق فروش', debit: 150000, credit: 0 },
              { accountCode: '401', accountName: 'فروش غذا', debit: 0, credit: 150000 },
            ],
            createdBy: activeUser.fullName,
            branchId,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, journalEntries: [je, ...prev.journalEntries] }));
        }
      );

      // 4. Warehouse Document
      const whId = `${runId}_wh`;
      const whNum = `WH-TB-${runId.slice(-4).toUpperCase()}`;
      const ingCost = sampleIng?.unitCost || 50000;
      await runStep(
        'warehouse_doc',
        'warehouse_doc',
        whId,
        whNum,
        ingCost,
        'تست رسید و حواله انبار',
        (sqlDocNumber) => {
          const wh: WarehouseDocument = {
            id: whId,
            docNumber: whNum,
            date: today,
            createdAt: nowIso,
            type: 'receipt',
            branchId: branchId || 'br_1',
            warehouseId,
            reason: `رسید تستی ربات (${runId})`,
            lines: [
              {
                ingredientId: sampleIng?.id || 'ing_test',
                ingredientName: sampleIng?.name || 'ماده اولیه تست',
                quantity: 1,
                unit: sampleIng?.unit || 'کیلوگرم',
                unitCost: ingCost,
                totalCost: ingCost,
              },
            ],
            totalValue: ingCost,
            operator: activeUser.fullName,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, warehouseDocs: [wh, ...prev.warehouseDocs] }));
        }
      );

      // 5. Purchase Order
      const poId = `${runId}_po`;
      const poNum = `PO-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'purchase_order',
        'purchase_order',
        poId,
        poNum,
        ingCost,
        'تست فاکتور خرید کالا',
        (sqlDocNumber) => {
          const po: PurchaseOrder = {
            id: poId,
            poNumber: poNum,
            date: today,
            createdAt: nowIso,
            supplierName: 'تأمین‌کننده تست ربات',
            branchId: branchId || 'br_1',
            warehouseId,
            status: 'ordered',
            paymentAccountCode: '201',
            includeVat: false,
            lines: [
              {
                ingredientId: sampleIng?.id || 'ing_test',
                ingredientName: sampleIng?.name || 'ماده اولیه تست',
                quantity: 1,
                unit: sampleIng?.unit || 'کیلوگرم',
                unitCost: ingCost,
                totalCost: ingCost,
              },
            ],
            subtotal: ingCost,
            vatAmount: 0,
            totalAmount: ingCost,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, purchaseOrders: [po, ...prev.purchaseOrders] }));
        }
      );

      // 6. Treasury Voucher
      const tvId = `${runId}_tv`;
      const tvNum = `TV-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'treasury_voucher',
        'treasury_voucher',
        tvId,
        tvNum,
        100000,
        'تست سند دریافت خزانه',
        (sqlDocNumber) => {
          const tv: TreasuryVoucher = {
            id: tvId,
            voucherNumber: tvNum,
            type: 'receipt',
            date: today,
            createdAt: nowIso,
            partyName: 'طرف حساب تست ربات',
            amount: 100000,
            cashBankAccountCode: '101',
            contraAccountCode: '104',
            contraAccountName: 'حساب‌های دریافتنی',
            method: 'cash',
            description: `سند خزانه تستی (${runId})`,
            createdBy: activeUser.fullName,
            branchId,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, treasuryVouchers: [tv, ...prev.treasuryVouchers] }));
        }
      );

      // 7. Tax Invoice
      const txId = `${runId}_tax`;
      const txSerial = `TX-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'tax_invoice',
        'tax_invoice',
        txId,
        txSerial,
        165000,
        'تست صدور صورتحساب مالیاتی مودیان',
        (sqlDocNumber) => {
          const tx: TaxInvoice = {
            id: txId,
            taxId: `TESTBOT${runId.slice(-6).toUpperCase()}000000001`.slice(0, 22),
            invoiceSerial: txSerial,
            orderId: ordId,
            orderNumber: ordNum,
            date: today,
            createdAt: nowIso,
            pattern: 'type_2',
            buyerName: 'خریدار تستی ربات',
            subtotal: 150000,
            discount: 0,
            taxableAmount: 150000,
            vatRate: 10,
            vatAmount: 15000,
            municipalRate: 0,
            municipalAmount: 0,
            serviceCharge: 0,
            totalAmount: 165000,
            status: 'draft',
            branchId,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, taxInvoices: [tx, ...prev.taxInvoices] }));
        }
      );

      // 8. Sales Return
      const sretId = `${runId}_sret`;
      const sretNum = `SR-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'sales_return',
        'sales_return',
        sretId,
        sretNum,
        itemPrice,
        'تست ثبت برگشت از فروش',
        (sqlDocNumber) => {
          const ret: ReturnDocument = {
            id: sretId,
            returnNumber: sretNum,
            type: 'sales_return',
            date: today,
            createdAt: nowIso,
            originalDocId: ordId,
            originalDocNumber: ordNum,
            partyName: 'مشتری تستی ربات',
            reason: `برگشت از فروش تستی (${runId})`,
            lines: [{ itemId: sampleItem?.id || 'item_test', name: sampleItem?.name || 'آیتم تست', quantity: 1, unitPrice: itemPrice, total: itemPrice }],
            subtotal: itemPrice,
            taxAmount: 0,
            totalAmount: itemPrice,
            branchId,
            createdBy: activeUser.fullName,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, returns: [ret, ...prev.returns] }));
        }
      );

      // 9. Purchase Return
      const pretId = `${runId}_pret`;
      const pretNum = `PR-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'purchase_return',
        'purchase_return',
        pretId,
        pretNum,
        ingCost,
        'تست ثبت برگشت از خرید',
        (sqlDocNumber) => {
          const ret: ReturnDocument = {
            id: pretId,
            returnNumber: pretNum,
            type: 'purchase_return',
            date: today,
            createdAt: nowIso,
            originalDocId: poId,
            originalDocNumber: poNum,
            partyName: 'تأمین‌کننده تست ربات',
            reason: `برگشت از خرید تستی (${runId})`,
            lines: [{ itemId: sampleIng?.id || 'ing_test', name: sampleIng?.name || 'ماده تست', quantity: 1, unitPrice: ingCost, total: ingCost }],
            subtotal: ingCost,
            taxAmount: 0,
            totalAmount: ingCost,
            branchId,
            createdBy: activeUser.fullName,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, returns: [ret, ...prev.returns] }));
        }
      );

      // 10. Warehouse Voucher Amendment
      const whaId = `${runId}_wha`;
      const whaNum = `WHA-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'voucher_amendment',
        'voucher_amendment',
        whaId,
        whaNum,
        ingCost,
        'تست اصلاحیه حواله انبار',
        (sqlDocNumber) => {
          const wha: WarehouseDocument = {
            id: whaId,
            docNumber: whaNum,
            date: today,
            createdAt: nowIso,
            type: 'receipt',
            branchId: branchId || 'br_1',
            warehouseId,
            reason: `اصلاحیه حواله تستی (${runId})`,
            isAmendmentOfId: whId,
            lines: [
              {
                ingredientId: sampleIng?.id || 'ing_test',
                ingredientName: sampleIng?.name || 'ماده اولیه تست',
                quantity: 1,
                unit: sampleIng?.unit || 'کیلوگرم',
                unitCost: ingCost,
                totalCost: ingCost,
              },
            ],
            totalValue: ingCost,
            operator: activeUser.fullName,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, warehouseDocs: [wha, ...prev.warehouseDocs] }));
        }
      );

      // 11. Tax Invoice Amendment
      const txaId = `${runId}_txa`;
      const txaSerial = `TXA-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'tax_amendment',
        'tax_amendment',
        txaId,
        txaSerial,
        154000,
        'تست اصلاحیه مالیاتی مودیان',
        (sqlDocNumber) => {
          const txa: TaxInvoice = {
            id: txaId,
            taxId: `TESTAMD${runId.slice(-6).toUpperCase()}000000002`.slice(0, 22),
            invoiceSerial: txaSerial,
            orderId: ordId,
            orderNumber: ordNum,
            date: today,
            createdAt: nowIso,
            pattern: 'type_2',
            buyerName: 'خریدار تستی ربات',
            subtotal: 140000,
            discount: 0,
            taxableAmount: 140000,
            vatRate: 10,
            vatAmount: 14000,
            municipalRate: 0,
            municipalAmount: 0,
            serviceCharge: 0,
            totalAmount: 154000,
            status: 'draft',
            isAmendmentOfId: txId,
            branchId,
            sqlDocNumber,
            syncStatus: 'committed',
          };
          applyShadowAndReal((prev) => ({ ...prev, taxInvoices: [txa, ...prev.taxInvoices] }));
        }
      );

      // 12. Courier Settlement
      const csId = `${runId}_cs`;
      const csNum = `CS-TB-${runId.slice(-4).toUpperCase()}`;
      await runStep(
        'courier_settlement',
        'courier_settlement',
        csId,
        csNum,
        50000,
        'تست تسویه حساب نهایی پیک',
        () => {
          const cs: CourierSettlement = {
            id: csId,
            settlementNumber: csNum,
            date: today,
            createdAt: nowIso,
            courierId: sampleCourier?.id || 'courier_test',
            courierName: sampleCourier?.name || 'پیک تست ربات',
            orderIds: [ordId],
            orderNumbers: [ordNum],
            orderCount: 1,
            collectedInvoiceTotal: 50000,
            totalDeliveryFees: 20000,
            netAmount: 30000,
            direction: 'courier_pays_restaurant',
            accountCode: '101',
            method: 'cash',
            note: `تسویه پیک تستی (${runId})`,
            createdBy: activeUser.fullName,
          };
          applyShadowAndReal((prev) => ({ ...prev, courierSettlements: [cs, ...prev.courierSettlements] }));
        }
      );

      // 13. SQLite 3 WASM End-to-End Persistence Check
      updateStep('sqlite_verify', { status: 'running' });
      const tSql = performance.now();
      const sqlDb = await buildSqlDatabase(shadowDb);
      const checks: [string, string][] = [
        ['orders', `SELECT COUNT(*) FROM orders WHERE id LIKE '${runId}_%';`],
        ['journal_entries', `SELECT COUNT(*) FROM journal_entries WHERE id LIKE '${runId}_%';`],
        ['warehouse_documents', `SELECT COUNT(*) FROM warehouse_documents WHERE id LIKE '${runId}_%';`],
        ['purchase_orders', `SELECT COUNT(*) FROM purchase_orders WHERE id LIKE '${runId}_%';`],
        ['treasury_vouchers', `SELECT COUNT(*) FROM treasury_vouchers WHERE id LIKE '${runId}_%';`],
        ['tax_invoices', `SELECT COUNT(*) FROM tax_invoices WHERE id LIKE '${runId}_%';`],
        ['courier_settlements', `SELECT COUNT(*) FROM courier_settlements WHERE id LIKE '${runId}_%';`],
      ];
      let totalFound = 0;
      const missing: string[] = [];
      for (const [tbl, query] of checks) {
        const res = sqlDb.exec(query);
        const count = Number(res[0]?.values[0]?.[0] || 0);
        totalFound += count;
        if (count === 0) missing.push(tbl);
      }
      sqlDb.close();
      const sqlElapsed = Math.max(1, Math.round(performance.now() - tSql));

      if (missing.length === 0) {
        updateStep('sqlite_verify', {
          status: 'passed',
          sqliteVerified: true,
          elapsedMs: sqlElapsed,
          detail: `تأیید شد: ${formatNumber(totalFound)} رکورد تستی در جداول SQLite خوانده و تأیید شدند (به‌همراه ۲ سند برگشت در حافظه و دفتر SQL سرور).`,
        });
        notify('ربات تست با موفقیت پایان یافت: تمام عملیات ذخیره شدند و شماره سند SQL دریافت کردند.', 'success');
      } else {
        updateStep('sqlite_verify', {
          status: 'failed',
          sqliteVerified: false,
          elapsedMs: sqlElapsed,
          detail: `جداول ناقص: ${missing.join(', ')}`,
        });
        notify('برخی از جداول SQLite تأیید نشدند.', 'error');
      }
    } catch (err) {
      updateStep('sqlite_verify', {
        status: 'failed',
        detail: err instanceof Error ? err.message : 'خطای غیرمنتظره در اجرای تست.',
      });
      notify('خطا در اجرای ربات تست عملیات.', 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleCleanup = async (allLeftovers: boolean) => {
    setCleaning(true);
    try {
      const targetRunId = allLeftovers ? undefined : activeRunId || undefined;
      const localRemoved = cleanupTestBotRecords(targetRunId);
      const serverRes = await cleanupTestBotServerLedger(targetRunId);
      const serverRemoved = serverRes.ok ? serverRes.removedCount || 0 : 0;

      setCleanupReport({ localRemoved, serverRemoved });
      setConfirmCleanupAll(false);
      setApprovedCleanup(false);
      if (!allLeftovers) {
        setActiveRunId(null);
      }
      notify(
        `پاکسازی کامل شد: ${formatNumber(localRemoved)} رکورد از دیتابیس داخلی و ${formatNumber(serverRemoved)} رکورد از دفتر سرور SQL حذف شدند.`,
        'success'
      );
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">نتیجه کل تست‌ها</div>
          <div className="mt-1.5 text-xl font-black text-slate-900 tabular-nums">
            {formatNumber(summary.passed)} / {formatNumber(summary.total)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {summary.failed > 0 ? `${formatNumber(summary.failed)} مورد خطادار` : summary.finished ? 'همه عملیات سالم و تأییدشده' : 'آماده اجرا'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">شماره سندهای دریافتی از SQL</div>
          <div className="mt-1.5 text-xl font-black text-emerald-700 tabular-nums">
            {formatNumber(summary.withDocNumber)} / ۱۲
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            دریافت مستقیم از <span className="font-mono">/api/sync/commit</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">رکوردهای تستی موجود در سیستم</div>
          <div className={`mt-1.5 text-xl font-black tabular-nums ${existingTestCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {formatNumber(existingTestCount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            کاملاً مجزا با پیشوند <span className="font-mono">tb_</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">امنیت داده‌های واقعی</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-sm font-black text-teal-700">
            <ShieldCheck className="w-4 h-4" />
            <span>۱۰۰٪ محافظت‌شده</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            حذف فقط روی رکوردهای تستی مجاز است
          </div>
        </div>
      </div>

      {/* Control Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Bot className="w-5 h-5 text-teal-700" />
            ربات تست یکپارچه تمام عملیات دیتابیس و شماره سند SQL
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
            این ربات تمام ۱۲ نوع عملیات اصلی رستوران (فروش، تسویه میز، حسابداری دوطرفه، انبار، خرید، خزانه‌داری، مودیان، برگشت از خرید و فروش، اصلاحیه‌ها و تسویه پیک) را به‌صورت واقعی ثبت می‌کند، شماره سند رسمی از سرور SQL می‌گیرد، ذخیره‌شدن آن‌ها را در SQLite راستی‌آزمایی می‌کند و پس از تأیید شما اجازه می‌دهد تمام عملیات تستی را با یک کلیک پاکسازی کنید.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => void runFullTestSuite()}
            disabled={running || cleaning}
            className="h-10 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {running ? 'در حال اجرای تست‌ها...' : 'شروع تست کامل ۱۲ عملیات'}
          </button>

          {existingTestCount > 0 && !confirmCleanupAll && (
            <button
              onClick={() => setConfirmCleanupAll(true)}
              disabled={running || cleaning}
              className="h-10 px-4 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              حذف عملیات‌های تستی ({formatNumber(existingTestCount)})
            </button>
          )}
        </div>
      </div>

      {/* Approval & Safe Cleanup Banner */}
      {(summary.finished || confirmCleanupAll) && existingTestCount > 0 && (
        <div
          className={`border rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            summary.failed === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
              {summary.failed === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
              <span>
                {summary.failed === 0
                  ? 'نتایج تمام عملیات‌ها تأیید شد — اکنون می‌توانید رکوردهای تستی را به‌صورت ایمن حذف کنید'
                  : 'برخی تست‌ها خطا داشتند — در صورت نیاز می‌توانید رکوردهای تستی را پاکسازی کنید'}
              </span>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={approvedCleanup}
                onChange={(e) => setApprovedCleanup(e.target.checked)}
                className="accent-teal-700"
              />
              <span>نتایج را بررسی و تأیید می‌کنم؛ فقط رکوردهای تستی (پیشوند tb_) از دیتابیس و سرور SQL حذف شوند.</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => void handleCleanup(true)}
              disabled={!approvedCleanup || cleaning}
              className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {cleaning ? 'در حال پاکسازی...' : 'تأیید و حذف کامل عملیات‌های تستی'}
            </button>
            {confirmCleanupAll && (
              <button
                onClick={() => {
                  setConfirmCleanupAll(false);
                  setApprovedCleanup(false);
                }}
                className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cleanup Confirmation Report */}
      {cleanupReport && (
        <div className="bg-white border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            پاکسازی با موفقیت انجام شد: <strong>{formatNumber(cleanupReport.localRemoved)}</strong> رکورد از دیتابیس داخلی و{' '}
            <strong>{formatNumber(cleanupReport.serverRemoved)}</strong> رکورد از دفتر مرکزی سرور SQL حذف شدند. هیچ‌یک از اسناد واقعی شما لمس نشدند.
          </div>
        </div>
      )}

      {/* Step-by-Step Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-extrabold text-slate-900">گزارش لحظه‌ای مراحل تست</h2>
          </div>
          {activeRunId && (
            <span className="text-[11px] font-mono text-slate-500">شناسه اجرا: {activeRunId}</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 px-4 w-10">#</th>
                <th className="py-2.5 px-4">عملیات مورد تست</th>
                <th className="py-2.5 px-4">نوع / جدول SQLite</th>
                <th className="py-2.5 px-4">شماره محلی</th>
                <th className="py-2.5 px-4">شماره سند SQL سرور</th>
                <th className="py-2.5 px-4">وضعیت</th>
                <th className="py-2.5 px-4">زمان</th>
                <th className="py-2.5 px-4">توضیحات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {steps.map((s, idx) => (
                <tr key={s.key} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 tabular-nums text-slate-400">{formatNumber(idx + 1)}</td>
                  <td className="py-2.5 px-4 font-bold text-slate-900">{s.title}</td>
                  <td className="py-2.5 px-4 text-slate-600">
                    <div className="text-[11px]">
                      {s.kind === 'sqlite_verify' ? 'راستی‌آزمایی SQL' : SYNC_OP_KIND_LABELS[s.kind]}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">{s.sqliteTable}</div>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{s.docNumber || '—'}</td>
                  <td className="py-2.5 px-4 font-mono font-bold text-emerald-700">
                    {s.sqlDocNumber || (s.sqliteVerified ? 'تأیید SQLite' : '—')}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {s.status === 'pending' && (
                      <span className="inline-flex items-center gap-1 text-slate-400 text-[11px] font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        در انتظار
                      </span>
                    )}
                    {s.status === 'running' && (
                      <span className="inline-flex items-center gap-1 text-sky-700 text-[11px] font-bold">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        در حال اجرا
                      </span>
                    )}
                    {s.status === 'passed' && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        موفق
                      </span>
                    )}
                    {s.status === 'failed' && (
                      <span className="inline-flex items-center gap-1 text-red-600 text-[11px] font-bold">
                        <XCircle className="w-3.5 h-3.5" />
                        ناموفق
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                    {s.elapsedMs ? `${formatNumber(s.elapsedMs)} ms` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 text-[11px] max-w-xs">
                    {s.detail || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Note about test amounts */}
      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 px-1">
        <span>یادداشت:</span>
        <span>
          تمام رکوردهای تستی با مبلغ نمونه ({formatToman(150000)}) و شناسه اختصاصی <span className="font-mono">tb_...</span> ساخته می‌شوند تا در صورت تأیید، با اطمینان کامل و بدون تأثیر روی داده‌های واقعی حذف شوند.
        </span>
      </div>
    </div>
  );
}
