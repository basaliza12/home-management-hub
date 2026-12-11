import { Activity, BarChart2, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BillEntry, ColorMode, CurrencyCode, ExpenseEntry } from '../types/hub';
import { formatMoney } from '../utils/storage';

interface MonthlySpendChartProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  currency: CurrencyCode;
  monthlySpendingCap: number;
  colorMode?: ColorMode;
}

interface MonthDatum {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  billsPaid: number;
  billsPending: number;
  billsTotal: number;
  expensesTotal: number;
  totalSpend: number;
  regressionTotal: number;
  regressionExpenses: number;
  momDelta: number | null;
  momPct: number | null;
  isCurrentMonth: boolean;
}

interface LinearRegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
  sampleSize: number;
}

type ChartMode = 'composed' | 'area';
type TimeRange = 3 | 6 | 9 | 12;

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

function computeLinearRegression(points: { x: number; y: number }[]): LinearRegressionResult {
  const n = points.length;
  if (n === 0) {
    return { slope: 0, intercept: 0, rSquared: 0, sampleSize: 0 };
  }
  if (n === 1) {
    return { slope: 0, intercept: points[0].y, rSquared: 0, sampleSize: 1 };
  }

  let sumX = 0;
  let sumY = 0;
  for (const pt of points) {
    sumX += pt.x;
    sumY += pt.y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const pt of points) {
    const dx = pt.x - meanX;
    const dy = pt.y - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;
  const rSquared = sxx > 0 && syy > 0 ? Math.min(1, Math.max(0, (sxy * sxy) / (sxx * syy))) : 0;

  return { slope, intercept, rSquared, sampleSize: n };
}

function fitMonthSeries(values: number[]): LinearRegressionResult {
  if (values.length === 0) {
    return { slope: 0, intercept: 0, rSquared: 0, sampleSize: 0 };
  }
  // Prefer completed prior months (0..n-2) so partial current-month spending does not bias the EOM forecast downward.
  const completedPoints = values
    .slice(0, -1)
    .map((y, idx) => ({ x: idx, y }));
  const completedNonZero = completedPoints.filter((pt) => pt.y > 0);
  if (completedNonZero.length >= 2) {
    return computeLinearRegression(completedPoints);
  }
  const allPoints = values.map((y, idx) => ({ x: idx, y }));
  const allNonZero = allPoints.filter((pt) => pt.y > 0);
  if (allNonZero.length >= 2) {
    return computeLinearRegression(allPoints);
  }
  const fallbackVal = allNonZero[0]?.y ?? values[values.length - 1] ?? 0;
  return { slope: 0, intercept: fallbackVal, rSquared: 0, sampleSize: allNonZero.length };
}

export function MonthlySpendChart({
  bills,
  expenses,
  currency,
  monthlySpendingCap,
  colorMode = 'light',
}: MonthlySpendChartProps) {
  const [monthsToShow, setMonthsToShow] = useState<TimeRange>(6);
  const [chartMode, setChartMode] = useState<ChartMode>('composed');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [showBillsPaid, setShowBillsPaid] = useState(true);
  const [showBillsPending, setShowBillsPending] = useState(true);
  const [showExpenses, setShowExpenses] = useState(true);
  const [showTrendLine, setShowTrendLine] = useState(true);
  const [showRegressionLine, setShowRegressionLine] = useState(true);
  const [showCapLine, setShowCapLine] = useState(true);

  const isDark = colorMode === 'dark';
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;

  const { data, totalRegression, expensesRegression } = useMemo(() => {
    const rawMonths: Omit<
      MonthDatum,
      'momDelta' | 'momPct' | 'regressionTotal' | 'regressionExpenses'
    >[] = [];
    for (let i = monthsToShow - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const monthKey = `${y}-${pad2(m + 1)}`;
      const shortLabel =
        monthsToShow >= 9
          ? d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
          : d.toLocaleDateString('en-US', { month: 'short' });
      const fullLabel = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

      const monthBills = bills.filter((b) => b.dueDate.startsWith(monthKey));
      const billsPaid = monthBills.reduce((sum, b) => sum + b.amountPaid, 0);
      const billsPending = monthBills.reduce(
        (sum, b) => sum + Math.max(0, b.amountDue - b.amountPaid),
        0
      );
      const billsTotal = billsPaid + billsPending;

      const monthExpenses = expenses.filter((e) => e.date.startsWith(monthKey));
      const expensesTotal = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
      const totalSpend = billsTotal + expensesTotal;

      rawMonths.push({
        monthKey,
        shortLabel,
        fullLabel,
        billsPaid,
        billsPending,
        billsTotal,
        expensesTotal,
        totalSpend,
        isCurrentMonth: monthKey === currentMonthKey,
      });
    }

    const totalFit = fitMonthSeries(rawMonths.map((r) => r.totalSpend));
    const expensesFit = fitMonthSeries(rawMonths.map((r) => r.expensesTotal));

    const enriched: MonthDatum[] = rawMonths.map((item, idx) => {
      const regressionTotal = Math.max(
        0,
        Math.round(totalFit.slope * idx + totalFit.intercept)
      );
      const regressionExpenses = Math.max(
        0,
        Math.round(expensesFit.slope * idx + expensesFit.intercept)
      );
      if (idx === 0) {
        return {
          ...item,
          regressionTotal,
          regressionExpenses,
          momDelta: null,
          momPct: null,
        };
      }
      const prev = rawMonths[idx - 1].totalSpend;
      const momDelta = item.totalSpend - prev;
      const momPct = prev > 0 ? Math.round((momDelta / prev) * 1000) / 10 : null;
      return {
        ...item,
        regressionTotal,
        regressionExpenses,
        momDelta,
        momPct,
      };
    });

    return {
      data: enriched,
      totalRegression: totalFit,
      expensesRegression: expensesFit,
    };
  }, [bills, expenses, monthsToShow, currentMonthKey]);

  const activeDatum = useMemo(() => {
    if (selectedMonthKey) {
      return data.find((d) => d.monthKey === selectedMonthKey) ?? data[data.length - 1];
    }
    return data[data.length - 1];
  }, [data, selectedMonthKey]);

  const currentMonthDatum = data[data.length - 1];
  const eomTotalForecast = currentMonthDatum?.regressionTotal ?? 0;
  const eomExpensesForecast = currentMonthDatum?.regressionExpenses ?? 0;
  const eomVsCapDelta =
    monthlySpendingCap > 0 ? monthlySpendingCap - eomTotalForecast : null;

  const periodStats = useMemo(() => {
    const sumTotal = data.reduce((s, d) => s + d.totalSpend, 0);
    const avgTotal = data.length > 0 ? Math.round(sumTotal / data.length) : 0;
    const peak = data.reduce(
      (best, d) => (d.totalSpend > best.totalSpend ? d : best),
      data[0]
    );
    const overCapMonths =
      monthlySpendingCap > 0
        ? data.filter((d) => d.totalSpend > monthlySpendingCap).length
        : 0;
    return { sumTotal, avgTotal, peak, overCapMonths };
  }, [data, monthlySpendingCap]);

  const gridStroke = isDark ? '#334155' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const billsPaidFill = isDark ? '#14b8a6' : '#0f766e';
  const billsPendingFill = isDark ? '#f59e0b' : '#fbbf24';
  const expensesFill = isDark ? '#6366f1' : '#4f46e5';
  const trendStroke = isDark ? '#f8fafc' : '#0f172a';
  const regressionStroke = isDark ? '#38bdf8' : '#0284c7';
  const capStroke = isDark ? '#f87171' : '#dc2626';

  const ensureAtLeastOneComposedSeries = (
    nextPaid: boolean,
    nextPending: boolean,
    nextExp: boolean,
    nextTrend: boolean,
    nextRegression: boolean
  ) => nextPaid || nextPending || nextExp || nextTrend || nextRegression;

  const handleChartClick = (state: {
    activeTooltipIndex?: number | string | null;
    activeLabel?: string | number;
  }) => {
    const idx =
      typeof state?.activeTooltipIndex === 'number'
        ? state.activeTooltipIndex
        : typeof state?.activeTooltipIndex === 'string'
        ? Number(state.activeTooltipIndex)
        : -1;
    const byIndex = idx >= 0 && idx < data.length ? data[idx] : undefined;
    const byLabel =
      state?.activeLabel !== undefined
        ? data.find((d) => d.shortLabel === String(state.activeLabel))
        : undefined;
    const clicked = byIndex ?? byLabel;
    if (clicked?.monthKey) {
      setSelectedMonthKey(clicked.monthKey);
    }
  };

  return (
    <section
      aria-label="Interactive Monthly Spending Trend Chart"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-900 dark:bg-teal-700 text-white shrink-0">
            {chartMode === 'composed' ? (
              <BarChart2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Activity className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {monthsToShow}-Month Spending Trend · Avg{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {formatMoney(periodStats.avgTotal, currency)}
              </span>
              /mo
              {periodStats.peak && (
                <>
                  {' · Peak '}
                  <span className="font-mono tabular-nums">
                    {periodStats.peak.shortLabel} ({formatMoney(periodStats.peak.totalSpend, currency)})
                  </span>
                </>
              )}
            </p>
            <h2 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
              Monthly Spending Trend
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart View Mode Switch */}
          <div
            role="group"
            aria-label="Chart visualization mode"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5"
          >
            <button
              type="button"
              aria-pressed={chartMode === 'composed'}
              onClick={() => setChartMode('composed')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                chartMode === 'composed'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Bars &amp; Trend
            </button>
            <button
              type="button"
              aria-pressed={chartMode === 'area'}
              onClick={() => setChartMode('area')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                chartMode === 'area'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Area Trend
            </button>
          </div>

          {/* Timeframe Selector */}
          <div
            role="group"
            aria-label="Select number of months"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5"
          >
            {([3, 6, 9, 12] as TimeRange[]).map((range) => (
              <button
                key={range}
                type="button"
                aria-pressed={monthsToShow === range}
                onClick={() => {
                  setMonthsToShow(range);
                  setSelectedMonthKey(null);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  monthsToShow === range
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {range}M
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Month Readout Bar */}
      {activeDatum && (
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5 sm:grid-cols-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {activeDatum.fullLabel} {activeDatum.isCurrentMonth ? '· Current' : ''}
              </p>
              {selectedMonthKey && selectedMonthKey !== currentMonthKey && (
                <button
                  type="button"
                  onClick={() => setSelectedMonthKey(null)}
                  className="text-[10px] font-semibold text-teal-800 dark:text-teal-300 hover:underline whitespace-nowrap"
                >
                  Latest
                </button>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
                {formatMoney(activeDatum.totalSpend, currency)}
              </p>
              {activeDatum.momPct !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 font-mono tabular-nums text-[11px] font-semibold ${
                    activeDatum.momPct > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : activeDatum.momPct < 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {activeDatum.momPct > 0 ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : activeDatum.momPct < 0 ? (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  <span>
                    {activeDatum.momPct > 0 ? '+' : ''}
                    {activeDatum.momPct}% MoM
                  </span>
                </span>
              )}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bills Paid</p>
            <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-teal-800 dark:text-teal-400">
              {formatMoney(activeDatum.billsPaid, currency)}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bills Pending</p>
            <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-amber-700 dark:text-amber-400">
              {formatMoney(activeDatum.billsPending, currency)}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Household Expenses
            </p>
            <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
              {formatMoney(activeDatum.expensesTotal, currency)}
            </p>
          </div>
        </div>
      )}

      {/* Linear Regression End-of-Month Forecast Strip */}
      {currentMonthDatum && (
        <div className="mt-3 flex flex-col gap-2.5 rounded-lg border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/50 dark:bg-sky-950/25 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                EOM Regression Forecast ({currentMonthDatum.shortLabel})
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Total Spend:</span>
              <span className="font-mono tabular-nums font-bold text-sky-800 dark:text-sky-300">
                {formatMoney(eomTotalForecast, currency)}
              </span>
              {eomVsCapDelta !== null && (
                <span
                  className={`font-mono tabular-nums text-[11px] font-semibold ${
                    eomVsCapDelta < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  ({eomVsCapDelta < 0 ? '+' : ''}
                  {formatMoney(Math.abs(eomVsCapDelta), currency)}{' '}
                  {eomVsCapDelta < 0 ? 'over cap' : 'under cap'})
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Expenses Forecast:</span>
              <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                {formatMoney(eomExpensesForecast, currency)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              {totalRegression.slope >= 0 ? (
                <TrendingUp className="h-3 w-3 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <TrendingDown className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              )}
              <span>
                Slope: {totalRegression.slope >= 0 ? '+' : '-'}
                {formatMoney(Math.round(Math.abs(totalRegression.slope)), currency)}/mo
              </span>
            </span>
            {totalRegression.sampleSize >= 2 && (
              <span
                className="font-mono tabular-nums text-slate-500 dark:text-slate-400"
                title={`Ordinary Least Squares fit across ${totalRegression.sampleSize} historical months (expenses slope ${expensesRegression.slope >= 0 ? '+' : '-'}${formatMoney(Math.round(Math.abs(expensesRegression.slope)), currency)}/mo)`}
              >
                R² {totalRegression.rSquared.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Interactive Series Filter Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {chartMode === 'composed' ? (
            <>
              <button
                type="button"
                aria-pressed={showBillsPaid}
                onClick={() => {
                  const next = !showBillsPaid;
                  if (
                    ensureAtLeastOneComposedSeries(
                      next,
                      showBillsPending,
                      showExpenses,
                      showTrendLine,
                      showRegressionLine
                    )
                  ) {
                    setShowBillsPaid(next);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  showBillsPaid
                    ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                    : 'border-transparent bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 line-through'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: billsPaidFill }} aria-hidden="true" />
                <span>Bills Paid</span>
              </button>

              <button
                type="button"
                aria-pressed={showBillsPending}
                onClick={() => {
                  const next = !showBillsPending;
                  if (
                    ensureAtLeastOneComposedSeries(
                      showBillsPaid,
                      next,
                      showExpenses,
                      showTrendLine,
                      showRegressionLine
                    )
                  ) {
                    setShowBillsPending(next);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  showBillsPending
                    ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                    : 'border-transparent bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 line-through'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: billsPendingFill }} aria-hidden="true" />
                <span>Bills Pending</span>
              </button>

              <button
                type="button"
                aria-pressed={showExpenses}
                onClick={() => {
                  const next = !showExpenses;
                  if (
                    ensureAtLeastOneComposedSeries(
                      showBillsPaid,
                      showBillsPending,
                      next,
                      showTrendLine,
                      showRegressionLine
                    )
                  ) {
                    setShowExpenses(next);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  showExpenses
                    ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                    : 'border-transparent bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 line-through'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: expensesFill }} aria-hidden="true" />
                <span>Expenses</span>
              </button>

              <button
                type="button"
                aria-pressed={showTrendLine}
                onClick={() => {
                  const next = !showTrendLine;
                  if (
                    ensureAtLeastOneComposedSeries(
                      showBillsPaid,
                      showBillsPending,
                      showExpenses,
                      next,
                      showRegressionLine
                    )
                  ) {
                    setShowTrendLine(next);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  showTrendLine
                    ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                    : 'border-transparent bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 line-through'
                }`}
              >
                <span className="h-0.5 w-3 rounded-full shrink-0" style={{ backgroundColor: trendStroke }} aria-hidden="true" />
                <span>Total Trend</span>
              </button>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 font-medium text-slate-800 dark:text-slate-200">
                <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: billsPaidFill }} aria-hidden="true" />
                <span>Total Spend</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 font-medium text-slate-800 dark:text-slate-200">
                <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: expensesFill }} aria-hidden="true" />
                <span>Household Expenses</span>
              </span>
            </>
          )}

          <button
            type="button"
            aria-pressed={showRegressionLine}
            onClick={() => {
              const next = !showRegressionLine;
              if (
                chartMode === 'area' ||
                ensureAtLeastOneComposedSeries(
                  showBillsPaid,
                  showBillsPending,
                  showExpenses,
                  showTrendLine,
                  next
                )
              ) {
                setShowRegressionLine(next);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
              showRegressionLine
                ? 'border-sky-300 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
                : 'border-transparent bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 line-through'
            }`}
          >
            <span
              className="h-0.5 w-3 border-t-2 border-dashed shrink-0"
              style={{ borderColor: regressionStroke }}
              aria-hidden="true"
            />
            <span>EOM Regression</span>
          </button>

          {monthlySpendingCap > 0 && (
            <button
              type="button"
              aria-pressed={showCapLine}
              onClick={() => setShowCapLine((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                showCapLine
                  ? 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                  : 'border-transparent bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 line-through'
              }`}
            >
              <span className="h-0.5 w-3 border-t-2 border-dashed shrink-0" style={{ borderColor: capStroke }} aria-hidden="true" />
              <span>Cap ({formatCompactAxis(monthlySpendingCap, currency)})</span>
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Hover or click a month to inspect details
        </span>
      </div>

      {/* Recharts Interactive Chart */}
      <div className="mt-4 h-[310px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartMode === 'composed' ? (
            <ComposedChart
              data={data}
              margin={{ top: 14, right: 16, left: 4, bottom: 8 }}
              onClick={handleChartClick}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="shortLabel"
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
                  const row = payload[0]?.payload as MonthDatum | undefined;
                  if (!row) return null;
                  const capVariance =
                    monthlySpendingCap > 0 ? monthlySpendingCap - row.totalSpend : null;

                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900 min-w-[230px]">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                        <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                          {row.fullLabel}
                        </p>
                        {row.momPct !== null && (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono tabular-nums text-[10px] font-bold ${
                              row.momPct > 0
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
                                : row.momPct < 0
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {row.momPct > 0 ? '+' : ''}
                            {row.momPct}% MoM
                          </span>
                        )}
                      </div>
                      <div className="mt-2 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Bills Paid:</span>
                          <span className="font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                            {formatMoney(row.billsPaid, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Bills Pending:</span>
                          <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300">
                            {formatMoney(row.billsPending, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Expenses:</span>
                          <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                            {formatMoney(row.expensesTotal, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            Total Spend:
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {formatMoney(row.totalSpend, currency)}
                          </span>
                        </div>
                        {showRegressionLine && (
                          <>
                            <div className="flex items-center justify-between gap-4 text-[11px]">
                              <span className="text-sky-700 dark:text-sky-300 font-medium">
                                {row.isCurrentMonth ? 'EOM Regression Forecast:' : 'Regression Fit:'}
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-300">
                                {formatMoney(row.regressionTotal, currency)}
                              </span>
                            </div>
                            {row.isCurrentMonth && (
                              <div className="flex items-center justify-between gap-4 text-[11px]">
                                <span className="text-slate-500 dark:text-slate-400">
                                  EOM Expenses Forecast:
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                                  {formatMoney(row.regressionExpenses, currency)}
                                </span>
                              </div>
                            )}
                          </>
                        )}
                        {capVariance !== null && (
                          <div className="flex items-center justify-between gap-4 text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400">
                              {capVariance < 0 ? 'Over Cap:' : 'Under Cap:'}
                            </span>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                capVariance < 0
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {formatMoney(Math.abs(capVariance), currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              {showCapLine && monthlySpendingCap > 0 && (
                <ReferenceLine
                  y={monthlySpendingCap}
                  stroke={capStroke}
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Cap: ${formatCompactAxis(monthlySpendingCap, currency)}`,
                    position: 'insideTopRight',
                    fill: capStroke,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              {showBillsPaid && (
                <Bar
                  dataKey="billsPaid"
                  stackId="spend"
                  name="Bills Paid"
                  fill={billsPaidFill}
                  maxBarSize={38}
                  radius={
                    !showBillsPending && !showExpenses ? [4, 4, 0, 0] : [0, 0, 0, 0]
                  }
                />
              )}
              {showBillsPending && (
                <Bar
                  dataKey="billsPending"
                  stackId="spend"
                  name="Bills Pending"
                  fill={billsPendingFill}
                  maxBarSize={38}
                  radius={!showExpenses ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                />
              )}
              {showExpenses && (
                <Bar
                  dataKey="expensesTotal"
                  stackId="spend"
                  name="Household Expenses"
                  fill={expensesFill}
                  maxBarSize={38}
                  radius={[4, 4, 0, 0]}
                />
              )}
              {showTrendLine && (
                <Line
                  type="monotone"
                  dataKey="totalSpend"
                  name="Total Spend"
                  stroke={trendStroke}
                  strokeWidth={2.2}
                  dot={{ r: 3.5, fill: trendStroke, strokeWidth: 1.5, stroke: isDark ? '#0f172a' : '#ffffff' }}
                  activeDot={{ r: 5.5, fill: billsPaidFill, stroke: trendStroke, strokeWidth: 2 }}
                />
              )}
              {showRegressionLine && (
                <Line
                  type="linear"
                  dataKey="regressionTotal"
                  name="EOM Regression Forecast"
                  stroke={regressionStroke}
                  strokeWidth={2.2}
                  strokeDasharray="6 4"
                  dot={(dotProps) => {
                    const cx = typeof dotProps.cx === 'number' ? dotProps.cx : 0;
                    const cy = typeof dotProps.cy === 'number' ? dotProps.cy : 0;
                    const datum = dotProps.payload as MonthDatum | undefined;
                    if (!datum) return <g key={dotProps.key} />;
                    if (datum.isCurrentMonth) {
                      return (
                        <circle
                          key={dotProps.key}
                          cx={cx}
                          cy={cy}
                          r={5.5}
                          fill={regressionStroke}
                          stroke={isDark ? '#0f172a' : '#ffffff'}
                          strokeWidth={2}
                        />
                      );
                    }
                    return (
                      <circle
                        key={dotProps.key}
                        cx={cx}
                        cy={cy}
                        r={2.5}
                        fill={regressionStroke}
                      />
                    );
                  }}
                  activeDot={{ r: 6, fill: regressionStroke, stroke: isDark ? '#0f172a' : '#ffffff', strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          ) : (
            <ComposedChart
              data={data}
              margin={{ top: 14, right: 16, left: 4, bottom: 8 }}
              onClick={handleChartClick}
            >
              <defs>
                <linearGradient id="totalSpendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={billsPaidFill} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={billsPaidFill} stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="expensesAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={expensesFill} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={expensesFill} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="shortLabel"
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
                  stroke: axisTickColor,
                  strokeDasharray: '3 3',
                }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as MonthDatum | undefined;
                  if (!row) return null;
                  const capVariance =
                    monthlySpendingCap > 0 ? monthlySpendingCap - row.totalSpend : null;

                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900 min-w-[230px]">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                        <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                          {row.fullLabel}
                        </p>
                        {row.momPct !== null && (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono tabular-nums text-[10px] font-bold ${
                              row.momPct > 0
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
                                : row.momPct < 0
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {row.momPct > 0 ? '+' : ''}
                            {row.momPct}% MoM
                          </span>
                        )}
                      </div>
                      <div className="mt-2 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Total Spend:</span>
                          <span className="font-mono tabular-nums font-bold text-teal-800 dark:text-teal-300">
                            {formatMoney(row.totalSpend, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Bills &amp; Utilities:</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                            {formatMoney(row.billsTotal, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500 dark:text-slate-400">Expenses:</span>
                          <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                            {formatMoney(row.expensesTotal, currency)}
                          </span>
                        </div>
                        {showRegressionLine && (
                          <>
                            <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 text-[11px] dark:border-slate-800">
                              <span className="text-sky-700 dark:text-sky-300 font-medium">
                                {row.isCurrentMonth ? 'EOM Regression Forecast:' : 'Regression Fit:'}
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-300">
                                {formatMoney(row.regressionTotal, currency)}
                              </span>
                            </div>
                            {row.isCurrentMonth && (
                              <div className="flex items-center justify-between gap-4 text-[11px]">
                                <span className="text-slate-500 dark:text-slate-400">
                                  EOM Expenses Forecast:
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                                  {formatMoney(row.regressionExpenses, currency)}
                                </span>
                              </div>
                            )}
                          </>
                        )}
                        {capVariance !== null && (
                          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 text-[11px] dark:border-slate-800">
                            <span className="text-slate-500 dark:text-slate-400">
                              {capVariance < 0 ? 'Over Cap:' : 'Under Cap:'}
                            </span>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                capVariance < 0
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {formatMoney(Math.abs(capVariance), currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              {showCapLine && monthlySpendingCap > 0 && (
                <ReferenceLine
                  y={monthlySpendingCap}
                  stroke={capStroke}
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Cap: ${formatCompactAxis(monthlySpendingCap, currency)}`,
                    position: 'insideTopRight',
                    fill: capStroke,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="totalSpend"
                name="Total Spend"
                stroke={billsPaidFill}
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#totalSpendFill)"
                activeDot={{ r: 5 }}
              />
              <Area
                type="monotone"
                dataKey="expensesTotal"
                name="Household Expenses"
                stroke={expensesFill}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#expensesAreaFill)"
                activeDot={{ r: 4 }}
              />
              {showRegressionLine && (
                <Line
                  type="linear"
                  dataKey="regressionTotal"
                  name="EOM Regression Forecast"
                  stroke={regressionStroke}
                  strokeWidth={2.2}
                  strokeDasharray="6 4"
                  dot={(dotProps) => {
                    const cx = typeof dotProps.cx === 'number' ? dotProps.cx : 0;
                    const cy = typeof dotProps.cy === 'number' ? dotProps.cy : 0;
                    const datum = dotProps.payload as MonthDatum | undefined;
                    if (!datum) return <g key={dotProps.key} />;
                    if (datum.isCurrentMonth) {
                      return (
                        <circle
                          key={dotProps.key}
                          cx={cx}
                          cy={cy}
                          r={5.5}
                          fill={regressionStroke}
                          stroke={isDark ? '#0f172a' : '#ffffff'}
                          strokeWidth={2}
                        />
                      );
                    }
                    return (
                      <circle
                        key={dotProps.key}
                        cx={cx}
                        cy={cy}
                        r={2.5}
                        fill={regressionStroke}
                      />
                    );
                  }}
                  activeDot={{ r: 6, fill: regressionStroke, stroke: isDark ? '#0f172a' : '#ffffff', strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
