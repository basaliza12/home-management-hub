import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  Eye,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { HOUSEHOLD_CATALOG, HOUSEHOLD_CATEGORIES, isDadMember } from '../data/householdCatalog';
import { isSystemAdminMember } from '../utils/auth';
import {
  CurrencyCode,
  FamilyMember,
  HouseholdCategory,
  HouseholdRequest,
  ProofAttachment,
  RequestPriority,
  RequestStatus,
} from '../types/hub';
import { ExportFormat, exportTableData } from '../utils/exportReport';
import {
  calculateRequestTotalAmount,
  formatMoney,
  parseRequestQuantityNumber,
  readFileAsProofAttachment,
  resolveRequestCosts,
  toLocalDateKey,
} from '../utils/storage';
import { AppError, ErrorDisplay, normalizeAppError, NormalizeErrorOptions } from './ErrorDisplay';
import { ExportFormatButton } from './ExportFormatButton';
import { ProofViewerModal } from './ProofViewerModal';

interface HouseholdRequestsViewProps {
  requests: HouseholdRequest[];
  customRequestItems?: Partial<Record<HouseholdCategory, string[]>>;
  members: FamilyMember[];
  activeMember?: FamilyMember;
  currency: CurrencyCode;
  isOnline?: boolean;
  globalSearch?: string;
  onAddRequest: (input: Omit<HouseholdRequest, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onSaveCustomRequestItem?: (category: HouseholdCategory, itemName: string) => void;
  onUpdateStatus: (id: string, status: RequestStatus) => void;
  onReturnForAmendment: (id: string, reason: string) => void;
  onAmendResubmit: (
    id: string,
    patch: {
      item: string;
      quantity: string;
      unitCost: number;
      estimatedCost: number;
      priority: RequestPriority;
      notes: string;
    }
  ) => void;
  onAttachProof: (requestId: string, proof: ProofAttachment) => void;
  onRemoveProof: (requestId: string, proofId: string) => void;
  onDeleteRequest: (id: string) => void;
  onDeleteMultipleRequests?: (ids: string[]) => void;
  onBatchUpdateStatus?: (ids: string[], newStatus: RequestStatus) => void;
  onReportError?: (error: unknown, options?: NormalizeErrorOptions) => AppError;
}

const CATEGORY_EMOJI: Record<HouseholdCategory, string> = {
  Bathroom: '🛁',
  Bedroom: '🛏️',
  Household: '🏠',
  Kitchen: '🍳',
  'Living Room': '🛋️',
  Personal: '🧴',
  School: '🎒',
};

const STATUS_META: Record<RequestStatus, { emoji: string; label: string; style: string }> = {
  Needed: {
    emoji: '📝',
    label: 'Needed',
    style:
      'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  },
  'Needs Amendment': {
    emoji: '↩️',
    label: 'Needs Amendment',
    style:
      'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200',
  },
  Validated: {
    emoji: '🔍',
    label: 'Validated',
    style:
      'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200',
  },
  Approved: {
    emoji: '✅',
    label: 'Approved',
    style:
      'border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200',
  },
  Purchased: {
    emoji: '🛍️',
    label: 'Purchased',
    style:
      'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  },
  Closed: {
    emoji: '🔒',
    label: 'Closed Out',
    style:
      'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
};

export function HouseholdRequestsView({
  requests,
  customRequestItems,
  members,
  activeMember,
  currency,
  isOnline = true,
  globalSearch = '',
  onAddRequest,
  onSaveCustomRequestItem,
  onUpdateStatus,
  onReturnForAmendment,
  onAmendResubmit,
  onAttachProof,
  onRemoveProof,
  onDeleteRequest,
  onDeleteMultipleRequests,
  onBatchUpdateStatus,
  onReportError,
}: HouseholdRequestsViewProps) {
  const [subView, setSubView] = useState<'requests' | 'catalog'>('requests');
  const [selectedCategory, setSelectedCategory] = useState<HouseholdCategory | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<RequestStatus | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [requestError, setRequestError] = useState<AppError | null>(null);
  const [viewingProof, setViewingProof] = useState<{
    proof: ProofAttachment;
    label: string;
  } | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const showRequestError = (err: unknown, options?: NormalizeErrorOptions) => {
    const normalized = onReportError
      ? onReportError(err, options)
      : normalizeAppError(err, options);
    setRequestError(normalized);
  };

  // Return-for-amendment inline state (Mum or Dad)
  const [returningRequestId, setReturningRequestId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');

  // Amend & resubmit inline state (Member/Requestor)
  const [amendingRequestId, setAmendingRequestId] = useState<string | null>(null);
  const [amendItem, setAmendItem] = useState('');
  const [amendQty, setAmendQty] = useState('');
  const [amendUnitCost, setAmendUnitCost] = useState('');
  const [amendPriority, setAmendPriority] = useState<RequestPriority>('Normal');
  const [amendNotes, setAmendNotes] = useState('');

  // New request composer state — any member can submit requests
  const [formCategory, setFormCategory] = useState<HouseholdCategory>('Kitchen');
  const [formItem, setFormItem] = useState<string>(HOUSEHOLD_CATALOG.Kitchen[0]);
  const [formItemQuery, setFormItemQuery] = useState<string>('');
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const itemComboboxRef = useRef<HTMLDivElement>(null);
  const [formQuantity, setFormQuantity] = useState('1 unit');
  const [formUnitCost, setFormUnitCost] = useState('');
  const [formPriority, setFormPriority] = useState<RequestPriority>('Normal');
  const householdMembers = useMemo(
    () => members.filter((m) => m.role !== 'System Administrator' && m.id !== 'mem-admin'),
    [members]
  );
  const [formRequestedBy, setFormRequestedBy] = useState(
    activeMember?.role === 'System Administrator'
      ? householdMembers[0]?.name ?? 'Head of Household'
      : activeMember?.name ?? householdMembers[0]?.name ?? 'Head of Household'
  );
  const [formNotes, setFormNotes] = useState('');
  const [formFeedback, setFormFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (activeMember?.name && activeMember.role !== 'System Administrator') {
      setFormRequestedBy(activeMember.name);
    }
  }, [activeMember?.id, activeMember?.name, activeMember?.role]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (itemComboboxRef.current && !itemComboboxRef.current.contains(e.target as Node)) {
        setItemDropdownOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isAddModalOpen) {
        if (itemDropdownOpen) {
          setItemDropdownOpen(false);
        } else {
          setIsAddModalOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isAddModalOpen, itemDropdownOpen]);

  const canValidate =
    Boolean(activeMember?.rights?.canValidateRequests) ||
    Boolean(activeMember?.isAdmin) ||
    isSystemAdminMember(activeMember);
  const canApprove =
    Boolean(activeMember?.rights?.canApproveRequests) ||
    Boolean(activeMember?.isAdmin) ||
    isSystemAdminMember(activeMember);
  const isDad = isDadMember(activeMember);

  const getCategoryItemsWithCustom = useMemo(() => {
    return (cat: HouseholdCategory): { name: string; isCustom: boolean }[] => {
      const base = HOUSEHOLD_CATALOG[cat] ?? [];
      const custom = customRequestItems?.[cat] ?? [];
      const seen = new Set<string>();
      const merged: { name: string; isCustom: boolean }[] = [];
      for (const item of base) {
        const key = item.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          merged.push({ name: item, isCustom: false });
        }
      }
      for (const item of custom) {
        const clean = item.trim();
        const key = clean.toLowerCase();
        if (clean && !seen.has(key)) {
          seen.add(key);
          merged.push({ name: clean, isCustom: true });
        }
      }
      return merged;
    };
  }, [customRequestItems]);

  const availableItemsForCategory = useMemo(
    () => getCategoryItemsWithCustom(formCategory),
    [getCategoryItemsWithCustom, formCategory]
  );

  const filteredItemSuggestions = useMemo(() => {
    const q = formItemQuery.trim().toLowerCase();
    if (!q) return availableItemsForCategory;
    return availableItemsForCategory.filter((entry) =>
      entry.name.toLowerCase().includes(q)
    );
  }, [availableItemsForCategory, formItemQuery]);

  const exactItemMatch = useMemo(() => {
    const q = formItemQuery.trim().toLowerCase();
    if (!q) return true;
    return availableItemsForCategory.some((entry) => entry.name.toLowerCase() === q);
  }, [availableItemsForCategory, formItemQuery]);

  const handleCategoryChange = (nextCat: HouseholdCategory) => {
    setFormCategory(nextCat);
    const firstItem = HOUSEHOLD_CATALOG[nextCat][0] ?? '';
    setFormItem(firstItem);
    setFormItemQuery('');
    setItemDropdownOpen(false);
  };

  const formQtyCount = useMemo(() => parseRequestQuantityNumber(formQuantity), [formQuantity]);
  const formUnitCostNum = Math.max(0, Number(formUnitCost) || 0);
  const formCalculatedTotal = useMemo(
    () => calculateRequestTotalAmount(formQuantity, formUnitCostNum),
    [formQuantity, formUnitCostNum]
  );

  const amendQtyCount = useMemo(() => parseRequestQuantityNumber(amendQty), [amendQty]);
  const amendUnitCostNum = Math.max(0, Number(amendUnitCost) || 0);
  const amendCalculatedTotal = useMemo(
    () => calculateRequestTotalAmount(amendQty, amendUnitCostNum),
    [amendQty, amendUnitCostNum]
  );

  const handleOpenAddModal = () => {
    setFormCategory('Kitchen');
    setFormItem(HOUSEHOLD_CATALOG.Kitchen[0] ?? '');
    setFormItemQuery('');
    setItemDropdownOpen(false);
    setFormQuantity('1 unit');
    setFormUnitCost('');
    setFormPriority('Normal');
    setFormNotes('');
    setIsAddModalOpen(true);
  };

  const handleSaveAndSelectCustomItem = (rawName: string) => {
    const cleaned = rawName.trim();
    if (!cleaned) return;
    onSaveCustomRequestItem?.(formCategory, cleaned);
    setFormItem(cleaned);
    setFormItemQuery(cleaned);
    setItemDropdownOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedItem = (formItemQuery.trim() || formItem).trim();
    if (!resolvedItem) return;

    const existsInStandardCatalog = HOUSEHOLD_CATALOG[formCategory].some(
      (i) => i.trim().toLowerCase() === resolvedItem.toLowerCase()
    );
    if (!existsInStandardCatalog) {
      onSaveCustomRequestItem?.(formCategory, resolvedItem);
    }

    const qtyStr = formQuantity.trim() || '1 unit';
    const unitCostVal = Math.max(0, Number(formUnitCost) || 0);
    const totalAmountVal = calculateRequestTotalAmount(qtyStr, unitCostVal);

    onAddRequest({
      category: formCategory,
      item: resolvedItem,
      quantity: qtyStr,
      unitCost: unitCostVal,
      estimatedCost: totalAmountVal,
      priority: formPriority,
      status: 'Needed',
      requestedBy: formRequestedBy.trim() || activeMember?.name || 'Household',
      notes: formNotes.trim(),
    });
    setFormUnitCost('');
    setFormNotes('');
    setFormItemQuery('');
    setIsAddModalOpen(false);
    setFormFeedback(
      `📝 Submitted "${resolvedItem}" under ${formCategory} for ${formRequestedBy}.`
    );
    setTimeout(() => setFormFeedback(null), 3500);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredRequests.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredRequests.map((r) => r.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDelete = () => {
    if (selectedIds.length === 0) return;
    if (onDeleteMultipleRequests) {
      onDeleteMultipleRequests(selectedIds);
    } else {
      selectedIds.forEach((id) => onDeleteRequest(id));
    }
    const count = selectedIds.length;
    setSelectedIds([]);
    setConfirmBulkDelete(false);
    setFormFeedback(`🗑️ Deleted ${count} request${count === 1 ? '' : 's'}.`);
    setTimeout(() => setFormFeedback(null), 3000);
  };

  const handleBulkValidate = () => {
    if (selectedIds.length === 0) return;
    if (onBatchUpdateStatus) {
      onBatchUpdateStatus(selectedIds, 'Validated');
    } else {
      selectedIds.forEach((id) => onUpdateStatus(id, 'Validated'));
    }
    setSelectedIds([]);
    setFormFeedback(`🔍 Validated ${selectedIds.length} requests.`);
    setTimeout(() => setFormFeedback(null), 3000);
  };

  const handleBulkApprove = () => {
    if (selectedIds.length === 0) return;
    if (onBatchUpdateStatus) {
      onBatchUpdateStatus(selectedIds, 'Approved');
    } else {
      selectedIds.forEach((id) => onUpdateStatus(id, 'Approved'));
    }
    setSelectedIds([]);
    setFormFeedback(`✅ Approved ${selectedIds.length} requests.`);
    setTimeout(() => setFormFeedback(null), 3000);
  };

  const handleQuickRequestFromCatalog = (category: HouseholdCategory, item: string) => {
    const requester = activeMember?.name ?? formRequestedBy ?? 'Household';
    onAddRequest({
      category,
      item,
      quantity: '1 unit',
      unitCost: 0,
      estimatedCost: 0,
      priority: 'Normal',
      status: 'Needed',
      requestedBy: requester,
      notes: '',
    });
    setFormFeedback(`📝 Requested "${item}" (${category}) as ${requester}.`);
    setTimeout(() => setFormFeedback(null), 2500);
  };

  const handleOpenReturnForm = (req: HouseholdRequest) => {
    setAmendingRequestId(null);
    setReturningRequestId(req.id);
    setReturnReason('');
  };

  const handleSubmitReturn = (e: React.FormEvent, req: HouseholdRequest) => {
    e.preventDefault();
    if (!returnReason.trim()) return;
    onReturnForAmendment(req.id, returnReason.trim());
    setReturningRequestId(null);
    setReturnReason('');
    setFormFeedback(`↩️ Returned "${req.item}" for amendment.`);
    setTimeout(() => setFormFeedback(null), 3000);
  };

  const handleOpenAmendForm = (req: HouseholdRequest) => {
    const isReqOwner =
      (activeMember?.name ?? '').trim().toLowerCase() === req.requestedBy.trim().toLowerCase();
    if (!isReqOwner) {
      showRequestError(
        `Only the requesting member (${req.requestedBy}) can amend this request.`,
        { category: 'permission', context: 'request', title: 'Amendment Restricted' }
      );
      return;
    }
    setRequestError(null);
    setReturningRequestId(null);
    setAmendingRequestId(req.id);
    setAmendItem(req.item);
    setAmendQty(req.quantity);
    setAmendUnitCost(String(resolveRequestCosts(req).unitCost));
    setAmendPriority(req.priority);
    setAmendNotes(req.notes);
  };

  const handleSubmitAmend = (e: React.FormEvent, req: HouseholdRequest) => {
    e.preventDefault();
    const isReqOwner =
      (activeMember?.name ?? '').trim().toLowerCase() === req.requestedBy.trim().toLowerCase();
    if (!isReqOwner) {
      showRequestError(
        `Only the requesting member (${req.requestedBy}) can amend and resubmit this request.`,
        { category: 'permission', context: 'request', title: 'Amendment Restricted' }
      );
      return;
    }
    try {
      setRequestError(null);
      const nextQty = amendQty.trim() || req.quantity;
      const nextUnitCost = Math.max(0, Number(amendUnitCost) || 0);
      const nextTotalAmount = calculateRequestTotalAmount(nextQty, nextUnitCost);
      onAmendResubmit(req.id, {
        item: amendItem.trim() || req.item,
        quantity: nextQty,
        unitCost: nextUnitCost,
        estimatedCost: nextTotalAmount,
        priority: amendPriority,
        notes: amendNotes.trim(),
      });
      setAmendingRequestId(null);
      setFormFeedback(`📝 Amended and resubmitted "${amendItem.trim() || req.item}" for validation.`);
      setTimeout(() => setFormFeedback(null), 3000);
    } catch (err) {
      showRequestError(err, { context: 'request' });
    }
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const gq = globalSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      const matchesTerm = (term: string) =>
        r.item.toLowerCase().includes(term) ||
        r.category.toLowerCase().includes(term) ||
        r.notes.toLowerCase().includes(term) ||
        r.requestedBy.toLowerCase().includes(term) ||
        r.status.toLowerCase().includes(term) ||
        (r.amendmentNote ?? '').toLowerCase().includes(term);
      if (q && !matchesTerm(q)) return false;
      if (gq && !matchesTerm(gq)) return false;
      return true;
    });
  }, [requests, selectedCategory, statusFilter, searchQuery, globalSearch]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const gq = globalSearch.trim().toLowerCase();
    const cats = selectedCategory === 'All' ? HOUSEHOLD_CATEGORIES : [selectedCategory];
    return cats
      .map((cat) => ({
        category: cat,
        items: getCategoryItemsWithCustom(cat).filter(
          (entry) =>
            (!q || entry.name.toLowerCase().includes(q) || cat.toLowerCase().includes(q)) &&
            (!gq || entry.name.toLowerCase().includes(gq) || cat.toLowerCase().includes(gq))
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [selectedCategory, searchQuery, globalSearch, getCategoryItemsWithCustom]);

  const activeItemKeys = useMemo(() => {
    return new Set(
      requests
        .filter((r) => r.status !== 'Purchased' && r.status !== 'Closed')
        .map((r) => `${r.category}::${r.item}`)
    );
  }, [requests]);

  const totalCatalogCount = useMemo(
    () =>
      HOUSEHOLD_CATEGORIES.reduce(
        (sum, c) => sum + getCategoryItemsWithCustom(c).length,
        0
      ),
    [getCategoryItemsWithCustom]
  );

  const handleUploadProofFile = async (req: HouseholdRequest, file?: File) => {
    if (!file) return;
    if (req.status !== 'Purchased') {
      showRequestError(
        'Proof of purchase can only be attached after the item is Marked Purchased.',
        { category: 'validation', context: 'proof', title: 'Purchase Required First' }
      );
      return;
    }
    setRequestError(null);
    try {
      const attachment = await readFileAsProofAttachment(
        file,
        activeMember?.name ?? 'Household Member'
      );
      onAttachProof(req.id, attachment);
      setFormFeedback(`📎 Attached proof "${file.name}".`);
      setTimeout(() => setFormFeedback(null), 3000);
    } catch (err) {
      showRequestError(err, {
        context: 'proof',
        title: 'Unable to Attach Proof of Purchase',
      });
    }
  };

  const filteredTotalAmount = useMemo(
    () =>
      filteredRequests.reduce(
        (sum, r) => sum + resolveRequestCosts(r).totalAmount,
        0
      ),
    [filteredRequests]
  );

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    statusFilter !== 'All' ||
    Boolean(searchQuery.trim()) ||
    Boolean(globalSearch.trim());

  const handleExportRequests = (format: ExportFormat) => {
    if (filteredRequests.length === 0) return;
    const headers = [
      'Category',
      'Item',
      'Requestor',
      'Quantity',
      'Unit Cost',
      'Total Amount',
      'Currency',
      'Priority',
      'Status',
      'Validated By',
      'Approved By',
      'Purchased By',
      'Closed By',
      'Amendment Note',
      'Proofs Attached',
      'Notes',
    ];
    const rows = filteredRequests.map((r) => {
      const { unitCost, totalAmount } = resolveRequestCosts(r);
      return [
        r.category,
        r.item,
        r.requestedBy,
        r.quantity,
        format === 'pdf' ? formatMoney(unitCost, currency) : unitCost,
        format === 'pdf' ? formatMoney(totalAmount, currency) : totalAmount,
        currency,
        r.priority,
        r.status,
        r.validatedBy ?? '',
        r.approvedBy ?? '',
        r.purchasedBy ?? '',
        r.closedBy ?? '',
        r.amendmentNote ?? '',
        (r.proofs ?? []).length,
        r.notes,
      ];
    });
    const filterSummaryParts: string[] = [];
    if (selectedCategory !== 'All') filterSummaryParts.push(`Category: ${selectedCategory}`);
    if (statusFilter !== 'All') filterSummaryParts.push(`Status: ${statusFilter}`);
    if (searchQuery.trim()) filterSummaryParts.push(`Search: "${searchQuery.trim()}"`);

    exportTableData(format, {
      filenameBase: hasActiveFilters
        ? `home-hub-requests-filtered-${toLocalDateKey()}`
        : `home-hub-household-requests-${toLocalDateKey()}`,
      title: 'Household Requests Register',
      subtitle: `${filteredRequests.length} ${hasActiveFilters ? 'filtered ' : ''}request${filteredRequests.length === 1 ? '' : 's'}${
        filterSummaryParts.length > 0 ? ` (${filterSummaryParts.join(' · ')})` : ''
      } · Currency: ${currency}`,
      headers,
      rows,
      orientation: 'landscape',
    });
    setFormFeedback(
      `Exported ${filteredRequests.length} ${hasActiveFilters ? 'filtered ' : ''}request${filteredRequests.length === 1 ? '' : 's'} to ${format.toUpperCase()}.`
    );
    setTimeout(() => setFormFeedback(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-900 text-white shadow-xs shrink-0">
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              7 Categories · {totalCatalogCount} Items · Request → Mum Validates/Returns → Dad Approves/Returns → Purchase &amp; Proof → Close-Out
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📋 Household Requests
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Request</span>
          </button>

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSubView('requests')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subView === 'requests'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              📋 Active Requests ({requests.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('catalog')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subView === 'catalog'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              📦 Master Catalog ({totalCatalogCount})
            </button>
          </div>

          <ExportFormatButton
            label={hasActiveFilters ? 'Export Filtered' : 'Export'}
            disabled={filteredRequests.length === 0}
            onExport={handleExportRequests}
          />
        </div>
      </div>

      {/* Role Workflow Strip */}
      <section className="rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/60 px-4 py-3 text-xs dark:border-indigo-900/70 dark:from-indigo-950/40 dark:via-slate-900 dark:to-teal-950/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              👤 Signed in as{' '}
              <strong className="text-slate-950 dark:text-white">
                {activeMember?.name ?? 'Member'}
                {activeMember?.accountLabel ? ` (${activeMember.accountLabel})` : ''}
              </strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <span className="font-medium text-emerald-800 dark:text-emerald-300">
              📝 Submit: Any Member · ↩️ Amend &amp; Close Out: Requestor Only
            </span>
            <span
              className={`font-semibold ${
                canValidate
                  ? 'text-indigo-900 dark:text-indigo-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {canValidate ? '🔍 Validate / Return (Mum): Active' : '🔒 Validate / Return: Mum Only'}
            </span>
            <span
              className={`font-semibold ${
                canApprove
                  ? 'text-teal-900 dark:text-teal-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {canApprove
                ? '✅ Approve / Return (Dad): Active'
                : '🔒 Approve / Return: Dad Only'}
            </span>
            <span className="font-medium text-slate-700 dark:text-slate-300">
              📎 Proof Required to Close · 🗑️ Delete After Validation: Dad Only
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold ${
                isOnline
                  ? 'bg-emerald-100/80 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {isOnline
                ? '📶 Offline-Ready Approval: Mum & Dad actions work even offline'
                : '✈️ Offline Mode: Mum & Dad can validate, approve & return locally (auto-syncs when online)'}
            </span>
          </div>
        </div>
      </section>

      {formFeedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <span>{formFeedback}</span>
          <button
            type="button"
            onClick={() => setFormFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <ErrorDisplay
        error={requestError}
        onDismiss={() => setRequestError(null)}
        variant="banner"
      />

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedCategory === 'All'
                ? 'bg-slate-900 text-white dark:bg-teal-700'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            All Categories
          </button>
          {HOUSEHOLD_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white dark:bg-teal-700'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {CATEGORY_EMOJI[cat]} {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {subView === 'requests' && (
            <>
              <select
                aria-label="Filter by request status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RequestStatus | 'All')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="All">All Statuses</option>
                <option value="Needed">📝 Needed</option>
                <option value="Needs Amendment">↩️ Needs Amendment</option>
                <option value="Validated">🔍 Validated (Mum)</option>
                <option value="Approved">✅ Approved (Dad)</option>
                <option value="Purchased">🛍️ Purchased</option>
                <option value="Closed">🔒 Closed Out</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setBulkMode((prev) => {
                    if (prev) {
                      setSelectedIds([]);
                      setConfirmBulkDelete(false);
                    }
                    return !prev;
                  });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  bulkMode
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{bulkMode ? 'Cancel Bulk' : 'Bulk Select'}</span>
              </button>
            </>
          )}

          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                subView === 'catalog'
                  ? `Search ${totalCatalogCount} catalog items...`
                  : 'Filter requests...'
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {subView === 'requests' && (
            <button
              type="button"
              disabled={filteredRequests.length === 0}
              onClick={() => handleExportRequests('csv')}
              title={`Export ${filteredRequests.length} filtered household request${filteredRequests.length === 1 ? '' : 's'} to CSV`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50/80 px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-45 disabled:cursor-not-allowed dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Export CSV ({filteredRequests.length})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Content View */}
      {subView === 'requests' ? (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {bulkMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50/70 px-5 py-3 dark:border-rose-900/60 dark:bg-rose-950/30">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {selectedIds.length === filteredRequests.length && filteredRequests.length > 0
                    ? 'Deselect All'
                    : `Select All (${filteredRequests.length})`}
                </button>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                  {selectedIds.length} request{selectedIds.length === 1 ? '' : 's'} selected
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canValidate && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={handleBulkValidate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Validate Selected ({selectedIds.length})</span>
                  </button>
                )}
                {canApprove && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={handleBulkApprove}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve Selected ({selectedIds.length})</span>
                  </button>
                )}
                {confirmBulkDelete ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2 py-1 dark:border-rose-700 dark:bg-slate-900">
                    <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-200">
                      Delete {selectedIds.length}?
                    </span>
                    <button
                      type="button"
                      onClick={handleConfirmBulkDelete}
                      className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-800"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      className="rounded px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => setConfirmBulkDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Selected ({selectedIds.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}
          {filteredRequests.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  No matching household requests
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Click &ldquo;Add Request&rdquo; above or switch to Master Catalog to request items with one click.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Request</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                    {bulkMode && (
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Select all requests"
                          checked={
                            filteredRequests.length > 0 &&
                            selectedIds.length === filteredRequests.length
                          }
                          onChange={toggleSelectAll}
                          className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                        />
                      </th>
                    )}
                    <th className="px-5 py-3">Item</th>
                    <th className="px-4 py-3">Requestor</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Quantity</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3 text-right">Unit Cost</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Proof of Purchase</th>
                    <th className="px-4 py-3">Workflow &amp; Close-Out</th>
                    <th className="px-5 py-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRequests.map((req) => {
                    const meta = STATUS_META[req.status];
                    const { unitCost, totalAmount } = resolveRequestCosts(req);
                    const isRequestor =
                      (activeMember?.name ?? '').trim().toLowerCase() ===
                      req.requestedBy.trim().toLowerCase();
                    const proofs = req.proofs ?? [];
                    const hasProof = proofs.length > 0;
                    const hasPassedValidation = [
                      'Validated',
                      'Approved',
                      'Purchased',
                      'Closed',
                    ].includes(req.status);
                    const isDeleteLocked = hasPassedValidation && !isDad;
                    const canUploadProof = req.status === 'Purchased';
                    const isReturningThis = returningRequestId === req.id;
                    const isAmendingThis = amendingRequestId === req.id;

                    return (
                      <Fragment key={req.id}>
                        <tr
                          className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                            bulkMode && selectedIds.includes(req.id)
                              ? 'bg-teal-50/50 dark:bg-teal-950/20'
                              : ''
                          }`}
                        >
                          {bulkMode && (
                            <td className="px-4 py-3.5">
                              <input
                                type="checkbox"
                                aria-label={`Select ${req.item}`}
                                checked={selectedIds.includes(req.id)}
                                onChange={() => toggleSelectOne(req.id)}
                                className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                              />
                            </td>
                          )}
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {CATEGORY_EMOJI[req.category]} {req.item}
                            </p>
                            {req.notes && (
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {req.notes}
                              </p>
                            )}
                            {req.status === 'Needs Amendment' && req.amendmentNote && (
                              <p className="mt-1 rounded-md border border-rose-200 bg-rose-50/80 px-2 py-1 text-[11px] font-medium text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
                                ↩️ Returned ({req.returnedFromLevel ?? 'Review'}) by{' '}
                                {req.returnedBy ?? 'Reviewer'}: {req.amendmentNote}
                              </p>
                            )}
                            {(req.validatedBy || req.approvedBy || req.closedBy) && (
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {req.validatedBy ? `🔍 Validated by ${req.validatedBy}` : ''}
                                {req.validatedBy && req.approvedBy ? ' · ' : ''}
                                {req.approvedBy ? `✅ Approved by ${req.approvedBy}` : ''}
                                {req.status === 'Approved' ? ' · 🛒 In Shopping List' : ''}
                                {req.closedBy ? ` · 🔒 Closed by ${req.closedBy}` : ''}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            👤 {req.requestedBy}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {CATEGORY_EMOJI[req.category]} {req.category}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {req.quantity}
                          </td>
                          <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                            {req.priority === 'Urgent' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                🔴 Urgent
                              </span>
                            ) : req.priority === 'Normal' ? (
                              <span className="text-slate-700 dark:text-slate-300">🟡 Normal</span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">🟢 Low</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {formatMoney(unitCost, currency)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatMoney(totalAmount, currency)}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${meta.style}`}
                            >
                              <span>{meta.emoji}</span>
                              <span>{meta.label}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {proofs.map((proof) => (
                                <div
                                  key={proof.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewingProof({
                                        proof,
                                        label: `${req.item} (${req.requestedBy})`,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 hover:text-teal-900 dark:hover:text-teal-300"
                                    title={`View ${proof.fileName}`}
                                  >
                                    <Eye
                                      className="h-3 w-3 text-teal-800 dark:text-teal-400"
                                      aria-hidden="true"
                                    />
                                    <span className="max-w-[96px] truncate">{proof.fileName}</span>
                                  </button>
                                  {req.status === 'Purchased' && (
                                    <button
                                      type="button"
                                      onClick={() => onRemoveProof(req.id, proof.id)}
                                      aria-label={`Remove proof ${proof.fileName}`}
                                      className="rounded p-0.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                                    >
                                      <X className="h-2.5 w-2.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              ))}

                              {canUploadProof ? (
                                <label
                                  title="Attach receipt photo or PDF proof of purchase"
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-teal-300 bg-teal-50/70 px-2 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-200 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap"
                                >
                                  <Paperclip
                                    className="h-3 w-3 text-teal-800 dark:text-teal-300"
                                    aria-hidden="true"
                                  />
                                  <span>{proofs.length > 0 ? '+ Add Proof' : 'Attach Proof'}</span>
                                  <input
                                    type="file"
                                    accept="image/*,.pdf"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      void handleUploadProofFile(req, file);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              ) : req.status !== 'Closed' ? (
                                <button
                                  type="button"
                                  disabled
                                  title="Proof upload activates only after the item is Marked Purchased"
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-400 cursor-not-allowed dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-500 whitespace-nowrap"
                                >
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                  <span>After Purchase</span>
                                </button>
                              ) : proofs.length === 0 ? (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                  No proof
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {req.status === 'Needed' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={!canValidate}
                                    onClick={() => onUpdateStatus(req.id, 'Validated')}
                                    title={
                                      canValidate
                                        ? 'Validate request (Mum right)'
                                        : "Only members with Mum's Validate Requests right can validate"
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-700 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-700 transition-colors"
                                  >
                                    {canValidate ? (
                                      <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                                    ) : (
                                      <Lock className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>Validate</span>
                                  </button>

                                  {canValidate && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenReturnForm(req)}
                                      title="Return request to member for amendment at Mum validation level"
                                      className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-700 hover:text-white dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-700 transition-colors"
                                    >
                                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                      <span>Return</span>
                                    </button>
                                  )}
                                </>
                              )}

                              {req.status === 'Needs Amendment' && (
                                <button
                                  type="button"
                                  disabled={!isRequestor}
                                  onClick={() => handleOpenAmendForm(req)}
                                  title={
                                    isRequestor
                                      ? 'Amend and resubmit this request for validation'
                                      : `Only the requesting member (${req.requestedBy}) can amend this request`
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-600 hover:text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 dark:disabled:border-slate-700 transition-colors"
                                >
                                  {isRequestor ? (
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <Lock className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>{isRequestor ? 'Amend & Resubmit' : 'Requestor Only'}</span>
                                </button>
                              )}

                              {(req.status === 'Needed' || req.status === 'Validated') && (
                                <button
                                  type="button"
                                  disabled={!canApprove}
                                  onClick={() => onUpdateStatus(req.id, 'Approved')}
                                  title={
                                    canApprove
                                      ? 'Approve request (Dad right) & add to Shopping List'
                                      : "Only members with Dad's Approve Requests right can approve"
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-900 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-200 dark:hover:bg-teal-700 transition-colors"
                                >
                                  {canApprove ? (
                                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <Lock className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>Approve</span>
                                </button>
                              )}

                              {req.status === 'Validated' && canApprove && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReturnForm(req)}
                                  title="Return validated request for amendment at Dad approval level"
                                  className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-700 hover:text-white dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-700 transition-colors"
                                >
                                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                  <span>Return</span>
                                </button>
                              )}

                              {req.status === 'Approved' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateStatus(req.id, 'Purchased')}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-700 hover:text-white dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-700 transition-colors"
                                >
                                  <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                                  <span>Mark Purchased</span>
                                </button>
                              )}

                              {req.status === 'Purchased' && (() => {
                                const canCloseOut = isRequestor && hasProof;
                                return (
                                  <button
                                    type="button"
                                    disabled={!canCloseOut}
                                    onClick={() => onUpdateStatus(req.id, 'Closed')}
                                    title={
                                      !hasProof
                                        ? 'Proof of purchase must be attached before closing out this request'
                                        : isRequestor
                                        ? 'Close out this purchased item as the requestor'
                                        : `Only the requestor (${req.requestedBy}) can close out this purchased item`
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-teal-700 dark:hover:bg-teal-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 dark:disabled:border-slate-700 transition-colors"
                                  >
                                    {canCloseOut ? (
                                      <CheckCheck className="h-3 w-3" aria-hidden="true" />
                                    ) : (
                                      <Lock className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>
                                      {!hasProof
                                        ? 'Attach Proof First'
                                        : isRequestor
                                        ? 'Close Out'
                                        : 'Requestor Only'}
                                    </span>
                                  </button>
                                );
                              })()}

                              {req.status === 'Closed' && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  🔒 Closed by {req.closedBy ?? req.requestedBy}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={isDeleteLocked}
                              onClick={() => onDeleteRequest(req.id)}
                              title={
                                isDeleteLocked
                                  ? 'Only Dad can delete requests that have passed validation stage'
                                  : hasPassedValidation
                                  ? `Delete validated request (${req.item}) — Dad only`
                                  : `Remove ${req.item}`
                              }
                              aria-label={`Remove ${req.item}`}
                              className="inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-400 dark:text-slate-500 dark:hover:bg-red-950/50 dark:hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>

                        {isReturningThis && (
                          <tr className="bg-rose-50/60 dark:bg-rose-950/20">
                            <td colSpan={bulkMode ? 12 : 11} className="px-5 py-3">
                              <form
                                onSubmit={(e) => handleSubmitReturn(e, req)}
                                className="flex flex-col gap-2 sm:flex-row sm:items-center"
                              >
                                <span className="text-xs font-semibold text-rose-900 dark:text-rose-200 whitespace-nowrap">
                                  ↩️ Return from{' '}
                                  {req.status === 'Needed' ? "Mum's Validation" : "Dad's Approval"}:
                                </span>
                                <input
                                  type="text"
                                  required
                                  value={returnReason}
                                  onChange={(e) => setReturnReason(e.target.value)}
                                  placeholder="Explain what needs to be amended (e.g. adjust quantity or clarify unit cost)..."
                                  className="flex-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-600 focus:outline-none dark:border-rose-800 dark:bg-slate-950 dark:text-slate-100"
                                />
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="submit"
                                    className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap"
                                  >
                                    Send Back for Amendment
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReturningRequestId(null)}
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            </td>
                          </tr>
                        )}

                        {isAmendingThis && (
                          <tr className="bg-amber-50/60 dark:bg-amber-950/20">
                            <td colSpan={bulkMode ? 12 : 11} className="px-5 py-3.5">
                              <form
                                onSubmit={(e) => handleSubmitAmend(e, req)}
                                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6 items-end"
                              >
                                <div className="lg:col-span-2">
                                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Item Name
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={amendItem}
                                    onChange={(e) => setAmendItem(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Quantity
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={amendQty}
                                    onChange={(e) => setAmendQty(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Unit Cost ({currency})
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={amendUnitCost}
                                    onChange={(e) => setAmendUnitCost(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Total Amount ({amendQtyCount}×)
                                  </label>
                                  <input
                                    type="text"
                                    readOnly
                                    aria-label="Calculated total amount"
                                    value={formatMoney(amendCalculatedTotal, currency)}
                                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-mono font-semibold tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Priority
                                  </label>
                                  <select
                                    value={amendPriority}
                                    onChange={(e) =>
                                      setAmendPriority(e.target.value as RequestPriority)
                                    }
                                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  >
                                    <option value="Low">🟢 Low</option>
                                    <option value="Normal">🟡 Normal</option>
                                    <option value="Urgent">🔴 Urgent</option>
                                  </select>
                                </div>
                                <div className="lg:col-span-4">
                                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Updated Notes
                                  </label>
                                  <input
                                    type="text"
                                    value={amendNotes}
                                    onChange={(e) => setAmendNotes(e.target.value)}
                                    placeholder="Updated justification or specification..."
                                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                </div>
                                <div className="lg:col-span-2 flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setAmendingRequestId(null)}
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    className="rounded-lg bg-teal-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
                                  >
                                    Resubmit Request
                                  </button>
                                </div>
                              </form>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                    <td colSpan={bulkMode ? 7 : 6} className="px-5 py-3 text-right">
                      Total ({filteredRequests.length} request{filteredRequests.length === 1 ? '' : 's'})
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatMoney(filteredTotalAmount, currency)}
                    </td>
                    <td colSpan={4} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {filteredCatalog.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No catalog items match your search
              </p>
            </div>
          ) : (
            filteredCatalog.map((group) => (
              <section
                key={group.category}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {CATEGORY_EMOJI[group.category]} {group.category}
                  </h3>
                  <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    {group.items.length} items
                  </span>
                </div>
                <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3 dark:divide-slate-800">
                  {group.items.map((entry) => {
                    const alreadyActive = activeItemKeys.has(`${group.category}::${entry.name}`);
                    return (
                      <div
                        key={entry.name}
                        className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-2.5 sm:border-r hover:bg-slate-50/60 dark:border-slate-800 dark:hover:bg-slate-800/40"
                      >
                        <span className="flex items-center gap-1.5 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                          <span className="truncate">
                            {CATEGORY_EMOJI[group.category]} {entry.name}
                          </span>
                          {entry.isCustom && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                              Custom
                            </span>
                          )}
                        </span>
                        {alreadyActive ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 shrink-0">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            Requested
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleQuickRequestFromCatalog(group.category, entry.name)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-teal-900 hover:text-white hover:border-teal-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-teal-700 dark:hover:border-teal-700 transition-colors shrink-0"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            Request
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* Popup Modal: Add Household Request with Typeahead + Auto-Saved Custom Items */}
      {isAddModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-request-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-fadeIn"
        >
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 overflow-visible">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4 rounded-t-2xl dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-900 text-white shrink-0 dark:bg-teal-700">
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="add-request-modal-title"
                    className="font-display text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    New Household Request
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Type letters to search items or add &amp; auto-save a custom item under {formCategory}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close Add Request modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="modal-req-category"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Category
                  </label>
                  <select
                    id="modal-req-category"
                    value={formCategory}
                    onChange={(e) => handleCategoryChange(e.target.value as HouseholdCategory)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-teal-500"
                  >
                    {HOUSEHOLD_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_EMOJI[cat]} {cat} ({getCategoryItemsWithCustom(cat).length})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="modal-req-by"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Requested By
                  </label>
                  <select
                    id="modal-req-by"
                    value={formRequestedBy}
                    onChange={(e) => setFormRequestedBy(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {(householdMembers.length > 0 ? householdMembers : members).map((m) => (
                      <option key={m.id} value={m.name}>
                        👤 {m.name}
                        {m.accountLabel ? ` (${m.accountLabel})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Searchable Typeahead Item Field + Letter-Filtering Suggestion Dropdown */}
              <div ref={itemComboboxRef} className="relative">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="modal-req-item-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Item ({availableItemsForCategory.length} saved in {formCategory})
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Selected: <strong className="text-slate-800 dark:text-slate-200">{formItem}</strong>
                  </span>
                </div>
                <div className="relative mt-1.5">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="modal-req-item-input"
                    type="text"
                    role="combobox"
                    aria-expanded={itemDropdownOpen}
                    aria-autocomplete="list"
                    aria-controls="req-item-suggestions"
                    value={formItemQuery}
                    onFocus={() => setItemDropdownOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormItemQuery(val);
                      if (val.trim()) setFormItem(val.trim());
                      setItemDropdownOpen(true);
                    }}
                    placeholder={`Type letters to search ${formCategory} items or add custom item...`}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  {formItemQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormItemQuery('');
                        setItemDropdownOpen(true);
                      }}
                      aria-label="Clear item search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {itemDropdownOpen && (
                  <div
                    id="req-item-suggestions"
                    role="listbox"
                    className="absolute left-0 right-0 z-30 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800"
                  >
                    {formItemQuery.trim() && !exactItemMatch && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSaveAndSelectCustomItem(formItemQuery);
                        }}
                        className="flex w-full items-center justify-between gap-2 bg-amber-50/80 px-3.5 py-2.5 text-left text-xs font-semibold text-amber-950 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                          <span>
                            Add &amp; Save Custom Item &ldquo;{formItemQuery.trim()}&rdquo; to {formCategory}
                          </span>
                        </span>
                        <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-800 dark:text-amber-100">
                          Auto-Save
                        </span>
                      </button>
                    )}

                    {filteredItemSuggestions.length === 0 ? (
                      <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                        No catalog matches for &ldquo;{formItemQuery}&rdquo;. Submit or click above to save it as a custom item.
                      </div>
                    ) : (
                      filteredItemSuggestions.map((entry) => {
                        const isSelected = entry.name.toLowerCase() === formItem.toLowerCase();
                        return (
                          <button
                            key={entry.name}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setFormItem(entry.name);
                              setFormItemQuery(entry.name);
                              setItemDropdownOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors ${
                              isSelected
                                ? 'bg-teal-50 font-semibold text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                                : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="truncate">
                              {CATEGORY_EMOJI[formCategory]} {entry.name}
                            </span>
                            {entry.isCustom && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                                Custom
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="modal-req-qty"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Quantity
                  </label>
                  <input
                    id="modal-req-qty"
                    type="text"
                    value={formQuantity}
                    onChange={(e) => setFormQuantity(e.target.value)}
                    placeholder="e.g. 2 pcs, 5 kg"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-req-unit-cost"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Unit Cost ({currency})
                  </label>
                  <input
                    id="modal-req-unit-cost"
                    type="number"
                    min="0"
                    step="any"
                    value={formUnitCost}
                    onChange={(e) => setFormUnitCost(e.target.value)}
                    placeholder="0"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-req-total-amount"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Total Amount ({currency})
                  </label>
                  <input
                    id="modal-req-total-amount"
                    type="text"
                    readOnly
                    value={formatMoney(formCalculatedTotal, currency)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono font-bold tabular-nums text-teal-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-teal-300"
                  />
                  <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Auto: {formQtyCount} × {formatMoney(formUnitCostNum, currency)}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="modal-req-priority"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Priority
                  </label>
                  <select
                    id="modal-req-priority"
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as RequestPriority)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="Low">🟢 Low</option>
                    <option value="Normal">🟡 Normal</option>
                    <option value="Urgent">🔴 Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="modal-req-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Notes / Brand / Specification
                </label>
                <input
                  id="modal-req-notes"
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional brand, size, or store note..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none focus:ring-1 focus:ring-teal-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Submit Request</span>
                </button>
              </div>
            </form>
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
