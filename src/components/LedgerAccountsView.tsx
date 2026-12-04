import {
  ArrowLeftRight,
  BookOpenCheck,
  Pencil,
  Plus,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AccountType, CurrencyCode, LedgerAccount, LedgerTransaction } from '../types/hub';
import { ExportFormat, exportTableData } from '../utils/exportReport';
import { formatMoney, toLocalDateKey } from '../utils/storage';
import { ExportFormatButton } from './ExportFormatButton';

interface LedgerAccountsViewProps {
  accounts: LedgerAccount[];
  transactions: LedgerTransaction[];
  currency: CurrencyCode;
  globalSearch?: string;
  onAddAccount: (input: Omit<LedgerAccount, 'id'>) => void;
  onUpdateAccount: (id: string, patch: Partial<Omit<LedgerAccount, 'id'>>) => void;
  onDeleteAccount?: (id: string) => void;
  onAddTransaction: (input: Omit<LedgerTransaction, 'id'>) => void;
  onDeleteTransaction: (id: string) => void;
}

const ACCOUNT_TYPES: AccountType[] = ['Mobile Money', 'Bank Account', 'Cash Wallet', 'Savings'];

const ACCOUNT_TYPE_EMOJI: Record<AccountType, string> = {
  'Mobile Money': '📱',
  'Bank Account': '🏦',
  'Cash Wallet': '💵',
  Savings: '🐷',
};

export function LedgerAccountsView({
  accounts,
  transactions,
  currency,
  globalSearch = '',
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAddTransaction,
  onDeleteTransaction,
}: LedgerAccountsViewProps) {
  const todayStr = toLocalDateKey();

  const [selectedAccountId, setSelectedAccountId] = useState<string>('All');
  const [showNewAccountForm, setShowNewAccountForm] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Transfer funds state
  const [transferFromId, setTransferFromId] = useState(accounts[0]?.id ?? '');
  const [transferToId, setTransferToId] = useState(
    () => accounts.find((a) => a.id !== (accounts[0]?.id ?? ''))?.id ?? ''
  );
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDate, setTransferDate] = useState(todayStr);
  const [transferDesc, setTransferDesc] = useState('');
  const [transferRef, setTransferRef] = useState('');

  // Edit & Delete Account state
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccNumber, setEditAccNumber] = useState('');
  const [editAccType, setEditAccType] = useState<AccountType>('Mobile Money');
  const [editAccInst, setEditAccInst] = useState('');
  const [editAccBalance, setEditAccBalance] = useState('');
  const [editAccNotes, setEditAccNotes] = useState('');

  // New Account state
  const [accName, setAccName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accType, setAccType] = useState<AccountType>('Mobile Money');
  const [accInst, setAccInst] = useState('');
  const [accBalance, setAccBalance] = useState('');

  // New Transaction state
  const [txAccountId, setTxAccountId] = useState(accounts[0]?.id ?? '');
  const [txDate, setTxDate] = useState(todayStr);
  const [txType, setTxType] = useState<'Income' | 'Expense'>('Expense');
  const [txCat, setTxCat] = useState('Utilities');
  const [txDesc, setTxDesc] = useState('');
  const [txAmt, setTxAmt] = useState('');
  const [txRef, setTxRef] = useState('');

  useEffect(() => {
    if (accounts.length === 0) {
      if (txAccountId) setTxAccountId('');
      if (transferFromId) setTransferFromId('');
      if (transferToId) setTransferToId('');
      return;
    }
    if (!accounts.some((a) => a.id === txAccountId)) {
      setTxAccountId(accounts[0].id);
    }
    const nextFrom = accounts.some((a) => a.id === transferFromId)
      ? transferFromId
      : accounts[0].id;
    if (nextFrom !== transferFromId) {
      setTransferFromId(nextFrom);
    }
    if (!accounts.some((a) => a.id === transferToId) || transferToId === nextFrom) {
      setTransferToId(accounts.find((a) => a.id !== nextFrom)?.id ?? '');
    }
  }, [accounts, txAccountId, transferFromId, transferToId]);

  const accountBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const acc of accounts) {
      map.set(acc.id, acc.openingBalance);
    }
    for (const tx of transactions) {
      const current = map.get(tx.accountId) ?? 0;
      map.set(tx.accountId, tx.type === 'Income' ? current + tx.amount : current - tx.amount);
    }
    return map;
  }, [accounts, transactions]);

  const totalNetBalance = useMemo(() => {
    let total = 0;
    accountBalances.forEach((v) => {
      total += v;
    });
    return total;
  }, [accountBalances]);

  const filteredAccounts = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return accounts;
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(gq) ||
        (a.accountNumber ?? '').toLowerCase().includes(gq) ||
        a.institution.toLowerCase().includes(gq) ||
        a.type.toLowerCase().includes(gq) ||
        (a.notes ?? '').toLowerCase().includes(gq)
    );
  }, [accounts, globalSearch]);

  const filteredTransactions = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (selectedAccountId !== 'All' && t.accountId !== selectedAccountId) return false;
        if (gq) {
          const accName = accounts.find((a) => a.id === t.accountId)?.name ?? '';
          return (
            t.description.toLowerCase().includes(gq) ||
            t.category.toLowerCase().includes(gq) ||
            t.type.toLowerCase().includes(gq) ||
            accName.toLowerCase().includes(gq) ||
            (t.reference ?? '').toLowerCase().includes(gq)
          );
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, accounts, selectedAccountId, globalSearch]);

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    onAddAccount({
      name: accName.trim(),
      accountNumber: accNumber.trim() || undefined,
      type: accType,
      institution: accInst.trim() || accType,
      openingBalance: Number(accBalance) || 0,
    });
    setAccName('');
    setAccNumber('');
    setAccInst('');
    setAccBalance('');
    setShowNewAccountForm(false);
  };

  const handleStartEditAccount = (acc: LedgerAccount) => {
    setEditingAccountId(acc.id);
    setEditAccName(acc.name);
    setEditAccNumber(acc.accountNumber ?? '');
    setEditAccType(acc.type);
    setEditAccInst(acc.institution);
    setEditAccBalance(String(acc.openingBalance));
    setEditAccNotes(acc.notes ?? '');
    setShowNewAccountForm(false);
  };

  const handleSaveEditAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccountId || !editAccName.trim()) return;
    onUpdateAccount(editingAccountId, {
      name: editAccName.trim(),
      accountNumber: editAccNumber.trim() || undefined,
      type: editAccType,
      institution: editAccInst.trim() || editAccType,
      openingBalance: Number(editAccBalance) || 0,
      notes: editAccNotes.trim() || undefined,
    });
    setEditingAccountId(null);
  };

  const handleExecuteTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(transferAmount) || 0);
    if (!transferFromId || !transferToId || transferFromId === transferToId || amt <= 0) return;

    const fromAcc = accounts.find((a) => a.id === transferFromId);
    const toAcc = accounts.find((a) => a.id === transferToId);
    if (!fromAcc || !toAcc) return;

    const desc = transferDesc.trim() || `Fund transfer from ${fromAcc.name} to ${toAcc.name}`;
    const dt = transferDate || todayStr;

    // 1. Expense transaction on source account
    onAddTransaction({
      accountId: fromAcc.id,
      date: dt,
      type: 'Expense',
      category: 'Fund Transfer',
      description: `Transfer to ${toAcc.name}: ${desc}`,
      amount: amt,
      reference: transferRef.trim() || undefined,
    });

    // 2. Income transaction on destination account
    onAddTransaction({
      accountId: toAcc.id,
      date: dt,
      type: 'Income',
      category: 'Fund Transfer',
      description: `Transfer from ${fromAcc.name}: ${desc}`,
      amount: amt,
      reference: transferRef.trim() || undefined,
    });

    setTransferAmount('');
    setTransferDesc('');
    setTransferRef('');
    setShowTransferModal(false);
  };

  const handleCreateTx = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(txAmt) || 0);
    if (!txDesc.trim() || amt <= 0 || !txAccountId) return;
    onAddTransaction({
      accountId: txAccountId,
      date: txDate || todayStr,
      type: txType,
      category: txCat.trim() || 'General',
      description: txDesc.trim(),
      amount: amt,
      reference: txRef.trim() || undefined,
    });
    setTxDesc('');
    setTxAmt('');
    setTxRef('');
  };

  const handleExportLedger = (format: ExportFormat) => {
    const headers = ['Date', 'Account', 'Type', 'Category', 'Description', 'Amount', 'Reference'];
    const rows = filteredTransactions.map((t) => {
      const acc = accounts.find((a) => a.id === t.accountId)?.name ?? t.accountId;
      return [
        t.date,
        acc,
        t.type,
        t.category,
        t.description,
        format === 'pdf' ? formatMoney(t.amount, currency) : t.amount,
        t.reference ?? '',
      ];
    });
    exportTableData(format, {
      filenameBase: `home-hub-ledger-${todayStr}`,
      title: 'Household Ledger Transactions',
      subtitle: `${filteredTransactions.length} transaction${filteredTransactions.length === 1 ? '' : 's'} · Net Balance: ${formatMoney(totalNetBalance, currency)}`,
      headers,
      rows,
      orientation: 'landscape',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 dark:bg-teal-700 text-white shrink-0">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {accounts.length} Active Accounts · Total Net Balance:{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatMoney(totalNetBalance, currency)}
              </span>
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📒 Ledger Accounts &amp; Transfers
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowTransferModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/60 px-3.5 py-2 text-xs font-semibold text-teal-950 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Transfer Funds</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewAccountForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showNewAccountForm ? 'Cancel New Account' : 'Add Account'}</span>
          </button>
          <ExportFormatButton label="Export" onExport={handleExportLedger} />
        </div>
      </div>

      {/* Add Account Inline Panel */}
      {showNewAccountForm && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              ➕ Create Ledger Account
            </h2>
          </div>
          <form onSubmit={handleCreateAccount} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="text"
              required
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="Account Name (e.g. Family Savings)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
            <input
              type="text"
              value={accNumber}
              onChange={(e) => setAccNumber(e.target.value)}
              placeholder="Account Number (e.g. 077123)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
            <select
              value={accType}
              onChange={(e) => setAccType(e.target.value as AccountType)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={accInst}
              onChange={(e) => setAccInst(e.target.value)}
              placeholder="Institution / Provider"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
            <input
              type="number"
              step="any"
              value={accBalance}
              onChange={(e) => setAccBalance(e.target.value)}
              placeholder={`Opening Balance (${currency})`}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600"
            >
              Save Account
            </button>
          </form>
        </section>
      )}

      {/* Edit Account Inline Panel */}
      {editingAccountId && (
        <section className="rounded-xl border border-teal-800 dark:border-teal-600 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              ✏️ Edit Ledger Account
            </h2>
            <button
              type="button"
              onClick={() => setEditingAccountId(null)}
              aria-label="Cancel editing account"
              className="rounded-md p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSaveEditAccount} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label htmlFor="edit-acc-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Account Name
              </label>
              <input
                id="edit-acc-name"
                type="text"
                required
                value={editAccName}
                onChange={(e) => setEditAccName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="edit-acc-num" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Account Number
              </label>
              <input
                id="edit-acc-num"
                type="text"
                value={editAccNumber}
                onChange={(e) => setEditAccNumber(e.target.value)}
                placeholder="Account No."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="edit-acc-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Account Type
              </label>
              <select
                id="edit-acc-type"
                value={editAccType}
                onChange={(e) => setEditAccType(e.target.value as AccountType)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-acc-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Institution
              </label>
              <input
                id="edit-acc-inst"
                type="text"
                value={editAccInst}
                onChange={(e) => setEditAccInst(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="edit-acc-bal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Opening Balance ({currency})
              </label>
              <input
                id="edit-acc-bal"
                type="number"
                step="any"
                value={editAccBalance}
                onChange={(e) => setEditAccBalance(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-6 flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAccountId(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
              >
                Save Changes
              </button>
            </div>

            <div className="sm:col-span-2 lg:col-span-6">
              <label htmlFor="edit-acc-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notes (Optional)
              </label>
              <input
                id="edit-acc-notes"
                type="text"
                value={editAccNotes}
                onChange={(e) => setEditAccNotes(e.target.value)}
                placeholder="Account purpose or holder notes..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>
          </form>
        </section>
      )}

      {/* Accounts Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {filteredAccounts.map((acc) => {
          const bal = accountBalances.get(acc.id) ?? acc.openingBalance;
          const isSelected = selectedAccountId === acc.id;
          return (
            <div
              key={acc.id}
              className={`rounded-xl border p-5 transition-colors flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'border-teal-900 dark:border-teal-500 bg-teal-50/40 dark:bg-teal-950/40 ring-1 ring-teal-900 dark:ring-teal-500'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedAccountId(isSelected ? 'All' : acc.id)}
                  className="text-left min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-800 rounded"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {ACCOUNT_TYPE_EMOJI[acc.type]} {acc.type} · {acc.institution}
                  </p>
                  <p className="font-display mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {acc.name}
                  </p>
                  {acc.accountNumber && (
                    <p className="font-mono tabular-nums mt-0.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 truncate">
                      Acc #{acc.accountNumber}
                    </p>
                  )}
                  <p className="font-mono tabular-nums mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
                    {formatMoney(bal, currency)}
                  </p>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStartEditAccount(acc)}
                    aria-label={`Edit ${acc.name}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-teal-800 dark:hover:border-teal-500 hover:text-teal-900 dark:hover:text-teal-300 transition-colors shrink-0"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  {onDeleteAccount && (
                    confirmDeleteAccountId === acc.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteAccount(acc.id);
                            setConfirmDeleteAccountId(null);
                            if (selectedAccountId === acc.id) setSelectedAccountId('All');
                            if (editingAccountId === acc.id) setEditingAccountId(null);
                          }}
                          className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 transition-colors"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAccountId(null)}
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccountId(acc.id)}
                        aria-label={`Delete ${acc.name}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:hover:border-red-800 dark:hover:bg-red-950/60 dark:hover:text-red-400 transition-colors shrink-0"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )
                  )}
                </div>
              </div>
              {acc.notes && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{acc.notes}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Record Transaction Form */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            💳 Record Ledger Entry
          </h2>
        </div>
        <form onSubmit={handleCreateTx} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <div className="lg:col-span-2">
            <label htmlFor="tx-acc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Account
            </label>
            <select
              id="tx-acc"
              value={txAccountId}
              onChange={(e) => setTxAccountId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} {a.accountNumber ? `(#${a.accountNumber})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Date
            </label>
            <input
              id="tx-date"
              type="date"
              required
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tx-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Type
            </label>
            <select
              id="tx-type"
              value={txType}
              onChange={(e) => setTxType(e.target.value as 'Income' | 'Expense')}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="Expense">Expense</option>
              <option value="Income">Income</option>
            </select>
          </div>

          <div>
            <label htmlFor="tx-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Category
            </label>
            <input
              id="tx-cat"
              type="text"
              required
              value={txCat}
              onChange={(e) => setTxCat(e.target.value)}
              placeholder="e.g. Utilities"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tx-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Amount ({currency})
            </label>
            <input
              id="tx-amt"
              type="number"
              required
              min="0"
              step="any"
              value={txAmt}
              onChange={(e) => setTxAmt(e.target.value)}
              placeholder="0.00"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Description
              </label>
              <input
                id="tx-desc"
                type="text"
                required
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="Transaction purpose..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="tx-ref" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reference / Receipt No. (Optional)
                </label>
                <input
                  id="tx-ref"
                  type="text"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="Ref #..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
              >
                Record Entry
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Transactions Ledger Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-col gap-2 border-b border-slate-200 dark:border-slate-800 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Transactions Ledger {selectedAccountId !== 'All' ? '(Filtered by Account)' : ''}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing {filteredTransactions.length} transaction{filteredTransactions.length === 1 ? '' : 's'}
            </p>
          </div>

          {selectedAccountId !== 'All' && (
            <button
              type="button"
              onClick={() => setSelectedAccountId('All')}
              className="self-start sm:self-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Show All Accounts
            </button>
          )}
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No ledger transactions found matching your criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-4">Date</th>
                  <th className="py-3 px-4">Account</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 pl-4 pr-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTransactions.map((tx) => {
                  const acc = accounts.find((a) => a.id === tx.accountId);
                  const isIncome = tx.type === 'Income';
                  return (
                    <tr
                      key={tx.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3.5 pl-6 pr-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {acc?.name ?? tx.accountId} {acc?.accountNumber ? `(#${acc.accountNumber})` : ''}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            isIncome
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {tx.type}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-800 dark:text-slate-200">
                        {tx.description}
                        {tx.reference && (
                          <span className="block font-mono tabular-nums text-[10px] text-slate-400">
                            Ref: {tx.reference}
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums text-xs font-bold whitespace-nowrap ${
                          isIncome
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isIncome ? '+' : '-'}{formatMoney(tx.amount, currency)}
                      </td>
                      <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          aria-label={`Delete transaction ${tx.description}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Transfer Funds Modal */}
      {showTransferModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Transfer Funds Between Ledger Accounts"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-teal-800 dark:text-teal-400" />
                <span>Transfer Funds Between Accounts</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                aria-label="Close transfer modal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleExecuteTransfer} className="space-y-3">
              {accounts.length < 2 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  Add at least two ledger accounts to transfer funds between accounts.
                </p>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    From Account (Source)
                  </label>
                  {transferFromId && (
                    <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Available: {formatMoney(accountBalances.get(transferFromId) ?? 0, currency)}
                    </span>
                  )}
                </div>
                <select
                  required
                  value={transferFromId}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setTransferFromId(nextFrom);
                    if (nextFrom === transferToId) {
                      setTransferToId(accounts.find((a) => a.id !== nextFrom)?.id ?? '');
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                >
                  <option value="">Select source account...</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.accountNumber ? `(#${a.accountNumber})` : ''} ({formatMoney(accountBalances.get(a.id) ?? a.openingBalance, currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={!transferFromId || !transferToId}
                  onClick={() => {
                    setTransferFromId(transferToId);
                    setTransferToId(transferFromId);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors"
                >
                  <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                  <span>Swap Accounts</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  To Account (Destination)
                </label>
                <select
                  required
                  value={transferToId}
                  onChange={(e) => setTransferToId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                >
                  <option value="">Select destination account...</option>
                  {accounts
                    .filter((a) => a.id !== transferFromId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} {a.accountNumber ? `(#${a.accountNumber})` : ''} ({formatMoney(accountBalances.get(a.id) ?? a.openingBalance, currency)})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="0.00"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                  />
                </div>
              </div>

              {transferFromId &&
                Number(transferAmount) > (accountBalances.get(transferFromId) ?? 0) && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                    Note: Transfer amount exceeds current source account balance (
                    <span className="font-mono tabular-nums">
                      {formatMoney(accountBalances.get(transferFromId) ?? 0, currency)}
                    </span>
                    ).
                  </p>
                )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description / Purpose
                </label>
                <input
                  type="text"
                  value={transferDesc}
                  onChange={(e) => setTransferDesc(e.target.value)}
                  placeholder="e.g. Bank to mobile money float top-up"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reference / Receipt No. (Optional)
                </label>
                <input
                  type="text"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="e.g. TXN-88421"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    accounts.length < 2 ||
                    !transferFromId ||
                    !transferToId ||
                    transferFromId === transferToId
                  }
                  className="rounded-lg bg-teal-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Execute Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
