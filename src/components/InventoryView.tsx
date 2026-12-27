import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Factory, Plus, Trash2, X } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { Ingredient, IngredientUnit, MeasurementUnit, RecipeIngredientLine, StockMovementType } from '../types/restaurant';
import {
  calculateRecipeCost,
  formatDateTime,
  formatNumber,
  formatToman,
  STOCK_MOVEMENT_LABELS,
} from '../utils/format';

export function InventoryView() {
  const {
    db,
    upsertIngredient,
    deleteIngredient,
    adjustStock,
    upsertMenuItem,
    runProductionBatch,
    upsertUnit,
    deleteUnit,
  } = useRestaurant();

  const [tab, setTab] = useState<'stock' | 'recipes' | 'production' | 'units' | 'ledger'>('stock');
  const [unitForm, setUnitForm] = useState<{ name: string; symbol: string; category: MeasurementUnit['category']; description: string }>({
    name: '',
    symbol: '',
    category: 'بسته‌بندی',
    description: '',
  });
  const [editingIng, setEditingIng] = useState<Partial<Ingredient> | null>(null);
  const [stockModal, setStockModal] = useState<{ ing: Ingredient; type: StockMovementType } | null>(null);
  const [stockDelta, setStockDelta] = useState('');
  const [stockRef, setStockRef] = useState('');
  const [stockNote, setStockNote] = useState('');

  // Recipe BOM editor
  const [selectedDishId, setSelectedDishId] = useState(db.menuItems[0]?.id || '');
  const [newRecIngId, setNewRecIngId] = useState(db.ingredients[0]?.id || '');
  const [newRecQty, setNewRecQty] = useState('100');

  // Batch Production runner
  const semiFinishedItems = useMemo(
    () => db.ingredients.filter((i) => i.isSemiFinished && i.productionRecipe?.length),
    [db.ingredients]
  );
  const [prodTargetId, setProdTargetId] = useState(semiFinishedItems[0]?.id || '');
  const [prodQty, setProdQty] = useState('20');
  const [prodNote, setProdNote] = useState('');

  const selectedDish = db.menuItems.find((m) => m.id === selectedDishId);
  const prodTarget = semiFinishedItems.find((i) => i.id === prodTargetId) || semiFinishedItems[0];

  const handleSaveIngredient = () => {
    if (!editingIng?.name?.trim()) return;
    upsertIngredient({
      id: editingIng.id,
      sku: editingIng.sku?.trim() || `RM-${Date.now().toString().slice(-3)}`,
      name: editingIng.name.trim(),
      unit: editingIng.unit || 'گرم',
      stock: Number(editingIng.stock) || 0,
      minStock: Number(editingIng.minStock) || 0,
      unitCost: Number(editingIng.unitCost) || 0,
      supplier: editingIng.supplier?.trim() || 'تأمین‌کننده عمومی',
      isSemiFinished: editingIng.isSemiFinished,
      productionYield: editingIng.productionYield,
      productionRecipe: editingIng.productionRecipe,
    });
    setEditingIng(null);
  };

  const handleApplyStockAdjust = () => {
    if (!stockModal) return;
    const mag = Math.abs(Number(stockDelta) || 0);
    if (!mag) return;
    const isOut = stockModal.type === 'waste';
    const signed = isOut ? -mag : Number(stockDelta) || mag;
    adjustStock(
      stockModal.ing.id,
      signed,
      stockModal.type,
      stockRef.trim() || (isOut ? 'ثبت ضایعات' : 'فاکتور خرید'),
      stockNote.trim() || undefined
    );
    setStockModal(null);
    setStockDelta('');
    setStockRef('');
    setStockNote('');
  };

  const handleAddRecipeLine = () => {
    if (!selectedDish || !newRecIngId) return;
    const qty = Number(newRecQty) || 0;
    if (qty <= 0) return;
    const updatedRecipe: RecipeIngredientLine[] = [...selectedDish.recipe];
    const existingIdx = updatedRecipe.findIndex((r) => r.ingredientId === newRecIngId);
    if (existingIdx >= 0) updatedRecipe[existingIdx] = { ingredientId: newRecIngId, quantity: qty };
    else updatedRecipe.push({ ingredientId: newRecIngId, quantity: qty });
    upsertMenuItem({ ...selectedDish, recipe: updatedRecipe });
    setNewRecQty('100');
  };

  const handleRemoveRecipeLine = (ingredientId: string) => {
    if (!selectedDish) return;
    upsertMenuItem({
      ...selectedDish,
      recipe: selectedDish.recipe.filter((r) => r.ingredientId !== ingredientId),
    });
  };

  const handleRunProduction = () => {
    if (!prodTarget) return;
    const qty = Number(prodQty) || 0;
    if (qty <= 0) return;
    const ok = runProductionBatch(prodTarget.id, qty, db.settings.operatorName, prodNote.trim() || undefined);
    if (ok) {
      setProdNote('');
    }
  };

  const ingMap = useMemo(() => new Map(db.ingredients.map((i) => [i.id, i])), [db.ingredients]);

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {([
            ['stock', 'کالا و مواد اولیه'],
            ['recipes', 'فرمولاسیون و بهای غذا'],
            ['production', 'تولید و تبدیل مواد'],
            ['units', 'واحدهای اندازه‌گیری'],
            ['ledger', 'کاردکس و گردش انبار'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'stock' && (
          <button
            onClick={() =>
              setEditingIng({
                sku: `RM-${db.ingredients.length + 110}`,
                name: '',
                unit: db.units[0]?.name || 'گرم',
                stock: 0,
                minStock: 1000,
                unitCost: 0,
                supplier: '',
              })
            }
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            ایجاد کالا / ماده اولیه جدید
          </button>
        )}
      </div>

      {/* Tab 1: Raw Materials Stock */}
      {tab === 'stock' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-3 px-4">ماده اولیه / نیمه‌آماده</th>
                  <th className="py-3 px-4">نوع</th>
                  <th className="py-3 px-4">موجودی فعلی</th>
                  <th className="py-3 px-4">نقطه سفارش</th>
                  <th className="py-3 px-4">بهای واحد</th>
                  <th className="py-3 px-4">تأمین‌کننده</th>
                  <th className="py-3 px-4 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.ingredients.map((ing) => {
                  const low = ing.stock <= ing.minStock;
                  return (
                    <tr key={ing.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{ing.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{ing.sku}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {ing.isSemiFinished ? 'نیمه‌آماده تولیدی' : 'ماده اولیه خام'}
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <span className={`font-bold ${low ? 'text-amber-700' : 'text-slate-900'}`}>
                          {formatNumber(ing.stock)} {ing.unit}
                        </span>
                        {low && <div className="text-[10px] font-semibold text-amber-700">نیاز به تأمین</div>}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-500">
                        {formatNumber(ing.minStock)} {ing.unit}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-700">
                        {formatToman(ing.unitCost)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{ing.supplier}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => {
                              setStockModal({ ing, type: 'purchase' });
                              setStockDelta('');
                            }}
                            className="h-7 px-2.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowDownLeft className="w-3 h-3" />
                            ورود
                          </button>
                          <button
                            onClick={() => {
                              setStockModal({ ing, type: 'waste' });
                              setStockDelta('');
                            }}
                            className="h-7 px-2.5 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowUpRight className="w-3 h-3" />
                            ضایعات
                          </button>
                          <button
                            onClick={() => deleteIngredient(ing.id)}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-md cursor-pointer"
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

      {/* Tab 2: Dish Recipe / BOM Builder */}
      {tab === 'recipes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 text-xs font-bold text-slate-700">
              انتخاب غذا برای تنظیم فرمول
            </div>
            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
              {db.menuItems.map((m) => {
                const cost = calculateRecipeCost(m.recipe, db.ingredients);
                const active = m.id === selectedDishId;
                return (
                  <button
                    key={m.id}
                    onClick={() => setSelectedDishId(m.id)}
                    className={`w-full text-right px-4 py-3 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active ? 'bg-teal-50 text-teal-900' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{m.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {formatNumber(m.recipe.length)} قلم ماده اولیه
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold tabular-nums shrink-0">
                      {formatToman(cost)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {selectedDish ? (
              (() => {
                const dishCost = calculateRecipeCost(selectedDish.recipe, db.ingredients);
                const profit = selectedDish.price - dishCost;
                const margin = selectedDish.price > 0 ? Math.round((profit / selectedDish.price) * 100) : 0;
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">فرمولاسیون: {selectedDish.name}</h3>
                        <p className="text-xs text-slate-500 mt-1">
                          با هر بار فروش این غذا در صندوق یا کیوسک، مقادیر زیر به‌صورت خودکار از انبار کسر می‌شوند.
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-4 text-left shrink-0">
                        <div>
                          <div className="text-[11px] text-slate-500">قیمت فروش</div>
                          <div className="text-xs font-bold tabular-nums text-slate-900">{formatToman(selectedDish.price)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">بهای تمام‌شده</div>
                          <div className="text-xs font-bold tabular-nums text-amber-700">{formatToman(dishCost)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">سود هر پرس</div>
                          <div className="text-xs font-bold tabular-nums text-emerald-700">
                            {formatToman(profit)} ({formatNumber(margin)}٪)
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Add Ingredient to Formula */}
                    <div className="flex flex-col sm:flex-row gap-2.5 items-end">
                      <div className="flex-1 w-full">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">افزودن ماده اولیه به فرمول</label>
                        <select
                          value={newRecIngId}
                          onChange={(e) => setNewRecIngId(e.target.value)}
                          className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          {db.ingredients.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} ({i.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="w-full sm:w-36">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">مقدار مصرف</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={newRecQty}
                          onChange={(e) => setNewRecQty(e.target.value)}
                          className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <button
                        onClick={handleAddRecipeLine}
                        className="h-10 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        افزودن / اصلاح
                      </button>
                    </div>

                    {/* Formula Lines Table */}
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-right text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100 text-slate-500">
                            <th className="py-2.5 px-4">ماده اولیه</th>
                            <th className="py-2.5 px-4">مقدار مصرفی</th>
                            <th className="py-2.5 px-4">بهای مصرف</th>
                            <th className="py-2.5 px-4 text-center">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDish.recipe.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-6 text-center text-slate-400">
                                هنوز فرمولی برای این غذا تعریف نشده است.
                              </td>
                            </tr>
                          ) : (
                            selectedDish.recipe.map((line) => {
                              const ing = ingMap.get(line.ingredientId);
                              if (!ing) return null;
                              return (
                                <tr key={line.ingredientId}>
                                  <td className="py-2.5 px-4 font-medium text-slate-900">{ing.name}</td>
                                  <td className="py-2.5 px-4 tabular-nums text-slate-700">
                                    {formatNumber(line.quantity)} {ing.unit}
                                  </td>
                                  <td className="py-2.5 px-4 tabular-nums font-semibold text-slate-800">
                                    {formatToman(line.quantity * ing.unitCost)}
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    <button
                                      onClick={() => handleRemoveRecipeLine(line.ingredientId)}
                                      className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()
            ) : (
              <p className="text-xs text-slate-500">غذایی انتخاب نشده است.</p>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Batch Production / Raw -> Semi-finished */}
      {tab === 'production' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Factory className="w-5 h-5 text-teal-700" />
              <h3 className="text-sm font-bold text-slate-900">ثبت دستور تولید و تبدیل مواد اولیه</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              مواد اولیه خام (مانند گوشت، آرد، زعفران) را به اقلام نیمه‌آماده (سیخ کوبیده مرینت‌شده، چانه خمیر پیتزا، برگر اسمَش) تبدیل کنید تا موجودی انبار و بهای واحد دقیقاً محاسبه شود.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">انتخاب محصول خروجی</label>
              <select
                value={prodTarget?.id || ''}
                onChange={(e) => setProdTargetId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {semiFinishedItems.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} (موجودی: {formatNumber(i.stock)} {i.unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                تعداد خروجی مورد نظر ({prodTarget?.unit || 'واحد'})
              </label>
              <input
                type="number"
                min={1}
                value={prodQty}
                onChange={(e) => setProdQty(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </div>

            {prodTarget && prodTarget.productionRecipe && prodTarget.productionYield && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
                <div className="text-[11px] font-bold text-slate-700">مواد اولیه کسرشونده از انبار:</div>
                {prodTarget.productionRecipe.map((rec) => {
                  const raw = ingMap.get(rec.ingredientId);
                  if (!raw) return null;
                  const factor = (Number(prodQty) || 0) / prodTarget.productionYield!;
                  const req = Number((rec.quantity * factor).toFixed(2));
                  return (
                    <div key={rec.ingredientId} className="flex justify-between text-xs">
                      <span className="text-slate-700">{raw.name}</span>
                      <span className={`tabular-nums font-semibold ${raw.stock < req ? 'text-red-700' : 'text-slate-900'}`}>
                        {formatNumber(req)} {raw.unit}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              value={prodNote}
              onChange={(e) => setProdNote(e.target.value)}
              placeholder="یادداشت شیفت یا سرآشپز..."
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
            />

            <button
              onClick={handleRunProduction}
              className="w-full h-11 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              تأیید و اجرای تبدیل در انبار
            </button>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 text-sm font-bold text-slate-900">
              تاریخچه بچ‌های تولید
            </div>
            <div className="divide-y divide-slate-100">
              {db.productionBatches.map((batch) => (
                <div key={batch.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-slate-900">{batch.batchCode}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-bold text-teal-800">
                        +{formatNumber(batch.outputQuantity)} {batch.outputUnit} {batch.targetName}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">{formatDateTime(batch.createdAt)}</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    مواد مصرفی:{' '}
                    {batch.consumed
                      .map((c) => `${c.name} (${formatNumber(c.quantity)} ${c.unit})`)
                      .join(' · ')}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    ارزش کل مواد: {formatToman(batch.totalMaterialCost)} · ثبت‌کننده: {batch.operator}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Custom Measurement Units */}
      {tab === 'units' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">تعریف و مدیریت واحدهای اندازه‌گیری</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              واحدهای تعریف‌شده در این بخش در ایجاد کالا، فرمولاسیون غذا، خرید و انبارگردانی قابل انتخاب هستند.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs items-end">
            <input
              value={unitForm.name}
              onChange={(e) => setUnitForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="نام واحد (مثلاً شیشه، گالن، تخته)"
              className="sm:col-span-3 h-10 px-3 border border-slate-200 rounded-lg"
            />
            <input
              value={unitForm.symbol}
              onChange={(e) => setUnitForm((f) => ({ ...f, symbol: e.target.value }))}
              placeholder="نماد / مخفف"
              className="sm:col-span-2 h-10 px-3 border border-slate-200 rounded-lg"
            />
            <select
              value={unitForm.category}
              onChange={(e) => setUnitForm((f) => ({ ...f, category: e.target.value as MeasurementUnit['category'] }))}
              className="sm:col-span-2 h-10 px-3 border border-slate-200 rounded-lg bg-white"
            >
              <option value="وزن">وزن</option>
              <option value="حجم">حجم</option>
              <option value="شمارشی">شمارشی</option>
              <option value="بسته‌بندی">بسته‌بندی</option>
            </select>
            <input
              value={unitForm.description}
              onChange={(e) => setUnitForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="توضیحات کاربرد..."
              className="sm:col-span-3 h-10 px-3 border border-slate-200 rounded-lg"
            />
            <button
              onClick={() => {
                if (!unitForm.name.trim()) return;
                upsertUnit({
                  name: unitForm.name.trim(),
                  symbol: unitForm.symbol.trim() || unitForm.name.trim(),
                  category: unitForm.category,
                  description: unitForm.description.trim() || undefined,
                });
                setUnitForm({ name: '', symbol: '', category: 'بسته‌بندی', description: '' });
              }}
              className="sm:col-span-2 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              افزودن واحد
            </button>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">نام واحد</th>
                  <th className="py-2.5 px-4">نماد</th>
                  <th className="py-2.5 px-4">گروه</th>
                  <th className="py-2.5 px-4">توضیحات</th>
                  <th className="py-2.5 px-4 text-center">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.units.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4 font-bold text-slate-900">{u.name}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{u.symbol}</td>
                    <td className="py-2.5 px-4 text-teal-800 font-semibold">{u.category}</td>
                    <td className="py-2.5 px-4 text-slate-500">{u.description || '—'}</td>
                    <td className="py-2.5 px-4 text-center">
                      <button onClick={() => deleteUnit(u.id)} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Stock Movement Ledger */}
      {tab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-medium">
                  <th className="py-3 px-4">زمان</th>
                  <th className="py-3 px-4">ماده اولیه</th>
                  <th className="py-3 px-4">نوع گردش</th>
                  <th className="py-3 px-4">مقدار تغییر</th>
                  <th className="py-3 px-4">مرجع</th>
                  <th className="py-3 px-4">توضیحات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.stockMovements.slice(0, 60).map((mv) => (
                  <tr key={mv.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(mv.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{mv.ingredientName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{STOCK_MOVEMENT_LABELS[mv.type]}</td>
                    <td
                      className={`py-2.5 px-4 font-bold tabular-nums ${
                        mv.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {mv.quantityChange >= 0 ? '+' : ''}
                      {formatNumber(mv.quantityChange)} {mv.unit}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{mv.reference}</td>
                    <td className="py-2.5 px-4 text-slate-500">{mv.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Ingredient Modal */}
      {editingIng && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">تعریف ماده اولیه جدید</h3>
              <button onClick={() => setEditingIng(null)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <input
                type="text"
                value={editingIng.name || ''}
                onChange={(e) => setEditingIng({ ...editingIng, name: e.target.value })}
                placeholder="نام ماده اولیه"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  dir="ltr"
                  value={editingIng.sku || ''}
                  onChange={(e) => setEditingIng({ ...editingIng, sku: e.target.value })}
                  placeholder="کد انبار"
                  className="w-full h-10 px-3 font-mono border border-slate-200 rounded-lg text-center"
                />
                <select
                  value={editingIng.unit || 'گرم'}
                  onChange={(e) => setEditingIng({ ...editingIng, unit: e.target.value as IngredientUnit })}
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white"
                >
                  {db.units.map((u) => (
                    <option key={u.id} value={u.name}>{u.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  value={editingIng.stock ?? 0}
                  onChange={(e) => setEditingIng({ ...editingIng, stock: Number(e.target.value) })}
                  placeholder="موجودی اولیه"
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
                <input
                  type="number"
                  value={editingIng.minStock ?? 0}
                  onChange={(e) => setEditingIng({ ...editingIng, minStock: Number(e.target.value) })}
                  placeholder="حداقل مجاز"
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <input
                type="number"
                value={editingIng.unitCost ?? 0}
                onChange={(e) => setEditingIng({ ...editingIng, unitCost: Number(e.target.value) })}
                placeholder="بهای هر واحد (تومان)"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums"
              />
              <input
                type="text"
                value={editingIng.supplier || ''}
                onChange={(e) => setEditingIng({ ...editingIng, supplier: e.target.value })}
                placeholder="نام تأمین‌کننده"
                className="w-full h-10 px-3 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex gap-2">
              <button
                onClick={handleSaveIngredient}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت در انبار
              </button>
              <button
                onClick={() => setEditingIng(null)}
                className="h-10 px-4 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-sm border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {stockModal.type === 'purchase' ? 'ثبت ورود خرید به انبار' : 'ثبت ضایعات / خروج انبار'}
            </h3>
            <div className="text-xs text-slate-600">
              {stockModal.ing.name} (موجودی فعلی: {formatNumber(stockModal.ing.stock)} {stockModal.ing.unit})
            </div>
            <input
              type="number"
              min={0}
              step="any"
              value={stockDelta}
              onChange={(e) => setStockDelta(e.target.value)}
              placeholder={`مقدار به ${stockModal.ing.unit}`}
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg tabular-nums"
            />
            <input
              type="text"
              value={stockRef}
              onChange={(e) => setStockRef(e.target.value)}
              placeholder="شماره فاکتور / سند"
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={stockNote}
              onChange={(e) => setStockNote(e.target.value)}
              placeholder="علت یا یادداشت..."
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg"
            />
            <div className="flex gap-2">
              <button
                onClick={handleApplyStockAdjust}
                className="flex-1 h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                ثبت در کاردکس
              </button>
              <button
                onClick={() => setStockModal(null)}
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
