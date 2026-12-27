import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  MessageSquareText,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { Customer, FestivalCampaign, LoyaltyTier } from '../types/restaurant';
import {
  BALE_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatNumber,
  formatToman,
  normalizeIranPhoneForBale,
  todayIsoDate,
} from '../utils/format';

type CrmTab = 'customers' | 'festivals' | 'bale';

export function CrmView() {
  const {
    db,
    activeUser,
    upsertCustomer,
    adjustCustomerPoints,
    logCampaign,
    upsertFestival,
    toggleFestival,
    deleteFestival,
    queueBaleInvoiceForOrder,
    updateBaleMessageStatus,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<CrmTab>('customers');
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | LoyaltyTier>('all');
  const [selectedCustId, setSelectedCustId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formBaleId, setFormBaleId] = useState('');
  const [formBirthday, setFormBirthday] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [campTitle, setCampTitle] = useState('');
  const [campSegment, setCampSegment] = useState('همه مشتریان');
  const [campMessage, setCampMessage] = useState(
    'همراه گرامی رستوران میزبان، به پاس همراهی شما در سفارش بعدی ۱۵٪ امتیاز بیشتر هدیه می‌گیرید.'
  );

  // Festivals state
  const [festModalOpen, setFestModalOpen] = useState(false);
  const [editingFestId, setEditingFestId] = useState<string | undefined>(undefined);
  const [festTitle, setFestTitle] = useState('');
  const [festCode, setFestCode] = useState('');
  const [festDesc, setFestDesc] = useState('');
  const [festPct, setFestPct] = useState('10');
  const [festFixed, setFestFixed] = useState('0');
  const [festMin, setFestMin] = useState('0');
  const [festMultiplier, setFestMultiplier] = useState('2');
  const [festCatId, setFestCatId] = useState('');
  const [festStart, setFestStart] = useState(todayIsoDate());
  const [festEnd, setFestEnd] = useState(todayIsoDate());

  // Bale manual re-queue state
  const [baleOrderId, setBaleOrderId] = useState('');
  const [balePhoneOverride, setBalePhoneOverride] = useState('');

  const filtered = useMemo(() => {
    return db.customers.filter((c) => {
      if (tierFilter !== 'all' && c.tier !== tierFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          (c.baleId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.customers, search, tierFilter]);

  const selectedCustomer: Customer | undefined = db.customers.find((c) => c.id === selectedCustId);
  const customerOrders = useMemo(
    () => (selectedCustId ? db.orders.filter((o) => o.customerId === selectedCustId) : []),
    [db.orders, selectedCustId]
  );

  const handleSaveCustomer = () => {
    if (!formName.trim() || !formPhone.trim()) return;
    upsertCustomer({
      name: formName.trim(),
      phone: formPhone.trim(),
      baleId: formBaleId.trim() || undefined,
      birthday: formBirthday || undefined,
      notes: formNotes.trim() || undefined,
    });
    setFormName('');
    setFormPhone('');
    setFormBaleId('');
    setFormBirthday('');
    setFormNotes('');
    setNewOpen(false);
  };

  const handleCopyCampaign = () => {
    const count =
      campSegment === 'همه مشتریان'
        ? db.customers.length
        : db.customers.filter((c) =>
            campSegment === 'طلایی و VIP' ? c.tier === 'طلایی' || c.tier === 'VIP' : c.tier === campSegment
          ).length;
    navigator.clipboard?.writeText(campMessage).catch(() => {});
    logCampaign(campTitle.trim() || 'پیام باشگاه مشتریان', campSegment, count, campMessage);
    setCampTitle('');
  };

  const openNewFestival = () => {
    setEditingFestId(undefined);
    setFestTitle('');
    setFestCode(`FST-${Math.floor(100 + Math.random() * 900)}`);
    setFestDesc('');
    setFestPct('10');
    setFestFixed('0');
    setFestMin('200000');
    setFestMultiplier('2');
    setFestCatId('');
    setFestStart(todayIsoDate());
    setFestEnd(todayIsoDate());
    setFestModalOpen(true);
  };

  const openEditFestival = (fest: FestivalCampaign) => {
    setEditingFestId(fest.id);
    setFestTitle(fest.title);
    setFestCode(fest.code);
    setFestDesc(fest.description);
    setFestPct(String(fest.discountPercent));
    setFestFixed(String(fest.fixedDiscount));
    setFestMin(String(fest.minOrderAmount));
    setFestMultiplier(String(fest.bonusPointsMultiplier));
    setFestCatId(fest.applicableCategoryId || '');
    setFestStart(fest.startDate);
    setFestEnd(fest.endDate);
    setFestModalOpen(true);
  };

  const handleSaveFestival = () => {
    if (!festTitle.trim() || !festCode.trim()) return;
    upsertFestival({
      id: editingFestId,
      title: festTitle.trim(),
      code: festCode.trim().toUpperCase(),
      description: festDesc.trim() || 'تخفیف و امتیاز ویژه جشنواره',
      discountPercent: Math.max(0, Math.min(100, Number(festPct) || 0)),
      fixedDiscount: Math.max(0, Number(festFixed) || 0),
      minOrderAmount: Math.max(0, Number(festMin) || 0),
      bonusPointsMultiplier: Math.max(1, Number(festMultiplier) || 1),
      applicableCategoryId: festCatId || undefined,
      startDate: festStart || todayIsoDate(),
      endDate: festEnd || todayIsoDate(),
      active: true,
    });
    setFestModalOpen(false);
  };

  const handleCopyBaleMessage = (message: string) => {
    navigator.clipboard?.writeText(message).catch(() => {});
    notify('متن فاکتور بله در کلیپ‌بورد کپی شد.');
  };

  const handleOpenBale = (msgId: string, baleId?: string, phone?: string, text?: string) => {
    if (text) {
      navigator.clipboard?.writeText(text).catch(() => {});
    }
    const cleanId = (baleId || '').replace(/^@/, '').trim();
    const normalizedPhone = phone ? normalizeIranPhoneForBale(phone) : '';
    const targetUrl = cleanId ? `https://ble.ir/${encodeURIComponent(cleanId)}` : 'https://ble.ir/';
    updateBaleMessageStatus(msgId, 'opened');
    const a = document.createElement('a');
    a.href = targetUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    notify(
      cleanId
        ? 'متن فاکتور کپی شد و صفحه پیام‌رسان بله در تب جدید باز شد.'
        : `متن فاکتور کپی شد؛ در پیام‌رسان بله شماره ${normalizedPhone || phone || ''} را جستجو و ارسال کنید.`,
      'info'
    );
  };

  const handleManualQueueBale = () => {
    if (!baleOrderId) {
      notify('لطفاً یک فاکتور انتخاب کنید.', 'warning');
      return;
    }
    queueBaleInvoiceForOrder(baleOrderId, balePhoneOverride.trim() || undefined);
    setBalePhoneOverride('');
  };

  const activeFestivalsCount = db.festivals.filter((f) => f.active).length;
  const queuedBaleCount = db.baleMessages.filter((m) => m.status === 'queued').length;

  return (
    <div className="space-y-6">
      {/* Top Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            onClick={() => setTab('customers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
              tab === 'customers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            مشتریان و امتیاز ({formatNumber(db.customers.length)})
          </button>
          <button
            onClick={() => setTab('festivals')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
              tab === 'festivals' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            جشنواره‌ها و تخفیف‌ها ({formatNumber(activeFestivalsCount)})
          </button>
          <button
            onClick={() => setTab('bale')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
              tab === 'bale' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            ارسال فاکتور بله ({formatNumber(queuedBaleCount)})
          </button>
        </div>

        {tab === 'customers' && (
          <button
            onClick={() => setNewOpen(true)}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            ثبت مشتری جدید
          </button>
        )}

        {tab === 'festivals' && activeUser.permissions.canManageFestivals && (
          <button
            onClick={openNewFestival}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            ایجاد جشنواره جدید
          </button>
        )}
      </div>

      {/* TAB 1: CUSTOMERS & LOYALTY */}
      {tab === 'customers' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی نام، موبایل یا آیدی بله..."
                className="h-10 w-64 pr-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['all', 'VIP', 'طلایی', 'نقره‌ای', 'برنزی'] as const).map((tier) => (
                <button
                  key={tier}
                  onClick={() => setTierFilter(tier)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                    tierFilter === tier ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tier === 'all' ? 'همه سطوح' : tier}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                      <th className="py-3 px-4">مشتری</th>
                      <th className="py-3 px-4">سطح باشگاه</th>
                      <th className="py-3 px-4">امتیاز فعلی</th>
                      <th className="py-3 px-4">دفعات خرید</th>
                      <th className="py-3 px-4">جمع خرید</th>
                      <th className="py-3 px-4">غذا مورد علاقه</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((cust) => (
                      <tr
                        key={cust.id}
                        onClick={() => setSelectedCustId(cust.id)}
                        className={`cursor-pointer transition-colors ${
                          selectedCustId === cust.id ? 'bg-teal-50/60' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{cust.name}</div>
                          <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                            {cust.phone}
                            {cust.baleId ? ` · @${cust.baleId.replace(/^@/, '')}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-teal-800">{cust.tier}</td>
                        <td className="py-3 px-4 tabular-nums font-bold text-slate-900">
                          {formatNumber(cust.points)} امتیاز
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700">
                          {formatNumber(cust.visitCount)} بار
                        </td>
                        <td className="py-3 px-4 tabular-nums font-semibold text-slate-900">
                          {formatToman(cust.totalSpent)}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{cust.favoriteItem || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-4 space-y-5">
              {selectedCustomer ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{selectedCustomer.name}</h3>
                      <div className="text-xs font-mono text-slate-500 mt-0.5" dir="ltr">
                        {selectedCustomer.phone}
                      </div>
                      {selectedCustomer.baleId && (
                        <div className="text-[11px] font-mono text-teal-700 mt-0.5" dir="ltr">
                          بله: @{selectedCustomer.baleId.replace(/^@/, '')}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => setSelectedCustId(null)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div>
                      <div className="text-slate-500">موجودی امتیاز</div>
                      <div className="font-bold text-teal-800 tabular-nums mt-0.5">
                        {formatNumber(selectedCustomer.points)} امتیاز
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">ارزش نقدی امتیاز</div>
                      <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                        {formatToman(selectedCustomer.points * db.settings.pointValue)}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => adjustCustomerPoints(selectedCustomer.id, 10, '۱۰ امتیاز تشویقی افزوده شد.')}
                      className="flex-1 h-9 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer"
                    >
                      +۱۰ امتیاز هدیه
                    </button>
                    <button
                      onClick={() => adjustCustomerPoints(selectedCustomer.id, -10, '۱۰ امتیاز کسر شد.')}
                      className="flex-1 h-9 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg cursor-pointer"
                    >
                      -۱۰ امتیاز
                    </button>
                  </div>
                  {selectedCustomer.notes && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">
                      یادداشت: {selectedCustomer.notes}
                    </div>
                  )}
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 mb-2">تاریخچه سفارش‌ها</h4>
                    {customerOrders.length === 0 ? (
                      <p className="text-xs text-slate-400">سفارشی ثبت نشده است.</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {customerOrders.map((o) => (
                          <div key={o.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="font-mono font-bold">#{o.orderNumber}</span>
                              <span className="text-slate-400 mx-1">·</span>
                              <span className="text-slate-500">{formatDate(o.createdAt)}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold tabular-nums">{formatToman(o.total)}</span>
                              <button
                                onClick={() => queueBaleInvoiceForOrder(o.id, selectedCustomer.phone)}
                                className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                                title="ارسال فاکتور به بله"
                              >
                                بله
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
                  <h3 className="text-sm font-bold text-slate-900">آماده‌سازی پیامک و کمپین مشتریان</h3>
                  <p className="text-xs text-slate-500">
                    متن پیام را برای ارسال در پنل پیامکی یا پیام‌رسان بله کپی کنید و سابقه کمپین را در سیستم نگه دارید.
                  </p>
                  <input
                    type="text"
                    value={campTitle}
                    onChange={(e) => setCampTitle(e.target.value)}
                    placeholder="عنوان کمپین (مثلاً تخفیف تولد)"
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg"
                  />
                  <select
                    value={campSegment}
                    onChange={(e) => setCampSegment(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="همه مشتریان">همه مشتریان ({formatNumber(db.customers.length)} نفر)</option>
                    <option value="طلایی و VIP">سطح طلایی و VIP</option>
                    <option value="نقره‌ای">سطح نقره‌ای</option>
                    <option value="برنزی">سطح برنزی</option>
                  </select>
                  <textarea
                    rows={4}
                    value={campMessage}
                    onChange={(e) => setCampMessage(e.target.value)}
                    className="w-full p-3 text-xs border border-slate-200 rounded-lg leading-relaxed"
                  />
                  <button
                    onClick={handleCopyCampaign}
                    className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    کپی متن و ثبت در تاریخچه کمپین
                  </button>

                  {db.campaigns.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="text-[11px] font-bold text-slate-500">آخرین کمپین‌های ثبت‌شده</div>
                      {db.campaigns.slice(0, 3).map((cmp) => (
                        <div key={cmp.id} className="text-[11px] bg-slate-50 rounded-lg p-2.5">
                          <div className="font-bold text-slate-800">
                            {cmp.title} · {cmp.segment}
                          </div>
                          <div className="text-slate-500 mt-0.5 line-clamp-2">{cmp.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* TAB 2: FESTIVALS & PROMOTIONS */}
      {tab === 'festivals' && (
        <div className="space-y-4">
          {!activeUser.permissions.canManageFestivals && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs font-medium">
              کاربر فعلی ({activeUser.fullName}) مجوز ویرایش جشنواره‌ها را ندارد و تنها می‌تواند فهرست فعال را مشاهده کند.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {db.festivals.map((fest) => {
              const catName = fest.applicableCategoryId
                ? db.categories.find((c) => c.id === fest.applicableCategoryId)?.name || 'دسته مشخص'
                : 'همه دسته‌ها';
              return (
                <div
                  key={fest.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                    fest.active ? 'border-teal-300' : 'border-slate-200 opacity-75'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{fest.title}</div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {fest.code} · {fest.startDate} تا {fest.endDate}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          fest.active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {fest.active ? 'فعال' : 'متوقف'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{fest.description}</p>
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 block text-[11px]">میزان تخفیف</span>
                        <span className="font-bold text-teal-800 tabular-nums">
                          {fest.discountPercent > 0 ? `${formatNumber(fest.discountPercent)}٪` : ''}
                          {fest.discountPercent > 0 && fest.fixedDiscount > 0 ? ' + ' : ''}
                          {fest.fixedDiscount > 0 ? formatToman(fest.fixedDiscount) : ''}
                          {fest.discountPercent === 0 && fest.fixedDiscount === 0 ? 'بدون تخفیف نقدی' : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">ضریب امتیاز باشگاه</span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatNumber(fest.bonusPointsMultiplier)}× برابر
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">حداقل مبلغ فاکتور</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatToman(fest.minOrderAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">شامل منو</span>
                        <span className="font-semibold text-slate-800">{catName}</span>
                      </div>
                    </div>
                  </div>

                  {activeUser.permissions.canManageFestivals && (
                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                      <button
                        onClick={() => toggleFestival(fest.id)}
                        className={`flex-1 h-9 text-xs font-semibold rounded-lg cursor-pointer ${
                          fest.active
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            : 'bg-teal-700 hover:bg-teal-800 text-white'
                        }`}
                      >
                        {fest.active ? 'توقف جشنواره' : 'فعال‌سازی'}
                      </button>
                      <button
                        onClick={() => openEditFestival(fest)}
                        className="h-9 px-3 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        title="ویرایش"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteFestival(fest.id)}
                        className="h-9 px-3 text-slate-500 hover:text-red-700 bg-slate-100 hover:bg-red-50 rounded-lg cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: BALE MESSENGER INVOICE LOG */}
      {tab === 'bale' && (
        <div className="space-y-5">
          {/* Manual Re-queue Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">ارسال خودکار و صف فاکتور پیام‌رسان بله</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  با ثبت هر فاکتور، پیام فرمت‌شده آن همراه با امتیاز دریافتی به‌صورت خودکار در این صف ایجاد می‌شود. وضعیت ارسال خودکار:{' '}
                  <span className="font-bold text-teal-800">
                    {db.settings.baleAutoSend ? 'فعال' : 'غیرفعال'}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs pt-1">
              <select
                value={baleOrderId}
                onChange={(e) => setBaleOrderId(e.target.value)}
                className="flex-1 min-w-[220px] h-10 px-3 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">انتخاب فاکتور برای تولید و صف‌بندی پیام بله...</option>
                {db.orders.slice(0, 30).map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.orderNumber} · {o.customerName || 'مهمان'} · {formatToman(o.total)}
                    {o.customerPhone ? ` (${o.customerPhone})` : ''}
                  </option>
                ))}
              </select>
              <input
                type="tel"
                dir="ltr"
                value={balePhoneOverride}
                onChange={(e) => setBalePhoneOverride(e.target.value)}
                placeholder="شماره همراه مشتری (اختیاری)"
                className="w-52 h-10 px-3 text-right border border-slate-200 rounded-lg"
              />
              <button
                onClick={handleManualQueueBale}
                className="h-10 px-4 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                ایجاد پیام فاکتور در صف بله
              </button>
            </div>
          </div>

          {/* Messages List */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                    <th className="py-3 px-4">فاکتور / مشتری</th>
                    <th className="py-3 px-4">شماره / شناسه بله</th>
                    <th className="py-3 px-4">زمان ثبت</th>
                    <th className="py-3 px-4">وضعیت</th>
                    <th className="py-3 px-4">متن فاکتور</th>
                    <th className="py-3 px-4">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.baleMessages.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        هنوز پیامی برای ارسال به بله ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    db.baleMessages.map((msg) => (
                      <tr key={msg.id} className="hover:bg-slate-50/60 align-top">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-slate-900">#{msg.orderNumber}</div>
                          <div className="text-slate-600 mt-0.5">{msg.customerName}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-700" dir="ltr">
                          <div>{msg.phone}</div>
                          {msg.baleId && <div className="text-teal-700">@{msg.baleId.replace(/^@/, '')}</div>}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                          {formatDateTime(msg.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              msg.status === 'sent'
                                ? 'text-emerald-700'
                                : msg.status === 'opened'
                                  ? 'text-teal-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {BALE_STATUS_LABELS[msg.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <pre className="text-[11px] font-sans whitespace-pre-wrap text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2 max-h-24 overflow-y-auto">
                            {msg.message}
                          </pre>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex flex-col gap-1.5">
                            <button
                              onClick={() => handleCopyBaleMessage(msg.message)}
                              className="h-7 px-2.5 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              کپی متن
                            </button>
                            <button
                              onClick={() => handleOpenBale(msg.id, msg.baleId, msg.phone, msg.message)}
                              className="h-7 px-2.5 text-[11px] font-semibold bg-teal-50 hover:bg-teal-100 text-teal-800 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              باز کردن بله
                            </button>
                            {msg.status !== 'sent' && (
                              <button
                                onClick={() => updateBaleMessageStatus(msg.id, 'sent')}
                                className="h-7 px-2.5 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-md inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                ثبت به‌عنوان ارسال‌شده
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {newOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-sm border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">عضویت مشتری جدید</h3>
            <input
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="نام و نام خانوادگی"
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="tel"
              dir="ltr"
              value={formPhone}
              onChange={(e) => setFormPhone(e.target.value)}
              placeholder="0912..."
              className="w-full h-10 px-3 text-xs text-right border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              dir="ltr"
              value={formBaleId}
              onChange={(e) => setFormBaleId(e.target.value)}
              placeholder="نام کاربری بله (اختیاری، مثل ali_rezaei)"
              className="w-full h-10 px-3 text-xs text-right border border-slate-200 rounded-lg"
            />
            <input
              type="date"
              value={formBirthday}
              onChange={(e) => setFormBirthday(e.target.value)}
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
            />
            <textarea
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="سلیقه، ترجیح میز یا یادداشت..."
              className="w-full p-3 text-xs border border-slate-200 rounded-lg"
            />
            <div className="flex gap-2 pt-1">
              <button
                onClick={handleSaveCustomer}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت مشتری
              </button>
              <button
                onClick={() => {
                  setNewOpen(false);
                  notify('عملیات لغو شد.', 'info');
                }}
                className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Festival Create/Edit Modal */}
      {festModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md border border-slate-200 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingFestId ? 'ویرایش جشنواره' : 'ایجاد جشنواره و طرح تخفیفی جدید'}
              </h3>
              <button onClick={() => setFestModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">عنوان جشنواره</label>
                <input
                  type="text"
                  value={festTitle}
                  onChange={(e) => setFestTitle(e.target.value)}
                  placeholder="مثلاً جشنواره یلدا یا ناهار سازمانی"
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">کد جشنواره</label>
                <input
                  type="text"
                  dir="ltr"
                  value={festCode}
                  onChange={(e) => setFestCode(e.target.value)}
                  className="w-full h-9 px-3 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">دسته‌بندی هدف</label>
                <select
                  value={festCatId}
                  onChange={(e) => setFestCatId(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">همه دسته‌های منو</option>
                  {db.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">درصد تخفیف (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={festPct}
                  onChange={(e) => setFestPct(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تخفیف مبلغ ثابت (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={festFixed}
                  onChange={(e) => setFestFixed(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">حداقل خرید (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={festMin}
                  onChange={(e) => setFestMin(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ضریب امتیاز باشگاه</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={festMultiplier}
                  onChange={(e) => setFestMultiplier(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تاریخ شروع</label>
                <input
                  type="date"
                  value={festStart}
                  onChange={(e) => setFestStart(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تاریخ پایان</label>
                <input
                  type="date"
                  value={festEnd}
                  onChange={(e) => setFestEnd(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">توضیحات</label>
                <textarea
                  rows={2}
                  value={festDesc}
                  onChange={(e) => setFestDesc(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg"
                  placeholder="شرایط استفاده از جشنواره..."
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSaveFestival}
                className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره جشنواره
              </button>
              <button
                onClick={() => setFestModalOpen(false)}
                className="h-10 px-4 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
