import {
  BarChart3,
  Calendar,
  ChevronDown,
  Layers,
  PieChart as PieChartIcon,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BillEntry, ColorMode, CurrencyCode, ExpenseEntry } from '../types/hub';
import { formatMoney, toMonthKey } from '../utils/storage';

interface MonthlyCategorySpendingChartProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  currency: CurrencyCode;
  colorMode?: ColorMode;
}

interface CategorySpendItem {
  category: string;
  emoji: string;
  color: string;
  amount: number;
  pct: number;
  billsAmount: number;
  expensesAmount: number;
  itemCount: number;
}

interface MonthlyTrendBarDatum {
  monthKey: string;
  shortLabel: string;
  [categoryKey: string]: string | number;
}

const CATEGORY_COLORS: Record<string, string> = {
  'Bills & Utilities': '#0f766e', // Teal
  Kitchen: '#d97706',            // Amber
  School: '#7c3aed',             // Violet
  Household: '#16a34a',          // Green
  'Living Room': '#4f46e5',      // Indigo
  Bedroom: '#db2777',            // Rose/Pink
  Bathroom: '#0284c7',           // Sky
  Personal: '#ea580c',           // Orange
  General: '#64748b',            // Slate
};

const CATEGORY_EMOJI: Record<string, string> = {
  'Bills & Utilities': '🧾',
  Kitchen: '🍳',
  School: '🎒',
  Household: '🏠',
  'Living Room': '🛋️',
  Bedroom: '🛏️',
  Bathroom: '🛁',
  Personal: '🧴',
  General: '📌',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatCompactAxis(value: number, currency: CurrencyCode): string {
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const prefix = currency === 'USD' ? '$' : '';
  if (abs >= 1_000_000) return `${prefix}${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${prefix}${Math.round(value / 1_000)}k`;
  return `${prefix}${value}`;
}

export function MonthlyCategorySpendingChart({
  bills,
  expenses,
  currency,
  colorMode = 'light',
}: MonthlyCategorySpendingChartProps) {
  const isDark = colorMode === 'dark';
  const now = new Date();
  const currentMonthKey = toMonthKey(now);

  // Build list of last 12 months for selector
  const availableMonths = useMemo(() => {
    const list: { key: string; label: string; shortLabel: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
      const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const shortLabel = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      list.push({ key, label, shortLabel });
    }
    return list;
  }, [now]);

  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthKey);
  const [chartMode, setChartMode] = useState<'donut' | 'bars' | 'trend'>('donut');
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const selectedMonthObj = useMemo(() => {
    return availableMonths.find((m) => m.key === selectedMonthKey) ?? availableMonths[0];
  }, [availableMonths, selectedMonthKey]);

  // Aggregate category spending for the selected month
  const { categorySpendList, totalMonthSpend, topCategory, activeCategoriesCount, avgCategorySpend } =
    useMemo(() => {
      // 1. Bills due or paid in selected month -> "Bills & Utilities"
      const monthBills = bills.filter(
        (b) => b.dueDate.startsWith(selectedMonthKey) || (b.paidDate && b.paidDate.startsWith(selectedMonthKey))
      );
      const billsTotal = monthBills.reduce(
        (sum, b) => sum + Math.max(b.amountDue, b.amountPaid),
        0
      );

      // 2. Expenses in selected month grouped by category
      const monthExpenses = expenses.filter((e) => e.date.startsWith(selectedMonthKey));
      const expCategoryMap = new Map<string, { total: number; count: number }>();

      for (const e of monthExpenses) {
        const cat = e.category || 'General';
        const cur = expCategoryMap.get(cat) ?? { total: 0, count: 0 };
        expCategoryMap.set(cat, { total: cur.total + e.amount, count: cur.count + 1 });
      }

      // Combine standard and discovered categories
      const allCategoryKeys = new Set([
        'Bills & Utilities',
        'Kitchen',
        'Household',
        'School',
        'Personal',
        'Bathroom',
        'Bedroom',
        'Living Room',
        'General',
        ...expCategoryMap.keys(),
      ]);

      const items: CategorySpendItem[] = [];
      let total = 0;

      for (const cat of allCategoryKeys) {
        const isBillsCat = cat === 'Bills & Utilities';
        const bAmount = isBillsCat ? billsTotal : 0;
        const bCount = isBillsCat ? monthBills.length : 0;
        const expData = expCategoryMap.get(cat) ?? { total: 0, count: 0 };
        const catTotal = bAmount + expData.total;

        if (catTotal > 0 || isBillsCat) {
          total += catTotal;
          items.push({
            category: cat,
            emoji: CATEGORY_EMOJI[cat] ?? '📌',
            color: CATEGORY_COLORS[cat] ?? '#0d9488',
            amount: catTotal,
            pct: 0, // Will calculate below
            billsAmount: bAmount,
            expensesAmount: expData.total,
            itemCount: bCount + expData.count,
          });
        }
      }

      // Calculate percentages and sort descending by amount
      const safeTotal = total > 0 ? total : 1;
      const sorted = items
        .map((it) => ({
          ...it,
          pct: total > 0 ? Math.round((it.amount / safeTotal) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.amount - a.amount);

      const activeItems = sorted.filter((it) => it.amount > 0);
      const topCat = activeItems.length > 0 ? activeItems[0] : null;
      const activeCount = activeItems.length;
      const avgSpend = activeCount > 0 ? Math.round(total / activeCount) : 0;

      return {
        categorySpendList: sorted,
        totalMonthSpend: total,
        topCategory: topCat,
        activeCategoriesCount: activeCount,
        avgCategorySpend: avgSpend,
      };
    }, [bills, expenses, selectedMonthKey]);

  // Aggregate monthly stacked data for last 6 months (for "trend" mode)
  const monthlyTrendData: MonthlyTrendBarDatum[] = useMemo(() => {
    const past6 = availableMonths.slice(0, 6).reverse();
    return past6.map(({ key, shortLabel }) => {
      const mBills = bills.filter((b) => b.dueDate.startsWith(key));
      const bTotal = mBills.reduce((sum, b) => sum + Math.max(b.amountDue, b.amountPaid), 0);
      const mExp = expenses.filter((e) => e.date.startsWith(key));

      const datum: MonthlyTrendBarDatum = {
        monthKey: key,
        shortLabel,
        'Bills & Utilities': bTotal,
      };

      for (const e of mExp) {
        const cat = e.category || 'General';
        datum[cat] = ((datum[cat] as number) || 0) + e.amount;
      }

      return datum;
    });
  }, [bills, expenses, availableMonths]);

  // Filter list to categories with spend > 0 for donut and bars, plus fallback
  const nonZeroSpendList = useMemo(() => {
    const list = categorySpendList.filter((c) => c.amount > 0);
    if (list.length === 0) {
      return [
        {
          category: 'No Recorded Spend',
          emoji: 'ℹ️',
          color: isDark ? '#334155' : '#cbd5e1',
          amount: 1,
          pct: 100,
          billsAmount: 0,
          expensesAmount: 0,
          itemCount: 0,
        },
      ];
    }
    return list;
  }, [categorySpendList, isDark]);

  const activeHoveredItem = useMemo(() => {
    if (!hoveredCategory) return null;
    return categorySpendList.find((c) => c.category === hoveredCategory) ?? null;
  }, [hoveredCategory, categorySpendList]);

  const gridStroke = isDark ? '#334155' : '#f1f5f9';
  const axisColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs transition-all duration-300 hover:shadow-md">
      {/* Header with Title and Mode/Month Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-100 dark:border-slate-800 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-800 dark:bg-teal-700 text-white shadow-xs shrink-0">
            <PieChartIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Monthly Spending by Category
              </h2>
              <span className="rounded-full bg-teal-100 dark:bg-teal-950/80 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 dark:text-teal-300">
                Recharts Analytics
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Visual proportion of household utilities, living costs, and expenses for {selectedMonthObj.label}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month Selector Dropdown */}
          <div className="relative inline-flex items-center">
            <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <select
              value={selectedMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              className="appearance-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-1.5 pl-8.5 pr-8 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80 focus:border-teal-700 focus:outline-none transition-colors cursor-pointer"
            >
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label} {m.key === currentMonthKey ? ' (Current)' : ''}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
          </div>

          {/* Chart View Toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setChartMode('donut')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                chartMode === 'donut'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title="Donut distribution view"
            >
              <PieChartIcon className="h-3.5 w-3.5" />
              <span>Donut</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('bars')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                chartMode === 'bars'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title="Ranked category bars view"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Ranked</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('trend')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                chartMode === 'trend'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title="6-Month stacked progression trend"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>6M Trend</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Highlights Bar */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Month Spend</span>
          <div className="mt-1 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {formatMoney(totalMonthSpend, currency)}
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500">
            {selectedMonthObj.shortLabel} expenditures
          </span>
        </div>

        <div className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Top Spending Category</span>
          <div className="mt-1 font-display text-base sm:text-lg font-bold tracking-tight text-teal-800 dark:text-teal-400 truncate">
            {topCategory ? `${topCategory.emoji} ${topCategory.category}` : 'None'}
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500">
            {topCategory ? `${topCategory.pct}% of monthly total` : 'No spend recorded'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Active Categories</span>
          <div className="mt-1 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {activeCategoriesCount} Categories
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500">With expenditures</span>
        </div>

        <div className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Category Average</span>
          <div className="mt-1 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {formatMoney(avgCategorySpend, currency)}
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500">Per active category</span>
        </div>
      </div>

      {/* Main Chart Section */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-center">
        {/* Visual Chart Canvas */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col items-center justify-center relative min-h-[340px]">
          {chartMode === 'donut' && (
            <div className="w-full h-[330px] relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroSpendList}
                    dataKey="amount"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    innerRadius={78}
                    outerRadius={122}
                    paddingAngle={3}
                    isAnimationActive={true}
                    animationDuration={600}
                    onMouseEnter={(_data, index) => {
                      const item = nonZeroSpendList[index];
                      if (item && item.category !== 'No Recorded Spend') {
                        setHoveredCategory(item.category);
                      }
                    }}
                    onMouseLeave={() => setHoveredCategory(null)}
                  >
                    {nonZeroSpendList.map((entry) => {
                      const isHovered = hoveredCategory === entry.category;
                      return (
                        <Cell
                          key={entry.category}
                          fill={entry.color}
                          stroke={isDark ? '#0f172a' : '#ffffff'}
                          strokeWidth={isHovered ? 4 : 2}
                          style={{
                            cursor: 'pointer',
                            filter: isHovered ? 'drop-shadow(0px 4px 8px rgba(0,0,0,0.25))' : undefined,
                            transform: isHovered ? 'scale(1.03)' : 'scale(1)',
                            transformOrigin: 'center center',
                            transition: 'all 200ms ease',
                          }}
                        />
                      );
                    })}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload as CategorySpendItem;
                      if (!d || d.category === 'No Recorded Spend') return null;
                      return (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-xl backdrop-blur-xs text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                            <span>{d.emoji}</span>
                            <span>{d.category}</span>
                          </div>
                          <div className="font-display text-sm font-extrabold text-teal-800 dark:text-teal-400">
                            {formatMoney(d.amount, currency)}
                            <span className="ml-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                              ({d.pct}%)
                            </span>
                          </div>
                          <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
                            {d.billsAmount > 0 && (
                              <div>Bills Due/Paid: {formatMoney(d.billsAmount, currency)}</div>
                            )}
                            {d.expensesAmount > 0 && (
                              <div>General Expenses: {formatMoney(d.expensesAmount, currency)}</div>
                            )}
                            <div>{d.itemCount} item{d.itemCount === 1 ? '' : 's'} recorded</div>
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>

              {/* Center Overlay Card inside Donut */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                {activeHoveredItem ? (
                  <div className="space-y-0.5 animate-fadeIn">
                    <span className="text-xl">{activeHoveredItem.emoji}</span>
                    <span className="block text-xs font-bold text-slate-700 dark:text-slate-200 max-w-[130px] truncate">
                      {activeHoveredItem.category}
                    </span>
                    <strong className="block font-display text-sm font-extrabold text-teal-800 dark:text-teal-400">
                      {formatMoney(activeHoveredItem.amount, currency)}
                    </strong>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {activeHoveredItem.pct}% of total
                    </span>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {selectedMonthObj.shortLabel} Total
                    </span>
                    <strong className="block font-display text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatMoney(totalMonthSpend, currency)}
                    </strong>
                    <span className="text-[10px] text-teal-700 dark:text-teal-400 font-semibold">
                      {activeCategoriesCount} Categories
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {chartMode === 'bars' && (
            <div className="w-full h-[330px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={nonZeroSpendList}
                  layout="vertical"
                  margin={{ top: 10, right: 25, left: 20, bottom: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridStroke} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatCompactAxis(v, currency)}
                    stroke={axisColor}
                    fontSize={11}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    stroke={axisColor}
                    fontSize={11}
                    width={95}
                    tickFormatter={(v) => (v.length > 13 ? `${v.slice(0, 12)}…` : v)}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload as CategorySpendItem;
                      return (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-xl text-xs space-y-1">
                          <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <span>{d.emoji}</span>
                            <span>{d.category}</span>
                          </div>
                          <div className="font-display font-extrabold text-teal-800 dark:text-teal-400">
                            {formatMoney(d.amount, currency)} ({d.pct}%)
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {d.itemCount} items recorded
                          </div>
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine
                    x={avgCategorySpend}
                    stroke="#94a3b8"
                    strokeDasharray="3 3"
                    label={{
                      value: `Avg: ${formatCompactAxis(avgCategorySpend, currency)}`,
                      fill: '#94a3b8',
                      fontSize: 10,
                      position: 'top',
                    }}
                  />
                  <Bar dataKey="amount" radius={[0, 6, 6, 0]} animationDuration={600}>
                    {nonZeroSpendList.map((entry) => (
                      <Cell
                        key={entry.category}
                        fill={entry.color}
                        opacity={hoveredCategory && hoveredCategory !== entry.category ? 0.45 : 1}
                        style={{ cursor: 'pointer', transition: 'opacity 200ms ease' }}
                        onMouseEnter={() => setHoveredCategory(entry.category)}
                        onMouseLeave={() => setHoveredCategory(null)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {chartMode === 'trend' && (
            <div className="w-full h-[330px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthlyTrendData}
                  margin={{ top: 15, right: 15, left: 15, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="shortLabel" stroke={axisColor} fontSize={11} />
                  <YAxis
                    tickFormatter={(v) => formatCompactAxis(v, currency)}
                    stroke={axisColor}
                    fontSize={11}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      const monthTotal = payload.reduce((s, p) => s + (Number(p.value) || 0), 0);
                      return (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-xl text-xs space-y-1.5 max-w-[240px]">
                          <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                            <span>{label}</span>
                            <span className="font-display text-teal-700 dark:text-teal-400">
                              {formatMoney(monthTotal, currency)}
                            </span>
                          </div>
                          <div className="max-h-40 overflow-y-auto space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                            {payload
                              .filter((p) => Number(p.value) > 0)
                              .map((p) => (
                                <div key={p.dataKey as string} className="flex items-center justify-between gap-2 text-[11px]">
                                  <div className="flex items-center gap-1.5 truncate">
                                    <span
                                      className="h-2 w-2 rounded-full shrink-0"
                                      style={{ backgroundColor: p.color }}
                                    />
                                    <span className="truncate text-slate-600 dark:text-slate-300">
                                      {String(p.dataKey ?? '')}
                                    </span>
                                  </div>
                                  <span className="font-mono text-slate-900 dark:text-slate-100 font-semibold shrink-0">
                                    {formatMoney(Number(p.value), currency)}
                                  </span>
                                </div>
                              ))}
                          </div>
                        </div>
                      );
                    }}
                  />
                  {Object.keys(CATEGORY_COLORS).map((cat) => (
                    <Bar
                      key={cat}
                      dataKey={cat}
                      stackId="a"
                      fill={CATEGORY_COLORS[cat]}
                      animationDuration={600}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Detailed Category Breakdown List / Legend */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-2.5 max-h-[350px] overflow-y-auto pr-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 pb-1">
            <span>Category Breakdown</span>
            <span>Share / Spend</span>
          </div>

          {categorySpendList.map((item) => {
            const isHovered = hoveredCategory === item.category;
            const hasSpend = item.amount > 0;

            return (
              <div
                key={item.category}
                onMouseEnter={() => setHoveredCategory(item.category)}
                onMouseLeave={() => setHoveredCategory(null)}
                className={`group flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-all duration-200 cursor-pointer ${
                  isHovered
                    ? 'border-teal-500 bg-teal-50/50 dark:border-teal-600 dark:bg-teal-950/40 shadow-xs scale-[1.01]'
                    : hasSpend
                    ? 'border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                    : 'border-transparent opacity-60 hover:opacity-100'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-sm shrink-0"
                    style={{ backgroundColor: `${item.color}20`, color: item.color }}
                  >
                    {item.emoji}
                  </span>
                  <div className="min-w-0">
                    <p className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                      {item.category}
                    </p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      {item.itemCount} item{item.itemCount === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                    {formatMoney(item.amount, currency)}
                  </p>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5">
                    <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, item.pct)}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 min-w-[32px]">
                      {item.pct}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
