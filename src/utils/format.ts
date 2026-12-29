import type {
  AccountType,
  Ingredient,
  JournalEntrySource,
  LoyaltyTier,
  OrderItem,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  ReservationStatus,
  StockMovementType,
  TableStatus,
  TaxInvoicePattern,
  TaxInvoiceStatus,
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
  waiter_android: 'سفارشگیر اندروید',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'دریافت‌شده',
  preparing: 'در حال آماده‌سازی',
  ready: 'آماده تحویل',
  out_for_delivery: 'در حال ارسال با پیک',
  delivered: 'تحویل‌شده به مشتری',
  completed: 'تکمیل و تسویه',
  cancelled: 'لغو شده',
};

export const COURIER_STATUS_LABELS: Record<'unassigned' | 'assigned' | 'picked_up' | 'delivered' | 'returned', string> = {
  unassigned: 'بدون پیک',
  assigned: 'تخصیص به پیک',
  picked_up: 'تحویل پیک شد',
  delivered: 'تحویل به مشتری',
  returned: 'برگشتی',
};

export const PAYMENT_STATUS_LABELS: Record<'unpaid' | 'paid' | 'cod', string> = {
  unpaid: 'تسویه‌نشده',
  paid: 'پرداخت‌شده',
  cod: 'پرداخت در محل (پیک)',
};

export const AMENDMENT_TYPE_LABELS: Record<'added' | 'removed' | 'qty_changed' | 'note_changed', string> = {
  added: 'اضافه‌شده',
  removed: 'حذف‌شده',
  qty_changed: 'تغییر تعداد',
  note_changed: 'تغییر یادداشت',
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

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset: 'دارایی',
  liability: 'بدهی',
  equity: 'حقوق صاحبان سهام',
  revenue: 'درآمد',
  expense: 'هزینه',
};

export const JOURNAL_SOURCE_LABELS: Record<JournalEntrySource, string> = {
  sale: 'فروش صندوق/کیوسک',
  cogs: 'بهای تمام‌شده فروش',
  purchase: 'خرید انبار',
  receipt: 'سند دریافت',
  payment: 'سند پرداخت',
  expense: 'هزینه عملیاتی',
  manual: 'سند دستی',
  tax_payment: 'پرداخت مالیات',
  waste: 'ضایعات انبار',
  void_reversal: 'سند معکوس ابطال فاکتور',
  courier_settlement: 'تسویه حساب با پیک',
  sales_return: 'برگشت از فروش',
  purchase_return: 'برگشت از خرید',
  table_overtime: 'هزینه مازاد اشغال میز',
  live_music: 'ورودی موسیقی زنده',
  amendment: 'سند اصلاحی',
};

export const TAX_PATTERN_LABELS: Record<TaxInvoicePattern, string> = {
  type_1: 'نوع ۱ (دارای خریدار)',
  type_2: 'نوع ۲ (مصرف‌کننده نهایی)',
};

export const TAX_STATUS_LABELS: Record<TaxInvoiceStatus, string> = {
  draft: 'پیش‌نویس',
  sent: 'ارسال‌شده به سامانه',
  cancelled: 'ابطال‌شده',
};

/**
 * Generates a realistic 22-character Moadian Tax ID:
 * [6-char memory ID][5-hex day epoch][10-hex serial][1-digit check]
 */
export function generateTaxId(fiscalMemoryId: string, serialNumber: number): string {
  const mem = (fiscalMemoryId || 'A12B34').toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(6, '0').slice(0, 6);
  const days = Math.floor(Date.now() / 86_400_000);
  const daysHex = days.toString(16).toUpperCase().padStart(5, '0').slice(-5);
  const serialHex = Math.max(1, serialNumber).toString(16).toUpperCase().padStart(10, '0').slice(-10);
  const raw = `${mem}${daysHex}${serialHex}`;
  let sum = 0;
  for (let i = 0; i < raw.length; i++) {
    sum += raw.charCodeAt(i) * (i + 1);
  }
  const check = sum % 10;
  return `${raw}${check}`;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const WAREHOUSE_TYPE_LABELS: Record<'central' | 'kitchen' | 'cold_room' | 'bar' | 'branch_store', string> = {
  central: 'انبار مرکزی خشک',
  kitchen: 'انبار آشپزخانه',
  cold_room: 'سردخانه',
  bar: 'انبار بار و کافه',
  branch_store: 'انبار شعبه',
};

export const WAREHOUSE_DOC_LABELS: Record<'receipt' | 'issue' | 'transfer' | 'waste', string> = {
  receipt: 'رسید ورود کالا',
  issue: 'حواله خروج مصرفی',
  transfer: 'حواله انتقال بین انبارها',
  waste: 'سند ضایعات و دورریز',
};

export const MEAL_PLAN_STATUS_LABELS: Record<'draft' | 'announced' | 'in_production' | 'delivered', string> = {
  draft: 'پیش‌نویس برنامه',
  announced: 'اعلام‌شده به سازمان',
  in_production: 'در حال آماده‌سازی',
  delivered: 'تحویل و فاکتور‌شده',
};

export const PO_STATUS_LABELS: Record<'ordered' | 'received' | 'cancelled', string> = {
  ordered: 'سفارش‌داده‌شده',
  received: 'رسید و تحویل‌شده',
  cancelled: 'لغوشده',
};

export function addDaysIso(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const TREASURY_METHOD_LABELS: Record<'cash' | 'card_to_card' | 'pos' | 'bank_transfer' | 'cheque', string> = {
  cash: 'نقدی',
  card_to_card: 'کارت‌به‌کارت',
  pos: 'کارتخوان پوز',
  bank_transfer: 'حواله بانکی (پایا/ساتنا)',
  cheque: 'چک',
};

export const USER_ROLE_LABELS: Record<'admin' | 'manager' | 'cashier' | 'accountant' | 'warehouse' | 'waiter', string> = {
  admin: 'مدیر سیستم (ادمین)',
  manager: 'مدیریت رستوران',
  cashier: 'صندوقدار',
  accountant: 'حسابدار',
  warehouse: 'انباردار',
  waiter: 'سالن‌دار / سفارش‌گیر',
};

export const VOID_STATUS_LABELS: Record<'pending' | 'approved' | 'rejected', string> = {
  pending: 'در انتظار تأیید مدیریت',
  approved: 'تأیید و ابطال شد',
  rejected: 'رد شده',
};

export const BALE_STATUS_LABELS: Record<'queued' | 'sent' | 'opened', string> = {
  queued: 'آماده ارسال به بله',
  sent: 'ارسال‌شده به بله',
  opened: 'بازشده در پیام‌رسان بله',
};

export function normalizeIranPhoneForBale(phone: string): string {
  const latin = toLatinDigits(phone || '').replace(/[^\d]/g, '');
  if (latin.startsWith('0098')) return `98${latin.slice(4)}`;
  if (latin.startsWith('98')) return latin;
  if (latin.startsWith('0')) return `98${latin.slice(1)}`;
  return latin;
}

export function buildBaleInvoiceMessage(params: {
  restaurantName: string;
  orderNumber: string;
  customerName: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  subtotal: number;
  discount: number;
  serviceCharge: number;
  tax: number;
  total: number;
  pointsEarned: number;
  loyaltyRedeemedAmount: number;
  template?: string;
}): string {
  const itemsText = params.items
    .map((it) => `• ${it.name} × ${formatNumber(it.quantity)} = ${formatToman(it.unitPrice * it.quantity)}`)
    .join('\n');

  const lines: string[] = [
    `🧾 فاکتور رسمی ${params.restaurantName}`,
    `شماره فاکتور: #${params.orderNumber}`,
    `مشتری گرامی: ${params.customerName}`,
    `--------------------`,
    itemsText,
    `--------------------`,
    `جمع اقلام: ${formatToman(params.subtotal)}`,
  ];
  if (params.discount > 0) lines.push(`تخفیف / جشنواره: -${formatToman(params.discount)}`);
  if (params.loyaltyRedeemedAmount > 0) lines.push(`کسر از امتیاز باشگاه: -${formatToman(params.loyaltyRedeemedAmount)}`);
  if (params.serviceCharge > 0) lines.push(`حق سرویس: ${formatToman(params.serviceCharge)}`);
  if (params.tax > 0) lines.push(`مالیات بر ارزش افزوده: ${formatToman(params.tax)}`);
  lines.push(`مبلغ نهایی پرداختی: ${formatToman(params.total)}`);
  if (params.pointsEarned > 0) lines.push(`🎁 امتیاز دریافتی از این خرید: +${formatNumber(params.pointsEarned)} امتیاز`);
  if (params.template?.trim()) {
    lines.push('', params.template.trim());
  } else {
    lines.push('', 'از انتخاب و همراهی شما سپاسگزاریم.');
  }
  return lines.join('\n');
}

export const ACCOUNT_LEVEL_LABELS: Record<'group' | 'general' | 'subsidiary' | 'detail', string> = {
  group: 'گروه حساب',
  general: 'حساب کل',
  subsidiary: 'حساب معین',
  detail: 'حساب تفصیلی',
};

export const CHEQUE_TYPE_LABELS: Record<'receivable' | 'payable', string> = {
  receivable: 'چک دریافتنی',
  payable: 'چک پرداختنی',
};

export const CHEQUE_STATUS_LABELS: Record<'pending' | 'deposited' | 'cleared' | 'bounced' | 'returned', string> = {
  pending: 'در جریان / صندوق',
  deposited: 'واگذارشده به بانک',
  cleared: 'وصول / پاس‌شده',
  bounced: 'برگشتی',
  returned: 'عودت‌داده‌شده',
};

export const PRINT_DOC_TYPE_LABELS: Record<
  'sale_invoice' | 'kitchen_ticket' | 'warehouse_voucher' | 'journal_entry' | 'treasury_voucher' | 'tax_invoice',
  string
> = {
  sale_invoice: 'فاکتور فروش',
  kitchen_ticket: 'فیش آشپزخانه',
  warehouse_voucher: 'حواله و رسید انبار',
  journal_entry: 'سند حسابداری دوطرفه',
  treasury_voucher: 'قبض دریافت و پرداخت خزانه',
  tax_invoice: 'صورتحساب مالیاتی (مودیان)',
};

export const WORKBENCH_KIND_LABELS: Record<
  'journal_entry' | 'order' | 'treasury_voucher' | 'warehouse_doc' | 'purchase_order' | 'tax_invoice',
  string
> = {
  journal_entry: 'سند حسابداری',
  order: 'فاکتور فروش',
  treasury_voucher: 'سند خزانه',
  warehouse_doc: 'سند انبار (رسید/حواله)',
  purchase_order: 'فاکتور خرید',
  tax_invoice: 'صورتحساب مالیاتی',
};

export const SYNC_STATUS_LABELS: Record<'queued_offline' | 'sending' | 'committed' | 'failed', string> = {
  queued_offline: 'در صف آفلاین',
  sending: 'در حال ارسال به SQL',
  committed: 'ثبت نهایی شده',
  failed: 'خطا در ارسال',
};

export const SYNC_OP_KIND_LABELS: Record<
  | 'order'
  | 'table_settlement'
  | 'journal_entry'
  | 'warehouse_doc'
  | 'purchase_order'
  | 'treasury_voucher'
  | 'tax_invoice'
  | 'sales_return'
  | 'purchase_return'
  | 'tax_amendment'
  | 'voucher_amendment'
  | 'courier_settlement',
  string
> = {
  order: 'سفارش / فاکتور فروش',
  table_settlement: 'تسویه میز سالن',
  journal_entry: 'سند حسابداری',
  warehouse_doc: 'سند انبار (رسید/حواله)',
  purchase_order: 'فاکتور خرید',
  treasury_voucher: 'سند خزانه',
  tax_invoice: 'صورتحساب مالیاتی',
  sales_return: 'برگشت از فروش',
  purchase_return: 'برگشت از خرید',
  tax_amendment: 'اصلاحیه مالیاتی مودیان',
  voucher_amendment: 'اصلاحیه حواله/سند انبار',
  courier_settlement: 'تسویه پیک',
};

export const RETURN_TYPE_LABELS: Record<'sales_return' | 'purchase_return', string> = {
  sales_return: 'برگشت از فروش',
  purchase_return: 'برگشت از خرید',
};

export function calculateTableOvertimeFee(
  seatedAtIso: string | undefined,
  settings?: {
    enabled: boolean;
    freeMinutes: number;
    extraBlockMinutes: number;
    extraFeePerBlock: number;
  },
  nowMs = Date.now()
): { elapsedMinutes: number; overtimeMinutes: number; blocks: number; fee: number } {
  if (!seatedAtIso) return { elapsedMinutes: 0, overtimeMinutes: 0, blocks: 0, fee: 0 };
  const startMs = new Date(seatedAtIso).getTime();
  if (!Number.isFinite(startMs)) return { elapsedMinutes: 0, overtimeMinutes: 0, blocks: 0, fee: 0 };
  const elapsedMinutes = Math.max(0, Math.floor((nowMs - startMs) / 60_000));
  if (!settings || !settings.enabled) {
    return { elapsedMinutes, overtimeMinutes: 0, blocks: 0, fee: 0 };
  }
  const overtimeMinutes = Math.max(0, elapsedMinutes - Math.max(0, settings.freeMinutes));
  if (overtimeMinutes <= 0) {
    return { elapsedMinutes, overtimeMinutes: 0, blocks: 0, fee: 0 };
  }
  const blockSize = Math.max(1, settings.extraBlockMinutes || 30);
  const blocks = Math.ceil(overtimeMinutes / blockSize);
  const fee = blocks * Math.max(0, settings.extraFeePerBlock || 0);
  return { elapsedMinutes, overtimeMinutes, blocks, fee };
}

export function formatDurationMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${formatNumber(mins)} دقیقه`;
  if (mins === 0) return `${formatNumber(hrs)} ساعت`;
  return `${formatNumber(hrs)} ساعت و ${formatNumber(mins)} دقیقه`;
}
