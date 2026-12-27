import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Pencil, Plus, Printer, QrCode, Trash2, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { MenuItem } from '../types/restaurant';
import { calculateRecipeCost, formatNumber, formatToman } from '../utils/format';
import { DishMedia } from './DishMedia';

export function MenuBuilderView() {
  const {
    db,
    upsertCategory,
    deleteCategory,
    upsertMenuItem,
    deleteMenuItem,
    toggleMenuAvailability,
  } = useRestaurant();

  const [tab, setTab] = useState<'items' | 'categories' | 'preview_qr'>('items');
  const [selectedTableCode, setSelectedTableCode] = useState(db.tables[0]?.code || 'T1');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatStation, setNewCatStation] = useState(db.stations[1]?.id || db.stations[0]?.id || 'st_kitchen');

  const menuUrl = `${db.settings.digitalMenuBaseUrl}/${selectedTableCode}`;

  useEffect(() => {
    QRCode.toDataURL(menuUrl, { width: 280, margin: 2, color: { dark: '#0F172A', light: '#FFFFFF' } })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [menuUrl]);

  const stationName = (id: string) => db.stations.find((s) => s.id === id)?.name || 'آشپزخانه';
  const catName = (id: string) => db.categories.find((c) => c.id === id)?.name || 'دسته‌بندی نشده';

  const openNewItem = () => {
    setEditingItem({
      sku: `MN-${db.menuItems.length + 10}`,
      name: '',
      subtitle: '',
      categoryId: db.categories[0]?.id || '',
      price: 250000,
      stationId: db.categories[0]?.defaultStationId || db.stations[0]?.id || 'st_kitchen',
      prepMinutes: 12,
      description: '',
      available: true,
      showInKiosk: true,
      showInDigitalMenu: true,
      recipe: [],
    });
  };

  const handleSaveItem = () => {
    if (!editingItem?.name?.trim() || !editingItem.categoryId) return;
    upsertMenuItem({
      id: editingItem.id,
      sku: editingItem.sku?.trim() || `MN-${Date.now().toString().slice(-3)}`,
      name: editingItem.name.trim(),
      subtitle: editingItem.subtitle?.trim(),
      categoryId: editingItem.categoryId,
      price: Math.max(0, Number(editingItem.price) || 0),
      stationId: editingItem.stationId || db.stations[0]?.id || 'st_kitchen',
      prepMinutes: Math.max(1, Number(editingItem.prepMinutes) || 10),
      description: editingItem.description?.trim() || '',
      image: editingItem.image,
      available: editingItem.available ?? true,
      showInKiosk: editingItem.showInKiosk ?? true,
      showInDigitalMenu: editingItem.showInDigitalMenu ?? true,
      modifiers: editingItem.modifiers || [],
      recipe: editingItem.recipe || [],
    });
    setEditingItem(null);
  };

  const handleAddCategory = () => {
    if (!newCatName.trim()) return;
    upsertCategory({ name: newCatName.trim(), defaultStationId: newCatStation });
    setNewCatName('');
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation & Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {([
            ['items', 'آیتم‌های منو'],
            ['categories', 'دسته‌بندی‌ها'],
            ['preview_qr', 'پیش‌نمایش دیجیتال و QR'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'items' && (
          <button
            onClick={openNewItem}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            افزودن غذای جدید
          </button>
        )}
      </div>

      {/* Items Table */}
      {tab === 'items' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-3 px-4">نام غذا</th>
                  <th className="py-3 px-4">دسته‌بندی</th>
                  <th className="py-3 px-4">مسیر چاپ کانتر</th>
                  <th className="py-3 px-4">قیمت فروش</th>
                  <th className="py-3 px-4">بهای تولید (فرمول)</th>
                  <th className="py-3 px-4">کانال نمایش</th>
                  <th className="py-3 px-4">وضعیت</th>
                  <th className="py-3 px-4 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.menuItems.map((item) => {
                  const cost = calculateRecipeCost(item.recipe, db.ingredients);
                  const margin = item.price > 0 ? Math.round(((item.price - cost) / item.price) * 100) : 0;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-9 rounded-md overflow-hidden shrink-0 border border-slate-200">
                            <DishMedia src={item.image} alt={item.name} className="w-full h-full" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{item.name}</div>
                            <div className="text-[11px] font-mono text-slate-400">{item.sku}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{catName(item.categoryId)}</td>
                      <td className="py-3 px-4 text-slate-700">{stationName(item.stationId)}</td>
                      <td className="py-3 px-4 font-bold tabular-nums text-slate-900">{formatToman(item.price)}</td>
                      <td className="py-3 px-4 tabular-nums">
                        <div className="text-slate-700">{formatToman(cost)}</div>
                        <div className="text-[11px] text-emerald-700">حاشیه سود {formatNumber(margin)}٪</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-[11px]">
                        {[item.showInDigitalMenu && 'منوی QR', item.showInKiosk && 'کیوسک']
                          .filter(Boolean)
                          .join(' · ') || 'فقط صندوق'}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          onClick={() => toggleMenuAvailability(item.id)}
                          className={`text-xs font-semibold cursor-pointer ${
                            item.available ? 'text-emerald-700 hover:text-emerald-900' : 'text-red-700 hover:text-red-900'
                          }`}
                        >
                          {item.available ? 'موجود' : 'ناموجود'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => setEditingItem(item)}
                            className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-md cursor-pointer"
                            title="ویرایش"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteMenuItem(item.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories Tab */}
      {tab === 'categories' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">نام دسته‌بندی جدید</label>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="مثلاً دسر و کیک خانگی"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
            <div className="w-full sm:w-56">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">چاپگر پیش‌فرض</label>
              <select
                value={newCatStation}
                onChange={(e) => setNewCatStation(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {db.stations.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </select>
            </div>
            <button
              onClick={handleAddCategory}
              className="h-10 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer"
            >
              افزودن دسته
            </button>
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {db.categories.map((cat) => {
              const count = db.menuItems.filter((m) => m.categoryId === cat.id).length;
              return (
                <div key={cat.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{cat.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      چاپگر پیش‌فرض: {stationName(cat.defaultStationId)} · {formatNumber(count)} غذا
                    </div>
                  </div>
                  <button
                    onClick={() => deleteCategory(cat.id)}
                    className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    title="حذف دسته‌بندی"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Digital Menu Preview + Real QR Code */}
      {tab === 'preview_qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* QR Card */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-teal-700" />
              <h3 className="text-sm font-bold text-slate-900">تولید بارکد QR اختصاصی میزها</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              مشتریان با اسکن این کد، منوی دیجیتال آنلاین را با قیمت‌های به‌روز و موجودی لحظه‌ای روی گوشی خود مشاهده می‌کنند.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">انتخاب میز برای چاپ استند</label>
              <select
                value={selectedTableCode}
                onChange={(e) => setSelectedTableCode(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {db.tables.map((t) => (
                  <option key={t.id} value={t.code}>{t.name} ({t.zone})</option>
                ))}
              </select>
            </div>

            <div className="thermal-sheet bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center space-y-3">
              <div className="text-sm font-extrabold text-slate-900">{db.settings.name}</div>
              <div className="text-xs text-slate-600">
                منوی دیجیتال · میز {db.tables.find((t) => t.code === selectedTableCode)?.name || selectedTableCode}
              </div>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR کد منوی ${selectedTableCode}`}
                  className="w-48 h-48 mx-auto rounded-lg border border-slate-200 bg-white p-2"
                />
              )}
              <div className="text-[11px] font-mono text-slate-500 break-all" dir="ltr">
                {menuUrl}
              </div>
            </div>

            <button
              onClick={() => window.print()}
              className="w-full h-11 inline-flex items-center justify-center gap-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              چاپ استند QR میز
            </button>
          </div>

          {/* Mobile Digital Menu Live Preview */}
          <div className="lg:col-span-7 flex justify-center">
            <div className="w-full max-w-[390px] bg-white border-[8px] border-slate-900 rounded-[2.2rem] overflow-hidden shadow-lg">
              <div className="bg-slate-900 text-white px-5 py-4 text-center">
                <div className="text-sm font-extrabold">{db.settings.name}</div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  منوی دیجیتال · {db.settings.branch}
                </div>
              </div>
              <div className="max-h-[540px] overflow-y-auto p-4 space-y-5 bg-[#F6F7F8]">
                {db.categories.map((cat) => {
                  const items = db.menuItems.filter(
                    (m) => m.categoryId === cat.id && m.showInDigitalMenu && m.available
                  );
                  if (items.length === 0) return null;
                  return (
                    <div key={cat.id} className="space-y-2.5">
                      <h4 className="text-xs font-extrabold text-slate-900 border-b border-slate-200 pb-1.5">
                        {cat.name}
                      </h4>
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="bg-white border border-slate-200 rounded-xl p-2.5 flex gap-3 items-center"
                        >
                          <div className="w-20 h-16 rounded-lg overflow-hidden shrink-0">
                            <DishMedia src={item.image} alt={item.name} className="w-full h-full" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
                            <p className="text-[10px] text-slate-500 line-clamp-2 mt-0.5">
                              {item.description}
                            </p>
                            <div className="text-xs font-extrabold text-teal-800 tabular-nums mt-1">
                              {formatToman(item.price)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Create Menu Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingItem.id ? 'ویرایش آیتم منو' : 'افزودن غذای جدید'}
              </h3>
              <button onClick={() => setEditingItem(null)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 overflow-y-auto text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">نام غذا</label>
                  <input
                    type="text"
                    value={editingItem.name || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">کد (SKU)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingItem.sku || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, sku: e.target.value })}
                    className="w-full h-10 px-3 font-mono border border-slate-200 rounded-lg text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">دسته‌بندی</label>
                  <select
                    value={editingItem.categoryId || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, categoryId: e.target.value })}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
                  >
                    {db.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">مسیر چاپ (کانتر)</label>
                  <select
                    value={editingItem.stationId || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, stationId: e.target.value })}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
                  >
                    {db.stations.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">قیمت فروش (تومان)</label>
                  <input
                    type="number"
                    value={editingItem.price ?? 0}
                    onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">زمان آماده‌سازی (دقیقه)</label>
                  <input
                    type="number"
                    value={editingItem.prepMinutes ?? 10}
                    onChange={(e) => setEditingItem({ ...editingItem, prepMinutes: Number(e.target.value) })}
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">توضیحات منو</label>
                <textarea
                  rows={2}
                  value={editingItem.description || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                  className="w-full p-3 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingItem.showInKiosk ?? true}
                    onChange={(e) => setEditingItem({ ...editingItem, showInKiosk: e.target.checked })}
                    className="accent-teal-700 w-4 h-4"
                  />
                  <span>نمایش در کیوسک لمسی</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingItem.showInDigitalMenu ?? true}
                    onChange={(e) => setEditingItem({ ...editingItem, showInDigitalMenu: e.target.checked })}
                    className="accent-teal-700 w-4 h-4"
                  />
                  <span>نمایش در منوی دیجیتال QR</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingItem.available ?? true}
                    onChange={(e) => setEditingItem({ ...editingItem, available: e.target.checked })}
                    className="accent-teal-700 w-4 h-4"
                  />
                  <span>موجود برای فروش</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={handleSaveItem}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ذخیره آیتم
              </button>
              <button
                onClick={() => setEditingItem(null)}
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
