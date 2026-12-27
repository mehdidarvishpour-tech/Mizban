import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { CorporateClient, IngredientUnit, MealPlanSlot, MealPlanStatus, MealType } from '../types/restaurant';
import {
  addDaysIso,
  formatNumber,
  formatToman,
  MEAL_PLAN_STATUS_LABELS,
} from '../utils/format';

type TabId = 'planner' | 'smart_alerts' | 'clients';

const MEAL_TYPES: MealType[] = ['صبحانه', 'ناهار', 'شام', 'میان‌وعده'];
const DAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

function getPersianDayName(isoDate: string): string {
  try {
    const d = new Date(isoDate + 'T12:00:00');
    const jsDay = d.getDay(); // 0=Sun..6=Sat
    const idx = (jsDay + 1) % 7;
    return DAYS_FA[idx];
  } catch {
    return 'شنبه';
  }
}

export function CorporateMealsView() {
  const {
    db,
    upsertCorporateClient,
    upsertMealPlan,
    updateMealPlanStatus,
    deleteMealPlan,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<TabId>('planner');
  const [filterClientId, setFilterClientId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Meal Plan Modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | undefined>(undefined);
  const [planForm, setPlanForm] = useState({
    date: addDaysIso(1),
    mealType: 'ناهار' as MealType,
    corporateClientId: db.corporateClients[0]?.id || '',
    menuItemId: db.menuItems[0]?.id || '',
    unitPrice: db.menuItems[0]?.price || 0,
    plannedCount: 100,
    confirmedCount: 0,
    status: 'draft' as MealPlanStatus,
    notes: '',
  });

  // Corporate Client Modal
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | undefined>(undefined);
  const [clientForm, setClientForm] = useState({
    companyName: '',
    contactPerson: '',
    phone: '',
    economicCode: '',
    employeeCount: 100,
    subsidyPercent: 70,
    creditLimit: 100000000,
    active: true,
    notes: '',
  });

  // Summary metrics
  const metrics = useMemo(() => {
    const activePlans = db.mealPlans.filter((p) => p.status !== 'delivered');
    const totalPortions = db.mealPlans.reduce((s, p) => s + (p.confirmedCount || p.plannedCount), 0);
    const pendingPortions = activePlans.reduce((s, p) => s + (p.confirmedCount || p.plannedCount), 0);
    const contractValue = db.mealPlans.reduce((s, p) => s + (p.confirmedCount || p.plannedCount) * p.unitPrice, 0);
    const activeClients = db.corporateClients.filter((c) => c.active).length;
    return { activePlans: activePlans.length, totalPortions, pendingPortions, contractValue, activeClients };
  }, [db.mealPlans, db.corporateClients]);

  // Filtered plans sorted by date
  const filteredPlans = useMemo(() => {
    return [...db.mealPlans]
      .filter((p) => (filterClientId === 'all' ? true : p.corporateClientId === filterClientId))
      .filter((p) => (filterStatus === 'all' ? true : p.status === filterStatus))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [db.mealPlans, filterClientId, filterStatus]);

  // Smart BOM shortage analysis for all non-delivered meal plans
  const bomAnalysis = useMemo(() => {
    const activePlans = db.mealPlans.filter((p) => p.status !== 'delivered');
    const menuMap = new Map(db.menuItems.map((m) => [m.id, m]));
    const ingMap = new Map(db.ingredients.map((i) => [i.id, i]));
    const demandMap = new Map<string, number>();

    for (const plan of activePlans) {
      const dish = menuMap.get(plan.menuItemId);
      if (!dish?.recipe?.length) continue;
      const qty = plan.confirmedCount || plan.plannedCount;
      for (const line of dish.recipe) {
        demandMap.set(line.ingredientId, (demandMap.get(line.ingredientId) || 0) + line.quantity * qty);
      }
    }

    const rows: {
      ingredientId: string;
      name: string;
      unit: IngredientUnit;
      required: number;
      stock: number;
      deficit: number;
      estimatedPurchaseCost: number;
      supplier: string;
    }[] = [];

    demandMap.forEach((required, ingredientId) => {
      const ing = ingMap.get(ingredientId);
      if (!ing) return;
      const reqRounded = Number(required.toFixed(2));
      const deficit = Math.max(0, Number((reqRounded - ing.stock).toFixed(2)));
      rows.push({
        ingredientId,
        name: ing.name,
        unit: ing.unit,
        required: reqRounded,
        stock: ing.stock,
        deficit,
        estimatedPurchaseCost: Math.round(deficit * ing.unitCost),
        supplier: ing.supplier,
      });
    });

    rows.sort((a, b) => b.deficit - a.deficit || b.required - a.required);
    const shortages = rows.filter((r) => r.deficit > 0);
    const totalDeficitValue = shortages.reduce((s, r) => s + r.estimatedPurchaseCost, 0);
    return { rows, shortages, totalDeficitValue, activePlansCount: activePlans.length };
  }, [db.mealPlans, db.menuItems, db.ingredients]);

  // Draft plans ready for smart announcement
  const draftPlans = useMemo(() => db.mealPlans.filter((p) => p.status === 'draft'), [db.mealPlans]);

  // Open new/edit meal plan
  const openNewPlan = () => {
    const firstClient = db.corporateClients[0];
    const firstItem = db.menuItems[0];
    setEditingPlanId(undefined);
    setPlanForm({
      date: addDaysIso(1),
      mealType: 'ناهار',
      corporateClientId: firstClient?.id || '',
      menuItemId: firstItem?.id || '',
      unitPrice: firstItem?.price ? Math.round(firstItem.price * 0.9) : 0,
      plannedCount: firstClient ? Math.max(20, Math.round(firstClient.employeeCount * 0.8)) : 50,
      confirmedCount: 0,
      status: 'draft',
      notes: '',
    });
    setPlanModalOpen(true);
  };

  const openEditPlan = (p: MealPlanSlot) => {
    setEditingPlanId(p.id);
    setPlanForm({
      date: p.date,
      mealType: p.mealType,
      corporateClientId: p.corporateClientId,
      menuItemId: p.menuItemId,
      unitPrice: p.unitPrice,
      plannedCount: p.plannedCount,
      confirmedCount: p.confirmedCount,
      status: p.status,
      notes: p.notes || '',
    });
    setPlanModalOpen(true);
  };

  const savePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const client = db.corporateClients.find((c) => c.id === planForm.corporateClientId);
    const dish = db.menuItems.find((m) => m.id === planForm.menuItemId);
    if (!client || !dish) {
      notify('لطفاً سازمان و غذای برنامه را انتخاب کنید.', 'error');
      return;
    }
    upsertMealPlan({
      id: editingPlanId,
      date: planForm.date,
      dayOfWeek: getPersianDayName(planForm.date),
      mealType: planForm.mealType,
      corporateClientId: client.id,
      corporateClientName: client.companyName,
      menuItemId: dish.id,
      menuItemName: dish.name,
      unitPrice: Number(planForm.unitPrice) || dish.price,
      plannedCount: Math.max(1, Number(planForm.plannedCount) || 1),
      confirmedCount: Math.max(0, Number(planForm.confirmedCount) || 0),
      status: planForm.status,
      notes: planForm.notes.trim() || undefined,
    });
    setPlanModalOpen(false);
  };

  const openNewClient = () => {
    setEditingClientId(undefined);
    setClientForm({
      companyName: '',
      contactPerson: '',
      phone: '',
      economicCode: '',
      employeeCount: 100,
      subsidyPercent: 70,
      creditLimit: 100000000,
      active: true,
      notes: '',
    });
    setClientModalOpen(true);
  };

  const openEditClient = (c: CorporateClient) => {
    setEditingClientId(c.id);
    setClientForm({
      companyName: c.companyName,
      contactPerson: c.contactPerson,
      phone: c.phone,
      economicCode: c.economicCode || '',
      employeeCount: c.employeeCount,
      subsidyPercent: c.subsidyPercent,
      creditLimit: c.creditLimit,
      active: c.active,
      notes: c.notes || '',
    });
    setClientModalOpen(true);
  };

  const saveClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientForm.companyName.trim() || !clientForm.phone.trim()) {
      notify('نام سازمان و شماره تماس الزامی است.', 'error');
      return;
    }
    upsertCorporateClient({
      id: editingClientId,
      companyName: clientForm.companyName.trim(),
      contactPerson: clientForm.contactPerson.trim() || 'مسئول رفاهی',
      phone: clientForm.phone.trim(),
      economicCode: clientForm.economicCode.trim() || undefined,
      employeeCount: Math.max(1, Number(clientForm.employeeCount) || 1),
      subsidyPercent: Math.min(100, Math.max(0, Number(clientForm.subsidyPercent) || 0)),
      creditLimit: Math.max(0, Number(clientForm.creditLimit) || 0),
      active: clientForm.active,
      notes: clientForm.notes.trim() || undefined,
    });
    setClientModalOpen(false);
  };

  const buildSmartAnnouncementText = (client: CorporateClient) => {
    const clientPlans = db.mealPlans
      .filter((p) => p.corporateClientId === client.id && p.status !== 'delivered')
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!clientPlans.length) return '';
    const lines = clientPlans.map(
      (p) =>
        `• ${p.dayOfWeek} (${p.date}) — ${p.mealType}: ${p.menuItemName} | تعداد پیش‌بینی: ${formatNumber(p.plannedCount)} پرس`
    );
    return `سلام ${client.contactPerson} گرامی (${client.companyName})\nبرنامه غذایی سازمانی هفته پیش‌رو از مجموعه ${db.settings.name}:\n${lines.join('\n')}\nلطفاً تعداد نهایی را تا ساعت ۱۶ روز قبل از هر وعده تأیید فرمایید.\nسهم یارانه شرکت: ${formatNumber(client.subsidyPercent)}٪`;
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('متن پیام هوشمند در کلیپ‌بورد کپی شد.');
    } catch {
      notify('امکان کپی خودکار وجود ندارد؛ متن را انتخاب و کپی کنید.', 'warning');
    }
  };

  const announceAllForClient = (clientId: string) => {
    const targets = db.mealPlans.filter((p) => p.corporateClientId === clientId && p.status === 'draft');
    if (!targets.length) {
      notify('برنامه پیش‌نویسی برای این سازمان وجود ندارد.', 'info');
      return;
    }
    targets.forEach((p) => updateMealPlanStatus(p.id, 'announced'));
    notify(`${formatNumber(targets.length)} وعده به وضعیت «اعلام‌شده به سازمان» تغییر یافت.`);
  };

  const statusTextClass = (s: MealPlanStatus) => {
    if (s === 'delivered') return 'text-emerald-700';
    if (s === 'in_production') return 'text-amber-700';
    if (s === 'announced') return 'text-teal-700';
    return 'text-slate-500';
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">سازمان‌های فعال</div>
          <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(metrics.activeClients)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">قرارداد کترینگ سازمانی</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">وعده‌های در صف اجرا</div>
          <div className="mt-1.5 text-xl font-extrabold text-teal-700 tabular-nums">
            {formatNumber(metrics.pendingPortions)} پرس
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{formatNumber(metrics.activePlans)} برنامه فعال</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">ارزش کل برنامه‌ها</div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900 tabular-nums">
            {formatToman(metrics.contractValue)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">مجموع {formatNumber(metrics.totalPortions)} پرس</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">هشدار کمبود مواد اولیه</div>
          <div
            className={`mt-1.5 text-xl font-extrabold tabular-nums ${
              bomAnalysis.shortages.length > 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {formatNumber(bomAnalysis.shortages.length)} قلم
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {bomAnalysis.shortages.length > 0
              ? `برآورد خرید: ${formatToman(bomAnalysis.totalDeficitValue)}`
              : 'موجودی انبار کافی است'}
          </div>
        </div>
      </div>

      {/* Tabs + Primary Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'planner' as TabId, label: 'برنامه غذایی هفتگی', icon: CalendarDays },
            {
              id: 'smart_alerts' as TabId,
              label: `اعلام هوشمند و کمبود مواد${bomAnalysis.shortages.length ? ` (${formatNumber(bomAnalysis.shortages.length)})` : ''}`,
              icon: Bell,
            },
            { id: 'clients' as TabId, label: 'سازمان‌های طرف قرارداد', icon: Building2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {tab === 'clients' ? (
            <button
              onClick={openNewClient}
              className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              افزودن سازمان جدید
            </button>
          ) : (
            <button
              onClick={openNewPlan}
              className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              ثبت برنامه غذایی جدید
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: WEEKLY MEAL PLANNER */}
      {tab === 'planner' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-slate-800">
              لیست برنامه‌ها و سفارشات کترینگ سازمانی ({formatNumber(filteredPlans.length)})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterClientId}
                onChange={(e) => setFilterClientId(e.target.value)}
                className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              >
                <option value="all">همه سازمان‌ها</option>
                {db.corporateClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              >
                <option value="all">همه وضعیت‌ها</option>
                <option value="draft">پیش‌نویس</option>
                <option value="announced">اعلام‌شده</option>
                <option value="in_production">در حال آماده‌سازی</option>
                <option value="delivered">تحویل و فاکتور‌شده</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">تاریخ و وعده</th>
                  <th className="py-3 px-4 font-semibold">سازمان</th>
                  <th className="py-3 px-4 font-semibold">غذا</th>
                  <th className="py-3 px-4 font-semibold">تعداد (تأیید / پیش‌بینی)</th>
                  <th className="py-3 px-4 font-semibold">مبلغ کل</th>
                  <th className="py-3 px-4 font-semibold">وضعیت</th>
                  <th className="py-3 px-4 font-semibold">عملیات و گردش کار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPlans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      برنامه غذایی مطابق فیلتر یافت نشد.
                    </td>
                  </tr>
                ) : (
                  filteredPlans.map((plan) => {
                    const effectiveCount = plan.confirmedCount || plan.plannedCount;
                    const total = effectiveCount * plan.unitPrice;
                    return (
                      <tr key={plan.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{plan.dayOfWeek} · {plan.mealType}</div>
                          <div className="text-[11px] text-slate-500 font-mono" dir="ltr">{plan.date}</div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{plan.corporateClientName}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{plan.menuItemName}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">{formatToman(plan.unitPrice)} / پرس</div>
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          <span className="font-bold text-slate-900">{formatNumber(plan.confirmedCount)}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="text-slate-600">{formatNumber(plan.plannedCount)} پرس</span>
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatToman(total)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`text-xs font-bold ${statusTextClass(plan.status)}`}>
                            {MEAL_PLAN_STATUS_LABELS[plan.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {plan.status === 'draft' && (
                              <button
                                onClick={() => updateMealPlanStatus(plan.id, 'announced')}
                                className="h-7 px-2.5 text-[11px] font-semibold bg-teal-50 text-teal-800 hover:bg-teal-100 rounded-md cursor-pointer"
                              >
                                اعلام به سازمان
                              </button>
                            )}
                            {plan.status === 'announced' && (
                              <button
                                onClick={() => updateMealPlanStatus(plan.id, 'in_production')}
                                className="h-7 px-2.5 text-[11px] font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 rounded-md cursor-pointer"
                              >
                                شروع پخت
                              </button>
                            )}
                            {plan.status !== 'delivered' && (
                              <button
                                onClick={() => updateMealPlanStatus(plan.id, 'delivered')}
                                className="h-7 px-2.5 text-[11px] font-bold bg-emerald-700 text-white hover:bg-emerald-800 rounded-md cursor-pointer"
                                title="تحویل غذا، کسر خودکار مواد اولیه، ثبت سند مالی و صدور فاکتور مودیان نوع ۱"
                              >
                                تحویل و صدور فاکتور
                              </button>
                            )}
                            <button
                              onClick={() => openEditPlan(plan)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="ویرایش"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {plan.status !== 'delivered' && (
                              <button
                                onClick={() => deleteMealPlan(plan.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: SMART ALERTS & BOM DEMAND */}
      {tab === 'smart_alerts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Ingredient Demand & Shortage Analysis */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  {bomAnalysis.shortages.length > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  )}
                  محاسبه هوشمند نیاز مواد اولیه (بر اساس فرمولاسیون برنامه‌های فعال)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  مقایسه کل مصرف {formatNumber(bomAnalysis.activePlansCount)} برنامه تحویل‌نشده با موجودی فعلی انبار
                </p>
              </div>
              {bomAnalysis.totalDeficitValue > 0 && (
                <div className="text-left shrink-0">
                  <div className="text-[10px] text-slate-500">برآورد خرید کسری</div>
                  <div className="text-xs font-extrabold text-red-600 tabular-nums">
                    {formatToman(bomAnalysis.totalDeficitValue)}
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">ماده اولیه</th>
                    <th className="py-2.5 px-3 font-semibold">نیاز کل</th>
                    <th className="py-2.5 px-3 font-semibold">موجودی فعلی</th>
                    <th className="py-2.5 px-3 font-semibold">وضعیت / کسری</th>
                    <th className="py-2.5 px-3 font-semibold">تأمین‌کننده</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bomAnalysis.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        برنامه فعالی دارای فرمولاسیون مواد اولیه یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    bomAnalysis.rows.map((r) => (
                      <tr key={r.ingredientId} className={r.deficit > 0 ? 'bg-red-50/40' : ''}>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {formatNumber(r.required)} {r.unit}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600">
                          {formatNumber(r.stock)} {r.unit}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-bold">
                          {r.deficit > 0 ? (
                            <span className="text-red-700">
                              کسری {formatNumber(r.deficit)} {r.unit} ({formatToman(r.estimatedPurchaseCost)})
                            </span>
                          ) : (
                            <span className="text-emerald-700">کافی</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">{r.supplier}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Smart Announcement Composer */}
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="text-xs font-bold text-slate-900">ارسال و اعلام هوشمند برنامه به سازمان‌ها</h3>
              <p className="text-[11px] text-slate-500 mt-1">
                {formatNumber(draftPlans.length)} برنامه پیش‌نویس آماده اعلام وجود دارد. متن پیامک/نامه هر سازمان به‌صورت خودکار تولید می‌شود.
              </p>
            </div>

            {db.corporateClients.map((client) => {
              const msg = buildSmartAnnouncementText(client);
              if (!msg) return null;
              const draftsCount = db.mealPlans.filter(
                (p) => p.corporateClientId === client.id && p.status === 'draft'
              ).length;
              return (
                <div key={client.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">{client.companyName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {client.contactPerson} · <span className="font-mono" dir="ltr">{client.phone}</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-teal-700">
                      {draftsCount > 0 ? `${formatNumber(draftsCount)} پیش‌نویس` : 'اعلام‌شده'}
                    </span>
                  </div>

                  <pre className="whitespace-pre-wrap text-[11px] leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3 text-slate-700 font-sans">
                    {msg}
                  </pre>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyText(msg)}
                      className="h-8 px-3 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      کپی متن پیام
                    </button>
                    {draftsCount > 0 && (
                      <button
                        onClick={() => announceAllForClient(client.id)}
                        className="h-8 px-3 text-[11px] font-bold bg-teal-700 hover:bg-teal-800 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        علامت‌گذاری به‌عنوان اعلام‌شده
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: CORPORATE CLIENTS */}
      {tab === 'clients' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {db.corporateClients.map((client) => {
            const clientPlans = db.mealPlans.filter((p) => p.corporateClientId === client.id);
            const totalVolume = clientPlans.reduce(
              (s, p) => s + (p.confirmedCount || p.plannedCount) * p.unitPrice,
              0
            );
            return (
              <div key={client.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{client.companyName}</h3>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      رابط: {client.contactPerson} · <span className="font-mono" dir="ltr">{client.phone}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => openEditClient(client)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                    title="ویرایش سازمان"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500">تعداد پرسنل</div>
                    <div className="font-bold text-slate-900 tabular-nums">{formatNumber(client.employeeCount)} نفر</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">سهم یارانه شرکت</div>
                    <div className="font-bold text-teal-700 tabular-nums">{formatNumber(client.subsidyPercent)}٪</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">سقف اعتبار ماهانه</div>
                    <div className="font-semibold text-slate-800 tabular-nums">{formatToman(client.creditLimit)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">گردش برنامه‌ها</div>
                    <div className="font-semibold text-slate-800 tabular-nums">{formatToman(totalVolume)}</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>کد اقتصادی: {client.economicCode || 'ثبت‌نشده'}</span>
                  <span className={client.active ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                    {client.active ? 'فعال' : 'غیرفعال'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MEAL PLAN MODAL */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={savePlan}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingPlanId ? 'ویرایش برنامه غذایی سازمانی' : 'ثبت برنامه غذایی سازمانی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تاریخ</label>
                <input
                  type="date"
                  required
                  value={planForm.date}
                  onChange={(e) => setPlanForm((f) => ({ ...f, date: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">وعده غذایی</label>
                <select
                  value={planForm.mealType}
                  onChange={(e) => setPlanForm((f) => ({ ...f, mealType: e.target.value as MealType }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                >
                  {MEAL_TYPES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">سازمان / شرکت</label>
                <select
                  required
                  value={planForm.corporateClientId}
                  onChange={(e) => setPlanForm((f) => ({ ...f, corporateClientId: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                >
                  {db.corporateClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} ({formatNumber(c.employeeCount)} نفر)
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">غذا از منو</label>
                <select
                  required
                  value={planForm.menuItemId}
                  onChange={(e) => {
                    const dish = db.menuItems.find((m) => m.id === e.target.value);
                    setPlanForm((f) => ({
                      ...f,
                      menuItemId: e.target.value,
                      unitPrice: dish ? Math.round(dish.price * 0.9) : f.unitPrice,
                    }));
                  }}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                >
                  {db.menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — قیمت عادی: {formatToman(m.price)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">قیمت قراردادی هر پرس (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={planForm.unitPrice}
                  onChange={(e) => setPlanForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">وضعیت برنامه</label>
                <select
                  value={planForm.status}
                  onChange={(e) => setPlanForm((f) => ({ ...f, status: e.target.value as MealPlanStatus }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                >
                  <option value="draft">پیش‌نویس</option>
                  <option value="announced">اعلام‌شده به سازمان</option>
                  <option value="in_production">در حال آماده‌سازی</option>
                  <option value="delivered">تحویل‌شده</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تعداد پیش‌بینی (پرس)</label>
                <input
                  type="number"
                  min={1}
                  value={planForm.plannedCount}
                  onChange={(e) => setPlanForm((f) => ({ ...f, plannedCount: Number(e.target.value) }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تعداد تأیید نهایی سازمان</label>
                <input
                  type="number"
                  min={0}
                  value={planForm.confirmedCount}
                  onChange={(e) => setPlanForm((f) => ({ ...f, confirmedCount: Number(e.target.value) }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">توضیحات بسته‌بندی / ارسال</label>
                <input
                  type="text"
                  value={planForm.notes}
                  onChange={(e) => setPlanForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="مثال: ارسال با ظروف فوم گرم تا ساعت ۱۲:۱۵"
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره برنامه
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CORPORATE CLIENT MODAL */}
      {clientModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveClient}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingClientId ? 'ویرایش سازمان طرف قرارداد' : 'افزودن سازمان جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">نام شرکت / سازمان</label>
                <input
                  type="text"
                  required
                  value={clientForm.companyName}
                  onChange={(e) => setClientForm((f) => ({ ...f, companyName: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">نام رابط / مسئول رفاهی</label>
                <input
                  type="text"
                  value={clientForm.contactPerson}
                  onChange={(e) => setClientForm((f) => ({ ...f, contactPerson: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">شماره تماس</label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={clientForm.phone}
                  onChange={(e) => setClientForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">کد اقتصادی (برای فاکتور مودیان)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={clientForm.economicCode}
                  onChange={(e) => setClientForm((f) => ({ ...f, economicCode: e.target.value }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تعداد پرسنل</label>
                <input
                  type="number"
                  min={1}
                  value={clientForm.employeeCount}
                  onChange={(e) => setClientForm((f) => ({ ...f, employeeCount: Number(e.target.value) }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">درصد یارانه سازمان</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={clientForm.subsidyPercent}
                  onChange={(e) => setClientForm((f) => ({ ...f, subsidyPercent: Number(e.target.value) }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">سقف اعتبار ماهانه (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={clientForm.creditLimit}
                  onChange={(e) => setClientForm((f) => ({ ...f, creditLimit: Number(e.target.value) }))}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره سازمان
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
