import { AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';
import { useMemo } from 'react';
import { BillEntry, CurrencyCode, ExpenseEntry } from '../types/hub';
import { formatMoney, toMonthKey } from '../utils/storage';

interface EndOfMonthSpendingPredictionProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  currency: CurrencyCode;
  monthlySpendingCap: number;
}

export function EndOfMonthSpendingPrediction({
  bills,
  expenses,
  currency,
  monthlySpendingCap,
}: EndOfMonthSpendingPredictionProps) {
  const now = new Date();
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const currentMonthKey = toMonthKey(now);
  const monthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const dayOfMonth = now.getDate();
  const remainingDays = Math.max(0, daysInMonth - dayOfMonth);

  const prediction = useMemo(() => {
    const monthBills = bills.filter((b) => b.dueDate.startsWith(currentMonthKey));
    const monthExpenses = expenses.filter((e) => e.date.startsWith(currentMonthKey));

    const billsPaidToDate = monthBills.reduce((sum, b) => sum + b.amountPaid, 0);
    const remainingUnpaidBills = monthBills.reduce(
      (sum, b) => sum + Math.max(0, b.amountDue - b.amountPaid),
      0
    );
    const expensesToDate = monthExpenses.reduce((sum, e) => sum + e.amount, 0);

    const spentToDate = billsPaidToDate + expensesToDate;
    const dailyVariableRate = dayOfMonth > 0 ? expensesToDate / dayOfMonth : 0;
    const projectedRemainingVariable = Math.round(dailyVariableRate * remainingDays);

    const projectedTotalMonthSpend =
      spentToDate + remainingUnpaidBills + projectedRemainingVariable;

    const totalBillsCommitment = billsPaidToDate + remainingUnpaidBills;
    const overCapAmount =
      monthlySpendingCap > 0 ? Math.max(0, projectedTotalMonthSpend - monthlySpendingCap) : 0;
    const exceedsCap = monthlySpendingCap > 0 && projectedTotalMonthSpend > monthlySpendingCap;

    const scaleMax = Math.max(projectedTotalMonthSpend, monthlySpendingCap, 1);
    const spentPct = Math.min(100, (spentToDate / scaleMax) * 100);
    const pendingBillsPct = Math.min(100 - spentPct, (remainingUnpaidBills / scaleMax) * 100);
    const forecastVarPct = Math.min(
      100 - spentPct - pendingBillsPct,
      (projectedRemainingVariable / scaleMax) * 100
    );
    const capMarkerPct =
      monthlySpendingCap > 0 ? Math.min(100, (monthlySpendingCap / scaleMax) * 100) : null;

    return {
      billsPaidToDate,
      remainingUnpaidBills,
      expensesToDate,
      spentToDate,
      dailyVariableRate,
      projectedRemainingVariable,
      projectedTotalMonthSpend,
      totalBillsCommitment,
      overCapAmount,
      exceedsCap,
      spentPct,
      pendingBillsPct,
      forecastVarPct,
      capMarkerPct,
    };
  }, [bills, expenses, currentMonthKey, dayOfMonth, remainingDays, monthlySpendingCap]);

  return (
    <section
      aria-label="End of Month Spending Prediction"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
    >
      <div className="flex flex-col gap-2 border-b border-slate-100 dark:border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {monthLabel} · Day {dayOfMonth} of {daysInMonth} ({remainingDays} days remaining)
            </p>
            <h2 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
              🔮 End-of-Month Spending Prediction
            </h2>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xs text-slate-500 dark:text-slate-400">Projected Month Total</p>
          <p
            className={`font-mono tabular-nums text-xl font-bold ${
              prediction.exceedsCap
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatMoney(prediction.projectedTotalMonthSpend, currency)}
          </p>
        </div>
      </div>

      {/* Warning Notification if Projected Spend Exceeds Monthly Spending Cap */}
      {prediction.exceedsCap ? (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-2 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-900 dark:text-red-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
            <div>
              <p className="font-semibold text-red-950 dark:text-red-100">
                Spending Cap Alert: Projected spend exceeds your Monthly Spending Cap
              </p>
              <p className="mt-0.5 text-red-800 dark:text-red-300">
                Projected total is{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(prediction.projectedTotalMonthSpend, currency)}
                </span>{' '}
                against a cap of{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(monthlySpendingCap, currency)}
                </span>
                .
              </p>
            </div>
          </div>
          <span className="font-mono tabular-nums font-bold text-red-800 dark:text-red-300 shrink-0">
            +{formatMoney(prediction.overCapAmount, currency)} over cap
          </span>
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            Projected spend is within your Monthly Spending Cap of{' '}
            <span className="font-mono font-semibold tabular-nums">
              {formatMoney(monthlySpendingCap, currency)}
            </span>
          </span>
          <span className="font-mono tabular-nums font-semibold text-emerald-800 dark:text-emerald-300 shrink-0">
            {formatMoney(
              Math.max(0, monthlySpendingCap - prediction.projectedTotalMonthSpend),
              currency
            )}{' '}
            headroom
          </span>
        </div>
      )}

      {/* Breakdown Metrics */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Spent to Date</p>
          <p className="font-mono tabular-nums mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
            {formatMoney(prediction.spentToDate, currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Bills paid + logged expenses
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Remaining Unpaid Bills</p>
          <p className="font-mono tabular-nums mt-1 text-lg font-bold text-amber-800 dark:text-amber-300">
            {formatMoney(prediction.remainingUnpaidBills, currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Scheduled before month end
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Forecasted Variable ({remainingDays}d)
          </p>
          <p className="font-mono tabular-nums mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
            {formatMoney(prediction.projectedRemainingVariable, currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            At {formatMoney(prediction.dailyVariableRate, currency)} / day
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Bills Commitment</p>
          <p className="font-mono tabular-nums mt-1 text-lg font-bold text-teal-900 dark:text-teal-400">
            {formatMoney(prediction.totalBillsCommitment, currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Paid + pending utilities
          </p>
        </div>
      </div>

      {/* Trajectory Bar vs Cap */}
      <div className="mt-5">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
          <span>Month Spend Composition vs. Cap</span>
          <span className="font-mono tabular-nums">
            Cap: {formatMoney(monthlySpendingCap, currency)}
          </span>
        </div>
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 flex">
          <div
            className="h-full bg-teal-900 dark:bg-teal-500 transition-all duration-300"
            style={{ width: `${prediction.spentPct}%` }}
            title={`Spent to date: ${formatMoney(prediction.spentToDate, currency)}`}
          />
          <div
            className="h-full bg-amber-400 transition-all duration-300"
            style={{ width: `${prediction.pendingBillsPct}%` }}
            title={`Pending bills: ${formatMoney(prediction.remainingUnpaidBills, currency)}`}
          />
          <div
            className="h-full bg-slate-400 transition-all duration-300"
            style={{ width: `${prediction.forecastVarPct}%` }}
            title={`Forecasted variable spend: ${formatMoney(
              prediction.projectedRemainingVariable,
              currency
            )}`}
          />
          {prediction.capMarkerPct !== null && (
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-0.5 bg-red-600 dark:bg-red-400"
              style={{ left: `${prediction.capMarkerPct}%` }}
            />
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-teal-900 dark:bg-teal-500" aria-hidden="true" />
            Spent to Date
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-amber-400" aria-hidden="true" />
            Pending Bills
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-slate-400" aria-hidden="true" />
            Projected Variable ({remainingDays} days)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-0.5 bg-red-600 dark:bg-red-400" aria-hidden="true" />
            Spending Cap
          </span>
        </div>
      </div>
    </section>
  );
}
