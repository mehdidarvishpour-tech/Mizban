import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedDatabase, DEFAULT_ACCOUNTS } from '../data/seedData';
import type {
  Account,
  AmendmentChange,
  AuditDatabaseProfile,
  AuditLogEntry,
  AuditSyncRule,
  AuditTransferRecord,
  AuthSession,
  BaleMessageLog,
  BaleMessageStatus,
  Branch,
  CampaignLog,
  ChequeRecord,
  ChequeStatus,
  CorporateClient,
  Courier,
  CourierDeliveryStatus,
  CourierSettlement,
  Customer,
  DiningTable,
  DisplayModeSettings,
  FestivalCampaign,
  Ingredient,
  JournalEntry,
  JournalEntrySource,
  JournalLine,
  MealPlanSlot,
  MealPlanStatus,
  MeasurementUnit,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderPaymentStatus,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PrintStation,
  PrintTemplate,
  PrintTicket,
  ProductionBatch,
  PurchaseOrder,
  Reservation,
  ReservationStatus,
  RestaurantDatabase,
  RestaurantSettings,
  ReturnDocType,
  ReturnDocument,
  ReturnLineItem,
  SqlSyncStatus,
  StockMovement,
  StockMovementType,
  StocktakeSession,
  SyncOperationKind,
  SyncQueueItem,
  SystemUser,
  TaxInvoice,
  TaxInvoiceStatus,
  TaxPurchase,
  TicketStatus,
  TreasuryPaymentMethod,
  TreasuryVoucher,
  TreasuryVoucherType,
  VoidRequest,
  WaiterProfile,
  Warehouse,
  WarehouseDocLine,
  WarehouseDocType,
  WarehouseDocument,
  WorkbenchDocKind,
} from '../types/restaurant';
import {
  appendDocsToAuditPayload,
  loadAuditPayload,
  removeAuditPayload,
  removeDocsFromAuditPayload,
} from '../utils/auditStorage';
import {
  buildBaleInvoiceMessage,
  calculateOrderItemsCost,
  calculateRecipeCost,
  generateTaxId,
  makeId,
  resolveLoyaltyTier,
  todayIsoDate,
} from '../utils/format';
import {
  authenticateWithPasswordSql,
  authenticateWithPinSql,
  ensureUsersHashed,
  registerUserWithSql,
  type SqlAuthResult,
} from '../services/sqlEngine';
import { generateSalt, hashSecret } from '../utils/authCrypto';

const STORAGE_KEY = 'mizban_restaurant_db_v1';
const SYNC_QUEUE_KEY = 'mizban_sql_sync_queue_v1';
const CHANNEL_NAME = 'mizban_sync_channel';

export interface ServerSyncStatusInfo {
  serverId: string;
  committedCount: number;
  nextSequence: number;
  lastCommitAt: string | null;
  reachable: boolean;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'warning' | 'error' | 'info';
}

export interface PlaceOrderInput {
  type: OrderType;
  source: OrderSource;
  items: Omit<OrderItem, 'lineId' | 'unitCost'>[];
  tableId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  discount?: number;
  loyaltyPointsToRedeem?: number;
  paymentMethod: PaymentMethod;
  paidCash?: number;
  paidCard?: number;
  note?: string;
  waiterName?: string;
  bonusPointsMultiplier?: number;
  festivalTitle?: string;
  deliveryAddress?: string;
  deliveryFee?: number;
  courierId?: string;
  paymentStatus?: OrderPaymentStatus;
  estimatedDeliveryTime?: string;
  liveMusicGuests?: number;
  liveMusicFee?: number;
  serviceChargeOverridePercent?: number;
}

export interface PlaceOrderResult {
  order: Order;
  tickets: PrintTicket[];
  baleMessage?: BaleMessageLog;
}

interface RestaurantContextValue {
  db: RestaurantDatabase;
  activeUser: SystemUser;
  authSession: AuthSession | null;
  isAuthenticated: boolean;
  authReady: boolean;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  activePrintTickets: PrintTicket[] | null;
  openPrintPreview: (tickets: PrintTicket[]) => void;
  closePrintPreview: () => void;

  // Orders & POS
  placeOrder: (input: PlaceOrderInput) => PlaceOrderResult;
  updateOrderStatus: (orderId: string, status: OrderStatus, note?: string) => void;
  settleTable: (tableId: string) => void;
  settleTableWithCharges: (input: {
    tableId: string;
    paymentMethod: PaymentMethod;
    overtimeMinutes: number;
    overtimeFee: number;
    liveMusicGuests: number;
    liveMusicFee: number;
    serviceChargePercent: number;
    note?: string;
  }) => void;
  markOrderPaid: (orderId: string, paymentMethod: PaymentMethod) => void;
  amendOrder: (input: {
    orderId: string;
    items: Omit<OrderItem, 'lineId' | 'unitCost'>[];
    note?: string;
    deliveryFee?: number;
    deliveryAddress?: string;
    reason: string;
  }) => PrintTicket[];

  // Tickets & KDS
  updateTicketStatus: (ticketId: string, status: TicketStatus) => void;
  reprintTicket: (ticketId: string) => void;
  sendTestPrint: (stationId: string) => void;

  // Menu & Categories
  upsertCategory: (cat: Partial<MenuCategory> & { name: string }) => void;
  deleteCategory: (categoryId: string) => void;
  upsertMenuItem: (item: Omit<MenuItem, 'id'> & { id?: string }) => void;
  deleteMenuItem: (itemId: string) => void;
  toggleMenuAvailability: (itemId: string) => void;

  // Inventory & Production
  upsertIngredient: (ing: Omit<Ingredient, 'id'> & { id?: string }) => void;
  deleteIngredient: (ingredientId: string) => void;
  adjustStock: (
    ingredientId: string,
    quantityChange: number,
    type: StockMovementType,
    reference: string,
    note?: string
  ) => void;
  runProductionBatch: (
    targetIngredientId: string,
    outputQuantity: number,
    operator: string,
    note?: string
  ) => boolean;

  // Stations
  upsertStation: (station: Omit<PrintStation, 'id'> & { id?: string }) => void;
  deleteStation: (stationId: string) => void;

  // CRM
  upsertCustomer: (cust: Omit<Customer, 'id' | 'createdAt' | 'tier' | 'points' | 'totalSpent' | 'visitCount'> & Partial<Pick<Customer, 'id' | 'points' | 'totalSpent' | 'visitCount'>>) => Customer;
  adjustCustomerPoints: (customerId: string, delta: number, reason?: string) => void;
  logCampaign: (title: string, segment: string, recipientCount: number, message: string) => void;

  // Tables & Reservations
  upsertTable: (table: Omit<DiningTable, 'id' | 'status'> & Partial<Pick<DiningTable, 'id' | 'status'>>) => void;
  deleteTable: (tableId: string) => void;
  upsertReservation: (res: Omit<Reservation, 'id' | 'code' | 'createdAt' | 'tableName'> & { id?: string }) => Reservation;
  updateReservationStatus: (reservationId: string, status: ReservationStatus) => void;
  seatReservationToTable: (reservationId: string) => string | undefined;

  // Accounting & Tax
  addAccount: (account: Omit<Account, 'isSystem'>) => void;
  updateAccount: (originalCode: string, patch: Partial<Account>) => boolean;
  deleteAccount: (code: string) => boolean;
  addJournalEntry: (entry: {
    date: string;
    description: string;
    source: JournalEntrySource;
    reference?: string;
    branchId?: string;
    lines: JournalLine[];
  }) => boolean;
  updateJournalEntry: (
    entryId: string,
    patch: { date: string; description: string; reference?: string; branchId?: string; lines: JournalLine[] }
  ) => boolean;
  deleteJournalEntry: (entryId: string) => void;
  updateTaxInvoiceStatus: (invoiceId: string, status: TaxInvoiceStatus) => void;
  addTaxPurchase: (purchase: Omit<TaxPurchase, 'id' | 'createdAt' | 'totalAmount'>) => void;

  // Waiters (Android Order-Taker)
  addWaiter: (waiter: Omit<WaiterProfile, 'id'>) => void;
  deleteWaiter: (waiterId: string) => void;

  // Branches & Warehouses
  upsertBranch: (branch: Omit<Branch, 'id'> & { id?: string }) => void;
  upsertWarehouse: (wh: Omit<Warehouse, 'id'> & { id?: string }) => void;

  // Corporate Catering & Smart Meal Planning
  upsertCorporateClient: (client: Omit<CorporateClient, 'id'> & { id?: string }) => void;
  upsertMealPlan: (plan: Omit<MealPlanSlot, 'id'> & { id?: string }) => void;
  updateMealPlanStatus: (planId: string, status: MealPlanStatus) => void;
  deleteMealPlan: (planId: string) => void;

  // Warehouse Documents (Receipt, Issue, Transfer, Waste)
  createWarehouseDocument: (input: {
    type: WarehouseDocType;
    branchId: string;
    warehouseId: string;
    targetWarehouseId?: string;
    supplierName?: string;
    reason: string;
    lines: WarehouseDocLine[];
    note?: string;
  }) => void;

  // Purchase Orders & Receiving
  createPurchaseOrder: (input: {
    supplierName: string;
    supplierEconomicCode?: string;
    branchId: string;
    warehouseId: string;
    paymentAccountCode: string;
    includeVat: boolean;
    lines: WarehouseDocLine[];
    note?: string;
  }) => void;
  receivePurchaseOrder: (poId: string) => void;

  // Physical Stocktake (انبارگردانی)
  createStocktakeSession: (warehouseId: string, countedBy: string, note?: string) => string;
  updateStocktakeCount: (sessionId: string, ingredientId: string, countedQty: number) => void;
  approveStocktake: (sessionId: string) => void;

  // Custom Units (واحدهای اندازه‌گیری)
  upsertUnit: (unit: Omit<MeasurementUnit, 'id'> & { id?: string }) => void;
  deleteUnit: (unitId: string) => void;

  // Festivals & Promotions (جشنواره‌ها)
  upsertFestival: (fest: Omit<FestivalCampaign, 'id'> & { id?: string }) => void;
  toggleFestival: (festivalId: string) => void;
  deleteFestival: (festivalId: string) => void;

  // Treasury Receipts & Payments (دریافت و پرداخت)
  createTreasuryVoucher: (input: {
    type: TreasuryVoucherType;
    date: string;
    partyName: string;
    amount: number;
    cashBankAccountCode: string;
    contraAccountCode: string;
    method: TreasuryPaymentMethod;
    trackingCode?: string;
    description: string;
  }) => void;

  // Bale Messenger Invoice Dispatch
  queueBaleInvoiceForOrder: (orderId: string, overridePhone?: string) => BaleMessageLog | undefined;
  updateBaleMessageStatus: (messageId: string, status: BaleMessageStatus) => void;

  // RBAC Users, Void Approval & Audit Log
  loginWithPassword: (username: string, password: string) => Promise<SqlAuthResult>;
  loginWithPin: (userIdOrUsername: string, pin: string) => Promise<SqlAuthResult>;
  registerUserAndLogin: (input: {
    fullName: string;
    username: string;
    password: string;
    pinCode: string;
    role: SystemUser['role'];
    permissions: SystemUser['permissions'];
    adminUsername?: string;
    adminPassword?: string;
  }) => Promise<SqlAuthResult>;
  logout: () => void;
  switchActiveUser: (userId: string) => void;
  upsertUser: (user: Omit<SystemUser, 'id'> & { id?: string }) => void;
  saveUserWithPassword: (input: {
    id?: string;
    fullName: string;
    username: string;
    role: SystemUser['role'];
    password?: string;
    pinCode?: string;
    active: boolean;
    permissions: SystemUser['permissions'];
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteUser: (userId: string) => void;
  requestOrderVoid: (orderId: string, reason: string) => void;
  reviewVoidRequest: (requestId: string, approved: boolean, reviewNote?: string) => void;

  // Display Modes
  updateDisplayModes: (patch: Partial<DisplayModeSettings>) => void;

  // Couriers & Delivery Settlement
  upsertCourier: (courier: Omit<Courier, 'id'> & { id?: string }) => void;
  toggleCourier: (courierId: string) => void;
  deleteCourier: (courierId: string) => void;
  assignOrderCourier: (
    orderId: string,
    courierId: string,
    deliveryFee?: number,
    deliveryAddress?: string,
    paymentStatus?: OrderPaymentStatus,
    estimatedDeliveryTime?: string
  ) => void;
  updateOrderCourierStatus: (orderId: string, courierStatus: CourierDeliveryStatus) => void;
  settleCourier: (input: {
    courierId: string;
    orderIds: string[];
    accountCode: string;
    method: TreasuryPaymentMethod;
    note?: string;
  }) => void;

  // Multi-branch active filter
  activeBranchId: string; // 'all' or branch id
  setActiveBranchId: (branchId: string) => void;

  // Treasury Cheques & Account Transfers
  upsertCheque: (cheque: Omit<ChequeRecord, 'id' | 'createdAt'> & { id?: string }) => void;
  updateChequeStatus: (chequeId: string, status: ChequeStatus) => void;
  deleteCheque: (chequeId: string) => void;
  transferBetweenTreasuryAccounts: (input: {
    fromAccountCode: string;
    toAccountCode: string;
    amount: number;
    date: string;
    trackingCode?: string;
    description: string;
    branchId?: string;
  }) => boolean;

  // Document Workbench (Hide / Unhide / Edit)
  setDocumentsHidden: (kind: WorkbenchDocKind, ids: string[], hidden: boolean, reason?: string) => void;
  updateWarehouseDocMeta: (docId: string, patch: { date?: string; reason?: string; note?: string; supplierName?: string }) => void;
  updateTreasuryVoucherMeta: (voucherId: string, patch: { date?: string; partyName?: string; description?: string; trackingCode?: string }) => void;

  // Print Templates Designer
  upsertPrintTemplate: (tpl: Omit<PrintTemplate, 'id' | 'updatedAt'> & { id?: string }) => PrintTemplate;
  duplicatePrintTemplate: (tplId: string) => void;
  setDefaultPrintTemplate: (tplId: string) => void;
  deletePrintTemplate: (tplId: string) => void;

  // Secondary Audit Databases & Systemic Auto-Sync Engine
  createAuditDatabase: (input: { name: string; code: string; fiscalYear: string; branchId?: string; description?: string }) => AuditDatabaseProfile;
  deleteAuditDatabase: (auditDbId: string) => void;
  transferDocumentsToAuditDb: (input: {
    targetDbId: string;
    kind: WorkbenchDocKind;
    ids: string[];
    mode: 'copy' | 'move';
    note?: string;
  }) => boolean;
  upsertAuditSyncRule: (rule: Omit<AuditSyncRule, 'id' | 'createdAt'> & { id?: string }) => AuditSyncRule;
  toggleAuditSyncRule: (ruleId: string) => void;
  deleteAuditSyncRule: (ruleId: string) => void;
  runAuditSyncRules: (ruleId?: string, silent?: boolean) => number;
  pullDocumentsFromAuditDb: (input: {
    sourceDbId: string;
    kind: WorkbenchDocKind;
    ids?: string[];
    mode: 'copy' | 'move';
    unhideInPrimary?: boolean;
    note?: string;
  }) => number;

  // Preset Food Notes (شرح‌های تکراری غذا)
  addPresetFoodNote: (noteText: string) => void;
  deletePresetFoodNote: (noteText: string) => void;

  // Returns & Document / Tax Amendments
  createSalesReturn: (input: {
    orderId: string;
    reason: string;
    lines: { menuItemId: string; name: string; quantity: number; unitPrice: number }[];
  }) => ReturnDocument | undefined;
  createPurchaseReturn: (input: {
    poId: string;
    reason: string;
    lines: { ingredientId: string; name: string; unit: string; quantity: number; unitCost: number }[];
  }) => ReturnDocument | undefined;
  createWarehouseAmendment: (input: {
    originalDocId: string;
    reason: string;
    lines: WarehouseDocLine[];
  }) => void;
  createTaxAmendmentInvoice: (input: {
    originalInvoiceId: string;
    reason: string;
    newSubtotal: number;
    newDiscount: number;
    newServiceCharge?: number;
  }) => TaxInvoice | undefined;

  // SQL Server Sync Queue, Offline Mode & Delete Lock
  syncQueue: SyncQueueItem[];
  isOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (offline: boolean) => void;
  serverSyncStatus: ServerSyncStatusInfo | null;
  flushSyncQueue: (silent?: boolean) => Promise<number>;
  enqueueSqlOperation: (op: {
    kind: SyncOperationKind;
    docId: string;
    docNumber: string;
    amount: number;
    summary: string;
    branchId?: string;
  }) => void;
  isDocDeleteLocked: (docId: string) => boolean;
  getDocSyncInfo: (docId: string) => SyncQueueItem | undefined;

  // Settings & Backup
  updateSettings: (patch: Partial<RestaurantSettings>) => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => boolean;
  resetDemoData: () => void;

  // Automated Operations Test Bot (strictly isolated by tb_ prefix)
  applyTestBotMutation: (updater: (prev: RestaurantDatabase) => RestaurantDatabase) => void;
  cleanupTestBotRecords: (runId?: string) => number;
}

const RestaurantContext = createContext<RestaurantContextValue | null>(null);

function mergeDatabaseNonDestructive(
  parsed: Partial<RestaurantDatabase>,
  seed: RestaurantDatabase
): RestaurantDatabase {
  const pickArray = <T,>(existing: unknown, fallback: T[]): T[] =>
    Array.isArray(existing) ? (existing as T[]) : fallback;
  const pickNonEmptyArray = <T,>(existing: unknown, fallback: T[]): T[] =>
    Array.isArray(existing) && existing.length > 0 ? (existing as T[]) : fallback;

  const users = pickNonEmptyArray(parsed.users, seed.users);
  return {
    ...seed,
    ...parsed,
    version: Math.max(seed.version, Number(parsed.version) || seed.version),
    settings: {
      ...seed.settings,
      ...(parsed.settings || {}),
      taxProfile: {
        ...seed.settings.taxProfile!,
        ...(parsed.settings?.taxProfile || {}),
      },
      baleAutoSend: parsed.settings?.baleAutoSend ?? seed.settings.baleAutoSend,
      baleMessageTemplate: parsed.settings?.baleMessageTemplate ?? seed.settings.baleMessageTemplate,
      displayModes: {
        ...seed.settings.displayModes,
        ...(parsed.settings?.displayModes || {}),
      },
      tableOccupancySettings: {
        ...seed.settings.tableOccupancySettings!,
        ...(parsed.settings?.tableOccupancySettings || {}),
      },
      liveMusicSettings: {
        ...seed.settings.liveMusicSettings!,
        ...(parsed.settings?.liveMusicSettings || {}),
      },
    },
    presetFoodNotes: pickArray(parsed.presetFoodNotes, seed.presetFoodNotes),
    returns: pickArray(parsed.returns, seed.returns),
    units: pickNonEmptyArray(parsed.units, seed.units),
    festivals: pickArray(parsed.festivals, seed.festivals),
    treasuryVouchers: pickArray(parsed.treasuryVouchers, seed.treasuryVouchers),
    baleMessages: pickArray(parsed.baleMessages, seed.baleMessages),
    users,
    activeUserId:
      typeof parsed.activeUserId === 'string' && users.some((u) => u.id === parsed.activeUserId)
        ? parsed.activeUserId
        : users[0]?.id ?? seed.activeUserId,
    voidRequests: pickArray(parsed.voidRequests, seed.voidRequests),
    auditLogs: pickArray(parsed.auditLogs, seed.auditLogs),
    accounts: pickNonEmptyArray(parsed.accounts, DEFAULT_ACCOUNTS),
    journalEntries: pickArray(parsed.journalEntries, seed.journalEntries),
    taxInvoices: pickArray(parsed.taxInvoices, seed.taxInvoices),
    taxPurchases: pickArray(parsed.taxPurchases, seed.taxPurchases),
    waiters: pickNonEmptyArray(parsed.waiters, seed.waiters),
    branches: pickNonEmptyArray(parsed.branches, seed.branches),
    warehouses: pickNonEmptyArray(parsed.warehouses, seed.warehouses),
    corporateClients: pickArray(parsed.corporateClients, seed.corporateClients),
    mealPlans: pickArray(parsed.mealPlans, seed.mealPlans),
    warehouseDocs: pickArray(parsed.warehouseDocs, seed.warehouseDocs),
    stocktakes: pickArray(parsed.stocktakes, seed.stocktakes),
    purchaseOrders: pickArray(parsed.purchaseOrders, seed.purchaseOrders),
    couriers: pickNonEmptyArray(parsed.couriers, seed.couriers),
    courierSettlements: pickArray(parsed.courierSettlements, seed.courierSettlements),
    cheques: pickArray(parsed.cheques, seed.cheques),
    printTemplates: pickNonEmptyArray(parsed.printTemplates, seed.printTemplates),
    auditDatabases: pickNonEmptyArray(parsed.auditDatabases, seed.auditDatabases),
    auditTransfers: pickArray(parsed.auditTransfers, seed.auditTransfers),
    auditSyncRules: pickArray(parsed.auditSyncRules, seed.auditSyncRules),
  } as RestaurantDatabase;
}

function loadInitialDb(): RestaurantDatabase {
  const seed = createSeedDatabase();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed;
    const parsed = JSON.parse(raw) as Partial<RestaurantDatabase>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.menuItems)) {
      return seed;
    }
    return mergeDatabaseNonDestructive(parsed, seed);
  } catch {
    return seed;
  }
}

export function RestaurantProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<RestaurantDatabase>(() => loadInitialDb());
  const [activeBranchId, setActiveBranchId] = useState<string>('all');
  // Auth session token stays strictly in React memory (never written to localStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activePrintTickets, setActivePrintTickets] = useState<PrintTicket[] | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const isRemoteUpdateRef = useRef(false);

  // Offline SQL Server Sync Outbox Queue (persisted across reloads)
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>(() => {
    try {
      const raw = localStorage.getItem(SYNC_QUEUE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [serverSyncStatus, setServerSyncStatus] = useState<ServerSyncStatusInfo | null>(null);
  const isFlushingRef = useRef(false);
  const syncQueueRef = useRef<SyncQueueItem[]>(syncQueue);
  syncQueueRef.current = syncQueue;

  useEffect(() => {
    try {
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(syncQueue));
    } catch {
      // ignore storage quota
    }
  }, [syncQueue]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Migrate any legacy plaintext PIN/password seeds to per-user salted SHA-256 hashes
  useEffect(() => {
    let cancelled = false;
    ensureUsersHashed(db.users)
      .then(({ users, changed }) => {
        if (cancelled) return;
        if (changed) {
          setDb((prev) => ({ ...prev, users }));
        }
        setAuthReady(true);
      })
      .catch(() => {
        if (!cancelled) setAuthReady(true);
      });
    return () => {
      cancelled = true;
    };
    // Only run migration on initial mount or user count change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.users.length]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const applySqlDocNumberToDb = useCallback((docId: string, sqlDocNumber: string, kind: SyncOperationKind) => {
    setDb((prev) => {
      const stamp = <T extends { id: string; sqlDocNumber?: string; syncStatus?: SqlSyncStatus }>(arr: T[]) =>
        arr.map((row) =>
          row.id === docId ? { ...row, sqlDocNumber, syncStatus: 'committed' as SqlSyncStatus } : row
        );
      if (kind === 'order' || kind === 'table_settlement' || kind === 'courier_settlement') {
        return { ...prev, orders: stamp(prev.orders) };
      }
      if (kind === 'journal_entry') {
        return { ...prev, journalEntries: stamp(prev.journalEntries) };
      }
      if (kind === 'warehouse_doc' || kind === 'voucher_amendment') {
        return { ...prev, warehouseDocs: stamp(prev.warehouseDocs) };
      }
      if (kind === 'purchase_order') {
        return { ...prev, purchaseOrders: stamp(prev.purchaseOrders) };
      }
      if (kind === 'treasury_voucher') {
        return { ...prev, treasuryVouchers: stamp(prev.treasuryVouchers) };
      }
      if (kind === 'tax_invoice' || kind === 'tax_amendment') {
        return { ...prev, taxInvoices: stamp(prev.taxInvoices) };
      }
      if (kind === 'sales_return' || kind === 'purchase_return') {
        return { ...prev, returns: stamp(prev.returns) };
      }
      return prev;
    });
  }, []);

  const flushSyncQueue = useCallback(
    async (silent = false): Promise<number> => {
      if (isFlushingRef.current) return 0;
      if (simulatedOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        if (!silent) {
          notify('ارتباط با شبکه قطع است؛ عملیات‌ها در صف آفلاین محفوظ می‌مانند.', 'warning');
        }
        return 0;
      }

      const pending = syncQueueRef.current.filter(
        (q) => q.status === 'queued_offline' || q.status === 'failed'
      );
      if (pending.length === 0) {
        try {
          const stRes = await fetch('/api/sync/status');
          if (stRes.ok) {
            const st = await stRes.json();
            setServerSyncStatus({
              serverId: st.serverId,
              committedCount: st.committedCount,
              nextSequence: st.nextSequence,
              lastCommitAt: st.lastCommitAt,
              reachable: true,
            });
          }
        } catch {
          setServerSyncStatus((prev) => (prev ? { ...prev, reachable: false } : null));
        }
        return 0;
      }

      isFlushingRef.current = true;
      let committedCount = 0;

      try {
        for (const item of pending) {
          const nowIso = new Date().toISOString();
          setSyncQueue((prev) =>
            prev.map((q) =>
              q.clientOpId === item.clientOpId
                ? { ...q, status: 'sending', attempts: q.attempts + 1, lastAttemptAt: nowIso, errorMessage: undefined }
                : q
            )
          );

          try {
            const resp = await fetch('/api/sync/commit', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientOpId: item.clientOpId,
                kind: item.kind,
                docId: item.docId,
                docNumber: item.docNumber,
                amount: item.amount,
                summary: item.summary,
                branchId: item.branchId,
                createdAt: item.createdAt,
              }),
            });
            if (!resp.ok) {
              throw new Error(`HTTP ${resp.status}`);
            }
            const data = await resp.json();
            const sqlDocNumber: string = data?.entry?.sqlDocNumber;
            const committedAt: string = data?.entry?.committedAt || new Date().toISOString();
            if (!sqlDocNumber) throw new Error('شماره سند از سرور دریافت نشد.');

            setSyncQueue((prev) =>
              prev.map((q) =>
                q.clientOpId === item.clientOpId
                  ? { ...q, status: 'committed', sqlDocNumber, committedAt, errorMessage: undefined }
                  : q
              )
            );
            applySqlDocNumberToDb(item.docId, sqlDocNumber, item.kind);
            committedCount += 1;
          } catch (err) {
            const message = err instanceof Error ? err.message : 'خطای ارتباط با سرور SQL';
            setSyncQueue((prev) =>
              prev.map((q) =>
                q.clientOpId === item.clientOpId
                  ? { ...q, status: 'failed', errorMessage: message }
                  : q
              )
            );
          }
        }

        const stRes = await fetch('/api/sync/status').catch(() => null);
        if (stRes?.ok) {
          const st = await stRes.json();
          setServerSyncStatus({
            serverId: st.serverId,
            committedCount: st.committedCount,
            nextSequence: st.nextSequence,
            lastCommitAt: st.lastCommitAt,
            reachable: true,
          });
        }

        if (committedCount > 0 && !silent) {
          notify(`${committedCount} عملیات در سرور SQL ثبت نهایی شد و شماره سند دائم دریافت گردید.`);
        }
      } finally {
        isFlushingRef.current = false;
      }
      return committedCount;
    },
    [applySqlDocNumberToDb, notify, simulatedOffline]
  );

  const enqueueSqlOperation = useCallback(
    (op: {
      kind: SyncOperationKind;
      docId: string;
      docNumber: string;
      amount: number;
      summary: string;
      branchId?: string;
    }) => {
      const item: SyncQueueItem = {
        clientOpId: makeId('op'),
        kind: op.kind,
        docId: op.docId,
        docNumber: op.docNumber,
        amount: Math.round(op.amount || 0),
        summary: op.summary,
        branchId: op.branchId,
        status: 'queued_offline',
        attempts: 0,
        createdAt: new Date().toISOString(),
      };
      setSyncQueue((prev) => [item, ...prev].slice(0, 500));
      // Trigger auto-send shortly after state updates when online
      if (!simulatedOffline && (typeof navigator === 'undefined' || navigator.onLine)) {
        window.setTimeout(() => {
          void flushSyncQueue(true);
        }, 250);
      }
    },
    [flushSyncQueue, simulatedOffline]
  );

  // Auto-replay queued offline operations whenever connection is restored
  useEffect(() => {
    if (!isOnline || simulatedOffline) return;
    void flushSyncQueue(true);
    const interval = window.setInterval(() => {
      void flushSyncQueue(true);
    }, 15000);
    return () => window.clearInterval(interval);
  }, [isOnline, simulatedOffline, flushSyncQueue]);

  const isDocDeleteLocked = useCallback(
    (docId: string): boolean => {
      return syncQueue.some((q) => q.docId === docId && q.status !== 'committed');
    },
    [syncQueue]
  );

  const getDocSyncInfo = useCallback(
    (docId: string): SyncQueueItem | undefined => {
      return syncQueue.find((q) => q.docId === docId);
    },
    [syncQueue]
  );

  // Cross-tab BroadcastChannel sync
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = ch;
    ch.onmessage = (event) => {
      if (event.data?.type === 'DB_UPDATED' && event.data?.payload) {
        isRemoteUpdateRef.current = true;
        setDb(event.data.payload);
      }
    };
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  // Persist to localStorage & broadcast changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // storage quota full fallback ignored silently
    }
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      return;
    }
    try {
      channelRef.current?.postMessage({ type: 'DB_UPDATED', payload: db });
    } catch {
      // ignore closed channel
    }
  }, [db]);

  const openPrintPreview = useCallback((tickets: PrintTicket[]) => {
    setActivePrintTickets(tickets);
  }, []);

  const closePrintPreview = useCallback(() => {
    setActivePrintTickets(null);
  }, []);

  const placeOrder = useCallback(
    (input: PlaceOrderInput): PlaceOrderResult => {
      let createdResult!: PlaceOrderResult;

      setDb((prev) => {
        const orderNumSeq =
          prev.orders.reduce((max, o) => {
            const parsed = parseInt(o.orderNumber, 10);
            return Number.isFinite(parsed) && parsed > max ? parsed : max;
          }, 1040) + 1;
        const orderNumber = String(orderNumSeq);
        const orderId = makeId('ord');
        const createdAt = new Date().toISOString();

        const menuMap = new Map(prev.menuItems.map((m) => [m.id, m]));
        const stationMap = new Map(prev.stations.map((s) => [s.id, s]));

        const enrichedItems: OrderItem[] = input.items.map((raw) => {
          const menuItem = menuMap.get(raw.menuItemId);
          const recipeCost = menuItem ? calculateRecipeCost(menuItem.recipe, prev.ingredients) : 0;
          return {
            ...raw,
            lineId: makeId('ln'),
            unitCost: Math.round(recipeCost),
          };
        });

        const subtotal = enrichedItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        const discount = Math.min(subtotal, Math.max(0, input.discount || 0));

        const requestedPoints = Math.max(0, Math.floor(input.loyaltyPointsToRedeem || 0));
        let linkedCustomer = input.customerId
          ? prev.customers.find((c) => c.id === input.customerId)
          : input.customerPhone
            ? prev.customers.find((c) => c.phone === input.customerPhone?.trim())
            : undefined;

        const maxRedeemablePoints = linkedCustomer ? linkedCustomer.points : 0;
        const loyaltyRedeemedPoints = Math.min(requestedPoints, maxRedeemablePoints);
        const loyaltyRedeemedAmount = Math.min(
          Math.max(0, subtotal - discount),
          loyaltyRedeemedPoints * prev.settings.pointValue
        );

        const netBeforeCharges = Math.max(0, subtotal - discount - loyaltyRedeemedAmount);
        const effectiveServicePercent =
          input.type === 'dine_in'
            ? input.serviceChargeOverridePercent !== undefined
              ? Math.max(0, input.serviceChargeOverridePercent)
              : prev.settings.serviceChargePercent
            : 0;
        const serviceCharge =
          input.type === 'dine_in'
            ? Math.round((netBeforeCharges * effectiveServicePercent) / 100)
            : 0;
        const liveMusicGuests =
          input.type === 'dine_in' ? Math.max(0, Math.floor(input.liveMusicGuests || 0)) : 0;
        const liveMusicFee =
          input.type === 'dine_in'
            ? input.liveMusicFee !== undefined
              ? Math.max(0, Math.round(input.liveMusicFee))
              : liveMusicGuests > 0 && prev.settings.liveMusicSettings?.enabled
                ? liveMusicGuests * prev.settings.liveMusicSettings.feePerPerson
                : 0
            : 0;
        const deliveryFee =
          input.type === 'delivery' ? Math.max(0, Number(input.deliveryFee) || 0) : 0;
        const tax = Math.round((netBeforeCharges * prev.settings.taxPercent) / 100);
        const total = netBeforeCharges + serviceCharge + liveMusicFee + tax + deliveryFee;
        const totalCost = calculateOrderItemsCost(enrichedItems);

        const multiplier = Math.max(1, input.bonusPointsMultiplier || 1);
        const pointsEarned =
          prev.settings.spendPerPoint > 0 && (linkedCustomer || input.customerPhone?.trim())
            ? Math.floor((total / prev.settings.spendPerPoint) * multiplier)
            : 0;

        // Customer update / auto-create by phone
        let customers = prev.customers;
        let resolvedCustomerId = linkedCustomer?.id;
        let resolvedCustomerName = linkedCustomer?.name || input.customerName?.trim();
        let resolvedCustomerPhone = linkedCustomer?.phone || input.customerPhone?.trim();

        const topDish = enrichedItems[0]?.name;

        if (linkedCustomer) {
          customers = prev.customers.map((c) => {
            if (c.id !== linkedCustomer!.id) return c;
            const newSpent = c.totalSpent + total;
            return {
              ...c,
              totalSpent: newSpent,
              visitCount: c.visitCount + 1,
              lastVisit: createdAt,
              points: Math.max(0, c.points - loyaltyRedeemedPoints + pointsEarned),
              tier: resolveLoyaltyTier(newSpent),
              favoriteItem: topDish || c.favoriteItem,
            };
          });
        } else if (resolvedCustomerPhone && resolvedCustomerPhone.length >= 10) {
          const newCustomer: Customer = {
            id: makeId('cus'),
            name: resolvedCustomerName || 'مشتری جدید',
            phone: resolvedCustomerPhone,
            tier: resolveLoyaltyTier(total),
            points: pointsEarned,
            totalSpent: total,
            visitCount: 1,
            lastVisit: createdAt,
            favoriteItem: topDish,
            createdAt,
          };
          resolvedCustomerId = newCustomer.id;
          resolvedCustomerName = newCustomer.name;
          customers = [newCustomer, ...prev.customers];
        }

        const table = input.tableId ? prev.tables.find((t) => t.id === input.tableId) : undefined;
        const assignedCourier =
          input.type === 'delivery' && input.courierId
            ? prev.couriers.find((c) => c.id === input.courierId)
            : undefined;
        const resolvedPaymentStatus: OrderPaymentStatus =
          input.paymentStatus || (input.type === 'delivery' ? 'cod' : 'paid');
        const actorName =
          prev.users.find((u) => u.id === prev.activeUserId)?.fullName ||
          input.waiterName ||
          prev.settings.operatorName;

        const order: Order = {
          id: orderId,
          orderNumber,
          createdAt,
          type: input.type,
          source: input.source,
          status: 'preparing',
          tableId: table?.id,
          tableName: table?.name,
          customerId: resolvedCustomerId,
          customerName: resolvedCustomerName || (input.source === 'kiosk' ? 'مهمان کیوسک' : 'مشتری حضوری'),
          customerPhone: resolvedCustomerPhone,
          items: enrichedItems,
          subtotal,
          discount,
          loyaltyRedeemedPoints,
          loyaltyRedeemedAmount,
          serviceCharge,
          tax,
          total,
          totalCost,
          paymentMethod: input.paymentMethod,
          paidCash: input.paidCash,
          paidCard: input.paidCard,
          note: input.note,
          waiterName: input.waiterName,
          pointsEarned,
          deliveryAddress: input.type === 'delivery' ? input.deliveryAddress?.trim() || undefined : undefined,
          deliveryFee: deliveryFee || undefined,
          courierId: assignedCourier?.id,
          courierName: assignedCourier?.name,
          courierStatus:
            input.type === 'delivery' ? (assignedCourier ? 'assigned' : 'unassigned') : undefined,
          estimatedDeliveryTime:
            input.type === 'delivery' ? input.estimatedDeliveryTime?.trim() || undefined : undefined,
          tableSeatedAt: input.type === 'dine_in' && table ? table.occupiedAt || createdAt : undefined,
          liveMusicGuests: liveMusicGuests || undefined,
          liveMusicFee: liveMusicFee || undefined,
          serviceChargeOverridePercent:
            input.type === 'dine_in' && input.serviceChargeOverridePercent !== undefined
              ? effectiveServicePercent
              : undefined,
          syncStatus: 'queued_offline',
          paymentStatus: resolvedPaymentStatus,
          courierSettled: false,
          revisionNumber: 1,
          statusHistory: [
            { status: 'pending', at: createdAt, by: actorName, note: input.festivalTitle ? `جشنواره: ${input.festivalTitle}` : undefined },
            { status: 'preparing', at: createdAt, by: 'سیستم خودکار', note: 'ارسال فیش به کانترها' },
          ],
        };

        // Deduct raw ingredients via recipe BOM
        const deductionByIng = new Map<string, number>();
        for (const line of enrichedItems) {
          const menuItem = menuMap.get(line.menuItemId);
          if (!menuItem || !menuItem.recipe?.length) continue;
          for (const rec of menuItem.recipe) {
            const qty = rec.quantity * line.quantity;
            deductionByIng.set(rec.ingredientId, (deductionByIng.get(rec.ingredientId) || 0) + qty);
          }
        }

        const newMovements: StockMovement[] = [];
        const ingredients = prev.ingredients.map((ing) => {
          const deducted = deductionByIng.get(ing.id);
          if (!deducted) return ing;
          newMovements.push({
            id: makeId('mv'),
            createdAt,
            ingredientId: ing.id,
            ingredientName: ing.name,
            type: 'sale_deduction',
            quantityChange: -Number(deducted.toFixed(2)),
            unit: ing.unit,
            unitCost: ing.unitCost,
            reference: `سفارش ${orderNumber}`,
            note: input.source === 'kiosk' ? 'کسر خودکار از فروش کیوسک' : 'کسر خودکار از فرمولاسیون فروش',
          });
          return {
            ...ing,
            stock: Math.max(0, Number((ing.stock - deducted).toFixed(2))),
          };
        });

        // Split into separate print tickets per active station
        const groupedByStation = new Map<string, OrderItem[]>();
        for (const item of enrichedItems) {
          const arr = groupedByStation.get(item.stationId) || [];
          arr.push(item);
          groupedByStation.set(item.stationId, arr);
        }

        const generatedTickets: PrintTicket[] = [];
        groupedByStation.forEach((stationItems, stationId) => {
          const st = stationMap.get(stationId);
          if (st && !st.active) return;
          const prefix =
            st?.role === 'grill'
              ? 'G'
              : st?.role === 'oven'
                ? 'O'
                : st?.role === 'cold_bar'
                  ? 'B'
                  : 'K';
          generatedTickets.push({
            id: makeId('tkt'),
            ticketCode: `${prefix}-${orderNumber}`,
            orderId,
            orderNumber,
            orderType: input.type,
            orderSource: input.source,
            tableName: table?.name,
            customerName: order.customerName,
            stationId,
            stationName: st?.name || 'آشپزخانه',
            isCustomerReceipt: false,
            createdAt,
            status: 'queued',
            printCount: 1,
            items: stationItems.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              modifiers: it.selectedModifiers.map((m) => m.optionName),
              note: it.note,
            })),
            waiterName: input.waiterName,
            note: input.note,
          });
        });

        // Always generate a Customer Receipt ticket for Cashier printer
        const cashierStation = prev.stations.find((s) => s.role === 'cashier' && s.active) || prev.stations[0];
        if (cashierStation) {
          generatedTickets.push({
            id: makeId('tkt'),
            ticketCode: `C-${orderNumber}`,
            orderId,
            orderNumber,
            orderType: input.type,
            orderSource: input.source,
            tableName: table?.name,
            customerName: order.customerName,
            stationId: cashierStation.id,
            stationName: cashierStation.name,
            isCustomerReceipt: true,
            createdAt,
            status: 'printed',
            printCount: 1,
            items: enrichedItems.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              modifiers: it.selectedModifiers.map((m) => m.optionName),
              note: it.note,
              unitPrice: it.unitPrice,
            })),
            subtotal,
            discount: discount + loyaltyRedeemedAmount,
            serviceCharge,
            tax,
            deliveryFee: deliveryFee || undefined,
            deliveryAddress: order.deliveryAddress,
            courierName: order.courierName,
            total,
            paymentMethod: input.paymentMethod,
            waiterName: input.waiterName,
            note: input.note,
            revisionNumber: 1,
          });
        }

        // Mark table as occupied for dine-in and preserve/start occupancy timer
        const tables = table
          ? prev.tables.map((t) =>
              t.id === table.id
                ? {
                    ...t,
                    status: 'occupied' as const,
                    currentOrderId: orderId,
                    occupiedAt: t.occupiedAt || createdAt,
                  }
                : t
            )
          : prev.tables;

        // Auto-post double-entry Accounting Journal Entries (Sale + COGS)
        const nextEntrySeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const cashOrBankCode =
          resolvedPaymentStatus === 'cod' || resolvedPaymentStatus === 'unpaid'
            ? '104'
            : input.paymentMethod === 'cash'
              ? '101'
              : '102';
        const totalDiscount = discount + loyaltyRedeemedAmount;
        const saleLines: JournalLine[] = [
          {
            accountCode: cashOrBankCode,
            accountName:
              accMap.get(cashOrBankCode) ||
              (cashOrBankCode === '104' ? 'حساب‌های دریافتنی مشتریان' : 'بانک و کارتخوان پوز'),
            debit: total,
            credit: 0,
          },
        ];
        if (totalDiscount > 0) {
          saleLines.push({
            accountCode: '499',
            accountName: accMap.get('499') || 'تخفیفات فروش',
            debit: totalDiscount,
            credit: 0,
          });
        }
        saleLines.push({
          accountCode: '401',
          accountName: accMap.get('401') || 'فروش غذا و نوشیدنی',
          debit: 0,
          credit: subtotal,
        });
        if (serviceCharge > 0) {
          saleLines.push({
            accountCode: '402',
            accountName: accMap.get('402') || 'درآمد حق سرویس سالن',
            debit: 0,
            credit: serviceCharge,
          });
        }
        if (liveMusicFee > 0) {
          saleLines.push({
            accountCode: '405',
            accountName: accMap.get('405') || 'درآمد ورودی موسیقی زنده',
            debit: 0,
            credit: liveMusicFee,
          });
        }
        if (deliveryFee > 0) {
          saleLines.push({
            accountCode: '403',
            accountName: accMap.get('403') || 'درآمد هزینه ارسال و پیک',
            debit: 0,
            credit: deliveryFee,
          });
        }
        if (tax > 0) {
          saleLines.push({
            accountCode: '202',
            accountName: accMap.get('202') || 'مالیات بر ارزش افزوده پرداختنی',
            debit: 0,
            credit: tax,
          });
        }

        const newJournalEntries: JournalEntry[] = [
          {
            id: makeId('je'),
            entryNumber: String(nextEntrySeq),
            date: todayIsoDate(),
            createdAt,
            description: `فروش سفارش #${orderNumber} (${order.customerName})`,
            source: 'sale',
            reference: orderNumber,
            createdBy: input.waiterName || prev.settings.operatorName,
            lines: saleLines,
          },
        ];

        if (totalCost > 0) {
          newJournalEntries.unshift({
            id: makeId('je'),
            entryNumber: String(nextEntrySeq + 1),
            date: todayIsoDate(),
            createdAt,
            description: `بهای تمام‌شده مواد اولیه سفارش #${orderNumber}`,
            source: 'cogs',
            reference: orderNumber,
            createdBy: 'سیستم خودکار',
            lines: [
              {
                accountCode: '501',
                accountName: accMap.get('501') || 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
                debit: totalCost,
                credit: 0,
              },
              {
                accountCode: '103',
                accountName: accMap.get('103') || 'موجودی انبار مواد اولیه',
                debit: 0,
                credit: totalCost,
              },
            ],
          });
        }

        // Auto-issue Moadian Tax Invoice
        let taxInvoices = prev.taxInvoices;
        if (prev.settings.taxProfile?.autoIssueTaxInvoice !== false) {
          const memoryId = prev.settings.taxProfile?.fiscalMemoryId || 'A48M92';
          const municipalRate = prev.settings.taxProfile?.municipalDutyPercent || 0;
          const municipalAmount = Math.round((netBeforeCharges * municipalRate) / 100);
          const txInv: TaxInvoice = {
            id: makeId('tx'),
            taxId: generateTaxId(memoryId, orderNumSeq),
            invoiceSerial: orderNumber,
            orderId,
            orderNumber,
            date: todayIsoDate(),
            createdAt,
            pattern: resolvedCustomerPhone ? 'type_1' : 'type_2',
            buyerName: order.customerName || 'مصرف‌کننده نهایی',
            subtotal,
            discount: totalDiscount,
            taxableAmount: netBeforeCharges,
            vatRate: prev.settings.taxPercent,
            vatAmount: tax,
            municipalRate,
            municipalAmount,
            serviceCharge,
            totalAmount: total,
            status: 'draft',
          };
          taxInvoices = [txInv, ...prev.taxInvoices];
        }

        // Auto-queue Bale Messenger invoice when enabled and customer phone exists
        let baleMessages = prev.baleMessages;
        let auditLogs = prev.auditLogs;
        let createdBaleMsg: BaleMessageLog | undefined;
        if (prev.settings.baleAutoSend && resolvedCustomerPhone && resolvedCustomerPhone.length >= 10) {
          const msgText = buildBaleInvoiceMessage({
            restaurantName: prev.settings.name,
            orderNumber,
            customerName: order.customerName || 'مشتری گرامی',
            items: enrichedItems.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
            })),
            subtotal,
            discount,
            serviceCharge,
            tax,
            total,
            pointsEarned,
            loyaltyRedeemedAmount,
            template: prev.settings.baleMessageTemplate,
          });
          createdBaleMsg = {
            id: makeId('bale'),
            orderId,
            orderNumber,
            customerName: order.customerName || 'مشتری گرامی',
            phone: resolvedCustomerPhone,
            baleId: linkedCustomer?.baleId,
            message: msgText,
            status: 'queued',
            createdAt,
          };
          baleMessages = [createdBaleMsg, ...prev.baleMessages];
          auditLogs = [
            {
              id: makeId('aud'),
              createdAt,
              actorName: prev.users.find((u) => u.id === prev.activeUserId)?.fullName || prev.settings.operatorName,
              actorRole: prev.users.find((u) => u.id === prev.activeUserId)?.role || 'cashier',
              action: 'ارسال خودکار فاکتور به بله',
              entity: `فاکتور #${orderNumber}`,
              details: `برای شماره ${resolvedCustomerPhone} آماده ارسال در صف پیام‌رسان بله شد.`,
            },
            ...prev.auditLogs,
          ];
        }

        createdResult = { order, tickets: generatedTickets, baleMessage: createdBaleMsg };

        return {
          ...prev,
          orders: [order, ...prev.orders],
          tickets: [...generatedTickets, ...prev.tickets],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          customers,
          tables,
          journalEntries: [...newJournalEntries, ...prev.journalEntries],
          taxInvoices,
          baleMessages,
          auditLogs,
        };
      });

      enqueueSqlOperation({
        kind: 'order',
        docId: createdResult.order.id,
        docNumber: `#${createdResult.order.orderNumber}`,
        amount: createdResult.order.total,
        summary: `سفارش #${createdResult.order.orderNumber} (${createdResult.order.customerName})`,
        branchId: createdResult.order.branchId,
      });

      const stationCount = createdResult.tickets.filter((t) => !t.isCustomerReceipt).length;
      const baleNote = createdResult.baleMessage
        ? ` فاکتور بله برای ${createdResult.baleMessage.phone} آماده ارسال شد.`
        : '';
      notify(
        `سفارش ${createdResult.order.orderNumber} ثبت شد، مواد اولیه کسر گردید و ${stationCount} فیش کانتر صادر شد.${baleNote}`
      );
      return createdResult;
    },
    [enqueueSqlOperation, notify]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus, note?: string) => {
      setDb((prev) => {
        const order = prev.orders.find((o) => o.id === orderId);
        const actorName = prev.users.find((u) => u.id === prev.activeUserId)?.fullName || prev.settings.operatorName;
        const at = new Date().toISOString();
        const tables =
          order?.tableId && (status === 'completed' || status === 'cancelled')
            ? prev.tables.map((t) =>
                t.id === order.tableId
                  ? { ...t, status: 'available' as const, currentOrderId: undefined }
                  : t
              )
            : prev.tables;
        return {
          ...prev,
          orders: prev.orders.map((o) => {
            if (o.id !== orderId) return o;
            const nextCourierStatus =
              o.type === 'delivery'
                ? status === 'out_for_delivery'
                  ? 'picked_up'
                  : status === 'delivered' || status === 'completed'
                    ? 'delivered'
                    : o.courierStatus
                : o.courierStatus;
            return {
              ...o,
              status,
              courierStatus: nextCourierStatus,
              statusHistory: [
                ...(o.statusHistory || []),
                { status, at, by: actorName, note },
              ],
            };
          }),
          tables,
        };
      });
    },
    []
  );

  const settleTable = useCallback(
    (tableId: string) => {
      setDb((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table) return prev;
        const settledAt = new Date().toISOString();
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === tableId
              ? {
                  ...t,
                  status: 'available' as const,
                  currentOrderId: undefined,
                  currentReservationId: undefined,
                  occupiedAt: undefined,
                }
              : t
          ),
          orders: table.currentOrderId
            ? prev.orders.map((o) =>
                o.id === table.currentOrderId
                  ? { ...o, status: 'completed' as const, paymentStatus: 'paid' as const, settledAt }
                  : o
              )
            : prev.orders,
        };
      });
      notify('میز تسویه و آزاد شد.');
    },
    [notify]
  );

  const settleTableWithCharges = useCallback(
    (input: {
      tableId: string;
      paymentMethod: PaymentMethod;
      overtimeMinutes: number;
      overtimeFee: number;
      liveMusicGuests: number;
      liveMusicFee: number;
      serviceChargePercent: number;
      note?: string;
    }) => {
      let settledOrderRef: { id: string; orderNumber: string; total: number; branchId?: string } | null = null;
      setDb((prev) => {
        const table = prev.tables.find((t) => t.id === input.tableId);
        if (!table) return prev;
        const order = table.currentOrderId
          ? prev.orders.find((o) => o.id === table.currentOrderId)
          : undefined;
        const settledAt = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;

        let nextJournalEntries = prev.journalEntries;
        let nextOrders = prev.orders;
        let nextTickets = prev.tickets;

        if (order) {
          const netFood = Math.max(0, order.subtotal - order.discount - order.loyaltyRedeemedAmount);
          const nextServiceCharge = Math.round((netFood * Math.max(0, input.serviceChargePercent)) / 100);
          const serviceDiff = nextServiceCharge - order.serviceCharge;
          const prevOvertime = order.overtimeFee || 0;
          const overtimeDiff = Math.max(0, Math.round(input.overtimeFee)) - prevOvertime;
          const prevLiveMusic = order.liveMusicFee || 0;
          const liveMusicDiff = Math.max(0, Math.round(input.liveMusicFee)) - prevLiveMusic;
          const extraTotal = serviceDiff + overtimeDiff + liveMusicDiff;
          const nextTotal = Math.max(0, order.total + extraTotal);

          settledOrderRef = { id: order.id, orderNumber: order.orderNumber, total: nextTotal, branchId: order.branchId };

          nextOrders = prev.orders.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  status: 'completed' as const,
                  paymentStatus: 'paid' as const,
                  paymentMethod: input.paymentMethod,
                  serviceCharge: nextServiceCharge,
                  serviceChargeOverridePercent: input.serviceChargePercent,
                  overtimeMinutes: input.overtimeMinutes,
                  overtimeFee: Math.max(0, Math.round(input.overtimeFee)),
                  liveMusicGuests: Math.max(0, Math.floor(input.liveMusicGuests)),
                  liveMusicFee: Math.max(0, Math.round(input.liveMusicFee)),
                  total: nextTotal,
                  settledAt,
                  syncStatus: 'queued_offline' as SqlSyncStatus,
                  statusHistory: [
                    ...(o.statusHistory || []),
                    {
                      status: 'completed' as const,
                      at: settledAt,
                      by: actorName,
                      note: input.note || `تسویه کامل ${table.name} (${nextTotal.toLocaleString('fa-IR')} تومان)`,
                    },
                  ],
                }
              : o
          );

          // Emit balanced JE for any added overtime / live music / service diff
          if (extraTotal !== 0) {
            const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
            const cashCode = input.paymentMethod === 'cash' ? '101' : '102';
            const nextSeq =
              prev.journalEntries.reduce((max, e) => {
                const n = parseInt(e.entryNumber, 10);
                return Number.isFinite(n) && n > max ? n : max;
              }, 0) + 1;
            const lines: JournalLine[] = [];
            if (extraTotal > 0) {
              lines.push({
                accountCode: cashCode,
                accountName: accMap.get(cashCode) || 'بانک و کارتخوان پوز',
                debit: extraTotal,
                credit: 0,
              });
            } else {
              lines.push({
                accountCode: cashCode,
                accountName: accMap.get(cashCode) || 'بانک و کارتخوان پوز',
                debit: 0,
                credit: Math.abs(extraTotal),
              });
            }
            if (overtimeDiff !== 0) {
              lines.push({
                accountCode: '404',
                accountName: accMap.get('404') || 'درآمد مازاد اشغال میز',
                debit: overtimeDiff < 0 ? Math.abs(overtimeDiff) : 0,
                credit: overtimeDiff > 0 ? overtimeDiff : 0,
              });
            }
            if (liveMusicDiff !== 0) {
              lines.push({
                accountCode: '405',
                accountName: accMap.get('405') || 'درآمد ورودی موسیقی زنده',
                debit: liveMusicDiff < 0 ? Math.abs(liveMusicDiff) : 0,
                credit: liveMusicDiff > 0 ? liveMusicDiff : 0,
              });
            }
            if (serviceDiff !== 0) {
              lines.push({
                accountCode: '402',
                accountName: accMap.get('402') || 'درآمد حق سرویس سالن',
                debit: serviceDiff < 0 ? Math.abs(serviceDiff) : 0,
                credit: serviceDiff > 0 ? serviceDiff : 0,
              });
            }
            nextJournalEntries = [
              {
                id: makeId('je'),
                entryNumber: String(nextSeq),
                date: todayIsoDate(),
                createdAt: settledAt,
                description: `تسویه ${table.name} — سفارش #${order.orderNumber} (مازاد/موسیقی/سرویس)`,
                source: overtimeDiff > 0 ? 'table_overtime' : liveMusicDiff > 0 ? 'live_music' : 'sale',
                reference: order.orderNumber,
                createdBy: actorName,
                syncStatus: 'queued_offline',
                lines,
              },
              ...prev.journalEntries,
            ];
          }

          // Customer final receipt ticket
          const cashierStation = prev.stations.find((s) => s.role === 'cashier' && s.active) || prev.stations[0];
          if (cashierStation) {
            const items = order.items.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              modifiers: it.selectedModifiers.map((m) => m.optionName),
              note: it.note,
              unitPrice: it.unitPrice,
            }));
            if (input.overtimeFee > 0) {
              items.push({
                name: `هزینه مازاد اشغال میز (${input.overtimeMinutes} دقیقه)`,
                quantity: 1,
                modifiers: [],
                note: undefined,
                unitPrice: Math.round(input.overtimeFee),
              });
            }
            if (input.liveMusicFee > 0) {
              items.push({
                name: `${prev.settings.liveMusicSettings?.title || 'ورودی موسیقی زنده'} (${input.liveMusicGuests} نفر)`,
                quantity: Math.max(1, input.liveMusicGuests),
                modifiers: [],
                note: undefined,
                unitPrice: input.liveMusicGuests > 0 ? Math.round(input.liveMusicFee / input.liveMusicGuests) : Math.round(input.liveMusicFee),
              });
            }
            const receipt: PrintTicket = {
              id: makeId('tkt'),
              ticketCode: `S-${order.orderNumber}`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderType: 'dine_in',
              orderSource: order.source,
              tableName: table.name,
              customerName: order.customerName,
              stationId: cashierStation.id,
              stationName: cashierStation.name,
              isCustomerReceipt: true,
              createdAt: settledAt,
              status: 'printed',
              printCount: 1,
              items,
              subtotal: order.subtotal,
              discount: order.discount + order.loyaltyRedeemedAmount,
              serviceCharge: nextServiceCharge,
              tax: order.tax,
              total: nextTotal,
              paymentMethod: input.paymentMethod,
              note: input.note || `رسید تسویه نهایی ${table.name}`,
            };
            nextTickets = [receipt, ...prev.tickets];
          }
        }

        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === input.tableId
              ? {
                  ...t,
                  status: 'available' as const,
                  currentOrderId: undefined,
                  currentReservationId: undefined,
                  occupiedAt: undefined,
                }
              : t
          ),
          orders: nextOrders,
          journalEntries: nextJournalEntries,
          tickets: nextTickets,
        };
      });

      if (settledOrderRef) {
        const ref = settledOrderRef as { id: string; orderNumber: string; total: number; branchId?: string };
        enqueueSqlOperation({
          kind: 'table_settlement',
          docId: ref.id,
          docNumber: `#${ref.orderNumber}`,
          amount: ref.total,
          summary: `تسویه میز — سفارش #${ref.orderNumber}`,
          branchId: ref.branchId,
        });
      }
      notify('تسویه میز با محاسبه حق سرویس، موسیقی زنده و هزینه مازاد اشغال انجام شد.');
    },
    [enqueueSqlOperation, notify]
  );

  const updateTicketStatus = useCallback((ticketId: string, status: TicketStatus) => {
    setDb((prev) => {
      const target = prev.tickets.find((t) => t.id === ticketId);
      const nextTickets = prev.tickets.map((t) => (t.id === ticketId ? { ...t, status } : t));
      if (!target) return { ...prev, tickets: nextTickets };

      // Auto-sync parent order status when all kitchen tickets progress
      const siblings = nextTickets.filter((t) => t.orderId === target.orderId && !t.isCustomerReceipt);
      let nextOrderStatus: OrderStatus | undefined;
      if (siblings.length > 0) {
        if (siblings.every((s) => s.status === 'served')) nextOrderStatus = 'completed';
        else if (siblings.every((s) => s.status === 'ready' || s.status === 'served')) nextOrderStatus = 'ready';
        else if (siblings.some((s) => s.status === 'preparing')) nextOrderStatus = 'preparing';
      }

      return {
        ...prev,
        tickets: nextTickets,
        orders: nextOrderStatus
          ? prev.orders.map((o) => (o.id === target.orderId ? { ...o, status: nextOrderStatus! } : o))
          : prev.orders,
      };
    });
  }, []);

  const reprintTicket = useCallback(
    (ticketId: string) => {
      let updated: PrintTicket | undefined;
      setDb((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => {
          if (t.id !== ticketId) return t;
          updated = { ...t, printCount: t.printCount + 1, status: t.status === 'queued' ? 'printed' : t.status };
          return updated;
        }),
      }));
      if (updated) {
        setActivePrintTickets([updated]);
        notify(`فیش ${updated.ticketCode} برای چاپ مجدد آماده شد.`, 'info');
      }
    },
    [notify]
  );

  const sendTestPrint = useCallback(
    (stationId: string) => {
      const st = db.stations.find((s) => s.id === stationId);
      if (!st) return;
      const testTicket: PrintTicket = {
        id: makeId('tkt_test'),
        ticketCode: 'TEST-01',
        orderId: 'test',
        orderNumber: 'تست',
        orderType: 'dine_in',
        orderSource: 'pos',
        tableName: 'آزمایش چاپ',
        stationId: st.id,
        stationName: st.name,
        isCustomerReceipt: st.role === 'cashier',
        createdAt: new Date().toISOString(),
        status: 'printed',
        printCount: 1,
        items: [
          { name: 'آیتم آزمایشی فارسی ۱', quantity: 1, modifiers: ['تراز ستون و فونت وزیرمتن'], unitPrice: 100000 },
          { name: `ارتباط: ${st.connection.toUpperCase()} (${st.address})`, quantity: 1, modifiers: [] },
        ],
        total: 100000,
        note: `عرض کاغذ: ${st.paperWidth}`,
      };
      setActivePrintTickets([testTicket]);
      notify(`پیش‌نمایش چاپ تست برای «${st.name}» باز شد.`, 'info');
    },
    [db.stations, notify]
  );

  const upsertCategory = useCallback(
    (cat: Partial<MenuCategory> & { name: string }) => {
      setDb((prev) => {
        if (cat.id) {
          return {
            ...prev,
            categories: prev.categories.map((c) => (c.id === cat.id ? { ...c, ...cat } : c)),
          };
        }
        const newCat: MenuCategory = {
          id: makeId('cat'),
          name: cat.name,
          sortOrder: prev.categories.length + 1,
          defaultStationId: cat.defaultStationId || prev.stations[1]?.id || prev.stations[0]?.id || 'st_kitchen',
        };
        return { ...prev, categories: [...prev.categories, newCat] };
      });
      notify('دسته‌بندی منو ذخیره شد.');
    },
    [notify]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      setDb((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
      }));
      notify('دسته‌بندی حذف شد.', 'info');
    },
    [notify]
  );

  const upsertMenuItem = useCallback(
    (item: Omit<MenuItem, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (item.id) {
          return {
            ...prev,
            menuItems: prev.menuItems.map((m) => (m.id === item.id ? ({ ...item, id: item.id } as MenuItem) : m)),
          };
        }
        const created: MenuItem = { ...item, id: makeId('item') };
        return { ...prev, menuItems: [created, ...prev.menuItems] };
      });
      notify('آیتم منو و فرمول آن ذخیره شد.');
    },
    [notify]
  );

  const deleteMenuItem = useCallback(
    (itemId: string) => {
      setDb((prev) => ({
        ...prev,
        menuItems: prev.menuItems.filter((m) => m.id !== itemId),
      }));
      notify('آیتم از منو حذف شد.', 'info');
    },
    [notify]
  );

  const toggleMenuAvailability = useCallback((itemId: string) => {
    setDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) => (m.id === itemId ? { ...m, available: !m.available } : m)),
    }));
  }, []);

  const upsertIngredient = useCallback(
    (ing: Omit<Ingredient, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (ing.id) {
          return {
            ...prev,
            ingredients: prev.ingredients.map((i) => (i.id === ing.id ? ({ ...ing, id: ing.id } as Ingredient) : i)),
          };
        }
        const created: Ingredient = { ...ing, id: makeId('ing') };
        return { ...prev, ingredients: [created, ...prev.ingredients] };
      });
      notify('ماده اولیه ذخیره شد.');
    },
    [notify]
  );

  const deleteIngredient = useCallback(
    (ingredientId: string) => {
      setDb((prev) => ({
        ...prev,
        ingredients: prev.ingredients.filter((i) => i.id !== ingredientId),
      }));
      notify('ماده اولیه حذف شد.', 'info');
    },
    [notify]
  );

  const adjustStock = useCallback(
    (ingredientId: string, quantityChange: number, type: StockMovementType, reference: string, note?: string) => {
      if (!quantityChange) return;
      setDb((prev) => {
        const target = prev.ingredients.find((i) => i.id === ingredientId);
        if (!target) return prev;
        const mv: StockMovement = {
          id: makeId('mv'),
          createdAt: new Date().toISOString(),
          ingredientId: target.id,
          ingredientName: target.name,
          type,
          quantityChange,
          unit: target.unit,
          unitCost: target.unitCost,
          reference,
          note,
        };
        return {
          ...prev,
          ingredients: prev.ingredients.map((i) =>
            i.id === ingredientId ? { ...i, stock: Math.max(0, Number((i.stock + quantityChange).toFixed(2))) } : i
          ),
          stockMovements: [mv, ...prev.stockMovements],
        };
      });
      notify('موجودی انبار و کاردکس به‌روزرسانی شد.');
    },
    [notify]
  );

  const runProductionBatch = useCallback(
    (targetIngredientId: string, outputQuantity: number, operator: string, note?: string): boolean => {
      let ok = false;
      setDb((prev) => {
        const target = prev.ingredients.find((i) => i.id === targetIngredientId);
        if (!target || !target.productionRecipe?.length || !target.productionYield || outputQuantity <= 0) {
          return prev;
        }
        const factor = outputQuantity / target.productionYield;
        const createdAt = new Date().toISOString();
        const batchNum = 401 + prev.productionBatches.length;
        const batchCode = `PR-${batchNum}`;
        const ingMap = new Map(prev.ingredients.map((i) => [i.id, i]));

        const consumedLines: ProductionBatch['consumed'] = [];
        const newMovements: StockMovement[] = [];
        const deltaMap = new Map<string, number>();

        let totalMaterialCost = 0;
        for (const rec of target.productionRecipe) {
          const rawIng = ingMap.get(rec.ingredientId);
          if (!rawIng) continue;
          const reqQty = Number((rec.quantity * factor).toFixed(2));
          const cost = Math.round(reqQty * rawIng.unitCost);
          totalMaterialCost += cost;
          deltaMap.set(rawIng.id, (deltaMap.get(rawIng.id) || 0) - reqQty);
          consumedLines.push({
            ingredientId: rawIng.id,
            name: rawIng.name,
            quantity: reqQty,
            unit: rawIng.unit,
            cost,
          });
          newMovements.push({
            id: makeId('mv'),
            createdAt,
            ingredientId: rawIng.id,
            ingredientName: rawIng.name,
            type: 'production_out',
            quantityChange: -reqQty,
            unit: rawIng.unit,
            unitCost: rawIng.unitCost,
            reference: batchCode,
            note: `تولید ${outputQuantity} ${target.unit} ${target.name}`,
          });
        }

        const newUnitCost = Math.round(totalMaterialCost / outputQuantity);
        deltaMap.set(target.id, (deltaMap.get(target.id) || 0) + outputQuantity);
        newMovements.push({
          id: makeId('mv'),
          createdAt,
          ingredientId: target.id,
          ingredientName: target.name,
          type: 'production_in',
          quantityChange: outputQuantity,
          unit: target.unit,
          unitCost: newUnitCost,
          reference: batchCode,
          note: note || `تبدیل مواد اولیه توسط ${operator}`,
        });

        const batch: ProductionBatch = {
          id: makeId('pb'),
          batchCode,
          createdAt,
          targetIngredientId: target.id,
          targetName: target.name,
          outputQuantity,
          outputUnit: target.unit,
          totalMaterialCost,
          consumed: consumedLines,
          operator,
          note,
        };

        ok = true;
        return {
          ...prev,
          ingredients: prev.ingredients.map((i) => {
            const delta = deltaMap.get(i.id);
            if (!delta && i.id !== target.id) return i;
            return {
              ...i,
              stock: Math.max(0, Number((i.stock + (delta || 0)).toFixed(2))),
              unitCost: i.id === target.id && newUnitCost > 0 ? newUnitCost : i.unitCost,
            };
          }),
          stockMovements: [...newMovements, ...prev.stockMovements],
          productionBatches: [batch, ...prev.productionBatches],
        };
      });

      if (ok) notify('دستور تولید ثبت شد: مواد اولیه کسر و محصول نیمه‌آماده به انبار افزوده شد.');
      else notify('برای ثبت تولید، فرمولاسیون و ضریب خروجی باید تعریف شده باشد.', 'error');
      return ok;
    },
    [notify]
  );

  const upsertStation = useCallback(
    (station: Omit<PrintStation, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (station.id) {
          return {
            ...prev,
            stations: prev.stations.map((s) => (s.id === station.id ? ({ ...station, id: station.id } as PrintStation) : s)),
          };
        }
        return { ...prev, stations: [...prev.stations, { ...station, id: makeId('st') }] };
      });
      notify('ایستگاه چاپ ذخیره شد.');
    },
    [notify]
  );

  const deleteStation = useCallback(
    (stationId: string) => {
      setDb((prev) => ({
        ...prev,
        stations: prev.stations.filter((s) => s.id !== stationId),
      }));
      notify('ایستگاه چاپ حذف شد.', 'info');
    },
    [notify]
  );

  const upsertCustomer: RestaurantContextValue['upsertCustomer'] = useCallback(
    (cust) => {
      let saved!: Customer;
      setDb((prev) => {
        if (cust.id) {
          const existing = prev.customers.find((c) => c.id === cust.id);
          if (existing) {
            const spent = cust.totalSpent ?? existing.totalSpent;
            saved = {
              ...existing,
              ...cust,
              totalSpent: spent,
              tier: resolveLoyaltyTier(spent),
            };
            return {
              ...prev,
              customers: prev.customers.map((c) => (c.id === cust.id ? saved : c)),
            };
          }
        }
        const spent = cust.totalSpent ?? 0;
        saved = {
          id: makeId('cus'),
          name: cust.name,
          phone: cust.phone,
          birthday: cust.birthday,
          favoriteItem: cust.favoriteItem,
          notes: cust.notes,
          points: cust.points ?? 0,
          totalSpent: spent,
          visitCount: cust.visitCount ?? 0,
          tier: resolveLoyaltyTier(spent),
          createdAt: new Date().toISOString(),
        };
        return { ...prev, customers: [saved, ...prev.customers] };
      });
      notify('اطلاعات مشتری ذخیره شد.');
      return saved;
    },
    [notify]
  );

  const adjustCustomerPoints = useCallback(
    (customerId: string, delta: number, reason?: string) => {
      setDb((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId ? { ...c, points: Math.max(0, c.points + delta) } : c
        ),
      }));
      notify(reason || `امتیاز مشتری ${delta >= 0 ? 'افزایش' : 'کسر'} یافت.`);
    },
    [notify]
  );

  const logCampaign = useCallback(
    (title: string, segment: string, recipientCount: number, message: string) => {
      const log: CampaignLog = {
        id: makeId('cmp'),
        createdAt: new Date().toISOString(),
        title,
        segment,
        recipientCount,
        message,
      };
      setDb((prev) => ({ ...prev, campaigns: [log, ...prev.campaigns] }));
      notify('پیام کمپین آماده و در تاریخچه ارتباط با مشتری ثبت شد.');
    },
    [notify]
  );

  const upsertTable = useCallback(
    (table: Omit<DiningTable, 'id' | 'status'> & Partial<Pick<DiningTable, 'id' | 'status'>>) => {
      setDb((prev) => {
        if (table.id) {
          return {
            ...prev,
            tables: prev.tables.map((t) => (t.id === table.id ? { ...t, ...table } : t)),
          };
        }
        return {
          ...prev,
          tables: [...prev.tables, { ...table, id: makeId('tbl'), status: table.status || 'available' }],
        };
      });
      notify('میز سالن ذخیره شد.');
    },
    [notify]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      setDb((prev) => ({
        ...prev,
        tables: prev.tables.filter((t) => t.id !== tableId),
      }));
      notify('میز حذف شد.', 'info');
    },
    [notify]
  );

  const upsertReservation: RestaurantContextValue['upsertReservation'] = useCallback(
    (res) => {
      let saved!: Reservation;
      setDb((prev) => {
        const table = prev.tables.find((t) => t.id === res.tableId);
        const tableName = table?.name || 'میز نامشخص';
        if (res.id) {
          const existing = prev.reservations.find((r) => r.id === res.id);
          if (existing) {
            saved = { ...existing, ...res, tableName };
            const tables = prev.tables.map((t) => {
              if (t.id === existing.tableId && t.id !== res.tableId && t.currentReservationId === res.id) {
                return { ...t, status: 'available' as const, currentReservationId: undefined };
              }
              if (t.id === res.tableId && (res.status === 'confirmed' || res.status === 'pending')) {
                return { ...t, status: 'reserved' as const, currentReservationId: res.id };
              }
              return t;
            });
            return {
              ...prev,
              reservations: prev.reservations.map((r) => (r.id === res.id ? saved : r)),
              tables,
            };
          }
        }
        const codeNum = 301 + prev.reservations.length;
        saved = {
          ...res,
          id: makeId('res'),
          code: `R-${codeNum}`,
          tableName,
          createdAt: new Date().toISOString(),
        };
        const tables =
          res.status === 'confirmed' || res.status === 'pending'
            ? prev.tables.map((t) =>
                t.id === res.tableId && t.status === 'available'
                  ? { ...t, status: 'reserved' as const, currentReservationId: saved.id }
                  : t
              )
            : prev.tables;
        return {
          ...prev,
          reservations: [saved, ...prev.reservations],
          tables,
        };
      });
      notify('رزرو میز ثبت شد.');
      return saved;
    },
    [notify]
  );

  const updateReservationStatus = useCallback(
    (reservationId: string, status: ReservationStatus) => {
      setDb((prev) => {
        const res = prev.reservations.find((r) => r.id === reservationId);
        if (!res) return prev;
        const tables = prev.tables.map((t) => {
          if (t.id !== res.tableId) return t;
          if (status === 'cancelled' || status === 'no_show') {
            return t.currentReservationId === reservationId
              ? { ...t, status: 'available' as const, currentReservationId: undefined, occupiedAt: undefined }
              : t;
          }
          if (status === 'seated') {
            return {
              ...t,
              status: 'occupied' as const,
              currentReservationId: reservationId,
              occupiedAt: t.occupiedAt || new Date().toISOString(),
            };
          }
          if (status === 'confirmed' || status === 'pending') {
            return t.status === 'available'
              ? { ...t, status: 'reserved' as const, currentReservationId: reservationId }
              : t;
          }
          return t;
        });
        return {
          ...prev,
          reservations: prev.reservations.map((r) => (r.id === reservationId ? { ...r, status } : r)),
          tables,
        };
      });
      notify('وضعیت رزرو به‌روزرسانی شد.');
    },
    [notify]
  );

  const seatReservationToTable = useCallback(
    (reservationId: string): string | undefined => {
      const res = db.reservations.find((r) => r.id === reservationId);
      if (!res) return undefined;
      updateReservationStatus(reservationId, 'seated');
      return res.tableId;
    },
    [db.reservations, updateReservationStatus]
  );

  const updateSettings = useCallback(
    (patch: Partial<RestaurantSettings>) => {
      setDb((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
      notify('تنظیمات رستوران ذخیره شد.');
    },
    [notify]
  );

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(db, null, 2);
  }, [db]);

  const importBackupJson = useCallback(
    (jsonText: string): boolean => {
      try {
        const raw = JSON.parse(jsonText) as Record<string, unknown>;
        const candidate =
          raw && raw.backupFormat === 'mizban_verified_backup_v1' && raw.data && typeof raw.data === 'object'
            ? (raw.data as Partial<RestaurantDatabase>)
            : (raw as Partial<RestaurantDatabase>);
        if (!candidate || !Array.isArray(candidate.menuItems) || !Array.isArray(candidate.ingredients)) {
          notify('ساختار فایل پشتیبان معتبر نیست.', 'error');
          return false;
        }
        const merged = mergeDatabaseNonDestructive(candidate, createSeedDatabase());
        setDb(merged);
        notify('پشتیبان اطلاعات بدون حذف فیلدهای جدید با موفقیت بازیابی شد.');
        return true;
      } catch {
        notify('خواندن فایل JSON ناموفق بود.', 'error');
        return false;
      }
    },
    [notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createSeedDatabase();
    setDb(fresh);
    notify('داده‌های نمونه اولیه بازنشانی شد.', 'info');
  }, [notify]);

  const applyTestBotMutation = useCallback(
    (updater: (prev: RestaurantDatabase) => RestaurantDatabase) => {
      setDb((prev) => updater(prev));
    },
    []
  );

  const cleanupTestBotRecords = useCallback((runId?: string): number => {
    const prefix = runId && /^tb_[a-z0-9]+$/i.test(runId) ? `${runId}_` : 'tb_';
    let removed = 0;

    setDb((prev) => {
      const keep = <T extends { id: string }>(arr: T[]): T[] => {
        const next = arr.filter((item) => !item.id.startsWith(prefix));
        removed += arr.length - next.length;
        return next;
      };
      return {
        ...prev,
        orders: keep(prev.orders),
        journalEntries: keep(prev.journalEntries),
        warehouseDocs: keep(prev.warehouseDocs),
        purchaseOrders: keep(prev.purchaseOrders),
        treasuryVouchers: keep(prev.treasuryVouchers),
        taxInvoices: keep(prev.taxInvoices),
        returns: keep(prev.returns),
        courierSettlements: keep(prev.courierSettlements),
        tickets: keep(prev.tickets),
      };
    });

    setSyncQueue((prev) =>
      prev.filter(
        (q) => !q.docId.startsWith(prefix) && !q.clientOpId.startsWith(runId ? `testbot_${runId}_` : 'testbot_')
      )
    );

    return removed;
  }, []);

  const addAccount = useCallback(
    (account: Omit<Account, 'isSystem'>) => {
      setDb((prev) => {
        if (prev.accounts.some((a) => a.code === account.code)) {
          return prev;
        }
        return {
          ...prev,
          accounts: [...prev.accounts, { ...account, active: account.active ?? true, isSystem: false }].sort((a, b) =>
            a.code.localeCompare(b.code)
          ),
        };
      });
      notify('حساب جدید به کدینگ حسابداری افزوده شد.');
    },
    [notify]
  );

  const updateAccount = useCallback(
    (originalCode: string, patch: Partial<Account>): boolean => {
      const nextCode = (patch.code ?? originalCode).trim();
      if (!nextCode) {
        notify('کد حساب نمی‌تواند خالی باشد.', 'error');
        return false;
      }
      if (nextCode !== originalCode && db.accounts.some((a) => a.code === nextCode)) {
        notify('این کد حساب قبلاً ثبت شده است.', 'error');
        return false;
      }
      setDb((prev) => ({
        ...prev,
        accounts: prev.accounts
          .map((a) => (a.code === originalCode ? { ...a, ...patch, code: nextCode } : a))
          .sort((a, b) => a.code.localeCompare(b.code)),
        journalEntries:
          nextCode !== originalCode
            ? prev.journalEntries.map((je) => ({
                ...je,
                lines: je.lines.map((l) =>
                  l.accountCode === originalCode
                    ? { ...l, accountCode: nextCode, accountName: patch.name || l.accountName }
                    : l
                ),
              }))
            : patch.name
              ? prev.journalEntries.map((je) => ({
                  ...je,
                  lines: je.lines.map((l) =>
                    l.accountCode === originalCode ? { ...l, accountName: patch.name! } : l
                  ),
                }))
              : prev.journalEntries,
      }));
      notify('اطلاعات حساب در کدینگ به‌روزرسانی شد.');
      return true;
    },
    [db.accounts, notify]
  );

  const deleteAccount = useCallback(
    (code: string): boolean => {
      const target = db.accounts.find((a) => a.code === code);
      if (!target) return false;
      if (target.isSystem) {
        notify('حساب‌های پایه‌ای سیستمی قابل حذف نیستند.', 'warning');
        return false;
      }
      const usedInJe = db.journalEntries.some((je) => je.lines.some((l) => l.accountCode === code));
      if (usedInJe) {
        notify('این حساب دارای گردش سند است و قابل حذف نیست.', 'error');
        return false;
      }
      const hasChild = db.accounts.some((a) => a.parentCode === code);
      if (hasChild) {
        notify('ابتدا زیرمجموعه‌های این حساب را حذف یا منتقل کنید.', 'error');
        return false;
      }
      setDb((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.code !== code) }));
      notify('حساب از کدینگ حذف شد.', 'info');
      return true;
    },
    [db.accounts, db.journalEntries, notify]
  );

  const addJournalEntry: RestaurantContextValue['addJournalEntry'] = useCallback(
    (entry) => {
      const totalDebit = entry.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const totalCredit = entry.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
      if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 1) {
        notify('سند نامتوازن است! جمع بدهکار و بستانکار باید دقیقاً برابر باشد.', 'error');
        return false;
      }
      let createdMeta: { id: string; entryNumber: string; totalDebit: number; description: string; branchId?: string } | null = null;
      setDb((prev) => {
        const nextNum =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const jeId = makeId('je');
        const created: JournalEntry = {
          id: jeId,
          entryNumber: String(nextNum),
          date: entry.date,
          createdAt: new Date().toISOString(),
          description: entry.description,
          source: entry.source,
          reference: entry.reference,
          branchId: entry.branchId || prev.branches[0]?.id,
          lines: entry.lines.filter((l) => l.debit > 0 || l.credit > 0),
          createdBy: prev.settings.operatorName,
          syncStatus: 'queued_offline',
        };
        createdMeta = {
          id: jeId,
          entryNumber: created.entryNumber,
          totalDebit,
          description: created.description,
          branchId: created.branchId,
        };
        return { ...prev, journalEntries: [created, ...prev.journalEntries] };
      });
      if (createdMeta) {
        const m = createdMeta as { id: string; entryNumber: string; totalDebit: number; description: string; branchId?: string };
        enqueueSqlOperation({
          kind: 'journal_entry',
          docId: m.id,
          docNumber: `JE-${m.entryNumber}`,
          amount: m.totalDebit,
          summary: m.description,
          branchId: m.branchId,
        });
      }
      notify('سند حسابداری دوطرفه با موفقیت ثبت شد.');
      return true;
    },
    [enqueueSqlOperation, notify]
  );

  const updateJournalEntry = useCallback(
    (
      entryId: string,
      patch: { date: string; description: string; reference?: string; branchId?: string; lines: JournalLine[] }
    ): boolean => {
      const totalDebit = patch.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const totalCredit = patch.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
      if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 1) {
        notify('سند ویرایش‌شده نامتوازن است! جمع بدهکار و بستانکار باید برابر باشد.', 'error');
        return false;
      }
      setDb((prev) => ({
        ...prev,
        journalEntries: prev.journalEntries.map((je) =>
          je.id === entryId
            ? {
                ...je,
                date: patch.date,
                description: patch.description,
                reference: patch.reference,
                branchId: patch.branchId ?? je.branchId,
                lines: patch.lines.filter((l) => l.debit > 0 || l.credit > 0),
              }
            : je
        ),
        auditLogs: [
          {
            id: makeId('aud'),
            createdAt: new Date().toISOString(),
            actorName: prev.settings.operatorName,
            actorRole: prev.users.find((u) => u.id === prev.activeUserId)?.role || 'accountant',
            action: 'ویرایش سند حسابداری',
            entity: entryId,
            details: patch.description,
          },
          ...prev.auditLogs,
        ],
      }));
      notify('سند حسابداری با موفقیت ویرایش شد.');
      return true;
    },
    [notify]
  );

  const deleteJournalEntry = useCallback(
    (entryId: string) => {
      if (isDocDeleteLocked(entryId)) {
        notify('این سند هنوز شماره دائم از سرور SQL دریافت نکرده و حذف آن قفل است.', 'warning');
        return;
      }
      setDb((prev) => {
        const target = prev.journalEntries.find((j) => j.id === entryId);
        if (target?.syncStatus === 'queued_offline' || target?.syncStatus === 'sending' || target?.syncStatus === 'failed') {
          return prev;
        }
        return {
          ...prev,
          journalEntries: prev.journalEntries.filter((j) => j.id !== entryId),
          auditLogs: [
            {
              id: makeId('aud'),
              createdAt: new Date().toISOString(),
              actorName: prev.settings.operatorName,
              actorRole: prev.users.find((u) => u.id === prev.activeUserId)?.role || 'admin',
              action: 'حذف سند حسابداری',
              entity: target ? `سند #${target.entryNumber}` : entryId,
              details: target?.description || '',
            },
            ...prev.auditLogs,
          ],
        };
      });
      notify('سند حسابداری حذف شد.', 'info');
    },
    [isDocDeleteLocked, notify]
  );

  const updateTaxInvoiceStatus = useCallback(
    (invoiceId: string, status: TaxInvoiceStatus) => {
      setDb((prev) => ({
        ...prev,
        taxInvoices: prev.taxInvoices.map((inv) => (inv.id === invoiceId ? { ...inv, status } : inv)),
      }));
      notify('وضعیت صورتحساب مالیاتی به‌روزرسانی شد.');
    },
    [notify]
  );

  const addTaxPurchase = useCallback(
    (purchase: Omit<TaxPurchase, 'id' | 'createdAt' | 'totalAmount'>) => {
      const totalAmount = purchase.taxableAmount + purchase.vatAmount;
      setDb((prev) => {
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const created: TaxPurchase = {
          ...purchase,
          id: makeId('tp'),
          totalAmount,
          createdAt: new Date().toISOString(),
        };
        // Also post balanced Journal Entry for VAT purchase credit
        const nextNum =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const jeLines: JournalLine[] = [
          {
            accountCode: '103',
            accountName: accMap.get('103') || 'موجودی انبار مواد اولیه',
            debit: purchase.taxableAmount,
            credit: 0,
          },
        ];
        if (purchase.vatAmount > 0) {
          jeLines.push({
            accountCode: '202',
            accountName: accMap.get('202') || 'مالیات بر ارزش افزوده پرداختنی',
            debit: purchase.vatAmount,
            credit: 0,
            description: 'اعتبار مالیاتی خرید (کاهنده بدهی مالیات)',
          });
        }
        jeLines.push({
          accountCode: purchase.paidAccountCode,
          accountName: accMap.get(purchase.paidAccountCode) || 'بانک و کارتخوان پوز',
          debit: 0,
          credit: totalAmount,
        });
        const je: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextNum),
          date: purchase.date,
          createdAt: created.createdAt,
          description: `خرید مشمول مالیات از ${purchase.supplierName} (${purchase.invoiceNumber})`,
          source: 'purchase',
          reference: purchase.invoiceNumber,
          createdBy: prev.settings.operatorName,
          lines: jeLines,
        };
        return {
          ...prev,
          taxPurchases: [created, ...prev.taxPurchases],
          journalEntries: [je, ...prev.journalEntries],
        };
      });
      notify('فاکتور خرید مشمول ارزش افزوده ثبت و سند حسابداری آن صادر شد.');
    },
    [notify]
  );

  const addWaiter = useCallback(
    (waiter: Omit<WaiterProfile, 'id'>) => {
      setDb((prev) => ({
        ...prev,
        waiters: [...prev.waiters, { ...waiter, id: makeId('wt') }],
      }));
      notify('سفارش‌گیر / سالن‌دار جدید ثبت شد.');
    },
    [notify]
  );

  const deleteWaiter = useCallback(
    (waiterId: string) => {
      setDb((prev) => ({
        ...prev,
        waiters: prev.waiters.filter((w) => w.id !== waiterId),
      }));
      notify('سفارش‌گیر حذف شد.', 'info');
    },
    [notify]
  );

  const upsertBranch = useCallback(
    (branch: Omit<Branch, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (branch.id) {
          return {
            ...prev,
            branches: prev.branches.map((b) => (b.id === branch.id ? ({ ...branch, id: branch.id } as Branch) : b)),
          };
        }
        return { ...prev, branches: [...prev.branches, { ...branch, id: makeId('br') }] };
      });
      notify('اطلاعات شعبه ذخیره شد.');
    },
    [notify]
  );

  const upsertWarehouse = useCallback(
    (wh: Omit<Warehouse, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (wh.id) {
          return {
            ...prev,
            warehouses: prev.warehouses.map((w) => (w.id === wh.id ? ({ ...wh, id: wh.id } as Warehouse) : w)),
          };
        }
        return { ...prev, warehouses: [...prev.warehouses, { ...wh, id: makeId('wh') }] };
      });
      notify('اطلاعات انبار ذخیره شد.');
    },
    [notify]
  );

  const upsertCorporateClient = useCallback(
    (client: Omit<CorporateClient, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (client.id) {
          return {
            ...prev,
            corporateClients: prev.corporateClients.map((c) =>
              c.id === client.id ? ({ ...client, id: client.id } as CorporateClient) : c
            ),
          };
        }
        return { ...prev, corporateClients: [{ ...client, id: makeId('corp') }, ...prev.corporateClients] };
      });
      notify('قرارداد سازمان / شرکت ذخیره شد.');
    },
    [notify]
  );

  const upsertMealPlan = useCallback(
    (plan: Omit<MealPlanSlot, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (plan.id) {
          return {
            ...prev,
            mealPlans: prev.mealPlans.map((m) => (m.id === plan.id ? ({ ...plan, id: plan.id } as MealPlanSlot) : m)),
          };
        }
        return { ...prev, mealPlans: [{ ...plan, id: makeId('mp') }, ...prev.mealPlans] };
      });
      notify('وعده برنامه غذایی سازمانی ذخیره شد.');
    },
    [notify]
  );

  const deleteMealPlan = useCallback(
    (planId: string) => {
      setDb((prev) => ({
        ...prev,
        mealPlans: prev.mealPlans.filter((m) => m.id !== planId),
      }));
      notify('وعده غذایی از برنامه حذف شد.', 'info');
    },
    [notify]
  );

  const updateMealPlanStatus = useCallback(
    (planId: string, status: MealPlanStatus) => {
      setDb((prev) => {
        const plan = prev.mealPlans.find((m) => m.id === planId);
        if (!plan) return prev;
        const alreadyDelivered = plan.status === 'delivered';
        const nowIso = new Date().toISOString();

        const updatedPlans = prev.mealPlans.map((m) =>
          m.id === planId
            ? {
                ...m,
                status,
                announcedAt: status === 'announced' ? nowIso : m.announcedAt,
              }
            : m
        );

        // When marked delivered for the first time, auto-deduct BOM, post accounting, and issue Tax Invoice!
        if (status === 'delivered' && !alreadyDelivered) {
          const count = plan.confirmedCount > 0 ? plan.confirmedCount : plan.plannedCount;
          const menuItem = prev.menuItems.find((m) => m.id === plan.menuItemId);
          const subtotal = count * plan.unitPrice;
          const vatAmount = Math.round((subtotal * prev.settings.taxPercent) / 100);
          const totalAmount = subtotal + vatAmount;
          const unitCost = menuItem ? calculateRecipeCost(menuItem.recipe, prev.ingredients) : 0;
          const totalCost = Math.round(unitCost * count);

          // Deduct raw ingredients
          const deltaMap = new Map<string, number>();
          if (menuItem) {
            for (const r of menuItem.recipe) {
              deltaMap.set(r.ingredientId, (deltaMap.get(r.ingredientId) || 0) + r.quantity * count);
            }
          }
          const newMovements: StockMovement[] = [];
          const ingredients = prev.ingredients.map((ing) => {
            const qty = deltaMap.get(ing.id);
            if (!qty) return ing;
            newMovements.push({
              id: makeId('mv'),
              createdAt: nowIso,
              ingredientId: ing.id,
              ingredientName: ing.name,
              type: 'sale_deduction',
              quantityChange: -Number(qty.toFixed(2)),
              unit: ing.unit,
              unitCost: ing.unitCost,
              reference: `کترینگ ${plan.corporateClientName}`,
              note: `تحویل ${count} پرس ${plan.menuItemName}`,
            });
            return { ...ing, stock: Math.max(0, Number((ing.stock - qty).toFixed(2))) };
          });

          const nextJeSeq =
            prev.journalEntries.reduce((max, e) => {
              const n = parseInt(e.entryNumber, 10);
              return Number.isFinite(n) && n > max ? n : max;
            }, 0) + 1;
          const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));

          const newEntries: JournalEntry[] = [
            {
              id: makeId('je'),
              entryNumber: String(nextJeSeq),
              date: todayIsoDate(),
              createdAt: nowIso,
              description: `فروش سازمانی ${plan.corporateClientName} (${count} پرس ${plan.menuItemName})`,
              source: 'sale',
              reference: `CORP-${plan.id.slice(-4).toUpperCase()}`,
              createdBy: 'سیستم خودکار',
              lines: [
                { accountCode: '104', accountName: accMap.get('104') || 'حساب‌های دریافتنی مشتریان', debit: totalAmount, credit: 0 },
                { accountCode: '401', accountName: accMap.get('401') || 'فروش غذا و نوشیدنی', debit: 0, credit: subtotal },
                { accountCode: '202', accountName: accMap.get('202') || 'مالیات بر ارزش افزوده پرداختنی', debit: 0, credit: vatAmount },
              ],
            },
          ];
          if (totalCost > 0) {
            newEntries.unshift({
              id: makeId('je'),
              entryNumber: String(nextJeSeq + 1),
              date: todayIsoDate(),
              createdAt: nowIso,
              description: `بهای تمام‌شده کترینگ سازمانی ${plan.corporateClientName}`,
              source: 'cogs',
              reference: `CORP-${plan.id.slice(-4).toUpperCase()}`,
              createdBy: 'سیستم خودکار',
              lines: [
                { accountCode: '501', accountName: accMap.get('501') || 'بهای تمام‌شده کالای فروش‌رفته', debit: totalCost, credit: 0 },
                { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار مواد اولیه', debit: 0, credit: totalCost },
              ],
            });
          }

          const client = prev.corporateClients.find((c) => c.id === plan.corporateClientId);
          const serialNum = 2000 + prev.taxInvoices.length + 1;
          const taxInv: TaxInvoice = {
            id: makeId('tx'),
            taxId: generateTaxId(prev.settings.taxProfile?.fiscalMemoryId || 'A48M92', serialNum),
            invoiceSerial: String(serialNum),
            date: todayIsoDate(),
            createdAt: nowIso,
            pattern: 'type_1',
            buyerName: plan.corporateClientName,
            buyerEconomicCode: client?.economicCode,
            subtotal,
            discount: 0,
            taxableAmount: subtotal,
            vatRate: prev.settings.taxPercent,
            vatAmount,
            municipalRate: 0,
            municipalAmount: 0,
            serviceCharge: 0,
            totalAmount,
            status: 'draft',
          };

          return {
            ...prev,
            mealPlans: updatedPlans,
            ingredients,
            stockMovements: [...newMovements, ...prev.stockMovements],
            journalEntries: [...newEntries, ...prev.journalEntries],
            taxInvoices: [taxInv, ...prev.taxInvoices],
          };
        }

        return { ...prev, mealPlans: updatedPlans };
      });
      notify(
        status === 'delivered'
          ? 'برنامه غذایی تحویل شد: مواد اولیه کسر و سند مالی و فاکتور مالیاتی نوع ۱ صادر گردید.'
          : 'وضعیت برنامه غذایی سازمانی به‌روزرسانی شد.'
      );
    },
    [notify]
  );

  const createWarehouseDocument: RestaurantContextValue['createWarehouseDocument'] = useCallback(
    (input) => {
      if (!input.lines.length) return;
      let wdMeta: { id: string; docNumber: string; totalValue: number; reason: string; branchId: string } | null = null;
      setDb((prev) => {
        const nowIso = new Date().toISOString();
        const totalValue = input.lines.reduce((s, l) => s + l.totalCost, 0);
        const prefix =
          input.type === 'receipt'
            ? 'RCV'
            : input.type === 'issue'
              ? 'ISS'
              : input.type === 'transfer'
                ? 'TRN'
                : 'WST';
        const docNumber = `${prefix}-${201 + prev.warehouseDocs.length}`;
        const docId = makeId('wd');
        const doc: WarehouseDocument = {
          id: docId,
          docNumber,
          date: todayIsoDate(),
          createdAt: nowIso,
          type: input.type,
          branchId: input.branchId,
          warehouseId: input.warehouseId,
          targetWarehouseId: input.targetWarehouseId,
          supplierName: input.supplierName,
          reason: input.reason,
          lines: input.lines,
          totalValue,
          operator: prev.settings.operatorName,
          note: input.note,
          syncStatus: 'queued_offline',
        };
        wdMeta = { id: docId, docNumber, totalValue, reason: input.reason, branchId: input.branchId };

        const deltaMap = new Map<string, number>();
        const newMovements: StockMovement[] = [];
        for (const l of input.lines) {
          if (input.type === 'transfer') {
            newMovements.push({
              id: makeId('mv'),
              createdAt: nowIso,
              ingredientId: l.ingredientId,
              ingredientName: l.ingredientName,
              type: 'adjustment',
              quantityChange: 0,
              unit: l.unit,
              unitCost: l.unitCost,
              reference: docNumber,
              note: `انتقال بین انبارها (${l.quantity} ${l.unit})`,
            });
          } else {
            const sign = input.type === 'receipt' ? 1 : -1;
            const delta = sign * l.quantity;
            deltaMap.set(l.ingredientId, (deltaMap.get(l.ingredientId) || 0) + delta);
            newMovements.push({
              id: makeId('mv'),
              createdAt: nowIso,
              ingredientId: l.ingredientId,
              ingredientName: l.ingredientName,
              type: input.type === 'receipt' ? 'purchase' : input.type === 'waste' ? 'waste' : 'adjustment',
              quantityChange: delta,
              unit: l.unit,
              unitCost: l.unitCost,
              reference: docNumber,
              note: input.reason,
            });
          }
        }

        const ingredients = prev.ingredients.map((i) => {
          const d = deltaMap.get(i.id);
          if (!d) return i;
          return { ...i, stock: Math.max(0, Number((i.stock + d).toFixed(2))) };
        });

        // Auto-post balanced accounting entry for receipt / waste / issue
        let journalEntries = prev.journalEntries;
        if (input.type !== 'transfer' && totalValue > 0) {
          const nextJeSeq =
            prev.journalEntries.reduce((max, e) => {
              const n = parseInt(e.entryNumber, 10);
              return Number.isFinite(n) && n > max ? n : max;
            }, 0) + 1;
          const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
          let lines: JournalLine[] = [];
          let source: JournalEntrySource = 'manual';
          if (input.type === 'receipt') {
            source = 'purchase';
            lines = [
              { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار', debit: totalValue, credit: 0 },
              { accountCode: '201', accountName: accMap.get('201') || 'حساب پرداختنی تأمین‌کنندگان', debit: 0, credit: totalValue },
            ];
          } else if (input.type === 'waste') {
            source = 'waste';
            lines = [
              { accountCode: '505', accountName: accMap.get('505') || 'ضایعات و کسری انبار', debit: totalValue, credit: 0 },
              { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار', debit: 0, credit: totalValue },
            ];
          } else if (input.type === 'issue') {
            source = 'cogs';
            lines = [
              { accountCode: '501', accountName: accMap.get('501') || 'بهای تمام‌شده', debit: totalValue, credit: 0 },
              { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار', debit: 0, credit: totalValue },
            ];
          }
          journalEntries = [
            {
              id: makeId('je'),
              entryNumber: String(nextJeSeq),
              date: todayIsoDate(),
              createdAt: nowIso,
              description: `${input.type === 'receipt' ? 'رسید انبار' : input.type === 'waste' ? 'ضایعات انبار' : 'حواله مصرفی'} ${docNumber} — ${input.reason}`,
              source,
              reference: docNumber,
              createdBy: prev.settings.operatorName,
              lines,
            },
            ...prev.journalEntries,
          ];
        }

        return {
          ...prev,
          warehouseDocs: [doc, ...prev.warehouseDocs],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          journalEntries,
        };
      });
      if (wdMeta) {
        const m = wdMeta as { id: string; docNumber: string; totalValue: number; reason: string; branchId: string };
        enqueueSqlOperation({
          kind: 'warehouse_doc',
          docId: m.id,
          docNumber: m.docNumber,
          amount: m.totalValue,
          summary: `سند انبار ${m.docNumber} — ${m.reason}`,
          branchId: m.branchId,
        });
      }
      notify('سند انبار ثبت شد و موجودی و اسناد حسابداری خودکار به‌روزرسانی گردید.');
    },
    [enqueueSqlOperation, notify]
  );

  const createPurchaseOrder: RestaurantContextValue['createPurchaseOrder'] = useCallback(
    (input) => {
      if (!input.lines.length) return;
      let poMeta: { id: string; poNumber: string; totalAmount: number; supplierName: string; branchId: string } | null = null;
      setDb((prev) => {
        const subtotal = input.lines.reduce((s, l) => s + l.totalCost, 0);
        const vatAmount = input.includeVat ? Math.round((subtotal * prev.settings.taxPercent) / 100) : 0;
        const poId = makeId('po');
        const po: PurchaseOrder = {
          id: poId,
          poNumber: `PO-${8821 + prev.purchaseOrders.length}`,
          date: todayIsoDate(),
          createdAt: new Date().toISOString(),
          supplierName: input.supplierName,
          supplierEconomicCode: input.supplierEconomicCode,
          branchId: input.branchId,
          warehouseId: input.warehouseId,
          status: 'ordered',
          paymentAccountCode: input.paymentAccountCode,
          includeVat: input.includeVat,
          lines: input.lines,
          subtotal,
          vatAmount,
          totalAmount: subtotal + vatAmount,
          note: input.note,
          syncStatus: 'queued_offline',
        };
        poMeta = { id: poId, poNumber: po.poNumber, totalAmount: po.totalAmount, supplierName: po.supplierName, branchId: po.branchId };
        return { ...prev, purchaseOrders: [po, ...prev.purchaseOrders] };
      });
      if (poMeta) {
        const m = poMeta as { id: string; poNumber: string; totalAmount: number; supplierName: string; branchId: string };
        enqueueSqlOperation({
          kind: 'purchase_order',
          docId: m.id,
          docNumber: m.poNumber,
          amount: m.totalAmount,
          summary: `فاکتور خرید ${m.poNumber} از ${m.supplierName}`,
          branchId: m.branchId,
        });
      }
      notify('سفارش خرید کالا ثبت شد.');
    },
    [enqueueSqlOperation, notify]
  );

  const receivePurchaseOrder = useCallback(
    (poId: string) => {
      setDb((prev) => {
        const po = prev.purchaseOrders.find((p) => p.id === poId);
        if (!po || po.status !== 'ordered') return prev;
        const nowIso = new Date().toISOString();
        const rcvNum = `RCV-${201 + prev.warehouseDocs.length}`;

        const deltaMap = new Map<string, { qty: number; cost: number }>();
        const newMovements: StockMovement[] = [];
        for (const l of po.lines) {
          deltaMap.set(l.ingredientId, { qty: l.quantity, cost: l.unitCost });
          newMovements.push({
            id: makeId('mv'),
            createdAt: nowIso,
            ingredientId: l.ingredientId,
            ingredientName: l.ingredientName,
            type: 'purchase',
            quantityChange: l.quantity,
            unit: l.unit,
            unitCost: l.unitCost,
            reference: po.poNumber,
            note: `رسید خرید از ${po.supplierName}`,
          });
        }

        const ingredients = prev.ingredients.map((i) => {
          const hit = deltaMap.get(i.id);
          if (!hit) return i;
          return {
            ...i,
            stock: Number((i.stock + hit.qty).toFixed(2)),
            unitCost: hit.cost > 0 ? hit.cost : i.unitCost,
          };
        });

        const doc: WarehouseDocument = {
          id: makeId('wd'),
          docNumber: rcvNum,
          date: todayIsoDate(),
          createdAt: nowIso,
          type: 'receipt',
          branchId: po.branchId,
          warehouseId: po.warehouseId,
          supplierName: po.supplierName,
          reason: `رسید سفارش خرید ${po.poNumber}`,
          lines: po.lines,
          totalValue: po.subtotal,
          operator: prev.settings.operatorName,
        };

        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const nextJeSeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const jeLines: JournalLine[] = [
          { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار', debit: po.subtotal, credit: 0 },
        ];
        if (po.vatAmount > 0) {
          jeLines.push({
            accountCode: '202',
            accountName: accMap.get('202') || 'مالیات بر ارزش افزوده پرداختنی',
            debit: po.vatAmount,
            credit: 0,
            description: 'اعتبار مالیاتی خرید',
          });
        }
        jeLines.push({
          accountCode: po.paymentAccountCode,
          accountName: accMap.get(po.paymentAccountCode) || 'حساب‌های پرداختنی',
          debit: 0,
          credit: po.totalAmount,
        });

        const je: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextJeSeq),
          date: todayIsoDate(),
          createdAt: nowIso,
          description: `رسید و فاکتور خرید ${po.poNumber} از ${po.supplierName}`,
          source: 'purchase',
          reference: po.poNumber,
          createdBy: prev.settings.operatorName,
          lines: jeLines,
        };

        const taxPurchases =
          po.vatAmount > 0
            ? [
                {
                  id: makeId('tp'),
                  invoiceNumber: po.poNumber,
                  date: todayIsoDate(),
                  supplierName: po.supplierName,
                  supplierEconomicCode: po.supplierEconomicCode,
                  description: `خرید کالا (${po.lines.map((l) => l.ingredientName).join('، ')})`,
                  taxableAmount: po.subtotal,
                  vatAmount: po.vatAmount,
                  totalAmount: po.totalAmount,
                  paidAccountCode: po.paymentAccountCode,
                  createdAt: nowIso,
                },
                ...prev.taxPurchases,
              ]
            : prev.taxPurchases;

        return {
          ...prev,
          purchaseOrders: prev.purchaseOrders.map((p) =>
            p.id === poId ? { ...p, status: 'received' as const, receivedAt: nowIso } : p
          ),
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          warehouseDocs: [doc, ...prev.warehouseDocs],
          journalEntries: [je, ...prev.journalEntries],
          taxPurchases,
        };
      });
      notify('سفارش خرید رسید شد: موجودی، رسید انبار، سند مالی و اعتبار مالیاتی خودکار ثبت گردید.');
    },
    [notify]
  );

  const createStocktakeSession = useCallback(
    (warehouseId: string, countedBy: string, note?: string): string => {
      const id = makeId('st');
      setDb((prev) => {
        const wh = prev.warehouses.find((w) => w.id === warehouseId);
        const session: StocktakeSession = {
          id,
          code: `INV-1405-0${prev.stocktakes.length + 1}`,
          date: todayIsoDate(),
          createdAt: new Date().toISOString(),
          warehouseId,
          warehouseName: wh?.name || 'انبار',
          status: 'counting',
          countedBy: countedBy.trim() || prev.settings.operatorName,
          netVarianceValue: 0,
          note,
          lines: prev.ingredients.map((i) => ({
            ingredientId: i.id,
            ingredientName: i.name,
            unit: i.unit,
            systemQty: i.stock,
            countedQty: i.stock,
            varianceQty: 0,
            unitCost: i.unitCost,
            varianceValue: 0,
          })),
        };
        return { ...prev, stocktakes: [session, ...prev.stocktakes] };
      });
      notify('برگه انبارگردانی جدید ایجاد شد.');
      return id;
    },
    [notify]
  );

  const updateStocktakeCount = useCallback((sessionId: string, ingredientId: string, countedQty: number) => {
    setDb((prev) => ({
      ...prev,
      stocktakes: prev.stocktakes.map((s) => {
        if (s.id !== sessionId || s.status !== 'counting') return s;
        const lines = s.lines.map((l) => {
          if (l.ingredientId !== ingredientId) return l;
          const safe = Math.max(0, Number(countedQty) || 0);
          const varianceQty = Number((safe - l.systemQty).toFixed(2));
          const varianceValue = Math.round(varianceQty * l.unitCost);
          return { ...l, countedQty: safe, varianceQty, varianceValue };
        });
        const netVarianceValue = lines.reduce((sum, l) => sum + l.varianceValue, 0);
        return { ...s, lines, netVarianceValue };
      }),
    }));
  }, []);

  const approveStocktake = useCallback(
    (sessionId: string) => {
      setDb((prev) => {
        const s = prev.stocktakes.find((x) => x.id === sessionId);
        if (!s || s.status === 'approved') return prev;
        const nowIso = new Date().toISOString();
        const newMovements: StockMovement[] = [];
        const targetCount = new Map<string, number>();

        for (const l of s.lines) {
          if (l.varianceQty !== 0) {
            targetCount.set(l.ingredientId, l.countedQty);
            newMovements.push({
              id: makeId('mv'),
              createdAt: nowIso,
              ingredientId: l.ingredientId,
              ingredientName: l.ingredientName,
              type: 'adjustment',
              quantityChange: l.varianceQty,
              unit: l.unit,
              unitCost: l.unitCost,
              reference: s.code,
              note: `تعدیل مغایرت انبارگردانی (${s.warehouseName})`,
            });
          }
        }

        const ingredients = prev.ingredients.map((i) =>
          targetCount.has(i.id) ? { ...i, stock: targetCount.get(i.id)! } : i
        );

        let journalEntries = prev.journalEntries;
        if (Math.abs(s.netVarianceValue) > 0) {
          const nextJeSeq =
            prev.journalEntries.reduce((max, e) => {
              const n = parseInt(e.entryNumber, 10);
              return Number.isFinite(n) && n > max ? n : max;
            }, 0) + 1;
          const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
          const absVal = Math.abs(s.netVarianceValue);
          const lines: JournalLine[] =
            s.netVarianceValue < 0
              ? [
                  { accountCode: '505', accountName: accMap.get('505') || 'ضایعات و کسری انبار', debit: absVal, credit: 0 },
                  { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار', debit: 0, credit: absVal },
                ]
              : [
                  { accountCode: '103', accountName: accMap.get('103') || 'موجودی انبار', debit: absVal, credit: 0 },
                  { accountCode: '505', accountName: accMap.get('505') || 'ضایعات و کسری انبار', debit: 0, credit: absVal },
                ];
          journalEntries = [
            {
              id: makeId('je'),
              entryNumber: String(nextJeSeq),
              date: todayIsoDate(),
              createdAt: nowIso,
              description: `سند تعدیل مغایرت انبارگردانی ${s.code} (${s.warehouseName})`,
              source: 'waste',
              reference: s.code,
              createdBy: prev.settings.operatorName,
              lines,
            },
            ...prev.journalEntries,
          ];
        }

        return {
          ...prev,
          stocktakes: prev.stocktakes.map((x) =>
            x.id === sessionId ? { ...x, status: 'approved' as const, approvedAt: nowIso } : x
          ),
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          journalEntries,
        };
      });
      notify('انبارگردانی تأیید شد: موجودی انبار تعدیل و سند مغایرت حسابداری صادر گردید.');
    },
    [notify]
  );

  const activeUser = useMemo<SystemUser>(() => {
    return (
      db.users.find((u) => u.id === db.activeUserId) ||
      db.users[0] || {
        id: 'usr_fallback',
        fullName: db.settings.operatorName || 'مدیر سیستم',
        username: 'admin',
        role: 'admin',
        pinCode: '1234',
        active: true,
        permissions: {
          canViewReports: true,
          canEditMenu: true,
          canManageInventory: true,
          canAccessAccounting: true,
          canManageFestivals: true,
          canApproveVoid: true,
          canManageUsers: true,
        },
      }
    );
  }, [db.users, db.activeUserId, db.settings.operatorName]);

  const upsertUnit = useCallback(
    (unit: Omit<MeasurementUnit, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (unit.id) {
          return {
            ...prev,
            units: prev.units.map((u) => (u.id === unit.id ? ({ ...unit, id: unit.id } as MeasurementUnit) : u)),
          };
        }
        return { ...prev, units: [...prev.units, { ...unit, id: makeId('unit') }] };
      });
      notify('واحد اندازه‌گیری ذخیره شد.');
    },
    [notify]
  );

  const deleteUnit = useCallback(
    (unitId: string) => {
      setDb((prev) => ({ ...prev, units: prev.units.filter((u) => u.id !== unitId) }));
      notify('واحد حذف شد.', 'info');
    },
    [notify]
  );

  const upsertFestival = useCallback(
    (fest: Omit<FestivalCampaign, 'id'> & { id?: string }) => {
      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: new Date().toISOString(),
          actorName: actor?.fullName || prev.settings.operatorName,
          actorRole: actor?.role || 'admin',
          action: fest.id ? 'ویرایش جشنواره' : 'ایجاد جشنواره جدید',
          entity: fest.title,
          details: `کد ${fest.code} · تخفیف ${fest.discountPercent}% / ${fest.fixedDiscount} تومان`,
        };
        const festivals = fest.id
          ? prev.festivals.map((f) => (f.id === fest.id ? ({ ...fest, id: fest.id } as FestivalCampaign) : f))
          : [{ ...fest, id: makeId('fest') }, ...prev.festivals];
        return { ...prev, festivals, auditLogs: [aud, ...prev.auditLogs] };
      });
      notify('جشنواره و کمپین تخفیف ذخیره شد.');
    },
    [notify]
  );

  const toggleFestival = useCallback((festivalId: string) => {
    setDb((prev) => ({
      ...prev,
      festivals: prev.festivals.map((f) => (f.id === festivalId ? { ...f, active: !f.active } : f)),
    }));
  }, []);

  const deleteFestival = useCallback(
    (festivalId: string) => {
      setDb((prev) => ({ ...prev, festivals: prev.festivals.filter((f) => f.id !== festivalId) }));
      notify('جشنواره حذف شد.', 'info');
    },
    [notify]
  );

  const createTreasuryVoucher: RestaurantContextValue['createTreasuryVoucher'] = useCallback(
    (input) => {
      if (input.amount <= 0) return;
      let tvMeta: { id: string; voucherNumber: string; amount: number; summary: string } | null = null;
      setDb((prev) => {
        const nowIso = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const prefix = input.type === 'receipt' ? 'RC' : 'PY';
        const voucherNumber = `${prefix}-${501 + prev.treasuryVouchers.length}`;
        const contraName = accMap.get(input.contraAccountCode) || input.contraAccountCode;
        const cashBankName = accMap.get(input.cashBankAccountCode) || 'بانک / صندوق';
        const tvId = makeId('tv');

        const voucher: TreasuryVoucher = {
          id: tvId,
          voucherNumber,
          type: input.type,
          date: input.date,
          createdAt: nowIso,
          partyName: input.partyName.trim(),
          amount: input.amount,
          cashBankAccountCode: input.cashBankAccountCode,
          contraAccountCode: input.contraAccountCode,
          contraAccountName: contraName,
          method: input.method,
          trackingCode: input.trackingCode?.trim() || undefined,
          description: input.description.trim() || `${input.type === 'receipt' ? 'دریافت از' : 'پرداخت به'} ${input.partyName}`,
          createdBy: actor?.fullName || prev.settings.operatorName,
          syncStatus: 'queued_offline',
        };
        tvMeta = {
          id: tvId,
          voucherNumber,
          amount: input.amount,
          summary: `${input.type === 'receipt' ? 'سند دریافت' : 'سند پرداخت'} ${voucherNumber} — ${voucher.partyName}`,
        };

        const nextJeSeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;

        const jeLines: JournalLine[] =
          input.type === 'receipt'
            ? [
                { accountCode: input.cashBankAccountCode, accountName: cashBankName, debit: input.amount, credit: 0 },
                { accountCode: input.contraAccountCode, accountName: contraName, debit: 0, credit: input.amount },
              ]
            : [
                { accountCode: input.contraAccountCode, accountName: contraName, debit: input.amount, credit: 0 },
                { accountCode: input.cashBankAccountCode, accountName: cashBankName, debit: 0, credit: input.amount },
              ];

        const je: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextJeSeq),
          date: input.date,
          createdAt: nowIso,
          description: `${input.type === 'receipt' ? 'سند دریافت' : 'سند پرداخت'} ${voucherNumber} — ${voucher.partyName}`,
          source: input.type,
          reference: voucherNumber,
          createdBy: actor?.fullName || prev.settings.operatorName,
          lines: jeLines,
        };

        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: nowIso,
          actorName: actor?.fullName || prev.settings.operatorName,
          actorRole: actor?.role || 'accountant',
          action: input.type === 'receipt' ? 'ثبت سند دریافت' : 'ثبت سند پرداخت',
          entity: voucherNumber,
          details: `${voucher.partyName} — ${input.amount.toLocaleString('en-US')} تومان`,
        };

        return {
          ...prev,
          treasuryVouchers: [voucher, ...prev.treasuryVouchers],
          journalEntries: [je, ...prev.journalEntries],
          auditLogs: [aud, ...prev.auditLogs],
        };
      });
      if (tvMeta) {
        const m = tvMeta as { id: string; voucherNumber: string; amount: number; summary: string };
        enqueueSqlOperation({
          kind: 'treasury_voucher',
          docId: m.id,
          docNumber: m.voucherNumber,
          amount: m.amount,
          summary: m.summary,
        });
      }
      notify(
        input.type === 'receipt'
          ? 'سند دریافت ثبت شد و قید حسابداری دوطرفه به‌طور خودکار صادر گردید.'
          : 'سند پرداخت ثبت شد و قید حسابداری دوطرفه به‌طور خودکار صادر گردید.'
      );
    },
    [enqueueSqlOperation, notify]
  );

  const queueBaleInvoiceForOrder = useCallback(
    (orderId: string, overridePhone?: string): BaleMessageLog | undefined => {
      let created: BaleMessageLog | undefined;
      setDb((prev) => {
        const order = prev.orders.find((o) => o.id === orderId);
        if (!order) return prev;
        const phone = (overridePhone || order.customerPhone || '').trim();
        if (!phone) return prev;
        const cust = prev.customers.find((c) => c.id === order.customerId || c.phone === phone);
        const nowIso = new Date().toISOString();
        const message = buildBaleInvoiceMessage({
          restaurantName: prev.settings.name,
          orderNumber: order.orderNumber,
          customerName: order.customerName || cust?.name || 'مشتری گرامی',
          items: order.items.map((it) => ({ name: it.name, quantity: it.quantity, unitPrice: it.unitPrice })),
          subtotal: order.subtotal,
          discount: order.discount,
          serviceCharge: order.serviceCharge,
          tax: order.tax,
          total: order.total,
          pointsEarned: order.pointsEarned,
          loyaltyRedeemedAmount: order.loyaltyRedeemedAmount,
          template: prev.settings.baleMessageTemplate,
        });
        created = {
          id: makeId('bale'),
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.customerName || cust?.name || 'مشتری گرامی',
          phone,
          baleId: cust?.baleId,
          message,
          status: 'queued',
          createdAt: nowIso,
        };
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: nowIso,
          actorName: actor?.fullName || prev.settings.operatorName,
          actorRole: actor?.role || 'cashier',
          action: 'ارسال فاکتور به بله',
          entity: `فاکتور #${order.orderNumber}`,
          details: `ثبت در صف ارسال بله برای شماره ${phone}`,
        };
        return {
          ...prev,
          baleMessages: [created, ...prev.baleMessages],
          auditLogs: [aud, ...prev.auditLogs],
        };
      });
      if (created) notify(`فاکتور #${created.orderNumber} برای ارسال به پیام‌رسان بله (${created.phone}) آماده شد.`);
      else notify('شماره موبایل مشتری ثبت نشده است.', 'warning');
      return created;
    },
    [notify]
  );

  const updateBaleMessageStatus = useCallback((messageId: string, status: BaleMessageStatus) => {
    setDb((prev) => ({
      ...prev,
      baleMessages: prev.baleMessages.map((m) =>
        m.id === messageId
          ? { ...m, status, sentAt: status === 'sent' || status === 'opened' ? new Date().toISOString() : m.sentAt }
          : m
      ),
    }));
  }, []);

  const loginWithPassword = useCallback(
    async (username: string, password: string): Promise<SqlAuthResult> => {
      const res = await authenticateWithPasswordSql(db, username, password);
      if (!res.ok || !res.user || !res.sessionToken) return res;
      const nowIso = res.user.lastLoginAt || new Date().toISOString();
      setAuthSession({
        token: res.sessionToken,
        userId: res.user.id,
        username: res.user.username,
        fullName: res.user.fullName,
        role: res.user.role,
        loginMethod: 'password',
        loggedInAt: nowIso,
      });
      setDb((prev) => ({
        ...prev,
        activeUserId: res.user!.id,
        settings: { ...prev.settings, operatorName: res.user!.fullName },
        users: prev.users.map((u) =>
          u.id === res.user!.id ? { ...u, lastLoginAt: nowIso } : u
        ),
        auditLogs: [
          {
            id: makeId('aud'),
            createdAt: nowIso,
            actorName: res.user!.fullName,
            actorRole: res.user!.role,
            action: 'ورود به سیستم (SQL)',
            entity: `@${res.user!.username}`,
            details: `احراز هویت موفق با رمز عبور هش‌شده در جدول system_users (${res.elapsedMs ?? 0}ms)`,
          },
          ...prev.auditLogs,
        ],
      }));
      notify(`خوش آمدید، ${res.user.fullName}.`);
      return res;
    },
    [db, notify]
  );

  const loginWithPin = useCallback(
    async (userIdOrUsername: string, pin: string): Promise<SqlAuthResult> => {
      const res = await authenticateWithPinSql(db, userIdOrUsername, pin);
      if (!res.ok || !res.user || !res.sessionToken) return res;
      const nowIso = res.user.lastLoginAt || new Date().toISOString();
      setAuthSession({
        token: res.sessionToken,
        userId: res.user.id,
        username: res.user.username,
        fullName: res.user.fullName,
        role: res.user.role,
        loginMethod: 'pin',
        loggedInAt: nowIso,
      });
      setDb((prev) => ({
        ...prev,
        activeUserId: res.user!.id,
        settings: { ...prev.settings, operatorName: res.user!.fullName },
        users: prev.users.map((u) =>
          u.id === res.user!.id ? { ...u, lastLoginAt: nowIso } : u
        ),
        auditLogs: [
          {
            id: makeId('aud'),
            createdAt: nowIso,
            actorName: res.user!.fullName,
            actorRole: res.user!.role,
            action: 'ورود سریع با پین (SQL)',
            entity: `@${res.user!.username}`,
            details: `احراز هویت موفق با پین هش‌شده در جدول system_users (${res.elapsedMs ?? 0}ms)`,
          },
          ...prev.auditLogs,
        ],
      }));
      notify(`خوش آمدید، ${res.user.fullName}.`);
      return res;
    },
    [db, notify]
  );

  const registerUserAndLogin = useCallback(
    async (input: {
      fullName: string;
      username: string;
      password: string;
      pinCode: string;
      role: SystemUser['role'];
      permissions: SystemUser['permissions'];
      adminUsername?: string;
      adminPassword?: string;
    }): Promise<SqlAuthResult> => {
      const res = await registerUserWithSql(db, {
        ...input,
        bypassAdminCheck: false,
      });
      if (!res.ok || !res.user || !res.sessionToken) return res;
      const nowIso = res.user.createdAt || new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        users: [...prev.users, res.user!],
        activeUserId: res.user!.id,
        settings: { ...prev.settings, operatorName: res.user!.fullName },
        auditLogs: [
          {
            id: makeId('aud'),
            createdAt: nowIso,
            actorName: res.user!.fullName,
            actorRole: res.user!.role,
            action: 'تعریف کاربر جدید در SQL',
            entity: `@${res.user!.username}`,
            details: `درج رکورد کاربر جدید در جدول system_users با رمز هش‌شده (نقش: ${res.user!.role})`,
          },
          ...prev.auditLogs,
        ],
      }));
      setAuthSession({
        token: res.sessionToken,
        userId: res.user.id,
        username: res.user.username,
        fullName: res.user.fullName,
        role: res.user.role,
        loginMethod: 'registration',
        loggedInAt: nowIso,
      });
      notify(`حساب «${res.user.fullName}» در دیتابیس SQL ثبت شد و وارد شدید.`);
      return res;
    },
    [db, notify]
  );

  const logout = useCallback(() => {
    const actor = authSession;
    setAuthSession(null);
    if (actor) {
      setDb((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: makeId('aud'),
            createdAt: new Date().toISOString(),
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'خروج از سیستم',
            entity: `@${actor.username}`,
            details: 'نشست کاری کاربر با موفقیت بسته شد.',
          },
          ...prev.auditLogs,
        ],
      }));
    }
    notify('از حساب کاربری خارج شدید.', 'info');
  }, [authSession, notify]);

  const switchActiveUser = useCallback(
    (userId: string) => {
      const target = db.users.find((u) => u.id === userId);
      if (!target) return;
      setDb((prev) => ({
        ...prev,
        activeUserId: userId,
        settings: { ...prev.settings, operatorName: target.fullName },
      }));
      setAuthSession((prev) =>
        prev
          ? {
              ...prev,
              userId: target.id,
              username: target.username,
              fullName: target.fullName,
              role: target.role,
            }
          : prev
      );
      notify(`کاربر فعال به «${target.fullName}» تغییر یافت.`, 'info');
    },
    [db.users, notify]
  );

  const upsertUser = useCallback(
    (user: Omit<SystemUser, 'id'> & { id?: string }) => {
      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const users = user.id
          ? prev.users.map((u) => (u.id === user.id ? ({ ...u, ...user, id: user.id } as SystemUser) : u))
          : [...prev.users, { ...user, id: makeId('usr') }];
        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: new Date().toISOString(),
          actorName: actor?.fullName || prev.settings.operatorName,
          actorRole: actor?.role || 'admin',
          action: user.id ? 'ویرایش کاربر و دسترسی' : 'تعریف کاربر جدید',
          entity: user.fullName,
          details: `نقش: ${user.role} · مجوز تأیید ابطال: ${user.permissions.canApproveVoid ? 'دارد' : 'ندارد'}`,
        };
        return { ...prev, users, auditLogs: [aud, ...prev.auditLogs] };
      });
      notify('اطلاعات کاربر و سطوح دسترسی ذخیره شد.');
    },
    [notify]
  );

  const saveUserWithPassword = useCallback(
    async (input: {
      id?: string;
      fullName: string;
      username: string;
      role: SystemUser['role'];
      password?: string;
      pinCode?: string;
      active: boolean;
      permissions: SystemUser['permissions'];
    }): Promise<{ ok: boolean; error?: string }> => {
      const cleanName = input.fullName.trim();
      const cleanUser = input.username.trim().toLowerCase();
      if (!cleanName || cleanName.length < 2) {
        return { ok: false, error: 'نام و نام خانوادگی معتبر وارد کنید.' };
      }
      if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUser)) {
        return { ok: false, error: 'نام کاربری باید ۳ تا ۳۲ کاراکتر انگلیسی/عدد باشد.' };
      }

      if (!input.id) {
        const pwd = input.password || input.pinCode || '';
        const res = await registerUserWithSql(db, {
          fullName: cleanName,
          username: cleanUser,
          password: pwd,
          pinCode: input.pinCode || pwd,
          role: input.role,
          permissions: input.permissions,
          active: input.active,
          bypassAdminCheck: true,
        });
        if (!res.ok || !res.user) return { ok: false, error: res.error };
        setDb((prev) => {
          const actor = prev.users.find((u) => u.id === prev.activeUserId);
          return {
            ...prev,
            users: [...prev.users, res.user!],
            auditLogs: [
              {
                id: makeId('aud'),
                createdAt: new Date().toISOString(),
                actorName: actor?.fullName || prev.settings.operatorName,
                actorRole: actor?.role || 'admin',
                action: 'تعریف کاربر جدید (SQL)',
                entity: cleanName,
                details: `نام کاربری: @${cleanUser} · نقش: ${input.role} · هش‌شده در system_users`,
              },
              ...prev.auditLogs,
            ],
          };
        });
        notify('کاربر جدید در جدول SQL ذخیره شد.');
        return { ok: true };
      }

      // Update existing user
      const duplicate = db.users.some(
        (u) => u.id !== input.id && u.username.toLowerCase() === cleanUser
      );
      if (duplicate) {
        return { ok: false, error: 'این نام کاربری متعلق به کاربر دیگری است.' };
      }

      const existing = db.users.find((u) => u.id === input.id);
      if (!existing) return { ok: false, error: 'کاربر یافت نشد.' };

      let passwordHash = existing.passwordHash;
      let passwordSalt = existing.passwordSalt;
      if (input.password && input.password.trim().length > 0) {
        if (input.password.length < 4) {
          return { ok: false, error: 'رمز عبور جدید باید حداقل ۴ کاراکتر باشد.' };
        }
        passwordSalt = generateSalt();
        passwordHash = await hashSecret(input.password, passwordSalt);
      }

      let pinHash = existing.pinHash;
      let pinSalt = existing.pinSalt;
      if (input.pinCode && input.pinCode.trim().length > 0) {
        if (!/^\d{4,8}$/.test(input.pinCode.trim())) {
          return { ok: false, error: 'کد پین باید ۴ تا ۸ رقم عددی باشد.' };
        }
        pinSalt = generateSalt();
        pinHash = await hashSecret(input.pinCode.trim(), pinSalt);
      }

      const updated: SystemUser = {
        ...existing,
        fullName: cleanName,
        username: cleanUser,
        role: input.role,
        active: input.active,
        permissions: input.permissions,
        pinCode: '',
        passwordHash,
        passwordSalt,
        pinHash,
        pinSalt,
      };

      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        return {
          ...prev,
          users: prev.users.map((u) => (u.id === input.id ? updated : u)),
          auditLogs: [
            {
              id: makeId('aud'),
              createdAt: new Date().toISOString(),
              actorName: actor?.fullName || prev.settings.operatorName,
              actorRole: actor?.role || 'admin',
              action: 'ویرایش کاربر و دسترسی (SQL)',
              entity: cleanName,
              details: `نام کاربری: @${cleanUser} · نقش: ${input.role}`,
            },
            ...prev.auditLogs,
          ],
        };
      });
      notify('اطلاعات کاربر و رمز/پین در دیتابیس SQL به‌روزرسانی شد.');
      return { ok: true };
    },
    [db, notify]
  );

  const deleteUser = useCallback(
    (userId: string) => {
      setDb((prev) => {
        if (prev.users.length <= 1 || prev.activeUserId === userId) return prev;
        return { ...prev, users: prev.users.filter((u) => u.id !== userId) };
      });
      notify('کاربر حذف شد.', 'info');
    },
    [notify]
  );

  const requestOrderVoid = useCallback(
    (orderId: string, reason: string) => {
      if (!reason.trim()) {
        notify('ثبت علت درخواست ابطال فاکتور الزامی است.', 'warning');
        return;
      }
      setDb((prev) => {
        const order = prev.orders.find((o) => o.id === orderId);
        if (!order || order.status === 'cancelled') return prev;
        const alreadyPending = prev.voidRequests.some(
          (v) => v.orderId === orderId && v.status === 'pending'
        );
        if (alreadyPending) return prev;
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const nowIso = new Date().toISOString();
        const req: VoidRequest = {
          id: makeId('vr'),
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderTotal: order.total,
          customerName: order.customerName,
          requestedBy: actor?.fullName || prev.settings.operatorName,
          requestedByRole: actor?.role || 'cashier',
          requestedAt: nowIso,
          reason: reason.trim(),
          status: 'pending',
        };
        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: nowIso,
          actorName: req.requestedBy,
          actorRole: req.requestedByRole,
          action: 'درخواست ابطال فاکتور',
          entity: `فاکتور #${order.orderNumber}`,
          details: `علت: ${req.reason} (حذف مستقیم مسدود شد)`,
        };
        return {
          ...prev,
          voidRequests: [req, ...prev.voidRequests],
          auditLogs: [aud, ...prev.auditLogs],
        };
      });
      notify('درخواست ابطال فاکتور برای تأیید مدیریت ارسال شد.', 'info');
    },
    [notify]
  );

  const reviewVoidRequest = useCallback(
    (requestId: string, approved: boolean, reviewNote?: string) => {
      let denied = false;
      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        if (actor && !actor.permissions.canApproveVoid) {
          denied = true;
          return prev;
        }
        const req = prev.voidRequests.find((v) => v.id === requestId);
        if (!req || req.status !== 'pending') return prev;
        const nowIso = new Date().toISOString();

        const updatedRequests = prev.voidRequests.map((v) =>
          v.id === requestId
            ? {
                ...v,
                status: approved ? ('approved' as const) : ('rejected' as const),
                reviewedBy: actor?.fullName || prev.settings.operatorName,
                reviewedAt: nowIso,
                reviewNote: reviewNote?.trim() || undefined,
              }
            : v
        );

        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: nowIso,
          actorName: actor?.fullName || prev.settings.operatorName,
          actorRole: actor?.role || 'manager',
          action: approved ? 'تأیید ابطال فاکتور' : 'رد درخواست ابطال',
          entity: `فاکتور #${req.orderNumber}`,
          details: reviewNote?.trim() || (approved ? 'ابطال رسمی و صدور سند معکوس انجام شد.' : 'درخواست ابطال رد شد.'),
        };

        if (!approved) {
          return { ...prev, voidRequests: updatedRequests, auditLogs: [aud, ...prev.auditLogs] };
        }

        // Approved: cancel order, free table, restore ingredients, reverse journal entry, cancel tax invoice
        const order = prev.orders.find((o) => o.id === req.orderId);
        if (!order) {
          return { ...prev, voidRequests: updatedRequests, auditLogs: [aud, ...prev.auditLogs] };
        }

        const menuMap = new Map(prev.menuItems.map((m) => [m.id, m]));
        const restoreByIng = new Map<string, number>();
        for (const item of order.items) {
          const dish = menuMap.get(item.menuItemId);
          if (!dish?.recipe?.length) continue;
          for (const rec of dish.recipe) {
            restoreByIng.set(rec.ingredientId, (restoreByIng.get(rec.ingredientId) || 0) + rec.quantity * item.quantity);
          }
        }
        const newMovements: StockMovement[] = [];
        const ingredients = prev.ingredients.map((ing) => {
          const restored = restoreByIng.get(ing.id);
          if (!restored) return ing;
          newMovements.push({
            id: makeId('mv'),
            createdAt: nowIso,
            ingredientId: ing.id,
            ingredientName: ing.name,
            type: 'adjustment',
            quantityChange: Number(restored.toFixed(2)),
            unit: ing.unit,
            unitCost: ing.unitCost,
            reference: `ابطال #${order.orderNumber}`,
            note: 'برگشت خودکار موجودی پس از تأیید ابطال مدیریت',
          });
          return { ...ing, stock: Number((ing.stock + restored).toFixed(2)) };
        });

        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const nextJeSeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const cashOrBankCode = order.paymentMethod === 'cash' ? '101' : '102';
        const revLines: JournalLine[] = [
          { accountCode: '401', accountName: accMap.get('401') || 'فروش غذا', debit: order.subtotal, credit: 0 },
        ];
        if (order.serviceCharge > 0) {
          revLines.push({ accountCode: '402', accountName: accMap.get('402') || 'حق سرویس', debit: order.serviceCharge, credit: 0 });
        }
        if (order.tax > 0) {
          revLines.push({ accountCode: '202', accountName: accMap.get('202') || 'مالیات ارزش افزوده', debit: order.tax, credit: 0 });
        }
        revLines.push({ accountCode: cashOrBankCode, accountName: accMap.get(cashOrBankCode) || 'بانک/صندوق', debit: 0, credit: order.total });
        const totalDisc = order.discount + order.loyaltyRedeemedAmount;
        if (totalDisc > 0) {
          revLines.push({ accountCode: '499', accountName: accMap.get('499') || 'تخفیفات', debit: 0, credit: totalDisc });
        }
        const reversalJe: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextJeSeq),
          date: todayIsoDate(),
          createdAt: nowIso,
          description: `سند معکوس ابطال فاکتور #${order.orderNumber} (تأیید: ${actor?.fullName || prev.settings.operatorName})`,
          source: 'void_reversal',
          reference: order.orderNumber,
          createdBy: actor?.fullName || prev.settings.operatorName,
          lines: revLines,
        };

        return {
          ...prev,
          voidRequests: updatedRequests,
          orders: prev.orders.map((o) => (o.id === order.id ? { ...o, status: 'cancelled' as const } : o)),
          tables: order.tableId
            ? prev.tables.map((t) =>
                t.id === order.tableId ? { ...t, status: 'available' as const, currentOrderId: undefined } : t
              )
            : prev.tables,
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          journalEntries: [reversalJe, ...prev.journalEntries],
          taxInvoices: prev.taxInvoices.map((tx) =>
            tx.orderId === order.id ? { ...tx, status: 'cancelled' as const } : tx
          ),
          auditLogs: [aud, ...prev.auditLogs],
        };
      });

      if (denied) {
        notify('شما دسترسی تأیید یا رد ابطال فاکتور را ندارید.', 'error');
      } else {
        notify(
          approved
            ? 'فاکتور با تأیید مدیریت ابطال شد، مواد اولیه به انبار بازگشت و سند معکوس مالی صادر گردید.'
            : 'درخواست ابطال فاکتور رد شد.',
          approved ? 'success' : 'info'
        );
      }
    },
    [notify]
  );

  const updateDisplayModes = useCallback(
    (patch: Partial<DisplayModeSettings>) => {
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          displayModes: {
            ...prev.settings.displayModes,
            ...patch,
          },
        },
      }));
      notify('مدل نمایشی به‌روزرسانی شد.', 'info');
    },
    [notify]
  );

  const upsertCourier = useCallback(
    (courier: Omit<Courier, 'id'> & { id?: string }) => {
      setDb((prev) => {
        if (courier.id) {
          return {
            ...prev,
            couriers: prev.couriers.map((c) => (c.id === courier.id ? { ...c, ...courier, id: c.id } : c)),
          };
        }
        return {
          ...prev,
          couriers: [{ ...courier, id: makeId('cur') }, ...prev.couriers],
        };
      });
      notify(courier.id ? 'اطلاعات پیک به‌روزرسانی شد.' : 'پیک جدید ثبت شد.');
    },
    [notify]
  );

  const toggleCourier = useCallback((courierId: string) => {
    setDb((prev) => ({
      ...prev,
      couriers: prev.couriers.map((c) => (c.id === courierId ? { ...c, active: !c.active } : c)),
    }));
  }, []);

  const deleteCourier = useCallback(
    (courierId: string) => {
      setDb((prev) => ({
        ...prev,
        couriers: prev.couriers.filter((c) => c.id !== courierId),
      }));
      notify('پیک حذف شد.', 'info');
    },
    [notify]
  );

  const assignOrderCourier = useCallback(
    (
      orderId: string,
      courierId: string,
      deliveryFee?: number,
      deliveryAddress?: string,
      paymentStatus?: OrderPaymentStatus,
      estimatedDeliveryTime?: string
    ) => {
      setDb((prev) => {
        const courier = prev.couriers.find((c) => c.id === courierId);
        const actorName = prev.users.find((u) => u.id === prev.activeUserId)?.fullName || prev.settings.operatorName;
        const at = new Date().toISOString();
        return {
          ...prev,
          orders: prev.orders.map((o) => {
            if (o.id !== orderId) return o;
            const prevFee = o.deliveryFee || 0;
            const nextFee = deliveryFee !== undefined ? Math.max(0, deliveryFee) : courier?.defaultFee ?? prevFee;
            const feeDiff = nextFee - prevFee;
            return {
              ...o,
              type: 'delivery',
              courierId: courier?.id,
              courierName: courier?.name,
              courierStatus: courier ? 'assigned' : 'unassigned',
              deliveryFee: nextFee,
              deliveryAddress: deliveryAddress !== undefined ? deliveryAddress.trim() : o.deliveryAddress,
              estimatedDeliveryTime:
                estimatedDeliveryTime !== undefined ? estimatedDeliveryTime.trim() || undefined : o.estimatedDeliveryTime,
              paymentStatus: paymentStatus || o.paymentStatus || 'cod',
              total: Math.max(0, o.total + feeDiff),
              statusHistory: [
                ...(o.statusHistory || []),
                {
                  status: o.status,
                  at,
                  by: actorName,
                  note: courier
                    ? `تخصیص به پیک ${courier.name} (کرایه ${nextFee.toLocaleString('fa-IR')} ت)${estimatedDeliveryTime ? ` · تحویل تخمینی ${estimatedDeliveryTime}` : ''}`
                    : 'پیک برداشته شد',
                },
              ],
            };
          }),
        };
      });
      notify('اطلاعات پیک، ساعت تحویل و هزینه ارسال سفارش ثبت شد.');
    },
    [notify]
  );

  const updateOrderCourierStatus = useCallback(
    (orderId: string, courierStatus: CourierDeliveryStatus) => {
      setDb((prev) => {
        const actorName = prev.users.find((u) => u.id === prev.activeUserId)?.fullName || prev.settings.operatorName;
        const at = new Date().toISOString();
        return {
          ...prev,
          orders: prev.orders.map((o) => {
            if (o.id !== orderId) return o;
            let nextOrderStatus: OrderStatus = o.status;
            if (courierStatus === 'picked_up') nextOrderStatus = 'out_for_delivery';
            if (courierStatus === 'delivered') nextOrderStatus = o.paymentStatus === 'paid' ? 'completed' : 'delivered';
            return {
              ...o,
              courierStatus,
              status: nextOrderStatus,
              pickedUpAt: courierStatus === 'picked_up' ? o.pickedUpAt || at : o.pickedUpAt,
              deliveredAt: courierStatus === 'delivered' ? at : o.deliveredAt,
              statusHistory: [
                ...(o.statusHistory || []),
                {
                  status: nextOrderStatus,
                  at,
                  by: o.courierName || actorName,
                  note:
                    courierStatus === 'picked_up'
                      ? 'سفارش تحویل پیک شد و در مسیر ارسال است'
                      : courierStatus === 'delivered'
                        ? 'سفارش به مشتری تحویل داده شد'
                        : courierStatus === 'returned'
                          ? 'سفارش توسط پیک برگشت خورد'
                          : 'وضعیت پیک به‌روزرسانی شد',
                },
              ],
            };
          }),
        };
      });
      notify('وضعیت و زمان تحویل پیک به‌روزرسانی شد.');
    },
    [notify]
  );

  const markOrderPaid = useCallback(
    (orderId: string, paymentMethod: PaymentMethod) => {
      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const at = new Date().toISOString();
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const nextStatus: OrderStatus =
          target.type === 'delivery' && target.status !== 'delivered' && target.status !== 'completed'
            ? target.status
            : 'completed';
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const cashCode = paymentMethod === 'cash' ? '101' : '102';
        const nextEntrySeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const journalEntries =
          target.paymentStatus !== 'paid'
            ? [
                {
                  id: makeId('je'),
                  entryNumber: String(nextEntrySeq),
                  date: todayIsoDate(),
                  createdAt: at,
                  description: `تسویه فاکتور سفارش #${target.orderNumber}`,
                  source: 'receipt' as const,
                  reference: target.orderNumber,
                  createdBy: actor?.fullName || prev.settings.operatorName,
                  lines: [
                    {
                      accountCode: cashCode,
                      accountName: accMap.get(cashCode) || 'بانک و کارتخوان پوز',
                      debit: target.total,
                      credit: 0,
                    },
                    {
                      accountCode: '104',
                      accountName: accMap.get('104') || 'حساب‌های دریافتنی مشتریان',
                      debit: 0,
                      credit: target.total,
                    },
                  ],
                },
                ...prev.journalEntries,
              ]
            : prev.journalEntries;
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  paymentStatus: 'paid' as const,
                  paymentMethod,
                  status: nextStatus,
                  statusHistory: [
                    ...(o.statusHistory || []),
                    { status: nextStatus, at, by: actor?.fullName || prev.settings.operatorName, note: 'فاکتور تسویه و پرداخت شد' },
                  ],
                }
              : o
          ),
          journalEntries,
        };
      });
      notify('تسویه فاکتور ثبت و سند دریافت آن صادر شد.');
    },
    [notify]
  );

  const settleCourier = useCallback(
    (input: {
      courierId: string;
      orderIds: string[];
      accountCode: string;
      method: TreasuryPaymentMethod;
      note?: string;
    }) => {
      if (input.orderIds.length === 0) {
        notify('حداقل یک سفارش برای تسویه انتخاب کنید.', 'warning');
        return;
      }
      setDb((prev) => {
        const courier = prev.couriers.find((c) => c.id === input.courierId);
        if (!courier) return prev;
        const selectedOrders = prev.orders.filter(
          (o) => input.orderIds.includes(o.id) && o.courierId === courier.id && !o.courierSettled
        );
        if (selectedOrders.length === 0) return prev;

        const collectedInvoiceTotal = selectedOrders.reduce(
          (sum, o) => (o.paymentStatus === 'cod' ? sum + o.total : sum),
          0
        );
        const totalDeliveryFees = selectedOrders.reduce(
          (sum, o) => sum + (o.deliveryFee || courier.defaultFee),
          0
        );
        const diff = collectedInvoiceTotal - totalDeliveryFees;
        const direction: CourierSettlement['direction'] =
          diff > 0 ? 'courier_pays_restaurant' : diff < 0 ? 'restaurant_pays_courier' : 'even';
        const netAmount = Math.abs(diff);

        const createdAt = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;
        const seq = prev.courierSettlements.length + 1;
        const settlementNumber = `CS-${String(seq).padStart(4, '0')}`;
        const settlementId = makeId('cset');

        const settlement: CourierSettlement = {
          id: settlementId,
          settlementNumber,
          date: todayIsoDate(),
          createdAt,
          courierId: courier.id,
          courierName: courier.name,
          orderIds: selectedOrders.map((o) => o.id),
          orderNumbers: selectedOrders.map((o) => o.orderNumber),
          orderCount: selectedOrders.length,
          collectedInvoiceTotal,
          totalDeliveryFees,
          netAmount,
          direction,
          accountCode: input.accountCode,
          method: input.method,
          note: input.note?.trim() || undefined,
          createdBy: actorName,
        };

        // Balanced Double-Entry Journal Entry
        // Debit 506 (Delivery Fee Expense) for totalDeliveryFees
        // Credit 104 (AR from COD orders) for collectedInvoiceTotal
        // Balance difference via Cash/Bank (input.accountCode)
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const jeLines: JournalLine[] = [];
        if (direction === 'courier_pays_restaurant' && netAmount > 0) {
          jeLines.push({
            accountCode: input.accountCode,
            accountName: accMap.get(input.accountCode) || 'بانک و صندوق',
            debit: netAmount,
            credit: 0,
            description: `دریافت خالص تسویه از پیک ${courier.name}`,
          });
        }
        if (totalDeliveryFees > 0) {
          jeLines.push({
            accountCode: '506',
            accountName: accMap.get('506') || 'هزینه پیک و ارسال سفارشات',
            debit: totalDeliveryFees,
            credit: 0,
            description: `هزینه ارسال ${selectedOrders.length} سفارش`,
          });
        }
        if (collectedInvoiceTotal > 0) {
          jeLines.push({
            accountCode: '104',
            accountName: accMap.get('104') || 'حساب‌های دریافتنی مشتریان',
            debit: 0,
            credit: collectedInvoiceTotal,
            description: `تسویه فاکتورهای پرداخت در محل (${settlement.orderNumbers.join('، ')})`,
          });
        }
        if (direction === 'restaurant_pays_courier' && netAmount > 0) {
          jeLines.push({
            accountCode: input.accountCode,
            accountName: accMap.get(input.accountCode) || 'بانک و صندوق',
            debit: 0,
            credit: netAmount,
            description: `پرداخت خالص کرایه به پیک ${courier.name}`,
          });
        }

        const nextEntrySeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;

        const journalEntries =
          jeLines.length >= 2
            ? [
                {
                  id: makeId('je'),
                  entryNumber: String(nextEntrySeq),
                  date: todayIsoDate(),
                  createdAt,
                  description: `تسویه حساب با پیک ${courier.name} (${settlementNumber}) — ${selectedOrders.length} سفارش`,
                  source: 'courier_settlement' as const,
                  reference: settlementNumber,
                  createdBy: actorName,
                  lines: jeLines,
                },
                ...prev.journalEntries,
              ]
            : prev.journalEntries;

        const idSet = new Set(settlement.orderIds);
        return {
          ...prev,
          orders: prev.orders.map((o) => {
            if (!idSet.has(o.id)) return o;
            return {
              ...o,
              courierSettled: true,
              courierSettlementId: settlementId,
              courierStatus: 'delivered' as const,
              deliveredAt: o.deliveredAt || createdAt,
              settledAt: createdAt,
              paymentStatus: 'paid' as const,
              status: 'completed' as const,
              statusHistory: [
                ...(o.statusHistory || []),
                {
                  status: 'completed' as const,
                  at: createdAt,
                  by: actorName,
                  note: `تسویه شد با پیک ${courier.name} (سند ${settlementNumber})`,
                },
              ],
            };
          }),
          courierSettlements: [settlement, ...prev.courierSettlements],
          journalEntries,
          auditLogs: [
            {
              id: makeId('aud'),
              createdAt,
              actorName,
              actorRole: actor?.role || 'cashier',
              action: 'تسویه حساب پیک',
              entity: `${courier.name} · ${settlementNumber}`,
              details: `${selectedOrders.length} سفارش | وصولی: ${collectedInvoiceTotal.toLocaleString('fa-IR')} | کرایه: ${totalDeliveryFees.toLocaleString('fa-IR')}`,
            },
            ...prev.auditLogs,
          ],
        };
      });
      enqueueSqlOperation({
        kind: 'courier_settlement',
        docId: input.orderIds[0],
        docNumber: `CS-${input.orderIds.length}`,
        amount: 0,
        summary: `تسویه حساب پیک (${input.orderIds.length} سفارش)`,
      });
      notify('تسویه حساب پیک ثبت و سند حسابداری آن به‌صورت خودکار صادر شد.');
    },
    [enqueueSqlOperation, notify]
  );

  const amendOrder = useCallback(
    (input: {
      orderId: string;
      items: Omit<OrderItem, 'lineId' | 'unitCost'>[];
      note?: string;
      deliveryFee?: number;
      deliveryAddress?: string;
      reason: string;
    }): PrintTicket[] => {
      let emittedTickets: PrintTicket[] = [];
      setDb((prev) => {
        const existing = prev.orders.find((o) => o.id === input.orderId);
        if (!existing) return prev;
        const menuMap = new Map(prev.menuItems.map((m) => [m.id, m]));
        const stationMap = new Map(prev.stations.map((s) => [s.id, s]));
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;
        const amendedAt = new Date().toISOString();

        const newEnriched: OrderItem[] = input.items.map((it) => {
          const mi = menuMap.get(it.menuItemId);
          const unitCost = mi ? calculateRecipeCost(mi.recipe, prev.ingredients) : 0;
          return { ...it, lineId: makeId('ln'), unitCost };
        });

        // Build diff comparing old vs new items grouped by (menuItemId + modifiers)
        const keyOf = (it: { menuItemId: string; selectedModifiers: { optionName: string }[] }) =>
          `${it.menuItemId}|${it.selectedModifiers.map((m) => m.optionName).join(',')}`;

        const oldMap = new Map<string, { name: string; qty: number; note: string; stationId: string }>();
        for (const it of existing.items) {
          const k = keyOf(it);
          const prevEntry = oldMap.get(k);
          oldMap.set(k, {
            name: it.name,
            qty: (prevEntry?.qty || 0) + it.quantity,
            note: it.note || prevEntry?.note || '',
            stationId: it.stationId,
          });
        }
        const newMap = new Map<string, { name: string; qty: number; note: string; stationId: string }>();
        for (const it of newEnriched) {
          const k = keyOf(it);
          const prevEntry = newMap.get(k);
          newMap.set(k, {
            name: it.name,
            qty: (prevEntry?.qty || 0) + it.quantity,
            note: it.note || prevEntry?.note || '',
            stationId: it.stationId,
          });
        }

        const changes: AmendmentChange[] = [];
        const allKeys = new Set([...oldMap.keys(), ...newMap.keys()]);
        for (const k of allKeys) {
          const oldE = oldMap.get(k);
          const newE = newMap.get(k);
          if (!oldE && newE) {
            changes.push({
              type: 'added',
              itemName: newE.name,
              newQty: newE.qty,
              newNote: newE.note || undefined,
              stationId: newE.stationId,
            });
          } else if (oldE && !newE) {
            changes.push({
              type: 'removed',
              itemName: oldE.name,
              oldQty: oldE.qty,
              stationId: oldE.stationId,
            });
          } else if (oldE && newE) {
            if (oldE.qty !== newE.qty) {
              changes.push({
                type: 'qty_changed',
                itemName: newE.name,
                oldQty: oldE.qty,
                newQty: newE.qty,
                stationId: newE.stationId,
              });
            }
            if ((oldE.note || '') !== (newE.note || '')) {
              changes.push({
                type: 'note_changed',
                itemName: newE.name,
                oldNote: oldE.note || 'بدون توضیح',
                newNote: newE.note || 'بدون توضیح',
                stationId: newE.stationId,
              });
            }
          }
        }

        // Recalculate totals
        const subtotal = newEnriched.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
        const totalDiscount = existing.discount + existing.loyaltyRedeemedAmount;
        const net = Math.max(0, subtotal - totalDiscount);
        const serviceCharge =
          existing.type === 'dine_in' ? Math.round((net * prev.settings.serviceChargePercent) / 100) : 0;
        const tax = Math.round((net * prev.settings.taxPercent) / 100);
        const deliveryFee =
          input.deliveryFee !== undefined ? Math.max(0, input.deliveryFee) : existing.deliveryFee || 0;
        const total = net + serviceCharge + tax + deliveryFee;
        const totalCost = calculateOrderItemsCost(newEnriched);
        const nextRev = (existing.revisionNumber || 1) + 1;

        // Adjust stock deltas
        const calcNeeds = (lines: OrderItem[]) => {
          const map = new Map<string, number>();
          for (const line of lines) {
            const mi = menuMap.get(line.menuItemId);
            if (!mi?.recipe?.length) continue;
            for (const rec of mi.recipe) {
              map.set(rec.ingredientId, (map.get(rec.ingredientId) || 0) + rec.quantity * line.quantity);
            }
          }
          return map;
        };
        const oldNeeds = calcNeeds(existing.items);
        const newNeeds = calcNeeds(newEnriched);
        const allIngIds = new Set([...oldNeeds.keys(), ...newNeeds.keys()]);
        const newMovements: StockMovement[] = [];
        const ingredients = prev.ingredients.map((ing) => {
          if (!allIngIds.has(ing.id)) return ing;
          const delta = Number(((newNeeds.get(ing.id) || 0) - (oldNeeds.get(ing.id) || 0)).toFixed(2));
          if (delta === 0) return ing;
          newMovements.push({
            id: makeId('mv'),
            createdAt: amendedAt,
            ingredientId: ing.id,
            ingredientName: ing.name,
            type: delta > 0 ? 'sale_deduction' : 'adjustment',
            quantityChange: -delta,
            unit: ing.unit,
            unitCost: ing.unitCost,
            reference: `اصلاحیه #${existing.orderNumber}-R${nextRev}`,
            note: input.reason,
          });
          return { ...ing, stock: Math.max(0, Number((ing.stock - delta).toFixed(2))) };
        });

        // Generate clearly marked amendment tickets for every affected counter
        const affectedStationIds = new Set<string>(changes.map((c) => c.stationId));
        if (affectedStationIds.size === 0) {
          for (const it of newEnriched) affectedStationIds.add(it.stationId);
        }

        const amendTickets: PrintTicket[] = [];
        affectedStationIds.forEach((stationId) => {
          const st = stationMap.get(stationId);
          const prefix =
            st?.role === 'grill' ? 'G' : st?.role === 'oven' ? 'O' : st?.role === 'cold_bar' ? 'B' : 'K';
          const stationItems = newEnriched.filter((it) => it.stationId === stationId);
          const stationChanges = changes.filter((c) => c.stationId === stationId);
          amendTickets.push({
            id: makeId('tkt'),
            ticketCode: `${prefix}-${existing.orderNumber}-R${nextRev}`,
            orderId: existing.id,
            orderNumber: existing.orderNumber,
            orderType: existing.type,
            orderSource: existing.source,
            tableName: existing.tableName,
            customerName: existing.customerName,
            courierName: existing.courierName,
            deliveryAddress: input.deliveryAddress ?? existing.deliveryAddress,
            stationId,
            stationName: st?.name || 'آشپزخانه',
            isCustomerReceipt: false,
            createdAt: amendedAt,
            status: 'queued',
            printCount: 2,
            items: stationItems.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              modifiers: it.selectedModifiers.map((m) => m.optionName),
              note: it.note,
            })),
            waiterName: existing.waiterName,
            note: input.note ?? existing.note,
            isAmendment: true,
            revisionNumber: nextRev,
            amendedBy: actorName,
            amendmentReason: input.reason,
            amendmentChanges: stationChanges,
          });
        });

        // Updated customer receipt ticket
        const cashierStation = prev.stations.find((s) => s.role === 'cashier' && s.active) || prev.stations[0];
        if (cashierStation) {
          amendTickets.push({
            id: makeId('tkt'),
            ticketCode: `C-${existing.orderNumber}-R${nextRev}`,
            orderId: existing.id,
            orderNumber: existing.orderNumber,
            orderType: existing.type,
            orderSource: existing.source,
            tableName: existing.tableName,
            customerName: existing.customerName,
            courierName: existing.courierName,
            deliveryAddress: input.deliveryAddress ?? existing.deliveryAddress,
            deliveryFee: deliveryFee || undefined,
            stationId: cashierStation.id,
            stationName: cashierStation.name,
            isCustomerReceipt: true,
            createdAt: amendedAt,
            status: 'printed',
            printCount: 2,
            items: newEnriched.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              modifiers: it.selectedModifiers.map((m) => m.optionName),
              note: it.note,
              unitPrice: it.unitPrice,
            })),
            subtotal,
            discount: totalDiscount,
            serviceCharge,
            tax,
            total,
            paymentMethod: existing.paymentMethod,
            waiterName: existing.waiterName,
            note: input.note ?? existing.note,
            isAmendment: true,
            revisionNumber: nextRev,
            amendedBy: actorName,
            amendmentReason: input.reason,
            amendmentChanges: changes,
          });
        }

        emittedTickets = amendTickets;

        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === existing.id
              ? {
                  ...o,
                  items: newEnriched,
                  subtotal,
                  serviceCharge,
                  tax,
                  deliveryFee: deliveryFee || undefined,
                  deliveryAddress: input.deliveryAddress ?? o.deliveryAddress,
                  total,
                  totalCost,
                  note: input.note ?? o.note,
                  revisionNumber: nextRev,
                  lastAmendedAt: amendedAt,
                  lastAmendedBy: actorName,
                  statusHistory: [
                    ...(o.statusHistory || []),
                    {
                      status: o.status,
                      at: amendedAt,
                      by: actorName,
                      note: `فاکتور اصلاحی نسخه ${nextRev}: ${input.reason}`,
                    },
                  ],
                }
              : o
          ),
          tickets: [...amendTickets, ...prev.tickets],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          auditLogs: [
            {
              id: makeId('aud'),
              createdAt: amendedAt,
              actorName,
              actorRole: actor?.role || 'cashier',
              action: 'صدور فاکتور اصلاحی',
              entity: `سفارش #${existing.orderNumber} (نسخه ${nextRev})`,
              details: `${changes.length} تغییر ثبت شد — علت: ${input.reason}`,
            },
            ...prev.auditLogs,
          ],
        };
      });

      if (emittedTickets.length > 0) {
        setActivePrintTickets(emittedTickets);
        notify(`فاکتور اصلاحی با ${emittedTickets.length} فیش متمایز برای آشپزخانه و صندوق صادر شد.`);
      }
      return emittedTickets;
    },
    [notify]
  );

  const upsertCheque = useCallback(
    (cheque: Omit<ChequeRecord, 'id' | 'createdAt'> & { id?: string }) => {
      setDb((prev) => {
        const accName = (code: string) => prev.accounts.find((a) => a.code === code)?.name || code;
        if (cheque.id) {
          return {
            ...prev,
            cheques: prev.cheques.map((c) => (c.id === cheque.id ? { ...c, ...cheque } : c)),
          };
        }
        const created: ChequeRecord = {
          ...cheque,
          id: makeId('chq'),
          createdAt: new Date().toISOString(),
        };
        const nextJeNum =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const je: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextJeNum),
          date: created.issueDate,
          createdAt: created.createdAt,
          description:
            created.type === 'receivable'
              ? `دریافت چک #${created.chequeNumber} از ${created.partyName}`
              : `صدور چک #${created.chequeNumber} برای ${created.partyName}`,
          source: created.type === 'receivable' ? 'receipt' : 'payment',
          reference: created.sayadiId || created.chequeNumber,
          branchId: created.branchId || prev.branches[0]?.id,
          createdBy: prev.settings.operatorName,
          lines:
            created.type === 'receivable'
              ? [
                  { accountCode: '105', accountName: accName('105'), debit: created.amount, credit: 0 },
                  { accountCode: '104', accountName: accName('104'), debit: 0, credit: created.amount },
                ]
              : [
                  { accountCode: '201', accountName: accName('201'), debit: created.amount, credit: 0 },
                  { accountCode: '205', accountName: accName('205'), debit: 0, credit: created.amount },
                ],
        };
        return { ...prev, cheques: [created, ...prev.cheques], journalEntries: [je, ...prev.journalEntries] };
      });
      notify('اطلاعات چک ثبت و سند دوطرفه آن صادر شد.');
    },
    [notify]
  );

  const updateChequeStatus = useCallback(
    (chequeId: string, status: ChequeStatus) => {
      setDb((prev) => {
        const ch = prev.cheques.find((c) => c.id === chequeId);
        if (!ch || ch.status === status) return prev;
        const accName = (code: string) => prev.accounts.find((a) => a.code === code)?.name || code;
        const journalEntries = [...prev.journalEntries];
        if (status === 'cleared' && ch.status !== 'cleared') {
          const nextNum =
            journalEntries.reduce((max, e) => {
              const n = parseInt(e.entryNumber, 10);
              return Number.isFinite(n) && n > max ? n : max;
            }, 0) + 1;
          journalEntries.unshift({
            id: makeId('je'),
            entryNumber: String(nextNum),
            date: todayIsoDate(),
            createdAt: new Date().toISOString(),
            description: `وصول / پاس شدن چک #${ch.chequeNumber} (${ch.partyName})`,
            source: ch.type === 'receivable' ? 'receipt' : 'payment',
            reference: ch.chequeNumber,
            branchId: ch.branchId || prev.branches[0]?.id,
            createdBy: prev.settings.operatorName,
            lines:
              ch.type === 'receivable'
                ? [
                    { accountCode: ch.accountCode || '102', accountName: accName(ch.accountCode || '102'), debit: ch.amount, credit: 0 },
                    { accountCode: '105', accountName: accName('105'), debit: 0, credit: ch.amount },
                  ]
                : [
                    { accountCode: '205', accountName: accName('205'), debit: ch.amount, credit: 0 },
                    { accountCode: ch.accountCode || '102', accountName: accName(ch.accountCode || '102'), debit: 0, credit: ch.amount },
                  ],
          });
        }
        return {
          ...prev,
          cheques: prev.cheques.map((c) => (c.id === chequeId ? { ...c, status } : c)),
          journalEntries,
        };
      });
      notify('وضعیت چک به‌روزرسانی شد.');
    },
    [notify]
  );

  const deleteCheque = useCallback(
    (chequeId: string) => {
      setDb((prev) => ({ ...prev, cheques: prev.cheques.filter((c) => c.id !== chequeId) }));
      notify('رکورد چک حذف شد.', 'info');
    },
    [notify]
  );

  const transferBetweenTreasuryAccounts = useCallback(
    (input: {
      fromAccountCode: string;
      toAccountCode: string;
      amount: number;
      date: string;
      trackingCode?: string;
      description: string;
      branchId?: string;
    }): boolean => {
      if (input.fromAccountCode === input.toAccountCode || input.amount <= 0) {
        notify('حساب مبدأ، مقصد و مبلغ انتقال را به‌درستی وارد کنید.', 'error');
        return false;
      }
      setDb((prev) => {
        const accName = (code: string) => prev.accounts.find((a) => a.code === code)?.name || code;
        const nextNum =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const je: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextNum),
          date: input.date,
          createdAt: new Date().toISOString(),
          description: input.description || `انتقال وجه از ${accName(input.fromAccountCode)} به ${accName(input.toAccountCode)}`,
          source: 'manual',
          reference: input.trackingCode || undefined,
          branchId: input.branchId || prev.branches[0]?.id,
          createdBy: prev.settings.operatorName,
          lines: [
            { accountCode: input.toAccountCode, accountName: accName(input.toAccountCode), debit: input.amount, credit: 0 },
            { accountCode: input.fromAccountCode, accountName: accName(input.fromAccountCode), debit: 0, credit: input.amount },
          ],
        };
        return { ...prev, journalEntries: [je, ...prev.journalEntries] };
      });
      notify('انتقال وجه بین حساب‌ها ثبت و سند دوطرفه صادر شد.');
      return true;
    },
    [notify]
  );

  const setDocumentsHidden = useCallback(
    (kind: WorkbenchDocKind, ids: string[], hidden: boolean, reason?: string) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const nowIso = new Date().toISOString();
      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;
        const patch = <T extends { id: string }>(arr: T[]): T[] =>
          arr.map((item) =>
            idSet.has(item.id)
              ? ({
                  ...item,
                  isHidden: hidden,
                  hiddenReason: hidden ? reason || 'مخفی‌شده از کارتابل اسناد' : undefined,
                  hiddenBy: hidden ? actorName : undefined,
                  hiddenAt: hidden ? nowIso : undefined,
                } as T)
              : item
          );
        const aud: AuditLogEntry = {
          id: makeId('aud'),
          createdAt: nowIso,
          actorName,
          actorRole: actor?.role || 'admin',
          action: hidden ? 'مخفی‌سازی سند در کارتابل' : 'بازگردانی نمایش سند',
          entity: `${kind} (${ids.length} سند)`,
          details: reason || (hidden ? 'عدم نمایش در گزارشات و تراز مالی' : 'بازگردانی به محاسبات مالی'),
        };
        return {
          ...prev,
          journalEntries: kind === 'journal_entry' ? patch(prev.journalEntries) : prev.journalEntries,
          orders: kind === 'order' ? patch(prev.orders) : prev.orders,
          treasuryVouchers: kind === 'treasury_voucher' ? patch(prev.treasuryVouchers) : prev.treasuryVouchers,
          warehouseDocs: kind === 'warehouse_doc' ? patch(prev.warehouseDocs) : prev.warehouseDocs,
          purchaseOrders: kind === 'purchase_order' ? patch(prev.purchaseOrders) : prev.purchaseOrders,
          taxInvoices: kind === 'tax_invoice' ? patch(prev.taxInvoices) : prev.taxInvoices,
          auditLogs: [aud, ...prev.auditLogs],
        };
      });
      notify(hidden ? `${ids.length} سند از سیستم مالی و گزارشات مخفی شد.` : `${ids.length} سند مجدداً فعال و نمایان شد.`);
    },
    [notify]
  );

  const updateWarehouseDocMeta = useCallback(
    (docId: string, patch: { date?: string; reason?: string; note?: string; supplierName?: string }) => {
      setDb((prev) => ({
        ...prev,
        warehouseDocs: prev.warehouseDocs.map((d) => (d.id === docId ? { ...d, ...patch } : d)),
      }));
      notify('سند انبار ویرایش شد.');
    },
    [notify]
  );

  const updateTreasuryVoucherMeta = useCallback(
    (voucherId: string, patch: { date?: string; partyName?: string; description?: string; trackingCode?: string }) => {
      setDb((prev) => ({
        ...prev,
        treasuryVouchers: prev.treasuryVouchers.map((v) => (v.id === voucherId ? { ...v, ...patch } : v)),
      }));
      notify('سند خزانه ویرایش شد.');
    },
    [notify]
  );

  const upsertPrintTemplate = useCallback(
    (tpl: Omit<PrintTemplate, 'id' | 'updatedAt'> & { id?: string }): PrintTemplate => {
      const saved: PrintTemplate = {
        ...tpl,
        id: tpl.id || makeId('tpl'),
        updatedAt: todayIsoDate(),
      };
      setDb((prev) => {
        const list = tpl.id
          ? prev.printTemplates.map((t) => (t.id === tpl.id ? saved : t))
          : [...prev.printTemplates, saved];
        const normalized = saved.isDefault
          ? list.map((t) => (t.docType === saved.docType ? { ...t, isDefault: t.id === saved.id } : t))
          : list;
        return { ...prev, printTemplates: normalized };
      });
      notify('قالب چاپی ذخیره شد.');
      return saved;
    },
    [notify]
  );

  const duplicatePrintTemplate = useCallback(
    (tplId: string) => {
      setDb((prev) => {
        const src = prev.printTemplates.find((t) => t.id === tplId);
        if (!src) return prev;
        const copy: PrintTemplate = {
          ...src,
          id: makeId('tpl'),
          name: `${src.name} (کپی)`,
          isDefault: false,
          updatedAt: todayIsoDate(),
        };
        return { ...prev, printTemplates: [...prev.printTemplates, copy] };
      });
      notify('کپی جدید از قالب چاپی ایجاد شد.');
    },
    [notify]
  );

  const setDefaultPrintTemplate = useCallback(
    (tplId: string) => {
      setDb((prev) => {
        const target = prev.printTemplates.find((t) => t.id === tplId);
        if (!target) return prev;
        return {
          ...prev,
          printTemplates: prev.printTemplates.map((t) =>
            t.docType === target.docType ? { ...t, isDefault: t.id === tplId } : t
          ),
        };
      });
      notify('قالب پیش‌فرض چاپ به‌روزرسانی شد.');
    },
    [notify]
  );

  const deletePrintTemplate = useCallback(
    (tplId: string) => {
      setDb((prev) => {
        if (prev.printTemplates.length <= 1) return prev;
        return { ...prev, printTemplates: prev.printTemplates.filter((t) => t.id !== tplId) };
      });
      notify('قالب چاپی حذف شد.', 'info');
    },
    [notify]
  );

  const createAuditDatabase = useCallback(
    (input: { name: string; code: string; fiscalYear: string; branchId?: string; description?: string }): AuditDatabaseProfile => {
      const id = makeId('auddb');
      const profile: AuditDatabaseProfile = {
        id,
        name: input.name.trim(),
        code: input.code.trim().toUpperCase() || `AUD-${Date.now().toString().slice(-4)}`,
        fiscalYear: input.fiscalYear.trim() || '۱۴۰۵',
        branchId: input.branchId || undefined,
        description: input.description?.trim() || undefined,
        storageKey: `mizban_audit_db_${id}`,
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        auditDatabases: [...prev.auditDatabases, profile],
      }));
      notify(`بانک اطلاعاتی دوم «${profile.name}» ایجاد و متصل شد.`);
      return profile;
    },
    [notify]
  );

  const deleteAuditDatabase = useCallback(
    (auditDbId: string) => {
      setDb((prev) => {
        const target = prev.auditDatabases.find((a) => a.id === auditDbId);
        if (target) removeAuditPayload(target.storageKey);
        return {
          ...prev,
          auditDatabases: prev.auditDatabases.filter((a) => a.id !== auditDbId),
        };
      });
      notify('بانک اطلاعاتی دوم حذف شد.', 'info');
    },
    [notify]
  );

  const transferDocumentsToAuditDb = useCallback(
    (input: {
      targetDbId: string;
      kind: WorkbenchDocKind;
      ids: string[];
      mode: 'copy' | 'move';
      note?: string;
    }): boolean => {
      const profile = db.auditDatabases.find((a) => a.id === input.targetDbId);
      if (!profile || input.ids.length === 0) {
        notify('بانک مقصد و حداقل یک سند را انتخاب کنید.', 'warning');
        return false;
      }
      const idSet = new Set(input.ids);
      let totalAmount = 0;
      let count = 0;

      if (input.kind === 'journal_entry') {
        const items = db.journalEntries.filter((x) => idSet.has(x.id));
        count = items.length;
        totalAmount = items.reduce((s, j) => s + j.lines.reduce((ls, l) => ls + l.debit, 0), 0);
        appendDocsToAuditPayload(profile, { journalEntries: items });
      } else if (input.kind === 'order') {
        const items = db.orders.filter((x) => idSet.has(x.id));
        count = items.length;
        totalAmount = items.reduce((s, o) => s + o.total, 0);
        appendDocsToAuditPayload(profile, { orders: items });
      } else if (input.kind === 'treasury_voucher') {
        const items = db.treasuryVouchers.filter((x) => idSet.has(x.id));
        count = items.length;
        totalAmount = items.reduce((s, v) => s + v.amount, 0);
        appendDocsToAuditPayload(profile, { treasuryVouchers: items });
      } else if (input.kind === 'warehouse_doc') {
        const items = db.warehouseDocs.filter((x) => idSet.has(x.id));
        count = items.length;
        totalAmount = items.reduce((s, d) => s + d.totalValue, 0);
        appendDocsToAuditPayload(profile, { warehouseDocs: items });
      } else if (input.kind === 'purchase_order') {
        const items = db.purchaseOrders.filter((x) => idSet.has(x.id));
        count = items.length;
        totalAmount = items.reduce((s, p) => s + p.totalAmount, 0);
        appendDocsToAuditPayload(profile, { purchaseOrders: items });
      } else if (input.kind === 'tax_invoice') {
        const items = db.taxInvoices.filter((x) => idSet.has(x.id));
        count = items.length;
        totalAmount = items.reduce((s, t) => s + t.totalAmount, 0);
        appendDocsToAuditPayload(profile, { taxInvoices: items });
      }

      if (count === 0) return false;

      const transferLog: AuditTransferRecord = {
        id: makeId('trf'),
        transferredAt: new Date().toISOString(),
        targetDbId: profile.id,
        targetDbName: profile.name,
        docKind: input.kind,
        docCount: count,
        totalAmount,
        actorName: activeUser.fullName,
        mode: input.mode,
        direction: 'push',
        isAutomatic: false,
        note: input.note,
      };

      setDb((prev) => {
        const hideMoved = <T extends { id: string }>(arr: T[]): T[] =>
          input.mode === 'move'
            ? arr.map((item) =>
                idSet.has(item.id)
                  ? ({
                      ...item,
                      isHidden: true,
                      hiddenReason: `منتقل‌شده به ${profile.name}`,
                      hiddenBy: activeUser.fullName,
                      hiddenAt: transferLog.transferredAt,
                    } as T)
                  : item
              )
            : arr;
        return {
          ...prev,
          journalEntries: input.kind === 'journal_entry' ? hideMoved(prev.journalEntries) : prev.journalEntries,
          orders: input.kind === 'order' ? hideMoved(prev.orders) : prev.orders,
          treasuryVouchers: input.kind === 'treasury_voucher' ? hideMoved(prev.treasuryVouchers) : prev.treasuryVouchers,
          warehouseDocs: input.kind === 'warehouse_doc' ? hideMoved(prev.warehouseDocs) : prev.warehouseDocs,
          purchaseOrders: input.kind === 'purchase_order' ? hideMoved(prev.purchaseOrders) : prev.purchaseOrders,
          taxInvoices: input.kind === 'tax_invoice' ? hideMoved(prev.taxInvoices) : prev.taxInvoices,
          auditTransfers: [transferLog, ...prev.auditTransfers],
        };
      });
      notify(`${count} سند با موفقیت به «${profile.name}» ${input.mode === 'move' ? 'منتقل و از دفتر اصلی مخفی' : 'کپی'} شد.`);
      return true;
    },
    [db, activeUser.fullName, notify]
  );

  const upsertAuditSyncRule = useCallback(
    (input: Omit<AuditSyncRule, 'id' | 'createdAt'> & { id?: string }): AuditSyncRule => {
      const existing = input.id ? db.auditSyncRules.find((r) => r.id === input.id) : undefined;
      const saved: AuditSyncRule = {
        ...input,
        id: input.id || makeId('sync'),
        createdAt: existing?.createdAt || new Date().toISOString(),
        lastRunAt: existing?.lastRunAt,
        lastSyncedCount: existing?.lastSyncedCount,
      };
      setDb((prev) => ({
        ...prev,
        auditSyncRules: input.id
          ? prev.auditSyncRules.map((r) => (r.id === input.id ? saved : r))
          : [saved, ...prev.auditSyncRules],
      }));
      notify(input.id ? 'قانون انتقال سیستمی به‌روزرسانی شد.' : 'قانون انتقال سیستمی جدید ایجاد شد.');
      return saved;
    },
    [db.auditSyncRules, notify]
  );

  const toggleAuditSyncRule = useCallback(
    (ruleId: string) => {
      setDb((prev) => ({
        ...prev,
        auditSyncRules: prev.auditSyncRules.map((r) => (r.id === ruleId ? { ...r, active: !r.active } : r)),
      }));
    },
    []
  );

  const deleteAuditSyncRule = useCallback(
    (ruleId: string) => {
      setDb((prev) => ({
        ...prev,
        auditSyncRules: prev.auditSyncRules.filter((r) => r.id !== ruleId),
      }));
      notify('قانون انتقال سیستمی حذف شد.', 'info');
    },
    [notify]
  );

  const runAuditSyncRules = useCallback(
    (ruleId?: string, silent = false): number => {
      const targetRules = db.auditSyncRules.filter((r) => (ruleId ? r.id === ruleId : r.active));
      if (targetRules.length === 0) {
        if (!silent) notify('قانون فعالی برای اجرای همگام‌سازی یافت نشد.', 'warning');
        return 0;
      }

      const nowIso = new Date().toISOString();
      const newLogs: AuditTransferRecord[] = [];
      const movedIdsByKind: Record<WorkbenchDocKind, Map<string, string>> = {
        journal_entry: new Map(),
        order: new Map(),
        treasury_voucher: new Map(),
        warehouse_doc: new Map(),
        purchase_order: new Map(),
        tax_invoice: new Map(),
      };
      const ruleUpdates = new Map<string, { lastRunAt: string; delta: number }>();
      let grandTotalSynced = 0;

      for (const rule of targetRules) {
        const profile = db.auditDatabases.find((a) => a.id === rule.targetDbId);
        if (!profile) continue;
        const payload = loadAuditPayload(profile);
        let ruleSynced = 0;

        const matchesCommon = (item: { isHidden?: boolean; branchId?: string }, amount: number) => {
          if (rule.scope === 'visible_only' && item.isHidden) return false;
          if (rule.scope === 'hidden_only' && !item.isHidden) return false;
          if (rule.branchId && item.branchId && item.branchId !== rule.branchId) return false;
          if (rule.minAmount && rule.minAmount > 0 && amount < rule.minAmount) return false;
          return true;
        };

        for (const kind of rule.docKinds) {
          if (kind === 'journal_entry') {
            const existingIds = new Set(payload.journalEntries.map((x) => x.id));
            const matched = db.journalEntries.filter((je) => {
              if (existingIds.has(je.id)) return false;
              const amt = je.lines.reduce((s, l) => s + l.debit, 0);
              return matchesCommon(je, amt);
            });
            if (matched.length > 0) {
              appendDocsToAuditPayload(profile, { journalEntries: matched });
              const totalAmount = matched.reduce((s, j) => s + j.lines.reduce((ls, l) => ls + l.debit, 0), 0);
              if (rule.mode === 'move') {
                matched.forEach((m) => movedIdsByKind.journal_entry.set(m.id, profile.name));
              }
              ruleSynced += matched.length;
              newLogs.push({
                id: makeId('trf'),
                transferredAt: nowIso,
                targetDbId: profile.id,
                targetDbName: profile.name,
                docKind: kind,
                docCount: matched.length,
                totalAmount,
                actorName: 'سیستم خودکار',
                mode: rule.mode,
                direction: 'push',
                isAutomatic: true,
                ruleId: rule.id,
                ruleName: rule.name,
                note: `اجرای خودکار قانون «${rule.name}»`,
              });
            }
          } else if (kind === 'order') {
            const existingIds = new Set(payload.orders.map((x) => x.id));
            const matched = db.orders.filter((o) => !existingIds.has(o.id) && matchesCommon(o, o.total));
            if (matched.length > 0) {
              appendDocsToAuditPayload(profile, { orders: matched });
              if (rule.mode === 'move') {
                matched.forEach((m) => movedIdsByKind.order.set(m.id, profile.name));
              }
              ruleSynced += matched.length;
              newLogs.push({
                id: makeId('trf'),
                transferredAt: nowIso,
                targetDbId: profile.id,
                targetDbName: profile.name,
                docKind: kind,
                docCount: matched.length,
                totalAmount: matched.reduce((s, o) => s + o.total, 0),
                actorName: 'سیستم خودکار',
                mode: rule.mode,
                direction: 'push',
                isAutomatic: true,
                ruleId: rule.id,
                ruleName: rule.name,
                note: `اجرای خودکار قانون «${rule.name}»`,
              });
            }
          } else if (kind === 'treasury_voucher') {
            const existingIds = new Set(payload.treasuryVouchers.map((x) => x.id));
            const matched = db.treasuryVouchers.filter((v) => !existingIds.has(v.id) && matchesCommon(v, v.amount));
            if (matched.length > 0) {
              appendDocsToAuditPayload(profile, { treasuryVouchers: matched });
              if (rule.mode === 'move') {
                matched.forEach((m) => movedIdsByKind.treasury_voucher.set(m.id, profile.name));
              }
              ruleSynced += matched.length;
              newLogs.push({
                id: makeId('trf'),
                transferredAt: nowIso,
                targetDbId: profile.id,
                targetDbName: profile.name,
                docKind: kind,
                docCount: matched.length,
                totalAmount: matched.reduce((s, v) => s + v.amount, 0),
                actorName: 'سیستم خودکار',
                mode: rule.mode,
                direction: 'push',
                isAutomatic: true,
                ruleId: rule.id,
                ruleName: rule.name,
                note: `اجرای خودکار قانون «${rule.name}»`,
              });
            }
          } else if (kind === 'warehouse_doc') {
            const existingIds = new Set(payload.warehouseDocs.map((x) => x.id));
            const matched = db.warehouseDocs.filter((d) => !existingIds.has(d.id) && matchesCommon(d, d.totalValue));
            if (matched.length > 0) {
              appendDocsToAuditPayload(profile, { warehouseDocs: matched });
              if (rule.mode === 'move') {
                matched.forEach((m) => movedIdsByKind.warehouse_doc.set(m.id, profile.name));
              }
              ruleSynced += matched.length;
              newLogs.push({
                id: makeId('trf'),
                transferredAt: nowIso,
                targetDbId: profile.id,
                targetDbName: profile.name,
                docKind: kind,
                docCount: matched.length,
                totalAmount: matched.reduce((s, d) => s + d.totalValue, 0),
                actorName: 'سیستم خودکار',
                mode: rule.mode,
                direction: 'push',
                isAutomatic: true,
                ruleId: rule.id,
                ruleName: rule.name,
                note: `اجرای خودکار قانون «${rule.name}»`,
              });
            }
          } else if (kind === 'purchase_order') {
            const existingIds = new Set(payload.purchaseOrders.map((x) => x.id));
            const matched = db.purchaseOrders.filter((p) => !existingIds.has(p.id) && matchesCommon(p, p.totalAmount));
            if (matched.length > 0) {
              appendDocsToAuditPayload(profile, { purchaseOrders: matched });
              if (rule.mode === 'move') {
                matched.forEach((m) => movedIdsByKind.purchase_order.set(m.id, profile.name));
              }
              ruleSynced += matched.length;
              newLogs.push({
                id: makeId('trf'),
                transferredAt: nowIso,
                targetDbId: profile.id,
                targetDbName: profile.name,
                docKind: kind,
                docCount: matched.length,
                totalAmount: matched.reduce((s, p) => s + p.totalAmount, 0),
                actorName: 'سیستم خودکار',
                mode: rule.mode,
                direction: 'push',
                isAutomatic: true,
                ruleId: rule.id,
                ruleName: rule.name,
                note: `اجرای خودکار قانون «${rule.name}»`,
              });
            }
          } else if (kind === 'tax_invoice') {
            const existingIds = new Set(payload.taxInvoices.map((x) => x.id));
            const matched = db.taxInvoices.filter((t) => !existingIds.has(t.id) && matchesCommon(t, t.totalAmount));
            if (matched.length > 0) {
              appendDocsToAuditPayload(profile, { taxInvoices: matched });
              if (rule.mode === 'move') {
                matched.forEach((m) => movedIdsByKind.tax_invoice.set(m.id, profile.name));
              }
              ruleSynced += matched.length;
              newLogs.push({
                id: makeId('trf'),
                transferredAt: nowIso,
                targetDbId: profile.id,
                targetDbName: profile.name,
                docKind: kind,
                docCount: matched.length,
                totalAmount: matched.reduce((s, t) => s + t.totalAmount, 0),
                actorName: 'سیستم خودکار',
                mode: rule.mode,
                direction: 'push',
                isAutomatic: true,
                ruleId: rule.id,
                ruleName: rule.name,
                note: `اجرای خودکار قانون «${rule.name}»`,
              });
            }
          }
        }

        grandTotalSynced += ruleSynced;
        ruleUpdates.set(rule.id, { lastRunAt: nowIso, delta: ruleSynced });
      }

      if (newLogs.length > 0 || !silent) {
        setDb((prev) => {
          const hideByMap = <T extends { id: string }>(arr: T[], map: Map<string, string>): T[] =>
            map.size === 0
              ? arr
              : arr.map((item) => {
                  const targetName = map.get(item.id);
                  if (!targetName) return item;
                  return {
                    ...item,
                    isHidden: true,
                    hiddenReason: `انتقال سیستمی به ${targetName}`,
                    hiddenBy: 'سیستم خودکار',
                    hiddenAt: nowIso,
                  } as T;
                });

          return {
            ...prev,
            journalEntries: hideByMap(prev.journalEntries, movedIdsByKind.journal_entry),
            orders: hideByMap(prev.orders, movedIdsByKind.order),
            treasuryVouchers: hideByMap(prev.treasuryVouchers, movedIdsByKind.treasury_voucher),
            warehouseDocs: hideByMap(prev.warehouseDocs, movedIdsByKind.warehouse_doc),
            purchaseOrders: hideByMap(prev.purchaseOrders, movedIdsByKind.purchase_order),
            taxInvoices: hideByMap(prev.taxInvoices, movedIdsByKind.tax_invoice),
            auditTransfers: [...newLogs, ...prev.auditTransfers],
            auditSyncRules: prev.auditSyncRules.map((r) => {
              const upd = ruleUpdates.get(r.id);
              if (!upd) return r;
              return {
                ...r,
                lastRunAt: upd.lastRunAt,
                lastSyncedCount: (r.lastSyncedCount || 0) + upd.delta,
              };
            }),
          };
        });
      }

      if (!silent) {
        if (grandTotalSynced > 0) {
          notify(`همگام‌سازی سیستمی انجام شد: ${grandTotalSynced} سند جدید منتقل شد.`);
        } else {
          notify('همه اسناد مطابق قوانین سیستمی قبلاً همگام‌سازی شده‌اند.', 'info');
        }
      }
      return grandTotalSynced;
    },
    [db, notify]
  );

  const pullDocumentsFromAuditDb = useCallback(
    (input: {
      sourceDbId: string;
      kind: WorkbenchDocKind;
      ids?: string[];
      mode: 'copy' | 'move';
      unhideInPrimary?: boolean;
      note?: string;
    }): number => {
      const profile = db.auditDatabases.find((a) => a.id === input.sourceDbId);
      if (!profile) {
        notify('بانک مبدأ یافت نشد.', 'warning');
        return 0;
      }
      const payload = loadAuditPayload(profile);
      const filterSet = input.ids && input.ids.length > 0 ? new Set(input.ids) : null;
      const shouldTake = (id: string) => (filterSet ? filterSet.has(id) : true);
      const unhide = input.unhideInPrimary !== false;

      let count = 0;
      let totalAmount = 0;
      const takenIds = new Set<string>();
      const nowIso = new Date().toISOString();

      setDb((prev) => {
        const mergeInto = <T extends { id: string; isHidden?: boolean; hiddenReason?: string; hiddenBy?: string; hiddenAt?: string }>(
          primary: T[],
          incoming: T[],
          getAmount: (item: T) => number
        ): T[] => {
          const filtered = incoming.filter((x) => shouldTake(x.id));
          if (filtered.length === 0) return primary;
          const existingMap = new Map(primary.map((x) => [x.id, x]));
          const next = [...primary];
          for (const rec of filtered) {
            takenIds.add(rec.id);
            totalAmount += getAmount(rec);
            count += 1;
            const restored = unhide
              ? ({ ...rec, isHidden: false, hiddenReason: undefined, hiddenBy: undefined, hiddenAt: undefined } as T)
              : rec;
            if (existingMap.has(rec.id)) {
              const idx = next.findIndex((p) => p.id === rec.id);
              if (idx >= 0) next[idx] = restored;
            } else {
              next.unshift(restored);
            }
          }
          return next;
        };

        const journalEntries =
          input.kind === 'journal_entry'
            ? mergeInto(prev.journalEntries, payload.journalEntries, (j) => j.lines.reduce((s, l) => s + l.debit, 0))
            : prev.journalEntries;
        const orders =
          input.kind === 'order' ? mergeInto(prev.orders, payload.orders, (o) => o.total) : prev.orders;
        const treasuryVouchers =
          input.kind === 'treasury_voucher'
            ? mergeInto(prev.treasuryVouchers, payload.treasuryVouchers, (v) => v.amount)
            : prev.treasuryVouchers;
        const warehouseDocs =
          input.kind === 'warehouse_doc'
            ? mergeInto(prev.warehouseDocs, payload.warehouseDocs, (d) => d.totalValue)
            : prev.warehouseDocs;
        const purchaseOrders =
          input.kind === 'purchase_order'
            ? mergeInto(prev.purchaseOrders, payload.purchaseOrders, (p) => p.totalAmount)
            : prev.purchaseOrders;
        const taxInvoices =
          input.kind === 'tax_invoice'
            ? mergeInto(prev.taxInvoices, payload.taxInvoices, (t) => t.totalAmount)
            : prev.taxInvoices;

        if (count === 0) return prev;

        if (input.mode === 'move') {
          removeDocsFromAuditPayload(profile, input.kind, takenIds);
        }

        const log: AuditTransferRecord = {
          id: makeId('trf'),
          transferredAt: nowIso,
          targetDbId: profile.id,
          targetDbName: profile.name,
          docKind: input.kind,
          docCount: count,
          totalAmount,
          actorName: activeUser.fullName,
          mode: input.mode,
          direction: 'pull',
          isAutomatic: false,
          note: input.note || `بازیابی معکوس از «${profile.name}» به دیتابیس اصلی`,
        };

        return {
          ...prev,
          journalEntries,
          orders,
          treasuryVouchers,
          warehouseDocs,
          purchaseOrders,
          taxInvoices,
          auditTransfers: [log, ...prev.auditTransfers],
        };
      });

      if (count > 0) {
        notify(`${count} سند به صورت سیستمی از «${profile.name}» به بانک اصلی بازیابی شد.`);
      } else {
        notify('سندی برای بازیابی یافت نشد.', 'info');
      }
      return count;
    },
    [db.auditDatabases, activeUser.fullName, notify]
  );

  // Automatic real-time systemic database-to-database synchronization
  const syncSignature = useMemo(() => {
    const hiddenSum =
      db.journalEntries.filter((x) => x.isHidden).length +
      db.orders.filter((x) => x.isHidden).length +
      db.treasuryVouchers.filter((x) => x.isHidden).length +
      db.warehouseDocs.filter((x) => x.isHidden).length +
      db.purchaseOrders.filter((x) => x.isHidden).length +
      db.taxInvoices.filter((x) => x.isHidden).length;
    const activeAutoRules = db.auditSyncRules
      .filter((r) => r.active && r.autoOnCreate)
      .map((r) => `${r.id}:${r.mode}:${r.scope}:${r.targetDbId}:${r.docKinds.join(',')}`)
      .join('|');
    return `${db.journalEntries.length}-${db.orders.length}-${db.treasuryVouchers.length}-${db.warehouseDocs.length}-${db.purchaseOrders.length}-${db.taxInvoices.length}-${hiddenSum}-${activeAutoRules}`;
  }, [
    db.journalEntries,
    db.orders,
    db.treasuryVouchers,
    db.warehouseDocs,
    db.purchaseOrders,
    db.taxInvoices,
    db.auditSyncRules,
  ]);

  const lastSyncSigRef = useRef<string>('');
  useEffect(() => {
    if (syncSignature === lastSyncSigRef.current) return;
    lastSyncSigRef.current = syncSignature;
    const hasAuto = db.auditSyncRules.some((r) => r.active && r.autoOnCreate);
    if (!hasAuto) return;
    const timer = window.setTimeout(() => {
      runAuditSyncRules(undefined, true);
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncSignature]);

  // Preset Food Notes CRUD
  const addPresetFoodNote = useCallback(
    (noteText: string) => {
      const cleaned = noteText.trim();
      if (!cleaned) return;
      setDb((prev) => {
        if (prev.presetFoodNotes.includes(cleaned)) return prev;
        return { ...prev, presetFoodNotes: [...prev.presetFoodNotes, cleaned] };
      });
      notify('شرح تکراری جدید به لیست غذاها افزوده شد.');
    },
    [notify]
  );

  const deletePresetFoodNote = useCallback(
    (noteText: string) => {
      setDb((prev) => ({
        ...prev,
        presetFoodNotes: prev.presetFoodNotes.filter((n) => n !== noteText),
      }));
      notify('شرح تکراری حذف شد.', 'info');
    },
    [notify]
  );

  // Returns & Amendments (Sales Return, Purchase Return, Warehouse Amendment, Moadian Tax Amendment)
  const createSalesReturn = useCallback(
    (input: {
      orderId: string;
      reason: string;
      lines: { menuItemId: string; name: string; quantity: number; unitPrice: number }[];
    }): ReturnDocument | undefined => {
      const validLines = input.lines.filter((l) => l.quantity > 0);
      if (!validLines.length) {
        notify('حداقل یک قلم برای برگشت از فروش انتخاب کنید.', 'warning');
        return undefined;
      }
      let createdDoc: ReturnDocument | undefined;
      setDb((prev) => {
        const order = prev.orders.find((o) => o.id === input.orderId);
        if (!order) return prev;
        const createdAt = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;
        const returnLines: ReturnLineItem[] = validLines.map((l) => ({
          itemId: l.menuItemId,
          name: l.name,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          total: l.quantity * l.unitPrice,
        }));
        const subtotal = returnLines.reduce((s, l) => s + l.total, 0);
        const taxAmount = Math.round((subtotal * prev.settings.taxPercent) / 100);
        const totalAmount = subtotal + taxAmount;
        const retId = makeId('ret');
        const returnNumber = `SR-${301 + prev.returns.length}`;
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const nextJeSeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const jeId = makeId('je');
        const cashCode = order.paymentMethod === 'cash' ? '101' : '102';
        const je: JournalEntry = {
          id: jeId,
          entryNumber: String(nextJeSeq),
          date: todayIsoDate(),
          createdAt,
          description: `برگشت از فروش ${returnNumber} بابت سفارش #${order.orderNumber} — ${input.reason}`,
          source: 'sales_return',
          reference: returnNumber,
          createdBy: actorName,
          branchId: order.branchId,
          isReturn: true,
          syncStatus: 'queued_offline',
          lines: [
            { accountCode: '498', accountName: accMap.get('498') || 'برگشت از فروش', debit: subtotal, credit: 0 },
            ...(taxAmount > 0
              ? [{ accountCode: '202', accountName: accMap.get('202') || 'مالیات بر ارزش افزوده پرداختنی', debit: taxAmount, credit: 0 }]
              : []),
            { accountCode: cashCode, accountName: accMap.get(cashCode) || 'بانک و صندوق', debit: 0, credit: totalAmount },
          ],
        };

        // Restock ingredients from recipe BOM for returned items
        const menuMap = new Map(prev.menuItems.map((m) => [m.id, m]));
        const restoreMap = new Map<string, number>();
        for (const l of validLines) {
          const mi = menuMap.get(l.menuItemId);
          if (!mi?.recipe?.length) continue;
          for (const rec of mi.recipe) {
            restoreMap.set(rec.ingredientId, (restoreMap.get(rec.ingredientId) || 0) + rec.quantity * l.quantity);
          }
        }
        const newMovements: StockMovement[] = [];
        const ingredients = prev.ingredients.map((ing) => {
          const addQty = restoreMap.get(ing.id);
          if (!addQty) return ing;
          newMovements.push({
            id: makeId('mv'),
            createdAt,
            ingredientId: ing.id,
            ingredientName: ing.name,
            type: 'adjustment',
            quantityChange: Number(addQty.toFixed(2)),
            unit: ing.unit,
            unitCost: ing.unitCost,
            reference: returnNumber,
            note: `بازگشت به موجودی بابت برگشت از فروش ${returnNumber}`,
          });
          return { ...ing, stock: Number((ing.stock + addQty).toFixed(2)) };
        });

        // Corrective Tax Invoice (credit note)
        const txId = makeId('tx');
        const memId = prev.settings.taxProfile?.fiscalMemoryId || 'A48M92';
        const txInv: TaxInvoice = {
          id: txId,
          taxId: generateTaxId(memId, 9000 + prev.taxInvoices.length),
          invoiceSerial: returnNumber,
          orderId: order.id,
          orderNumber: order.orderNumber,
          date: todayIsoDate(),
          createdAt,
          pattern: order.customerPhone ? 'type_1' : 'type_2',
          buyerName: order.customerName || 'مصرف‌کننده نهایی',
          subtotal: -subtotal,
          discount: 0,
          taxableAmount: -subtotal,
          vatRate: prev.settings.taxPercent,
          vatAmount: -taxAmount,
          municipalRate: 0,
          municipalAmount: 0,
          serviceCharge: 0,
          totalAmount: -totalAmount,
          status: 'draft',
          notes: `صورتحساب ابطالی/برگشت از فروش بابت سفارش #${order.orderNumber} — ${input.reason}`,
          branchId: order.branchId,
          isReturn: true,
          syncStatus: 'queued_offline',
        };

        createdDoc = {
          id: retId,
          returnNumber,
          type: 'sales_return',
          date: todayIsoDate(),
          createdAt,
          originalDocId: order.id,
          originalDocNumber: `#${order.orderNumber}`,
          partyName: order.customerName || 'مشتری حضوری',
          reason: input.reason,
          lines: returnLines,
          subtotal,
          taxAmount,
          totalAmount,
          journalEntryId: jeId,
          taxInvoiceId: txId,
          branchId: order.branchId,
          createdBy: actorName,
          syncStatus: 'queued_offline',
        };

        return {
          ...prev,
          returns: [createdDoc, ...prev.returns],
          journalEntries: [je, ...prev.journalEntries],
          taxInvoices: [txInv, ...prev.taxInvoices],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
        };
      });
      if (createdDoc) {
        enqueueSqlOperation({
          kind: 'sales_return',
          docId: createdDoc.id,
          docNumber: createdDoc.returnNumber,
          amount: createdDoc.totalAmount,
          summary: `برگشت از فروش ${createdDoc.returnNumber} (${createdDoc.originalDocNumber})`,
          branchId: createdDoc.branchId,
        });
        notify(`سند برگشت از فروش ${createdDoc.returnNumber} با قید معکوس حسابداری و اصلاحیه مالیاتی صادر شد.`);
      }
      return createdDoc;
    },
    [enqueueSqlOperation, notify]
  );

  const createPurchaseReturn = useCallback(
    (input: {
      poId: string;
      reason: string;
      lines: { ingredientId: string; name: string; unit: string; quantity: number; unitCost: number }[];
    }): ReturnDocument | undefined => {
      const validLines = input.lines.filter((l) => l.quantity > 0);
      if (!validLines.length) {
        notify('حداقل یک کالا برای برگشت از خرید انتخاب کنید.', 'warning');
        return undefined;
      }
      let createdDoc: ReturnDocument | undefined;
      setDb((prev) => {
        const po = prev.purchaseOrders.find((p) => p.id === input.poId);
        if (!po) return prev;
        const createdAt = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;
        const returnLines: ReturnLineItem[] = validLines.map((l) => ({
          itemId: l.ingredientId,
          name: l.name,
          unit: l.unit,
          quantity: l.quantity,
          unitPrice: l.unitCost,
          total: l.quantity * l.unitCost,
        }));
        const subtotal = returnLines.reduce((s, l) => s + l.total, 0);
        const taxAmount = po.includeVat ? Math.round((subtotal * prev.settings.taxPercent) / 100) : 0;
        const totalAmount = subtotal + taxAmount;
        const retId = makeId('ret');
        const returnNumber = `PR-${401 + prev.returns.length}`;
        const wdId = makeId('wd');
        const wdNumber = `WDR-${401 + prev.warehouseDocs.length}`;

        const wdLines: WarehouseDocLine[] = validLines.map((l) => ({
          ingredientId: l.ingredientId,
          ingredientName: l.name,
          quantity: l.quantity,
          unit: l.unit,
          unitCost: l.unitCost,
          totalCost: l.quantity * l.unitCost,
        }));

        const wd: WarehouseDocument = {
          id: wdId,
          docNumber: wdNumber,
          date: todayIsoDate(),
          createdAt,
          type: 'issue',
          branchId: po.branchId,
          warehouseId: po.warehouseId,
          supplierName: po.supplierName,
          reason: `حواله برگشت از خرید بابت ${po.poNumber} — ${input.reason}`,
          lines: wdLines,
          totalValue: subtotal,
          operator: actorName,
          isReturn: true,
          syncStatus: 'queued_offline',
        };

        const deductMap = new Map<string, number>();
        const newMovements: StockMovement[] = validLines.map((l) => {
          deductMap.set(l.ingredientId, (deductMap.get(l.ingredientId) || 0) + l.quantity);
          return {
            id: makeId('mv'),
            createdAt,
            ingredientId: l.ingredientId,
            ingredientName: l.name,
            type: 'adjustment',
            quantityChange: -l.quantity,
            unit: l.unit,
            unitCost: l.unitCost,
            reference: returnNumber,
            note: `خروج انبار بابت برگشت از خرید ${returnNumber}`,
          };
        });
        const ingredients = prev.ingredients.map((i) => {
          const d = deductMap.get(i.id);
          return d ? { ...i, stock: Math.max(0, Number((i.stock - d).toFixed(2))) } : i;
        });

        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const nextJeSeq =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const jeId = makeId('je');
        const je: JournalEntry = {
          id: jeId,
          entryNumber: String(nextJeSeq),
          date: todayIsoDate(),
          createdAt,
          description: `برگشت از خرید ${returnNumber} به ${po.supplierName} (${po.poNumber})`,
          source: 'purchase_return',
          reference: returnNumber,
          createdBy: actorName,
          branchId: po.branchId,
          isReturn: true,
          syncStatus: 'queued_offline',
          lines: [
            {
              accountCode: po.paymentAccountCode || '201',
              accountName: accMap.get(po.paymentAccountCode || '201') || 'حساب‌های پرداختنی تأمین‌کنندگان',
              debit: totalAmount,
              credit: 0,
            },
            {
              accountCode: '103',
              accountName: accMap.get('103') || 'موجودی انبار مواد اولیه',
              debit: 0,
              credit: subtotal,
            },
            ...(taxAmount > 0
              ? [{ accountCode: '202', accountName: accMap.get('202') || 'مالیات بر ارزش افزوده', debit: 0, credit: taxAmount }]
              : []),
          ],
        };

        createdDoc = {
          id: retId,
          returnNumber,
          type: 'purchase_return',
          date: todayIsoDate(),
          createdAt,
          originalDocId: po.id,
          originalDocNumber: po.poNumber,
          partyName: po.supplierName,
          reason: input.reason,
          lines: returnLines,
          subtotal,
          taxAmount,
          totalAmount,
          journalEntryId: jeId,
          warehouseDocId: wdId,
          branchId: po.branchId,
          createdBy: actorName,
          syncStatus: 'queued_offline',
        };

        return {
          ...prev,
          returns: [createdDoc, ...prev.returns],
          warehouseDocs: [wd, ...prev.warehouseDocs],
          journalEntries: [je, ...prev.journalEntries],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
        };
      });
      if (createdDoc) {
        enqueueSqlOperation({
          kind: 'purchase_return',
          docId: createdDoc.id,
          docNumber: createdDoc.returnNumber,
          amount: createdDoc.totalAmount,
          summary: `برگشت از خرید ${createdDoc.returnNumber} (${createdDoc.originalDocNumber})`,
          branchId: createdDoc.branchId,
        });
        notify(`سند برگشت از خرید ${createdDoc.returnNumber} و حواله خروج انبار صادر شد.`);
      }
      return createdDoc;
    },
    [enqueueSqlOperation, notify]
  );

  const createWarehouseAmendment = useCallback(
    (input: { originalDocId: string; reason: string; lines: WarehouseDocLine[] }) => {
      let amendMeta: { id: string; docNumber: string; diffAbs: number; branchId: string } | null = null;
      setDb((prev) => {
        const orig = prev.warehouseDocs.find((d) => d.id === input.originalDocId);
        if (!orig) return prev;
        const createdAt = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const actorName = actor?.fullName || prev.settings.operatorName;
        const newTotal = input.lines.reduce((s, l) => s + l.totalCost, 0);
        const diff = newTotal - orig.totalValue;
        const amendId = makeId('wd');
        const amendNumber = `${orig.docNumber}-AM`;

        const amendDoc: WarehouseDocument = {
          id: amendId,
          docNumber: amendNumber,
          date: todayIsoDate(),
          createdAt,
          type: orig.type,
          branchId: orig.branchId,
          warehouseId: orig.warehouseId,
          targetWarehouseId: orig.targetWarehouseId,
          supplierName: orig.supplierName,
          reason: `اصلاحیه سند ${orig.docNumber}: ${input.reason}`,
          lines: input.lines,
          totalValue: newTotal,
          operator: actorName,
          isAmendmentOfId: orig.id,
          syncStatus: 'queued_offline',
        };

        // Adjust stock for qty deltas relative to original doc
        const oldQtyMap = new Map(orig.lines.map((l) => [l.ingredientId, l.quantity]));
        const sign = orig.type === 'receipt' ? 1 : orig.type === 'transfer' ? 0 : -1;
        const deltaMap = new Map<string, number>();
        const newMovements: StockMovement[] = [];
        for (const nl of input.lines) {
          const oldQ = oldQtyMap.get(nl.ingredientId) || 0;
          const qDiff = (nl.quantity - oldQ) * sign;
          if (qDiff !== 0) {
            deltaMap.set(nl.ingredientId, (deltaMap.get(nl.ingredientId) || 0) + qDiff);
            newMovements.push({
              id: makeId('mv'),
              createdAt,
              ingredientId: nl.ingredientId,
              ingredientName: nl.ingredientName,
              type: 'adjustment',
              quantityChange: qDiff,
              unit: nl.unit,
              unitCost: nl.unitCost,
              reference: amendNumber,
              note: `اصلاحیه حواله/رسید ${orig.docNumber}`,
            });
          }
        }
        const ingredients = prev.ingredients.map((i) => {
          const d = deltaMap.get(i.id);
          return d ? { ...i, stock: Math.max(0, Number((i.stock + d).toFixed(2))) } : i;
        });

        amendMeta = { id: amendId, docNumber: amendNumber, diffAbs: Math.abs(diff), branchId: orig.branchId };
        return {
          ...prev,
          warehouseDocs: [amendDoc, ...prev.warehouseDocs],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
        };
      });
      if (amendMeta) {
        const m = amendMeta as { id: string; docNumber: string; diffAbs: number; branchId: string };
        enqueueSqlOperation({
          kind: 'voucher_amendment',
          docId: m.id,
          docNumber: m.docNumber,
          amount: m.diffAbs,
          summary: `اصلاحیه سند انبار ${m.docNumber}`,
          branchId: m.branchId,
        });
        notify(`حواله اصلاحی ${m.docNumber} صادر و موجودی انبار تطبیق داده شد.`);
      }
    },
    [enqueueSqlOperation, notify]
  );

  const createTaxAmendmentInvoice = useCallback(
    (input: {
      originalInvoiceId: string;
      reason: string;
      newSubtotal: number;
      newDiscount: number;
      newServiceCharge?: number;
    }): TaxInvoice | undefined => {
      let created: TaxInvoice | undefined;
      setDb((prev) => {
        const orig = prev.taxInvoices.find((t) => t.id === input.originalInvoiceId);
        if (!orig) return prev;
        const createdAt = new Date().toISOString();
        const memId = prev.settings.taxProfile?.fiscalMemoryId || 'A48M92';
        const serviceCharge = input.newServiceCharge ?? orig.serviceCharge;
        const taxableAmount = Math.max(0, input.newSubtotal - input.newDiscount);
        const vatAmount = Math.round((taxableAmount * orig.vatRate) / 100);
        const municipalAmount = Math.round((taxableAmount * orig.municipalRate) / 100);
        const totalAmount = taxableAmount + vatAmount + municipalAmount + serviceCharge;

        created = {
          id: makeId('tx'),
          taxId: generateTaxId(memId, 9500 + prev.taxInvoices.length),
          invoiceSerial: `${orig.invoiceSerial}-AM`,
          orderId: orig.orderId,
          orderNumber: orig.orderNumber,
          date: todayIsoDate(),
          createdAt,
          pattern: orig.pattern,
          buyerName: orig.buyerName,
          buyerNationalId: orig.buyerNationalId,
          buyerEconomicCode: orig.buyerEconomicCode,
          subtotal: input.newSubtotal,
          discount: input.newDiscount,
          taxableAmount,
          vatRate: orig.vatRate,
          vatAmount,
          municipalRate: orig.municipalRate,
          municipalAmount,
          serviceCharge,
          totalAmount,
          status: 'draft',
          notes: `صورتحساب اصلاحی مودیان بابت ${orig.invoiceSerial} — ${input.reason}`,
          branchId: orig.branchId,
          isAmendmentOfId: orig.id,
          syncStatus: 'queued_offline',
        };
        return {
          ...prev,
          taxInvoices: [created, ...prev.taxInvoices.map((t) => (t.id === orig.id ? { ...t, status: 'cancelled' as const } : t))],
        };
      });
      if (created) {
        enqueueSqlOperation({
          kind: 'tax_amendment',
          docId: created.id,
          docNumber: created.invoiceSerial,
          amount: created.totalAmount,
          summary: `اصلاحیه صورتحساب مالیاتی ${created.invoiceSerial}`,
          branchId: created.branchId,
        });
        notify(`صورتحساب اصلاحی مودیان ${created.invoiceSerial} صادر و آماده ارسال شد.`);
      }
      return created;
    },
    [enqueueSqlOperation, notify]
  );

  const value = useMemo<RestaurantContextValue>(
    () => ({
      db,
      activeUser,
      authSession,
      isAuthenticated: Boolean(authSession),
      authReady,
      toasts,
      dismissToast,
      notify,
      activePrintTickets,
      openPrintPreview,
      closePrintPreview,
      placeOrder,
      updateOrderStatus,
      settleTable,
      settleTableWithCharges,
      markOrderPaid,
      amendOrder,
      updateTicketStatus,
      reprintTicket,
      sendTestPrint,
      upsertCategory,
      deleteCategory,
      upsertMenuItem,
      deleteMenuItem,
      toggleMenuAvailability,
      upsertIngredient,
      deleteIngredient,
      adjustStock,
      runProductionBatch,
      upsertStation,
      deleteStation,
      upsertCustomer,
      adjustCustomerPoints,
      logCampaign,
      upsertTable,
      deleteTable,
      upsertReservation,
      updateReservationStatus,
      seatReservationToTable,
      addAccount,
      updateAccount,
      deleteAccount,
      addJournalEntry,
      updateJournalEntry,
      deleteJournalEntry,
      updateTaxInvoiceStatus,
      addTaxPurchase,
      addWaiter,
      deleteWaiter,
      upsertBranch,
      upsertWarehouse,
      upsertCorporateClient,
      upsertMealPlan,
      updateMealPlanStatus,
      deleteMealPlan,
      createWarehouseDocument,
      createPurchaseOrder,
      receivePurchaseOrder,
      createStocktakeSession,
      updateStocktakeCount,
      approveStocktake,
      upsertUnit,
      deleteUnit,
      upsertFestival,
      toggleFestival,
      deleteFestival,
      createTreasuryVoucher,
      queueBaleInvoiceForOrder,
      updateBaleMessageStatus,
      loginWithPassword,
      loginWithPin,
      registerUserAndLogin,
      logout,
      switchActiveUser,
      upsertUser,
      saveUserWithPassword,
      deleteUser,
      requestOrderVoid,
      reviewVoidRequest,
      updateDisplayModes,
      upsertCourier,
      toggleCourier,
      deleteCourier,
      assignOrderCourier,
      updateOrderCourierStatus,
      settleCourier,
      activeBranchId,
      setActiveBranchId,
      upsertCheque,
      updateChequeStatus,
      deleteCheque,
      transferBetweenTreasuryAccounts,
      setDocumentsHidden,
      updateWarehouseDocMeta,
      updateTreasuryVoucherMeta,
      upsertPrintTemplate,
      duplicatePrintTemplate,
      setDefaultPrintTemplate,
      deletePrintTemplate,
      createAuditDatabase,
      deleteAuditDatabase,
      transferDocumentsToAuditDb,
      upsertAuditSyncRule,
      toggleAuditSyncRule,
      deleteAuditSyncRule,
      runAuditSyncRules,
      pullDocumentsFromAuditDb,
      addPresetFoodNote,
      deletePresetFoodNote,
      createSalesReturn,
      createPurchaseReturn,
      createWarehouseAmendment,
      createTaxAmendmentInvoice,
      syncQueue,
      isOnline,
      simulatedOffline,
      setSimulatedOffline,
      serverSyncStatus,
      flushSyncQueue,
      enqueueSqlOperation,
      isDocDeleteLocked,
      getDocSyncInfo,
      updateSettings,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
      applyTestBotMutation,
      cleanupTestBotRecords,
    }),
    [
      db,
      activeUser,
      authSession,
      authReady,
      toasts,
      dismissToast,
      notify,
      activePrintTickets,
      openPrintPreview,
      closePrintPreview,
      placeOrder,
      updateOrderStatus,
      settleTable,
      settleTableWithCharges,
      markOrderPaid,
      amendOrder,
      updateTicketStatus,
      reprintTicket,
      sendTestPrint,
      upsertCategory,
      deleteCategory,
      upsertMenuItem,
      deleteMenuItem,
      toggleMenuAvailability,
      upsertIngredient,
      deleteIngredient,
      adjustStock,
      runProductionBatch,
      upsertStation,
      deleteStation,
      upsertCustomer,
      adjustCustomerPoints,
      logCampaign,
      upsertTable,
      deleteTable,
      upsertReservation,
      updateReservationStatus,
      seatReservationToTable,
      addAccount,
      updateAccount,
      deleteAccount,
      addJournalEntry,
      updateJournalEntry,
      deleteJournalEntry,
      updateTaxInvoiceStatus,
      addTaxPurchase,
      addWaiter,
      deleteWaiter,
      upsertBranch,
      upsertWarehouse,
      upsertCorporateClient,
      upsertMealPlan,
      updateMealPlanStatus,
      deleteMealPlan,
      createWarehouseDocument,
      createPurchaseOrder,
      receivePurchaseOrder,
      createStocktakeSession,
      updateStocktakeCount,
      approveStocktake,
      upsertUnit,
      deleteUnit,
      upsertFestival,
      toggleFestival,
      deleteFestival,
      createTreasuryVoucher,
      queueBaleInvoiceForOrder,
      updateBaleMessageStatus,
      loginWithPassword,
      loginWithPin,
      registerUserAndLogin,
      logout,
      switchActiveUser,
      upsertUser,
      saveUserWithPassword,
      deleteUser,
      requestOrderVoid,
      reviewVoidRequest,
      updateDisplayModes,
      upsertCourier,
      toggleCourier,
      deleteCourier,
      assignOrderCourier,
      updateOrderCourierStatus,
      settleCourier,
      activeBranchId,
      upsertCheque,
      updateChequeStatus,
      deleteCheque,
      transferBetweenTreasuryAccounts,
      setDocumentsHidden,
      updateWarehouseDocMeta,
      updateTreasuryVoucherMeta,
      upsertPrintTemplate,
      duplicatePrintTemplate,
      setDefaultPrintTemplate,
      deletePrintTemplate,
      createAuditDatabase,
      deleteAuditDatabase,
      transferDocumentsToAuditDb,
      upsertAuditSyncRule,
      toggleAuditSyncRule,
      deleteAuditSyncRule,
      runAuditSyncRules,
      pullDocumentsFromAuditDb,
      addPresetFoodNote,
      deletePresetFoodNote,
      createSalesReturn,
      createPurchaseReturn,
      createWarehouseAmendment,
      createTaxAmendmentInvoice,
      syncQueue,
      isOnline,
      simulatedOffline,
      serverSyncStatus,
      flushSyncQueue,
      enqueueSqlOperation,
      isDocDeleteLocked,
      getDocSyncInfo,
      updateSettings,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
      applyTestBotMutation,
      cleanupTestBotRecords,
    ]
  );

  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
}

export function useRestaurant(): RestaurantContextValue {
  const ctx = useContext(RestaurantContext);
  if (!ctx) throw new Error('useRestaurant must be used inside RestaurantProvider');
  return ctx;
}
