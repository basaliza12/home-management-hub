import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  Heart,
  HeartHandshake,
  Home,
  Leaf,
  Mail,
  MapPin,
  Moon,
  Music,
  PiggyBank,
  Plus,
  Quote,
  Receipt,
  RefreshCw,
  ScrollText,
  ShoppingBasket,
  Shuffle,
  Sparkles,
  Sunrise,
  Trash2,
  UtensilsCrossed,
  Video,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATHOLIC_SAINTS_BY_MONTH_DAY,
  DAILY_AFFIRMATIONS,
  DAILY_CATHOLIC_READINGS,
  DAILY_MOTIVATIONAL_QUOTES,
  getSpiritualPrayersForDate,
} from '../data/householdCatalog';
import {
  ActiveTab,
  BillEntry,
  CurrencyCode,
  DailyLiturgyPayload,
  ExpenseEntry,
  FamilyEvent,
  FamilyMember,
  HouseholdRequest,
  HouseholdTask,
  HubPreferences,
  InventoryItem,
  MealPlanEntry,
  MeetingEntry,
  PrayerRequest,
  SaccoDepositEntry,
  SaccoLoanEntry,
  SaccoMemberWallet,
  ShoppingItem,
} from '../types/hub';
import {
  DAILY_READINGS_SYNC_INTERVAL_MS,
  buildDailyReadingsLinks,
  getCachedDailyReading,
  isReadingStale,
  subscribeDailyReadingsCache,
  syncDailyReadingsWindow,
  toLocalIsoDate,
} from '../utils/dailyReadings';
import {
  getDepositStatusForSaccoWeek,
  getSaccoIsoWeekInfo,
} from '../utils/notifications';
import { ensureHouseholdSaccoWallets } from '../utils/saccoWallets';
import { addDaysToLocalDateKey, formatMoney, toMonthKey } from '../utils/storage';

interface OverviewViewProps {
  householdName: string;
  familyMembers: FamilyMember[];
  activeMember?: FamilyMember;
  activeMemberId?: string;
  preferences?: HubPreferences;
  bills?: BillEntry[];
  expenses?: ExpenseEntry[];
  tasks?: HouseholdTask[];
  saccoWallets?: SaccoMemberWallet[];
  saccoDeposits?: SaccoDepositEntry[];
  saccoLoans?: SaccoLoanEntry[];
  requests?: HouseholdRequest[];
  meals?: MealPlanEntry[];
  shoppingList?: ShoppingItem[];
  inventory?: InventoryItem[];
  events?: FamilyEvent[];
  meetings?: MeetingEntry[];
  unreadMessagesCount?: number;
  currency?: CurrencyCode;
  monthlySpendingCap?: number;
  prayerRequests?: PrayerRequest[];
  onAddPrayerRequest?: (input: {
    intention: string;
    category?: PrayerRequest['category'];
  }) => void;
  onTogglePrayedRequest?: (id: string) => void;
  onDeletePrayerRequest?: (id: string) => void;
  onToggleTaskDone?: (taskId: string) => void;
  onOpenDailyReadings?: () => void;
  onOpenTab?: (tab: ActiveTab) => void;
}

const HERO_HOME_IMAGE = '/src/assets/images/overview_family_home_1795763977266.jpg';
const SCRIPTURE_IMAGE = '/src/assets/images/scripture_open_bible_1795763978027.jpg';

function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / 86_400_000);
}

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function OverviewView({
  householdName,
  familyMembers,
  activeMember: propActiveMember,
  activeMemberId,
  preferences,
  bills = [],
  expenses = [],
  tasks = [],
  saccoWallets = [],
  saccoDeposits = [],
  saccoLoans = [],
  requests = [],
  meals = [],
  shoppingList = [],
  inventory = [],
  events = [],
  meetings = [],
  unreadMessagesCount = 0,
  currency: propCurrency,
  monthlySpendingCap: propMonthlySpendingCap,
  prayerRequests = [],
  onAddPrayerRequest,
  onTogglePrayedRequest,
  onDeletePrayerRequest,
  onToggleTaskDone,
  onOpenDailyReadings,
  onOpenTab,
}: OverviewViewProps) {
  const activeMember = useMemo(
    () =>
      propActiveMember ??
      familyMembers.find((m) => m.id === activeMemberId) ??
      familyMembers.find((m) => m.isAdmin) ??
      familyMembers[0],
    [propActiveMember, familyMembers, activeMemberId]
  );

  const now = new Date();
  const dayOfYear = getDayOfYear(now);
  const formattedToday = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const currentHour = now.getHours();
  const isMorning = currentHour < 12;

  const spiritualPrayers = useMemo(() => getSpiritualPrayersForDate(now), [dayOfYear]);

  // Daily rotation offsets (default 0 = today's entry)
  const [readingOffset, setReadingOffset] = useState(0);
  const [affirmationOffset, setAffirmationOffset] = useState(0);
  const [quoteOffset, setQuoteOffset] = useState(0);

  // Unified Daily Spiritual prayer rotation (defaults to today's assigned weekday Saint's Prayer)
  const defaultPrayerIdx = now.getDay() % spiritualPrayers.length;
  const [prayerIndex, setPrayerIndex] = useState<number>(defaultPrayerIdx);
  const [prayerSelectionMode, setPrayerSelectionMode] = useState<'rotation' | 'random'>('rotation');
  const [isPrayerExpanded, setIsPrayerExpanded] = useState(false);
  const currentSpiritualPrayer = spiritualPrayers[prayerIndex] ?? spiritualPrayers[0];

  // Prayer Request add-on state
  const [prayerIntentionInput, setPrayerIntentionInput] = useState('');
  const [prayerCategoryInput, setPrayerCategoryInput] =
    useState<NonNullable<PrayerRequest['category']>>('Family Peace');

  const handleSubmitPrayerRequest = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prayerIntentionInput.trim();
    if (!cleaned || !onAddPrayerRequest) return;
    onAddPrayerRequest({
      intention: cleaned,
      category: prayerCategoryInput,
    });
    setPrayerIntentionInput('');
  };

  const handleStepSpiritualPrayer = (delta: number) => {
    const len = spiritualPrayers.length;
    setPrayerIndex((prev) => (((prev + delta) % len) + len) % len);
    setPrayerSelectionMode('rotation');
  };

  const handleRandomSpiritualPrayer = () => {
    const len = spiritualPrayers.length;
    if (len <= 1) return;
    let nextIdx = Math.floor(Math.random() * len);
    if (nextIdx === prayerIndex) {
      nextIdx = (prayerIndex + 1 + Math.floor(Math.random() * (len - 1))) % len;
    }
    setPrayerIndex(nextIdx);
    setPrayerSelectionMode('random');
  };

  // Image fallback guards
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [scriptureImgFailed, setScriptureImgFailed] = useState(false);

  const readingIdx =
    (((dayOfYear + readingOffset) % DAILY_CATHOLIC_READINGS.length) +
      DAILY_CATHOLIC_READINGS.length) %
    DAILY_CATHOLIC_READINGS.length;
  const currentReading = DAILY_CATHOLIC_READINGS[readingIdx];
  const selectedReadingDate = useMemo(
    () => new Date(now.getFullYear(), now.getMonth(), now.getDate() + readingOffset),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayOfYear, readingOffset]
  );
  const selectedReadingDateIso = toLocalIsoDate(selectedReadingDate);
  const [liveReading, setLiveReading] = useState<DailyLiturgyPayload | null>(
    () => getCachedDailyReading(selectedReadingDateIso) ?? null
  );
  const [syncingReading, setSyncingReading] = useState(false);

  useEffect(() => {
    const cached = getCachedDailyReading(selectedReadingDateIso) ?? null;
    setLiveReading(cached);

    const runSync = async (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!force && !isReadingStale(getCachedDailyReading(selectedReadingDateIso))) return;
      setSyncingReading(true);
      try {
        const res = await syncDailyReadingsWindow(selectedReadingDateIso, { forceRefresh: force });
        if (res) setLiveReading(res);
      } finally {
        setSyncingReading(false);
      }
    };

    void runSync(false);
    const interval = window.setInterval(() => void runSync(true), DAILY_READINGS_SYNC_INTERVAL_MS);
    const unsub = subscribeDailyReadingsCache((cache) => {
      if (cache[selectedReadingDateIso]) {
        setLiveReading(cache[selectedReadingDateIso]);
      }
    });
    return () => {
      window.clearInterval(interval);
      unsub();
    };
  }, [selectedReadingDateIso]);

  const readingLinks = useMemo(
    () => buildDailyReadingsLinks(selectedReadingDateIso),
    [selectedReadingDateIso]
  );
  const selectedMonthDayKey = `${String(selectedReadingDate.getMonth() + 1).padStart(2, '0')}-${String(
    selectedReadingDate.getDate()
  ).padStart(2, '0')}`;
  const calendarSaint = CATHOLIC_SAINTS_BY_MONTH_DAY[selectedMonthDayKey];
  const saintDetails = calendarSaint ?? currentReading.saint;
  const activeSaintName = saintDetails.name;
  const activeSaintMeta = `${saintDetails.feastTitle} · Patronage: ${saintDetails.patronage}`;
  const activeSaintBio = saintDetails.biography;

  const affirmationIdx =
    (((dayOfYear + affirmationOffset) % DAILY_AFFIRMATIONS.length) + DAILY_AFFIRMATIONS.length) %
    DAILY_AFFIRMATIONS.length;
  const currentAffirmation = DAILY_AFFIRMATIONS[affirmationIdx];

  const quoteIdx =
    (((dayOfYear + quoteOffset) % DAILY_MOTIVATIONAL_QUOTES.length) +
      DAILY_MOTIVATIONAL_QUOTES.length) %
    DAILY_MOTIVATIONAL_QUOTES.length;
  const currentQuote = DAILY_MOTIVATIONAL_QUOTES[quoteIdx];

  // Household-scoped Monthly Financial Summary (Current Month Spending vs Monthly Budget)
  const resolvedCurrency: CurrencyCode = propCurrency ?? preferences?.currency ?? 'UGX';
  const monthlyBudget = Math.max(
    0,
    propMonthlySpendingCap ?? preferences?.monthlySpendingCap ?? 0
  );
  const currentMonthKey = toMonthKey(now);
  const currentMonthLabel = now.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const financialSummary = useMemo(() => {
    const monthBills = bills.filter((b) => b.dueDate.startsWith(currentMonthKey));
    const monthExpenses = expenses.filter((e) => e.date.startsWith(currentMonthKey));

    const billsPaidTotal = monthBills.reduce((sum, b) => sum + b.amountPaid, 0);
    const pendingBillsTotal = monthBills.reduce(
      (sum, b) => sum + Math.max(0, b.amountDue - b.amountPaid),
      0
    );
    const expensesTotal = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
    const totalSpent = billsPaidTotal + expensesTotal;

    const rawPct = monthlyBudget > 0 ? Math.round((totalSpent / monthlyBudget) * 100) : 0;
    const barPct = monthlyBudget > 0 ? Math.min(100, (totalSpent / monthlyBudget) * 100) : 0;
    const remainingBudget = monthlyBudget - totalSpent;
    const isOverBudget = monthlyBudget > 0 && totalSpent > monthlyBudget;
    const isWarning = monthlyBudget > 0 && !isOverBudget && rawPct >= 80;

    return {
      billsPaidTotal,
      pendingBillsTotal,
      expensesTotal,
      totalSpent,
      rawPct,
      barPct,
      remainingBudget,
      isOverBudget,
      isWarning,
      transactionCount: monthBills.length + monthExpenses.length,
    };
  }, [bills, expenses, currentMonthKey, monthlyBudget]);

  // Household Tasks & Urgent Tasks (Due Date <= Today and Not Done)
  const todayStr = toLocalDateStr(now);
  const taskSummary = useMemo(() => {
    const activeTasks = tasks.filter((t) => t.status !== 'Done');
    const completedCount = tasks.length - activeTasks.length;
    const urgentTasks = activeTasks.filter(
      (t) => Boolean(t.dueDate) && t.dueDate <= todayStr
    );
    const sortedActiveTasks = [...activeTasks].sort((a, b) => {
      const aUrgent = Boolean(a.dueDate) && a.dueDate <= todayStr ? 0 : 1;
      const bUrgent = Boolean(b.dueDate) && b.dueDate <= todayStr ? 0 : 1;
      if (aUrgent !== bUrgent) return aUrgent - bUrgent;
      return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
    });
    return {
      totalCount: tasks.length,
      activeTasks: sortedActiveTasks,
      completedCount,
      urgentTasks,
    };
  }, [tasks, todayStr]);

  const upcomingBillsSummary = useMemo(() => {
    const sevenDaysOut = addDaysToLocalDateKey(todayStr, 7);
    const dueSoon = bills
      .filter((b) => b.status !== 'Paid' && Boolean(b.dueDate) && b.dueDate <= sevenDaysOut)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const overdueCount = dueSoon.filter((b) => b.dueDate < todayStr).length;
    const totalRemaining = dueSoon.reduce(
      (sum, b) => sum + Math.max(0, b.amountDue - b.amountPaid),
      0
    );
    return { dueSoon, overdueCount, totalRemaining };
  }, [bills, todayStr]);

  // One-Stop Home Sacco Snapshot
  const saccoSummary = useMemo(() => {
    const weekInfo = getSaccoIsoWeekInfo(now);
    const resolvedWallets = ensureHouseholdSaccoWallets(
      familyMembers,
      saccoWallets,
      saccoDeposits,
      saccoLoans
    );
    const totalPool = resolvedWallets.reduce((sum, w) => sum + w.availableBalance, 0);
    const myWallet = activeMember
      ? resolvedWallets.find((w) => w.memberId === activeMember.id)
      : undefined;
    const myWeekStatus =
      activeMember && activeMember.role !== 'System Administrator'
        ? getDepositStatusForSaccoWeek(
            activeMember.id,
            saccoDeposits,
            weekInfo.weekNumber,
            weekInfo.isoYear
          )
        : null;
    const pendingPopCount = saccoDeposits.filter((d) => d.status === 'Pending').length;
    const pendingLoanApprovals = saccoLoans.filter((l) => l.status === 'Pending Approval').length;

    return {
      weekNumber: weekInfo.weekNumber,
      walletCount: resolvedWallets.length,
      totalPool,
      myWallet,
      myWeekStatus,
      pendingPopCount,
      pendingLoanApprovals,
    };
  }, [familyMembers, saccoWallets, saccoDeposits, saccoLoans, activeMember, dayOfYear]);

  // One-Stop Household Operations Summary (Requests, Meals, Shopping/Stock, Calendar/Meetings)
  const opsSummary = useMemo(() => {
    const openRequests = requests.filter(
      (r) => r.status !== 'Purchased' && r.status !== 'Closed'
    );
    const urgentRequests = openRequests.filter((r) => r.priority === 'Urgent');
    const todaysMeals = meals.filter((m) => m.date === todayStr);
    const validatedMealsToday = todaysMeals.filter((m) => m.validated).length;
    const uncheckedShopping = shoppingList.filter((s) => !s.checked);
    const lowStockItems = inventory.filter((i) => i.quantity <= i.minThreshold);
    const upcomingEvents = events
      .filter((ev) => ev.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date));
    const upcomingMeetings = meetings
      .filter((mt) => mt.date >= todayStr && mt.status !== 'Completed')
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      openRequests,
      urgentRequests,
      todaysMeals,
      validatedMealsToday,
      uncheckedShopping,
      lowStockItems,
      nextEvent: upcomingEvents[0],
      upcomingEventsCount: upcomingEvents.length,
      nextMeeting: upcomingMeetings[0],
      upcomingMeetingsCount: upcomingMeetings.length,
    };
  }, [requests, meals, shoppingList, inventory, events, meetings, todayStr]);

  return (
    <div className="space-y-6">
      {/* Header Banner with Warm Family Home Photograph */}
      <div className="overflow-hidden rounded-xl border border-teal-200/80 dark:border-teal-800/70 bg-gradient-to-r from-teal-900 via-teal-800 to-indigo-900 text-white shadow-xs">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-4 px-6 py-5 lg:col-span-7">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-100">
                <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{householdName} · {formattedToday}</span>
              </p>
              <h1 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Household Command Center
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-teal-100/90 max-w-xl">
                One-stop hub for {householdName}: Sacco savings, household requests, daily tasks,
                bills, meal planning, family calendar, and daily devotions.
              </p>
            </div>
          </div>

          <div className="relative min-h-[160px] lg:col-span-5 lg:min-h-full bg-teal-950/40">
            {!heroImgFailed ? (
              <img
                src={HERO_HOME_IMAGE}
                alt={`Warm sunlit family living and dining room at ${householdName}`}
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover max-h-52 lg:max-h-none"
              />
            ) : (
              <div className="flex h-full min-h-[160px] flex-col items-center justify-center bg-gradient-to-br from-teal-800 to-indigo-900 p-6 text-center">
                <Home className="h-8 w-8 text-teal-200" aria-hidden="true" />
                <p className="mt-2 font-display text-xs font-semibold text-teal-100">
                  {householdName}
                </p>
              </div>
            )}
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-teal-900/60 via-transparent to-transparent hidden lg:block"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {/* Read-only Residence Location Summary (managed solely by System Administrator) */}
      {preferences?.residenceSetupCompleted && preferences.residenceAddress && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-100 bg-teal-50/50 px-4 py-2.5 text-xs text-teal-950 dark:border-teal-900/50 dark:bg-teal-950/20 dark:text-teal-200">
          <MapPin className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span>
            <strong>{householdName}</strong> · Location: {preferences.residenceAddress}
          </span>
        </div>
      )}

      {/* One-Stop Household Quick Launcher */}
      {onOpenTab && (
        <section
          aria-label="Quick household shortcuts"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs"
        >
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {[
              {
                tab: 'sacco' as ActiveTab,
                label: 'Home Sacco',
                icon: PiggyBank,
                accent: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800/70',
                badge:
                  saccoSummary.myWeekStatus === 'Missing'
                    ? `Wk ${saccoSummary.weekNumber} Due`
                    : saccoSummary.pendingPopCount > 0
                    ? `${saccoSummary.pendingPopCount} POP`
                    : undefined,
              },
              {
                tab: 'requests' as ActiveTab,
                label: 'Requests',
                icon: ClipboardList,
                accent: 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border-violet-200/80 dark:border-violet-800/70',
                badge: opsSummary.openRequests.length > 0 ? String(opsSummary.openRequests.length) : undefined,
              },
              {
                tab: 'tasks' as ActiveTab,
                label: 'Tasks',
                icon: CheckSquare,
                accent: 'text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border-teal-200/80 dark:border-teal-800/70',
                badge: taskSummary.activeTasks.length > 0 ? String(taskSummary.activeTasks.length) : undefined,
              },
              {
                tab: 'bills' as ActiveTab,
                label: 'Bills',
                icon: Receipt,
                accent: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800/70',
                badge: upcomingBillsSummary.dueSoon.length > 0 ? String(upcomingBillsSummary.dueSoon.length) : undefined,
              },
              {
                tab: 'meals' as ActiveTab,
                label: 'Meals',
                icon: UtensilsCrossed,
                accent: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-800/70',
                badge: opsSummary.todaysMeals.length > 0 ? `${opsSummary.todaysMeals.length} today` : undefined,
              },
              {
                tab: 'inventory' as ActiveTab,
                label: 'Shopping & Stock',
                icon: ShoppingBasket,
                accent: 'text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/50 border-cyan-200/80 dark:border-cyan-800/70',
                badge:
                  opsSummary.lowStockItems.length > 0
                    ? `${opsSummary.lowStockItems.length} low`
                    : opsSummary.uncheckedShopping.length > 0
                    ? String(opsSummary.uncheckedShopping.length)
                    : undefined,
              },
              {
                tab: 'calendar' as ActiveTab,
                label: 'Calendar',
                icon: CalendarDays,
                accent: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-800/70',
                badge: opsSummary.upcomingEventsCount > 0 ? String(opsSummary.upcomingEventsCount) : undefined,
              },
              {
                tab: 'meetings' as ActiveTab,
                label: 'Meetings',
                icon: Video,
                accent: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200/80 dark:border-indigo-800/70',
                badge: opsSummary.upcomingMeetingsCount > 0 ? String(opsSummary.upcomingMeetingsCount) : undefined,
              },
              {
                tab: 'mailbox' as ActiveTab,
                label: 'Mailbox',
                icon: Mail,
                accent: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border-sky-200/80 dark:border-sky-800/70',
                badge: unreadMessagesCount > 0 ? String(unreadMessagesCount) : undefined,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onOpenTab(item.tab)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-all hover:shadow-xs whitespace-nowrap shrink-0 ${item.accent}`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="rounded bg-white/90 dark:bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* One-Stop Row: Home Sacco Snapshot + Household Essentials */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Home Sacco & Wallet Status */}
        <section
          aria-label="Home Sacco Status"
          className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-3 border-b border-amber-100 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20 px-5 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-700 text-white shrink-0">
                <PiggyBank className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-800 dark:text-amber-300 truncate">
                  Week {saccoSummary.weekNumber} · {saccoSummary.walletCount} Active Member Wallets
                </p>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  Home Sacco &amp; Savings
                </h2>
              </div>
            </div>
            {onOpenTab && (
              <button
                type="button"
                onClick={() => onOpenTab('sacco')}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-700 hover:bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Sacco</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="p-5 space-y-4">
            {saccoSummary.myWallet ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    My Wallet ({saccoSummary.myWallet.walletNumber})
                  </span>
                  <strong className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(saccoSummary.myWallet.availableBalance, resolvedCurrency)}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    3x Borrowing Limit
                  </span>
                  <strong className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-teal-800 dark:text-teal-300">
                    {formatMoney(saccoSummary.myWallet.availableBalance * 3, resolvedCurrency)}
                  </strong>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Week {saccoSummary.weekNumber} Status
                  </span>
                  <strong
                    className={`mt-0.5 inline-block text-sm font-bold ${
                      saccoSummary.myWeekStatus === 'Approved'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : saccoSummary.myWeekStatus === 'Pending'
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {saccoSummary.myWeekStatus === 'Approved'
                      ? 'Logged & Verified'
                      : saccoSummary.myWeekStatus === 'Pending'
                      ? 'POP Pending'
                      : 'Weekly Tier Due'}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Total Family Pool
                  </span>
                  <strong className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(saccoSummary.totalPool, resolvedCurrency)}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Active Wallets
                  </span>
                  <strong className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-teal-800 dark:text-teal-300">
                    {saccoSummary.walletCount}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Pending Actions
                  </span>
                  <strong className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {saccoSummary.pendingPopCount + saccoSummary.pendingLoanApprovals}
                  </strong>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs text-slate-600 dark:text-slate-400">
              <span className="tabular-nums">
                Total Pool:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {formatMoney(saccoSummary.totalPool, resolvedCurrency)}
                </strong>
              </span>
              <span className="tabular-nums">
                Pending POPs: <strong className="font-mono text-amber-700 dark:text-amber-400">{saccoSummary.pendingPopCount}</strong> · Loans Waiting:{' '}
                <strong className="font-mono text-teal-700 dark:text-teal-400">{saccoSummary.pendingLoanApprovals}</strong>
              </span>
            </div>
          </div>
        </section>

        {/* Household Essentials Overview */}
        <section
          aria-label="Household Essentials Overview"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-800 text-white shrink-0">
                <Home className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Requests, meals, stock &amp; family schedule at a glance
                </p>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Home Essentials Pulse
                </h2>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
            <div className="p-4 space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
              <button
                type="button"
                onClick={() => onOpenTab?.('requests')}
                className="w-full text-left flex items-start justify-between gap-2 pb-3 group"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-400">
                    Requests
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-800 dark:group-hover:text-teal-300">
                    {opsSummary.openRequests.length} active
                    {opsSummary.urgentRequests.length > 0 ? ` (${opsSummary.urgentRequests.length} urgent)` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {opsSummary.openRequests[0]
                      ? `Next: ${opsSummary.openRequests[0].item}`
                      : 'All household requests fulfilled'}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-700 shrink-0 mt-1" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onOpenTab?.('inventory')}
                className="w-full text-left flex items-start justify-between gap-2 pt-3 group"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                    Shopping &amp; Stock
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-800 dark:group-hover:text-teal-300">
                    {opsSummary.uncheckedShopping.length} to buy · {opsSummary.lowStockItems.length} low stock
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {opsSummary.lowStockItems[0]
                      ? `Restock: ${opsSummary.lowStockItems[0].name}`
                      : 'Pantry stock levels healthy'}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-700 shrink-0 mt-1" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
              <button
                type="button"
                onClick={() => onOpenTab?.('meals')}
                className="w-full text-left flex items-start justify-between gap-2 pb-3 group"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Today&apos;s Meals
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-800 dark:group-hover:text-teal-300">
                    {opsSummary.todaysMeals.length > 0
                      ? `${opsSummary.todaysMeals.length} planned (${opsSummary.validatedMealsToday} validated)`
                      : 'No meals logged today'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {opsSummary.todaysMeals[0]
                      ? `${opsSummary.todaysMeals[0].slot}: ${opsSummary.todaysMeals[0].dishName}`
                      : 'Open Meal Planner to schedule dishes'}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-700 shrink-0 mt-1" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onOpenTab?.(opsSummary.nextMeeting ? 'meetings' : 'calendar')}
                className="w-full text-left flex items-start justify-between gap-2 pt-3 group"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                    Schedule &amp; Meetings
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-800 dark:group-hover:text-teal-300">
                    {opsSummary.nextEvent
                      ? opsSummary.nextEvent.title
                      : opsSummary.nextMeeting
                      ? opsSummary.nextMeeting.title
                      : 'No upcoming events'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                    {opsSummary.nextEvent
                      ? `${opsSummary.nextEvent.date} · ${opsSummary.nextEvent.time}`
                      : opsSummary.nextMeeting
                      ? `${opsSummary.nextMeeting.date} · ${opsSummary.nextMeeting.time}`
                      : `${opsSummary.upcomingEventsCount} events · ${opsSummary.upcomingMeetingsCount} meetings`}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-700 shrink-0 mt-1" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Daily Reading Banner */}
      <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-gradient-to-r from-teal-900 via-teal-900 to-indigo-950 p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-amber-200 shrink-0 border border-white/20">
            {isMorning ? <Sunrise className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-teal-800/80 px-2.5 py-0.5 text-[11px] font-semibold text-teal-100 border border-teal-600/50">
                {isMorning ? 'Morning Prayer Time' : 'Evening Prayer Time'}
              </span>
              <span className="text-xs text-teal-200">
                {formattedToday}
              </span>
            </div>
            <h3 className="font-display mt-1 text-sm font-bold text-white">
              Today&apos;s Reading: {currentReading.liturgicalContext} ({currentReading.gospelCitation})
            </h3>
            <p className="mt-1 text-xs text-teal-100 line-clamp-1 italic">
              &ldquo;{currentReading.gospelText}&rdquo;
            </p>
          </div>
        </div>
        {onOpenDailyReadings && (
          <button
            type="button"
            onClick={onOpenDailyReadings}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-teal-950 hover:bg-teal-50 shadow-sm transition-colors whitespace-nowrap"
          >
            <span>Open Prayers &amp; Readings</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Household Operational Snapshot: Monthly Financial Summary + Household Tasks (Urgent Indicator) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Monthly Financial Summary Widget */}
        <section
          aria-label="Monthly Financial Summary"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-800 text-white shrink-0">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {currentMonthLabel} · {householdName}
                  </p>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    Monthly Financial Summary
                  </h2>
                </div>
              </div>
              {onOpenTab && Boolean(activeMember?.isAdmin) && (
                <button
                  type="button"
                  onClick={() => onOpenTab('analytics')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>View Finances</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total Spending
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(financialSummary.totalSpent, resolvedCurrency)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Monthly Budget
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-700 dark:text-slate-300">
                    {monthlyBudget > 0 ? formatMoney(monthlyBudget, resolvedCurrency) : 'Not Set'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div
                  className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  role="progressbar"
                  aria-valuenow={Math.min(100, financialSummary.rawPct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Monthly spending versus budget"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      financialSummary.isOverBudget
                        ? 'bg-red-600'
                        : financialSummary.isWarning
                        ? 'bg-amber-500'
                        : 'bg-teal-700 dark:bg-teal-500'
                    }`}
                    style={{ width: `${financialSummary.barPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  {monthlyBudget > 0 ? (
                    financialSummary.isOverBudget ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-400">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Over budget by{' '}
                          <span className="font-mono tabular-nums">
                            {formatMoney(Math.abs(financialSummary.remainingBudget), resolvedCurrency)}
                          </span>{' '}
                          ({financialSummary.rawPct}% used)
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          financialSummary.isWarning
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          <span className="font-mono tabular-nums">
                            {formatMoney(financialSummary.remainingBudget, resolvedCurrency)}
                          </span>{' '}
                          remaining ({financialSummary.rawPct}% used)
                        </span>
                      </span>
                    )
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      {Boolean(activeMember?.isAdmin)
                        ? 'Configure a monthly budget cap in Spending Analytics or Settings'
                        : 'Monthly budget cap is managed by the Household Admin'}
                    </span>
                  )}

                  <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    {financialSummary.rawPct}%
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Paid Bills:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                    {formatMoney(financialSummary.billsPaidTotal, resolvedCurrency)}
                  </strong>
                </span>
                <span>
                  Expenses:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                    {formatMoney(financialSummary.expensesTotal, resolvedCurrency)}
                  </strong>
                </span>
                <span>
                  Pending Bills:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                    {formatMoney(financialSummary.pendingBillsTotal, resolvedCurrency)}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Household Tasks Widget with Urgent Tasks Red Badge */}
        <section
          aria-label="Household Tasks"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 dark:bg-slate-700 text-white shrink-0">
                  <CheckSquare className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    <span className="font-mono tabular-nums">{taskSummary.activeTasks.length}</span>{' '}
                    active ·{' '}
                    <span className="font-mono tabular-nums">{taskSummary.completedCount}</span>{' '}
                    completed
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                      Household Tasks
                    </h2>
                    {taskSummary.urgentTasks.length > 0 && (
                      <span
                        data-testid="urgent-tasks-badge"
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300 whitespace-nowrap"
                      >
                        <AlertTriangle className="h-3 w-3 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                        <span>Urgent:</span>
                        <span className="font-mono tabular-nums">
                          {taskSummary.urgentTasks.length}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {onOpenTab && (
                <button
                  type="button"
                  onClick={() => onOpenTab('tasks')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Tasks</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="p-5 sm:p-6">
              {taskSummary.activeTasks.length === 0 ? (
                <div className="py-6 text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No active household tasks pending for {householdName}.
                  </p>
                  {onOpenTab && (
                    <button
                      type="button"
                      onClick={() => onOpenTab('tasks')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-900 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Schedule First Task</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {taskSummary.activeTasks.slice(0, 5).map((task) => {
                    const isOverdue = Boolean(task.dueDate) && task.dueDate < todayStr;
                    const isDueToday = task.dueDate === todayStr;
                    const isUrgentDue = isOverdue || isDueToday;

                    return (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {onToggleTaskDone && (
                            <button
                              type="button"
                              onClick={() => onToggleTaskDone(task.id)}
                              aria-label={`Mark "${task.title}" done`}
                              title="Mark task done"
                              className="flex h-5 w-5 items-center justify-center rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-400 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 transition-colors shrink-0"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {task.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {task.assignedTo} · {task.category} · {task.status}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isUrgentDue ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300 whitespace-nowrap">
                              <AlertTriangle className="h-3 w-3 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                              <span>{isOverdue ? 'Past Due' : 'Due Today'}</span>
                            </span>
                          ) : (
                            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              Due {task.dueDate || '—'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {taskSummary.activeTasks.length > 5 && onOpenTab && (
                    <div className="pt-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenTab('tasks')}
                        className="text-xs font-semibold text-teal-800 dark:text-teal-300 hover:underline"
                      >
                        View all {taskSummary.activeTasks.length} active tasks →
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Upcoming & Overdue Bills (Next 7 Days) */}
      <section
        aria-label="Upcoming and Overdue Bills"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums">{upcomingBillsSummary.dueSoon.length}</span>{' '}
                unpaid in next 7 days
                {upcomingBillsSummary.overdueCount > 0 && (
                  <>
                    {' · '}
                    <span className="font-semibold text-red-700 dark:text-red-400 font-mono tabular-nums">
                      {upcomingBillsSummary.overdueCount} overdue
                    </span>
                  </>
                )}
                {upcomingBillsSummary.totalRemaining > 0 && (
                  <>
                    {' · Remaining: '}
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {formatMoney(upcomingBillsSummary.totalRemaining, resolvedCurrency)}
                    </span>
                  </>
                )}
              </p>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Upcoming &amp; Overdue Bills
              </h2>
            </div>
          </div>

          {onOpenTab && (
            <button
              type="button"
              onClick={() => onOpenTab('bills')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Manage Bills</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {upcomingBillsSummary.dueSoon.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All household bills due in the next 7 days are settled.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingBillsSummary.dueSoon.slice(0, 5).map((bill) => {
                const isOverdue = bill.dueDate < todayStr;
                const isDueToday = bill.dueDate === todayStr;
                const remaining = Math.max(0, bill.amountDue - bill.amountPaid);
                return (
                  <div
                    key={bill.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {bill.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {bill.category} · {bill.requestedBy ?? 'Head of Household'} ·{' '}
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            isOverdue
                              ? 'text-red-700 dark:text-red-400'
                              : isDueToday
                              ? 'text-amber-700 dark:text-amber-400'
                              : ''
                          }`}
                        >
                          {isOverdue ? `Overdue (${bill.dueDate})` : isDueToday ? 'Due Today' : `Due ${bill.dueDate}`}
                        </span>
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                      {formatMoney(remaining > 0 ? remaining : bill.amountDue, resolvedCurrency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Unified Daily Spiritual Widget */}
      <section
        aria-label="Daily Spiritual"
        className="rounded-xl border border-indigo-200/90 dark:border-indigo-900/60 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/60 dark:bg-indigo-950/30 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-indigo-800 dark:text-indigo-300">
              {prayerSelectionMode === 'random' ? 'Random Selection' : 'Fixed Daily Rotation'} ·{' '}
              {currentSpiritualPrayer.tradition} ·{' '}
              <span className="font-mono tabular-nums">
                {prayerIndex + 1}/{spiritualPrayers.length}
              </span>
            </p>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Daily Spiritual
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRandomSpiritualPrayer}
              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-200 hover:bg-indigo-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Random</span>
            </button>
            <button
              type="button"
              onClick={() => handleStepSpiritualPrayer(-1)}
              aria-label="Previous spiritual prayer"
              className="rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 p-1.5 text-indigo-900 dark:text-indigo-200 hover:bg-indigo-50 dark:hover:bg-slate-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {(prayerIndex !== defaultPrayerIdx || prayerSelectionMode === 'random') && (
              <button
                type="button"
                onClick={() => {
                  setPrayerIndex(defaultPrayerIdx);
                  setPrayerSelectionMode('rotation');
                }}
                className="rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-200 hover:bg-indigo-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={() => handleStepSpiritualPrayer(1)}
              aria-label="Next spiritual prayer"
              className="rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 p-1.5 text-indigo-900 dark:text-indigo-200 hover:bg-indigo-50 dark:hover:bg-slate-700"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Prayer Selector Strip */}
        <div
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 px-5 py-2.5 bg-slate-50/50 dark:bg-slate-900/60"
          role="tablist"
          aria-label="Select prayer"
        >
          {spiritualPrayers.map((prayer, idx) => {
            const isSelected = idx === prayerIndex;
            const isAssignedToday = prayer.assignedDayOfWeek === now.getDay() && idx < 7;
            const dayTag =
              idx < 7 && prayer.assignedWeekday ? `${prayer.assignedWeekday.slice(0, 3)} · ` : '';
            return (
              <button
                key={prayer.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setPrayerIndex(idx);
                  setPrayerSelectionMode('rotation');
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'border-indigo-700 bg-indigo-700 text-white'
                    : isAssignedToday
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 hover:bg-amber-100/70'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-700'
                }`}
              >
                {dayTag}
                {prayer.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Selected Prayer Content with Expand Toggle */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {currentSpiritualPrayer.occasion}
            </p>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {currentSpiritualPrayer.title}
            </h3>
          </div>

          {!isPrayerExpanded ? (
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 italic">
              &ldquo;{currentSpiritualPrayer.excerpt}&rdquo;
            </p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {currentSpiritualPrayer.paragraphs.map((paragraph, pIdx) => (
                  <p key={pIdx} className={pIdx === 0 ? 'italic' : ''}>
                    {paragraph}
                  </p>
                ))}
              </div>
              <div className="border-t border-indigo-100 dark:border-slate-800 pt-3">
                <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-300">
                  Family Devotion Note
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {currentSpiritualPrayer.reflection}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-3">
            <button
              type="button"
              aria-expanded={isPrayerExpanded}
              onClick={() => setIsPrayerExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 px-3.5 py-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              {isPrayerExpanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Collapse</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Expand</span>
                </>
              )}
            </button>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isPrayerExpanded
                ? 'Showing full prayer text and reflection'
                : 'Click Expand to read the full prayer text'}
            </span>
          </div>

          {/* Family Prayer Requests Add-On */}
          <div className="border-t border-indigo-100 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Heart className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  <span>Family Prayer Requests</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Share a family intention to remember during Morning and Evening prayers
                </p>
              </div>
              <span className="font-mono tabular-nums text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                {prayerRequests.length} active
              </span>
            </div>

            {onAddPrayerRequest && (
              <form
                onSubmit={handleSubmitPrayerRequest}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <select
                  aria-label="Prayer request category"
                  value={prayerCategoryInput}
                  onChange={(e) =>
                    setPrayerCategoryInput(e.target.value as NonNullable<PrayerRequest['category']>)
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-indigo-700 focus:outline-none sm:w-40 shrink-0"
                >
                  <option value="Family Peace">Family Peace</option>
                  <option value="Healing">Healing</option>
                  <option value="Thanksgiving">Thanksgiving</option>
                  <option value="Guidance">Guidance</option>
                  <option value="Provision">Provision</option>
                </select>
                <input
                  type="text"
                  value={prayerIntentionInput}
                  onChange={(e) => setPrayerIntentionInput(e.target.value)}
                  placeholder="Write a prayer intention for the family..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!prayerIntentionInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Intention</span>
                </button>
              </form>
            )}

            {prayerRequests.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                No prayer intentions added yet. Add a family intention above to lift up together.
              </p>
            ) : (
              <div className="space-y-2">
                {prayerRequests.map((req) => {
                  const hasPrayed = activeMemberId
                    ? req.prayedByMemberIds.includes(activeMemberId)
                    : false;
                  const canDelete = Boolean(
                    activeMember?.isAdmin || (activeMemberId && req.authorId === activeMemberId)
                  );
                  return (
                    <div
                      key={req.id}
                      className="flex flex-col gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {req.intention}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {req.category || 'Family Peace'} · Requested by {req.authorName} ·{' '}
                          <span className="font-mono tabular-nums">{req.createdAt.slice(0, 10)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onTogglePrayedRequest && (
                          <button
                            type="button"
                            onClick={() => onTogglePrayedRequest(req.id)}
                            aria-pressed={hasPrayed}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              hasPrayed
                                ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Heart
                              className={`h-3 w-3 ${hasPrayed ? 'fill-current' : ''}`}
                              aria-hidden="true"
                            />
                            <span className="font-mono tabular-nums">
                              Prayed ({req.prayedByMemberIds.length})
                            </span>
                          </button>
                        )}
                        {onDeletePrayerRequest && canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeletePrayerRequest(req.id)}
                            aria-label="Delete prayer request"
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Dashboard Grid: Daily Catholic Scriptures + Daily Affirmations + Daily Motivational Quotes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Daily Catholic Readings & Saint of the Day */}
        <section
          aria-label="Daily Catholic Readings and Saint of the Day"
          className="lg:col-span-2 rounded-xl border border-amber-200/90 dark:border-amber-900/50 bg-gradient-to-b from-amber-50/70 via-white to-white dark:from-amber-950/20 dark:via-slate-900 dark:to-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-amber-200/60 dark:border-amber-900/40 bg-amber-50/70 dark:bg-amber-950/30 px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-300 truncate">
                    {selectedReadingDate.toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    · {liveReading?.liturgicalTitle || currentReading.liturgicalContext}
                  </p>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Daily Catholic Readings &amp; Saint of the Day
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSyncingReading(true);
                    void syncDailyReadingsWindow(selectedReadingDateIso, { forceRefresh: true })
                      .then((res) => {
                        if (res) setLiveReading(res);
                      })
                      .finally(() => setSyncingReading(false));
                  }}
                  disabled={syncingReading}
                  title="Synchronize today's Catholic readings"
                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3 w-3 ${syncingReading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{syncingReading ? 'Syncing' : 'Sync'}</span>
                </button>
                {onOpenDailyReadings && (
                  <button
                    type="button"
                    onClick={onOpenDailyReadings}
                    className="mr-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    Open Prayers &amp; Readings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReadingOffset((o) => o - 1)}
                  aria-label="Previous day readings"
                  className="rounded-md border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-800 p-1.5 text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {readingOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => setReadingOffset(0)}
                    className="rounded-md border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-slate-700"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReadingOffset((o) => o + 1)}
                  aria-label="Next day readings"
                  className="rounded-md border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-800 p-1.5 text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-slate-700"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="relative h-40 w-full overflow-hidden border-b border-amber-100 dark:border-amber-900/40 bg-amber-50 dark:bg-slate-800">
              {!scriptureImgFailed ? (
                <img
                  src={SCRIPTURE_IMAGE}
                  alt="Open Catholic Bible in morning light on an oak table"
                  referrerPolicy="no-referrer"
                  onError={() => setScriptureImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center bg-gradient-to-r from-amber-100 to-amber-50 dark:from-amber-950/50 dark:to-slate-900">
                  <BookOpen className="h-8 w-8 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                </div>
              )}
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-amber-950/30 via-transparent to-transparent"
                aria-hidden="true"
              />
            </div>

            <div className="p-6 space-y-4">
              {/* Mass Readings Breakdown (Synced live when online, cached offline) */}
              <div className="space-y-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                    <ScrollText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>First Reading · {liveReading?.firstReading.citation || currentReading.firstReadingCitation}</span>
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300 line-clamp-4">
                    &ldquo;{liveReading?.firstReading.text || currentReading.firstReadingText}&rdquo;
                  </p>
                </div>

                <div className="border-t border-amber-100 dark:border-slate-800 pt-2.5">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                    <Music className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Responsorial Psalm · {liveReading?.psalm.citation || currentReading.psalmCitation}</span>
                  </p>
                  <p className="mt-0.5 text-xs italic text-slate-700 dark:text-slate-300">
                    {liveReading?.psalm.response
                      ? `R. ${liveReading.psalm.response}`
                      : liveReading?.psalm.text
                      ? liveReading.psalm.text.slice(0, 180)
                      : `R. ${currentReading.psalmResponse}`}
                  </p>
                </div>

                {(liveReading ? liveReading.secondReading : currentReading.secondReadingCitation && currentReading.secondReadingText) && (
                  <div className="border-t border-amber-100 dark:border-slate-800 pt-2.5">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                      <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Second Reading · {liveReading?.secondReading?.citation || currentReading.secondReadingCitation}</span>
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300 line-clamp-3">
                      &ldquo;{liveReading?.secondReading?.text || currentReading.secondReadingText}&rdquo;
                    </p>
                  </div>
                )}

                <div className="border-t border-amber-100 dark:border-slate-800 pt-2.5">
                  <p className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-amber-900 dark:text-amber-200">
                    <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Gospel · {liveReading?.gospel.citation || currentReading.gospelCitation}</span>
                  </p>
                  <blockquote className="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200 italic line-clamp-4">
                    &ldquo;{liveReading?.gospel.text || currentReading.gospelText}&rdquo;
                  </blockquote>
                </div>
              </div>

              {/* Official Daily Readings Links & Sync Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 px-3.5 py-2.5 text-xs">
                <span className="text-slate-600 dark:text-slate-400">
                  {liveReading?.syncedAt
                    ? `Auto-synced ${new Date(liveReading.syncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })} (every 30m)`
                    : 'Daily Readings Links'}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={liveReading?.usccbLink || readingLinks.usccbLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline dark:text-amber-300"
                  >
                    <span>USCCB Daily Readings</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <a
                    href={liveReading?.universalisLink || readingLinks.universalisLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline dark:text-teal-300"
                  >
                    <span>Universalis Mass</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>

              <div className="rounded-lg border border-amber-100 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/25 p-3.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                  <Leaf className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Family Reflection</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {currentReading.familyReflection}
                </p>
              </div>

              {/* Saint of the Day */}
              <div className="rounded-lg border border-amber-200/80 dark:border-amber-800/50 bg-gradient-to-r from-amber-50/70 to-orange-50/40 dark:from-amber-950/35 dark:to-orange-950/25 p-3.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950 dark:text-amber-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
                  <span>Saint of the Day · {activeSaintName}</span>
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300/90">{activeSaintMeta}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">{activeSaintBio}</p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Daily Affirmations */}
        <section
          aria-label="Daily Affirmations"
          className="rounded-xl border border-emerald-200/90 dark:border-emerald-900/50 bg-gradient-to-b from-emerald-50/70 via-white to-white dark:from-emerald-950/20 dark:via-slate-900 dark:to-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-emerald-200/60 dark:border-emerald-900/40 bg-emerald-50/70 dark:bg-emerald-950/30 px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
                  <HeartHandshake className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300 truncate">
                    Focus · {currentAffirmation.focus}
                  </p>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Daily Affirmations
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setAffirmationOffset((o) => o - 1)}
                  aria-label="Previous affirmation"
                  className="rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-800 p-1.5 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {affirmationOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => setAffirmationOffset(0)}
                    className="rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-slate-700"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAffirmationOffset((o) => o + 1)}
                  aria-label="Next affirmation"
                  className="rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-800 p-1.5 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-slate-700"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="font-display text-base font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                {currentAffirmation.statement}
              </p>
              <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/25 p-3.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                  <Leaf className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Today&apos;s Practice</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {currentAffirmation.practice}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Daily Motivational Quotes */}
        <section
          aria-label="Daily Motivational Quotes"
          className="rounded-xl border border-rose-200/90 dark:border-rose-900/50 bg-gradient-to-b from-rose-50/70 via-white to-white dark:from-rose-950/20 dark:via-slate-900 dark:to-slate-900 overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-rose-200/60 dark:border-rose-900/40 bg-rose-50/70 dark:bg-rose-950/30 px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-700 text-white shrink-0">
                  <Quote className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-rose-800 dark:text-rose-300 truncate">
                    Theme · {currentQuote.theme}
                  </p>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Daily Motivational Quotes
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setQuoteOffset((o) => o - 1)}
                  aria-label="Previous quote"
                  className="rounded-md border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-800 p-1.5 text-rose-900 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {quoteOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => setQuoteOffset(0)}
                    className="rounded-md border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-rose-900 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-slate-700"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQuoteOffset((o) => o + 1)}
                  aria-label="Next quote"
                  className="rounded-md border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-800 p-1.5 text-rose-900 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-slate-700"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <blockquote className="font-display text-base font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                &ldquo;{currentQuote.quote}&rdquo;
              </blockquote>
              <p className="border-t border-rose-100 dark:border-slate-800 pt-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
                — {currentQuote.author}
              </p>
            </div>
          </div>
        </section>
      </div>

    </div>
  );
}
