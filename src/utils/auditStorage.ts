import type {
  AuditDatabasePayload,
  AuditDatabaseProfile,
  JournalEntry,
  Order,
  PurchaseOrder,
  TaxInvoice,
  TreasuryVoucher,
  WarehouseDocument,
} from '../types/restaurant';

export function loadAuditPayload(profile: AuditDatabaseProfile): AuditDatabasePayload {
  const empty: AuditDatabasePayload = {
    profile,
    journalEntries: [],
    orders: [],
    treasuryVouchers: [],
    warehouseDocs: [],
    purchaseOrders: [],
    taxInvoices: [],
    updatedAt: new Date().toISOString(),
  };
  try {
    const raw = localStorage.getItem(profile.storageKey);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<AuditDatabasePayload>;
    return {
      profile,
      journalEntries: Array.isArray(parsed.journalEntries) ? parsed.journalEntries : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      treasuryVouchers: Array.isArray(parsed.treasuryVouchers) ? parsed.treasuryVouchers : [],
      warehouseDocs: Array.isArray(parsed.warehouseDocs) ? parsed.warehouseDocs : [],
      purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : [],
      taxInvoices: Array.isArray(parsed.taxInvoices) ? parsed.taxInvoices : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : empty.updatedAt,
    };
  } catch {
    return empty;
  }
}

export function saveAuditPayload(payload: AuditDatabasePayload): void {
  try {
    localStorage.setItem(
      payload.profile.storageKey,
      JSON.stringify({ ...payload, updatedAt: new Date().toISOString() })
    );
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function removeAuditPayload(storageKey: string): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // ignore
  }
}

function mergeUniqueById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return Array.from(map.values());
}

export function appendDocsToAuditPayload(
  profile: AuditDatabaseProfile,
  docs: {
    journalEntries?: JournalEntry[];
    orders?: Order[];
    treasuryVouchers?: TreasuryVoucher[];
    warehouseDocs?: WarehouseDocument[];
    purchaseOrders?: PurchaseOrder[];
    taxInvoices?: TaxInvoice[];
  }
): AuditDatabasePayload {
  const current = loadAuditPayload(profile);
  const next: AuditDatabasePayload = {
    profile,
    journalEntries: mergeUniqueById(current.journalEntries, docs.journalEntries || []),
    orders: mergeUniqueById(current.orders, docs.orders || []),
    treasuryVouchers: mergeUniqueById(current.treasuryVouchers, docs.treasuryVouchers || []),
    warehouseDocs: mergeUniqueById(current.warehouseDocs, docs.warehouseDocs || []),
    purchaseOrders: mergeUniqueById(current.purchaseOrders, docs.purchaseOrders || []),
    taxInvoices: mergeUniqueById(current.taxInvoices, docs.taxInvoices || []),
    updatedAt: new Date().toISOString(),
  };
  saveAuditPayload(next);
  return next;
}

export function removeDocsFromAuditPayload(
  profile: AuditDatabaseProfile,
  kind: 'journal_entry' | 'order' | 'treasury_voucher' | 'warehouse_doc' | 'purchase_order' | 'tax_invoice',
  ids: Set<string>
): AuditDatabasePayload {
  const current = loadAuditPayload(profile);
  const next: AuditDatabasePayload = {
    ...current,
    journalEntries: kind === 'journal_entry' ? current.journalEntries.filter((x) => !ids.has(x.id)) : current.journalEntries,
    orders: kind === 'order' ? current.orders.filter((x) => !ids.has(x.id)) : current.orders,
    treasuryVouchers: kind === 'treasury_voucher' ? current.treasuryVouchers.filter((x) => !ids.has(x.id)) : current.treasuryVouchers,
    warehouseDocs: kind === 'warehouse_doc' ? current.warehouseDocs.filter((x) => !ids.has(x.id)) : current.warehouseDocs,
    purchaseOrders: kind === 'purchase_order' ? current.purchaseOrders.filter((x) => !ids.has(x.id)) : current.purchaseOrders,
    taxInvoices: kind === 'tax_invoice' ? current.taxInvoices.filter((x) => !ids.has(x.id)) : current.taxInvoices,
    updatedAt: new Date().toISOString(),
  };
  saveAuditPayload(next);
  return next;
}

export function generateAuditSqlExport(payload: AuditDatabasePayload): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
    return `'${String(v).replace(/'/g, "''")}'`;
  };
  const lines: string[] = [
    `-- خروجی SQL بانک اطلاعاتی حسابرسی: ${payload.profile.name} (${payload.profile.code})`,
    `-- سال مالی: ${payload.profile.fiscalYear}`,
    `-- تاریخ تولید: ${new Date().toISOString()}`,
    '',
    `CREATE TABLE IF NOT EXISTS audit_journal_entries (id TEXT PRIMARY KEY, entry_number TEXT, entry_date TEXT, description TEXT, source TEXT, reference TEXT, created_by TEXT, lines_json TEXT);`,
    `CREATE TABLE IF NOT EXISTS audit_orders (id TEXT PRIMARY KEY, order_number TEXT, created_at TEXT, customer_name TEXT, total REAL, tax REAL, status TEXT);`,
    `CREATE TABLE IF NOT EXISTS audit_treasury (id TEXT PRIMARY KEY, voucher_number TEXT, type TEXT, voucher_date TEXT, party_name TEXT, amount REAL, method TEXT, description TEXT);`,
    `CREATE TABLE IF NOT EXISTS audit_warehouse_docs (id TEXT PRIMARY KEY, doc_number TEXT, doc_date TEXT, type TEXT, reason TEXT, total_value REAL, operator TEXT);`,
    `CREATE TABLE IF NOT EXISTS audit_purchase_orders (id TEXT PRIMARY KEY, po_number TEXT, po_date TEXT, supplier_name TEXT, total_amount REAL, status TEXT);`,
    `CREATE TABLE IF NOT EXISTS audit_tax_invoices (id TEXT PRIMARY KEY, tax_id TEXT, invoice_serial TEXT, invoice_date TEXT, buyer_name TEXT, taxable_amount REAL, vat_amount REAL, total_amount REAL, status TEXT);`,
    '',
  ];
  for (const je of payload.journalEntries) {
    lines.push(
      `INSERT INTO audit_journal_entries VALUES (${[je.id, je.entryNumber, je.date, je.description, je.source, je.reference || null, je.createdBy, JSON.stringify(je.lines)].map(esc).join(', ')});`
    );
  }
  for (const o of payload.orders) {
    lines.push(
      `INSERT INTO audit_orders VALUES (${[o.id, o.orderNumber, o.createdAt, o.customerName || null, o.total, o.tax, o.status].map(esc).join(', ')});`
    );
  }
  for (const v of payload.treasuryVouchers) {
    lines.push(
      `INSERT INTO audit_treasury VALUES (${[v.id, v.voucherNumber, v.type, v.date, v.partyName, v.amount, v.method, v.description].map(esc).join(', ')});`
    );
  }
  for (const d of payload.warehouseDocs) {
    lines.push(
      `INSERT INTO audit_warehouse_docs VALUES (${[d.id, d.docNumber, d.date, d.type, d.reason, d.totalValue, d.operator].map(esc).join(', ')});`
    );
  }
  for (const p of payload.purchaseOrders) {
    lines.push(
      `INSERT INTO audit_purchase_orders VALUES (${[p.id, p.poNumber, p.date, p.supplierName, p.totalAmount, p.status].map(esc).join(', ')});`
    );
  }
  for (const t of payload.taxInvoices) {
    lines.push(
      `INSERT INTO audit_tax_invoices VALUES (${[t.id, t.taxId, t.invoiceSerial, t.date, t.buyerName, t.taxableAmount, t.vatAmount, t.totalAmount, t.status].map(esc).join(', ')});`
    );
  }
  return lines.join('\n');
}
