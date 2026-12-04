import { CurrencyCode } from '../types/hub';
import { formatMoney } from '../utils/storage';

interface CategoryBudgetProgressBarProps {
  category: string;
  emoji?: string;
  spent: number;
  monthlyLimit: number;
  currency: CurrencyCode;
  monthLabel?: string;
  alertThresholdPct?: number;
  onUpdateLimit?: (category: string, newLimit: number) => void;
}

export function CategoryBudgetProgressBar({
  category,
  emoji,
  spent,
  monthlyLimit,
  currency,
  monthLabel,
  alertThresholdPct = 80,
  onUpdateLimit,
}: CategoryBudgetProgressBarProps) {
  const safeLimit = monthlyLimit > 0 ? monthlyLimit : 0;
  const hasLimit = safeLimit > 0;
  const safeThreshold = Math.min(100, Math.max(10, alertThresholdPct));
  const rawPercent = hasLimit ? (spent / safeLimit) * 100 : spent > 0 ? 100 : 0;
  const roundedPercent = Math.round(rawPercent);
  const clampedWidth = Math.min(Math.max(rawPercent, 0), 100);
  const isOverBudget = hasLimit ? spent > safeLimit : spent > 0;
  const isWarning = !isOverBudget && hasLimit && rawPercent >= safeThreshold;

  const barColorClass = isOverBudget
    ? 'bg-red-600 dark:bg-red-500'
    : isWarning
    ? 'bg-amber-500 dark:bg-amber-400'
    : 'bg-teal-800 dark:bg-teal-500';

  const badgeClass = isOverBudget
    ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300'
    : isWarning
    ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300'
    : 'border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-800/70 dark:bg-teal-950/60 dark:text-teal-300';

  const remaining = safeLimit - spent;

  return (
    <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {emoji && (
            <span className="text-sm shrink-0" aria-hidden="true">
              {emoji}
            </span>
          )}
          <span className="font-medium text-xs text-slate-900 dark:text-slate-100 truncate">
            {category}
          </span>
          <span
            className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${badgeClass}`}
          >
            {hasLimit ? `${roundedPercent}% used` : spent > 0 ? 'Unbudgeted' : '0% used'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
            <span className={isOverBudget ? 'font-bold text-red-700 dark:text-red-400' : 'font-semibold'}>
              {formatMoney(spent, currency)}
            </span>{' '}
            <span className="text-slate-400 dark:text-slate-500">/</span>
          </span>

          {onUpdateLimit ? (
            <input
              type="number"
              min="0"
              step="1000"
              aria-label={`Monthly budget for ${category}`}
              value={monthlyLimit}
              onChange={(e) => onUpdateLimit(category, Math.max(0, Number(e.target.value) || 0))}
              className="w-28 rounded-md border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          ) : (
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
              {formatMoney(monthlyLimit, currency)}
            </span>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={`${category} monthly budget usage${monthLabel ? ` for ${monthLabel}` : ''}`}
        aria-valuenow={Math.min(roundedPercent, 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="relative mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${clampedWidth}%` }}
        />
        {hasLimit && (
          <div
            title={`${safeThreshold}% alert threshold`}
            aria-hidden="true"
            style={{ left: `${safeThreshold}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-slate-400/70 dark:bg-slate-400/50"
          />
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span
          className={
            isOverBudget
              ? 'font-semibold text-red-700 dark:text-red-400'
              : isWarning
              ? 'font-semibold text-amber-800 dark:text-amber-300'
              : 'text-slate-500 dark:text-slate-400'
          }
        >
          {!hasLimit
            ? spent > 0
              ? `${formatMoney(spent, currency)} spent · Set a monthly limit`
              : 'Set a monthly limit to track usage'
            : isOverBudget
            ? `Exceeded by ${formatMoney(Math.abs(remaining), currency)}`
            : isWarning
            ? `Approaching limit · ${formatMoney(remaining, currency)} left`
            : `${formatMoney(Math.max(remaining, 0), currency)} remaining this month`}
        </span>
        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
          {hasLimit ? `${roundedPercent}% / 100%` : 'No cap'}
        </span>
      </div>
    </div>
  );
}
