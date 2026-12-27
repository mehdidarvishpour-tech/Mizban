import { useState } from 'react';
import {
  Bike,
  BookOpen,
  Building2,
  CalendarClock,
  ChefHat,
  ClipboardCheck,
  CreditCard,
  Database,
  LayoutDashboard,
  Menu,
  Package,
  QrCode,
  ReceiptText,
  Settings,
  ShieldCheck,
  Smartphone,
  TabletSmartphone,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { AccountingView } from './components/AccountingView';
import { CorporateMealsView } from './components/CorporateMealsView';
import { CouriersDispatchView } from './components/CouriersDispatchView';
import { CrmView } from './components/CrmView';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { KdsView } from './components/KdsView';
import { KioskView } from './components/KioskView';
import { MenuBuilderView } from './components/MenuBuilderView';
import { PosView } from './components/PosView';
import { ProcurementWarehouseView } from './components/ProcurementWarehouseView';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';
import { ReservationsView } from './components/ReservationsView';
import { SettingsView } from './components/SettingsView';
import { SqlDatabaseView } from './components/SqlDatabaseView';
import { StocktakeView } from './components/StocktakeView';
import { TaxView } from './components/TaxView';
import { UsersAndAuditView } from './components/UsersAndAuditView';
import { WaiterView } from './components/WaiterView';
import { RestaurantProvider, useRestaurant } from './context/RestaurantContext';
import type { AppView } from './types/restaurant';
import { formatNumber, USER_ROLE_LABELS } from './utils/format';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'داشبورد و گزارش', icon: LayoutDashboard },
  { id: 'pos', label: 'صندوق و پوز اندروید', icon: CreditCard },
  { id: 'waiter', label: 'سفارشگیر اندروید', icon: Smartphone },
  { id: 'kiosk', label: 'کیوسک سفارش‌گیری', icon: TabletSmartphone },
  { id: 'menu', label: 'منوی دیجیتال و QR', icon: QrCode },
  { id: 'kds', label: 'آشپزخانه و چاپ کانتر', icon: ChefHat },
  { id: 'dispatch', label: 'پیگیری سفارش و پیک', icon: Bike },
  { id: 'corporate', label: 'برنامه غذایی سازمانی', icon: Building2 },
  { id: 'inventory', label: 'تولید، فرمول و انبار', icon: Package },
  { id: 'procurement', label: 'خرید، حواله و انبارها', icon: Truck },
  { id: 'stocktake', label: 'انبارگردانی', icon: ClipboardCheck },
  { id: 'accounting', label: 'حسابداری دوطرفه', icon: BookOpen },
  { id: 'tax', label: 'مالیات و سامانه مودیان', icon: ReceiptText },
  { id: 'crm', label: 'باشگاه، جشنواره و بله', icon: Users },
  { id: 'reservations', label: 'رزرواسیون و سالن', icon: CalendarClock },
  { id: 'users', label: 'کاربران و تأیید ابطال', icon: ShieldCheck },
  { id: 'database', label: 'دیتابیس SQL', icon: Database },
  { id: 'settings', label: 'تنظیمات و چاپگرها', icon: Settings },
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'داشبورد و گزارش فروش',
  pos: 'صندوق و ترمینال پوز اندروید',
  waiter: 'سفارشگیر موبایلی اندروید (سالن‌دار)',
  kiosk: 'کیوسک سفارش‌گیری لمسی',
  menu: 'مدیریت منوی دیجیتال و QR',
  kds: 'نمایشگر آشپزخانه و صف چاپ کانترها',
  dispatch: 'پیگیری کامل سفارشات، مدیریت پیک و تسویه حساب',
  corporate: 'سفارشات و برنامه غذایی سازمانی با اعلام هوشمند',
  inventory: 'تولید، فرمولاسیون غذا، کالا و واحدهای اندازه‌گیری',
  procurement: 'خرید کالا، ثبت رسید و حواله، ضایعات و شعب و انبارها',
  stocktake: 'سیستم انبارگردانی فیزیکی و تعدیل مغایرت',
  accounting: 'حسابداری دوطرفه، دریافت، پرداخت و فاکتور خرید',
  tax: 'سیستم مالیاتی و صورتحساب الکترونیکی (مودیان)',
  crm: 'باشگاه مشتریان، جشنواره‌ها و ارسال فاکتور بله',
  reservations: 'سیستم رزرواسیون و مدیریت سالن',
  users: 'مدیریت کاربران، دسترسی‌ها، تأیید ابطال فاکتور و لاگ سیستمی',
  database: 'کنسول و خروجی دیتابیس رابطه‌ای SQL',
  settings: 'تنظیمات رستوران، مدل نمایشی و چاپگرها',
};

function ToastHost() {
  const { toasts, dismissToast } = useRestaurant();
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-5 left-5 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold shadow-lg transition-all ${
            t.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : t.tone === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : t.tone === 'info'
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <span className="leading-relaxed">{t.text}</span>
          <button
            onClick={() => dismissToast(t.id)}
            className="opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function RestaurantShell() {
  const { db, activeUser, switchActiveUser, activePrintTickets } = useRestaurant();
  const [view, setView] = useState<AppView>('dashboard');
  const [posInitialTableId, setPosInitialTableId] = useState<string | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const pendingVoidCount = db.voidRequests.filter((v) => v.status === 'pending').length;
  const activeDeliveryCount = db.orders.filter(
    (o) => o.type === 'delivery' && o.status !== 'completed' && o.status !== 'cancelled'
  ).length;
  const sysDensity = db.settings.displayModes.system;
  const densityClass =
    sysDensity === 'compact' ? 'text-[13px]' : sysDensity === 'touch' ? 'text-[15px]' : '';
  const mainPadding =
    sysDensity === 'compact' ? 'p-3 sm:p-4' : sysDensity === 'touch' ? 'p-5 sm:p-7' : 'p-4 sm:p-6';

  const openTableInPos = (tableId: string) => {
    setPosInitialTableId(tableId);
    setView('pos');
  };

  if (view === 'kiosk') {
    return (
      <>
        <KioskView onExit={() => setView('dashboard')} />
        <ReceiptPreviewModal />
        <ToastHost />
      </>
    );
  }

  const navigate = (next: AppView) => {
    if (next !== 'pos') setPosInitialTableId(undefined);
    setView(next);
    setDrawerOpen(false);
  };

  const SidebarContent = () => (
    <div className="h-full flex flex-col bg-slate-900 text-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <span className="text-lg font-extrabold text-white tracking-tight whitespace-nowrap">
          میزبان
        </span>
        <button
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
          aria-label="بستن منو"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-right">{item.label}</span>
              {item.id === 'dispatch' && activeDeliveryCount > 0 && (
                <span className="text-[10px] font-bold text-teal-300 tabular-nums shrink-0">
                  {formatNumber(activeDeliveryCount)}
                </span>
              )}
              {item.id === 'users' && pendingVoidCount > 0 && (
                <span className="text-[10px] font-bold text-amber-300 tabular-nums shrink-0">
                  {formatNumber(pendingVoidCount)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 text-[11px] text-slate-400 shrink-0">
        <div className="font-semibold text-slate-200 truncate">{db.settings.name}</div>
        <div className="mt-0.5 truncate">{db.settings.branch}</div>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen flex bg-[#F6F7F8] ${densityClass}`}>
      {/* Desktop Right Sidebar (RTL) */}
      <aside className="no-print hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile / Android POS Tablet Drawer */}
      {drawerOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[260px] h-full shadow-2xl">
            <SidebarContent />
          </div>
          <button
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-slate-900/50"
            aria-label="بستن منو"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className={`flex-1 min-w-0 flex flex-col ${activePrintTickets ? 'no-print' : ''}`}>
        {/* Top Bar */}
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -mr-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {VIEW_TITLES[view]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={activeUser.id}
              onChange={(e) => switchActiveUser(e.target.value)}
              aria-label="تغییر کاربر فعال"
              className="hidden sm:block h-9 px-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 cursor-pointer"
            >
              {db.users
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({USER_ROLE_LABELS[u.role]})
                  </option>
                ))}
            </select>
            {view !== 'pos' && (
              <button
                onClick={() => navigate('pos')}
                className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                ثبت سفارش جدید
              </button>
            )}
          </div>
        </header>

        {/* Active View */}
        <main className={`flex-1 min-w-0 ${mainPadding}`}>
          {view === 'dashboard' && <DashboardView onNavigate={navigate} />}
          {view === 'pos' && <PosView initialTableId={posInitialTableId} />}
          {view === 'waiter' && <WaiterView />}
          {view === 'menu' && <MenuBuilderView />}
          {view === 'kds' && <KdsView />}
          {view === 'dispatch' && <CouriersDispatchView />}
          {view === 'corporate' && <CorporateMealsView />}
          {view === 'inventory' && <InventoryView />}
          {view === 'procurement' && <ProcurementWarehouseView />}
          {view === 'stocktake' && <StocktakeView />}
          {view === 'accounting' && <AccountingView />}
          {view === 'tax' && <TaxView />}
          {view === 'crm' && <CrmView />}
          {view === 'reservations' && <ReservationsView onOpenTableInPos={openTableInPos} />}
          {view === 'users' && <UsersAndAuditView />}
          {view === 'database' && <SqlDatabaseView />}
          {view === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Print Preview Modal & Notifications */}
      <ReceiptPreviewModal />
      <ToastHost />
    </div>
  );
}

export default function App() {
  return (
    <RestaurantProvider>
      <RestaurantShell />
    </RestaurantProvider>
  );
}
