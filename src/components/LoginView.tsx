import { useEffect, useState } from 'react';
import {
  ChefHat,
  Database,
  Delete,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserPlus,
  UtensilsCrossed,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { getSqlAuthStatus } from '../services/sqlEngine';
import type { UserRole } from '../types/restaurant';
import { formatNumber, USER_ROLE_LABELS } from '../utils/format';
import {
  DEFAULT_PERMS_BY_ROLE,
  ELEVATED_ROLES,
  SELF_REGISTER_ROLES,
} from '../utils/permissions';

type LoginTab = 'password' | 'pin' | 'register';

interface CulinarySlide {
  id: string;
  title: string;
  subtitle: string;
  station: string;
  image: string;
}

const CULINARY_SLIDES: CulinarySlide[] = [
  {
    id: 'koobideh',
    title: 'چلوکباب کوبیده ویژه',
    subtitle: 'گوشت تازه گوسفندی · زعفران قائنات · پخت روی ذغال',
    station: 'منقل و گریل',
    image: '/src/assets/images/dish_koobideh_kebab_1798386353433.jpg',
  },
  {
    id: 'joojeh',
    title: 'چلو جوجه‌کباب زعفرانی',
    subtitle: 'فیله مرینت‌شده در زعفران و لیموترش تازه',
    station: 'آشپزخانه ایرانی',
    image: '/src/assets/images/dish_joojeh_kebab_1798386353947.jpg',
  },
  {
    id: 'ghormeh',
    title: 'خورشت قرمه‌سبزی جاافتاده',
    subtitle: 'سبزی معطر سرخ‌شده · لیموعمانی اصیل · برنج طارم',
    station: 'دیگ و خورشت',
    image: '/src/assets/images/dish_ghormeh_sabzi_1798386354721.jpg',
  },
  {
    id: 'pizza',
    title: 'پیتزا پپرونی ناپلی',
    subtitle: 'خمیر تخمیر ۴۸ ساعته · سس گوجه تازه · تنور سنگی',
    station: 'تنور و فر',
    image: '/src/assets/images/dish_artisan_pizza_1798386354712.jpg',
  },
  {
    id: 'burger',
    title: 'دبل اسمش برگر چدار',
    subtitle: 'گوشت دست‌ساز تازه · پنیر چدار ذوب‌شده · نان بریوش',
    station: 'گریل فرنگی',
    image: '/src/assets/images/dish_smash_burger_1798386355447.jpg',
  },
  {
    id: 'mojito',
    title: 'موهیتو زعفران و لیمو',
    subtitle: 'نعناع تازه · شربت زعفران دست‌ساز · یخ خردشده',
    station: 'بار و نوشیدنی',
    image: '/src/assets/images/dish_saffron_mojito_1798386355473.jpg',
  },
];

const ALL_ROLES: UserRole[] = [
  'cashier',
  'waiter',
  'warehouse',
  'accountant',
  'manager',
  'admin',
];

function DishImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-teal-900 to-slate-800 text-teal-200 ${className || ''}`}
      >
        <UtensilsCrossed className="w-8 h-8 opacity-80" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LoginView() {
  const {
    db,
    authReady,
    loginWithPassword,
    loginWithPin,
    registerUserAndLogin,
  } = useRestaurant();

  const [tab, setTab] = useState<LoginTab>('password');
  const [activeSlide, setActiveSlide] = useState(0);
  const [sqlStatus, setSqlStatus] = useState<{
    connected: boolean;
    userCount: number;
    activeUserCount: number;
    tableCount: number;
  } | null>(null);

  // Password login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // PIN login state
  const activeUsers = db.users.filter((u) => u.active);
  const [selectedPinUserId, setSelectedPinUserId] = useState<string>(
    activeUsers[0]?.id || ''
  );
  const [pinValue, setPinValue] = useState('');

  // Registration state
  const [regForm, setRegForm] = useState({
    fullName: '',
    username: '',
    password: '',
    confirmPassword: '',
    pinCode: '',
    role: 'cashier' as UserRole,
    adminUsername: '',
    adminPassword: '',
  });
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Shared submission / feedback state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [lastSqlInfo, setLastSqlInfo] = useState<{
    query: string;
    ms: number;
  } | null>(null);

  // Auto-cycle culinary hero dish showcase
  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % CULINARY_SLIDES.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, []);

  // Load real SQLite table & user counts
  useEffect(() => {
    let cancelled = false;
    getSqlAuthStatus(db)
      .then((s) => {
        if (!cancelled) setSqlStatus(s);
      })
      .catch(() => {
        if (!cancelled) setSqlStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [db]);

  // Keep selected PIN user valid when user list updates
  useEffect(() => {
    if (!activeUsers.some((u) => u.id === selectedPinUserId) && activeUsers[0]) {
      setSelectedPinUserId(activeUsers[0].id);
    }
  }, [activeUsers, selectedPinUserId]);

  const triggerError = (msg: string) => {
    setErrorMsg(msg);
    setShakeKey((k) => k + 1);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authReady) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await loginWithPassword(username, password);
      if (res.sqlPreview) {
        setLastSqlInfo({ query: res.sqlPreview, ms: res.elapsedMs ?? 0 });
      }
      if (!res.ok) {
        triggerError(res.error || 'خطا در احراز هویت.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinSubmit = async (pinOverride?: string) => {
    const pin = pinOverride ?? pinValue;
    if (!authReady || !selectedPinUserId) return;
    if (pin.length < 4) {
      triggerError('حداقل ۴ رقم پین را وارد کنید.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await loginWithPin(selectedPinUserId, pin);
      if (res.sqlPreview) {
        setLastSqlInfo({ query: res.sqlPreview, ms: res.elapsedMs ?? 0 });
      }
      if (!res.ok) {
        triggerError(res.error || 'کد پین نادرست است.');
        setPinValue('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const appendPinDigit = (d: string) => {
    if (pinValue.length >= 8) return;
    const next = pinValue + d;
    setPinValue(next);
    setErrorMsg(null);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authReady) return;
    setErrorMsg(null);
    if (regForm.password !== regForm.confirmPassword) {
      triggerError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await registerUserAndLogin({
        fullName: regForm.fullName,
        username: regForm.username,
        password: regForm.password,
        pinCode: regForm.pinCode || regForm.password,
        role: regForm.role,
        permissions: { ...DEFAULT_PERMS_BY_ROLE[regForm.role] },
        adminUsername: regForm.adminUsername,
        adminPassword: regForm.adminPassword,
      });
      if (res.sqlPreview) {
        setLastSqlInfo({ query: res.sqlPreview, ms: res.elapsedMs ?? 0 });
      }
      if (!res.ok) {
        triggerError(res.error || 'خطا در ثبت کاربر جدید.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentDish = CULINARY_SLIDES[activeSlide];
  const orbitingDishes = CULINARY_SLIDES.filter((_, idx) => idx !== activeSlide).slice(0, 4);
  const needsAdminApproval = ELEVATED_ROLES.includes(regForm.role);

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F6F7F8]">
      {/* Right Visual Culinary Animation Stage (RTL Primary Brand Column) */}
      <section className="relative lg:col-span-7 bg-[#0F172A] text-white overflow-hidden flex flex-col justify-between p-6 sm:p-10 min-h-[380px] lg:min-h-screen">
        {/* Soft Culinary Ambient Gradients */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-[420px] h-[420px] rounded-full bg-teal-600/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 w-[460px] h-[460px] rounded-full bg-amber-500/15 blur-3xl"
        />

        {/* Top Brand Mark */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600/90 flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-white">
                {db.settings.name || 'میزبان'}
              </div>
              <div className="text-[11px] text-slate-300">
                {db.settings.branch || 'مدیریت یکپارچه رستوران و آشپزخانه'}
              </div>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-300">
            <Database className="w-3.5 h-3.5 text-teal-400" />
            <span className="tabular-nums">
              {sqlStatus
                ? `${formatNumber(sqlStatus.tableCount)} جدول SQL · ${formatNumber(sqlStatus.activeUserCount)} کاربر فعال`
                : 'در حال اتصال به SQL...'}
            </span>
          </div>
        </div>

        {/* Center Orbital Food Showcase */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center py-6 lg:py-8">
          <div className="relative w-[270px] h-[270px] sm:w-[370px] sm:h-[370px] flex items-center justify-center">
            {/* Subtle Concentric Hairline Rings */}
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full border border-white/10"
            />
            <div
              aria-hidden="true"
              className="absolute inset-6 sm:inset-8 rounded-full border border-dashed border-teal-400/25 anim-food-orbit"
            />

            {/* Orbiting Companion Dish Medallions */}
            <div className="absolute inset-0 anim-food-orbit pointer-events-none">
              {orbitingDishes.map((dish, idx) => {
                const slideIdx = CULINARY_SLIDES.findIndex((s) => s.id === dish.id);
                const angles = [0, 90, 180, 270];
                const rad = (angles[idx] * Math.PI) / 180;
                const radiusPct = 49;
                const top = `${50 + Math.sin(rad) * radiusPct}%`;
                const left = `${50 + Math.cos(rad) * radiusPct}%`;
                return (
                  <button
                    key={dish.id}
                    type="button"
                    onClick={() => setActiveSlide(slideIdx)}
                    aria-label={`نمایش ${dish.title}`}
                    style={{ top, left }}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 sm:w-16 sm:h-16 rounded-full p-1 bg-slate-900/90 border border-white/25 hover:border-teal-400 shadow-xl transition-transform hover:scale-110 cursor-pointer"
                  >
                    <div className="w-full h-full rounded-full overflow-hidden anim-food-orbit-rev">
                      <DishImage
                        src={dish.image}
                        alt={dish.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Rising Culinary Steam Wisps above main plate */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-3 sm:-top-5 left-1/2 -translate-x-1/2 flex items-end gap-4 z-20"
            >
              {[0, 0.9, 1.8].map((delay, i) => (
                <svg
                  key={i}
                  viewBox="0 0 24 64"
                  className="w-5 h-12 sm:w-6 sm:h-14 text-amber-100/70 anim-steam"
                  style={{ animationDelay: `${delay}s` }}
                  fill="none"
                >
                  <path
                    d="M12 60C4 46 20 34 12 20C6 10 14 4 12 2"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              ))}
            </div>

            {/* Central Spotlight Plate */}
            <div className="relative z-10 w-[184px] h-[184px] sm:w-[252px] sm:h-[252px] rounded-full p-2.5 bg-gradient-to-br from-white/20 via-white/5 to-teal-500/20 shadow-2xl anim-food-float">
              <div className="w-full h-full rounded-full overflow-hidden bg-slate-800 border border-white/20">
                <DishImage
                  key={currentDish.id}
                  src={currentDish.image}
                  alt={currentDish.title}
                  className="w-full h-full object-cover anim-food-zoom transition-opacity duration-500"
                />
              </div>
            </div>
          </div>

          {/* Active Dish Typography */}
          <div className="mt-6 text-center max-w-md space-y-1.5">
            <div className="text-[11px] font-semibold text-teal-300 tracking-wide">
              {currentDish.station}
            </div>
            <h2
              className="text-xl sm:text-2xl font-extrabold text-white"
              style={{ textWrap: 'balance' }}
            >
              {currentDish.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {currentDish.subtitle}
            </p>
          </div>

          {/* Dish Switcher Controls */}
          <div className="mt-5 flex items-center gap-2">
            {CULINARY_SLIDES.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveSlide(idx)}
                aria-label={slide.title}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeSlide
                    ? 'w-7 bg-teal-400'
                    : 'w-2 bg-white/25 hover:bg-white/50'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Bottom Quiet Capabilities Line (Zero Pills) */}
        <div className="relative z-10 flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-1 text-[11px] text-slate-400 border-t border-white/10 pt-4">
          <span>صندوق و پوز اندروید</span>
          <span aria-hidden="true">·</span>
          <span>کیوسک لمسی</span>
          <span aria-hidden="true">·</span>
          <span>حسابداری دوطرفه و مودیان</span>
          <span aria-hidden="true">·</span>
          <span>مدیریت پیک و اصلاح فاکتور</span>
          <span aria-hidden="true">·</span>
          <span>دیتابیس SQLite</span>
        </div>
      </section>

      {/* Left Auth Form Column */}
      <main className="lg:col-span-5 flex items-center justify-center p-5 sm:p-8 lg:p-12 bg-white">
        <div
          key={shakeKey}
          className={`w-full max-w-md space-y-6 ${errorMsg ? 'anim-login-shake' : ''}`}
        >
          {/* Heading */}
          <div className="space-y-1.5">
            <h1 className="text-2xl font-extrabold text-slate-900">
              ورود به سامانه رستوران
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              احراز هویت و ثبت کاربران جدید مستقیماً از طریق جدول{' '}
              <span className="font-mono text-slate-700" dir="ltr">
                system_users
              </span>{' '}
              در دیتابیس SQL انجام می‌شود.
            </p>
          </div>

          {/* Segmented Tabs */}
          <div
            role="tablist"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl"
          >
            {[
              { id: 'password' as LoginTab, label: 'ورود با رمز', icon: Lock },
              { id: 'pin' as LoginTab, label: 'پین سریع', icon: KeyRound },
              { id: 'register' as LoginTab, label: 'تعریف کاربر', icon: UserPlus },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(item.id);
                    setErrorMsg(null);
                  }}
                  className={`h-10 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Error Alert */}
          {errorMsg && (
            <div
              role="alert"
              className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {/* TAB 1: USERNAME + PASSWORD */}
          {tab === 'password' && (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  نام کاربری
                </label>
                <input
                  id="login-username"
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600 focus-visible:ring-2 focus-visible:ring-teal-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  رمز عبور
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••"
                    className="w-full h-11 pl-11 pr-3.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600 focus-visible:ring-2 focus-visible:ring-teal-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !authReady}
                className="w-full h-11 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
              >
                {submitting ? 'در حال بررسی در SQL...' : 'ورود به سیستم'}
              </button>

              {/* Quick Demo Account Selector (Prefills username only) */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold">حساب‌های پیش‌فرض دیتابیس</span>
                  <span dir="ltr" className="font-mono text-slate-400">
                    PIN / رمز اولیه
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { user: 'admin', label: 'مدیر سیستم', code: '1234' },
                    { user: 'manager', label: 'مدیر رستوران', code: '2222' },
                    { user: 'cashier', label: 'صندوقدار', code: '3333' },
                    { user: 'accountant', label: 'حسابدار', code: '4444' },
                  ].map((acc) => (
                    <button
                      key={acc.user}
                      type="button"
                      onClick={() => {
                        setUsername(acc.user);
                        setPassword('');
                        setErrorMsg(null);
                      }}
                      className="text-right px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors cursor-pointer"
                    >
                      <div className="text-[11px] font-bold text-slate-800">
                        {acc.label}
                      </div>
                      <div
                        className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums"
                        dir="ltr"
                      >
                        @{acc.user} · {acc.code}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: TOUCH PIN KEYPAD */}
          {tab === 'pin' && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  انتخاب کاربر
                </div>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                  {activeUsers.map((u) => {
                    const selected = u.id === selectedPinUserId;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSelectedPinUserId(u.id);
                          setPinValue('');
                          setErrorMsg(null);
                        }}
                        className={`text-right px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'border-teal-700 bg-teal-50 text-teal-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-bold truncate">{u.fullName}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {USER_ROLE_LABELS[u.role]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* PIN Display Dots */}
              <div className="h-12 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-center gap-3 px-4">
                {pinValue.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    کد پین ۴ تا ۸ رقمی را وارد کنید
                  </span>
                ) : (
                  Array.from({ length: pinValue.length }).map((_, i) => (
                    <span
                      key={i}
                      className="w-3 h-3 rounded-full bg-teal-700 transition-transform"
                    />
                  ))
                )}
              </div>

              {/* Touch Keypad */}
              <div className="grid grid-cols-3 gap-2" dir="ltr">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendPinDigit(d)}
                    className="h-12 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.98] text-base font-extrabold text-slate-900 tabular-nums transition-all cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPinValue('')}
                  className="h-12 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  پاک
                </button>
                <button
                  type="button"
                  onClick={() => appendPinDigit('0')}
                  className="h-12 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.98] text-base font-extrabold text-slate-900 tabular-nums transition-all cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setPinValue((v) => v.slice(0, -1))}
                  aria-label="حذف رقم آخر"
                  className="h-12 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <Delete className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={submitting || !authReady || pinValue.length < 4}
                onClick={() => handlePinSubmit()}
                className="w-full h-11 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
              >
                {submitting ? 'در حال بررسی پین در SQL...' : 'ورود سریع'}
              </button>
            </div>
          )}

          {/* TAB 3: CREATE NEW USER (SQL INSERT) */}
          {tab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام و نام خانوادگی
                  </label>
                  <input
                    required
                    value={regForm.fullName}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, fullName: e.target.value }))
                    }
                    placeholder="مثال: سارا رضایی"
                    className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام کاربری (انگلیسی)
                  </label>
                  <input
                    required
                    dir="ltr"
                    value={regForm.username}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, username: e.target.value }))
                    }
                    placeholder="sara.pos"
                    className="w-full h-10 px-3 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نقش سازمانی
                  </label>
                  <select
                    value={regForm.role}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        role: e.target.value as UserRole,
                      }))
                    }
                    className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {USER_ROLE_LABELS[r]}
                        {SELF_REGISTER_ROLES.includes(r) ? '' : ' (نیازمند تأیید مدیر)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    کد پین ورود سریع (۴ تا ۸ رقم)
                  </label>
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    value={regForm.pinCode}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        pinCode: e.target.value.replace(/\D/g, '').slice(0, 8),
                      }))
                    }
                    placeholder="5678"
                    className="w-full h-10 px-3 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    رمز عبور
                  </label>
                  <div className="relative">
                    <input
                      required
                      minLength={4}
                      dir="ltr"
                      type={showRegPassword ? 'text' : 'password'}
                      value={regForm.password}
                      onChange={(e) =>
                        setRegForm((f) => ({ ...f, password: e.target.value }))
                      }
                      placeholder="••••"
                      className="w-full h-10 pl-9 pr-3 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((v) => !v)}
                      aria-label={showRegPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showRegPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    تکرار رمز عبور
                  </label>
                  <input
                    required
                    minLength={4}
                    dir="ltr"
                    type={showRegPassword ? 'text' : 'password'}
                    value={regForm.confirmPassword}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        confirmPassword: e.target.value,
                      }))
                    }
                    placeholder="••••"
                    className="w-full h-10 px-3 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
                  />
                </div>
              </div>

              {needsAdminApproval && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>تأیید مدیر سیستم برای ایجاد نقش {USER_ROLE_LABELS[regForm.role]}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      required
                      dir="ltr"
                      value={regForm.adminUsername}
                      onChange={(e) =>
                        setRegForm((f) => ({
                          ...f,
                          adminUsername: e.target.value,
                        }))
                      }
                      placeholder="نام کاربری مدیر (admin)"
                      className="w-full h-9 px-3 font-mono bg-white border border-amber-200 rounded-lg focus:outline-none focus:border-amber-500"
                    />
                    <input
                      required
                      dir="ltr"
                      type="password"
                      value={regForm.adminPassword}
                      onChange={(e) =>
                        setRegForm((f) => ({
                          ...f,
                          adminPassword: e.target.value,
                        }))
                      }
                      placeholder="رمز عبور مدیر"
                      className="w-full h-9 px-3 font-mono bg-white border border-amber-200 rounded-lg focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !authReady}
                className="w-full h-11 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
              >
                {submitting
                  ? 'در حال درج در جدول system_users...'
                  : 'ثبت کاربر در دیتابیس SQL و ورود'}
              </button>
            </form>
          )}

          {/* Real SQL Execution Footer (quiet, unboxed) */}
          <div className="pt-3 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-500">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-teal-700" />
                {sqlStatus
                  ? `پایگاه داده SQLite فعال · ${formatNumber(sqlStatus.userCount)} کاربر ثبت‌شده`
                  : 'در حال آماده‌سازی موتور SQLite...'}
              </span>
              {lastSqlInfo && (
                <span className="font-mono tabular-nums text-slate-400" dir="ltr">
                  {lastSqlInfo.ms}ms
                </span>
              )}
            </div>
            {lastSqlInfo && (
              <div
                dir="ltr"
                className="font-mono text-[10px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 truncate"
              >
                {lastSqlInfo.query}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
