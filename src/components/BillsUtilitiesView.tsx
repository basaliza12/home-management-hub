import {
  AlertTriangle,
  BarChart3,
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  Minus,
  Paperclip,
  Plus,
  Receipt,
  RefreshCw,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BILL_CATEGORIES } from '../data/householdCatalog';
import { isSystemAdminMember } from '../utils/auth';
import {
  BillCategory,
  BillEntry,
  CurrencyCode,
  ExpenseEntry,
  FamilyMember,
  ProofAttachment,
  RecurrenceFrequency,
  RecurringBillRule,
} from '../types/hub';
import { ExportFormat, exportTableData } from '../utils/exportReport';
import {
  formatMoney,
  readFileAsProofAttachment,
  suggestBillCategory,
} from '../utils/storage';
import { ExportFormatButton } from './ExportFormatButton';
import { ProofViewerModal } from './ProofViewerModal';

interface BillsUtilitiesViewProps {
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  recurringRules: RecurringBillRule[];
  familyMembers: FamilyMember[];
  activeMember?: FamilyMember;
  currency: CurrencyCode;
  monthlySpendingCap: number;
  lastCycleSyncAt?: string;
  globalSearch?: string;
  onUpdateSpendingCap: (cap: number) => void;
  onAddBill: (input: Omit<BillEntry, 'id' | 'createdAt'>) => void;
  onUpdateBill: (id: string, patch: Partial<BillEntry>) => void;
  onCloseOutBill: (billId: string) => void;
  onAttachBillProof: (billId: string, proof: ProofAttachment) => void;
  onRemoveBillProof: (billId: string, proofId: string) => void;
  onDeleteBill: (id: string) => void;
  onDeleteMultipleBills?: (ids: string[]) => void;
  onAddRecurringRule: (input: Omit<RecurringBillRule, 'id' | 'createdAt'>) => void;
  onToggleRecurringAuto?: (id: string) => void;
  onDeleteRecurringRule?: (id: string) => void;
  onForceTriggerCycles?: (ruleId?: string) => string;
}

type WorkspaceTab = 'ledger' | 'calendar' | 'variance' | 'breakdown';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const BILL_CATEGORY_EMOJI: Record<BillCategory, string> = {
  'Electricity(UEDCL)': '⚡',
  'Water(NWSC)': '💧',
  Rent: '🏠',
  'Garbage Collection': '🗑️',
  'Home Internet': '📶',
  'Television Subscription': '📺',
  Security: '🛡️',
  'School fees': '🎓',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function BillsUtilitiesView({
  bills,
  expenses,
  recurringRules,
  familyMembers,
  activeMember,
  currency,
  monthlySpendingCap,
  lastCycleSyncAt,
  globalSearch = '',
  onUpdateSpendingCap,
  onAddBill,
  onUpdateBill,
  onCloseOutBill,
  onAttachBillProof,
  onRemoveBillProof,
  onDeleteBill,
  onDeleteMultipleBills,
  onAddRecurringRule,
  onToggleRecurringAuto,
  onDeleteRecurringRule,
  onForceTriggerCycles,
}: BillsUtilitiesViewProps) {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

  // Workspace view, modals & calendar state
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('ledger');
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [categoryFilter, setCategoryFilter] = useState<BillCategory | 'All'>('All');
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [isAddBillModalOpen, setIsAddBillModalOpen] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [rulesNotice, setRulesNotice] = useState<string | null>(null);

  // Selected bill for payment editor + Proof Viewer Modal
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [viewingProof, setViewingProof] = useState<{
    proof: ProofAttachment;
    label: string;
  } | null>(null);

  const requestorOptions = useMemo(
    () => familyMembers.filter((m) => !isSystemAdminMember(m)),
    [familyMembers]
  );

  // Schedule Bill / Recurring Rule form
  const [entryMode, setEntryMode] = useState<'one-time' | 'recurring'>('one-time');
  const [formCategory, setFormCategory] = useState<BillCategory>('Electricity(UEDCL)');
  const [categoryManuallySet, setCategoryManuallySet] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDueDate, setFormDueDate] = useState(todayStr);
  const [formAmount, setFormAmount] = useState('');
  const [formFrequency, setFormFrequency] = useState<RecurrenceFrequency>('Monthly');
  const [formDueDay, setFormDueDay] = useState(String(now.getDate()));
  const [formProvider, setFormProvider] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formRequestedBy, setFormRequestedBy] = useState(
    (activeMember && activeMember.role !== 'System Administrator'
      ? activeMember.name
      : requestorOptions[0]?.name) ?? 'Head of Household'
  );
  const [formFeedback, setFormFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (activeMember?.name && activeMember.role !== 'System Administrator') {
      setFormRequestedBy(activeMember.name);
    } else if (requestorOptions[0]?.name) {
      setFormRequestedBy((prev) => prev || requestorOptions[0].name);
    }
  }, [activeMember?.id, activeMember?.name, activeMember?.role, requestorOptions]);

  const categorySuggestion = useMemo(
    () => suggestBillCategory(formTitle, recurringRules, bills),
    [formTitle, recurringRules, bills]
  );

  useEffect(() => {
    if (!categoryManuallySet && categorySuggestion) {
      setFormCategory(categorySuggestion.category);
    }
  }, [categoryManuallySet, categorySuggestion]);

  // Spending Cap local input state
  const [capInput, setCapInput] = useState(String(monthlySpendingCap));
  const [capSavedMsg, setCapSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setCapInput(String(monthlySpendingCap));
  }, [monthlySpendingCap]);

  const monthKey = `${calYear}-${pad2(calMonth + 1)}`;
  const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const prevMonthDate = new Date(calYear, calMonth - 1, 1);
  const prevMonthKey = `${prevMonthDate.getFullYear()}-${pad2(prevMonthDate.getMonth() + 1)}`;
  const prevMonthLabel = prevMonthDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    setCalYear(now.getFullYear());
    setCalMonth(now.getMonth());
  };

  const handleUploadBillProof = async (billId: string, file?: File) => {
    if (!file) return;
    setProofError(null);
    try {
      const attachment = await readFileAsProofAttachment(
        file,
        activeMember?.name ?? 'Household Member'
      );
      onAttachBillProof(billId, attachment);
      setFormFeedback(`Attached proof "${file.name}".`);
      setTimeout(() => setFormFeedback(null), 3000);
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Unable to attach proof file.');
      setTimeout(() => setProofError(null), 4000);
    }
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Math.max(0, Number(formAmount) || 0);
    const resolvedTitle = formTitle.trim() || `${formCategory} Bill`;
    const requester = formRequestedBy.trim() || activeMember?.name || 'Head of Household';

    if (entryMode === 'one-time') {
      onAddBill({
        category: formCategory,
        title: resolvedTitle,
        dueDate: formDueDate || todayStr,
        amountDue: numericAmount,
        amountPaid: 0,
        status: 'Pending',
        requestedBy: requester,
        notes: formNotes.trim() || undefined,
      });
      setFormFeedback(`Scheduled "${resolvedTitle}" for ${formDueDate}.`);
    } else {
      const safeDay = Math.min(31, Math.max(1, Number(formDueDay) || 1));
      onAddRecurringRule({
        category: formCategory,
        title: resolvedTitle,
        amount: numericAmount,
        frequency: formFrequency,
        dueDay: safeDay,
        autoGenerate: true,
        providerAccount: formProvider.trim() || undefined,
        requestedBy: requester,
      });
      setFormFeedback(`Added recurring rule "${resolvedTitle}" (${formFrequency}).`);
    }

    setFormTitle('');
    setFormAmount('');
    setFormProvider('');
    setFormNotes('');
    setCategoryManuallySet(false);
    setIsAddBillModalOpen(false);
    setTimeout(() => setFormFeedback(null), 3500);
  };

  // Filtered bills for selected month (Category + Global Search filters)
  const monthBills = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return bills
      .filter((b) => {
        if (!b.dueDate.startsWith(monthKey)) return false;
        if (categoryFilter !== 'All' && b.category !== categoryFilter) return false;
        if (gq) {
          const matchesBill =
            b.title.toLowerCase().includes(gq) ||
            b.category.toLowerCase().includes(gq) ||
            b.dueDate.toLowerCase().includes(gq) ||
            b.status.toLowerCase().includes(gq) ||
            (b.requestedBy ?? '').toLowerCase().includes(gq) ||
            (b.reference ?? '').toLowerCase().includes(gq) ||
            (b.notes ?? '').toLowerCase().includes(gq);
          if (!matchesBill) return false;
        }
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [bills, monthKey, categoryFilter, globalSearch]);

  const toggleSelectAllBills = () => {
    if (selectedBillIds.length === monthBills.length) {
      setSelectedBillIds([]);
    } else {
      setSelectedBillIds(monthBills.map((b) => b.id));
    }
  };

  const toggleSelectOneBill = (id: string) => {
    setSelectedBillIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDeleteBills = () => {
    if (selectedBillIds.length === 0) return;
    if (onDeleteMultipleBills) {
      onDeleteMultipleBills(selectedBillIds);
    } else {
      selectedBillIds.forEach((id) => onDeleteBill(id));
    }
    setSelectedBillIds([]);
    setConfirmBulkDelete(false);
  };

  const handleBulkMarkBillsPaid = () => {
    if (selectedBillIds.length === 0) return;
    selectedBillIds.forEach((id) => {
      const target = bills.find((b) => b.id === id);
      if (target && target.status !== 'Paid') {
        onUpdateBill(id, {
          amountPaid: target.amountDue,
          status: 'Paid',
        });
      }
    });
    setSelectedBillIds([]);
  };

  const selectedBillsTotalAmount = useMemo(() => {
    return selectedBillIds.reduce((sum, id) => {
      const b = bills.find((item) => item.id === id);
      if (!b) return sum;
      const remaining = Math.max(0, b.amountDue - b.amountPaid);
      return sum + (b.status === 'Paid' ? 0 : remaining > 0 ? remaining : b.amountDue);
    }, 0);
  }, [selectedBillIds, bills]);

  // All bills in selected month (unfiltered by category dropdown) for Monthly Payment Summary
  const allMonthBills = useMemo(() => {
    return bills.filter((b) => b.dueDate.startsWith(monthKey));
  }, [bills, monthKey]);

  const billsByDate = useMemo(() => {
    const map = new Map<string, BillEntry[]>();
    for (const bill of monthBills) {
      const list = map.get(bill.dueDate) ?? [];
      list.push(bill);
      map.set(bill.dueDate, list);
    }
    return map;
  }, [monthBills]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { day: number | null; dateStr: string | null }[] = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        dateStr: `${calYear}-${pad2(calMonth + 1)}-${pad2(d)}`,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, dateStr: null });
    }
    return cells;
  }, [calYear, calMonth]);

  // Monthly Payment Summary across ALL 8 categories
  const monthlySummary = useMemo(() => {
    const categoryRows = BILL_CATEGORIES.map((category) => {
      const catBills = allMonthBills.filter((b) => b.category === category);
      const due = catBills.reduce((s, b) => s + b.amountDue, 0);
      const paid = catBills.reduce((s, b) => s + b.amountPaid, 0);
      const remaining = Math.max(0, due - paid);
      return {
        category,
        billCount: catBills.length,
        due,
        paid,
        remaining,
      };
    });

    const totalDue = categoryRows.reduce((s, r) => s + r.due, 0);
    const totalPaid = categoryRows.reduce((s, r) => s + r.paid, 0);
    const totalRemaining = Math.max(0, totalDue - totalPaid);
    const completionPct =
      totalDue > 0 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : 0;

    return {
      categoryRows,
      totalDue,
      totalPaid,
      totalRemaining,
      completionPct,
    };
  }, [allMonthBills]);

  // Previous Month Comparison across the last two months
  const previousMonthComparison = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    const prevMonthBills = bills.filter(
      (b) => b.dueDate.startsWith(prevMonthKey) && Boolean(b.recurringRuleId)
    );
    const currRecurringBills = allMonthBills.filter((b) => Boolean(b.recurringRuleId));

    const rows = recurringRules
      .filter(
        (rule) =>
          !gq ||
          rule.title.toLowerCase().includes(gq) ||
          rule.category.toLowerCase().includes(gq) ||
          (rule.providerAccount ?? '').toLowerCase().includes(gq)
      )
      .map((rule) => {
        const prevAmt = prevMonthBills
          .filter((b) => b.recurringRuleId === rule.id)
          .reduce((s, b) => s + b.amountDue, 0);
        const currAmt = currRecurringBills
          .filter((b) => b.recurringRuleId === rule.id)
          .reduce((s, b) => s + b.amountDue, 0);
        const diff = currAmt - prevAmt;
        const pctChange =
          prevAmt > 0 ? Math.round((diff / prevAmt) * 1000) / 10 : currAmt > 0 ? 100 : 0;

        return {
          ruleId: rule.id,
          category: rule.category,
          title: rule.title,
          prevAmt,
          currAmt,
          diff,
          pctChange,
        };
      });

    const totalPrev = rows.reduce((s, r) => s + r.prevAmt, 0);
    const totalCurr = rows.reduce((s, r) => s + r.currAmt, 0);
    const totalDiff = totalCurr - totalPrev;
    const totalPct =
      totalPrev > 0 ? Math.round((totalDiff / totalPrev) * 1000) / 10 : 0;

    return {
      rows,
      totalPrev,
      totalCurr,
      totalDiff,
      totalPct,
    };
  }, [bills, allMonthBills, prevMonthKey, recurringRules, globalSearch]);

  // Projected total monthly spend
  const projectedMonthAnalytics = useMemo(() => {
    const currentMonthKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    const monthExpenses = expenses.filter((e) => e.date.startsWith(monthKey));
    const expensesToDate = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
    const billsCommitment = Math.max(monthlySummary.totalDue, monthlySummary.totalPaid);

    let projectedVariableRemaining = 0;
    if (monthKey === currentMonthKey) {
      const dayOfMonth = now.getDate();
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const remainingDays = Math.max(0, daysInMonth - dayOfMonth);
      const dailyRate = dayOfMonth > 0 ? expensesToDate / dayOfMonth : 0;
      projectedVariableRemaining = Math.round(dailyRate * remainingDays);
    }

    const totalProjected = billsCommitment + expensesToDate + projectedVariableRemaining;
    const exceedsCap = monthlySpendingCap > 0 && totalProjected > monthlySpendingCap;
    const overBy = monthlySpendingCap > 0 ? Math.max(0, totalProjected - monthlySpendingCap) : 0;

    return {
      totalProjected,
      exceedsCap,
      overBy,
    };
  }, [expenses, monthKey, monthlySummary.totalDue, monthlySummary.totalPaid, monthlySpendingCap]);

  const summaryAnimationKey = `${monthKey}-${monthlySummary.totalDue}-${monthlySummary.totalPaid}-${monthlySummary.totalRemaining}-${allMonthBills.length}`;

  const handleSaveCap = (e: React.FormEvent) => {
    e.preventDefault();
    const numericCap = Math.max(0, Number(capInput) || 0);
    onUpdateSpendingCap(numericCap);
    setCapSavedMsg('Saved');
    setTimeout(() => setCapSavedMsg(null), 2500);
  };

  const selectedBill = useMemo(
    () => bills.find((b) => b.id === selectedBillId) ?? null,
    [bills, selectedBillId]
  );

  const handleExportMonthBills = (format: ExportFormat) => {
    const headers = [
      'Category',
      'Title',
      'Requested By',
      'Due Date',
      'Amount Due',
      'Amount Paid',
      'Remaining',
      'Status',
      'Closed Out',
      'Closed By',
      'Proofs',
      'Paid Date',
      'Reference',
    ];
    const rows = allMonthBills.map((b) => {
      const remaining = Math.max(0, b.amountDue - b.amountPaid);
      return [
        b.category,
        b.title,
        b.requestedBy ?? 'Head of Household',
        b.dueDate,
        format === 'pdf' ? formatMoney(b.amountDue, currency) : b.amountDue,
        format === 'pdf' ? formatMoney(b.amountPaid, currency) : b.amountPaid,
        format === 'pdf' ? formatMoney(remaining, currency) : remaining,
        b.status,
        b.closedOut ? 'Yes' : 'No',
        b.closedBy ?? '',
        (b.proofs ?? []).length,
        b.paidDate ?? '',
        b.reference ?? '',
      ];
    });
    exportTableData(format, {
      filenameBase: `home-hub-bills-${monthKey}`,
      title: `Bills & Utilities - ${monthLabel}`,
      subtitle: `${allMonthBills.length} bills · Currency: ${currency}`,
      headers,
      rows,
      orientation: 'landscape',
    });
  };

  const handleExportMonthlySummary = (format: ExportFormat) => {
    const headers = [
      'Month',
      'Category',
      'Bills',
      'Amount Due',
      'Amount Paid',
      'Remaining Balance',
      'Status',
      'Currency',
    ];
    const rows = monthlySummary.categoryRows.map((row) => {
      const statusLabel =
        row.billCount === 0
          ? 'No Bills'
          : row.remaining === 0
          ? 'Settled'
          : row.paid > 0
          ? 'Partial'
          : 'Unpaid';
      return [
        monthLabel,
        row.category,
        row.billCount,
        format === 'pdf' ? formatMoney(row.due, currency) : row.due,
        format === 'pdf' ? formatMoney(row.paid, currency) : row.paid,
        format === 'pdf' ? formatMoney(row.remaining, currency) : row.remaining,
        statusLabel,
        currency,
      ];
    });

    const totalRow = [
      monthLabel,
      'Total Across All Categories',
      allMonthBills.length,
      format === 'pdf' ? formatMoney(monthlySummary.totalDue, currency) : monthlySummary.totalDue,
      format === 'pdf' ? formatMoney(monthlySummary.totalPaid, currency) : monthlySummary.totalPaid,
      format === 'pdf'
        ? formatMoney(monthlySummary.totalRemaining, currency)
        : monthlySummary.totalRemaining,
      `${monthlySummary.completionPct}% Paid`,
      currency,
    ];

    exportTableData(format, {
      filenameBase: `home-hub-monthly-payment-summary-${monthKey}`,
      title: `Monthly Payment Summary - ${monthLabel}`,
      subtitle: `${monthlySummary.completionPct}% paid across ${allMonthBills.length} bills · Currency: ${currency}`,
      headers,
      rows: [...rows, totalRow],
      orientation: 'landscape',
    });
  };

  const overdueCount = useMemo(
    () => monthBills.filter((b) => b.status !== 'Paid' && b.dueDate < todayStr).length,
    [monthBills, todayStr]
  );

  return (
    <div className="space-y-6">
      {/* Top Header & Global Month / Filter Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{monthLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{BILL_CATEGORIES.length} utility categories</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {allMonthBills.length} bill{allMonthBills.length === 1 ? '' : 's'}
            </span>
            {overdueCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-red-700 dark:text-red-400">
                  {overdueCount} overdue
                </span>
              </>
            )}
          </div>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Bills &amp; Utilities
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month Stepper */}
          <div className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-teal-900 dark:hover:text-teal-400 whitespace-nowrap"
            >
              {monthLabel}
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Category Filter */}
          <div>
            <label htmlFor="bills-cat-filter" className="sr-only">
              Filter bills by category
            </label>
            <select
              id="bills-cat-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as BillCategory | 'All')}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="All">All Categories</option>
              {BILL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {BILL_CATEGORY_EMOJI[cat]} {cat}
                </option>
              ))}
            </select>
          </div>

          <ExportFormatButton label="Month" onExport={handleExportMonthBills} />

          <button
            type="button"
            onClick={() => setIsRulesModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5 text-teal-800 dark:text-teal-400" aria-hidden="true" />
            <span>Recurring ({recurringRules.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddBillModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Bill</span>
          </button>
        </div>
      </div>

      {formFeedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300"
        >
          <span>{formFeedback}</span>
          <button
            type="button"
            onClick={() => setFormFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {proofError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-4 py-2.5 text-xs font-medium text-red-800 dark:text-red-300"
        >
          {proofError}
        </div>
      )}

      {/* Streamlined Monthly Overview & Inline Spending Cap */}
      <section
        aria-label="Monthly Financial Overview and Spending Cap"
        className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      >
        <div
          key={summaryAnimationKey}
          className="animate-value-fade grid grid-cols-1 divide-y divide-slate-200 dark:divide-slate-800 sm:grid-cols-3 sm:divide-y-0 sm:divide-x"
        >
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Due ({monthLabel})
            </p>
            <p className="font-mono tabular-nums mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {formatMoney(monthlySummary.totalDue, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Across {allMonthBills.length} bill{allMonthBills.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Settled
            </p>
            <p className="font-mono tabular-nums mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {formatMoney(monthlySummary.totalPaid, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {monthlySummary.completionPct}% paid
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Remaining Balance
            </p>
            <p
              className={`font-mono tabular-nums mt-1 text-2xl font-bold ${
                monthlySummary.totalRemaining > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatMoney(monthlySummary.totalRemaining, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Projected: {formatMoney(projectedMonthAnalytics.totalProjected, currency)}
            </p>
          </div>
        </div>

        {/* Integrated Settlement Progress Line */}
        <div
          role="progressbar"
          aria-valuenow={monthlySummary.completionPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Monthly bill payment progress"
          className="h-1.5 w-full bg-slate-100 dark:bg-slate-800"
        >
          <div
            className="h-full bg-teal-900 dark:bg-teal-500 transition-all duration-300"
            style={{ width: `${monthlySummary.completionPct}%` }}
          />
        </div>

        {/* Compact Inline Monthly Spending Cap Bar */}
        <div className="flex flex-col gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Target className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <label htmlFor="bills-spending-cap" className="font-medium">
              Monthly Spending Cap ({currency}):
            </label>
            {capSavedMsg && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {capSavedMsg}
              </span>
            )}
          </div>
          <form onSubmit={handleSaveCap} className="flex items-center gap-2">
            <input
              id="bills-spending-cap"
              type="number"
              min="0"
              step="any"
              value={capInput}
              onChange={(e) => setCapInput(e.target.value)}
              className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-900 dark:bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0"
            >
              Set Cap
            </button>
          </form>
        </div>

        {projectedMonthAnalytics.exceedsCap && (
          <div
            role="alert"
            className="flex flex-col gap-2 border-t border-red-200 dark:border-red-900/70 bg-red-50/90 dark:bg-red-950/50 px-5 py-2.5 text-xs text-red-900 dark:text-red-200 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
              <p>
                <strong className="font-semibold">Cap Alert:</strong> Projected monthly spend (
                <span className="font-mono tabular-nums">
                  {formatMoney(projectedMonthAnalytics.totalProjected, currency)}
                </span>
                ) exceeds your {formatMoney(monthlySpendingCap, currency)} ceiling.
              </p>
            </div>
            <span className="font-mono tabular-nums font-bold text-red-800 dark:text-red-300 shrink-0">
              +{formatMoney(projectedMonthAnalytics.overBy, currency)} over cap
            </span>
          </div>
        )}
      </section>

      {/* Main Full-Width Tabbed Bills Workspace */}
      <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Workspace Mode Header */}
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Bills workspace views"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'ledger'}
              onClick={() => setWorkspaceTab('ledger')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                workspaceTab === 'ledger'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bills Ledger ({monthBills.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'calendar'}
              onClick={() => setWorkspaceTab('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                workspaceTab === 'calendar'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Due-Date Calendar</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'variance'}
              onClick={() => setWorkspaceTab('variance')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                workspaceTab === 'variance'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Month Variance</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'breakdown'}
              onClick={() => setWorkspaceTab('breakdown')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                workspaceTab === 'breakdown'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Category Breakdown</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {workspaceTab === 'breakdown' && (
              <ExportFormatButton label="Summary" compact onExport={handleExportMonthlySummary} />
            )}
            {workspaceTab === 'ledger' && (
              <button
                type="button"
                onClick={() => {
                  setBulkMode(!bulkMode);
                  if (bulkMode) {
                    setSelectedBillIds([]);
                    setConfirmBulkDelete(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  bulkMode
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{bulkMode ? 'Cancel Bulk' : 'Bulk Select'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Selected Bill Payment & Proof Editor */}
        {selectedBill && (
          <BillPaymentEditor
            bill={selectedBill}
            activeMember={activeMember}
            currency={currency}
            todayStr={todayStr}
            onClose={() => setSelectedBillId(null)}
            onUpdate={(patch) => onUpdateBill(selectedBill.id, patch)}
            onCloseOut={() => onCloseOutBill(selectedBill.id)}
            onAttachProof={(file) => void handleUploadBillProof(selectedBill.id, file)}
            onRemoveProof={(proofId) => onRemoveBillProof(selectedBill.id, proofId)}
            onViewProof={(proof) =>
              setViewingProof({
                proof,
                label: `${selectedBill.title} (${selectedBill.category})`,
              })
            }
            onDelete={() => {
              onDeleteBill(selectedBill.id);
              setSelectedBillId(null);
            }}
          />
        )}

        {/* TAB 1: BILLS LEDGER */}
        {workspaceTab === 'ledger' && (
          <div>
            {bulkMode && (
              <div className="flex flex-col gap-2.5 border-b border-teal-200 dark:border-teal-900/60 bg-teal-50/80 dark:bg-teal-950/40 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleSelectAllBills}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {selectedBillIds.length === monthBills.length && monthBills.length > 0
                      ? 'Deselect All'
                      : `Select All (${monthBills.length})`}
                  </button>
                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {selectedBillIds.length} item{selectedBillIds.length === 1 ? '' : 's'} selected
                  </span>
                  {selectedBillIds.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-teal-100 dark:bg-teal-900/60 px-2.5 py-1 font-mono tabular-nums text-xs font-bold text-teal-900 dark:text-teal-200">
                      Total Payment Amount: {formatMoney(selectedBillsTotalAmount, currency)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedBillIds.length === 0}
                    onClick={handleBulkMarkBillsPaid}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Mark {selectedBillIds.length} as Paid ({formatMoney(selectedBillsTotalAmount, currency)})
                    </span>
                  </button>
                  {confirmBulkDelete ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1">
                      <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-200">
                        Delete {selectedBillIds.length}?
                      </span>
                      <button
                        type="button"
                        onClick={handleConfirmBulkDeleteBills}
                        className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-800"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDelete(false)}
                        className="rounded px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={selectedBillIds.length === 0}
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete Selected</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {monthBills.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No bills scheduled for {monthLabel}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Click Add Bill to schedule an entry or adjust your category filter.
                </p>
                <button
                  type="button"
                  onClick={() => setIsAddBillModalOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Bill</span>
                </button>
              </div>
            ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {bulkMode && (
                            <th className="w-10 py-3 pl-5 pr-2">
                              <input
                                type="checkbox"
                                aria-label="Select all bills"
                                checked={
                                  monthBills.length > 0 &&
                                  selectedBillIds.length === monthBills.length
                                }
                                onChange={toggleSelectAllBills}
                                className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                              />
                            </th>
                          )}
                          <th className={`py-3 pr-4 ${bulkMode ? '' : 'pl-5'}`}>Due Date</th>
                          <th className="py-3 px-4">Bill &amp; Requestor</th>
                          <th className="py-3 px-4 text-right">Due</th>
                          <th className="py-3 px-4 text-right">Paid</th>
                          <th className="py-3 px-4">Proof</th>
                          <th className="py-3 px-4">Close-Out</th>
                          <th className="py-3 pl-4 pr-5 text-right">Manage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {monthBills.map((bill) => {
                          const requestorName = bill.requestedBy ?? 'Head of Household';
                          const isRequestor =
                            (activeMember?.name ?? '').trim().toLowerCase() ===
                            requestorName.trim().toLowerCase();
                          const proofs = bill.proofs ?? [];
                          const hasProof = proofs.length > 0;
                          const isPaid = bill.status === 'Paid';
                          const isOverdue = !isPaid && bill.dueDate < todayStr;

                          return (
                            <tr
                              key={bill.id}
                              className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                                bulkMode && selectedBillIds.includes(bill.id)
                                  ? 'bg-teal-50/50 dark:bg-teal-950/20'
                                  : selectedBillId === bill.id
                                  ? 'bg-teal-50/40 dark:bg-teal-950/25'
                                  : ''
                              }`}
                            >
                              {bulkMode && (
                                <td className="py-3 pl-5 pr-2">
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${bill.title}`}
                                    checked={selectedBillIds.includes(bill.id)}
                                    onChange={() => toggleSelectOneBill(bill.id)}
                                    className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                                  />
                                </td>
                              )}
                              <td
                                className={`py-3 pr-4 font-mono tabular-nums text-xs whitespace-nowrap ${
                                  bulkMode ? '' : 'pl-5'
                                } ${
                                  isOverdue
                                    ? 'font-semibold text-red-700 dark:text-red-400'
                                    : 'text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {bill.dueDate}
                              </td>
                              <td className="py-3 px-4">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {BILL_CATEGORY_EMOJI[bill.category]} {bill.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {bill.category} · {requestorName}
                                </p>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatMoney(bill.amountDue, currency)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                {formatMoney(bill.amountPaid, currency)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {proofs.map((proof) => (
                                    <div
                                      key={proof.id}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewingProof({
                                            proof,
                                            label: `${bill.title} (${bill.category})`,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 hover:text-teal-900 dark:hover:text-teal-300"
                                        title={`View ${proof.fileName}`}
                                      >
                                        <Eye className="h-3 w-3 text-teal-800 dark:text-teal-400" aria-hidden="true" />
                                        <span className="max-w-[80px] truncate">{proof.fileName}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onRemoveBillProof(bill.id, proof.id)}
                                        aria-label={`Remove proof ${proof.fileName}`}
                                        className="rounded p-0.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                                      >
                                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  ))}

                                  <label
                                    title="Attach receipt photo or PDF proof of payment"
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                                  >
                                    <Paperclip className="h-3 w-3 text-teal-800 dark:text-teal-400" aria-hidden="true" />
                                    <span>{proofs.length > 0 ? '+ Proof' : 'Attach'}</span>
                                    <input
                                      type="file"
                                      accept="image/*,.pdf"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        void handleUploadBillProof(bill.id, file);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {!isPaid ? (
                                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                    {isOverdue ? 'Overdue' : 'Awaiting Payment'}
                                  </span>
                                ) : bill.closedOut ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                    <Lock className="h-3 w-3" aria-hidden="true" />
                                    Closed by {bill.closedBy ?? requestorName}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!isRequestor || !hasProof}
                                    onClick={() => onCloseOutBill(bill.id)}
                                    title={
                                      !isRequestor
                                        ? `Only the requestor (${requestorName}) can close out this paid bill`
                                        : !hasProof
                                        ? 'Attach proof of payment before closing out this bill'
                                        : 'Close out this paid bill as the requestor'
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:border-slate-200 dark:disabled:border-slate-700 disabled:cursor-not-allowed transition-colors"
                                  >
                                    {isRequestor && hasProof ? (
                                      <CheckCheck className="h-3 w-3" aria-hidden="true" />
                                    ) : !isRequestor ? (
                                      <Lock className="h-3 w-3" aria-hidden="true" />
                                    ) : (
                                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>
                                      {!isRequestor
                                        ? 'Requestor Only'
                                        : !hasProof
                                        ? 'Attach Proof'
                                        : 'Close Out'}
                                    </span>
                                  </button>
                                )}
                              </td>
                              <td className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedBillId((prev) => (prev === bill.id ? null : bill.id))
                                  }
                                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-900 dark:hover:bg-teal-700 hover:text-white hover:border-slate-900 dark:hover:border-teal-700 transition-colors"
                                >
                                  {selectedBillId === bill.id ? 'Close' : 'Manage'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: DUE-DATE CALENDAR */}
            {workspaceTab === 'calendar' && (
              <div>
                <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {WEEKDAYS.map((day) => (
                    <div key={day} className="py-2.5">
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
                  {calendarCells.map((cell, idx) => {
                    if (!cell.day || !cell.dateStr) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className="min-h-[96px] bg-slate-50/50 dark:bg-slate-950/40 p-2"
                        />
                      );
                    }

                    const dayBills = billsByDate.get(cell.dateStr) ?? [];
                    const isToday = cell.dateStr === todayStr;

                    return (
                      <div
                        key={cell.dateStr}
                        className={`min-h-[108px] p-2 transition-colors ${
                          isToday ? 'bg-teal-50/40 dark:bg-teal-950/30' : 'bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`font-mono tabular-nums text-xs font-semibold ${
                              isToday
                                ? 'text-teal-900 dark:text-teal-400 underline underline-offset-4'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {cell.day}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEntryMode('one-time');
                              setFormDueDate(cell.dateStr!);
                              setIsAddBillModalOpen(true);
                            }}
                            title={`Schedule a bill on ${cell.dateStr}`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-1.5 space-y-1.5">
                          {dayBills.map((bill) => {
                            const isPaid = bill.status === 'Paid';
                            const isOverdue = !isPaid && bill.dueDate < todayStr;
                            const isSelected = selectedBillId === bill.id;
                            return (
                              <button
                                key={bill.id}
                                type="button"
                                onClick={() => setSelectedBillId(bill.id)}
                                className={`w-full rounded-md border px-2 py-1 text-left transition-colors ${
                                  isSelected
                                    ? 'ring-2 ring-teal-800 dark:ring-teal-500 border-teal-800 dark:border-teal-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                    : isPaid
                                    ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50'
                                    : isOverdue
                                    ? 'border-red-200 dark:border-red-800/70 bg-red-50/80 dark:bg-red-950/50 text-red-900 dark:text-red-200 hover:bg-red-100/70 dark:hover:bg-red-900/50'
                                    : 'border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-[11px] font-semibold">
                                    {BILL_CATEGORY_EMOJI[bill.category]} {bill.category}
                                  </span>
                                  {isPaid ? (
                                    <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                                  ) : isOverdue ? (
                                    <AlertTriangle className="h-3 w-3 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
                                  ) : (
                                    <Clock className="h-3 w-3 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                                  )}
                                </div>
                                <p className="font-mono tabular-nums text-[10px] opacity-85 truncate">
                                  {formatMoney(bill.amountDue, currency)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: PREVIOUS MONTH COMPARISON */}
            {workspaceTab === 'variance' && (
              <div>
                <div className="flex flex-col gap-2 border-b border-slate-100 dark:border-slate-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Comparing <strong className="text-slate-700 dark:text-slate-200">{prevMonthLabel}</strong> vs.{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{monthLabel}</strong>
                  </p>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Net Variance:</span>
                    {previousMonthComparison.totalDiff > 0 ? (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                        <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />+
                        {formatMoney(previousMonthComparison.totalDiff, currency)} (+
                        {previousMonthComparison.totalPct}%)
                      </span>
                    ) : previousMonthComparison.totalDiff < 0 ? (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatMoney(previousMonthComparison.totalDiff, currency)} (
                        {previousMonthComparison.totalPct}%)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-400">
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        No Change (0%)
                      </span>
                    )}
                  </div>
                </div>

                {previousMonthComparison.rows.length === 0 ? (
                  <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No utility rules available for month-over-month comparison.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <th className="py-3 pl-5 pr-4">Utility / Category</th>
                          <th className="py-3 px-4 text-right">{prevMonthLabel}</th>
                          <th className="py-3 px-4 text-right">{monthLabel}</th>
                          <th className="py-3 px-4 text-right">Difference</th>
                          <th className="py-3 pl-4 pr-5 text-right">Trend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previousMonthComparison.rows.map((row) => {
                          const isUp = row.diff > 0;
                          const isDown = row.diff < 0;
                          return (
                            <tr
                              key={row.ruleId}
                              className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-3 pl-5 pr-4">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {BILL_CATEGORY_EMOJI[row.category]} {row.category}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {row.title}
                                </p>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {formatMoney(row.prevAmt, currency)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatMoney(row.currAmt, currency)}
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-bold whitespace-nowrap ${
                                  isUp
                                    ? 'text-red-700 dark:text-red-400'
                                    : isDown
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {isUp ? '+' : ''}
                                {formatMoney(row.diff, currency)}
                              </td>
                              <td className="py-3 pl-4 pr-5 text-right text-xs whitespace-nowrap">
                                {isUp ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />+
                                    {row.pctChange}%
                                  </span>
                                ) : isDown ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                    <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                                    {row.pctChange}%
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                    0%
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 font-semibold text-slate-900 dark:text-slate-100">
                          <td className="py-3 pl-5 pr-4 text-xs">Total Tracked Utilities</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                            {formatMoney(previousMonthComparison.totalPrev, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                            {formatMoney(previousMonthComparison.totalCurr, currency)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                              previousMonthComparison.totalDiff > 0
                                ? 'text-red-700 dark:text-red-400'
                                : previousMonthComparison.totalDiff < 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {previousMonthComparison.totalDiff > 0 ? '+' : ''}
                            {formatMoney(previousMonthComparison.totalDiff, currency)}
                          </td>
                          <td className="py-3 pl-4 pr-5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                            {previousMonthComparison.totalDiff > 0 ? '+' : ''}
                            {previousMonthComparison.totalPct}%
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}
        {/* TAB 4: CATEGORY BREAKDOWN */}
        {workspaceTab === 'breakdown' && (
          <div className="p-5">
            <div className="mb-3 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Click any category card to filter the ledger for {monthLabel}.</span>
              {categoryFilter !== 'All' && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('All')}
                  className="font-semibold text-teal-800 dark:text-teal-400 hover:underline"
                >
                  Clear filter ({categoryFilter})
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {monthlySummary.categoryRows.map((row) => {
                const pct = row.due > 0 ? Math.min(100, Math.round((row.paid / row.due) * 100)) : 0;
                const statusLabel =
                  row.billCount === 0
                    ? 'No Bills'
                    : row.remaining === 0
                    ? 'Settled'
                    : row.paid > 0
                    ? 'Partial'
                    : 'Unpaid';

                return (
                  <button
                    key={row.category}
                    type="button"
                    onClick={() => {
                      setCategoryFilter((prev) => (prev === row.category ? 'All' : row.category));
                      setWorkspaceTab('ledger');
                    }}
                    className={`rounded-xl border p-3.5 text-left transition-colors hover:border-teal-700 dark:hover:border-teal-500 ${
                      categoryFilter === row.category
                        ? 'border-teal-800 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {BILL_CATEGORY_EMOJI[row.category]} {row.category}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {formatMoney(row.due, currency)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {row.billCount} bill{row.billCount === 1 ? '' : 's'} · Bal{' '}
                        {formatMoney(row.remaining, currency)}
                      </span>
                      <span
                        className={`font-semibold ${
                          statusLabel === 'Settled'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : statusLabel === 'Partial'
                            ? 'text-teal-800 dark:text-teal-400'
                            : statusLabel === 'Unpaid'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    {row.due > 0 && (
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* POPUP MODAL: SCHEDULE / ADD BILL */}
      {isAddBillModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-bill-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-900 dark:bg-teal-700 text-white shrink-0">
                  <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="add-bill-modal-title"
                    className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Schedule Bill
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Add a one-time bill or recurring utility cadence
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setEntryMode('one-time')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      entryMode === 'one-time'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Single
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('recurring')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      entryMode === 'recurring'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Recurring
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddBillModalOpen(false)}
                  aria-label="Close Add Bill modal"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitEntry} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="bill-category" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <select
                  id="bill-category"
                  value={formCategory}
                  onChange={(e) => {
                    setFormCategory(e.target.value as BillCategory);
                    setCategoryManuallySet(true);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                >
                  {BILL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {BILL_CATEGORY_EMOJI[cat]} {cat}
                    </option>
                  ))}
                </select>
                {categorySuggestion && (
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-teal-900 dark:text-teal-400">
                    <span className="truncate">
                      Suggested: <strong>{categorySuggestion.category}</strong>
                    </span>
                    {formCategory !== categorySuggestion.category && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormCategory(categorySuggestion.category);
                          setCategoryManuallySet(false);
                        }}
                        className="font-semibold underline hover:text-teal-700 dark:hover:text-teal-300 shrink-0"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="bill-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description / Label
                </label>
                <input
                  id="bill-title"
                  type="text"
                  value={formTitle}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormTitle(val);
                    if (!val.trim()) setCategoryManuallySet(false);
                  }}
                  placeholder="e.g. NWSC Water or Yaka Token"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bill-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount ({currency})
                  </label>
                  <input
                    id="bill-amount"
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="0"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>

                {entryMode === 'one-time' ? (
                  <div>
                    <label htmlFor="bill-due-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Due Date
                    </label>
                    <input
                      id="bill-due-date"
                      type="date"
                      required
                      value={formDueDate}
                      onChange={(e) => setFormDueDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="bill-due-day" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Due Day (1–31)
                    </label>
                    <input
                      id="bill-due-day"
                      type="number"
                      min="1"
                      max="31"
                      value={formDueDay}
                      onChange={(e) => setFormDueDay(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {entryMode === 'recurring' && (
                <div>
                  <label htmlFor="bill-frequency" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Cadence
                  </label>
                  <select
                    id="bill-frequency"
                    value={formFrequency}
                    onChange={(e) => setFormFrequency(e.target.value as RecurrenceFrequency)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  >
                    <option value="Monthly">Monthly</option>
                    <option value="Bi-Weekly">Bi-Weekly</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Termly">Termly (Every 4 Months)</option>
                    <option value="Annual">Annual</option>
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="bill-requested-by" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Requested By (Close-Out Owner)
                </label>
                <select
                  id="bill-requested-by"
                  value={formRequestedBy}
                  onChange={(e) => setFormRequestedBy(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                >
                  {requestorOptions.length > 0 ? (
                    requestorOptions.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name}
                        {m.accountLabel ? ` (${m.accountLabel})` : ''}
                      </option>
                    ))
                  ) : (
                    <option value="Head of Household">Head of Household</option>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="bill-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {entryMode === 'recurring' ? 'Meter / Account Reference' : 'Notes (Optional)'}
                </label>
                <input
                  id="bill-notes"
                  type="text"
                  value={entryMode === 'recurring' ? formProvider : formNotes}
                  onChange={(e) =>
                    entryMode === 'recurring'
                      ? setFormProvider(e.target.value)
                      : setFormNotes(e.target.value)
                  }
                  placeholder={
                    entryMode === 'recurring'
                      ? 'e.g. UEDCL Meter #, NWSC Account #'
                      : 'Optional billing note...'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddBillModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{entryMode === 'one-time' ? 'Add Bill' : 'Save Rule'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POPUP MODAL: RECURRING BILL RULES */}
      {isRulesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recurring-rules-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div>
                <h2
                  id="recurring-rules-modal-title"
                  className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  Recurring Bill Schedules ({recurringRules.length})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lastCycleSyncAt
                    ? `Last cycle sync: ${new Date(lastCycleSyncAt).toLocaleDateString()}`
                    : 'Auto-scheduled recurring utility rules'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onForceTriggerCycles && (
                  <button
                    type="button"
                    onClick={() => {
                      const summary = onForceTriggerCycles();
                      setRulesNotice(
                        summary || 'All recurring schedules are already up to date for this month.'
                      );
                      setTimeout(() => setRulesNotice(null), 3500);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-teal-900 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>Sync Due Cycles</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsRulesModalOpen(false)}
                  aria-label="Close Recurring Rules modal"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {rulesNotice && (
              <div
                role="status"
                className="mt-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300"
              >
                {rulesNotice}
              </div>
            )}

            <div className="mt-4 space-y-2.5">
              {recurringRules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    No recurring utility schedules saved yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRulesModalOpen(false);
                      setEntryMode('recurring');
                      setIsAddBillModalOpen(true);
                    }}
                    className="mt-3 inline-flex items-center gap-1 rounded-lg bg-teal-900 dark:bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Recurring Rule</span>
                  </button>
                </div>
              ) : (
                recurringRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {BILL_CATEGORY_EMOJI[rule.category]} {rule.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {formatMoney(rule.amount, currency)} · {rule.frequency} · Day {rule.dueDay}
                        {rule.providerAccount ? ` · ${rule.providerAccount}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onToggleRecurringAuto && (
                        <button
                          type="button"
                          onClick={() => onToggleRecurringAuto(rule.id)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            rule.autoGenerate
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {rule.autoGenerate ? 'Auto: ON' : 'Auto: PAUSED'}
                        </button>
                      )}
                      {onDeleteRecurringRule && (
                        <button
                          type="button"
                          onClick={() => onDeleteRecurringRule(rule.id)}
                          aria-label={`Delete recurring rule ${rule.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ProofViewerModal
        proof={viewingProof?.proof ?? null}
        subjectLabel={viewingProof?.label}
        onClose={() => setViewingProof(null)}
      />
    </div>
  );
}

interface BillPaymentEditorProps {
  bill: BillEntry;
  activeMember?: FamilyMember;
  currency: CurrencyCode;
  todayStr: string;
  onClose: () => void;
  onUpdate: (patch: Partial<BillEntry>) => void;
  onCloseOut: () => void;
  onAttachProof: (file?: File) => void;
  onRemoveProof: (proofId: string) => void;
  onViewProof: (proof: ProofAttachment) => void;
  onDelete: () => void;
}

function BillPaymentEditor({
  bill,
  activeMember,
  currency,
  todayStr,
  onClose,
  onUpdate,
  onCloseOut,
  onAttachProof,
  onRemoveProof,
  onViewProof,
  onDelete,
}: BillPaymentEditorProps) {
  const [paidInput, setPaidInput] = useState(
    String(bill.status === 'Paid' ? bill.amountPaid : bill.amountDue)
  );
  const [refInput, setRefInput] = useState(bill.reference ?? '');

  useEffect(() => {
    setPaidInput(String(bill.status === 'Paid' ? bill.amountPaid : bill.amountDue));
    setRefInput(bill.reference ?? '');
  }, [bill.id, bill.status, bill.amountPaid, bill.amountDue, bill.reference]);

  const requestorName = bill.requestedBy ?? 'Head of Household';
  const isRequestor =
    (activeMember?.name ?? '').trim().toLowerCase() === requestorName.trim().toLowerCase();
  const proofs = bill.proofs ?? [];
  const hasProof = proofs.length > 0;

  const handleMarkPaid = () => {
    const paidAmount = Math.max(0, Number(paidInput) || 0);
    onUpdate({
      amountPaid: paidAmount,
      status:
        paidAmount >= bill.amountDue && bill.amountDue > 0
          ? 'Paid'
          : paidAmount > 0
          ? 'Paid'
          : 'Pending',
      paidDate: todayStr,
      reference: refInput.trim() || undefined,
    });
  };

  const handleMarkUnpaid = () => {
    onUpdate({
      amountPaid: 0,
      status: 'Pending',
      paidDate: undefined,
    });
  };

  return (
    <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-5 py-4 space-y-3">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {BILL_CATEGORY_EMOJI[bill.category]} {bill.category} · Due {bill.dueDate} · Requested by{' '}
            <strong className="text-slate-700 dark:text-slate-200">{requestorName}</strong> · Amount Due:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {formatMoney(bill.amountDue, currency)}
            </span>
          </p>
          <p className="font-display mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">{bill.title}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="edit-paid-amt" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Paid ({currency}):
            </label>
            <input
              id="edit-paid-amt"
              type="number"
              min="0"
              step="any"
              value={paidInput}
              onChange={(e) => setPaidInput(e.target.value)}
              className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <input
            type="text"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder="Receipt / Ref #"
            aria-label="Payment receipt or reference number"
            className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={handleMarkPaid}
            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            Record Payment
          </button>

          {bill.status === 'Paid' && (
            <>
              <button
                type="button"
                onClick={handleMarkUnpaid}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Revert to Pending
              </button>

              {bill.closedOut ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                  Closed by {bill.closedBy ?? requestorName}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!isRequestor || !hasProof}
                  onClick={onCloseOut}
                  title={
                    !isRequestor
                      ? `Only the requestor (${requestorName}) can close out this paid bill`
                      : !hasProof
                      ? 'Attach proof of payment before closing out this bill'
                      : 'Close out this paid bill as the requestor'
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  {isRequestor && hasProof ? (
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : !isRequestor ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {!isRequestor
                      ? 'Requestor Only'
                      : !hasProof
                      ? 'Attach Proof First'
                      : 'Close Out Bill'}
                  </span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete bill entry"
            className="rounded-lg border border-red-200 dark:border-red-800/70 bg-white dark:bg-slate-800 p-1.5 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment bar"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Proof of Payment Attachments Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Proof of Payment:</span>
        {proofs.map((proof) => (
          <div
            key={proof.id}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <button
              type="button"
              onClick={() => onViewProof(proof)}
              className="inline-flex items-center gap-1 hover:text-teal-900 dark:hover:text-teal-300"
            >
              <Eye className="h-3 w-3 text-teal-800 dark:text-teal-400" aria-hidden="true" />
              <span className="max-w-[140px] truncate">{proof.fileName}</span>
            </button>
            <button
              type="button"
              onClick={() => onRemoveProof(proof.id)}
              aria-label={`Remove proof ${proof.fileName}`}
              className="rounded p-0.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        ))}
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
          <Paperclip className="h-3.5 w-3.5 text-teal-800 dark:text-teal-400" aria-hidden="true" />
          <span>{proofs.length > 0 ? '+ Add Proof File' : 'Attach Proof File'}</span>
          <input
            type="file"
            accept="image/*,.pdf"
            className="hidden"
            onChange={(e) => {
              onAttachProof(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>
    </div>
  );
}
