import {
  BillEntry,
  CategoryBudget,
  CurrencyCode,
  ExpenseEntry,
  MemberNotification,
} from '../types/hub';
import { formatMoney, toMonthKey } from './storage';

export interface CategoryBudgetEvaluation {
  category: string;
  monthlyLimit: number;
  actual: number;
  rawPct: number;
  cappedPct: number;
  remaining: number;
  thresholdPct: number;
  exceedsThreshold: boolean;
  exceeds80Pct: boolean;
  overBudget: boolean;
  status: 'ok' | 'warning' | 'over';
}

export function computeCategoryBudgetEvaluations(
  bills: BillEntry[],
  expenses: ExpenseEntry[],
  categoryBudgets: CategoryBudget[],
  monthKey = toMonthKey(new Date()),
  categoryAlertThresholds?: Record<string, number>
): CategoryBudgetEvaluation[] {
  const monthBillsDue = bills
    .filter((b) => b.dueDate.startsWith(monthKey))
    .reduce((sum, b) => sum + Math.max(b.amountDue, b.amountPaid), 0);

  const monthExpenses = expenses.filter((e) => e.date.startsWith(monthKey));

  return categoryBudgets.map((b) => {
    const actual =
      b.category === 'Bills & Utilities'
        ? monthBillsDue
        : monthExpenses
            .filter((e) => e.category === b.category)
            .reduce((sum, e) => sum + e.amount, 0);

    const rawPct = b.monthlyLimit > 0 ? Math.round((actual / b.monthlyLimit) * 100) : 0;
    const cappedPct = Math.min(100, rawPct);
    const overBudget = b.monthlyLimit > 0 && actual > b.monthlyLimit;
    const thresholdPct = categoryAlertThresholds?.[b.category] ?? 80;
    const exceedsThreshold = b.monthlyLimit > 0 && rawPct >= thresholdPct;
    const exceeds80Pct = b.monthlyLimit > 0 && actual / b.monthlyLimit > 0.8;
    const status: CategoryBudgetEvaluation['status'] = overBudget
      ? 'over'
      : exceedsThreshold || exceeds80Pct
      ? 'warning'
      : 'ok';

    return {
      category: b.category,
      monthlyLimit: b.monthlyLimit,
      actual,
      rawPct,
      cappedPct,
      remaining: b.monthlyLimit - actual,
      thresholdPct,
      exceedsThreshold,
      exceeds80Pct,
      overBudget,
      status,
    };
  });
}

export function buildBudgetThresholdNotifications(
  bills: BillEntry[],
  expenses: ExpenseEntry[],
  categoryBudgets: CategoryBudget[],
  existingNotifications: MemberNotification[],
  currency: CurrencyCode,
  monthKey = toMonthKey(new Date()),
  categoryAlertThresholds?: Record<string, number>
): Omit<MemberNotification, 'id' | 'readByMemberIds' | 'createdAt'>[] {
  const evaluations = computeCategoryBudgetEvaluations(
    bills,
    expenses,
    categoryBudgets,
    monthKey,
    categoryAlertThresholds
  );
  const existingKeys = new Set(
    existingNotifications.map((n) => n.dedupeKey).filter((k): k is string => Boolean(k))
  );

  const alerts: Omit<MemberNotification, 'id' | 'readByMemberIds' | 'createdAt'>[] = [];

  for (const item of evaluations) {
    if (!item.exceedsThreshold && !item.overBudget) continue;

    const tier = item.overBudget ? '100' : String(item.thresholdPct);
    const dedupeKey = `budget-${tier}-${monthKey}-${item.category}`;
    if (existingKeys.has(dedupeKey)) continue;

    alerts.push({
      category: 'budget',
      title: item.overBudget
        ? `🚨 Budget Exceeded: ${item.category} (${item.rawPct}%)`
        : `⚠️ Budget Alert (≥${item.thresholdPct}%): ${item.category} reached ${item.rawPct}%`,
      message: item.overBudget
        ? `${item.category} spending reached ${formatMoney(item.actual, currency)} exceeding the monthly limit of ${formatMoney(item.monthlyLimit, currency)}.`
        : `${item.category} reached ${item.rawPct}% (${formatMoney(item.actual, currency)} of ${formatMoney(item.monthlyLimit, currency)}), surpassing your configured ${item.thresholdPct}% threshold alert.`,
      targetTab: 'analytics',
      recipientMemberIds: 'all',
      actorName: 'Budget Monitor',
      dedupeKey,
    });
  }

  return alerts;
}
