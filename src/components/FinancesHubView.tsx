import { BarChart3, BookOpen, Calculator } from 'lucide-react';
import {
  CategoryBudget,
  ColorMode,
  CurrencyCode,
  BillEntry,
  ExpenseEntry,
  LedgerAccount,
  LedgerTransaction,
} from '../types/hub';
import { CalculatorView } from './CalculatorView';
import { FinancesAnalyticsView } from './FinancesAnalyticsView';
import { LedgerAccountsView } from './LedgerAccountsView';

export type FinancesSubTab = 'analytics' | 'ledger' | 'calculator';

interface FinancesHubViewProps {
  activeSubTab: FinancesSubTab;
  onChangeSubTab: (tab: FinancesSubTab) => void;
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
  accounts: LedgerAccount[];
  transactions: LedgerTransaction[];
  onAddAccount: (input: Omit<LedgerAccount, 'id'>) => void;
  onUpdateAccount: (id: string, patch: Partial<Omit<LedgerAccount, 'id'>>) => void;
  onDeleteAccount?: (id: string) => void;
  onAddTransaction: (input: Omit<LedgerTransaction, 'id'>) => void;
  onDeleteTransaction: (id: string) => void;
}

export function FinancesHubView({
  activeSubTab,
  onChangeSubTab,
  bills,
  expenses,
  categoryBudgets,
  categoryAlertThresholds,
  currency,
  colorMode,
  monthlySpendingCap,
  householdName,
  globalSearch,
  onUpdateSpendingCap,
  onUpdateCategoryBudget,
  onAddExpense,
  onDeleteExpense,
  accounts,
  transactions,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAddTransaction,
  onDeleteTransaction,
}: FinancesHubViewProps) {
  const tabs: { id: FinancesSubTab; label: string; icon: typeof BarChart3 }[] = [
    { id: 'analytics', label: 'Analytics & Budgets', icon: BarChart3 },
    { id: 'ledger', label: 'Ledger Accounts', icon: BookOpen },
    { id: 'calculator', label: 'Calculator & Estimator', icon: Calculator },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
        <div
          role="tablist"
          aria-label="Finances & Budgets sections"
          className="flex flex-wrap items-center gap-1.5"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangeSubTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-900 text-white shadow-xs dark:bg-teal-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <span className="px-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {currency} · Unified Finance Hub
        </span>
      </div>

      {activeSubTab === 'analytics' && (
        <FinancesAnalyticsView
          bills={bills}
          expenses={expenses}
          categoryBudgets={categoryBudgets}
          categoryAlertThresholds={categoryAlertThresholds}
          currency={currency}
          colorMode={colorMode}
          monthlySpendingCap={monthlySpendingCap}
          householdName={householdName}
          globalSearch={globalSearch}
          onUpdateSpendingCap={onUpdateSpendingCap}
          onUpdateCategoryBudget={onUpdateCategoryBudget}
          onAddExpense={onAddExpense}
          onDeleteExpense={onDeleteExpense}
        />
      )}

      {activeSubTab === 'ledger' && (
        <LedgerAccountsView
          accounts={accounts}
          transactions={transactions}
          currency={currency}
          globalSearch={globalSearch}
          onAddAccount={onAddAccount}
          onUpdateAccount={onUpdateAccount}
          onDeleteAccount={onDeleteAccount}
          onAddTransaction={onAddTransaction}
          onDeleteTransaction={onDeleteTransaction}
        />
      )}

      {activeSubTab === 'calculator' && (
        <CalculatorView
          currency={currency}
          monthlySpendingCap={monthlySpendingCap}
        />
      )}
    </div>
  );
}
