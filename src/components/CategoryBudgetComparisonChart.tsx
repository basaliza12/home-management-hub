import { AlertTriangle, CheckCircle2, PieChart } from 'lucide-react';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BillEntry,
  CategoryBudget,
  ColorMode,
  CurrencyCode,
  ExpenseEntry,
} from '../types/hub';
import { computeCategoryBudgetEvaluations } from '../utils/budgetAlerts';
import { formatMoney, toMonthKey } from '../utils/storage';

interface CategoryBudgetComparisonChartProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  categoryBudgets: CategoryBudget[];
  currency: CurrencyCode;
  colorMode: ColorMode;
  categoryAlertThresholds?: Record<string, number>;
}

interface ComparisonRow {
  category: string;
  shortCategory: string;
  budgeted: number;
  actual: number;
  rawPct: number;
  remaining: number;
  thresholdPct: number;
  exceedsThreshold: boolean;
  overBudget: boolean;
  status: 'ok' | 'warning' | 'over';
}

function formatCompactAxis(value: number, currency: CurrencyCode): string {
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const prefix = currency === 'USD' ? '$' : '';
  if (abs >= 1_000_000) return `${prefix}${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${prefix}${Math.round(value / 1_000)}k`;
  return `${prefix}${value}`;
}

export function CategoryBudgetComparisonChart({
  bills,
  expenses,
  categoryBudgets,
  currency,
  colorMode,
  categoryAlertThresholds,
}: CategoryBudgetComparisonChartProps) {
  const now = new Date();
  const currentMonthKey = toMonthKey(now);
  const monthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const isDark = colorMode === 'dark';

  const rows: ComparisonRow[] = useMemo(() => {
    return computeCategoryBudgetEvaluations(
      bills,
      expenses,
      categoryBudgets,
      currentMonthKey,
      categoryAlertThresholds
    ).map((ev) => ({
      category: ev.category,
      shortCategory: ev.category === 'Bills & Utilities' ? 'Bills & Util.' : ev.category,
      budgeted: ev.monthlyLimit,
      actual: ev.actual,
      rawPct: ev.rawPct,
      remaining: ev.remaining,
      thresholdPct: ev.thresholdPct,
      exceedsThreshold: ev.exceedsThreshold,
      overBudget: ev.overBudget,
      status: ev.status,
    }));
  }, [bills, expenses, categoryBudgets, currentMonthKey, categoryAlertThresholds]);

  const summary = useMemo(() => {
    const totalBudgeted = rows.reduce((s, r) => s + r.budgeted, 0);
    const totalActual = rows.reduce((s, r) => s + r.actual, 0);
    const flaggedCount = rows.filter((r) => r.exceedsThreshold || r.overBudget).length;
    const utilizationPct =
      totalBudgeted > 0 ? Math.round((totalActual / totalBudgeted) * 100) : 0;
    return { totalBudgeted, totalActual, flaggedCount, utilizationPct };
  }, [rows]);

  const gridStroke = isDark ? '#334155' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const budgetedFill = isDark ? '#64748b' : '#cbd5e1';

  return (
    <section
      aria-label="Actual vs. Budgeted Spending per Category"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-800 dark:bg-teal-700 text-white shrink-0">
            <PieChart className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {monthLabel} · Category Budget Variance &amp; Alert Thresholds
            </p>
            <h2 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
              📊 Actual vs. Budgeted Spending by Category
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {summary.flaggedCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 whitespace-nowrap">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                {summary.flaggedCount} {summary.flaggedCount === 1 ? 'category' : 'categories'} at or
                above threshold
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 whitespace-nowrap">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>All categories within limits</span>
            </span>
          )}
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Monthly Budgeted
          </p>
          <p className="font-mono tabular-nums mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
            {formatMoney(summary.totalBudgeted, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Current Month Actual
          </p>
          <p className="font-mono tabular-nums mt-1 text-sm font-bold text-teal-900 dark:text-teal-300">
            {formatMoney(summary.totalActual, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Overall Utilization
          </p>
          <p className="font-mono tabular-nums mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
            {summary.utilizationPct}%
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Remaining Allocation
          </p>
          <p
            className={`font-mono tabular-nums mt-1 text-sm font-bold ${
              summary.totalBudgeted - summary.totalActual < 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatMoney(summary.totalBudgeted - summary.totalActual, currency)}
          </p>
        </div>
      </div>

      {/* Color Status Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-xs"
            style={{ backgroundColor: budgetedFill }}
            aria-hidden="true"
          />
          <span>Budgeted</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-teal-700 dark:bg-teal-500" aria-hidden="true" />
          <span>Actual (Healthy)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
          <span>Actual (Alert Threshold)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-red-600 dark:bg-red-500" aria-hidden="true" />
          <span>Actual (&gt;100% Over Budget)</span>
        </span>
      </div>

      {/* Recharts BarChart */}
      <div className="mt-4 h-[310px] w-full">
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500 dark:text-slate-400">
            No category budgets configured yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              margin={{ top: 12, right: 16, left: 6, bottom: 8 }}
              barGap={6}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={gridStroke}
                vertical={false}
              />
              <XAxis
                dataKey="shortCategory"
                tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 500 }}
                axisLine={{ stroke: gridStroke }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(val: number) => formatCompactAxis(val, currency)}
                tick={{ fill: axisTickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                cursor={{
                  fill: isDark ? 'rgba(51, 65, 85, 0.35)' : 'rgba(241, 245, 249, 0.85)',
                }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as ComparisonRow | undefined;
                  if (!row) return null;

                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900 min-w-[215px]">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                        <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                          {row.category}
                        </p>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono tabular-nums text-[10px] font-bold ${
                            row.status === 'over'
                              ? 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300'
                              : row.status === 'warning'
                              ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          }`}
                        >
                          {row.rawPct}% · alert {row.thresholdPct}%
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Budgeted:</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                            {formatMoney(row.budgeted, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Actual:</span>
                          <span
                            className={`font-mono tabular-nums font-bold ${
                              row.status === 'over'
                                ? 'text-red-700 dark:text-red-400'
                                : row.status === 'warning'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-teal-800 dark:text-teal-300'
                            }`}
                          >
                            {formatMoney(row.actual, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1 dark:border-slate-800">
                          <span className="text-slate-500 dark:text-slate-400">
                            {row.remaining < 0 ? 'Over by:' : 'Remaining:'}
                          </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              row.remaining < 0
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatMoney(Math.abs(row.remaining), currency)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{
                  fontSize: '12px',
                  paddingTop: '8px',
                  color: axisTickColor,
                }}
              />
              <Bar
                dataKey="budgeted"
                name="Budgeted"
                fill={budgetedFill}
                radius={[4, 4, 0, 0]}
                maxBarSize={34}
              />
              <Bar
                dataKey="actual"
                name="Actual Spend"
                fill={isDark ? '#14b8a6' : '#0f766e'}
                radius={[4, 4, 0, 0]}
                maxBarSize={34}
              >
                {rows.map((entry) => {
                  const fill =
                    entry.status === 'over'
                      ? isDark
                        ? '#ef4444'
                        : '#dc2626'
                      : entry.status === 'warning'
                      ? isDark
                        ? '#f59e0b'
                        : '#d97706'
                      : isDark
                      ? '#14b8a6'
                      : '#0f766e';
                  return <Cell key={`cell-${entry.category}`} fill={fill} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
