import type {
  Ingredient,
  LoyaltyTier,
  OrderItem,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  ReservationStatus,
  StockMovementType,
  TableStatus,
  TicketStatus,
} from '../types/restaurant';

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(safe);
}

export function formatToman(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${new Intl.NumberFormat('fa-IR').format(safe)} تومان`;
}

export function formatShortToman(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return new Intl.NumberFormat('fa-IR').format(safe);
}

export function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '--:--';
  }
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function toLatinDigits(str: string): string {
  return str
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateRecipeCost(
  recipe: { ingredientId: string; quantity: number }[],
  ingredients: Ingredient[]
): number {
  const map = new Map(ingredients.map((i) => [i.id, i]));
  return recipe.reduce((sum, line) => {
    const ing = map.get(line.ingredientId);
    if (!ing) return sum;
    return sum + ing.unitCost * line.quantity;
  }, 0);
}

export function calculateOrderItemsCost(items: OrderItem[]): number {
  return items.reduce((sum, item) => sum + item.unitCost * item.quantity, 0);
}

export function resolveLoyaltyTier(totalSpent: number): LoyaltyTier {
  if (totalSpent >= 12000000) return 'VIP';
  if (totalSpent >= 5000000) return 'طلایی';
  if (totalSpent >= 2000000) return 'نقره‌ای';
  return 'برنزی';
}

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  dine_in: 'سالن',
  takeaway: 'بیرون‌بر',
  delivery: 'پیک و دلیوری',
};

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  pos: 'صندوق و پوز',
  kiosk: 'کیوسک لمسی',
  digital_menu: 'منوی دیجیتال',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'ثبت‌شده',
  preparing: 'در حال آماده‌سازی',
  ready: 'آماده تحویل',
  completed: 'تکمیل و تسویه',
  cancelled: 'لغو شده',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card_pos: 'کارتخوان پوز',
  cash: 'نقدی',
  loyalty: 'اعتبار باشگاه مشتریان',
  mixed: 'پرداخت ترکیبی',
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  queued: 'در صف چاپ',
  printing: 'در حال چاپ',
  printed: 'چاپ شده',
  preparing: 'در حال پخت',
  ready: 'آماده تحویل',
  served: 'تحویل شده',
};

export const TABLE_STATUS_LABELS: Record<TableStatus, string> = {
  available: 'آزاد',
  occupied: 'اشغال',
  reserved: 'رزرو شده',
};

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأیید شده',
  seated: 'حضور یافت',
  cancelled: 'لغو شده',
  no_show: 'عدم حضور',
};

export const STOCK_MOVEMENT_LABELS: Record<StockMovementType, string> = {
  purchase: 'ورود خرید',
  sale_deduction: 'خروج فروش (فرمول)',
  production_in: 'ورود از تولید',
  production_out: 'مصرف در تولید',
  waste: 'ضایعات',
  adjustment: 'اصلاح موجودی',
};

export function formatMinutesAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins === 0) return 'همین الان';
  if (mins < 60) return `${formatNumber(mins)} دقیقه پیش`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${formatNumber(hrs)} ساعت پیش`;
  const days = Math.floor(hrs / 24);
  return `${formatNumber(days)} روز پیش`;
}
