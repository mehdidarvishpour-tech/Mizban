import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type { RestaurantDatabase } from '../types/restaurant';

export const SQL_SCHEMA_DDL = `-- اسکیما کامل دیتابیس رابطه‌ای رستوران میزبان (سازگار با SQLite / PostgreSQL)
CREATE TABLE IF NOT EXISTS accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  description TEXT,
  is_system INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  entry_number TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  description TEXT NOT NULL,
  source TEXT NOT NULL,
  reference TEXT,
  created_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  journal_entry_id TEXT NOT NULL,
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  debit REAL NOT NULL DEFAULT 0,
  credit REAL NOT NULL DEFAULT 0,
  description TEXT,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id),
  FOREIGN KEY (account_code) REFERENCES accounts(code)
);

CREATE TABLE IF NOT EXISTS tax_invoices (
  id TEXT PRIMARY KEY,
  tax_id TEXT NOT NULL UNIQUE,
  invoice_serial TEXT NOT NULL,
  order_id TEXT,
  order_number TEXT,
  invoice_date TEXT NOT NULL,
  pattern TEXT NOT NULL,
  buyer_name TEXT NOT NULL,
  buyer_national_id TEXT,
  subtotal REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  taxable_amount REAL NOT NULL,
  vat_rate REAL NOT NULL,
  vat_amount REAL NOT NULL,
  service_charge REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tax_purchases (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL,
  purchase_date TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  supplier_economic_code TEXT,
  description TEXT,
  taxable_amount REAL NOT NULL,
  vat_amount REAL NOT NULL,
  total_amount REAL NOT NULL,
  paid_account_code TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  default_station_id TEXT
);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL,
  price REAL NOT NULL,
  station_id TEXT NOT NULL,
  prep_minutes INTEGER NOT NULL,
  available INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE IF NOT EXISTS ingredients (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  stock REAL NOT NULL,
  min_stock REAL NOT NULL,
  unit_cost REAL NOT NULL,
  supplier TEXT,
  is_semi_finished INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  tier TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  total_spent REAL NOT NULL DEFAULT 0,
  visit_count INTEGER NOT NULL DEFAULT 0,
  favorite_item TEXT
);

CREATE TABLE IF NOT EXISTS dining_tables (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  zone TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS waiters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL,
  created_at TEXT NOT NULL,
  order_type TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  table_name TEXT,
  customer_name TEXT,
  waiter_name TEXT,
  subtotal REAL NOT NULL,
  discount REAL NOT NULL,
  service_charge REAL NOT NULL,
  tax REAL NOT NULL,
  delivery_fee REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  total_cost REAL NOT NULL,
  payment_method TEXT NOT NULL,
  courier_name TEXT,
  payment_status TEXT,
  revision_number INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  menu_item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_price REAL NOT NULL,
  quantity INTEGER NOT NULL,
  station_id TEXT NOT NULL,
  unit_cost REAL NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  guest_phone TEXT NOT NULL,
  party_size INTEGER NOT NULL,
  res_date TEXT NOT NULL,
  res_time TEXT NOT NULL,
  table_name TEXT NOT NULL,
  status TEXT NOT NULL,
  deposit REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  manager TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  type TEXT NOT NULL,
  manager TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (branch_id) REFERENCES branches(id)
);

CREATE TABLE IF NOT EXISTS corporate_clients (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  phone TEXT NOT NULL,
  economic_code TEXT,
  employee_count INTEGER NOT NULL,
  subsidy_percent REAL NOT NULL,
  credit_limit REAL NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS meal_plans (
  id TEXT PRIMARY KEY,
  plan_date TEXT NOT NULL,
  day_of_week TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  corporate_client_id TEXT NOT NULL,
  corporate_client_name TEXT NOT NULL,
  menu_item_id TEXT NOT NULL,
  menu_item_name TEXT NOT NULL,
  unit_price REAL NOT NULL,
  planned_count INTEGER NOT NULL,
  confirmed_count INTEGER NOT NULL,
  status TEXT NOT NULL,
  FOREIGN KEY (corporate_client_id) REFERENCES corporate_clients(id)
);

CREATE TABLE IF NOT EXISTS warehouse_documents (
  id TEXT PRIMARY KEY,
  doc_number TEXT NOT NULL,
  doc_date TEXT NOT NULL,
  type TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  target_warehouse_id TEXT,
  supplier_name TEXT,
  reason TEXT NOT NULL,
  total_value REAL NOT NULL,
  operator TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stocktake_sessions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  session_date TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  warehouse_name TEXT NOT NULL,
  status TEXT NOT NULL,
  counted_by TEXT NOT NULL,
  net_variance_value REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT NOT NULL,
  po_date TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  supplier_economic_code TEXT,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL,
  payment_account_code TEXT NOT NULL,
  subtotal REAL NOT NULL,
  vat_amount REAL NOT NULL,
  total_amount REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS festivals (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  discount_percent REAL NOT NULL,
  fixed_discount REAL NOT NULL,
  min_order_amount REAL NOT NULL,
  bonus_points_multiplier REAL NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS treasury_vouchers (
  id TEXT PRIMARY KEY,
  voucher_number TEXT NOT NULL,
  type TEXT NOT NULL,
  voucher_date TEXT NOT NULL,
  party_name TEXT NOT NULL,
  amount REAL NOT NULL,
  cash_bank_account_code TEXT NOT NULL,
  contra_account_code TEXT NOT NULL,
  method TEXT NOT NULL,
  tracking_code TEXT,
  description TEXT,
  created_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bale_messages (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  bale_id TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  can_approve_void INTEGER NOT NULL DEFAULT 0,
  can_manage_users INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS void_requests (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  order_total REAL NOT NULL,
  customer_name TEXT,
  requested_by TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  details TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS couriers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  plate_number TEXT,
  default_fee REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS courier_settlements (
  id TEXT PRIMARY KEY,
  settlement_number TEXT NOT NULL,
  settlement_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  courier_id TEXT NOT NULL,
  courier_name TEXT NOT NULL,
  order_count INTEGER NOT NULL,
  collected_invoice_total REAL NOT NULL,
  total_delivery_fees REAL NOT NULL,
  net_amount REAL NOT NULL,
  direction TEXT NOT NULL,
  account_code TEXT NOT NULL,
  method TEXT NOT NULL,
  note TEXT,
  created_by TEXT NOT NULL,
  FOREIGN KEY (courier_id) REFERENCES couriers(id)
);`;

let sqlPromise: Promise<SqlJsStatic> | null = null;

function getSqlModule(): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({
      locateFile: () => '/sql-wasm.wasm',
    });
  }
  return sqlPromise;
}

export async function buildSqlDatabase(data: RestaurantDatabase): Promise<Database> {
  const SQL = await getSqlModule();
  const db = new SQL.Database();
  db.run('PRAGMA foreign_keys = OFF;');
  db.run(SQL_SCHEMA_DDL);

  const stmtAcc = db.prepare(
    'INSERT INTO accounts (code, name, type, description, is_system) VALUES (?, ?, ?, ?, ?)'
  );
  for (const a of data.accounts) {
    stmtAcc.run([a.code, a.name, a.type, a.description || null, a.isSystem ? 1 : 0]);
  }
  stmtAcc.free();

  const stmtJe = db.prepare(
    'INSERT INTO journal_entries (id, entry_number, entry_date, created_at, description, source, reference, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const stmtJl = db.prepare(
    'INSERT INTO journal_lines (journal_entry_id, account_code, account_name, debit, credit, description) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const je of data.journalEntries) {
    stmtJe.run([je.id, je.entryNumber, je.date, je.createdAt, je.description, je.source, je.reference || null, je.createdBy]);
    for (const line of je.lines) {
      stmtJl.run([je.id, line.accountCode, line.accountName, line.debit, line.credit, line.description || null]);
    }
  }
  stmtJe.free();
  stmtJl.free();

  const stmtTx = db.prepare(
    'INSERT INTO tax_invoices (id, tax_id, invoice_serial, order_id, order_number, invoice_date, pattern, buyer_name, buyer_national_id, subtotal, discount, taxable_amount, vat_rate, vat_amount, service_charge, total_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const tx of data.taxInvoices) {
    stmtTx.run([
      tx.id,
      tx.taxId,
      tx.invoiceSerial,
      tx.orderId || null,
      tx.orderNumber || null,
      tx.date,
      tx.pattern,
      tx.buyerName,
      tx.buyerNationalId || null,
      tx.subtotal,
      tx.discount,
      tx.taxableAmount,
      tx.vatRate,
      tx.vatAmount,
      tx.serviceCharge,
      tx.totalAmount,
      tx.status,
    ]);
  }
  stmtTx.free();

  const stmtTp = db.prepare(
    'INSERT INTO tax_purchases (id, invoice_number, purchase_date, supplier_name, supplier_economic_code, description, taxable_amount, vat_amount, total_amount, paid_account_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const tp of data.taxPurchases) {
    stmtTp.run([
      tp.id,
      tp.invoiceNumber,
      tp.date,
      tp.supplierName,
      tp.supplierEconomicCode || null,
      tp.description,
      tp.taxableAmount,
      tp.vatAmount,
      tp.totalAmount,
      tp.paidAccountCode,
    ]);
  }
  stmtTp.free();

  const stmtCat = db.prepare('INSERT INTO categories (id, name, sort_order, default_station_id) VALUES (?, ?, ?, ?)');
  for (const c of data.categories) stmtCat.run([c.id, c.name, c.sortOrder, c.defaultStationId]);
  stmtCat.free();

  const stmtMenu = db.prepare(
    'INSERT INTO menu_items (id, sku, name, category_id, price, station_id, prep_minutes, available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const m of data.menuItems) {
    stmtMenu.run([m.id, m.sku, m.name, m.categoryId, m.price, m.stationId, m.prepMinutes, m.available ? 1 : 0]);
  }
  stmtMenu.free();

  const stmtIng = db.prepare(
    'INSERT INTO ingredients (id, sku, name, unit, stock, min_stock, unit_cost, supplier, is_semi_finished) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const i of data.ingredients) {
    stmtIng.run([i.id, i.sku, i.name, i.unit, i.stock, i.minStock, i.unitCost, i.supplier, i.isSemiFinished ? 1 : 0]);
  }
  stmtIng.free();

  const stmtCus = db.prepare(
    'INSERT INTO customers (id, name, phone, tier, points, total_spent, visit_count, favorite_item) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const c of data.customers) {
    stmtCus.run([c.id, c.name, c.phone, c.tier, c.points, c.totalSpent, c.visitCount, c.favoriteItem || null]);
  }
  stmtCus.free();

  const stmtTbl = db.prepare(
    'INSERT INTO dining_tables (id, code, name, zone, capacity, status) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const t of data.tables) stmtTbl.run([t.id, t.code, t.name, t.zone, t.capacity, t.status]);
  stmtTbl.free();

  const stmtW = db.prepare('INSERT INTO waiters (id, name, role, active) VALUES (?, ?, ?, ?)');
  for (const w of data.waiters) stmtW.run([w.id, w.name, w.role, w.active ? 1 : 0]);
  stmtW.free();

  const stmtOrd = db.prepare(
    'INSERT INTO orders (id, order_number, created_at, order_type, source, status, table_name, customer_name, waiter_name, subtotal, discount, service_charge, tax, delivery_fee, total, total_cost, payment_method, courier_name, payment_status, revision_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const stmtOi = db.prepare(
    'INSERT INTO order_items (id, order_id, menu_item_id, name, unit_price, quantity, station_id, unit_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const o of data.orders) {
    stmtOrd.run([
      o.id,
      o.orderNumber,
      o.createdAt,
      o.type,
      o.source,
      o.status,
      o.tableName || null,
      o.customerName || null,
      o.waiterName || null,
      o.subtotal,
      o.discount,
      o.serviceCharge,
      o.tax,
      o.deliveryFee || 0,
      o.total,
      o.totalCost,
      o.paymentMethod,
      o.courierName || null,
      o.paymentStatus || 'paid',
      o.revisionNumber || 1,
    ]);
    for (const item of o.items) {
      stmtOi.run([item.lineId, o.id, item.menuItemId, item.name, item.unitPrice, item.quantity, item.stationId, item.unitCost]);
    }
  }
  stmtOrd.free();
  stmtOi.free();

  const stmtRes = db.prepare(
    'INSERT INTO reservations (id, code, guest_name, guest_phone, party_size, res_date, res_time, table_name, status, deposit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const r of data.reservations) {
    stmtRes.run([r.id, r.code, r.guestName, r.guestPhone, r.partySize, r.date, r.time, r.tableName, r.status, r.deposit]);
  }
  stmtRes.free();

  const stmtBr = db.prepare(
    'INSERT INTO branches (id, code, name, city, address, phone, manager, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const b of data.branches || []) {
    stmtBr.run([b.id, b.code, b.name, b.city, b.address || null, b.phone || null, b.manager || null, b.active ? 1 : 0]);
  }
  stmtBr.free();

  const stmtWh = db.prepare(
    'INSERT INTO warehouses (id, code, name, branch_id, type, manager, active) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const w of data.warehouses || []) {
    stmtWh.run([w.id, w.code, w.name, w.branchId, w.type, w.manager || null, w.active ? 1 : 0]);
  }
  stmtWh.free();

  const stmtCc = db.prepare(
    'INSERT INTO corporate_clients (id, company_name, contact_person, phone, economic_code, employee_count, subsidy_percent, credit_limit, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const c of data.corporateClients || []) {
    stmtCc.run([
      c.id,
      c.companyName,
      c.contactPerson,
      c.phone,
      c.economicCode || null,
      c.employeeCount,
      c.subsidyPercent,
      c.creditLimit,
      c.active ? 1 : 0,
    ]);
  }
  stmtCc.free();

  const stmtMp = db.prepare(
    'INSERT INTO meal_plans (id, plan_date, day_of_week, meal_type, corporate_client_id, corporate_client_name, menu_item_id, menu_item_name, unit_price, planned_count, confirmed_count, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const m of data.mealPlans || []) {
    stmtMp.run([
      m.id,
      m.date,
      m.dayOfWeek,
      m.mealType,
      m.corporateClientId,
      m.corporateClientName,
      m.menuItemId,
      m.menuItemName,
      m.unitPrice,
      m.plannedCount,
      m.confirmedCount,
      m.status,
    ]);
  }
  stmtMp.free();

  const stmtWd = db.prepare(
    'INSERT INTO warehouse_documents (id, doc_number, doc_date, type, branch_id, warehouse_id, target_warehouse_id, supplier_name, reason, total_value, operator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const d of data.warehouseDocs || []) {
    stmtWd.run([
      d.id,
      d.docNumber,
      d.date,
      d.type,
      d.branchId,
      d.warehouseId,
      d.targetWarehouseId || null,
      d.supplierName || null,
      d.reason,
      d.totalValue,
      d.operator,
    ]);
  }
  stmtWd.free();

  const stmtSt = db.prepare(
    'INSERT INTO stocktake_sessions (id, code, session_date, warehouse_id, warehouse_name, status, counted_by, net_variance_value) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const s of data.stocktakes || []) {
    stmtSt.run([s.id, s.code, s.date, s.warehouseId, s.warehouseName, s.status, s.countedBy, s.netVarianceValue]);
  }
  stmtSt.free();

  const stmtPo = db.prepare(
    'INSERT INTO purchase_orders (id, po_number, po_date, supplier_name, supplier_economic_code, branch_id, warehouse_id, status, payment_account_code, subtotal, vat_amount, total_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const p of data.purchaseOrders || []) {
    stmtPo.run([
      p.id,
      p.poNumber,
      p.date,
      p.supplierName,
      p.supplierEconomicCode || null,
      p.branchId,
      p.warehouseId,
      p.status,
      p.paymentAccountCode,
      p.subtotal,
      p.vatAmount,
      p.totalAmount,
    ]);
  }
  stmtPo.free();

  const stmtUn = db.prepare(
    'INSERT INTO units (id, name, symbol, category, description) VALUES (?, ?, ?, ?, ?)'
  );
  for (const u of data.units || []) {
    stmtUn.run([u.id, u.name, u.symbol, u.category, u.description || null]);
  }
  stmtUn.free();

  const stmtFest = db.prepare(
    'INSERT INTO festivals (id, code, title, discount_percent, fixed_discount, min_order_amount, bonus_points_multiplier, start_date, end_date, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const f of data.festivals || []) {
    stmtFest.run([
      f.id,
      f.code,
      f.title,
      f.discountPercent,
      f.fixedDiscount,
      f.minOrderAmount,
      f.bonusPointsMultiplier,
      f.startDate,
      f.endDate,
      f.active ? 1 : 0,
    ]);
  }
  stmtFest.free();

  const stmtTv = db.prepare(
    'INSERT INTO treasury_vouchers (id, voucher_number, type, voucher_date, party_name, amount, cash_bank_account_code, contra_account_code, method, tracking_code, description, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const v of data.treasuryVouchers || []) {
    stmtTv.run([
      v.id,
      v.voucherNumber,
      v.type,
      v.date,
      v.partyName,
      v.amount,
      v.cashBankAccountCode,
      v.contraAccountCode,
      v.method,
      v.trackingCode || null,
      v.description,
      v.createdBy,
    ]);
  }
  stmtTv.free();

  const stmtBm = db.prepare(
    'INSERT INTO bale_messages (id, order_id, order_number, customer_name, phone, bale_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const m of data.baleMessages || []) {
    stmtBm.run([m.id, m.orderId, m.orderNumber, m.customerName, m.phone, m.baleId || null, m.status, m.createdAt]);
  }
  stmtBm.free();

  const stmtSu = db.prepare(
    'INSERT INTO system_users (id, full_name, username, role, active, can_approve_void, can_manage_users) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const u of data.users || []) {
    stmtSu.run([
      u.id,
      u.fullName,
      u.username,
      u.role,
      u.active ? 1 : 0,
      u.permissions.canApproveVoid ? 1 : 0,
      u.permissions.canManageUsers ? 1 : 0,
    ]);
  }
  stmtSu.free();

  const stmtVr = db.prepare(
    'INSERT INTO void_requests (id, order_id, order_number, order_total, customer_name, requested_by, requested_at, reason, status, reviewed_by, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const vr of data.voidRequests || []) {
    stmtVr.run([
      vr.id,
      vr.orderId,
      vr.orderNumber,
      vr.orderTotal,
      vr.customerName || null,
      vr.requestedBy,
      vr.requestedAt,
      vr.reason,
      vr.status,
      vr.reviewedBy || null,
      vr.reviewedAt || null,
    ]);
  }
  stmtVr.free();

  const stmtAl = db.prepare(
    'INSERT INTO audit_logs (id, created_at, actor_name, actor_role, action, entity, details) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const al of data.auditLogs || []) {
    stmtAl.run([al.id, al.createdAt, al.actorName, al.actorRole, al.action, al.entity, al.details]);
  }
  stmtAl.free();

  const stmtCur = db.prepare(
    'INSERT INTO couriers (id, name, phone, vehicle_type, plate_number, default_fee, active, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const c of data.couriers || []) {
    stmtCur.run([c.id, c.name, c.phone, c.vehicleType, c.plateNumber || null, c.defaultFee, c.active ? 1 : 0, c.notes || null]);
  }
  stmtCur.free();

  const stmtCs = db.prepare(
    'INSERT INTO courier_settlements (id, settlement_number, settlement_date, created_at, courier_id, courier_name, order_count, collected_invoice_total, total_delivery_fees, net_amount, direction, account_code, method, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const cs of data.courierSettlements || []) {
    stmtCs.run([
      cs.id,
      cs.settlementNumber,
      cs.date,
      cs.createdAt,
      cs.courierId,
      cs.courierName,
      cs.orderCount,
      cs.collectedInvoiceTotal,
      cs.totalDeliveryFees,
      cs.netAmount,
      cs.direction,
      cs.accountCode,
      cs.method,
      cs.note || null,
      cs.createdBy,
    ]);
  }
  stmtCs.free();

  return db;
}

function sqlLiteral(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
  if (typeof v === 'boolean') return v ? '1' : '0';
  return `'${String(v).replace(/'/g, "''")}'`;
}

export async function generateSqlDumpText(data: RestaurantDatabase): Promise<string> {
  const db = await buildSqlDatabase(data);
  const parts: string[] = [
    `-- خروجی کامل SQL نرم‌افزار رستوران میزبان`,
    `-- تاریخ تولید: ${new Date().toISOString()}`,
    `-- سازگار با SQLite / PostgreSQL / MySQL`,
    '',
    SQL_SCHEMA_DDL,
    '',
  ];

  const tables = [
    'accounts',
    'journal_entries',
    'journal_lines',
    'tax_invoices',
    'tax_purchases',
    'categories',
    'menu_items',
    'ingredients',
    'customers',
    'dining_tables',
    'waiters',
    'orders',
    'order_items',
    'reservations',
    'branches',
    'warehouses',
    'corporate_clients',
    'meal_plans',
    'warehouse_documents',
    'stocktake_sessions',
    'purchase_orders',
    'units',
    'festivals',
    'treasury_vouchers',
    'bale_messages',
    'system_users',
    'void_requests',
    'audit_logs',
    'couriers',
    'courier_settlements',
  ];

  for (const table of tables) {
    const res = db.exec(`SELECT * FROM ${table};`);
    if (!res.length) continue;
    const { columns, values } = res[0];
    parts.push(`-- جدول: ${table} (${values.length} ردیف)`);
    for (const row of values) {
      parts.push(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${row.map(sqlLiteral).join(', ')});`);
    }
    parts.push('');
  }

  db.close();
  return parts.join('\n');
}
