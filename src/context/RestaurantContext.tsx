import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedDatabase, DEFAULT_ACCOUNTS } from '../data/seedData';
import type {
  Account,
  AmendmentChange,
  AuditLogEntry,
  BaleMessageLog,
  BaleMessageStatus,
  Branch,
  CampaignLog,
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
  PrintTicket,
  ProductionBatch,
  PurchaseOrder,
  Reservation,
  ReservationStatus,
  RestaurantDatabase,
  RestaurantSettings,
  StockMovement,
  StockMovementType,
  StocktakeSession,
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
} from '../types/restaurant';
import {
  buildBaleInvoiceMessage,
  calculateOrderItemsCost,
  calculateRecipeCost,
  generateTaxId,
  makeId,
  resolveLoyaltyTier,
  todayIsoDate,
} from '../utils/format';

const STORAGE_KEY = 'mizban_restaurant_db_v1';
const CHANNEL_NAME = 'mizban_sync_channel';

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
}

export interface PlaceOrderResult {
  order: Order;
  tickets: PrintTicket[];
  baleMessage?: BaleMessageLog;
}

interface RestaurantContextValue {
  db: RestaurantDatabase;
  activeUser: SystemUser;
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
  addJournalEntry: (entry: {
    date: string;
    description: string;
    source: JournalEntrySource;
    reference?: string;
    lines: JournalLine[];
  }) => boolean;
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
  switchActiveUser: (userId: string) => void;
  upsertUser: (user: Omit<SystemUser, 'id'> & { id?: string }) => void;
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
    paymentStatus?: OrderPaymentStatus
  ) => void;
  updateOrderCourierStatus: (orderId: string, courierStatus: CourierDeliveryStatus) => void;
  settleCourier: (input: {
    courierId: string;
    orderIds: string[];
    accountCode: string;
    method: TreasuryPaymentMethod;
    note?: string;
  }) => void;

  // Settings & Backup
  updateSettings: (patch: Partial<RestaurantSettings>) => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => boolean;
  resetDemoData: () => void;
}

const RestaurantContext = createContext<RestaurantContextValue | null>(null);

function loadInitialDb(): RestaurantDatabase {
  const seed = createSeedDatabase();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed;
    const parsed = JSON.parse(raw) as Partial<RestaurantDatabase>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.menuItems)) {
      return seed;
    }
    return {
      ...seed,
      ...parsed,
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
      },
      units: Array.isArray(parsed.units) && parsed.units.length > 0 ? parsed.units : seed.units,
      festivals: Array.isArray(parsed.festivals) ? parsed.festivals : seed.festivals,
      treasuryVouchers: Array.isArray(parsed.treasuryVouchers) ? parsed.treasuryVouchers : seed.treasuryVouchers,
      baleMessages: Array.isArray(parsed.baleMessages) ? parsed.baleMessages : seed.baleMessages,
      users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : seed.users,
      activeUserId:
        typeof parsed.activeUserId === 'string' &&
        (Array.isArray(parsed.users) ? parsed.users : seed.users).some((u) => u.id === parsed.activeUserId)
          ? parsed.activeUserId
          : seed.activeUserId,
      voidRequests: Array.isArray(parsed.voidRequests) ? parsed.voidRequests : seed.voidRequests,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : seed.auditLogs,
      accounts: Array.isArray(parsed.accounts) && parsed.accounts.length > 0 ? parsed.accounts : DEFAULT_ACCOUNTS,
      journalEntries: Array.isArray(parsed.journalEntries) ? parsed.journalEntries : seed.journalEntries,
      taxInvoices: Array.isArray(parsed.taxInvoices) ? parsed.taxInvoices : seed.taxInvoices,
      taxPurchases: Array.isArray(parsed.taxPurchases) ? parsed.taxPurchases : seed.taxPurchases,
      waiters: Array.isArray(parsed.waiters) && parsed.waiters.length > 0 ? parsed.waiters : seed.waiters,
      branches: Array.isArray(parsed.branches) && parsed.branches.length > 0 ? parsed.branches : seed.branches,
      warehouses: Array.isArray(parsed.warehouses) && parsed.warehouses.length > 0 ? parsed.warehouses : seed.warehouses,
      corporateClients: Array.isArray(parsed.corporateClients) ? parsed.corporateClients : seed.corporateClients,
      mealPlans: Array.isArray(parsed.mealPlans) ? parsed.mealPlans : seed.mealPlans,
      warehouseDocs: Array.isArray(parsed.warehouseDocs) ? parsed.warehouseDocs : seed.warehouseDocs,
      stocktakes: Array.isArray(parsed.stocktakes) ? parsed.stocktakes : seed.stocktakes,
      purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : seed.purchaseOrders,
      couriers: Array.isArray(parsed.couriers) && parsed.couriers.length > 0 ? parsed.couriers : seed.couriers,
      courierSettlements: Array.isArray(parsed.courierSettlements) ? parsed.courierSettlements : seed.courierSettlements,
    } as RestaurantDatabase;
  } catch {
    return seed;
  }
}

export function RestaurantProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<RestaurantDatabase>(() => loadInitialDb());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activePrintTickets, setActivePrintTickets] = useState<PrintTicket[] | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const isRemoteUpdateRef = useRef(false);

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
        const serviceCharge =
          input.type === 'dine_in'
            ? Math.round((netBeforeCharges * prev.settings.serviceChargePercent) / 100)
            : 0;
        const deliveryFee =
          input.type === 'delivery' ? Math.max(0, Number(input.deliveryFee) || 0) : 0;
        const tax = Math.round((netBeforeCharges * prev.settings.taxPercent) / 100);
        const total = netBeforeCharges + serviceCharge + tax + deliveryFee;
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

        // Mark table as occupied for dine-in
        const tables = table
          ? prev.tables.map((t) =>
              t.id === table.id ? { ...t, status: 'occupied' as const, currentOrderId: orderId } : t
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

      const stationCount = createdResult.tickets.filter((t) => !t.isCustomerReceipt).length;
      const baleNote = createdResult.baleMessage
        ? ` فاکتور بله برای ${createdResult.baleMessage.phone} آماده ارسال شد.`
        : '';
      notify(
        `سفارش ${createdResult.order.orderNumber} ثبت شد، مواد اولیه کسر گردید و ${stationCount} فیش کانتر صادر شد.${baleNote}`
      );
      return createdResult;
    },
    [notify]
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
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === tableId
              ? { ...t, status: 'available' as const, currentOrderId: undefined, currentReservationId: undefined }
              : t
          ),
          orders: table.currentOrderId
            ? prev.orders.map((o) => (o.id === table.currentOrderId ? { ...o, status: 'completed' as const } : o))
            : prev.orders,
        };
      });
      notify('میز تسویه و آزاد شد.');
    },
    [notify]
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
              ? { ...t, status: 'available' as const, currentReservationId: undefined }
              : t;
          }
          if (status === 'seated') {
            return { ...t, status: 'occupied' as const, currentReservationId: reservationId };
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
        const parsed = JSON.parse(jsonText) as RestaurantDatabase;
        if (!parsed || !Array.isArray(parsed.menuItems) || !Array.isArray(parsed.ingredients)) {
          notify('ساختار فایل پشتیبان معتبر نیست.', 'error');
          return false;
        }
        setDb(parsed);
        notify('پشتیبان اطلاعات با موفقیت بازیابی شد.');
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

  const addAccount = useCallback(
    (account: Omit<Account, 'isSystem'>) => {
      setDb((prev) => {
        if (prev.accounts.some((a) => a.code === account.code)) {
          return prev;
        }
        return {
          ...prev,
          accounts: [...prev.accounts, { ...account, isSystem: false }].sort((a, b) =>
            a.code.localeCompare(b.code)
          ),
        };
      });
      notify('حساب جدید به کدینگ حسابداری افزوده شد.');
    },
    [notify]
  );

  const addJournalEntry: RestaurantContextValue['addJournalEntry'] = useCallback(
    (entry) => {
      const totalDebit = entry.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const totalCredit = entry.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
      if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 1) {
        notify('سند نامتوازن است! جمع بدهکار و بستانکار باید دقیقاً برابر باشد.', 'error');
        return false;
      }
      setDb((prev) => {
        const nextNum =
          prev.journalEntries.reduce((max, e) => {
            const n = parseInt(e.entryNumber, 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0) + 1;
        const created: JournalEntry = {
          id: makeId('je'),
          entryNumber: String(nextNum),
          date: entry.date,
          createdAt: new Date().toISOString(),
          description: entry.description,
          source: entry.source,
          reference: entry.reference,
          lines: entry.lines.filter((l) => l.debit > 0 || l.credit > 0),
          createdBy: prev.settings.operatorName,
        };
        return { ...prev, journalEntries: [created, ...prev.journalEntries] };
      });
      notify('سند حسابداری دوطرفه با موفقیت ثبت شد.');
      return true;
    },
    [notify]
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
        const doc: WarehouseDocument = {
          id: makeId('wd'),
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
        };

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
      notify('سند انبار ثبت شد و موجودی و اسناد حسابداری خودکار به‌روزرسانی گردید.');
    },
    [notify]
  );

  const createPurchaseOrder: RestaurantContextValue['createPurchaseOrder'] = useCallback(
    (input) => {
      if (!input.lines.length) return;
      setDb((prev) => {
        const subtotal = input.lines.reduce((s, l) => s + l.totalCost, 0);
        const vatAmount = input.includeVat ? Math.round((subtotal * prev.settings.taxPercent) / 100) : 0;
        const po: PurchaseOrder = {
          id: makeId('po'),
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
        };
        return { ...prev, purchaseOrders: [po, ...prev.purchaseOrders] };
      });
      notify('سفارش خرید کالا ثبت شد.');
    },
    [notify]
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
      setDb((prev) => {
        const nowIso = new Date().toISOString();
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const accMap = new Map(prev.accounts.map((a) => [a.code, a.name]));
        const prefix = input.type === 'receipt' ? 'RC' : 'PY';
        const voucherNumber = `${prefix}-${501 + prev.treasuryVouchers.length}`;
        const contraName = accMap.get(input.contraAccountCode) || input.contraAccountCode;
        const cashBankName = accMap.get(input.cashBankAccountCode) || 'بانک / صندوق';

        const voucher: TreasuryVoucher = {
          id: makeId('tv'),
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
      notify(
        input.type === 'receipt'
          ? 'سند دریافت ثبت شد و قید حسابداری دوطرفه به‌طور خودکار صادر گردید.'
          : 'سند پرداخت ثبت شد و قید حسابداری دوطرفه به‌طور خودکار صادر گردید.'
      );
    },
    [notify]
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

  const switchActiveUser = useCallback(
    (userId: string) => {
      const target = db.users.find((u) => u.id === userId);
      if (!target) return;
      setDb((prev) => ({
        ...prev,
        activeUserId: userId,
        settings: { ...prev.settings, operatorName: target.fullName },
      }));
      notify(`کاربر فعال به «${target.fullName}» تغییر یافت.`, 'info');
    },
    [db.users, notify]
  );

  const upsertUser = useCallback(
    (user: Omit<SystemUser, 'id'> & { id?: string }) => {
      setDb((prev) => {
        const actor = prev.users.find((u) => u.id === prev.activeUserId);
        const users = user.id
          ? prev.users.map((u) => (u.id === user.id ? ({ ...user, id: user.id } as SystemUser) : u))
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
      paymentStatus?: OrderPaymentStatus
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
              paymentStatus: paymentStatus || o.paymentStatus || 'cod',
              total: Math.max(0, o.total + feeDiff),
              statusHistory: [
                ...(o.statusHistory || []),
                {
                  status: o.status,
                  at,
                  by: actorName,
                  note: courier ? `تخصیص به پیک ${courier.name} (کرایه ${nextFee.toLocaleString('fa-IR')} ت)` : 'پیک برداشته شد',
                },
              ],
            };
          }),
        };
      });
      notify('اطلاعات پیک و هزینه ارسال سفارش ثبت شد.');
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
      notify('وضعیت ارسال پیک به‌روزرسانی شد.');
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
      notify('تسویه حساب پیک ثبت و سند حسابداری آن به‌صورت خودکار صادر شد.');
    },
    [notify]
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

  const value = useMemo<RestaurantContextValue>(
    () => ({
      db,
      activeUser,
      toasts,
      dismissToast,
      notify,
      activePrintTickets,
      openPrintPreview,
      closePrintPreview,
      placeOrder,
      updateOrderStatus,
      settleTable,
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
      addJournalEntry,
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
      switchActiveUser,
      upsertUser,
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
      updateSettings,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
    }),
    [
      db,
      activeUser,
      toasts,
      dismissToast,
      notify,
      activePrintTickets,
      openPrintPreview,
      closePrintPreview,
      placeOrder,
      updateOrderStatus,
      settleTable,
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
      addJournalEntry,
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
      switchActiveUser,
      upsertUser,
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
      updateSettings,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
    ]
  );

  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
}

export function useRestaurant(): RestaurantContextValue {
  const ctx = useContext(RestaurantContext);
  if (!ctx) throw new Error('useRestaurant must be used inside RestaurantProvider');
  return ctx;
}
