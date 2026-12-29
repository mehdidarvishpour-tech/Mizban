import { useMemo, useState } from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { formatNumber, formatToman } from '../utils/format';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

const PRESET_PROMPTS = [
  'تحلیل سودآوری فروش، بهای تمام‌شده و پیشنهاد افزایش حاشیه سود رستوران',
  'بررسی اقلام کم‌موجود انبار و پیشنهاد برنامه خرید بهینه برای هفته آینده',
  'خلاصه وضعیت مالیاتی، نقدینگی خزانه و ریسک اسناد مخفی یا چک‌های در جریان',
  'سه پیشنهاد عملیاتی برای افزایش فروش کیوسک، منوی دیجیتال و باشگاه مشتریان',
];

export function AiAdvisorView() {
  const { db, activeBranchId } = useRestaurant();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const metricsContext = useMemo(() => {
    const activeOrders = db.orders.filter(
      (o) =>
        o.status !== 'cancelled' &&
        !o.isHidden &&
        (activeBranchId === 'all' || !o.branchId || o.branchId === activeBranchId)
    );
    const activeJEs = db.journalEntries.filter(
      (je) =>
        !je.isHidden &&
        (activeBranchId === 'all' || !je.branchId || je.branchId === activeBranchId)
    );
    const totalSales = activeOrders.reduce((s, o) => s + o.total, 0);
    const totalCost = activeOrders.reduce((s, o) => s + o.totalCost, 0);
    const lowStock = db.ingredients
      .filter((i) => i.stock <= i.minStock)
      .map((i) => `${i.name} (${i.stock}/${i.minStock} ${i.unit})`);
    const hiddenCount =
      db.journalEntries.filter((x) => x.isHidden).length +
      db.orders.filter((x) => x.isHidden).length +
      db.taxInvoices.filter((x) => x.isHidden).length;
    const outputVat = db.taxInvoices
      .filter((i) => i.status !== 'cancelled' && !i.isHidden)
      .reduce((s, i) => s + i.vatAmount, 0);
    const inputVat = db.taxPurchases.reduce((s, p) => s + p.vatAmount, 0);
    const cashLiquidity = activeJEs.reduce((sum, je) => {
      for (const l of je.lines) {
        if (l.accountCode === '101' || l.accountCode === '102' || l.accountCode.startsWith('102')) {
          sum += (l.debit || 0) - (l.credit || 0);
        }
      }
      return sum;
    }, 0);
    const dishCounts = new Map<string, number>();
    for (const o of activeOrders) {
      for (const it of o.items) {
        dishCounts.set(it.name, (dishCounts.get(it.name) || 0) + it.quantity);
      }
    }
    const topDishes = Array.from(dishCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, qty]) => `${name}: ${qty}`);

    return {
      restaurantName: db.settings.name,
      activeBranch: activeBranchId === 'all' ? 'همه شعب' : db.branches.find((b) => b.id === activeBranchId)?.name || activeBranchId,
      activeOrderCount: activeOrders.length,
      totalSalesToman: Math.round(totalSales),
      totalFoodCostToman: Math.round(totalCost),
      grossMarginPercent: totalSales > 0 ? Math.round(((totalSales - totalCost) / totalSales) * 100) : 0,
      cashAndBankToman: Math.round(cashLiquidity),
      pendingChequesCount: db.cheques.filter((c) => c.status === 'pending' || c.status === 'deposited').length,
      netVatPayableToman: Math.max(0, Math.round(outputVat - inputVat)),
      hiddenDocumentsCount: hiddenCount,
      lowStockItems: lowStock,
      topDishes,
      customerCount: db.customers.length,
    };
  }, [db, activeBranchId]);

  const askAi = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;
    setInput('');
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, mode: 'general', snapshot: metricsContext }),
      });
      const data = (await res.json().catch(() => ({}))) as { answer?: string; error?: string };
      if (!res.ok || !data.answer) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'assistant',
            text: data.error || 'ارتباط با سرویس هوش مصنوعی برقرار نشد.',
            error: true,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, role: 'assistant', text: data.answer! },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: 'خطا در اتصال به سرور داخلی هوش مصنوعی. لطفاً مجدداً تلاش کنید.',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Snapshot Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">فروش فعال ارسال‌شده به تحلیل</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums mt-1">{formatToman(metricsContext.totalSalesToman)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">حاشیه سود ناخالص</div>
          <div className="text-lg font-bold text-teal-800 tabular-nums mt-1">{formatNumber(metricsContext.grossMarginPercent)}٪</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">نقدینگی و بانک</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums mt-1">{formatToman(metricsContext.cashAndBankToman)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">اقلام کم‌موجود انبار</div>
          <div className="text-lg font-bold text-amber-700 tabular-nums mt-1">{formatNumber(metricsContext.lowStockItems.length)} قلم</div>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {PRESET_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => askAi(prompt)}
            disabled={loading}
            className="text-right p-3.5 bg-white border border-slate-200 hover:border-teal-600 rounded-xl text-xs font-medium text-slate-700 transition-colors cursor-pointer disabled:opacity-60"
          >
            <div className="flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>{prompt}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[380px] overflow-hidden">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px]">
          {messages.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-center space-y-2 text-slate-500 text-xs">
              <Sparkles className="w-7 h-7 text-teal-700/70" />
              <div className="font-bold text-slate-700">مشاور هوشمند مدیریت رستوران و مالی</div>
              <p className="max-w-md leading-6">
                سؤال مدیریتی، مالی، انبارداری یا بازاریابی خود را بپرسید تا بر اساس آمار واقعی همین لحظه سیستم تحلیل دقیق ارائه شود.
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-3xl rounded-xl px-4 py-3 text-xs leading-7 whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-slate-900 text-white mr-auto'
                    : m.error
                      ? 'bg-red-50 border border-red-200 text-red-800 ml-auto'
                      : 'bg-slate-50 border border-slate-200 text-slate-800 ml-auto'
                }`}
              >
                {m.text}
              </div>
            ))
          )}
          {loading && (
            <div className="inline-flex items-center gap-2 text-xs text-teal-700 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" />
              در حال تحلیل داده‌های مالی و عملیاتی...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAi(input);
          }}
          className="p-3.5 border-t border-slate-100 bg-slate-50 flex items-center gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="سؤال تحلیلی خود را بنویسید (مثلاً چطور سودآوری منوی شام را بهتر کنیم؟)"
            className="flex-1 h-10 px-3.5 text-xs bg-white border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            ارسال
          </button>
        </form>
      </div>
    </div>
  );
}
