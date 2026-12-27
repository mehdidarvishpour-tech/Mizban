import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedDatabase } from '../data/seedData';
import type {
  CampaignLog,
  Customer,
  DiningTable,
  Ingredient,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PrintStation,
  PrintTicket,
  ProductionBatch,
  Reservation,
  ReservationStatus,
  RestaurantDatabase,
  RestaurantSettings,
  StockMovement,
  StockMovementType,
  TicketStatus,
} from '../types/restaurant';
import {
  calculateOrderItemsCost,
  calculateRecipeCost,
  makeId,
  resolveLoyaltyTier,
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
}

export interface PlaceOrderResult {
  order: Order;
  tickets: PrintTicket[];
}

interface RestaurantContextValue {
  db: RestaurantDatabase;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  activePrintTickets: PrintTicket[] | null;
  openPrintPreview: (tickets: PrintTicket[]) => void;
  closePrintPreview: () => void;

  // Orders & POS
  placeOrder: (input: PlaceOrderInput) => PlaceOrderResult;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  settleTable: (tableId: string) => void;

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

  // Settings & Backup
  updateSettings: (patch: Partial<RestaurantSettings>) => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => boolean;
  resetDemoData: () => void;
}

const RestaurantContext = createContext<RestaurantContextValue | null>(null);

function loadInitialDb(): RestaurantDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedDatabase();
    const parsed = JSON.parse(raw) as RestaurantDatabase;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.menuItems)) {
      return createSeedDatabase();
    }
    return parsed;
  } catch {
    return createSeedDatabase();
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
        const tax = Math.round((netBeforeCharges * prev.settings.taxPercent) / 100);
        const total = netBeforeCharges + serviceCharge + tax;
        const totalCost = calculateOrderItemsCost(enrichedItems);

        const pointsEarned =
          prev.settings.spendPerPoint > 0 && (linkedCustomer || input.customerPhone?.trim())
            ? Math.floor(total / prev.settings.spendPerPoint)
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
          pointsEarned,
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
            total,
            paymentMethod: input.paymentMethod,
            note: input.note,
          });
        }

        // Mark table as occupied for dine-in
        const tables = table
          ? prev.tables.map((t) =>
              t.id === table.id ? { ...t, status: 'occupied' as const, currentOrderId: orderId } : t
            )
          : prev.tables;

        createdResult = { order, tickets: generatedTickets };

        return {
          ...prev,
          orders: [order, ...prev.orders],
          tickets: [...generatedTickets, ...prev.tickets],
          ingredients,
          stockMovements: [...newMovements, ...prev.stockMovements],
          customers,
          tables,
        };
      });

      const stationCount = createdResult.tickets.filter((t) => !t.isCustomerReceipt).length;
      notify(
        `سفارش ${createdResult.order.orderNumber} ثبت شد، مواد اولیه کسر گردید و ${stationCount} فیش کانتر صادر شد.`
      );
      return createdResult;
    },
    [notify]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      setDb((prev) => {
        const order = prev.orders.find((o) => o.id === orderId);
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
          orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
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

  const value = useMemo<RestaurantContextValue>(
    () => ({
      db,
      toasts,
      dismissToast,
      notify,
      activePrintTickets,
      openPrintPreview,
      closePrintPreview,
      placeOrder,
      updateOrderStatus,
      settleTable,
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
      updateSettings,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
    }),
    [
      db,
      toasts,
      dismissToast,
      notify,
      activePrintTickets,
      openPrintPreview,
      closePrintPreview,
      placeOrder,
      updateOrderStatus,
      settleTable,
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
