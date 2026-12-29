import { useState } from 'react';
import {
  Check,
  Copy,
  Plus,
  Printer,
  Star,
  Trash2,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { PrintPaperSize, PrintTemplate, PrintTemplateDocType } from '../types/restaurant';
import { PRINT_DOC_TYPE_LABELS } from '../utils/format';

export function PrintTemplatesView() {
  const {
    db,
    upsertPrintTemplate,
    duplicatePrintTemplate,
    setDefaultPrintTemplate,
    deletePrintTemplate,
  } = useRestaurant();

  const [selectedId, setSelectedId] = useState<string>(db.printTemplates[0]?.id || '');
  const selected = db.printTemplates.find((t) => t.id === selectedId) || db.printTemplates[0];

  const [draft, setDraft] = useState<Omit<PrintTemplate, 'id' | 'updatedAt'> & { id?: string }>(
    selected
      ? { ...selected }
      : {
          name: 'قالب چاپی جدید',
          docType: 'sale_invoice',
          paperSize: '80mm',
          isDefault: false,
          headerTitle: db.settings.name,
          headerSubtitle: 'فاکتور فروش',
          footerText: db.settings.receiptFooter,
          accentColor: '#0F766E',
          fontScale: 'md',
          showLogo: true,
          showBranchInfo: true,
          showTaxBlock: true,
          showQr: true,
          showDiscount: true,
          showSignatures: false,
          signatureLabels: ['تنظیم‌کننده', 'تأیید مدیریت'],
          borderedTable: true,
          stripedRows: true,
        }
  );

  const selectTemplate = (tpl: PrintTemplate) => {
    setSelectedId(tpl.id);
    setDraft({ ...tpl });
  };

  const startNew = () => {
    setSelectedId('');
    setDraft({
      name: 'قالب اختصاصی جدید',
      docType: 'sale_invoice',
      paperSize: 'A5',
      isDefault: false,
      headerTitle: db.settings.name,
      headerSubtitle: 'سند رسمی رستوران',
      footerText: db.settings.receiptFooter,
      accentColor: '#0F766E',
      fontScale: 'md',
      showLogo: true,
      showBranchInfo: true,
      showTaxBlock: true,
      showQr: true,
      showDiscount: true,
      showSignatures: true,
      signatureLabels: ['تنظیم‌کننده', 'تأیید و مهر'],
      borderedTable: true,
      stripedRows: true,
    });
  };

  const handleSave = () => {
    const saved = upsertPrintTemplate(draft);
    setSelectedId(saved.id);
    setDraft({ ...saved });
  };

  const previewWidthClass =
    draft.paperSize === '58mm'
      ? 'max-w-[230px]'
      : draft.paperSize === '80mm'
        ? 'max-w-[310px]'
        : draft.paperSize === 'A5'
          ? 'max-w-[440px]'
          : 'max-w-[560px]';

  const fontSizeClass =
    draft.fontScale === 'sm' ? 'text-[10px]' : draft.fontScale === 'lg' ? 'text-xs' : 'text-[11px]';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: Template List */}
      <div className="xl:col-span-3 space-y-3">
        <button
          onClick={startNew}
          className="w-full h-10 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          ایجاد قالب چاپی جدید
        </button>

        <div className="space-y-2">
          {db.printTemplates.map((tpl) => {
            const active = selectedId === tpl.id;
            return (
              <div
                key={tpl.id}
                onClick={() => selectTemplate(tpl)}
                className={`bg-white border rounded-xl p-3.5 cursor-pointer transition-colors ${
                  active ? 'border-teal-600 ring-1 ring-teal-600/20' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{tpl.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {PRINT_DOC_TYPE_LABELS[tpl.docType]} · {tpl.paperSize}
                    </div>
                  </div>
                  {tpl.isDefault && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />}
                </div>
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1">
                  {!tpl.isDefault && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDefaultPrintTemplate(tpl.id);
                      }}
                      className="h-6 px-2 text-[10px] font-semibold bg-slate-100 hover:bg-amber-50 hover:text-amber-800 rounded cursor-pointer"
                    >
                      پیش‌فرض
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicatePrintTemplate(tpl.id);
                    }}
                    className="h-6 w-6 inline-flex items-center justify-center rounded bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                    title="کپی قالب"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  {db.printTemplates.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deletePrintTemplate(tpl.id);
                      }}
                      className="h-6 w-6 inline-flex items-center justify-center rounded bg-slate-100 hover:bg-red-50 text-red-600 cursor-pointer"
                      title="حذف قالب"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Middle: Editor Form */}
      <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h3 className="text-sm font-bold text-slate-900">تنظیمات قالب چاپی</h3>
          <button
            onClick={handleSave}
            className="h-8 px-3.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            ذخیره قالب
          </button>
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-1">نام قالب</label>
          <input value={draft.name} onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">نوع سند</label>
            <select
              value={draft.docType}
              onChange={(e) => setDraft((p) => ({ ...p, docType: e.target.value as PrintTemplateDocType }))}
              className="w-full h-9 px-2 border border-slate-200 rounded-lg bg-white"
            >
              {(Object.keys(PRINT_DOC_TYPE_LABELS) as PrintTemplateDocType[]).map((dt) => (
                <option key={dt} value={dt}>{PRINT_DOC_TYPE_LABELS[dt]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">ابعاد کاغذ</label>
            <select
              value={draft.paperSize}
              onChange={(e) => setDraft((p) => ({ ...p, paperSize: e.target.value as PrintPaperSize }))}
              className="w-full h-9 px-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="80mm">حرارتی 80mm</option>
              <option value="58mm">حرارتی 58mm</option>
              <option value="A5">برگه A5</option>
              <option value="A4">برگه A4</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">رنگ سازمانی</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={draft.accentColor}
                onChange={(e) => setDraft((p) => ({ ...p, accentColor: e.target.value }))}
                className="w-10 h-9 rounded border border-slate-200 cursor-pointer"
              />
              <span className="font-mono text-[11px] text-slate-500" dir="ltr">{draft.accentColor}</span>
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">اندازه فونت</label>
            <select
              value={draft.fontScale}
              onChange={(e) => setDraft((p) => ({ ...p, fontScale: e.target.value as 'sm' | 'md' | 'lg' }))}
              className="w-full h-9 px-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="sm">فشرده</option>
              <option value="md">استاندارد</option>
              <option value="lg">درشت</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-1">تیتر سربرگ</label>
          <input value={draft.headerTitle} onChange={(e) => setDraft((p) => ({ ...p, headerTitle: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">زیرتیتر سربرگ</label>
          <input value={draft.headerSubtitle} onChange={(e) => setDraft((p) => ({ ...p, headerSubtitle: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">متن پاورقی</label>
          <textarea value={draft.footerText} onChange={(e) => setDraft((p) => ({ ...p, footerText: e.target.value }))} rows={2} className="w-full p-2.5 border border-slate-200 rounded-lg" />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          {([
            ['showLogo', 'نمایش لوگو'],
            ['showBranchInfo', 'اطلاعات شعبه'],
            ['showTaxBlock', 'بلوک مالیات'],
            ['showQr', 'کد QR'],
            ['showDiscount', 'ردیف تخفیف'],
            ['showSignatures', 'محل امضا'],
            ['borderedTable', 'کادر جدول'],
            ['stripedRows', 'ردیف راه‌راه'],
          ] as const).map(([field, label]) => (
            <label key={field} className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft[field]}
                onChange={(e) => setDraft((p) => ({ ...p, [field]: e.target.checked }))}
                className="accent-teal-700"
              />
              {label}
            </label>
          ))}
        </div>

        {draft.showSignatures && (
          <div className="grid grid-cols-2 gap-2">
            <input
              value={draft.signatureLabels[0]}
              onChange={(e) => setDraft((p) => ({ ...p, signatureLabels: [e.target.value, p.signatureLabels[1]] }))}
              placeholder="عنوان امضای اول"
              className="h-9 px-2.5 border border-slate-200 rounded-lg"
            />
            <input
              value={draft.signatureLabels[1]}
              onChange={(e) => setDraft((p) => ({ ...p, signatureLabels: [p.signatureLabels[0], e.target.value] }))}
              placeholder="عنوان امضای دوم"
              className="h-9 px-2.5 border border-slate-200 rounded-lg"
            />
          </div>
        )}
      </div>

      {/* Right: Live Preview */}
      <div className="xl:col-span-5 bg-slate-200/70 border border-slate-300 rounded-xl p-5 flex flex-col items-center gap-3">
        <div className="w-full flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">پیش‌نمایش زنده ({draft.paperSize})</span>
          <button
            onClick={() => window.print()}
            className="h-8 px-3 bg-white border border-slate-300 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            چاپ آزمایشی
          </button>
        </div>

        <div className={`w-full ${previewWidthClass} ${fontSizeClass} bg-white rounded-lg shadow-md border border-slate-200 p-5 space-y-3`}>
          <div className="pb-3 border-b-2 flex items-start justify-between gap-2" style={{ borderColor: draft.accentColor }}>
            <div className="flex items-center gap-2">
              {draft.showLogo && (
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-extrabold shrink-0"
                  style={{ backgroundColor: draft.accentColor }}
                >
                  م
                </div>
              )}
              <div>
                <div className="font-extrabold text-slate-900 text-sm">{draft.headerTitle || db.settings.name}</div>
                <div className="text-slate-500 text-[10px]">{draft.headerSubtitle}</div>
              </div>
            </div>
            {draft.showBranchInfo && (
              <div className="text-left text-[9px] text-slate-500 leading-4">
                <div className="font-bold text-slate-700">{db.branches[0]?.name}</div>
                <div>{db.branches[0]?.phone}</div>
              </div>
            )}
          </div>

          <table className={`w-full text-right border-collapse ${draft.borderedTable ? 'border border-slate-300' : ''}`}>
            <thead>
              <tr style={{ backgroundColor: `${draft.accentColor}15`, color: draft.accentColor }}>
                <th className={`py-1.5 px-2 ${draft.borderedTable ? 'border border-slate-300' : 'border-b border-slate-200'}`}>شرح قلم</th>
                <th className={`py-1.5 px-2 text-center ${draft.borderedTable ? 'border border-slate-300' : 'border-b border-slate-200'}`}>تعداد</th>
                <th className={`py-1.5 px-2 text-left ${draft.borderedTable ? 'border border-slate-300' : 'border-b border-slate-200'}`}>مبلغ</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['چلوکباب کوبیده ویژه', '۲', '۵۸۰,۰۰۰'],
                ['جوجه کباب زعفرانی', '۱', '۲۷۵,۰۰۰'],
                ['نوشابه و دوغ محلی', '۳', '۱۲۰,۰۰۰'],
              ].map(([name, qty, price], i) => (
                <tr key={name} className={draft.stripedRows && i % 2 === 1 ? 'bg-slate-50' : ''}>
                  <td className={`py-1.5 px-2 ${draft.borderedTable ? 'border border-slate-300' : 'border-b border-slate-100'}`}>{name}</td>
                  <td className={`py-1.5 px-2 text-center tabular-nums ${draft.borderedTable ? 'border border-slate-300' : 'border-b border-slate-100'}`}>{qty}</td>
                  <td className={`py-1.5 px-2 text-left tabular-nums font-semibold ${draft.borderedTable ? 'border border-slate-300' : 'border-b border-slate-100'}`}>{price}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-1 text-[10px] pt-1">
            {draft.showDiscount && (
              <div className="flex justify-between text-red-700"><span>تخفیف جشنواره</span><span className="tabular-nums">-۵۰,۰۰۰ تومان</span></div>
            )}
            {draft.showTaxBlock && (
              <div className="flex justify-between text-slate-600"><span>مالیات ارزش افزوده (۱۰٪)</span><span className="tabular-nums">۹۲,۵۰۰ تومان</span></div>
            )}
            <div className="flex justify-between font-extrabold pt-1.5 border-t border-slate-800" style={{ color: draft.accentColor }}>
              <span>قابل پرداخت</span>
              <span className="tabular-nums">۱,۰۱۷,۵۰۰ تومان</span>
            </div>
          </div>

          {draft.showSignatures && (
            <div className="grid grid-cols-2 gap-6 pt-6 text-center text-[10px] text-slate-600">
              <div>
                <div className="h-7 border-b border-dashed border-slate-300" />
                <div className="mt-1">{draft.signatureLabels[0]}</div>
              </div>
              <div>
                <div className="h-7 border-b border-dashed border-slate-300" />
                <div className="mt-1">{draft.signatureLabels[1]}</div>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-[9px] text-slate-500">
            <span>{draft.footerText}</span>
            {draft.showQr && (
              <div className="w-9 h-9 border border-slate-300 rounded grid grid-cols-3 grid-rows-3 p-0.5 gap-0.5 shrink-0">
                {[1, 1, 0, 1, 0, 1, 0, 1, 1].map((v, i) => (
                  <div key={i} className={v ? 'bg-slate-800 rounded-[1px]' : 'bg-transparent'} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
