import { AlertTriangle, BarChart3, Plus, Printer, Receipt, Target, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_CORE_CATEGORY_BUDGETS, HOUSEHOLD_CATEGORIES } from '../data/householdCatalog';
import {
  BillEntry,
  CategoryBudget,
  ColorMode,
  CurrencyCode,
  ExpenseEntry,
  HouseholdCategory,
} from '../types/hub';
import { computeCategoryBudgetEvaluations } from '../utils/budgetAlerts';
import { exportFinancesComprehensivePdf, ExportFormat, exportTableData } from '../utils/exportReport';
import { formatMoney, toLocalDateKey, toMonthKey } from '../utils/storage';
import { CategoryBudgetComparisonChart } from './CategoryBudgetComparisonChart';
import { CategoryBudgetProgressBar } from './CategoryBudgetProgressBar';
import { CategorySpendingD3Chart } from './CategorySpendingD3Chart';
import { EndOfMonthSpendingPrediction } from './EndOfMonthSpendingPrediction';
import { ExportFormatButton } from './ExportFormatButton';
import { MonthlyCategorySpendingChart } from './MonthlyCategorySpendingChart';
import { MonthlySpendChart } from './MonthlySpendChart';

interface FinancesAnalyticsViewProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  categoryBudgets: CategoryBudget[];
  categoryAlertThresholds?: Record<string, number>;
  currency: CurrencyCode;
  colorMode?: ColorMode;
  monthlySpendingCap: number;
  householdName?: string;
  globalSearch?: string;
  onUpdateSpendingCap: (cap: number) => void;
  onUpdateCategoryBudget: (category: string, monthlyLimit: number) => void;
  onAddExpense: (input: Omit<ExpenseEntry, 'id' | 'createdAt'>) => void;
  onDeleteExpense: (id: string) => void;
}

const EXPENSE_EMOJI: Record<string, string> = {
  'Bills & Utilities': '🧾',
  Bathroom: '🛁',
  Bedroom: '🛏️',
  Household: '🏠',
  Kitchen: '🍳',
  'Living Room': '🛋️',
  Personal: '🧴',
  School: '🎒',
  General: '📌',
};

export function FinancesAnalyticsView({
  bills,
  expenses,
  categoryBudgets,
  categoryAlertThresholds,
  currency,
  colorMode = 'light',
  monthlySpendingCap,
  householdName,
  globalSearch = '',
  onUpdateSpendingCap,
  onUpdateCategoryBudget,
  onAddExpense,
  onDeleteExpense,
}: FinancesAnalyticsViewProps) {
  const now = new Date();
  const todayStr = toLocalDateKey(now);
  const currentMonthKey = toMonthKey(now);
  const currentMonthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const handlePrintHouseholdReport = () => {
    exportFinancesComprehensivePdf({
      householdName: householdName || 'Home Management Hub',
      currency,
      monthLabel: currentMonthLabel,
      monthlySpendingCap,
      budgetRows: budgetRows.map((r) => ({
        category: r.category,
        monthlyLimit: r.monthlyLimit,
        actual: r.actual,
        rawPct: r.rawPct,
        exceeds80Pct: r.exceeds80Pct,
        exceedsThreshold: r.exceedsThreshold,
        thresholdPct: r.thresholdPct,
      })),
      bills,
      expenses,
    });
  };

  const [capInput, setCapInput] = useState(String(monthlySpendingCap));
  const [capFeedback, setCapFeedback] = useState<string | null>(null);

  useEffect(() => {
    setCapInput(String(monthlySpendingCap));
  }, [monthlySpendingCap]);

  const [expCategory, setExpCategory] = useState<HouseholdCategory | 'General'>('Kitchen');
  const [expDesc, setExpDesc] = useState('');
  const [expDate, setExpDate] = useState(todayStr);
  const [expAmount, setExpAmount] = useState('');
  const [expNotes, setExpNotes] = useState('');

  const handleSaveCap = (e: React.FormEvent) => {
    e.preventDefault();
    const nextCap = Math.max(0, Number(capInput) || 0);
    onUpdateSpendingCap(nextCap);
    setCapFeedback('Monthly Spending Cap updated.');
    setTimeout(() => setCapFeedback(null), 3000);
  };

  const handleAddExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = Math.max(0, Number(expAmount) || 0);
    if (!expDesc.trim() || numericAmt <= 0) return;

    onAddExpense({
      category: expCategory,
      description: expDesc.trim(),
      date: expDate || todayStr,
      amount: numericAmt,
      notes: expNotes.trim() || undefined,
    });
    setExpDesc('');
    setExpAmount('');
    setExpNotes('');
  };

  const sortedExpenses = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return [...expenses]
      .filter((e) => {
        if (!gq) return true;
        return (
          e.description.toLowerCase().includes(gq) ||
          e.category.toLowerCase().includes(gq) ||
          e.date.toLowerCase().includes(gq) ||
          (e.notes ?? '').toLowerCase().includes(gq)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, globalSearch]);

  const effectiveCategoryBudgets = useMemo(() => {
    const byCategory = new Map<string, CategoryBudget>();
    for (const item of categoryBudgets) {
      byCategory.set(item.category, item);
    }
    for (const def of DEFAULT_CORE_CATEGORY_BUDGETS) {
      if (!byCategory.has(def.category)) {
        byCategory.set(def.category, def);
      }
    }
    return Array.from(byCategory.values());
  }, [categoryBudgets]);

  const budgetRows = useMemo(
    () =>
      computeCategoryBudgetEvaluations(
        bills,
        expenses,
        effectiveCategoryBudgets,
        currentMonthKey,
        categoryAlertThresholds
      ),
    [bills, expenses, effectiveCategoryBudgets, currentMonthKey, categoryAlertThresholds]
  );

  const flaggedBudgetRows = useMemo(
    () => budgetRows.filter((row) => row.exceedsThreshold || row.overBudget),
    [budgetRows]
  );

  const totalBudgetSummary = useMemo(() => {
    const totalLimit = budgetRows.reduce((s, r) => s + r.monthlyLimit, 0);
    const totalSpent = budgetRows.reduce((s, r) => s + r.actual, 0);
    const pct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;
    return { totalLimit, totalSpent, pct };
  }, [budgetRows]);

  const handleExportExpenses = (format: ExportFormat) => {
    const headers = ['Date', 'Category', 'Description', 'Amount', 'Notes'];
    const rows = sortedExpenses.map((e) => [
      e.date,
      e.category,
      e.description,
      format === 'pdf' ? formatMoney(e.amount, currency) : e.amount,
      e.notes ?? '',
    ]);
    exportTableData(format, {
      filenameBase: `home-hub-expenses-${todayStr}`,
      title: 'Spending & Expenses Report',
      subtitle: `${sortedExpenses.length} expense entries · Monthly Cap: ${formatMoney(monthlySpendingCap, currency)}`,
      headers,
      rows,
    });
  };

  return (
    <div className="space-y-8">
      {/* Header + Monthly Spending Cap Quick Control */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 dark:bg-teal-700 text-white shrink-0">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Expenditure Trends, End-of-Month Forecast &amp; Category Budgets
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📊 Spending Analytics &amp; Budgets
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <form onSubmit={handleSaveCap} className="flex flex-wrap items-end gap-2.5">
            <div>
              <label htmlFor="analytics-cap" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monthly Spending Cap ({currency})
              </label>
              <input
                id="analytics-cap"
                type="number"
                min="0"
                step="any"
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
                className="mt-1 w-44 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 dark:bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
            >
              Update Cap
            </button>
            {capFeedback && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 self-center">{capFeedback}</span>
            )}
          </form>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintHouseholdReport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 dark:bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-900 dark:hover:bg-teal-600 transition-colors whitespace-nowrap shadow-sm"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Print Household Report</span>
            </button>
            <ExportFormatButton label="Export" onExport={handleExportExpenses} />
          </div>
        </div>
      </div>

      {/* End-of-Month Spending Prediction Component */}
      <EndOfMonthSpendingPrediction
        bills={bills}
        expenses={expenses}
        currency={currency}
        monthlySpendingCap={monthlySpendingCap}
      />

      {/* Monthly Category Spending Visual Chart (Recharts) */}
      <MonthlyCategorySpendingChart
        bills={bills}
        expenses={expenses}
        currency={currency}
        colorMode={colorMode}
      />

      {/* Monthly Spend Trend Chart Component (Recharts) */}
      <MonthlySpendChart
        bills={bills}
        expenses={expenses}
        currency={currency}
        monthlySpendingCap={monthlySpendingCap}
        colorMode={colorMode}
      />

      {/* D3 6-Month Category Spending Trend Chart */}
      <CategorySpendingD3Chart
        bills={bills}
        expenses={expenses}
        currency={currency}
        colorMode={colorMode}
      />

      {/* Recharts Actual vs. Budgeted Category Comparison Section */}
      <CategoryBudgetComparisonChart
        bills={bills}
        expenses={expenses}
        categoryBudgets={effectiveCategoryBudgets}
        categoryAlertThresholds={categoryAlertThresholds}
        currency={currency}
        colorMode={colorMode}
      />

      {/* Category Budgets Section */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
              <Target className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                🎯 Monthly Category Budgets — {currentMonthLabel}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Track percentage of each monthly budget used so far; notifications trigger when spending reaches each category&apos;s configured alert threshold
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>
              Overall:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {totalBudgetSummary.totalLimit > 0 ? `${totalBudgetSummary.pct}% used` : 'No limits set'}
              </strong>
            </span>
          </div>
        </div>

        {flaggedBudgetRows.length > 0 && (
          <div
            role="status"
            className="mt-4 flex flex-col gap-1.5 rounded-lg border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                Automated Budget Alert: {flaggedBudgetRows.length}{' '}
                {flaggedBudgetRows.length === 1 ? 'category has' : 'categories have'} reached configured budget thresholds
              </span>
            </div>
            <p className="pl-6 text-[11px] text-amber-900 dark:text-amber-300">
              {flaggedBudgetRows
                .map((r) => `${r.category} (${r.rawPct}% vs ${r.thresholdPct}% threshold)`)
                .join(' · ')}
            </p>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {budgetRows.map((row) => (
            <CategoryBudgetProgressBar
              key={row.category}
              category={row.category}
              emoji={EXPENSE_EMOJI[row.category] ?? '📌'}
              spent={row.actual}
              monthlyLimit={row.monthlyLimit}
              alertThresholdPct={row.thresholdPct}
              currency={currency}
              monthLabel={currentMonthLabel}
              onUpdateLimit={onUpdateCategoryBudget}
            />
          ))}
        </div>
      </section>

      {/* Household Expenses Log */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
            <Receipt className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              🧾 Household Expenses Ledger
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Log day-to-day household purchases to feed your expenditure trends and end-of-month
              spending projection
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddExpenseSubmit}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Category
            </label>
            <select
              id="exp-cat"
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value as HouseholdCategory | 'General')}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="General">General</option>
              {HOUSEHOLD_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="exp-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <input
              id="exp-desc"
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="e.g. Fresh produce, soap, repairs"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="exp-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Date
            </label>
            <input
              id="exp-date"
              type="date"
              required
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="exp-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Amount ({currency})
            </label>
            <input
              id="exp-amt"
              type="number"
              required
              min="1"
              step="any"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="0"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Log Expense</span>
            </button>
          </div>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4">Date</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 pl-4 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedExpenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {exp.date}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {EXPENSE_EMOJI[exp.category] ?? '📌'} {exp.category}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-medium text-slate-900 dark:text-slate-100">
                    {exp.description}
                    {exp.notes ? <span className="text-slate-400 dark:text-slate-500"> · {exp.notes}</span> : null}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatMoney(exp.amount, currency)}
                  </td>
                  <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(exp.id)}
                      aria-label={`Delete expense ${exp.description}`}
                      className="inline-flex rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
