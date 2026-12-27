export type AppView =
  | 'dashboard'
  | 'pos'
  | 'waiter'
  | 'kiosk'
  | 'menu'
  | 'kds'
  | 'corporate'
  | 'inventory'
  | 'procurement'
  | 'stocktake'
  | 'accounting'
  | 'tax'
  | 'crm'
  | 'reservations'
  | 'dispatch'
  | 'users'
  | 'database'
  | 'settings';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type OrderSource = 'pos' | 'kiosk' | 'digital_menu' | 'waiter_android';
export type PaymentMethod = 'card_pos' | 'cash' | 'loyalty' | 'mixed';
export type OrderStatus =
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'completed'
  | 'cancelled';

export type CourierDeliveryStatus = 'unassigned' | 'assigned' | 'picked_up' | 'delivered' | 'returned';
export type OrderPaymentStatus = 'unpaid' | 'paid' | 'cod';

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  at: string;
  by: string;
  note?: string;
}

export interface AmendmentChange {
  type: 'added' | 'removed' | 'qty_changed' | 'note_changed';
  itemName: string;
  oldQty?: number;
  newQty?: number;
  oldNote?: string;
  newNote?: string;
  stationId: string;
}

export type PrintStationId = string;

export interface PrintStation {
  id: PrintStationId;
  name: string;
  role: 'cashier' | 'kitchen' | 'grill' | 'oven' | 'cold_bar' | 'custom';
  connection: 'lan' | 'bluetooth' | 'usb' | 'browser';
  address: string;
  paperWidth: '80mm' | '58mm';
  copies: number;
  active: boolean;
}

export interface ModifierOption {
  id: string;
  name: string;
  priceDelta: number;
}

export interface ModifierGroup {
  id: string;
  title: string;
  required?: boolean;
  options: ModifierOption[];
}

export interface MenuCategory {
  id: string;
  name: string;
  sortOrder: number;
  defaultStationId: PrintStationId;
}

export interface RecipeIngredientLine {
  ingredientId: string;
  quantity: number; // in the ingredient's base unit (kg, g, l, pcs, etc.)
}

export interface MenuItem {
  id: string;
  sku: string;
  name: string;
  subtitle?: string;
  categoryId: string;
  price: number;
  stationId: PrintStationId;
  prepMinutes: number;
  description: string;
  image?: string;
  available: boolean;
  showInKiosk: boolean;
  showInDigitalMenu: boolean;
  modifiers?: ModifierGroup[];
  recipe: RecipeIngredientLine[];
}

export type IngredientUnit = string;

export interface MeasurementUnit {
  id: string;
  name: string;
  symbol: string;
  category: 'وزن' | 'حجم' | 'شمارشی' | 'بسته‌بندی';
  description?: string;
}

export interface Ingredient {
  id: string;
  sku: string;
  name: string;
  unit: IngredientUnit;
  stock: number;
  minStock: number;
  unitCost: number; // cost per 1 unit in Tomans
  supplier: string;
  isSemiFinished?: boolean;
  /** Optional formulation when converting raw ingredients into a semi-finished prep item */
  productionYield?: number;
  productionRecipe?: RecipeIngredientLine[];
}

export type StockMovementType = 'purchase' | 'sale_deduction' | 'production_in' | 'production_out' | 'waste' | 'adjustment';

export interface StockMovement {
  id: string;
  createdAt: string;
  ingredientId: string;
  ingredientName: string;
  type: StockMovementType;
  quantityChange: number; // positive for IN, negative for OUT
  unit: IngredientUnit;
  unitCost: number;
  reference: string;
  note?: string;
}

export interface ProductionBatch {
  id: string;
  batchCode: string;
  createdAt: string;
  targetIngredientId: string;
  targetName: string;
  outputQuantity: number;
  outputUnit: IngredientUnit;
  totalMaterialCost: number;
  consumed: { ingredientId: string; name: string; quantity: number; unit: IngredientUnit; cost: number }[];
  operator: string;
  note?: string;
}

export interface OrderItem {
  lineId: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stationId: PrintStationId;
  selectedModifiers: { groupTitle: string; optionName: string; priceDelta: number }[];
  note?: string;
  unitCost: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  createdAt: string;
  type: OrderType;
  source: OrderSource;
  status: OrderStatus;
  tableId?: string;
  tableName?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  loyaltyRedeemedPoints: number;
  loyaltyRedeemedAmount: number;
  serviceCharge: number;
  tax: number;
  total: number;
  totalCost: number;
  paymentMethod: PaymentMethod;
  paidCash?: number;
  paidCard?: number;
  note?: string;
  waiterName?: string;
  pointsEarned: number;
  deliveryAddress?: string;
  deliveryFee?: number;
  courierId?: string;
  courierName?: string;
  courierStatus?: CourierDeliveryStatus;
  paymentStatus?: OrderPaymentStatus;
  courierSettled?: boolean;
  courierSettlementId?: string;
  revisionNumber?: number;
  lastAmendedAt?: string;
  lastAmendedBy?: string;
  statusHistory?: OrderStatusHistoryEntry[];
}

export type TicketStatus = 'queued' | 'printing' | 'printed' | 'preparing' | 'ready' | 'served';

export interface PrintTicket {
  id: string;
  ticketCode: string;
  orderId: string;
  orderNumber: string;
  orderType: OrderType;
  orderSource: OrderSource;
  tableName?: string;
  customerName?: string;
  stationId: PrintStationId;
  stationName: string;
  isCustomerReceipt: boolean;
  createdAt: string;
  status: TicketStatus;
  printCount: number;
  items: {
    name: string;
    quantity: number;
    modifiers: string[];
    note?: string;
    unitPrice?: number;
  }[];
  total?: number;
  subtotal?: number;
  discount?: number;
  tax?: number;
  serviceCharge?: number;
  deliveryFee?: number;
  deliveryAddress?: string;
  courierName?: string;
  paymentMethod?: PaymentMethod;
  waiterName?: string;
  note?: string;
  isAmendment?: boolean;
  revisionNumber?: number;
  amendedBy?: string;
  amendmentReason?: string;
  amendmentChanges?: AmendmentChange[];
}

export type LoyaltyTier = 'برنزی' | 'نقره‌ای' | 'طلایی' | 'VIP';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  baleId?: string;
  birthday?: string;
  tier: LoyaltyTier;
  points: number;
  totalSpent: number;
  visitCount: number;
  lastVisit?: string;
  favoriteItem?: string;
  notes?: string;
  createdAt: string;
}

export interface CampaignLog {
  id: string;
  createdAt: string;
  title: string;
  segment: string;
  recipientCount: number;
  message: string;
}

export type TableZone = 'سالن اصلی' | 'تراس و فضای باز' | 'اتاق VIP';
export type TableStatus = 'available' | 'occupied' | 'reserved';

export interface DiningTable {
  id: string;
  code: string;
  name: string;
  zone: TableZone;
  capacity: number;
  status: TableStatus;
  currentOrderId?: string;
  currentReservationId?: string;
}

export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'cancelled' | 'no_show';

export interface Reservation {
  id: string;
  code: string;
  guestName: string;
  guestPhone: string;
  partySize: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  tableId: string;
  tableName: string;
  status: ReservationStatus;
  deposit: number;
  notes?: string;
  createdAt: string;
}

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface Account {
  code: string;
  name: string;
  type: AccountType;
  parentCode?: string;
  description?: string;
  isSystem?: boolean;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
}

export type JournalEntrySource =
  | 'sale'
  | 'cogs'
  | 'purchase'
  | 'receipt'
  | 'payment'
  | 'expense'
  | 'manual'
  | 'tax_payment'
  | 'waste'
  | 'void_reversal'
  | 'courier_settlement';

export interface JournalEntry {
  id: string;
  entryNumber: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  description: string;
  source: JournalEntrySource;
  reference?: string;
  lines: JournalLine[];
  createdBy: string;
}

export type TaxInvoicePattern = 'type_1' | 'type_2';
export type TaxInvoiceStatus = 'draft' | 'sent' | 'cancelled';

export interface TaxInvoice {
  id: string;
  taxId: string; // 22-char Moadian unique Tax ID
  invoiceSerial: string;
  orderId?: string;
  orderNumber?: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  pattern: TaxInvoicePattern;
  buyerName: string;
  buyerNationalId?: string;
  buyerEconomicCode?: string;
  subtotal: number;
  discount: number;
  taxableAmount: number;
  vatRate: number;
  vatAmount: number;
  municipalRate: number;
  municipalAmount: number;
  serviceCharge: number;
  totalAmount: number;
  status: TaxInvoiceStatus;
  notes?: string;
}

export interface TaxPurchase {
  id: string;
  invoiceNumber: string;
  date: string; // YYYY-MM-DD
  supplierName: string;
  supplierEconomicCode?: string;
  description: string;
  taxableAmount: number;
  vatAmount: number;
  totalAmount: number;
  paidAccountCode: string;
  createdAt: string;
}

export interface WaiterProfile {
  id: string;
  name: string;
  role: 'سالن‌دار' | 'سرگارسون' | 'مدیر سالن';
  pinCode: string;
  active: boolean;
}

export interface TaxProfileSettings {
  fiscalMemoryId: string; // 6-char Moadian memory ID
  economicCode: string;
  nationalId: string;
  postalCode: string;
  municipalDutyPercent: number;
  fiscalYear: string;
  autoIssueTaxInvoice: boolean;
}

export type SystemDisplayMode = 'comfortable' | 'compact' | 'touch';
export type PosDisplayMode = 'grid' | 'compact' | 'list';
export type KioskDisplayMode = 'cards' | 'editorial' | 'list';

export interface DisplayModeSettings {
  system: SystemDisplayMode;
  pos: PosDisplayMode;
  kiosk: KioskDisplayMode;
}

export interface RestaurantSettings {
  name: string;
  branch: string;
  phone: string;
  address: string;
  receiptFooter: string;
  taxPercent: number;
  serviceChargePercent: number;
  /** How many Tomans earned per 1 loyalty point */
  spendPerPoint: number;
  /** Monetary value in Tomans of 1 redeemed point */
  pointValue: number;
  kioskEnabled: boolean;
  digitalMenuBaseUrl: string;
  operatorName: string;
  taxProfile?: TaxProfileSettings;
  baleAutoSend: boolean;
  baleMessageTemplate: string;
  displayModes: DisplayModeSettings;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  manager: string;
  active: boolean;
}

export type WarehouseType = 'central' | 'kitchen' | 'cold_room' | 'bar' | 'branch_store';

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  branchId: string;
  type: WarehouseType;
  manager: string;
  active: boolean;
}

export interface CorporateClient {
  id: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  economicCode?: string;
  employeeCount: number;
  subsidyPercent: number; // company-covered %
  creditLimit: number;
  active: boolean;
  notes?: string;
}

export type MealType = 'صبحانه' | 'ناهار' | 'شام' | 'میان‌وعده';
export type MealPlanStatus = 'draft' | 'announced' | 'in_production' | 'delivered';

export interface MealPlanSlot {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: string;
  mealType: MealType;
  corporateClientId: string;
  corporateClientName: string;
  menuItemId: string;
  menuItemName: string;
  unitPrice: number;
  plannedCount: number;
  confirmedCount: number;
  status: MealPlanStatus;
  announcedAt?: string;
  notes?: string;
}

export type WarehouseDocType = 'receipt' | 'issue' | 'transfer' | 'waste';

export interface WarehouseDocLine {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: IngredientUnit;
  unitCost: number;
  totalCost: number;
}

export interface WarehouseDocument {
  id: string;
  docNumber: string;
  date: string;
  createdAt: string;
  type: WarehouseDocType;
  branchId: string;
  warehouseId: string;
  targetWarehouseId?: string;
  supplierName?: string;
  reason: string;
  lines: WarehouseDocLine[];
  totalValue: number;
  operator: string;
  note?: string;
}

export interface StocktakeLine {
  ingredientId: string;
  ingredientName: string;
  unit: IngredientUnit;
  systemQty: number;
  countedQty: number;
  varianceQty: number;
  unitCost: number;
  varianceValue: number;
}

export interface StocktakeSession {
  id: string;
  code: string;
  date: string;
  createdAt: string;
  warehouseId: string;
  warehouseName: string;
  status: 'counting' | 'approved';
  countedBy: string;
  approvedAt?: string;
  lines: StocktakeLine[];
  netVarianceValue: number;
  note?: string;
}

export type PurchaseOrderStatus = 'ordered' | 'received' | 'cancelled';

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  date: string;
  createdAt: string;
  supplierName: string;
  supplierEconomicCode?: string;
  branchId: string;
  warehouseId: string;
  status: PurchaseOrderStatus;
  paymentAccountCode: string; // 101 cash, 102 bank, 201 AP
  includeVat: boolean;
  lines: WarehouseDocLine[];
  subtotal: number;
  vatAmount: number;
  totalAmount: number;
  receivedAt?: string;
  note?: string;
}

export type TreasuryVoucherType = 'receipt' | 'payment';
export type TreasuryPaymentMethod = 'cash' | 'card_to_card' | 'pos' | 'bank_transfer' | 'cheque';

export interface TreasuryVoucher {
  id: string;
  voucherNumber: string;
  type: TreasuryVoucherType;
  date: string;
  createdAt: string;
  partyName: string;
  amount: number;
  cashBankAccountCode: string; // 101 cash, 102 bank
  contraAccountCode: string; // e.g., 104 AR, 201 AP, 502 salary, 503 rent
  contraAccountName: string;
  method: TreasuryPaymentMethod;
  trackingCode?: string;
  description: string;
  createdBy: string;
}

export interface FestivalCampaign {
  id: string;
  code: string;
  title: string;
  description: string;
  discountPercent: number;
  fixedDiscount: number;
  minOrderAmount: number;
  bonusPointsMultiplier: number; // e.g., 2 means 2x points
  applicableCategoryId?: string; // undefined = all categories
  startDate: string;
  endDate: string;
  active: boolean;
}

export type BaleMessageStatus = 'queued' | 'sent' | 'opened';

export interface BaleMessageLog {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  baleId?: string;
  message: string;
  status: BaleMessageStatus;
  createdAt: string;
  sentAt?: string;
}

export type UserRole = 'admin' | 'manager' | 'cashier' | 'accountant' | 'warehouse' | 'waiter';

export interface UserPermissions {
  canViewReports: boolean;
  canEditMenu: boolean;
  canManageInventory: boolean;
  canAccessAccounting: boolean;
  canManageFestivals: boolean;
  canApproveVoid: boolean;
  canManageUsers: boolean;
}

export interface SystemUser {
  id: string;
  fullName: string;
  username: string;
  role: UserRole;
  pinCode: string;
  active: boolean;
  permissions: UserPermissions;
}

export type VoidRequestStatus = 'pending' | 'approved' | 'rejected';

export interface VoidRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  orderTotal: number;
  customerName?: string;
  requestedBy: string;
  requestedByRole: UserRole;
  requestedAt: string;
  reason: string;
  status: VoidRequestStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface AuditLogEntry {
  id: string;
  createdAt: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entity: string;
  details: string;
}

export type CourierVehicleType = 'موتور' | 'خودرو' | 'دوچرخه' | 'پیک اینترنتی';

export interface Courier {
  id: string;
  name: string;
  phone: string;
  vehicleType: CourierVehicleType;
  plateNumber?: string;
  defaultFee: number;
  active: boolean;
  notes?: string;
}

export interface CourierSettlement {
  id: string;
  settlementNumber: string;
  date: string;
  createdAt: string;
  courierId: string;
  courierName: string;
  orderIds: string[];
  orderNumbers: string[];
  orderCount: number;
  collectedInvoiceTotal: number; // COD amount collected by courier from customers
  totalDeliveryFees: number; // Fees earned by courier
  netAmount: number; // abs(collectedInvoiceTotal - totalDeliveryFees)
  direction: 'courier_pays_restaurant' | 'restaurant_pays_courier' | 'even';
  accountCode: string;
  method: TreasuryPaymentMethod;
  note?: string;
  createdBy: string;
}

export interface RestaurantDatabase {
  version: number;
  settings: RestaurantSettings;
  stations: PrintStation[];
  categories: MenuCategory[];
  units: MeasurementUnit[];
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  tables: DiningTable[];
  customers: Customer[];
  campaigns: CampaignLog[];
  festivals: FestivalCampaign[];
  orders: Order[];
  tickets: PrintTicket[];
  reservations: Reservation[];
  stockMovements: StockMovement[];
  productionBatches: ProductionBatch[];
  accounts: Account[];
  journalEntries: JournalEntry[];
  treasuryVouchers: TreasuryVoucher[];
  taxInvoices: TaxInvoice[];
  taxPurchases: TaxPurchase[];
  waiters: WaiterProfile[];
  branches: Branch[];
  warehouses: Warehouse[];
  corporateClients: CorporateClient[];
  mealPlans: MealPlanSlot[];
  warehouseDocs: WarehouseDocument[];
  stocktakes: StocktakeSession[];
  purchaseOrders: PurchaseOrder[];
  baleMessages: BaleMessageLog[];
  users: SystemUser[];
  activeUserId: string;
  voidRequests: VoidRequest[];
  auditLogs: AuditLogEntry[];
  couriers: Courier[];
  courierSettlements: CourierSettlement[];
}
