import { BarChart2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BillEntry, CurrencyCode, ExpenseEntry } from '../types/hub';
import { formatMoney } from '../utils/storage';

interface MonthlySpendChartProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  currency: CurrencyCode;
  monthlySpendingCap: number;
}

interface MonthDatum {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  billsPaid: number;
  billsPending: number;
  expensesTotal: number;
  totalSpend: number;
  isCurrentMonth: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function MonthlySpendChart({
  bills,
  expenses,
  currency,
  monthlySpendingCap,
}: MonthlySpendChartProps) {
  const [monthsToShow, setMonthsToShow] = useState<6 | 9>(6);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;

  const data: MonthDatum[] = useMemo(() => {
    const months: MonthDatum[] = [];
    for (let i = monthsToShow - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const monthKey = `${y}-${pad2(m + 1)}`;
      const shortLabel = d.toLocaleDateString('en-US', { month: 'short' });
      const fullLabel = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

      const monthBills = bills.filter((b) => b.dueDate.startsWith(monthKey));
      const billsPaid = monthBills.reduce((sum, b) => sum + b.amountPaid, 0);
      const billsPending = monthBills.reduce(
        (sum, b) => sum + Math.max(0, b.amountDue - b.amountPaid),
        0
      );

      const monthExpenses = expenses.filter((e) => e.date.startsWith(monthKey));
      const expensesTotal = monthExpenses.reduce((sum, e) => sum + e.amount, 0);

      const totalSpend = billsPaid + billsPending + expensesTotal;

      months.push({
        monthKey,
        shortLabel,
        fullLabel,
        billsPaid,
        billsPending,
        expensesTotal,
        totalSpend,
        isCurrentMonth: monthKey === currentMonthKey,
      });
    }
    return months;
  }, [bills, expenses, monthsToShow, currentMonthKey]);

  const maxDataVal = useMemo(() => {
    const peak = Math.max(
      monthlySpendingCap > 0 ? monthlySpendingCap * 1.1 : 0,
      ...data.map((d) => d.totalSpend),
      1
    );
    return peak;
  }, [data, monthlySpendingCap]);

  const activeDatum = useMemo(() => {
    if (hoveredKey) {
      return data.find((d) => d.monthKey === hoveredKey) ?? data[data.length - 1];
    }
    return data[data.length - 1];
  }, [data, hoveredKey]);

  // SVG coordinate system
  const svgWidth = 680;
  const svgHeight = 250;
  const padLeft = 16;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const slotW = plotW / data.length;
  const barW = Math.min(44, slotW * 0.56);

  const yForValue = (val: number) => {
    const ratio = Math.min(1, Math.max(0, val / maxDataVal));
    return padTop + plotH - ratio * plotH;
  };

  const capY = monthlySpendingCap > 0 ? yForValue(monthlySpendingCap) : null;

  const trendPoints = data
    .map((d, idx) => {
      const cx = padLeft + idx * slotW + slotW / 2;
      const cy = yForValue(d.totalSpend);
      return `${cx},${cy}`;
    })
    .join(' ');

  return (
    <section
      aria-label="Monthly Spend Chart"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-900 dark:bg-teal-700 text-white shrink-0">
            <BarChart2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Expenditure Trends · Bills &amp; Utilities + Household Expenses
            </p>
            <h2 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
              📈 Monthly Spend Chart
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-900 dark:bg-teal-500" aria-hidden="true" />
              <span>Bills Paid</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" aria-hidden="true" />
              <span>Bills Pending</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" aria-hidden="true" />
              <span>Expenses</span>
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setMonthsToShow(6)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                monthsToShow === 6
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              6M
            </button>
            <button
              type="button"
              onClick={() => setMonthsToShow(9)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                monthsToShow === 9
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              9M
            </button>
          </div>
        </div>
      </div>

      {/* Selected Month Readout Bar */}
      {activeDatum && (
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5 sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {activeDatum.fullLabel} {activeDatum.isCurrentMonth ? '(Current)' : ''}
            </p>
            <p className="font-mono tabular-nums mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
              {formatMoney(activeDatum.totalSpend, currency)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bills Paid</p>
            <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-teal-900 dark:text-teal-400">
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
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Household Expenses</p>
            <p className="font-mono tabular-nums mt-0.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
              {formatMoney(activeDatum.expensesTotal, currency)}
            </p>
          </div>
        </div>
      )}

      {/* Responsive SVG Bar & Trend Chart */}
      <div className="mt-4 w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full min-w-[460px] h-auto select-none"
          role="img"
          aria-label="Bar chart showing monthly bills and household expenses over time"
        >
          {/* Horizontal gridlines */}
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + plotH - frac * plotH;
            return (
              <line
                key={frac}
                x1={padLeft}
                y1={y}
                x2={svgWidth - padRight}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-700"
                strokeWidth="1"
              />
            );
          })}

          {/* Baseline */}
          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={svgWidth - padRight}
            y2={padTop + plotH}
            className="stroke-slate-300 dark:stroke-slate-600"
            strokeWidth="1"
          />

          {/* Stacked Bars */}
          {data.map((d, idx) => {
            const cx = padLeft + idx * slotW + slotW / 2;
            const x = cx - barW / 2;

            const paidH = (d.billsPaid / maxDataVal) * plotH;
            const pendingH = (d.billsPending / maxDataVal) * plotH;
            const expH = (d.expensesTotal / maxDataVal) * plotH;

            const yPaid = padTop + plotH - paidH;
            const yPending = yPaid - pendingH;
            const yExp = yPending - expH;

            const isFocused = activeDatum?.monthKey === d.monthKey;

            return (
              <g
                key={d.monthKey}
                onMouseEnter={() => setHoveredKey(d.monthKey)}
                onClick={() => setHoveredKey(d.monthKey)}
                className="cursor-pointer"
              >
                {/* Invisible hit zone */}
                <rect
                  x={padLeft + idx * slotW}
                  y={padTop}
                  width={slotW}
                  height={plotH + padBottom}
                  fill="transparent"
                />

                {/* Active column highlight */}
                {isFocused && (
                  <rect
                    x={x - 5}
                    y={padTop}
                    width={barW + 10}
                    height={plotH}
                    rx="6"
                    className="fill-slate-100 dark:fill-slate-800/80"
                  />
                )}

                {/* Bills Paid segment */}
                {paidH > 0 && (
                  <rect
                    x={x}
                    y={yPaid}
                    width={barW}
                    height={paidH}
                    className="fill-teal-900 dark:fill-teal-500"
                    rx={pendingH === 0 && expH === 0 ? 3 : 0}
                  />
                )}

                {/* Bills Pending segment */}
                {pendingH > 0 && (
                  <rect
                    x={x}
                    y={yPending}
                    width={barW}
                    height={pendingH}
                    fill="#fbbf24"
                  />
                )}

                {/* Household Expenses segment */}
                {expH > 0 && (
                  <rect
                    x={x}
                    y={yExp}
                    width={barW}
                    height={expH}
                    fill="#94a3b8"
                    rx="3"
                  />
                )}

                {/* X-axis month label */}
                <text
                  x={cx}
                  y={padTop + plotH + 18}
                  textAnchor="middle"
                  className={`text-[11px] font-medium ${
                    d.isCurrentMonth
                      ? 'fill-teal-900 dark:fill-teal-400 font-bold'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }`}
                >
                  {d.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Total Spend Trend Polyline */}
          <polyline
            fill="none"
            className="stroke-slate-900 dark:stroke-slate-100"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={trendPoints}
          />
          {data.map((d, idx) => {
            const cx = padLeft + idx * slotW + slotW / 2;
            const cy = yForValue(d.totalSpend);
            const isOverCap = monthlySpendingCap > 0 && d.totalSpend > monthlySpendingCap;
            return (
              <circle
                key={`dot-${d.monthKey}`}
                cx={cx}
                cy={cy}
                r={activeDatum?.monthKey === d.monthKey ? 4.5 : 3}
                className={
                  isOverCap
                    ? 'fill-red-600 dark:fill-red-400 stroke-white dark:stroke-slate-900'
                    : 'fill-slate-900 dark:fill-slate-100 stroke-white dark:stroke-slate-900'
                }
                strokeWidth="1.5"
              />
            );
          })}

          {/* Monthly Spending Cap Line */}
          {capY !== null && capY >= padTop && capY <= padTop + plotH && (
            <g>
              <line
                x1={padLeft}
                y1={capY}
                x2={svgWidth - padRight}
                y2={capY}
                className="stroke-red-600 dark:stroke-red-400"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
              <text
                x={svgWidth - padRight}
                y={Math.max(padTop + 10, capY - 5)}
                textAnchor="end"
                className="fill-red-700 dark:fill-red-400 text-[10px] font-semibold"
              >
                Cap: {formatMoney(monthlySpendingCap, currency)}
              </text>
            </g>
          )}
        </svg>
      </div>
    </section>
  );
}
