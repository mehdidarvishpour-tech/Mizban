import { useMemo, useState } from 'react';
import { Copy, Plus, Search, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { Customer, LoyaltyTier } from '../types/restaurant';
import { formatDate, formatNumber, formatToman } from '../utils/format';

export function CrmView() {
  const { db, upsertCustomer, adjustCustomerPoints, logCampaign, notify } = useRestaurant();
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | LoyaltyTier>('all');
  const [selectedCustId, setSelectedCustId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formBirthday, setFormBirthday] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [campTitle, setCampTitle] = useState('');
  const [campSegment, setCampSegment] = useState('همه مشتریان');
  const [campMessage, setCampMessage] = useState(
    'همراه گرامی رستوران میزبان، به پاس همراهی شما در سفارش بعدی ۱۵٪ امتیاز بیشتر هدیه می‌گیرید.'
  );

  const filtered = useMemo(() => {
    return db.customers.filter((c) => {
      if (tierFilter !== 'all' && c.tier !== tierFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return c.name.toLowerCase().includes(q) || c.phone.includes(q);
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
      birthday: formBirthday || undefined,
      notes: formNotes.trim() || undefined,
    });
    setFormName('');
    setFormPhone('');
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

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام یا موبایل..."
              className="h-10 w-60 pr-9 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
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

        <button
          onClick={() => setNewOpen(true)}
          className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          ثبت مشتری جدید
        </button>
      </div>

      {/* Main Split: Directory + Campaign Composer */}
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

        {/* Side Panel: Customer Details OR Campaign Composer */}
        <div className="lg:col-span-4 space-y-5">
          {selectedCustomer ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{selectedCustomer.name}</h3>
                  <div className="text-xs font-mono text-slate-500 mt-0.5" dir="ltr">
                    {selectedCustomer.phone}
                  </div>
                </div>
                <button onClick={() => setSelectedCustId(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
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
                      <div key={o.id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-mono font-bold">#{o.orderNumber}</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-slate-500">{formatDate(o.createdAt)}</span>
                        </div>
                        <span className="font-semibold tabular-nums">{formatToman(o.total)}</span>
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
                متن پیام را برای ارسال در پنل پیامکی کپی کنید و سابقه کمپین را در سیستم نگه دارید.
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
    </div>
  );
}
