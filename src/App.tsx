import { useState } from 'react';
import {
  CalendarClock,
  ChefHat,
  CreditCard,
  LayoutDashboard,
  Menu,
  Package,
  QrCode,
  Settings,
  TabletSmartphone,
  Users,
  X,
} from 'lucide-react';
import { CrmView } from './components/CrmView';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { KdsView } from './components/KdsView';
import { KioskView } from './components/KioskView';
import { MenuBuilderView } from './components/MenuBuilderView';
import { PosView } from './components/PosView';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';
import { ReservationsView } from './components/ReservationsView';
import { SettingsView } from './components/SettingsView';
import { RestaurantProvider, useRestaurant } from './context/RestaurantContext';
import type { AppView } from './types/restaurant';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'داشبورد و گزارش', icon: LayoutDashboard },
  { id: 'pos', label: 'صندوق و پوز اندروید', icon: CreditCard },
  { id: 'kiosk', label: 'کیوسک سفارش‌گیری', icon: TabletSmartphone },
  { id: 'menu', label: 'منوی دیجیتال و QR', icon: QrCode },
  { id: 'kds', label: 'آشپزخانه و چاپ کانتر', icon: ChefHat },
  { id: 'inventory', label: 'تولید، فرمول و انبار', icon: Package },
  { id: 'crm', label: 'باشگاه مشتریان', icon: Users },
  { id: 'reservations', label: 'رزرواسیون و سالن', icon: CalendarClock },
  { id: 'settings', label: 'تنظیمات و چاپگرها', icon: Settings },
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'داشبورد و گزارش فروش',
  pos: 'صندوق و ترمینال پوز اندروید',
  kiosk: 'کیوسک سفارش‌گیری لمسی',
  menu: 'مدیریت منوی دیجیتال و QR',
  kds: 'نمایشگر آشپزخانه و صف چاپ کانترها',
  inventory: 'تولید، فرمولاسیون غذا و انبارداری',
  crm: 'باشگاه مشتریان و ارتباط با مشتری',
  reservations: 'سیستم رزرواسیون و مدیریت سالن',
  settings: 'تنظیمات رستوران و چاپگرها',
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
  const { db, activePrintTickets } = useRestaurant();
  const [view, setView] = useState<AppView>('dashboard');
  const [posInitialTableId, setPosInitialTableId] = useState<string | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);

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
              <span className="truncate">{item.label}</span>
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
    <div className="min-h-screen flex bg-[#F6F7F8]">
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
        <main className="flex-1 p-4 sm:p-6 min-w-0">
          {view === 'dashboard' && <DashboardView onNavigate={navigate} />}
          {view === 'pos' && <PosView initialTableId={posInitialTableId} />}
          {view === 'menu' && <MenuBuilderView />}
          {view === 'kds' && <KdsView />}
          {view === 'inventory' && <InventoryView />}
          {view === 'crm' && <CrmView />}
          {view === 'reservations' && <ReservationsView onOpenTableInPos={openTableInPos} />}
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
