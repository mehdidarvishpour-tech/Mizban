import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bike,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  CreditCard,
  Database,
  DatabaseZap,
  FolderArchive,
  HardDriveDownload,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Printer,
  QrCode,
  ReceiptText,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TabletSmartphone,
  Truck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AccountingView } from './components/AccountingView';
import { AiAdvisorView } from './components/AiAdvisorView';
import { AuditDatabaseView } from './components/AuditDatabaseView';
import { CorporateMealsView } from './components/CorporateMealsView';
import { CouriersDispatchView } from './components/CouriersDispatchView';
import { CrmView } from './components/CrmView';
import { DashboardView } from './components/DashboardView';
import { DocumentWorkbenchView } from './components/DocumentWorkbenchView';
import { FirstRunDatabaseModal } from './components/FirstRunDatabaseModal';
import { InventoryView } from './components/InventoryView';
import { KdsView } from './components/KdsView';
import { KioskView } from './components/KioskView';
import { LoginView } from './components/LoginView';
import { MenuBuilderView } from './components/MenuBuilderView';
import { PosView } from './components/PosView';
import { PrintTemplatesView } from './components/PrintTemplatesView';
import { ProcurementWarehouseView } from './components/ProcurementWarehouseView';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';
import { ReportsView } from './components/ReportsView';
import { ReservationsView } from './components/ReservationsView';
import { ReturnsAndAmendmentsView } from './components/ReturnsAndAmendmentsView';
import { SettingsView } from './components/SettingsView';
import { SqlDatabaseView } from './components/SqlDatabaseView';
import { StocktakeView } from './components/StocktakeView';
import { SyncCenterView } from './components/SyncCenterView';
import { TaxView } from './components/TaxView';
import { TestBotView } from './components/TestBotView';
import { TreasuryView } from './components/TreasuryView';
import { UpdateSafetyView } from './components/UpdateSafetyView';
import { UsersAndAuditView } from './components/UsersAndAuditView';
import { WaiterView } from './components/WaiterView';
import { RestaurantProvider, useRestaurant } from './context/RestaurantContext';
import { fetchSystemBootstrap, type SystemBootstrapInfo } from './services/systemGuard';
import type { AppView } from './types/restaurant';
import { formatNumber, USER_ROLE_LABELS } from './utils/format';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  key: string;
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'sales',
    title: 'فروش',
    items: [
      { id: 'dashboard', label: 'داشبورد فروش', icon: LayoutDashboard },
      { id: 'pos', label: 'صندوق و پوز اندروید', icon: CreditCard },
      { id: 'waiter', label: 'سفارشگیر اندروید', icon: Smartphone },
      { id: 'kiosk', label: 'کیوسک سفارش‌گیری', icon: TabletSmartphone },
      { id: 'menu', label: 'منوی دیجیتال و QR', icon: QrCode },
      { id: 'dispatch', label: 'پیگیری سفارش و پیک', icon: Bike },
      { id: 'reservations', label: 'رزرواسیون و سالن', icon: CalendarClock },
      { id: 'crm', label: 'باشگاه، جشنواره و بله', icon: Users },
    ],
  },
  {
    key: 'production',
    title: 'تولید',
    items: [
      { id: 'kds', label: 'آشپزخانه و چاپ کانتر', icon: ChefHat },
      { id: 'inventory', label: 'تولید، فرمول و انبار', icon: Package },
      { id: 'corporate', label: 'برنامه غذایی سازمانی', icon: Building2 },
    ],
  },
  {
    key: 'purchasing',
    title: 'خرید',
    items: [
      { id: 'procurement', label: 'خرید، حواله و رسید کالا', icon: Truck },
      { id: 'stocktake', label: 'انبارگردانی فیزیکی', icon: ClipboardCheck },
    ],
  },
  {
    key: 'finance',
    title: 'مالی',
    items: [
      { id: 'accounting', label: 'حسابداری دوطرفه و کدینگ', icon: BookOpen },
      { id: 'treasury', label: 'خزانه‌داری و چک صیادی', icon: Landmark },
      { id: 'tax', label: 'مالیات و سامانه مودیان', icon: ReceiptText },
      { id: 'returns', label: 'برگشت و اصلاح اسناد', icon: RotateCcw },
      { id: 'workbench', label: 'کارتابل اسناد و مخفی‌سازی', icon: FolderArchive },
    ],
  },
  {
    key: 'reports',
    title: 'گزارشات',
    items: [
      { id: 'reports', label: 'گزارشات مدیریتی و سود و زیان', icon: BarChart3 },
    ],
  },
  {
    key: 'ai',
    title: 'هوش مصنوعی',
    items: [
      { id: 'ai_advisor', label: 'مشاور هوشمند مدیریتی', icon: Sparkles },
    ],
  },
  {
    key: 'master',
    title: 'اطلاعات اولیه',
    items: [
      { id: 'templates', label: 'طراحی قالب‌های چاپی', icon: Printer },
      { id: 'users', label: 'کاربران و تأیید ابطال', icon: ShieldCheck },
      { id: 'audit_db', label: 'بانک اطلاعاتی دوم حسابرسی', icon: DatabaseZap },
      { id: 'sync_center', label: 'پایش SQL و آفلاین', icon: Wifi },
      { id: 'updates', label: 'بروزرسانی و پشتیبان امن', icon: HardDriveDownload },
      { id: 'test_bot', label: 'ربات تست عملیات', icon: Bot },
      { id: 'database', label: 'کنسول دیتابیس SQL', icon: Database },
      { id: 'settings', label: 'تنظیمات و چاپگرها', icon: Settings },
    ],
  },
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
  procurement: 'خرید کالا، ثبت رسید و حواله دستی، ضایعات و شعب و انبارها',
  stocktake: 'سیستم انبارگردانی فیزیکی و تعدیل مغایرت',
  accounting: 'حسابداری دوطرفه با کدینگ درختی و قابل ویرایش',
  treasury: 'خزانه‌داری، حساب‌های بانکی، دریافت و پرداخت و چک صیادی',
  workbench: 'کارتابل اسناد با فیلتر شرطی، مخفی‌سازی و انتقال حسابرسی',
  returns: 'برگشت از خرید و فروش و اصلاح اسناد، حواله‌ها و صورتحساب‌های مالیاتی',
  audit_db: 'مدیریت بانک اطلاعاتی دوم حسابرسی و انتقال اسناد',
  tax: 'سیستم مالیاتی و صورتحساب الکترونیکی (مودیان)',
  reports: 'گزارشات حرفه‌ای و مدیریتی، سود و زیان و ترازنامه',
  templates: 'مدیریت و طراحی قالب‌های چاپی مختلف',
  ai_advisor: 'مشاور هوش مصنوعی مدیریت رستوران و مالی',
  crm: 'باشگاه مشتریان، جشنواره‌ها و ارسال فاکتور بله',
  reservations: 'سیستم رزرواسیون و مدیریت سالن',
  users: 'مدیریت کاربران، دسترسی‌ها، تأیید ابطال فاکتور و لاگ سیستمی',
  database: 'کنسول و خروجی دیتابیس رابطه‌ای SQL',
  sync_center: 'پایش عملیات، دریافت شماره سند از SQL سرور و کار آفلاین',
  updates: 'هشدار بروزرسانی، پشتیبان‌گیری اجباری و مدیریت مسیر بانک اطلاعاتی',
  test_bot: 'ربات تست خودکار تمام عملیات دیتابیس و شماره سند SQL',
  settings: 'تنظیمات رستوران، مدل نمایشی و چاپگرها',
};

function findCategoryForView(view: AppView): string {
  for (const g of NAV_GROUPS) {
    if (g.items.some((i) => i.id === view)) return g.title;
  }
  return 'میزبان';
}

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
  const {
    db,
    activeUser,
    activeBranchId,
    setActiveBranchId,
    isAuthenticated,
    logout,
    activePrintTickets,
    syncQueue,
    isOnline,
    simulatedOffline,
    updateSettings,
    notify,
  } = useRestaurant();

  const [view, setView] = useState<AppView>('dashboard');
  const [posInitialTableId, setPosInitialTableId] = useState<string | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [bootstrap, setBootstrap] = useState<SystemBootstrapInfo | null>(null);
  const [bootstrapLoaded, setBootstrapLoaded] = useState(false);
  const [showDbSetupWizard, setShowDbSetupWizard] = useState(false);

  useEffect(() => {
    let active = true;
    fetchSystemBootstrap()
      .then((info) => {
        if (!active) return;
        setBootstrap(info);
        setBootstrapLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setBootstrapLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDbInitialized = (next: SystemBootstrapInfo, restaurantName: string) => {
    setBootstrap(next);
    setShowDbSetupWizard(false);
    if (restaurantName && restaurantName !== db.settings.name) {
      updateSettings({ name: restaurantName });
    }
    notify(`بانک اطلاعاتی «${next.dbName}» با موفقیت در مسیر امن خارج از درایو C ایجاد شد.`, 'success');
  };

  if (bootstrapLoaded && ((bootstrap && !bootstrap.initialized) || showDbSetupWizard)) {
    return (
      <>
        <FirstRunDatabaseModal
          defaultRestaurantName={db.settings.name}
          onInitialized={handleDbInitialized}
          onCancel={bootstrap?.initialized ? () => setShowDbSetupWizard(false) : undefined}
        />
        <ToastHost />
      </>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginView />
        <ToastHost />
      </>
    );
  }

  const pendingVoidCount = db.voidRequests.filter((v) => v.status === 'pending').length;
  const activeDeliveryCount = db.orders.filter(
    (o) => o.type === 'delivery' && o.status !== 'completed' && o.status !== 'cancelled' && !o.isHidden
  ).length;
  const hiddenDocsCount =
    db.journalEntries.filter((x) => x.isHidden).length +
    db.orders.filter((x) => x.isHidden).length +
    db.treasuryVouchers.filter((x) => x.isHidden).length +
    db.warehouseDocs.filter((x) => x.isHidden).length;
  const pendingSyncCount = syncQueue.filter((q) => q.status !== 'committed').length;
  const effectivelyOnline = isOnline && !simulatedOffline;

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

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeCategoryTitle = findCategoryForView(view);

  const SidebarContent = () => (
    <div className="h-full flex flex-col bg-slate-900 text-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-600 flex items-center justify-center text-white font-black text-sm">
            م
          </div>
          <div className="leading-tight">
            <div className="text-base font-extrabold text-white tracking-tight whitespace-nowrap">میزبان</div>
            <div className="text-[10px] text-slate-400">سامانه یکپارچه رستوران</div>
          </div>
        </div>
        <button
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
          aria-label="بستن منو"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {NAV_GROUPS.map((group) => {
          const isCollapsed = Boolean(collapsedGroups[group.key]);
          const hasActive = group.items.some((i) => i.id === view);
          return (
            <div key={group.key} className="space-y-1">
              <button
                onClick={() => toggleGroup(group.key)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold tracking-wide transition-colors cursor-pointer rounded-md ${
                  hasActive ? 'text-teal-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{group.title}</span>
                {isCollapsed ? (
                  <ChevronLeft className="w-3.5 h-3.5 opacity-70" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                )}
              </button>

              {!isCollapsed && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = view === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-teal-700 text-white font-semibold shadow-sm'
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
                        {item.id === 'workbench' && hiddenDocsCount > 0 && (
                          <span className="text-[10px] font-bold text-amber-300 tabular-nums shrink-0">
                            {formatNumber(hiddenDocsCount)}
                          </span>
                        )}
                        {item.id === 'users' && pendingVoidCount > 0 && (
                          <span className="text-[10px] font-bold text-amber-300 tabular-nums shrink-0">
                            {formatNumber(pendingVoidCount)}
                          </span>
                        )}
                        {item.id === 'sync_center' && pendingSyncCount > 0 && (
                          <span className="text-[10px] font-bold text-amber-300 tabular-nums shrink-0">
                            {formatNumber(pendingSyncCount)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 text-[11px] text-slate-400 shrink-0 space-y-2.5">
        <div>
          <div className="font-semibold text-slate-200 truncate">{db.settings.name}</div>
          <div className="mt-0.5 truncate flex items-center justify-between gap-2">
            <span className="truncate">
              {activeBranchId === 'all'
                ? `همه شعب (${formatNumber(db.branches.length)})`
                : db.branches.find((b) => b.id === activeBranchId)?.name || db.settings.branch}
            </span>
            <span className="font-mono text-[10px] text-teal-300 shrink-0">
              v{bootstrap?.currentVersion || '2.4.0'}
            </span>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>خروج و قفل صفحه</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen flex bg-[#F6F7F8] ${densityClass}`}>
      {/* Desktop Right Sidebar (RTL) */}
      <aside className="no-print hidden lg:block w-[262px] shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile / Android POS Tablet Drawer */}
      {drawerOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[268px] h-full shadow-2xl">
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
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -mr-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-teal-700 leading-none mb-0.5">
                {activeCategoryTitle}
              </div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
                {VIEW_TITLES[view]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => navigate('sync_center')}
              title="مشاهده وضعیت اتصال به سرور SQL و صف ارسال آفلاین"
              className={`h-9 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectivelyOnline
                  ? pendingSyncCount > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200'
              }`}
            >
              {effectivelyOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {simulatedOffline ? 'آفلاین (شبیه‌سازی)' : isOnline ? 'آنلاین' : 'آفلاین'}
              </span>
              {pendingSyncCount > 0 && (
                <span className="tabular-nums">({formatNumber(pendingSyncCount)})</span>
              )}
            </button>

            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              aria-label="انتخاب شعبه فعال"
              className="hidden md:block h-9 px-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="all">همه شعب</option>
              {db.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <div className="hidden sm:flex flex-col items-end leading-tight text-left px-1">
              <span className="text-xs font-bold text-slate-900 whitespace-nowrap">
                {activeUser.fullName}
              </span>
              <span className="text-[10px] text-slate-500 whitespace-nowrap">
                {USER_ROLE_LABELS[activeUser.role]}
              </span>
            </div>

            <button
              onClick={logout}
              title="خروج از حساب کاربری"
              className="h-9 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">خروج</span>
            </button>

            {view !== 'pos' && (
              <button
                onClick={() => navigate('pos')}
                className="h-9 px-3.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          {view === 'treasury' && <TreasuryView />}
          {view === 'workbench' && <DocumentWorkbenchView />}
          {view === 'returns' && <ReturnsAndAmendmentsView />}
          {view === 'audit_db' && <AuditDatabaseView />}
          {view === 'tax' && <TaxView />}
          {view === 'reports' && <ReportsView />}
          {view === 'templates' && <PrintTemplatesView />}
          {view === 'ai_advisor' && <AiAdvisorView />}
          {view === 'crm' && <CrmView />}
          {view === 'reservations' && <ReservationsView onOpenTableInPos={openTableInPos} />}
          {view === 'users' && <UsersAndAuditView />}
          {view === 'sync_center' && <SyncCenterView />}
          {view === 'updates' && (
            <UpdateSafetyView
              bootstrap={bootstrap}
              onBootstrapChange={setBootstrap}
              onOpenDbSetup={() => setShowDbSetupWizard(true)}
            />
          )}
          {view === 'test_bot' && <TestBotView />}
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
