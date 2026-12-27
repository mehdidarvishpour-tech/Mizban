export type AppView =
  | 'dashboard'
  | 'pos'
  | 'kiosk'
  | 'menu'
  | 'kds'
  | 'inventory'
  | 'crm'
  | 'reservations'
  | 'settings';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type OrderSource = 'pos' | 'kiosk' | 'digital_menu';
export type PaymentMethod = 'card_pos' | 'cash' | 'loyalty' | 'mixed';
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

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

export type IngredientUnit = 'گرم' | 'کیلوگرم' | 'میلی‌لیتر' | 'لیتر' | 'عدد' | 'بسته';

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
  pointsEarned: number;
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
  paymentMethod?: PaymentMethod;
  note?: string;
}

export type LoyaltyTier = 'برنزی' | 'نقره‌ای' | 'طلایی' | 'VIP';

export interface Customer {
  id: string;
  name: string;
  phone: string;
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
}

export interface RestaurantDatabase {
  version: number;
  settings: RestaurantSettings;
  stations: PrintStation[];
  categories: MenuCategory[];
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  tables: DiningTable[];
  customers: Customer[];
  campaigns: CampaignLog[];
  orders: Order[];
  tickets: PrintTicket[];
  reservations: Reservation[];
  stockMovements: StockMovement[];
  productionBatches: ProductionBatch[];
}
