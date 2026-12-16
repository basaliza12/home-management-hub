import { onAuthStateChanged, type User } from 'firebase/auth';
import { Bell, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivateAccountView } from './components/ActivateAccountView';
import { AdminDashboard } from './components/AdminDashboard';
import { BillsUtilitiesView } from './components/BillsUtilitiesView';
import { DailyReadingsView } from './components/DailyReadingsView';
import { AppError, ErrorDisplay, normalizeAppError, NormalizeErrorOptions } from './components/ErrorDisplay';
import { FamilyCalendarView } from './components/FamilyCalendarView';
import { FamilyDirectoryView } from './components/FamilyDirectoryView';
import { FamilySocialView } from './components/FamilySocialView';
import { FinancesHubView, FinancesSubTab } from './components/FinancesHubView';
import { HouseholdRequestsView } from './components/HouseholdRequestsView';
import { LoginView } from './components/LoginView';
import { MailboxView } from './components/MailboxView';
import { MealPlannerView } from './components/MealPlannerView';
import { OverviewView } from './components/OverviewView';
import { SettingsView } from './components/SettingsView';
import { ShoppingInventoryView } from './components/ShoppingInventoryView';
import { SidebarNav } from './components/SidebarNav';
import { MeetingsView } from './components/MeetingsView';
import { TaskManagerView } from './components/TaskManagerView';
import { SaccoView } from './components/SaccoView';
import { TopBar } from './components/TopBar';
import { VideoCallModal } from './components/VideoCallModal';
import {
  createPublishedProductionState,
  DEFAULT_HOUSEHOLD_RECIPES,
  getDefaultMemberRights,
  HOUSEHOLD_CATALOG,
  isDadMember,
  isMumMember,
  syncMemberBirthdaysToEvents,
} from './data/householdCatalog';
import {
  auth,
  cleanupExtraHouseholdsAndDuplicatesInFirestore,
  deleteMemberFromFirestore,
  deleteSaccoWalletFromFirestore,
  isFirebaseAdminEmail,
  signInWithGoogleForCloudSync,
  signOutFirebaseAuth,
  subscribeToFirestoreMembers,
  subscribeToFirestoreSaccoWallets,
  syncAllMembersToFirestore,
  syncAllSaccoWalletsToFirestore,
  syncMemberPresenceToFirestore,
  syncMemberToFirestore,
  syncSaccoWalletToFirestore,
} from './firebase';
import { useOfflineSync } from './hooks/useOfflineSync';
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from './lib/supabase';
import {
  fetchMultiHouseholdStoreFromSupabase,
  mapRowToFamilyMember,
  persistMultiHouseholdStoreToSupabase,
  subscribeToSupabaseRealtime,
  syncMemberPresenceToSupabase,
} from './lib/supabaseSync';
import {
  createPinRecord,
  findMemberByIdentifier,
  generateMemberEmail,
  generateTemporaryPin,
  getAppBaseUrl,
  isRegisteredEmail,
  isSystemAdminMember,
  isValidPinFormat,
  verifyMemberPin,
} from './utils/auth';
import { buildBudgetThresholdNotifications } from './utils/budgetAlerts';
import { upsertDeviceSyncRecord } from './utils/deviceSync';
import {
  createNewHouseholdWorkspace,
  enforceSingleMainHouseholdStore,
  ensureSystemAdminInStore,
  findHeadOfHouseholdAdmin,
  findHouseholdForMemberOrInvite,
  findSystemAdminInStore,
  getHouseholdAssignedAdmin,
  hasCachedOfflineMultiStore,
  isAdminIdentifierAvailable,
  loadMultiHouseholdStore,
  saveMultiHouseholdStore,
} from './utils/households';
import {
  createDefaultNotificationPrefs,
  getBrowserNotificationPermission,
  getDepositStatusForSaccoWeek,
  getEffectiveNotificationPrefs,
  getMembersMissingWeeklySaccoDeposit,
  getSaccoIsoWeekInfo,
  isNotificationVisibleToMember,
  NOTIFICATION_CATEGORY_META,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from './utils/notifications';
import {
  areSaccoWalletsEqual,
  ensureHouseholdSaccoWallets,
  isSaccoWalletEligibleMember,
} from './utils/saccoWallets';
import {
  AccentTheme,
  ActiveTab,
  AuditLogEntry,
  BillEntry,
  ColorMode,
  CurrencyCode,
  CustomBillCategory,
  ExpenseEntry,
  FamilyAnnouncement,
  FamilyEvent,
  FamilyMember,
  HouseholdCategory,
  HouseholdRecipe,
  HouseholdRequest,
  HouseholdTask,
  HubPreferences,
  HubState,
  InventoryItem,
  InventoryUsageEntry,
  LedgerAccount,
  LedgerTransaction,
  MailboxMessage,
  MealPlanEntry,
  MeetingEntry,
  MemberNotification,
  MemberNotificationPrefs,
  MultiHouseholdStore,
  PrayerRequest,
  ProofAttachment,
  RecipeTag,
  RecurringBillRule,
  RequestPriority,
  RequestStatus,
  ShoppingItem,
  SocialPost,
  TaskPriority,
  TaskStatus,
  SaccoDepositEntry,
  SaccoSavingsGoal,
  SaccoLoanEntry,
  SaccoLoanRepayment,
} from './types/hub';
import {
  addDaysToLocalDateKey,
  calculateRequestTotalAmount,
  deduplicateSystemAdminMembers,
  forceTriggerRecurringCycles,
  formatDueDateForMonth,
  formatMoney,
  PRIMARY_HOUSEHOLD_ID,
  resolveBillResponsibleMember,
  resolveRequestCosts,
  syncApprovedRequestsToShoppingList,
  syncRecurringCycles,
  toLocalDateKey,
  toMonthKey,
  upsertApprovedRequestInShoppingList,
} from './utils/storage';

const INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000;
const INACTIVITY_WARNING_MS = 4 * 60 * 1000;

export default function App() {
  const [multiStore, setMultiStore] = useState<MultiHouseholdStore>(() =>
    enforceSingleMainHouseholdStore(loadMultiHouseholdStore())
  );
  const multiStoreRef = useRef<MultiHouseholdStore>(multiStore);
  multiStoreRef.current = multiStore;

  const activeHouseholdId =
    multiStore.households[multiStore.activeHouseholdId]?.householdId ??
    Object.keys(multiStore.households)[0] ??
    PRIMARY_HOUSEHOLD_ID;

  const state: HubState =
    multiStore.households[activeHouseholdId]?.state ??
    Object.values(multiStore.households)[0].state;

  const setState = useCallback((updater: React.SetStateAction<HubState>) => {
    setMultiStore((prev) => {
      const targetId =
        prev.households[prev.activeHouseholdId]?.householdId ??
        Object.keys(prev.households)[0] ??
        PRIMARY_HOUSEHOLD_ID;
      const currentWs = prev.households[targetId];
      if (!currentWs) return prev;
      const nextHubState =
        typeof updater === 'function' ? updater(currentWs.state) : updater;
      const hhId = nextHubState.preferences?.householdId || targetId;
      return {
        ...prev,
        households: {
          ...prev.households,
          [targetId]: {
            ...currentWs,
            householdId: hhId,
            state: {
              ...nextHubState,
              preferences: {
                ...nextHubState.preferences,
                householdId: hhId,
              },
            },
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  }, []);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [financesSubTab, setFinancesSubTab] = useState<FinancesSubTab>('analytics');
  const [settingsSubTab, setSettingsSubTab] = useState<'general' | 'budget-alerts' | 'backup' | 'admin'>('general');
  const [globalSearch, setGlobalSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    if (tab === 'backup') {
      setSettingsSubTab('backup');
      setActiveTab('settings');
      return;
    }
    if (tab === 'admin') {
      setSettingsSubTab('admin');
      setActiveTab('settings');
      return;
    }
    if (tab === 'ledger') {
      setFinancesSubTab('ledger');
      setActiveTab('analytics');
      return;
    }
    if (tab === 'calculator') {
      setFinancesSubTab('calculator');
      setActiveTab('analytics');
      return;
    }
    if (tab === 'analytics') {
      setFinancesSubTab('analytics');
      setActiveTab('analytics');
      return;
    }
    if (tab === 'settings') {
      setSettingsSubTab('general');
      setActiveTab('settings');
      return;
    }
    setActiveTab(tab);
  }, []);
  const [authenticatedMemberId, setAuthenticatedMemberId] = useState<string | null>(null);
  const authenticatedMemberIdRef = useRef<string | null>(authenticatedMemberId);
  authenticatedMemberIdRef.current = authenticatedMemberId;
  const lastPresenceStampRef = useRef<number>(0);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [inactivitySecondsLeft, setInactivitySecondsLeft] = useState<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());
  const [toastNotifications, setToastNotifications] = useState<MemberNotification[]>([]);
  const toastTimersRef = useRef<Record<string, number>>({});
  const [appErrors, setAppErrors] = useState<AppError[]>([]);
  const errorTimersRef = useRef<Record<string, number>>({});
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [supabaseSyncReady, setSupabaseSyncReady] = useState(
    () =>
      !isSupabaseConfigured() ||
      (typeof navigator !== 'undefined' && !navigator.onLine) ||
      hasCachedOfflineMultiStore()
  );
  const supabaseBootstrappedRef = useRef<boolean>(!isSupabaseConfigured());
  const lastSyncedStoreRef = useRef<MultiHouseholdStore | null>(null);
  const skipNextSupabasePushRef = useRef<MultiHouseholdStore | null>(null);
  const supabaseSyncTimerRef = useRef<number | null>(null);
  const supabaseInFlightRef = useRef(false);
  const supabasePendingFlushRef = useRef(false);
  const unsyncedChangesRef = useRef(0);
  const markLocalChangesSyncedRef = useRef<() => string>(() => new Date().toISOString());
  const wasOnlineRef = useRef<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const stateRef = useRef<HubState>(state);
  stateRef.current = state;
  const activeHouseholdIdRef = useRef<string>(activeHouseholdId);
  activeHouseholdIdRef.current = activeHouseholdId;
  const [pendingInvite, setPendingInvite] = useState<{
    token: string;
    memberId?: string;
    householdId?: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('invite');
    const memberId = params.get('member') ?? undefined;
    const householdId = params.get('household') ?? undefined;
    return token ? { token, memberId, householdId } : null;
  });

  const handleExternalStateSync = useCallback((externalState: HubState) => {
    setState((prev) => ({
      ...externalState,
      preferences: {
        ...externalState.preferences,
        householdId: prev.preferences.householdId ?? activeHouseholdIdRef.current,
      },
    }));
  }, [setState]);

  const {
    isOnline,
    unsyncedChanges,
    justSyncedCount,
    lastModifiedOfflineAt,
    lastSyncedAt,
    deviceId,
    deviceName,
    setDeviceName,
    platformLabel,
    markLocalChangesSynced,
  } = useOfflineSync(state, handleExternalStateSync, {
    deferOnlineClear: isSupabaseConfigured(),
  });
  unsyncedChangesRef.current = unsyncedChanges;
  markLocalChangesSyncedRef.current = markLocalChangesSynced;

  const activeMemberId =
    authenticatedMemberId ??
    state.preferences.activeMemberId ??
    state.familyMembers.find((m) => m.isAdmin)?.id ??
    state.familyMembers[0]?.id ??
    'mem-1';

  const authenticatedMember = useMemo(() => {
    if (!authenticatedMemberId) return undefined;
    const inActive = state.familyMembers.find((m) => m.id === authenticatedMemberId);
    if (inActive) return inActive;
    for (const ws of Object.values(multiStore.households)) {
      const found = ws.state.familyMembers.find((m) => m.id === authenticatedMemberId);
      if (found) return found;
    }
    return undefined;
  }, [state.familyMembers, multiStore.households, authenticatedMemberId]);

  const activeMember = useMemo(
    () =>
      authenticatedMember ??
      state.familyMembers.find((m) => m.id === activeMemberId) ??
      state.familyMembers.find((m) => m.isAdmin) ??
      state.familyMembers[0],
    [authenticatedMember, state.familyMembers, activeMemberId]
  );

  const isSysAdmin = isSystemAdminMember(activeMember);
  const isTestEnvironment = Boolean(multiStore.testEnvironment);

  // System Administrator is a platform operator account, not a Household Member.
  // Explicitly preserve Head of Household and all household members for directory & Sacco wallets.
  const visibleFamilyMembers = useMemo(
    () => state.familyMembers.filter((m) => isSaccoWalletEligibleMember(m)),
    [state.familyMembers]
  );

  const isDad = isDadMember(activeMember);

  useEffect(() => {
    const isAdmin = Boolean(activeMember?.isAdmin) || isSysAdmin;
    if (isSysAdmin) {
      return;
    }
    // Finances & Publishing ('analytics', 'ledger', 'calculator', 'backup') and 'admin'
    // are strictly restricted to Administrators. Bills & Utilities is in Home Operations.
    const householdAdminOnlyTabs: ActiveTab[] = [
      'admin',
      'analytics',
      'ledger',
      'calculator',
      'backup',
    ];
    if (householdAdminOnlyTabs.includes(activeTab) && !isAdmin) {
      setActiveTab('overview');
    }
  }, [activeTab, activeMember?.isAdmin, isSysAdmin]);

  const liveDeviceSyncs = useMemo(() => {
    const currentSyncTs = lastSyncedAt ?? state.lastSyncedAt ?? new Date().toISOString();
    return upsertDeviceSyncRecord(state.deviceSyncs, {
      deviceId,
      deviceName,
      memberId: activeMember?.id ?? 'mem-1',
      memberName: activeMember?.name ?? 'Head of Household',
      platform: platformLabel,
      lastSyncedAt: currentSyncTs,
      status: isOnline && unsyncedChanges === 0 ? 'Synced' : 'Offline Pending',
    });
  }, [
    state.deviceSyncs,
    state.lastSyncedAt,
    lastSyncedAt,
    deviceId,
    deviceName,
    activeMember?.id,
    activeMember?.name,
    platformLabel,
    isOnline,
    unsyncedChanges,
  ]);

  const invitedResolution = useMemo(() => {
    if (!pendingInvite?.token) return undefined;
    return findHouseholdForMemberOrInvite(multiStore.households, {
      householdId: pendingInvite.householdId,
      memberId: pendingInvite.memberId,
      inviteToken: pendingInvite.token,
    });
  }, [multiStore.households, pendingInvite]);

  const invitedMember = invitedResolution?.member;
  const invitedHouseholdId = invitedResolution?.householdId;

  useEffect(() => {
    saveMultiHouseholdStore(multiStore);
  }, [multiStore]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', state.preferences.accentTheme);
  }, [state.preferences.accentTheme]);

  const colorMode: ColorMode = state.preferences.colorMode === 'dark' ? 'dark' : 'light';
  const isFirstColorModeRender = useRef(true);

  useEffect(() => {
    const isDark = colorMode === 'dark';
    if (isFirstColorModeRender.current) {
      isFirstColorModeRender.current = false;
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = colorMode;
      return;
    }

    document.documentElement.classList.add('theme-transitioning');
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = colorMode;

    const timer = window.setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 450);

    return () => window.clearTimeout(timer);
  }, [colorMode]);

  const badges = useMemo(() => {
    const now = new Date();
    const currentMonthKey = toMonthKey(now);
    const todayKey = toLocalDateKey(now);
    const viewerId = activeMember?.id ?? activeMemberId;
    const isAdminViewer = Boolean(activeMember?.isAdmin);
    const saccoDeposits = state.saccoDeposits || [];
    const { weekNumber: saccoWeekNum, isoYear: saccoIsoYear, missingMembers: saccoMissing } =
      getMembersMissingWeeklySaccoDeposit(visibleFamilyMembers, saccoDeposits, now);
    const saccoSelfDue = Boolean(
      activeMember &&
        !isSystemAdminMember(activeMember) &&
        getDepositStatusForSaccoWeek(activeMember.id, saccoDeposits, saccoWeekNum, saccoIsoYear) ===
          'Missing'
    );
    return {
      unreadMessages: state.messages.filter(
        (m) =>
          !m.read &&
          (m.toMemberId === viewerId ||
            m.toMemberId === 'all' ||
            (isAdminViewer && m.toMemberId === 'admin'))
      ).length,
      openRequests: state.requests.filter(
        (r) => r.status !== 'Purchased' && r.status !== 'Closed'
      ).length,
      pendingBills: state.bills.filter(
        (b) =>
          b.status !== 'Paid' &&
          (b.dueDate.startsWith(currentMonthKey) || b.dueDate < todayKey)
      ).length,
      openTasks: state.tasks.filter((t) => t.status !== 'Done').length,
      lowStock: state.inventory.filter((i) => i.quantity <= i.minThreshold).length,
      saccoDueCount: saccoMissing.length,
      saccoSelfDue,
    };
  }, [state, activeMember, activeMemberId, visibleFamilyMembers]);

  const dismissToastNotification = useCallback((id: string) => {
    setToastNotifications((prev) => prev.filter((t) => t.id !== id));
    if (toastTimersRef.current[id]) {
      window.clearTimeout(toastTimersRef.current[id]);
      delete toastTimersRef.current[id];
    }
  }, []);

  const dismissError = useCallback((id?: string) => {
    if (!id) {
      setAppErrors([]);
      Object.values(errorTimersRef.current).forEach((t) => window.clearTimeout(t));
      errorTimersRef.current = {};
      return;
    }
    setAppErrors((prev) => prev.filter((err) => err.id !== id));
    if (errorTimersRef.current[id]) {
      window.clearTimeout(errorTimersRef.current[id]);
      delete errorTimersRef.current[id];
    }
  }, []);

  const reportError = useCallback(
    (error: unknown, options?: NormalizeErrorOptions): AppError => {
      const normalized = normalizeAppError(error, options);
      setAppErrors((prev) => {
        const filtered = prev.filter(
          (item) => !(item.category === normalized.category && item.message === normalized.message)
        );
        return [normalized, ...filtered].slice(0, 3);
      });
      if (!normalized.onRetry) {
        const timerId = window.setTimeout(() => {
          dismissError(normalized.id);
        }, 8000);
        errorTimersRef.current[normalized.id] = timerId;
      }
      return normalized;
    },
    [dismissError]
  );

  const flushStoreToSupabase = useCallback(
    async (targetStore: MultiHouseholdStore) => {
      if (!isSupabaseConfigured()) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        supabasePendingFlushRef.current = true;
        return;
      }
      if (supabaseInFlightRef.current) {
        supabasePendingFlushRef.current = true;
        return;
      }
      supabaseInFlightRef.current = true;
      try {
        await persistMultiHouseholdStoreToSupabase(targetStore, lastSyncedStoreRef.current);
        lastSyncedStoreRef.current = targetStore;
        supabaseBootstrappedRef.current = true;
        supabasePendingFlushRef.current = false;
        if (unsyncedChangesRef.current > 0) {
          markLocalChangesSyncedRef.current();
        }
      } catch (err) {
        supabasePendingFlushRef.current = true;
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          reportError(err, { context: 'household-record' });
        }
      } finally {
        supabaseInFlightRef.current = false;
        if (
          supabasePendingFlushRef.current &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          supabasePendingFlushRef.current = false;
          void flushStoreToSupabase(multiStoreRef.current);
        }
      }
    },
    [reportError]
  );

  // Non-blocking boot safety timeout so login screen is never trapped on slow networks
  useEffect(() => {
    if (supabaseSyncReady) return;
    const timer = window.setTimeout(() => {
      setSupabaseSyncReady(true);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [supabaseSyncReady]);

  // Bootstrap initial store from Supabase & subscribe to real-time updates whenever online
  useEffect(() => {
    if (!isSupabaseConfigured() || !isOnline) return;

    let active = true;

    const applyRemoteStore = (remoteStore: MultiHouseholdStore) => {
      setMultiStore((prev) => {
        const preservedActiveId =
          prev.households[prev.activeHouseholdId]
            ? prev.activeHouseholdId
            : remoteStore.activeHouseholdId;
        const authId = authenticatedMemberIdRef.current;

        let households = remoteStore.households;
        if (authId) {
          const updatedHouseholds: MultiHouseholdStore['households'] = {};
          for (const [hhId, ws] of Object.entries(remoteStore.households)) {
            const localMember = prev.households[hhId]?.state.familyMembers.find(
              (m) => m.id === authId
            );
            updatedHouseholds[hhId] = {
              ...ws,
              state: {
                ...ws.state,
                familyMembers: ws.state.familyMembers.map((m) => {
                  if (m.id !== authId) return m;
                  const localMs = localMember?.lastSeenAt
                    ? Date.parse(localMember.lastSeenAt) || 0
                    : 0;
                  const remoteMs = m.lastSeenAt ? Date.parse(m.lastSeenAt) || 0 : 0;
                  return {
                    ...m,
                    isOnline: true,
                    lastSeenAt:
                      localMs > remoteMs && localMember?.lastSeenAt
                        ? localMember.lastSeenAt
                        : m.lastSeenAt,
                  };
                }),
              },
            };
          }
          households = updatedHouseholds;
        }

        const nextStore = enforceSingleMainHouseholdStore({
          ...remoteStore,
          activeHouseholdId: preservedActiveId,
          households,
        });
        skipNextSupabasePushRef.current = nextStore;
        lastSyncedStoreRef.current = nextStore;
        saveMultiHouseholdStore(nextStore);
        return nextStore;
      });
    };

    const runConnectSync = async () => {
      const hasOfflineEdits =
        supabasePendingFlushRef.current || unsyncedChangesRef.current > 0;

      if (hasOfflineEdits) {
        await flushStoreToSupabase(multiStoreRef.current);
        if (active) {
          setSupabaseSyncReady(true);
        }
        return;
      }

      try {
        const { store: fetchedStore } = await fetchMultiHouseholdStoreFromSupabase(
          multiStoreRef.current,
          activeHouseholdIdRef.current
        );
        if (!active) return;

        // If user edited locally while fetch was in flight, flush local edits instead of overwriting
        if (supabasePendingFlushRef.current || unsyncedChangesRef.current > 0) {
          await flushStoreToSupabase(multiStoreRef.current);
        } else {
          applyRemoteStore(fetchedStore);
          supabaseBootstrappedRef.current = true;
        }
        setSupabaseSyncReady(true);
      } catch (err) {
        if (!active) return;
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          reportError(err, { context: 'household-record' });
        }
        setSupabaseSyncReady(true);
      }
    };

    void runConnectSync();

    const unsubscribe = subscribeToSupabaseRealtime({
      onMemberChanged: (eventType, memberRow, oldId) => {
        if (!active || !supabaseBootstrappedRef.current) return;
        if (eventType === 'DELETE' && oldId) {
          if (authenticatedMemberIdRef.current === oldId) {
            setAuthenticatedMemberId(null);
          }
          setMultiStore((prev) => {
            let changed = false;
            const nextHouseholds: MultiHouseholdStore['households'] = {};
            for (const [hhId, ws] of Object.entries(prev.households)) {
              const filtered = ws.state.familyMembers.filter((m) => m.id !== oldId);
              if (filtered.length !== ws.state.familyMembers.length) {
                changed = true;
                nextHouseholds[hhId] = {
                  ...ws,
                  state: {
                    ...ws.state,
                    familyMembers: filtered,
                  },
                };
              } else {
                nextHouseholds[hhId] = ws;
              }
            }
            if (!changed) return prev;
            const nextStore: MultiHouseholdStore = { ...prev, households: nextHouseholds };
            skipNextSupabasePushRef.current = nextStore;
            lastSyncedStoreRef.current = nextStore;
            saveMultiHouseholdStore(nextStore);
            return nextStore;
          });
          return;
        }

        if (!memberRow) return;
        const mapped = mapRowToFamilyMember(memberRow);
        setMultiStore((prev) => {
          const ws = prev.households[memberRow.household_id];
          if (!ws) return prev;
          const exists = ws.state.familyMembers.some((m) => m.id === mapped.id);
          const isLocallyAuth = mapped.id === authenticatedMemberIdRef.current;
          const nextMembers = exists
            ? ws.state.familyMembers.map((m) => {
                if (m.id !== mapped.id) return m;
                const localMs = m.lastSeenAt ? Date.parse(m.lastSeenAt) || 0 : 0;
                const remoteMs = mapped.lastSeenAt ? Date.parse(mapped.lastSeenAt) || 0 : 0;
                return {
                  ...mapped,
                  isOnline: isLocallyAuth ? true : mapped.isOnline,
                  lastSeenAt:
                    isLocallyAuth && localMs > remoteMs ? m.lastSeenAt : mapped.lastSeenAt,
                };
              })
            : [...ws.state.familyMembers, mapped];

          const nextStore: MultiHouseholdStore = {
            ...prev,
            households: {
              ...prev.households,
              [memberRow.household_id]: {
                ...ws,
                state: {
                  ...ws.state,
                  familyMembers: nextMembers,
                  events: syncMemberBirthdaysToEvents(nextMembers, ws.state.events),
                },
              },
            },
          };
          skipNextSupabasePushRef.current = nextStore;
          lastSyncedStoreRef.current = nextStore;
          saveMultiHouseholdStore(nextStore);
          return nextStore;
        });
      },
      onDatabaseChanged: () => {
        if (
          !active ||
          !supabaseBootstrappedRef.current ||
          supabasePendingFlushRef.current ||
          unsyncedChangesRef.current > 0
        ) {
          return;
        }
        void fetchMultiHouseholdStoreFromSupabase(
          multiStoreRef.current,
          activeHouseholdIdRef.current
        )
          .then(({ store: freshStore }) => {
            if (!active || supabasePendingFlushRef.current || unsyncedChangesRef.current > 0) {
              return;
            }
            applyRemoteStore(freshStore);
          })
          .catch(() => {});
      },
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [isOnline, reportError, flushStoreToSupabase]);

  // Debounced diff-sync of multiStore changes to Supabase
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (skipNextSupabasePushRef.current === multiStore) {
      skipNextSupabasePushRef.current = null;
      return;
    }

    if (!isOnline) {
      supabasePendingFlushRef.current = true;
      return;
    }

    if (!supabaseBootstrappedRef.current) {
      supabasePendingFlushRef.current = true;
      return;
    }

    if (supabaseSyncTimerRef.current !== null) {
      window.clearTimeout(supabaseSyncTimerRef.current);
    }

    supabaseSyncTimerRef.current = window.setTimeout(() => {
      supabaseSyncTimerRef.current = null;
      void flushStoreToSupabase(multiStoreRef.current);
    }, 200);

    return () => {
      if (supabaseSyncTimerRef.current !== null) {
        window.clearTimeout(supabaseSyncTimerRef.current);
        supabaseSyncTimerRef.current = null;
      }
    };
  }, [multiStore, isOnline, flushStoreToSupabase]);

  // Flush queued offline edits & re-sync presence when connectivity returns
  useEffect(() => {
    const prevOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (!prevOnline && isOnline) {
      if (isSupabaseConfigured() && (supabasePendingFlushRef.current || unsyncedChanges > 0)) {
        void flushStoreToSupabase(multiStoreRef.current);
      }
      const authId = authenticatedMemberIdRef.current;
      if (authId) {
        const nowIso = new Date().toISOString();
        if (auth.currentUser) {
          void syncMemberPresenceToFirestore(
            authId,
            true,
            nowIso,
            activeHouseholdIdRef.current
          ).catch(() => {});
        }
        if (isSupabaseConfigured()) {
          void syncMemberPresenceToSupabase(authId, true, nowIso).catch(() => {});
        }
      }
    }
  }, [isOnline, unsyncedChanges, flushStoreToSupabase]);

  // Track Firebase Authentication state for Cloud Firestore member permissions sync
  const cleanedFirestoreUidRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
      if (!user) {
        cleanedFirestoreUidRef.current = null;
      }
    });
    return () => unsub();
  }, []);

  // Delete any extra Firestore households and duplicate innocent.basaliza@homemanagementhub.local docs once per admin session
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser || !isOnline) return;
    const isAdminViewer = Boolean(activeMember?.isAdmin);
    const knownAdminEmails = stateRef.current.familyMembers
      .filter((m) => m.isAdmin || isSystemAdminMember(m))
      .map((m) => m.email)
      .filter(Boolean);
    if (!isAdminViewer && !isFirebaseAdminEmail(firebaseUser.email, knownAdminEmails)) {
      return;
    }
    if (cleanedFirestoreUidRef.current === firebaseUser.uid) {
      return;
    }
    cleanedFirestoreUidRef.current = firebaseUser.uid;
    void cleanupExtraHouseholdsAndDuplicatesInFirestore(
      firebaseUser,
      PRIMARY_HOUSEHOLD_ID,
      isAdminViewer
    ).catch(() => {});
  }, [firebaseAuthReady, firebaseUser, isOnline, activeMember?.isAdmin]);

  // Subscribe to Firestore `households/{householdId}/members` collection once Firebase Auth is ready, signed in, and online
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser || !isOnline) return;

    let seededInitial = false;
    const isAdminViewer = Boolean(activeMember?.isAdmin);
    const knownAdminEmails = stateRef.current.familyMembers
      .filter((m) => m.isAdmin || isSystemAdminMember(m))
      .map((m) => m.email)
      .filter(Boolean);

    const unsub = subscribeToFirestoreMembers(
      firebaseUser,
      activeHouseholdId,
      (cloudMembers) => {
        if (cloudMembers.length === 0) {
          if (
            !seededInitial &&
            (isAdminViewer || isFirebaseAdminEmail(firebaseUser.email, knownAdminEmails))
          ) {
            seededInitial = true;
            void syncAllMembersToFirestore(stateRef.current.familyMembers, activeHouseholdId, {
              householdName: stateRef.current.preferences.householdName,
              currency: stateRef.current.preferences.currency,
            }).catch((err) => {
              reportError(err, { context: 'household-record' });
            });
          }
          return;
        }

        setState((prev) => {
          const cloudMap = new Map(cloudMembers.map((cm) => [cm.id, cm]));
          let changed = false;

          const mergedMembers = prev.familyMembers.map((localMember) => {
            const remote = cloudMap.get(localMember.id);
            if (!remote) return localMember;
            const nextRights = remote.rights ?? localMember.rights;
            const rightsDiffer =
              JSON.stringify(nextRights) !== JSON.stringify(localMember.rights);
            const isSysAdmin = isSystemAdminMember(remote);

            const localLastMs = localMember.lastSeenAt
              ? Date.parse(localMember.lastSeenAt) || 0
              : 0;
            const remoteLastMs = remote.lastSeenAt
              ? Date.parse(remote.lastSeenAt) || 0
              : 0;
            const isLocallySignedIn = localMember.id === authenticatedMemberIdRef.current;

            let nextIsOnline = localMember.isOnline;
            let nextLastSeenAt = localMember.lastSeenAt;

            if (isLocallySignedIn) {
              if (remoteLastMs > localLastMs && remote.lastSeenAt) {
                nextLastSeenAt = remote.lastSeenAt;
              }
            } else if (remoteLastMs > localLastMs) {
              nextIsOnline = remote.isOnline;
              nextLastSeenAt = remote.lastSeenAt;
            } else if (
              remoteLastMs === localLastMs &&
              typeof remote.isOnline === 'boolean' &&
              remote.isOnline !== localMember.isOnline
            ) {
              nextIsOnline = remote.isOnline;
            }

            const presenceDiffers =
              nextIsOnline !== localMember.isOnline ||
              (nextLastSeenAt ?? '') !== (localMember.lastSeenAt ?? '');

            if (
              rightsDiffer ||
              presenceDiffers ||
              remote.name !== localMember.name ||
              remote.role !== localMember.role ||
              Boolean(remote.isAdmin) !== Boolean(localMember.isAdmin) ||
              remote.email !== localMember.email ||
              (remote.accountLabel ?? '') !== (localMember.accountLabel ?? '') ||
              (remote.phone ?? '') !== (localMember.phone ?? '') ||
              (remote.birthday ?? '') !== (localMember.birthday ?? '') ||
              (remote.dietaryNotes ?? '') !== (localMember.dietaryNotes ?? '')
            ) {
              changed = true;
              return {
                ...localMember,
                name: remote.name,
                firstName: remote.firstName ?? localMember.firstName,
                middleName: remote.middleName ?? localMember.middleName,
                surname: remote.surname ?? localMember.surname,
                role: remote.role,
                email: remote.email,
                phone: remote.phone ?? localMember.phone,
                birthday: remote.birthday ?? localMember.birthday,
                dietaryNotes: remote.dietaryNotes ?? localMember.dietaryNotes,
                accountLabel: remote.accountLabel ?? localMember.accountLabel,
                photoUrl: localMember.photoUrl,
                isAdmin: isSysAdmin ? true : remote.isAdmin,
                invitationStatus: remote.invitationStatus ?? localMember.invitationStatus,
                rights: nextRights,
                isOnline: nextIsOnline,
                lastSeenAt: nextLastSeenAt,
              };
            }
            return localMember;
          });

          for (const remote of cloudMembers) {
            const isSysAdmin = isSystemAdminMember(remote);
            if (isSysAdmin && remote.id !== 'mem-admin') {
              continue;
            }
            if (!prev.familyMembers.some((m) => m.id === remote.id)) {
              changed = true;
              mergedMembers.push({
                id: remote.id,
                name: remote.name,
                firstName: remote.firstName,
                middleName: remote.middleName,
                surname: remote.surname,
                role: remote.role,
                email: remote.email,
                phone: remote.phone,
                birthday: remote.birthday,
                dietaryNotes: remote.dietaryNotes,
                accountLabel: remote.accountLabel,
                isAdmin: isSysAdmin ? true : remote.isAdmin,
                invitationStatus: remote.invitationStatus,
                rights: remote.rights,
                isOnline: remote.isOnline,
                lastSeenAt: remote.lastSeenAt,
                createdAt: remote.createdAt,
              });
            }
          }

          const dedupedMerged = deduplicateSystemAdminMembers(mergedMembers);
          if (dedupedMerged.length !== mergedMembers.length) {
            changed = true;
          }
          if (!changed) return prev;
          return {
            ...prev,
            familyMembers: dedupedMerged,
            saccoWallets: ensureHouseholdSaccoWallets(
              dedupedMerged,
              prev.saccoWallets || [],
              prev.saccoDeposits || [],
              prev.saccoLoans || []
            ),
            events: syncMemberBirthdaysToEvents(dedupedMerged, prev.events),
          };
        });
      },
      (err) => {
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
        if (
          !navigator.onLine ||
          msg.includes('unavailable') ||
          msg.includes('client is offline') ||
          msg.includes('could not reach cloud firestore')
        ) {
          return;
        }
        reportError(err, { context: 'household-record' });
      },
      isAdminViewer
    );

    return () => unsub();
  }, [firebaseAuthReady, firebaseUser, isOnline, activeHouseholdId, activeMember?.isAdmin, reportError, setState]);

  // Ensure every household member (including Head of Household) always has an auto-created Sacco wallet
  useEffect(() => {
    const computedWallets = ensureHouseholdSaccoWallets(
      state.familyMembers,
      state.saccoWallets || [],
      state.saccoDeposits || [],
      state.saccoLoans || []
    );
    if (!areSaccoWalletsEqual(state.saccoWallets || [], computedWallets)) {
      setState((prev) => {
        const reconciled = ensureHouseholdSaccoWallets(
          prev.familyMembers,
          prev.saccoWallets || [],
          prev.saccoDeposits || [],
          prev.saccoLoans || []
        );
        if (areSaccoWalletsEqual(prev.saccoWallets || [], reconciled)) {
          return prev;
        }
        return {
          ...prev,
          saccoWallets: reconciled,
        };
      });
    }
  }, [state.familyMembers, state.saccoDeposits, state.saccoLoans, state.saccoWallets, setState]);

  // Subscribe & sync auto-provisioned Sacco wallets with Cloud Firestore
  const lastSyncedWalletsSignatureRef = useRef<string>('');
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser || !isOnline) return;
    const isAdminViewer = Boolean(activeMember?.isAdmin);
    const knownAdminEmails = stateRef.current.familyMembers
      .filter((m) => m.isAdmin || isSystemAdminMember(m))
      .map((m) => m.email)
      .filter(Boolean);

    let seededWallets = false;
    const unsub = subscribeToFirestoreSaccoWallets(
      firebaseUser,
      activeHouseholdId,
      (cloudWallets) => {
        if (cloudWallets.length === 0) {
          if (
            !seededWallets &&
            (isAdminViewer || isFirebaseAdminEmail(firebaseUser.email, knownAdminEmails))
          ) {
            seededWallets = true;
            const localWallets = ensureHouseholdSaccoWallets(
              stateRef.current.familyMembers,
              stateRef.current.saccoWallets || [],
              stateRef.current.saccoDeposits || [],
              stateRef.current.saccoLoans || []
            );
            void syncAllSaccoWalletsToFirestore(
              localWallets,
              stateRef.current.familyMembers,
              activeHouseholdId,
              {
                householdName: stateRef.current.preferences.householdName,
                currency: stateRef.current.preferences.currency,
              }
            ).catch(() => {});
          }
          return;
        }

        setState((prev) => {
          const cloudMap = new Map(cloudWallets.map((w) => [w.memberId, w]));
          const existingLocal = prev.saccoWallets || [];
          let changed = false;

          const merged = ensureHouseholdSaccoWallets(
            prev.familyMembers,
            existingLocal.map((lw) => {
              const cw = cloudMap.get(lw.memberId);
              if (!cw) return lw;
              if (
                cw.walletNumber !== lw.walletNumber ||
                cw.status !== lw.status ||
                cw.createdAt !== lw.createdAt
              ) {
                changed = true;
                return {
                  ...lw,
                  walletNumber: cw.walletNumber || lw.walletNumber,
                  status: cw.status || lw.status,
                  createdAt: cw.createdAt || lw.createdAt,
                };
              }
              return lw;
            }),
            prev.saccoDeposits || [],
            prev.saccoLoans || []
          );

          if (!changed && areSaccoWalletsEqual(existingLocal, merged)) {
            return prev;
          }
          return {
            ...prev,
            saccoWallets: merged,
          };
        });
      },
      (err) => {
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
        if (
          !navigator.onLine ||
          msg.includes('unavailable') ||
          msg.includes('client is offline') ||
          msg.includes('could not reach cloud firestore')
        ) {
          return;
        }
      },
      isAdminViewer
    );

    return () => unsub();
  }, [firebaseAuthReady, firebaseUser, isOnline, activeHouseholdId, activeMember?.isAdmin, setState]);

  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser || !isOnline) return;
    const isAdminViewer = Boolean(activeMember?.isAdmin);
    const knownAdminEmails = state.familyMembers
      .filter((m) => m.isAdmin || isSystemAdminMember(m))
      .map((m) => m.email)
      .filter(Boolean);
    if (!isAdminViewer && !isFirebaseAdminEmail(firebaseUser.email, knownAdminEmails)) {
      return;
    }
    const wallets = state.saccoWallets || [];
    if (wallets.length === 0) return;

    const signature = `${activeHouseholdId}:${wallets
      .map(
        (w) =>
          `${w.memberId}|${w.walletNumber}|${w.availableBalance}|${w.pendingBalance}|${w.activeLoanBalance}|${w.weeklyStreak}|${w.status ?? 'Active'}`
      )
      .join(';')}`;
    if (lastSyncedWalletsSignatureRef.current === signature) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastSyncedWalletsSignatureRef.current = signature;
      void syncAllSaccoWalletsToFirestore(wallets, state.familyMembers, activeHouseholdId, {
        householdName: state.preferences.householdName,
        currency: state.preferences.currency,
      }).catch(() => {});
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    firebaseAuthReady,
    firebaseUser,
    isOnline,
    activeHouseholdId,
    activeMember?.isAdmin,
    state.saccoWallets,
    state.familyMembers,
    state.preferences.householdName,
    state.preferences.currency,
  ]);

  const handleConnectFirebaseCloudSync = useCallback(async () => {
    try {
      const user = await signInWithGoogleForCloudSync();
      const knownAdminEmails = stateRef.current.familyMembers
        .filter((m) => m.isAdmin || isSystemAdminMember(m))
        .map((m) => m.email)
        .filter(Boolean);
      if (isFirebaseAdminEmail(user.email, knownAdminEmails) || activeMember?.isAdmin) {
        await syncAllMembersToFirestore(
          stateRef.current.familyMembers,
          activeHouseholdIdRef.current,
          {
            householdName: stateRef.current.preferences.householdName,
            currency: stateRef.current.preferences.currency,
          }
        );
        const currentWallets = ensureHouseholdSaccoWallets(
          stateRef.current.familyMembers,
          stateRef.current.saccoWallets || [],
          stateRef.current.saccoDeposits || [],
          stateRef.current.saccoLoans || []
        );
        await syncAllSaccoWalletsToFirestore(
          currentWallets,
          stateRef.current.familyMembers,
          activeHouseholdIdRef.current,
          {
            householdName: stateRef.current.preferences.householdName,
            currency: stateRef.current.preferences.currency,
          }
        );
      }
    } catch (err) {
      reportError(err, { context: 'household-record' });
      throw err;
    }
  }, [activeMember?.isAdmin, reportError]);

  const handleDisconnectFirebaseCloudSync = useCallback(async () => {
    try {
      await signOutFirebaseAuth();
    } catch (err) {
      reportError(err, { context: 'household-record' });
    }
  }, [reportError]);

  const toastDispatchedIdsRef = useRef<Set<string>>(new Set());
  const dispatchedBillReminderKeysRef = useRef<Set<string>>(new Set());
  const [reminderDayKey, setReminderDayKey] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  useEffect(() => {
    const syncDayKey = () => {
      const d = new Date();
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      setReminderDayKey((prev) => (prev === next ? prev : next));
    };
    const intervalId = window.setInterval(syncDayKey, 60_000);
    window.addEventListener('focus', syncDayKey);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncDayKey);
    };
  }, []);

  const pushNotification = useCallback(
    (
      input: Omit<MemberNotification, 'id' | 'readByMemberIds' | 'createdAt'>,
      options?: { silentToast?: boolean; targetMemberOverride?: FamilyMember }
    ) => {
      const notification: MemberNotification = {
        ...input,
        id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        readByMemberIds: [],
      };

      toastDispatchedIdsRef.current.add(notification.id);

      setState((prev) => {
        if (
          notification.dedupeKey &&
          prev.notifications.some((n) => n.dedupeKey === notification.dedupeKey)
        ) {
          return prev;
        }
        return {
          ...prev,
          notifications: [notification, ...prev.notifications].slice(0, 120),
        };
      });

      const recipientCheckMember = options?.targetMemberOverride ?? activeMember;
      if (
        !options?.silentToast &&
        authenticatedMemberId &&
        recipientCheckMember &&
        isNotificationVisibleToMember(notification, recipientCheckMember)
      ) {
        const prefs = getEffectiveNotificationPrefs(recipientCheckMember);
        if (prefs.browserPush) {
          void sendBrowserNotification(
            notification.title,
            notification.message,
            notification.dedupeKey ?? notification.id
          );
        }
        setToastNotifications((prev) => [notification, ...prev].slice(0, 3));
        const timerId = window.setTimeout(() => {
          setToastNotifications((prev) => prev.filter((t) => t.id !== notification.id));
          delete toastTimersRef.current[notification.id];
        }, 5500);
        toastTimersRef.current[notification.id] = timerId;
      }
    },
    [activeMember, authenticatedMemberId, setState]
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    const errorTimers = errorTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
      Object.values(errorTimers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Surface newly synced unread 3-day bill & weekly Sacco tier reminders addressed to the signed-in member as in-app + browser push notifications
  useEffect(() => {
    if (!authenticatedMemberId || !activeMember) return;
    const unreadAlerts = state.notifications.filter(
      (n) =>
        ((n.category === 'bill' && Boolean(n.dedupeKey?.startsWith('bill-remind-me-3d-'))) ||
          (n.category === 'sacco' &&
            (Boolean(n.dedupeKey?.startsWith('sacco-weekly-tier-')) ||
              Boolean(n.dedupeKey?.startsWith('sacco-weekly-nudge-'))))) &&
        !n.readByMemberIds.includes(activeMember.id) &&
        !toastDispatchedIdsRef.current.has(n.id) &&
        isNotificationVisibleToMember(n, activeMember)
    );
    if (unreadAlerts.length === 0) return;

    const prefs = getEffectiveNotificationPrefs(activeMember);
    unreadAlerts.forEach((n, idx) => {
      toastDispatchedIdsRef.current.add(n.id);
      if (idx > 1) return;
      if (prefs.browserPush) {
        void sendBrowserNotification(n.title, n.message, n.dedupeKey ?? n.id);
      }
      setToastNotifications((prev) =>
        prev.some((t) => t.id === n.id) ? prev : [n, ...prev].slice(0, 3)
      );
      const timerId = window.setTimeout(() => {
        setToastNotifications((prev) => prev.filter((t) => t.id !== n.id));
        delete toastTimersRef.current[n.id];
      }, 6500);
      toastTimersRef.current[n.id] = timerId;
    });
  }, [authenticatedMemberId, activeMember, state.notifications]);

  // "Remind Me" bill due notifications: send in-app push notification 3 days before due date to person responsible
  useEffect(() => {
    if (!authenticatedMemberId) return;
    const todayMs = new Date(`${reminderDayKey}T00:00:00`).getTime();
    if (!Number.isFinite(todayMs)) return;

    state.bills
      .filter((b) => Boolean(b.remindMe) && b.status !== 'Paid')
      .forEach((bill) => {
        const dueMs = new Date(`${bill.dueDate}T00:00:00`).getTime();
        if (!Number.isFinite(dueMs)) return;
        const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
        if (diffDays < 0 || diffDays > 3) return;

        const dedupeKey = `bill-remind-me-3d-${bill.id}-${bill.dueDate}`;
        if (
          dispatchedBillReminderKeysRef.current.has(dedupeKey) ||
          state.notifications.some((n) => n.dedupeKey === dedupeKey)
        ) {
          return;
        }
        dispatchedBillReminderKeysRef.current.add(dedupeKey);

        const responsible = resolveBillResponsibleMember(bill, state.familyMembers);
        const remaining = Math.max(0, bill.amountDue - bill.amountPaid);
        const duePhrase =
          diffDays === 0
            ? 'is due today'
            : diffDays === 1
            ? 'is due tomorrow'
            : `is due in ${diffDays} days`;

        pushNotification({
          category: 'bill',
          title:
            diffDays === 3
              ? `3-Day Bill Reminder: ${bill.title}`
              : diffDays === 0
              ? `Bill Due Today: ${bill.title}`
              : `Upcoming Bill Reminder: ${bill.title}`,
          message: `${bill.title} (${bill.category}) · ${formatMoney(remaining, state.preferences.currency)} ${duePhrase} (${bill.dueDate}). Responsible: ${responsible?.name ?? bill.requestedBy ?? 'Household Member'}.`,
          targetTab: 'bills',
          recipientMemberIds: responsible ? [responsible.id] : 'all',
          actorName: 'Bill Reminder',
          dedupeKey,
        });
      });
  }, [
    authenticatedMemberId,
    reminderDayKey,
    state.bills,
    state.familyMembers,
    state.notifications,
    state.preferences.currency,
    pushNotification,
  ]);

  // Generate daily reminders for bills due soon, today's events/birthdays, and low stock items
  useEffect(() => {
    if (!authenticatedMemberId) return;
    const todayKey = reminderDayKey;
    const todayMs = new Date(`${todayKey}T00:00:00`).getTime();

    const pendingReminders: Omit<MemberNotification, 'id' | 'readByMemberIds' | 'createdAt'>[] =
      [];

    state.bills
      .filter((b) => b.status !== 'Paid')
      .forEach((bill) => {
        const dueMs = new Date(`${bill.dueDate}T00:00:00`).getTime();
        if (!Number.isFinite(dueMs)) return;
        const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
        if (bill.remindMe && diffDays >= 0 && diffDays <= 3) {
          return;
        }
        if (diffDays <= 2) {
          const whenLabel =
            diffDays < 0
              ? `overdue by ${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'}`
              : diffDays === 0
              ? 'due today'
              : `due in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
          pendingReminders.push({
            category: 'bill',
            title: `Bill Reminder: ${bill.title}`,
            message: `${bill.title} (${bill.category}) is ${whenLabel} (${bill.dueDate}).`,
            targetTab: 'bills',
            recipientMemberIds: 'all',
            actorName: 'Home Management Hub',
            dedupeKey: `daily-bill-${bill.id}-${todayKey}`,
          });
        }
      });

    state.events
      .filter((ev) => ev.date === todayKey)
      .forEach((ev) => {
        pendingReminders.push({
          category: 'calendar',
          title: `Today's Event: ${ev.title}`,
          message: `${ev.title}${ev.time ? ` at ${ev.time}` : ''}${ev.location ? ` · ${ev.location}` : ''}`,
          targetTab: 'calendar',
          recipientMemberIds: 'all',
          actorName: 'Home Management Hub',
          dedupeKey: `daily-event-${ev.id}-${todayKey}`,
        });
      });

    (state.meetings || [])
      .filter((mt) => mt.date === todayKey && mt.status !== 'Completed')
      .forEach((mt) => {
        pendingReminders.push({
          category: 'calendar',
          title: `Today's Committee Meeting: ${mt.title}`,
          message: `${mt.time}${mt.location ? ` · ${mt.location}` : ''} — Remember to confirm your RSVP.`,
          targetTab: 'meetings',
          recipientMemberIds: 'all',
          actorName: 'Home Management Hub',
          dedupeKey: `daily-meeting-${mt.id}-${todayKey}`,
        });
      });

    const lowStockItems = state.inventory.filter((item) => item.quantity <= item.minThreshold);
    if (lowStockItems.length > 0) {
      pendingReminders.push({
        category: 'inventory',
        title: `Low Stock Alert (${lowStockItems.length} item${lowStockItems.length === 1 ? '' : 's'})`,
        message: `Restock needed for ${lowStockItems
          .slice(0, 3)
          .map((i) => i.name)
          .join(', ')}${lowStockItems.length > 3 ? ` +${lowStockItems.length - 3} more` : ''}.`,
        targetTab: 'inventory',
        recipientMemberIds: 'all',
        actorName: 'Home Management Hub',
        dedupeKey: `daily-low-stock-${todayKey}`,
      });
    }

    const unseenReminders = pendingReminders.filter(
      (rem) => !state.notifications.some((n) => n.dedupeKey === rem.dedupeKey)
    );
    if (unseenReminders.length === 0) return;

    const nowIso = new Date().toISOString();
    const createdReminders: MemberNotification[] = unseenReminders.map((rem, idx) => ({
      ...rem,
      id: `ntf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: nowIso,
      readByMemberIds: [],
    }));

    setState((prev) => {
      const fresh = createdReminders.filter(
        (rem) => !prev.notifications.some((n) => n.dedupeKey === rem.dedupeKey)
      );
      if (fresh.length === 0) return prev;
      return {
        ...prev,
        notifications: [...fresh, ...prev.notifications].slice(0, 120),
      };
    });
    // Intentionally triggers once per sign-in session on authenticatedMemberId change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticatedMemberId, reminderDayKey]);

  // Automated notification system: flag category spending exceeding 80% of monthly budget
  const budgetAlertSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authenticatedMemberId) {
      budgetAlertSessionRef.current = null;
      return;
    }

    const alerts = buildBudgetThresholdNotifications(
      state.bills,
      state.expenses,
      state.categoryBudgets,
      state.notifications,
      state.preferences.currency,
      toMonthKey(new Date()),
      state.preferences.categoryAlertThresholds
    );

    const sessionKey = `${activeHouseholdId}:${authenticatedMemberId}`;
    const isInitialSessionCheck = budgetAlertSessionRef.current !== sessionKey;
    budgetAlertSessionRef.current = sessionKey;

    if (alerts.length === 0) return;

    alerts.forEach((alert, idx) => {
      pushNotification(alert, {
        silentToast: isInitialSessionCheck && idx > 0,
      });
    });
  }, [
    activeHouseholdId,
    authenticatedMemberId,
    state.bills,
    state.expenses,
    state.categoryBudgets,
    state.notifications,
    state.preferences.currency,
    state.preferences.categoryAlertThresholds,
    pushNotification,
  ]);

  // Automated Weekly Sacco Push Notifications: remind household members who haven't logged their weekly deposit tier
  const dispatchedSaccoReminderKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!authenticatedMemberId) return;

    const deposits = state.saccoDeposits || [];
    const { weekNumber, weekKey, missingMembers } = getMembersMissingWeeklySaccoDeposit(
      visibleFamilyMembers,
      deposits,
      new Date()
    );

    if (missingMembers.length === 0) return;

    missingMembers.forEach((member) => {
      const dedupeKey = `sacco-weekly-tier-${weekKey}-${member.id}`;
      if (
        dispatchedSaccoReminderKeysRef.current.has(dedupeKey) ||
        state.notifications.some((n) => n.dedupeKey === dedupeKey)
      ) {
        return;
      }
      dispatchedSaccoReminderKeysRef.current.add(dedupeKey);

      const lastDeposit = deposits
        .filter((d) => d.memberId === member.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const tierHint = lastDeposit
        ? ` Your last logged tier was ${lastDeposit.tierLabel ?? formatMoney(lastDeposit.amount, state.preferences.currency)}.`
        : ' Choose a weekly tier between UGX 5,000 and UGX 50,000.';

      pushNotification({
        category: 'sacco',
        title: `Week ${weekNumber} Sacco Tier Reminder`,
        message: `${member.name}, your Week ${weekNumber} Sacco deposit has not been logged yet.${tierHint} Attach your POP in the Home Sacco tab.`,
        targetTab: 'sacco',
        recipientMemberIds: [member.id],
        actorName: 'Home Sacco Reminder',
        dedupeKey,
      });
    });
  }, [
    authenticatedMemberId,
    reminderDayKey,
    visibleFamilyMembers,
    state.saccoDeposits,
    state.notifications,
    state.preferences.currency,
    pushNotification,
  ]);

  const handleEnableBrowserNotifications = async (): Promise<
    NotificationPermission | 'unsupported'
  > => {
    const result = await requestBrowserNotificationPermission();
    setBrowserNotificationPermission(result);
    if (result === 'granted' && activeMember) {
      const currentPrefs = getEffectiveNotificationPrefs(activeMember);
      setState((prev) => ({
        ...prev,
        familyMembers: prev.familyMembers.map((m) =>
          m.id === activeMember.id
            ? {
                ...m,
                notificationPrefs: { ...currentPrefs, enabled: true, browserPush: true },
              }
            : m
        ),
      }));
    }
    return result;
  };

  const handleMarkNotificationRead = (notificationId: string) => {
    if (!activeMember) return;
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notificationId && !n.readByMemberIds.includes(activeMember.id)
          ? { ...n, readByMemberIds: [...n.readByMemberIds, activeMember.id] }
          : n
      ),
    }));
  };

  const handleMarkAllNotificationsRead = () => {
    if (!activeMember) return;
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        isNotificationVisibleToMember(n, activeMember) &&
        !n.readByMemberIds.includes(activeMember.id)
          ? { ...n, readByMemberIds: [...n.readByMemberIds, activeMember.id] }
          : n
      ),
    }));
  };

  const handleClearReadNotifications = () => {
    if (!activeMember) return;
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        isNotificationVisibleToMember(n, activeMember) &&
        n.readByMemberIds.includes(activeMember.id)
          ? {
              ...n,
              dismissedByMemberIds: Array.from(
                new Set([...(n.dismissedByMemberIds ?? []), activeMember.id])
              ),
            }
          : n
      ),
    }));
  };

  const handleUpdateOwnNotificationPrefs = (prefs: MemberNotificationPrefs) => {
    if (!activeMember) return;
    setMultiStore((prev) => {
      const nextHouseholds = { ...prev.households };
      let updated = false;
      for (const [hhId, ws] of Object.entries(prev.households)) {
        if (ws.state.familyMembers.some((m) => m.id === activeMember.id)) {
          nextHouseholds[hhId] = {
            ...ws,
            state: {
              ...ws.state,
              familyMembers: ws.state.familyMembers.map((m) =>
                m.id === activeMember.id ? { ...m, notificationPrefs: prefs } : m
              ),
            },
            updatedAt: new Date().toISOString(),
          };
          updated = true;
        }
      }
      return updated ? { ...prev, households: nextHouseholds } : prev;
    });
  };

  const handleActivateNotificationsForAllMembers = () => {
    if (!isCurrentUserAdmin && !isSysAdmin) return;
    const activeDefaults = createDefaultNotificationPrefs();
    setState((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.map((m) => ({
        ...m,
        notificationPrefs: activeDefaults,
      })),
    }));
    pushNotification({
      category: 'security',
      title: 'Notifications Activated for All Members',
      message: `${activeMember?.name ?? 'Admin'} enabled household notifications for all ${state.familyMembers.length} family members.`,
      targetTab: 'settings',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Admin',
    });
  };

  const handleSendTestNotification = () => {
    if (!activeMember) return;
    pushNotification({
      category: 'announcement',
      title: 'Test Household Notification',
      message: `Alerts are active for ${activeMember.name} on ${state.preferences.householdName || 'Home Management Hub'}.`,
      targetTab: 'overview',
      recipientMemberIds: [activeMember.id],
      actorMemberId: activeMember.id,
      actorName: activeMember.name,
    });
  };

  // Family Announcements CRUD
  const handleAddAnnouncement = (input: Omit<FamilyAnnouncement, 'id' | 'createdAt'>) => {
    const ann: FamilyAnnouncement = {
      ...input,
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, announcements: [ann, ...prev.announcements] }));
    pushNotification({
      category: 'announcement',
      title: `New Announcement: ${ann.title}`,
      message: ann.message.slice(0, 140),
      targetTab: 'social',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: ann.author,
    });
  };

  const handleTogglePinAnnouncement = (id: string) => {
    setState((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) =>
        a.id === id ? { ...a, pinned: !a.pinned } : a
      ),
    }));
  };

  const handleDeleteAnnouncement = (id: string) => {
    setState((prev) => ({
      ...prev,
      announcements: prev.announcements.filter((a) => a.id !== id),
    }));
  };

  // Family Social Feed CRUD
  const handleAddSocialPost = (input: {
    content: string;
    photoUrl?: string;
    photoCaption?: string;
    topic?: SocialPost['topic'];
  }) => {
    if (!activeMember) return;
    const newPost: SocialPost = {
      id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: activeMember.id,
      authorName: activeMember.name,
      content: input.content.trim(),
      photoUrl: input.photoUrl,
      photoCaption: input.photoCaption?.trim() || undefined,
      topic: input.topic ?? 'Family Life',
      likedByMemberIds: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      socialPosts: [newPost, ...(prev.socialPosts ?? [])],
    }));
    pushNotification({
      category: 'social',
      title: `New Family Post from ${activeMember.name}`,
      message: (newPost.content || newPost.photoCaption || 'Shared a photo').slice(0, 140),
      targetTab: 'social',
      recipientMemberIds: 'all',
      actorMemberId: activeMember.id,
      actorName: activeMember.name,
    });
  };

  const handleToggleLikeSocialPost = (postId: string) => {
    if (!activeMember) return;
    setState((prev) => ({
      ...prev,
      socialPosts: (prev.socialPosts ?? []).map((post) => {
        if (post.id !== postId) return post;
        const alreadyLiked = post.likedByMemberIds.includes(activeMember.id);
        return {
          ...post,
          likedByMemberIds: alreadyLiked
            ? post.likedByMemberIds.filter((id) => id !== activeMember.id)
            : [...post.likedByMemberIds, activeMember.id],
        };
      }),
    }));
  };

  const handleAddSocialComment = (postId: string, text: string) => {
    const clean = text.trim();
    if (!activeMember || !clean) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      socialPosts: (prev.socialPosts ?? []).map((post) =>
        post.id === postId
          ? {
              ...post,
              comments: [
                ...post.comments,
                {
                  id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  authorId: activeMember.id,
                  authorName: activeMember.name,
                  text: clean,
                  createdAt: nowIso,
                },
              ],
            }
          : post
      ),
    }));
  };

  const handleDeleteSocialPost = (postId: string) => {
    const targetPost = (state.socialPosts ?? []).find((p) => p.id === postId);
    if (!targetPost) return;
    const canDelete =
      targetPost.authorId === activeMember?.id ||
      Boolean(activeMember?.isAdmin) ||
      isDad;
    if (!canDelete) {
      reportError('Only the post author or an Administrator can delete this post.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      socialPosts: (prev.socialPosts ?? []).filter((p) => p.id !== postId),
    }));
  };

  // Family Directory CRUD (Registration & Rights updates restricted to Admin account)
  const isCurrentUserAdmin = Boolean(activeMember?.isAdmin);

  const handleSetMemberPin = async (
    memberId: string,
    pin: string,
    options?: { markInviteAccepted?: boolean; isTemporary?: boolean },
    targetHouseholdId?: string
  ) => {
    const { pinHash, pinSalt } = await createPinRecord(pin);
    const nowIso = new Date().toISOString();
    setMultiStore((prev) => {
      const hhId =
        targetHouseholdId && prev.households[targetHouseholdId]
          ? targetHouseholdId
          : prev.activeHouseholdId;
      const ws = prev.households[hhId];
      if (!ws) return prev;
      return {
        ...prev,
        households: {
          ...prev.households,
          [hhId]: {
            ...ws,
            state: {
              ...ws.state,
              familyMembers: ws.state.familyMembers.map((m) =>
                m.id === memberId
                  ? {
                      ...m,
                      pinHash,
                      pinSalt,
                      mustChangePin: Boolean(options?.isTemporary),
                      tempPinIssuedAt: options?.isTemporary ? nowIso : undefined,
                      invitationStatus: options?.markInviteAccepted
                        ? 'Accepted'
                        : m.invitationStatus,
                    }
                  : m
              ),
            },
            updatedAt: nowIso,
          },
        },
      };
    });
  };

  const handleRegisterHousehold = useCallback(
    async (input: {
      householdName: string;
      adminName: string;
      adminEmail: string;
      adminUsername?: string;
      currency: CurrencyCode;
      pin: string;
      residenceAddress?: string;
      residenceNotes?: string;
      mustChangePin?: boolean;
    }): Promise<{ householdId: string; adminMember: FamilyMember; tempPin: string }> => {
      if (!isSystemAdminMember(activeMember)) {
        const err = new Error(
          'Only the System Administrator can add a household and assign its Household Admin.'
        );
        reportError(err, { category: 'permission', context: 'household-record' });
        throw err;
      }

      const check = isAdminIdentifierAvailable(
        multiStoreRef.current.households,
        input.adminEmail,
        input.adminUsername
      );
      if (!check.ok) {
        const err = new Error(check.reason ?? 'Administrator email or username already exists.');
        reportError(err, { category: 'validation', context: 'member-registration' });
        throw err;
      }

      const cleanPin = isValidPinFormat(input.pin) ? input.pin.trim() : generateTemporaryPin();
      const workspace = await createNewHouseholdWorkspace({
        ...input,
        pin: cleanPin,
        mustChangePin: input.mustChangePin !== false,
      });
      const adminMember = workspace.state.familyMembers[0];
      const nowIso = new Date().toISOString();
      const createdLog: AuditLogEntry = {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        eventType: 'HOUSEHOLD_REGISTERED',
        category: 'System',
        actorName: activeMember?.name || 'System Administrator',
        actorId: activeMember?.id || 'mem-admin',
        target: workspace.state.preferences.householdName,
        description: `Created clean household "${workspace.state.preferences.householdName}" (${workspace.householdId}) and issued first-time credentials for Household Admin ${adminMember.name} (${adminMember.email}).`,
        severity: 'security',
      };
      workspace.state.auditLogs = [createdLog, ...(workspace.state.auditLogs || [])];

      setMultiStore((prev) => ({
        ...prev,
        activeHouseholdId: workspace.householdId,
        households: {
          ...prev.households,
          [workspace.householdId]: workspace,
        },
      }));

      lastActivityAtRef.current = Date.now();
      setInactivitySecondsLeft(null);
      setSessionNotice(null);

      setPendingInvite(null);
      if (typeof window !== 'undefined' && window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }

      if (auth.currentUser) {
        void syncAllMembersToFirestore(
          workspace.state.familyMembers,
          workspace.householdId,
          {
            householdName: workspace.state.preferences.householdName,
            currency: workspace.state.preferences.currency,
          }
        ).catch(() => {});
      }

      return { householdId: workspace.householdId, adminMember, tempPin: cleanPin };
    },
    [activeMember, reportError]
  );

  const handleUpdateHousehold = useCallback(
    (
      targetHouseholdId: string,
      patch: {
        householdName?: string;
        currency?: CurrencyCode;
        residenceAddress?: string;
        residenceNotes?: string;
      }
    ) => {
      if (!isSystemAdminMember(activeMember)) {
        reportError('Only the System Administrator can edit household details.', {
          category: 'permission',
          context: 'household-record',
        });
        return;
      }
      const nowIso = new Date().toISOString();
      setMultiStore((prev) => {
        const ws = prev.households[targetHouseholdId];
        if (!ws) return prev;
        const nextName =
          patch.householdName !== undefined
            ? patch.householdName.trim() || ws.state.preferences.householdName
            : ws.state.preferences.householdName;
        const nextCurrency = patch.currency ?? ws.state.preferences.currency;
        const nextAddress =
          patch.residenceAddress !== undefined
            ? patch.residenceAddress.trim() || undefined
            : ws.state.preferences.residenceAddress;
        const nextNotes =
          patch.residenceNotes !== undefined
            ? patch.residenceNotes.trim() || undefined
            : ws.state.preferences.residenceNotes;

        const updateLog: AuditLogEntry = {
          id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          eventType: 'HOUSEHOLD_UPDATED',
          category: 'System',
          actorName: activeMember?.name || 'System Administrator',
          actorId: activeMember?.id || 'mem-admin',
          target: nextName,
          description: `Updated household "${nextName}" settings and residence profile.`,
          severity: 'info',
        };

        return {
          ...prev,
          households: {
            ...prev.households,
            [targetHouseholdId]: {
              ...ws,
              state: {
                ...ws.state,
                preferences: {
                  ...ws.state.preferences,
                  householdName: nextName,
                  currency: nextCurrency,
                  residenceAddress: nextAddress,
                  residenceNotes: nextNotes,
                  residenceAddedBy: nextAddress ? 'System Administrator' : ws.state.preferences.residenceAddedBy,
                  residenceAddedAt: nextAddress
                    ? ws.state.preferences.residenceAddedAt || nowIso
                    : ws.state.preferences.residenceAddedAt,
                  residenceSetupCompleted: Boolean(nextAddress),
                },
                auditLogs: [updateLog, ...(ws.state.auditLogs || [])],
              },
              updatedAt: nowIso,
            },
          },
        };
      });
    },
    [activeMember, reportError]
  );

  const handleDeleteHousehold = useCallback(
    (targetHouseholdId: string) => {
      if (!isSystemAdminMember(activeMember)) {
        reportError('Only the System Administrator can delete a household.', {
          category: 'permission',
          context: 'household-record',
        });
        return;
      }
      const existingKeys = Object.keys(multiStoreRef.current.households);
      if (existingKeys.length <= 1) {
        reportError('At least one workspace must remain active for System Administration.', {
          category: 'validation',
          context: 'household-record',
        });
        return;
      }
      setMultiStore((prev) => {
        const wsToRemove = prev.households[targetHouseholdId];
        if (!wsToRemove) return prev;
        const remainingIds = Object.keys(prev.households).filter((id) => id !== targetHouseholdId);
        if (remainingIds.length === 0) return prev;

        const nextActiveId =
          prev.activeHouseholdId === targetHouseholdId ? remainingIds[0] : prev.activeHouseholdId;
        const nextHouseholds = { ...prev.households };
        delete nextHouseholds[targetHouseholdId];

        // Ensure the System Administrator account is never lost if deleting the primary household
        const sysAdminsToPreserve = wsToRemove.state.familyMembers.filter((m) =>
          isSystemAdminMember(m)
        );
        if (sysAdminsToPreserve.length > 0 && nextHouseholds[nextActiveId]) {
          const targetWs = nextHouseholds[nextActiveId];
          const existingIds = new Set(targetWs.state.familyMembers.map((m) => m.id));
          const missingSysAdmins = sysAdminsToPreserve.filter((m) => !existingIds.has(m.id));
          if (missingSysAdmins.length > 0) {
            nextHouseholds[nextActiveId] = {
              ...targetWs,
              state: {
                ...targetWs.state,
                familyMembers: [...missingSysAdmins, ...targetWs.state.familyMembers],
              },
              updatedAt: new Date().toISOString(),
            };
          }
        }

        return {
          ...prev,
          activeHouseholdId: nextActiveId,
          households: nextHouseholds,
        };
      });
    },
    [activeMember, reportError]
  );

  const handleSelectHousehold = useCallback((householdId: string) => {
    if (!isSystemAdminMember(activeMember)) {
      return;
    }
    if (multiStoreRef.current.households[householdId]) {
      setMultiStore((prev) => ({
        ...prev,
        activeHouseholdId: householdId,
      }));
    }
  }, [activeMember]);

  const handleToggleTestEnvironment = useCallback(
    (enabled: boolean) => {
      if (!isSystemAdminMember(activeMember)) {
        reportError('Only the System Administrator can switch Test Environment mode.', {
          category: 'permission',
          context: 'household-record',
        });
        return;
      }
      setMultiStore((prev) => ({
        ...prev,
        testEnvironment: enabled,
      }));
    },
    [activeMember, reportError]
  );

  const handleAssignHouseholdAdmin = useCallback(
    async (
      targetHouseholdId: string,
      adminInput: {
        name: string;
        email: string;
        accountLabel?: string;
        pin?: string;
        isTemporary?: boolean;
      }
    ) => {
      if (!isSystemAdminMember(activeMember)) {
        const err = new Error('Only the System Administrator can assign or reassign Household Admins.');
        reportError(err, { category: 'permission', context: 'household-record' });
        throw err;
      }

      const targetWs = multiStoreRef.current.households[targetHouseholdId];
      if (!targetWs) {
        const err = new Error('Target household workspace not found.');
        reportError(err, { category: 'validation', context: 'household-record' });
        throw err;
      }

      const currentAdmin = targetWs.state.familyMembers.find(
        (m) => Boolean(m.isAdmin) && !isSystemAdminMember(m)
      );

      const check = isAdminIdentifierAvailable(
        multiStoreRef.current.households,
        adminInput.email,
        adminInput.accountLabel,
        targetHouseholdId,
        currentAdmin?.id
      );
      if (!check.ok) {
        const err = new Error(check.reason ?? 'Administrator email or username is already in use.');
        reportError(err, { category: 'validation', context: 'household-record' });
        throw err;
      }

      const nowIso = new Date().toISOString();
      let pinRecord: { pinHash: string; pinSalt: string } | undefined;
      if (adminInput.pin && isValidPinFormat(adminInput.pin)) {
        pinRecord = await createPinRecord(adminInput.pin);
      }
      const markTemp = adminInput.isTemporary !== false;

      setMultiStore((prev) => {
        const ws = prev.households[targetHouseholdId];
        if (!ws) return prev;

        let existingAdminFound = false;
        const updatedMembers = ws.state.familyMembers.map((m) => {
          if (Boolean(m.isAdmin) && !isSystemAdminMember(m)) {
            existingAdminFound = true;
            return {
              ...m,
              name: adminInput.name.trim(),
              email: adminInput.email.trim().toLowerCase(),
              accountLabel: adminInput.accountLabel?.trim() || 'Household Admin',
              ...(pinRecord
                ? {
                    pinHash: pinRecord.pinHash,
                    pinSalt: pinRecord.pinSalt,
                    mustChangePin: markTemp,
                    tempPinIssuedAt: markTemp ? nowIso : undefined,
                  }
                : {}),
            };
          }
          return m;
        });

        if (!existingAdminFound) {
          const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const newAdmin: FamilyMember = {
            id: `mem-hh-admin-${suffix}`,
            name: adminInput.name.trim(),
            role: 'Head of Household',
            email: adminInput.email.trim().toLowerCase(),
            accountLabel: adminInput.accountLabel?.trim() || 'Household Admin',
            isAdmin: true,
            rights: getDefaultMemberRights('Head of Household', true, false),
            notificationPrefs: createDefaultNotificationPrefs(),
            pinHash: pinRecord?.pinHash,
            pinSalt: pinRecord?.pinSalt,
            mustChangePin: !pinRecord || markTemp,
            tempPinIssuedAt: pinRecord && markTemp ? nowIso : undefined,
            invitationStatus: markTemp ? 'Pending' : 'Accepted',
            createdAt: nowIso,
          };
          updatedMembers.unshift(newAdmin);
        }

        const assignLog: AuditLogEntry = {
          id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          eventType: 'HOUSEHOLD_ADMIN_ASSIGNED',
          category: 'System',
          actorName: activeMember?.name || 'System Administrator',
          actorId: activeMember?.id || 'mem-admin',
          target: ws.state.preferences.householdName,
          description: `Assigned Household Admin ${adminInput.name.trim()} (${adminInput.email.trim().toLowerCase()}) for ${ws.state.preferences.householdName}.`,
          severity: 'security',
        };

        return {
          ...prev,
          households: {
            ...prev.households,
            [targetHouseholdId]: {
              ...ws,
              state: {
                ...ws.state,
                familyMembers: updatedMembers,
                auditLogs: [assignLog, ...(ws.state.auditLogs || [])],
              },
              updatedAt: nowIso,
            },
          },
        };
      });
    },
    [activeMember, reportError]
  );

  const handleDeleteHouseholdAdmin = useCallback(
    (targetHouseholdId: string, adminMemberId: string) => {
      if (!isSystemAdminMember(activeMember)) {
        reportError('Only the System Administrator can remove an assigned Household Admin.', {
          category: 'permission',
          context: 'household-record',
        });
        return;
      }
      const nowIso = new Date().toISOString();
      setMultiStore((prev) => {
        const ws = prev.households[targetHouseholdId];
        if (!ws) return prev;
        const target = ws.state.familyMembers.find((m) => m.id === adminMemberId);
        if (!target || isSystemAdminMember(target)) return prev;
        const nextMembers = ws.state.familyMembers.filter((m) => m.id !== adminMemberId);
        const delLog: AuditLogEntry = {
          id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          eventType: 'HOUSEHOLD_ADMIN_REMOVED',
          category: 'System',
          actorName: activeMember?.name || 'System Administrator',
          actorId: activeMember?.id || 'mem-admin',
          target: ws.state.preferences.householdName,
          description: `Removed assigned Household Admin ${target.name} (${target.email}) from ${ws.state.preferences.householdName}.`,
          severity: 'security',
        };
        return {
          ...prev,
          households: {
            ...prev.households,
            [targetHouseholdId]: {
              ...ws,
              state: {
                ...ws.state,
                familyMembers: nextMembers,
                auditLogs: [delLog, ...(ws.state.auditLogs || [])],
              },
              updatedAt: nowIso,
            },
          },
        };
      });
    },
    [activeMember, reportError]
  );

  const handleIssueHouseholdAdminCredentials = useCallback(
    async (
      targetHouseholdId: string,
      customPin?: string
    ): Promise<{
      tempPin: string;
      appUrl: string;
      householdName: string;
      adminName: string;
      adminEmail: string;
      adminUsername?: string;
    }> => {
      if (!isSystemAdminMember(activeMember)) {
        const err = new Error('Only the System Administrator can issue first-time Household Admin credentials.');
        reportError(err, { category: 'permission', context: 'household-record' });
        throw err;
      }
      const ws = multiStoreRef.current.households[targetHouseholdId];
      if (!ws) {
        const err = new Error('Household workspace not found.');
        reportError(err, { category: 'validation', context: 'household-record' });
        throw err;
      }
      const assignedAdmin = getHouseholdAssignedAdmin(ws);
      if (!assignedAdmin || isSystemAdminMember(assignedAdmin)) {
        const err = new Error('No Household Admin assigned to this household yet. Assign an admin first.');
        reportError(err, { category: 'validation', context: 'household-record' });
        throw err;
      }
      const cleaned = customPin?.replace(/\D/g, '').slice(0, 6);
      const tempPin = cleaned && isValidPinFormat(cleaned) ? cleaned : generateTemporaryPin();
      const { pinHash, pinSalt } = await createPinRecord(tempPin);
      const nowIso = new Date().toISOString();
      const appUrl = getAppBaseUrl();

      setMultiStore((prev) => {
        const currentWs = prev.households[targetHouseholdId];
        if (!currentWs) return prev;
        const credLog: AuditLogEntry = {
          id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          eventType: 'ADMIN_TEMP_CREDENTIALS_ISSUED',
          category: 'Security',
          actorName: activeMember?.name || 'System Administrator',
          actorId: activeMember?.id || 'mem-admin',
          target: assignedAdmin.email,
          description: `Issued first-time login PIN for Household Admin ${assignedAdmin.name} (${currentWs.state.preferences.householdName}).`,
          severity: 'security',
        };
        return {
          ...prev,
          households: {
            ...prev.households,
            [targetHouseholdId]: {
              ...currentWs,
              state: {
                ...currentWs.state,
                familyMembers: currentWs.state.familyMembers.map((m) =>
                  m.id === assignedAdmin.id
                    ? {
                        ...m,
                        pinHash,
                        pinSalt,
                        mustChangePin: true,
                        tempPinIssuedAt: nowIso,
                        invitationStatus: 'Pending',
                      }
                    : m
                ),
                auditLogs: [credLog, ...(currentWs.state.auditLogs || [])],
              },
              updatedAt: nowIso,
            },
          },
        };
      });

      return {
        tempPin,
        appUrl,
        householdName: ws.state.preferences.householdName,
        adminName: assignedAdmin.name,
        adminEmail: assignedAdmin.email,
        adminUsername: assignedAdmin.accountLabel,
      };
    },
    [activeMember, reportError]
  );

  const handleAddMember = async (
    input: Omit<FamilyMember, 'id' | 'createdAt'>,
    options?: { tempPin?: string }
  ): Promise<{ member: FamilyMember; tempPin?: string; inviteLink?: string }> => {
    if (!isCurrentUserAdmin && !isSystemAdminMember(activeMember)) {
      const err = new Error('Only an Admin account can register family members.');
      reportError(err, { category: 'permission', context: 'member-registration' });
      throw err;
    }
    const normalizedInputEmail = input.email.trim().toLowerCase();
    if (
      input.role === 'System Administrator' ||
      normalizedInputEmail === 'innocent.basaliza@homemanagementhub.local' ||
      normalizedInputEmail === 'admin@homemanagementhub.local' ||
      normalizedInputEmail === 'admin@homemanagementhub.com' ||
      normalizedInputEmail === 'homemanagement-hub.com'
    ) {
      const err = new Error(
        'Only one System Administrator account (innocent.basaliza@homemanagementhub.local) is allowed.'
      );
      reportError(err, { category: 'validation', context: 'member-registration' });
      throw err;
    }
    if (input.isAdmin) {
      const availability = isAdminIdentifierAvailable(
        multiStoreRef.current.households,
        input.email,
        input.accountLabel
      );
      if (!availability.ok) {
        const err = new Error(
          availability.reason ?? 'Administrator email or username is already registered.'
        );
        reportError(err, { category: 'validation', context: 'member-registration' });
        throw err;
      }
    }

    const nowIso = new Date().toISOString();
    const memberId = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanedTempPin = options?.tempPin?.replace(/\D/g, '').slice(0, 6);
    const tempPin =
      cleanedTempPin && isValidPinFormat(cleanedTempPin)
        ? cleanedTempPin
        : '12345';
    let pinHash: string;
    let pinSalt: string;
    try {
      const pinRecord = await Promise.race([
        createPinRecord(tempPin),
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () => reject(new Error('Network timeout while registering member credentials.')),
            10000
          )
        ),
      ]);
      pinHash = pinRecord.pinHash;
      pinSalt = pinRecord.pinSalt;
    } catch (err) {
      reportError(err, { context: 'member-registration' });
      throw err;
    }
    const appUrl = getAppBaseUrl();

    const autoEmail = !isRegisteredEmail(input.email)
      ? generateMemberEmail(
          input.firstName || input.name.split(/\s+/)[0] || '',
          input.middleName,
          input.surname
        )
      : '';
    const resolvedMemberEmail =
      isRegisteredEmail(input.email) ? input.email.trim().toLowerCase() : autoEmail || '—';

    const finalMember: FamilyMember = {
      ...input,
      email: resolvedMemberEmail,
      ...(input.isAdmin
        ? {
            rights: getDefaultMemberRights('System Administrator', true, false),
          }
        : {}),
      id: memberId,
      createdAt: nowIso,
      pinHash,
      pinSalt,
      mustChangePin: true,
      tempPinIssuedAt: nowIso,
      notificationPrefs: input.notificationPrefs ?? createDefaultNotificationPrefs(),
    };

    let provisionedWalletNumber = '';
    setState((prev) => {
      const nextMembers = [...prev.familyMembers, finalMember];
      const nextWallets = ensureHouseholdSaccoWallets(
        nextMembers,
        prev.saccoWallets || [],
        prev.saccoDeposits || [],
        prev.saccoLoans || []
      );
      provisionedWalletNumber =
        nextWallets.find((w) => w.memberId === finalMember.id)?.walletNumber ?? '';
      return {
        ...prev,
        familyMembers: nextMembers,
        saccoWallets: nextWallets,
        events: syncMemberBirthdaysToEvents(nextMembers, prev.events),
      };
    });

    if (auth.currentUser) {
      void syncMemberToFirestore(finalMember, activeHouseholdId, {
        householdName: state.preferences.householdName,
        currency: state.preferences.currency,
      }).catch((err) => {
        reportError(err, { context: 'member-registration' });
      });
      if (isSaccoWalletEligibleMember(finalMember)) {
        const walletToSync = ensureHouseholdSaccoWallets(
          [...state.familyMembers, finalMember],
          state.saccoWallets || [],
          state.saccoDeposits || [],
          state.saccoLoans || []
        ).find((w) => w.memberId === finalMember.id);
        if (walletToSync) {
          void syncSaccoWalletToFirestore(walletToSync, activeHouseholdId, finalMember.email, {
            householdName: state.preferences.householdName,
            currency: state.preferences.currency,
          }).catch(() => {});
        }
      }
    }

    pushNotification({
      category: 'security',
      title: `New Family Member Registered: ${finalMember.name}`,
      message: `${activeMember?.name ?? 'Admin'} registered ${finalMember.name} (${finalMember.role})${provisionedWalletNumber ? ` with Sacco Wallet ${provisionedWalletNumber}` : ''}. Login credentials message is ready for Admin to copy and send.`,
      targetTab: 'family',
      recipientMemberIds: [activeMember?.id ?? 'mem-1'],
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Admin',
    });

    return { member: finalMember, tempPin, inviteLink: appUrl };
  };

  const handleGenerateTempPin = async (
    memberId: string
  ): Promise<{ tempPin: string; inviteLink: string }> => {
    if (!isCurrentUserAdmin && !isSystemAdminMember(activeMember)) {
      const err = new Error('Only an Admin account can generate temporary PINs for household members.');
      reportError(err, { category: 'permission', context: 'member-registration' });
      throw err;
    }
    const targetMember = state.familyMembers.find((m) => m.id === memberId);
    if (!targetMember) {
      const err = new Error('Family member record not found.');
      reportError(err, { category: 'validation', context: 'member-registration' });
      throw err;
    }
    const tempPin = '12345';
    let pinHash: string;
    let pinSalt: string;
    try {
      const pinRecord = await Promise.race([
        createPinRecord(tempPin),
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () => reject(new Error('Network timeout while generating temporary PIN.')),
            10000
          )
        ),
      ]);
      pinHash = pinRecord.pinHash;
      pinSalt = pinRecord.pinSalt;
    } catch (err) {
      reportError(err, { context: 'member-registration' });
      throw err;
    }
    const nowIso = new Date().toISOString();
    const appUrl = getAppBaseUrl();
    const updatedMember: FamilyMember = {
      ...targetMember,
      pinHash,
      pinSalt,
      mustChangePin: true,
      tempPinIssuedAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.map((m) => (m.id === memberId ? updatedMember : m)),
    }));

    if (auth.currentUser) {
      void syncMemberToFirestore(updatedMember, activeHouseholdId, {
        householdName: state.preferences.householdName,
        currency: state.preferences.currency,
      }).catch((err) => {
        reportError(err, { context: 'member-registration' });
      });
    }

    pushNotification({
      category: 'security',
      title: `Temporary PIN Generated for ${targetMember.name}`,
      message: `${activeMember?.name ?? 'Admin'} generated a temporary sign-in PIN for ${targetMember.name} to copy and send manually.`,
      targetTab: 'family',
      recipientMemberIds: [activeMember?.id ?? 'mem-1'],
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Admin',
    });

    return { tempPin, inviteLink: appUrl };
  };

  const handleUpdateMember = (id: string, patch: Partial<FamilyMember>) => {
    if (!isCurrentUserAdmin) {
      reportError('Only an Admin account can update family member records or Member Rights.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    const existingMember = state.familyMembers.find((m) => m.id === id);

    if (!isSystemAdminMember(activeMember) && isSystemAdminMember(existingMember)) {
      reportError(
        'Household Admins cannot modify the System Administrator account.',
        { category: 'permission', context: 'household-record' }
      );
      return;
    }
    const nextRole = patch.role ?? existingMember?.role ?? 'Relative';
    const nextIsAdmin = patch.isAdmin ?? existingMember?.isAdmin ?? false;
    const patchEmailLower = (patch.email ?? '').trim().toLowerCase();
    if (
      id !== 'mem-admin' &&
      (nextRole === 'System Administrator' ||
        patchEmailLower === 'innocent.basaliza@homemanagementhub.local' ||
        patchEmailLower === 'admin@homemanagementhub.local' ||
        patchEmailLower === 'admin@homemanagementhub.com')
    ) {
      reportError(
        'Only one System Administrator account (innocent.basaliza@homemanagementhub.local) is allowed.',
        { category: 'validation', context: 'household-record' }
      );
      return;
    }
    const isSystemAdminTarget = isSystemAdminMember({
      id,
      role: nextRole,
      email: patch.email ?? existingMember?.email ?? '',
      isAdmin: nextIsAdmin,
    });

    if (isSystemAdminTarget || nextIsAdmin) {
      const check = isAdminIdentifierAvailable(
        multiStoreRef.current.households,
        patch.email ?? existingMember?.email ?? '',
        patch.accountLabel !== undefined ? patch.accountLabel : existingMember?.accountLabel,
        activeHouseholdId,
        id
      );
      if (!check.ok) {
        reportError(
          check.reason ?? 'Administrator email or username conflicts with another household.',
          {
            category: 'validation',
            context: 'household-record',
          }
        );
        return;
      }
    }

    const resolvedAdminLabel =
      patch.accountLabel !== undefined
        ? patch.accountLabel.trim() || undefined
        : existingMember?.accountLabel;

    const sanitizedPatch: Partial<FamilyMember> = isSystemAdminTarget
      ? {
          ...patch,
          role: 'System Administrator',
          isAdmin: true,
          accountLabel: resolvedAdminLabel,
        }
      : patch;
    const resolvedUpdatePatch: Partial<FamilyMember> = { ...sanitizedPatch };
    // Never overwrite or clear assigned PIN credentials during profile/directory edits
    delete resolvedUpdatePatch.pinHash;
    delete resolvedUpdatePatch.pinSalt;
    delete resolvedUpdatePatch.mustChangePin;
    delete resolvedUpdatePatch.tempPinIssuedAt;

    if (!isSystemAdminTarget && existingMember) {
      const nextFirst = resolvedUpdatePatch.firstName ?? existingMember.firstName ?? '';
      const nextMiddle =
        'middleName' in resolvedUpdatePatch ? resolvedUpdatePatch.middleName : existingMember.middleName;
      const nextSurname =
        'surname' in resolvedUpdatePatch ? resolvedUpdatePatch.surname : existingMember.surname;
      const candidateEmail = resolvedUpdatePatch.email ?? existingMember.email;
      if (!isRegisteredEmail(candidateEmail) && (nextFirst || nextSurname)) {
        const autoGenerated = generateMemberEmail(nextFirst, nextMiddle, nextSurname);
        if (autoGenerated) {
          resolvedUpdatePatch.email = autoGenerated;
        }
      }
    }

    const updatedMember = existingMember ? { ...existingMember, ...resolvedUpdatePatch } : null;

    setState((prev) => {
      const nextMembers = prev.familyMembers.map((m) =>
        m.id === id ? { ...m, ...resolvedUpdatePatch } : m
      );
      return {
        ...prev,
        familyMembers: nextMembers,
        saccoWallets: ensureHouseholdSaccoWallets(
          nextMembers,
          prev.saccoWallets || [],
          prev.saccoDeposits || [],
          prev.saccoLoans || []
        ),
        events: syncMemberBirthdaysToEvents(nextMembers, prev.events),
      };
    });

    if (updatedMember && auth.currentUser) {
      void syncMemberToFirestore(updatedMember, activeHouseholdId, {
        householdName: state.preferences.householdName,
        currency: state.preferences.currency,
      }).catch((err) => {
        reportError(err, { context: 'household-record' });
      });
    }
  };

  const handleDeleteMember = (id: string) => {
    if (!isCurrentUserAdmin && !isSystemAdminMember(activeMember)) {
      reportError('Only an Admin account can remove a family member from the directory.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    const targetMember = state.familyMembers.find((m) => m.id === id);
    if (targetMember && isSystemAdminMember(targetMember)) {
      reportError('The System Administrator account cannot be deleted from a household directory.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    const totalAdminCount = state.familyMembers.filter(
      (m) => Boolean(m.isAdmin) || isSystemAdminMember(m)
    ).length;
    if (
      targetMember &&
      Boolean(targetMember.isAdmin) &&
      !isSystemAdminMember(targetMember) &&
      totalAdminCount <= 1
    ) {
      reportError('A household must retain at least one Admin account.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    const canDelete = state.familyMembers.length > 1;
    setState((prev) => {
      const nextMembers =
        prev.familyMembers.length > 1
          ? prev.familyMembers.filter((m) => m.id !== id)
          : prev.familyMembers;
      return {
        ...prev,
        familyMembers: nextMembers,
        saccoWallets: ensureHouseholdSaccoWallets(
          nextMembers,
          (prev.saccoWallets || []).filter((w) => w.memberId !== id),
          prev.saccoDeposits || [],
          prev.saccoLoans || []
        ),
        events: syncMemberBirthdaysToEvents(nextMembers, prev.events),
      };
    });

    if (canDelete && auth.currentUser) {
      void deleteMemberFromFirestore(id, activeHouseholdId).catch((err) => {
        reportError(err, { context: 'household-record' });
      });
      void deleteSaccoWalletFromFirestore(id, activeHouseholdId).catch(() => {});
    }
  };

  const handleAddAuditLog = useCallback(
    (entry: Omit<AuditLogEntry, 'id' | 'timestamp'>) => {
      const newEntry: AuditLogEntry = {
        ...entry,
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        auditLogs: [newEntry, ...(prev.auditLogs || [])],
      }));
    },
    [setState]
  );

  const handleClearAuditLogs = useCallback(() => {
    setState((prev) => ({
      ...prev,
      auditLogs: [],
    }));
  }, [setState]);

  const handlePublishCleanProductionState = useCallback(() => {
    const published = createPublishedProductionState(state);
    const normalized: HubState = {
      ...published,
      preferences: {
        ...published.preferences,
        householdId: activeHouseholdId,
      },
    };
    setMultiStore((prev) =>
      ensureSystemAdminInStore({
        ...prev,
        testEnvironment: false,
        households: {
          ...prev.households,
          [activeHouseholdId]: {
            ...(prev.households[activeHouseholdId] ?? {
              householdId: activeHouseholdId,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              state: normalized,
            }),
            state: normalized,
            updatedAt: new Date().toISOString(),
          },
        },
      })
    );
    if (auth.currentUser) {
      void syncAllMembersToFirestore(normalized.familyMembers, activeHouseholdId, {
        householdName: normalized.preferences.householdName,
        currency: normalized.preferences.currency,
      }).catch(() => {});
    }
  }, [state, activeHouseholdId]);

  // Self-service Profile & Security handlers (for Settings tab)
  const handleUpdateOwnProfile = (
    patch: Partial<
      Pick<
        FamilyMember,
        'name' | 'firstName' | 'middleName' | 'surname' | 'email' | 'phone' | 'birthday' | 'dietaryNotes' | 'photoUrl'
      >
    >
  ) => {
    if (!activeMember) return;
    const updatedOwnMember: FamilyMember = {
      ...activeMember,
      ...patch,
    };
    setMultiStore((prev) => {
      const nextHouseholds = { ...prev.households };
      let updated = false;
      for (const [hhId, ws] of Object.entries(prev.households)) {
        if (ws.state.familyMembers.some((m) => m.id === activeMember.id)) {
          const nextMembers = ws.state.familyMembers.map((m) =>
            m.id === activeMember.id ? { ...m, ...patch } : m
          );
          nextHouseholds[hhId] = {
            ...ws,
            state: {
              ...ws.state,
              familyMembers: nextMembers,
              events: syncMemberBirthdaysToEvents(nextMembers, ws.state.events),
            },
            updatedAt: new Date().toISOString(),
          };
          updated = true;
        }
      }
      return updated ? { ...prev, households: nextHouseholds } : prev;
    });
    if (auth.currentUser && (isCurrentUserAdmin || isSystemAdminMember(activeMember))) {
      void syncMemberToFirestore(updatedOwnMember, activeHouseholdId, {
        householdName: state.preferences.householdName,
        currency: state.preferences.currency,
      }).catch((err) => {
        reportError(err, { context: 'household-record' });
      });
    }
  };

  const handleUpdateOwnPin = async (
    currentPin: string,
    newPin: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!activeMember) {
      return { ok: false, error: 'No active signed-in member.' };
    }
    if (!isValidPinFormat(newPin)) {
      return { ok: false, error: 'New PIN must be 4 to 6 numeric digits.' };
    }
    if (activeMember.pinHash && activeMember.pinSalt) {
      const matches = await verifyMemberPin(activeMember, currentPin);
      if (!matches) {
        return { ok: false, error: 'Current PIN is incorrect.' };
      }
    }
    const { pinHash, pinSalt } = await createPinRecord(newPin);
    setMultiStore((prev) => {
      const nextHouseholds = { ...prev.households };
      for (const [hhId, ws] of Object.entries(prev.households)) {
        if (ws.state.familyMembers.some((m) => m.id === activeMember.id)) {
          nextHouseholds[hhId] = {
            ...ws,
            state: {
              ...ws.state,
              familyMembers: ws.state.familyMembers.map((m) =>
                m.id === activeMember.id
                  ? {
                      ...m,
                      pinHash,
                      pinSalt,
                      mustChangePin: false,
                      tempPinIssuedAt: undefined,
                      invitationStatus: 'Accepted',
                    }
                  : m
              ),
            },
            updatedAt: new Date().toISOString(),
          };
        }
      }
      return { ...prev, households: nextHouseholds };
    });
    return { ok: true };
  };

  const handleAuthenticated = (
    memberId: string,
    clearInvite = false,
    targetHouseholdId?: string
  ) => {
    const nowIso = new Date().toISOString();
    lastActivityAtRef.current = Date.now();
    lastPresenceStampRef.current = Date.now();
    setInactivitySecondsLeft(null);
    setSessionNotice(null);
    const prevAuthId = authenticatedMemberIdRef.current;
    const targetHh =
      targetHouseholdId && multiStoreRef.current.households[targetHouseholdId]
        ? targetHouseholdId
        : multiStoreRef.current.activeHouseholdId;
    const authenticatedTarget = multiStoreRef.current.households[targetHh]?.state.familyMembers.find(
      (m) => m.id === memberId
    );
    const loggingInAsSysAdmin = isSystemAdminMember(authenticatedTarget);

    setMultiStore((prev) => {
      const hhId =
        targetHouseholdId && prev.households[targetHouseholdId]
          ? targetHouseholdId
          : prev.activeHouseholdId;
      const ws = prev.households[hhId];
      if (!ws) return prev;
      const member = ws.state.familyMembers.find((m) => m.id === memberId);
      const updatedMembers = ws.state.familyMembers.map((m) => {
        if (m.id === memberId) {
          return { ...m, isOnline: true, lastSeenAt: nowIso };
        }
        if (prevAuthId && m.id === prevAuthId && m.isOnline) {
          return { ...m, isOnline: false, lastSeenAt: m.lastSeenAt ?? nowIso };
        }
        return m;
      });
      return {
        ...prev,
        activeHouseholdId: hhId,
        households: {
          ...prev.households,
          [hhId]: {
            ...ws,
            state: {
              ...ws.state,
              familyMembers: updatedMembers,
              lastSyncedAt: nowIso,
              deviceSyncs: upsertDeviceSyncRecord(ws.state.deviceSyncs, {
                deviceId,
                deviceName,
                memberId,
                memberName: member?.name ?? 'Member',
                platform: platformLabel,
                lastSyncedAt: nowIso,
                status: isOnline ? 'Synced' : 'Offline Pending',
              }),
              preferences: {
                ...ws.state.preferences,
                householdId: hhId,
                activeMemberId: memberId,
              },
            },
            updatedAt: nowIso,
          },
        },
      };
    });
    if (auth.currentUser) {
      void syncMemberPresenceToFirestore(memberId, true, nowIso, targetHh).catch(() => {});
    }
    if (isSupabaseConfigured()) {
      void syncMemberPresenceToSupabase(memberId, true, nowIso).catch(() => {});
      if (prevAuthId && prevAuthId !== memberId) {
        void syncMemberPresenceToSupabase(prevAuthId, false, nowIso).catch(() => {});
      }
    }
    setAuthenticatedMemberId(memberId);
    if (loggingInAsSysAdmin) {
      setSettingsSubTab('admin');
    }
    setActiveTab('overview');
    if (clearInvite) {
      setPendingInvite(null);
      if (typeof window !== 'undefined' && window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  };

  const handleSyncNow = () => {
    const syncedAt = markLocalChangesSynced();
    setState((prev) => ({
      ...prev,
      lastSyncedAt: syncedAt,
      deviceSyncs: upsertDeviceSyncRecord(prev.deviceSyncs, {
        deviceId,
        deviceName,
        memberId: activeMember?.id ?? 'mem-1',
        memberName: activeMember?.name ?? 'Head of Household',
        platform: platformLabel,
        lastSyncedAt: syncedAt,
        status: isOnline ? 'Synced' : 'Offline Pending',
      }),
    }));
    if (isSupabaseConfigured() && isOnline) {
      void flushStoreToSupabase(multiStoreRef.current);
    }
  };

  const handleUpdateDeviceName = (nextName: string) => {
    const savedName = setDeviceName(nextName);
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      deviceSyncs: upsertDeviceSyncRecord(prev.deviceSyncs, {
        deviceId,
        deviceName: savedName,
        memberId: activeMember?.id ?? 'mem-1',
        memberName: activeMember?.name ?? 'Head of Household',
        platform: platformLabel,
        lastSyncedAt: nowIso,
        status: isOnline && unsyncedChanges === 0 ? 'Synced' : 'Offline Pending',
      }),
    }));
  };

  const handleAcceptInvitationLink = (token: string, memberId?: string) => {
    setPendingInvite({ token, memberId, householdId: activeHouseholdId });
    setAuthenticatedMemberId(null);
    setMobileMenuOpen(false);
  };

  const handleLogout = useCallback((reason?: unknown) => {
    const leavingMemberId = authenticatedMemberIdRef.current;
    const leavingHouseholdId = activeHouseholdIdRef.current;
    const nowIso = new Date().toISOString();

    if (leavingMemberId) {
      setMultiStore((prev) => {
        let changed = false;
        const nextHouseholds: MultiHouseholdStore['households'] = {};
        for (const [hhKey, ws] of Object.entries(prev.households)) {
          const hasMember = ws.state.familyMembers.some((m) => m.id === leavingMemberId);
          if (!hasMember) {
            nextHouseholds[hhKey] = ws;
            continue;
          }
          changed = true;
          nextHouseholds[hhKey] = {
            ...ws,
            state: {
              ...ws.state,
              familyMembers: ws.state.familyMembers.map((m) =>
                m.id === leavingMemberId
                  ? { ...m, isOnline: false, lastSeenAt: nowIso }
                  : m
              ),
            },
            updatedAt: nowIso,
          };
        }
        return changed ? { ...prev, households: nextHouseholds } : prev;
      });
      if (auth.currentUser) {
        void syncMemberPresenceToFirestore(
          leavingMemberId,
          false,
          nowIso,
          leavingHouseholdId
        ).catch(() => {});
      }
      if (isSupabaseConfigured()) {
        void syncMemberPresenceToSupabase(leavingMemberId, false, nowIso).catch(() => {});
      }
    }

    setAuthenticatedMemberId(null);
    setPendingInvite(null);
    setMobileMenuOpen(false);
    setInactivitySecondsLeft(null);
    setSessionNotice(typeof reason === 'string' && reason.trim() ? reason : null);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Track active member heartbeat, last-seen online timestamp, and 5-minute inactivity sign-out
  useEffect(() => {
    if (!authenticatedMemberId) {
      setInactivitySecondsLeft(null);
      return;
    }

    const nowMs = Date.now();
    lastActivityAtRef.current = nowMs;
    lastPresenceStampRef.current = nowMs;
    setInactivitySecondsLeft(null);

    const stampPresenceHeartbeat = (force = false) => {
      const now = Date.now();
      if (!force && now - lastPresenceStampRef.current < 60_000) {
        return;
      }
      lastPresenceStampRef.current = now;
      const nowIso = new Date(now).toISOString();
      setState((prev) => ({
        ...prev,
        familyMembers: prev.familyMembers.map((m) =>
          m.id === authenticatedMemberId
            ? { ...m, isOnline: true, lastSeenAt: nowIso }
            : m
        ),
      }));
      if (auth.currentUser) {
        void syncMemberPresenceToFirestore(
          authenticatedMemberId,
          true,
          nowIso,
          activeHouseholdIdRef.current
        ).catch(() => {});
      }
      if (isSupabaseConfigured()) {
        void syncMemberPresenceToSupabase(authenticatedMemberId, true, nowIso).catch(() => {});
      }
    };

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivityAtRef.current >= 1000) {
        lastActivityAtRef.current = now;
      }
      setInactivitySecondsLeft((prev) => (prev !== null ? null : prev));
    };

    const evaluateInactivity = () => {
      const elapsed = Date.now() - lastActivityAtRef.current;
      if (elapsed >= INACTIVITY_TIMEOUT_MS) {
        handleLogout('You were automatically signed out after 5 minutes of inactivity.');
        return;
      }
      if (elapsed >= INACTIVITY_WARNING_MS) {
        const remainingSeconds = Math.max(
          1,
          Math.ceil((INACTIVITY_TIMEOUT_MS - elapsed) / 1000)
        );
        setInactivitySecondsLeft(remainingSeconds);
      } else {
        setInactivitySecondsLeft((prev) => (prev !== null ? null : prev));
        stampPresenceHeartbeat(false);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastActivityAtRef.current;
        evaluateInactivity();
        if (elapsed < INACTIVITY_TIMEOUT_MS && Date.now() - lastPresenceStampRef.current >= 30_000) {
          stampPresenceHeartbeat(true);
        }
      }
    };

    const handlePageUnload = () => {
      const leavingId = authenticatedMemberIdRef.current;
      if (!leavingId) return;
      const nowIso = new Date().toISOString();
      const store = multiStoreRef.current;
      const nextHouseholds: MultiHouseholdStore['households'] = {};
      for (const [hhKey, ws] of Object.entries(store.households)) {
        nextHouseholds[hhKey] = {
          ...ws,
          state: {
            ...ws.state,
            familyMembers: ws.state.familyMembers.map((m) =>
              m.id === leavingId ? { ...m, isOnline: false, lastSeenAt: nowIso } : m
            ),
          },
          updatedAt: nowIso,
        };
      }
      saveMultiHouseholdStore({ ...store, households: nextHouseholds });
      if (
        isSupabaseConfigured() &&
        supabaseUrl &&
        supabaseAnonKey &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        void fetch(
          `${supabaseUrl}/rest/v1/household_members?id=eq.${encodeURIComponent(leavingId)}`,
          {
            method: 'PATCH',
            keepalive: true,
            headers: {
              apikey: supabaseAnonKey,
              Authorization: `Bearer ${supabaseAnonKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ is_online: false, last_seen_at: nowIso }),
          }
        ).catch(() => {});
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'pointerdown',
      'scroll',
      'wheel',
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, recordActivity, { passive: true });
    });
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('pagehide', handlePageUnload);
    window.addEventListener('beforeunload', handlePageUnload);

    const intervalId = window.setInterval(evaluateInactivity, 1000);

    return () => {
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, recordActivity);
      });
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('pagehide', handlePageUnload);
      window.removeEventListener('beforeunload', handlePageUnload);
      window.clearInterval(intervalId);
    };
  }, [authenticatedMemberId, handleLogout, setState]);

  const handleNotifyAdminForgotPassword = useCallback(
    (info: {
      identifier?: string;
      member?: FamilyMember;
      stage?: 'clicked' | 'submitted';
      householdId?: string;
      recoveryType?: 'username' | 'password';
    }) => {
      const targetHhId =
        info.householdId && multiStoreRef.current.households[info.householdId]
          ? info.householdId
          : activeHouseholdIdRef.current;
      const targetWs = multiStoreRef.current.households[targetHhId];
      const targetMembers = targetWs?.state.familyMembers ?? state.familyMembers;

      const cleanId = info.identifier?.trim();
      const matchedMember =
        info.member ??
        (cleanId ? findMemberByIdentifier(targetMembers, cleanId) : undefined);

      const headAdminInfo = findHeadOfHouseholdAdmin(
        targetMembers,
        multiStoreRef.current.households
      );
      const adminMembers = targetMembers.filter((m) => m.isAdmin || isSystemAdminMember(m));
      const adminIds = Array.from(
        new Set([
          ...(headAdminInfo.admin ? [headAdminInfo.admin.id] : []),
          ...adminMembers.map((m) => m.id),
          ...(adminMembers.length === 0 ? ['mem-admin'] : []),
        ])
      );

      const actorDisplay = matchedMember
        ? `${matchedMember.name}${
            matchedMember.email && matchedMember.email !== '—'
              ? ` (${matchedMember.email})`
              : matchedMember.phone && matchedMember.phone !== '—'
              ? ` (${matchedMember.phone})`
              : ''
          }`
        : cleanId
        ? cleanId
        : 'A household member';

      const isUsernameRecovery = info.recoveryType === 'username';
      const isSubmitted = info.stage === 'submitted';

      const notificationPayload: Omit<MemberNotification, 'id' | 'readByMemberIds' | 'createdAt'> = {
        category: 'security',
        title: isUsernameRecovery
          ? isSubmitted
            ? `🔎 Username Recovery Email Prepared${matchedMember ? `: ${matchedMember.name}` : ''}`
            : `🔎 Forgot Username Clicked${matchedMember ? `: ${matchedMember.name}` : ''}`
          : isSubmitted
          ? `🔑 Password / PIN Reset Requested${matchedMember ? `: ${matchedMember.name}` : ''}`
          : `🔑 Forgot Password Clicked${matchedMember ? `: ${matchedMember.name}` : ''}`,
        message: isUsernameRecovery
          ? isSubmitted
            ? `${actorDisplay} triggered an email prompt to ${headAdminInfo.name} (${headAdminInfo.email}) to recover their username/login ID.`
            : `${actorDisplay} clicked "Forgot Username" on the sign-in screen and was prompted to email Head of Household (${headAdminInfo.name}).`
          : isSubmitted
          ? `${actorDisplay} triggered a password/PIN reset request to ${headAdminInfo.name} (${headAdminInfo.email}). Review their account in Family Directory if they need a temporary PIN.`
          : `${actorDisplay} clicked "Forgot Password / Reset PIN" on the sign-in screen and was prompted to email Head of Household (${headAdminInfo.name}).`,
        targetTab: 'family',
        recipientMemberIds: adminIds,
        actorMemberId: matchedMember?.id,
        actorName: matchedMember?.name ?? (cleanId || 'Member'),
      };

      const nowIso = new Date().toISOString();
      const recoveryInboxMessage: MailboxMessage | null = isSubmitted
        ? {
            id: `msg-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            householdId: targetHhId,
            householdName: targetWs?.state.preferences.householdName || 'Basaliza Hub',
            fromMemberId: matchedMember?.id ?? 'guest-recovery',
            fromName: matchedMember?.name ?? (cleanId || 'Basaliza Hub Member'),
            toMemberId: headAdminInfo.admin?.id ?? adminIds[0],
            toName: headAdminInfo.name,
            toEmail: headAdminInfo.email,
            deliveryChannel: 'In-App',
            subject: isUsernameRecovery
              ? `Basaliza Hub — Forgot Username Request (${actorDisplay})`
              : `Basaliza Hub — Password / PIN Reset Request (${actorDisplay})`,
            body: isUsernameRecovery
              ? `${actorDisplay} requested assistance recovering their registered username/login ID.\n\nPlease verify their identity and share their login username or email via Family Directory.`
              : `${actorDisplay} requested assistance resetting their Security PIN / password.\n\nPlease issue a temporary 4–6 digit PIN in Family Directory if needed.`,
            tag: 'Family',
            sentAt: nowIso,
            read: false,
            starred: true,
          }
        : null;

      if (targetHhId === activeHouseholdIdRef.current) {
        pushNotification(notificationPayload);
        if (recoveryInboxMessage) {
          setState((prev) => ({
            ...prev,
            messages: [recoveryInboxMessage, ...prev.messages],
          }));
        }
        return;
      }

      const notification: MemberNotification = {
        ...notificationPayload,
        id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: nowIso,
        readByMemberIds: [],
      };
      setMultiStore((prev) => {
        const ws = prev.households[targetHhId];
        if (!ws) return prev;
        return {
          ...prev,
          households: {
            ...prev.households,
            [targetHhId]: {
              ...ws,
              state: {
                ...ws.state,
                notifications: [notification, ...ws.state.notifications].slice(0, 120),
                messages: recoveryInboxMessage
                  ? [recoveryInboxMessage, ...ws.state.messages]
                  : ws.state.messages,
              },
              updatedAt: nowIso,
            },
          },
        };
      });
    },
    [state.familyMembers, pushNotification, setState]
  );

  // Mailbox CRUD (strictly internal: same-household members <-> each other OR System Administrator)
  const sysAdminResolution = useMemo(
    () => findSystemAdminInStore(multiStore.households),
    [multiStore.households]
  );

  const mailboxMembers = useMemo(() => {
    const ownMembers = state.familyMembers.filter((m) => !isSystemAdminMember(m));
    if (isSysAdmin) {
      return ownMembers;
    }

    // Household Admin / Members: strictly same household members + System Administrator
    if (sysAdminResolution) {
      const sysAdminEntry: FamilyMember = {
        ...sysAdminResolution.member,
        name: 'System Administrator',
        accountLabel: 'Platform System Admin',
      };
      return [...ownMembers, sysAdminEntry];
    }
    return ownMembers;
  }, [isSysAdmin, state.familyMembers, sysAdminResolution]);

  const mailboxMessages = useMemo(() => {
    return state.messages;
  }, [state.messages]);

  const searchSummary = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return [] as { tab: ActiveTab; label: string; count: number }[];
    const canSeeAdminFin = Boolean(activeMember?.isAdmin) || isSysAdmin;
    const items: { tab: ActiveTab; label: string; count: number }[] = [];

    const billCount = state.bills.filter(
      (b) =>
        b.title.toLowerCase().includes(gq) ||
        b.category.toLowerCase().includes(gq) ||
        b.dueDate.toLowerCase().includes(gq) ||
        (b.requestedBy ?? '').toLowerCase().includes(gq)
    ).length;
    if (billCount > 0) items.push({ tab: 'bills', label: '🧾 Bills & Utilities', count: billCount });

    const reqCount = state.requests.filter(
      (r) =>
        r.item.toLowerCase().includes(gq) ||
        r.category.toLowerCase().includes(gq) ||
        r.requestedBy.toLowerCase().includes(gq) ||
        r.notes.toLowerCase().includes(gq)
    ).length;
    if (reqCount > 0) items.push({ tab: 'requests', label: '📋 Household Requests', count: reqCount });

    const taskCount = state.tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(gq) ||
        t.category.toLowerCase().includes(gq) ||
        t.assignedTo.toLowerCase().includes(gq) ||
        (t.notes ?? '').toLowerCase().includes(gq)
    ).length;
    if (taskCount > 0) items.push({ tab: 'tasks', label: '✅ Task Management', count: taskCount });

    const eventCount = state.events.filter(
      (e) =>
        e.title.toLowerCase().includes(gq) ||
        e.location.toLowerCase().includes(gq) ||
        e.category.toLowerCase().includes(gq) ||
        e.attendees.some((a) => a.toLowerCase().includes(gq))
    ).length;
    if (eventCount > 0) {
      items.push({ tab: 'calendar', label: '📅 Family Calendar', count: eventCount });
    }
    const meetingCount = (state.meetings || []).filter(
      (m) =>
        m.title.toLowerCase().includes(gq) ||
        m.location.toLowerCase().includes(gq) ||
        m.agenda.toLowerCase().includes(gq) ||
        m.attendees.some((a) => a.name.toLowerCase().includes(gq))
    ).length;
    if (meetingCount > 0) {
      items.push({ tab: 'meetings', label: '🏛️ Committee Meetings', count: meetingCount });
    }

    const shopInvCount =
      state.shoppingList.filter(
        (s) => s.name.toLowerCase().includes(gq) || s.category.toLowerCase().includes(gq)
      ).length +
      state.inventory.filter(
        (i) =>
          i.name.toLowerCase().includes(gq) ||
          i.category.toLowerCase().includes(gq) ||
          i.location.toLowerCase().includes(gq)
      ).length;
    if (shopInvCount > 0) {
      items.push({ tab: 'inventory', label: '🛒 Shopping & Inventory', count: shopInvCount });
    }

    const mealCount = state.meals.filter(
      (m) =>
        m.dishName.toLowerCase().includes(gq) ||
        m.cookName.toLowerCase().includes(gq) ||
        m.slot.toLowerCase().includes(gq)
    ).length;
    if (mealCount > 0) items.push({ tab: 'meals', label: '🍽️ Meal Planner', count: mealCount });

    const socialCount =
      (state.socialPosts ?? []).filter(
        (p) => p.content.toLowerCase().includes(gq) || p.authorName.toLowerCase().includes(gq)
      ).length +
      state.announcements.filter(
        (a) => a.title.toLowerCase().includes(gq) || a.message.toLowerCase().includes(gq)
      ).length;
    if (socialCount > 0) items.push({ tab: 'social', label: '📸 Family Social Feed', count: socialCount });

    const famCount = visibleFamilyMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(gq) ||
        m.role.toLowerCase().includes(gq) ||
        m.email.toLowerCase().includes(gq)
    ).length;
    if (famCount > 0) items.push({ tab: 'family', label: '👨‍👩‍👧‍👦 Family Directory', count: famCount });

    const msgCount = mailboxMessages.filter(
      (m) =>
        m.subject.toLowerCase().includes(gq) ||
        m.body.toLowerCase().includes(gq) ||
        m.fromName.toLowerCase().includes(gq)
    ).length;
    if (msgCount > 0) items.push({ tab: 'mailbox', label: '📬 Personal Mailbox', count: msgCount });

    if (canSeeAdminFin) {
      const ledgerCount =
        state.ledgerAccounts.filter(
          (a) => a.name.toLowerCase().includes(gq) || a.institution.toLowerCase().includes(gq)
        ).length +
        state.ledgerTransactions.filter(
          (t) =>
            t.description.toLowerCase().includes(gq) ||
            t.category.toLowerCase().includes(gq) ||
            (t.reference ?? '').toLowerCase().includes(gq)
        ).length;
      const expCount = state.expenses.filter(
        (e) => e.description.toLowerCase().includes(gq) || e.category.toLowerCase().includes(gq)
      ).length;
      const financeTotal = ledgerCount + expCount;
      if (financeTotal > 0) {
        items.push({
          tab: ledgerCount > 0 && expCount === 0 ? 'ledger' : 'analytics',
          label: '💳 Finances & Budgets',
          count: financeTotal,
        });
      }
    }

    return items;
  }, [
    globalSearch,
    activeMember?.isAdmin,
    isSysAdmin,
    visibleFamilyMembers,
    mailboxMessages,
    state.bills,
    state.requests,
    state.tasks,
    state.events,
    state.meetings,
    state.shoppingList,
    state.inventory,
    state.meals,
    state.socialPosts,
    state.announcements,
    state.ledgerAccounts,
    state.ledgerTransactions,
    state.expenses,
  ]);

  const handleSendMessage = (
    input: Omit<MailboxMessage, 'id' | 'sentAt' | 'read' | 'starred'>
  ) => {
    if (input.isExternal || input.toMemberId === 'external' || input.deliveryChannel === 'External Email') {
      reportError('External email sending is disabled. Messages may only be sent within your household or to the System Administrator.', {
        category: 'permission',
      });
      return;
    }

    const sysAdminId = sysAdminResolution?.member.id ?? 'mem-admin';

    // Non-SysAdmin member: enforce recipient is ONLY own household member, 'all', or System Admin
    const isAllowedRecipient =
      input.toMemberId === 'all' ||
      input.toMemberId === sysAdminId ||
      input.toMemberId === 'mem-admin' ||
      state.familyMembers.some((m) => m.id === input.toMemberId);

    if (!isAllowedRecipient) {
      reportError('Household members can only send internal messages to members of their own household or the System Administrator.', {
        category: 'permission',
      });
      return;
    }

    const msg: MailboxMessage = {
      ...input,
      householdId: activeHouseholdId,
      householdName: state.preferences.householdName,
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sentAt: new Date().toISOString(),
      read: true,
      starred: false,
    };
    setState((prev) => ({ ...prev, messages: [msg, ...prev.messages] }));
    pushNotification({
      category: 'mailbox',
      title: `New Mailbox Message from ${msg.fromName}`,
      message: msg.subject,
      targetTab: 'mailbox',
      recipientMemberIds: msg.toMemberId === 'all' ? 'all' : [msg.toMemberId],
      actorMemberId: msg.fromMemberId,
      actorName: msg.fromName,
    });
  };

  const handleToggleMessageRead = (id: string) => {
    setMultiStore((prev) => {
      const nextHouseholds = { ...prev.households };
      let updated = false;
      for (const [hhId, ws] of Object.entries(prev.households)) {
        if (!isSysAdmin && hhId !== activeHouseholdId) continue;
        if (ws.state.messages.some((m) => m.id === id)) {
          nextHouseholds[hhId] = {
            ...ws,
            state: {
              ...ws.state,
              messages: ws.state.messages.map((m) => (m.id === id ? { ...m, read: !m.read } : m)),
            },
            updatedAt: new Date().toISOString(),
          };
          updated = true;
        }
      }
      return updated ? { ...prev, households: nextHouseholds } : prev;
    });
  };

  const handleToggleMessageStar = (id: string) => {
    setMultiStore((prev) => {
      const nextHouseholds = { ...prev.households };
      let updated = false;
      for (const [hhId, ws] of Object.entries(prev.households)) {
        if (!isSysAdmin && hhId !== activeHouseholdId) continue;
        if (ws.state.messages.some((m) => m.id === id)) {
          nextHouseholds[hhId] = {
            ...ws,
            state: {
              ...ws.state,
              messages: ws.state.messages.map((m) =>
                m.id === id ? { ...m, starred: !m.starred } : m
              ),
            },
            updatedAt: new Date().toISOString(),
          };
          updated = true;
        }
      }
      return updated ? { ...prev, households: nextHouseholds } : prev;
    });
  };

  const handleDeleteMessage = (id: string) => {
    setMultiStore((prev) => {
      const nextHouseholds = { ...prev.households };
      let updated = false;
      for (const [hhId, ws] of Object.entries(prev.households)) {
        if (!isSysAdmin && hhId !== activeHouseholdId) continue;
        if (ws.state.messages.some((m) => m.id === id)) {
          nextHouseholds[hhId] = {
            ...ws,
            state: {
              ...ws.state,
              messages: ws.state.messages.filter((m) => m.id !== id),
            },
            updatedAt: new Date().toISOString(),
          };
          updated = true;
        }
      }
      return updated ? { ...prev, households: nextHouseholds } : prev;
    });
  };

  // Prayer Requests CRUD
  const handleAddPrayerRequest = (input: {
    intention: string;
    category?: PrayerRequest['category'];
  }) => {
    const clean = input.intention.trim();
    if (!clean || !activeMember) return;
    const req: PrayerRequest = {
      id: `pray-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: activeMember.id,
      authorName: activeMember.name,
      intention: clean,
      category: input.category ?? 'Family Peace',
      prayedByMemberIds: [],
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      prayerRequests: [req, ...(prev.prayerRequests ?? [])],
    }));
  };

  const handleTogglePrayedRequest = (id: string) => {
    if (!activeMember) return;
    setState((prev) => ({
      ...prev,
      prayerRequests: (prev.prayerRequests ?? []).map((p) => {
        if (p.id !== id) return p;
        const exists = p.prayedByMemberIds.includes(activeMember.id);
        return {
          ...p,
          prayedByMemberIds: exists
            ? p.prayedByMemberIds.filter((mid) => mid !== activeMember.id)
            : [...p.prayedByMemberIds, activeMember.id],
        };
      }),
    }));
  };

  const handleDeletePrayerRequest = (id: string) => {
    setState((prev) => ({
      ...prev,
      prayerRequests: (prev.prayerRequests ?? []).filter((p) => p.id !== id),
    }));
  };

  // Custom Household Request Catalog Items (auto-saved per category)
  const handleSaveCustomRequestItem = useCallback(
    (category: HouseholdCategory, itemName: string) => {
      const clean = itemName.trim();
      if (!clean) return;
      setState((prev) => {
        const baseList = HOUSEHOLD_CATALOG[category] ?? [];
        const existingCustom = prev.customRequestItems?.[category] ?? [];
        const lower = clean.toLowerCase();
        const alreadyExists =
          baseList.some((x) => x.toLowerCase() === lower) ||
          existingCustom.some((x) => x.toLowerCase() === lower);
        if (alreadyExists) return prev;
        return {
          ...prev,
          customRequestItems: {
            ...(prev.customRequestItems ?? {}),
            [category]: [...existingCustom, clean],
          },
        };
      });
    },
    [setState]
  );

  // Household Requests CRUD
  const handleAddRequest = (
    input: Omit<HouseholdRequest, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    const nowIso = new Date().toISOString();
    const qtyStr = input.quantity.trim() || '1 unit';
    const hasUnitCost = typeof input.unitCost === 'number' && Number.isFinite(input.unitCost);
    const resolvedUnitCost = hasUnitCost
      ? Math.max(0, input.unitCost!)
      : resolveRequestCosts({ quantity: qtyStr, estimatedCost: input.estimatedCost }).unitCost;
    const resolvedTotal = hasUnitCost
      ? calculateRequestTotalAmount(qtyStr, resolvedUnitCost)
      : Math.max(0, Number(input.estimatedCost) || 0);
    const newReq: HouseholdRequest = {
      ...input,
      quantity: qtyStr,
      unitCost: resolvedUnitCost,
      estimatedCost: resolvedTotal,
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => {
      const baseList = HOUSEHOLD_CATALOG[input.category] ?? [];
      const existingCustom = prev.customRequestItems?.[input.category] ?? [];
      const cleanItem = input.item.trim();
      const lower = cleanItem.toLowerCase();
      const alreadyInList =
        !cleanItem ||
        baseList.some((x) => x.toLowerCase() === lower) ||
        existingCustom.some((x) => x.toLowerCase() === lower);

      return {
        ...prev,
        requests: [newReq, ...prev.requests],
        ...(alreadyInList
          ? {}
          : {
              customRequestItems: {
                ...(prev.customRequestItems ?? {}),
                [input.category]: [...existingCustom, cleanItem],
              },
            }),
      };
    });
    pushNotification({
      category: 'request',
      title: `New Request: ${newReq.item}`,
      message: `${newReq.requestedBy} requested ${newReq.quantity} ${newReq.item} (${newReq.category}).`,
      targetTab: 'requests',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: newReq.requestedBy,
    });
  };

  const handleUpdateRequestStatus = (id: string, status: RequestStatus) => {
    const isAdmin = Boolean(activeMember?.isAdmin) || isSystemAdminMember(activeMember);
    if (status === 'Validated' && !activeMember?.rights?.canValidateRequests && !isAdmin) {
      reportError('You do not have the Validate Requests right required to validate this record.', {
        category: 'permission',
        context: 'request',
      });
      return;
    }
    if (status === 'Approved' && !activeMember?.rights?.canApproveRequests && !isAdmin) {
      reportError('You do not have the Approve Requests right required to approve this record.', {
        category: 'permission',
        context: 'request',
      });
      return;
    }

    const existingReq = state.requests.find((r) => r.id === id);
    if (!existingReq) {
      reportError('Household request record could not be found.', {
        category: 'validation',
        context: 'request',
      });
      return;
    }
    if (status === 'Closed') {
      const activeName = (activeMember?.name ?? '').trim().toLowerCase();
      const requesterName = existingReq.requestedBy.trim().toLowerCase();
      const hasProof = (existingReq.proofs ?? []).length > 0;
      if (existingReq.status !== 'Purchased') {
        reportError('Requests must be marked Purchased before they can be closed out.', {
          category: 'validation',
          context: 'request',
        });
        return;
      }
      if (!hasProof) {
        reportError('Attach proof of purchase before closing out this request.', {
          category: 'validation',
          context: 'request',
        });
        return;
      }
      if (!activeName || activeName !== requesterName) {
        reportError(
          `Only the requesting member (${existingReq.requestedBy}) can close out this request.`,
          {
            category: 'permission',
            context: 'request',
          }
        );
        return;
      }
    }

    const nowIso = new Date().toISOString();
    setState((prev) => {
      const targetReq = prev.requests.find((r) => r.id === id);
      if (!targetReq) return prev;

      if (status === 'Closed') {
        const activeName = (activeMember?.name ?? '').trim().toLowerCase();
        const requesterName = targetReq.requestedBy.trim().toLowerCase();
        const hasProof = (targetReq.proofs ?? []).length > 0;
        if (
          targetReq.status !== 'Purchased' ||
          !hasProof ||
          !activeName ||
          activeName !== requesterName
        ) {
          return prev;
        }
      }

      let nextShoppingList = prev.shoppingList;
      let updatedReq: HouseholdRequest = {
        ...targetReq,
        status,
        validatedBy:
          status === 'Validated' ? activeMember?.name ?? targetReq.validatedBy : targetReq.validatedBy,
        validatedAt: status === 'Validated' ? nowIso : targetReq.validatedAt,
        approvedBy:
          status === 'Approved' ? activeMember?.name ?? targetReq.approvedBy : targetReq.approvedBy,
        approvedAt: status === 'Approved' ? nowIso : targetReq.approvedAt,
        purchasedBy:
          status === 'Purchased' ? activeMember?.name ?? targetReq.purchasedBy : targetReq.purchasedBy,
        purchasedAt: status === 'Purchased' ? nowIso : targetReq.purchasedAt,
        closedBy: status === 'Closed' ? activeMember?.name ?? targetReq.closedBy : targetReq.closedBy,
        closedAt: status === 'Closed' ? nowIso : targetReq.closedAt,
        updatedAt: nowIso,
      };

      if (status === 'Approved') {
        nextShoppingList = upsertApprovedRequestInShoppingList(
          updatedReq,
          prev.shoppingList,
          activeMember?.name
        );
      } else if (status === 'Purchased') {
        nextShoppingList = prev.shoppingList.map((item) =>
          item.sourceRequestId === id ? { ...item, checked: true } : item
        );
      }

      return {
        ...prev,
        requests: prev.requests.map((r) => (r.id === id ? updatedReq : r)),
        shoppingList: nextShoppingList,
      };
    });

    pushNotification({
      category: 'request',
      title: `Request ${status}: ${existingReq.item}`,
      message:
        status === 'Approved'
          ? `${activeMember?.name ?? 'Dad'} approved "${existingReq.item}" and synced it to Shopping List.`
          : `${activeMember?.name ?? 'Member'} marked "${existingReq.item}" as ${status}.`,
      targetTab: status === 'Approved' ? 'inventory' : 'requests',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Home Management Hub',
    });
  };

  const handleReturnRequestForAmendment = (id: string, reason: string) => {
    const targetReq = state.requests.find((r) => r.id === id);
    if (!targetReq) return;
    const isAdmin = Boolean(activeMember?.isAdmin) || isSystemAdminMember(activeMember);
    const isMumLevel =
      targetReq.status === 'Needed' &&
      (Boolean(activeMember?.rights?.canValidateRequests) || isAdmin);
    const isDadLevel =
      targetReq.status === 'Validated' &&
      (Boolean(activeMember?.rights?.canApproveRequests) || isAdmin);
    if (!isMumLevel && !isDadLevel) {
      reportError(
        'Only an authorized validator or approver for this stage can return a request for amendment.',
        {
          category: 'permission',
          context: 'request',
        }
      );
      return;
    }

    const cleanReason = reason.trim();
    if (!cleanReason) {
      reportError('Please enter a reason before returning a request for amendment.', {
        category: 'validation',
        context: 'request',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const level: 'Validation' | 'Approval' = isMumLevel ? 'Validation' : 'Approval';

    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === id
          ? {
              ...r,
              status: 'Needs Amendment',
              amendmentNote: cleanReason,
              returnedBy: activeMember?.name ?? (isMumLevel ? 'Mum' : 'Dad'),
              returnedAt: nowIso,
              returnedFromLevel: level,
              validatedBy: level === 'Validation' ? undefined : r.validatedBy,
              validatedAt: level === 'Validation' ? undefined : r.validatedAt,
              updatedAt: nowIso,
            }
          : r
      ),
    }));

    pushNotification({
      category: 'request',
      title: `Amendment Requested: ${targetReq.item}`,
      message: `${activeMember?.name ?? (isMumLevel ? 'Mum' : 'Dad')} returned "${targetReq.item}" from ${level}: ${cleanReason}`,
      targetTab: 'requests',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Reviewer',
    });
  };

  const handleAmendResubmitRequest = (
    id: string,
    patch: {
      item: string;
      quantity: string;
      unitCost: number;
      estimatedCost: number;
      priority: RequestPriority;
      notes: string;
    }
  ) => {
    const targetReq = state.requests.find((r) => r.id === id);
    if (!targetReq || targetReq.status !== 'Needs Amendment') return;
    const activeName = (activeMember?.name ?? '').trim().toLowerCase();
    const requesterName = targetReq.requestedBy.trim().toLowerCase();
    if (!activeName || activeName !== requesterName) {
      reportError(
        `Only the requesting member (${targetReq.requestedBy}) can amend and resubmit this request.`,
        {
          category: 'permission',
          context: 'request',
        }
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const nextQty = patch.quantity.trim() || targetReq.quantity;
    const nextUnitCost = Math.max(0, Number(patch.unitCost) || 0);
    const nextTotal = calculateRequestTotalAmount(nextQty, nextUnitCost);

    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === id
          ? {
              ...r,
              item: patch.item.trim() || r.item,
              quantity: nextQty,
              unitCost: nextUnitCost,
              estimatedCost: nextTotal,
              priority: patch.priority,
              notes: patch.notes.trim(),
              status: 'Needed',
              validatedBy: undefined,
              validatedAt: undefined,
              approvedBy: undefined,
              approvedAt: undefined,
              amendmentNote: undefined,
              returnedBy: undefined,
              returnedAt: undefined,
              returnedFromLevel: undefined,
              updatedAt: nowIso,
            }
          : r
      ),
    }));

    pushNotification({
      category: 'request',
      title: `Request Amended & Resubmitted: ${patch.item || targetReq.item}`,
      message: `${activeMember?.name ?? targetReq.requestedBy} updated and resubmitted "${patch.item || targetReq.item}" for Mum's validation.`,
      targetTab: 'requests',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? targetReq.requestedBy,
    });
  };

  const handleAttachRequestProof = (requestId: string, proof: ProofAttachment) => {
    const targetReq = state.requests.find((r) => r.id === requestId);
    if (!targetReq || targetReq.status !== 'Purchased') return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === requestId && r.status === 'Purchased'
          ? { ...r, proofs: [...(r.proofs ?? []), proof], updatedAt: nowIso }
          : r
      ),
    }));
  };

  const handleRemoveRequestProof = (requestId: string, proofId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === requestId
          ? {
              ...r,
              proofs: (r.proofs ?? []).filter((p) => p.id !== proofId),
              updatedAt: nowIso,
            }
          : r
      ),
    }));
  };

  const handleDeleteRequest = (id: string) => {
    const targetReq = state.requests.find((r) => r.id === id);
    if (!targetReq) return;
    const hasPassedValidation = ['Validated', 'Approved', 'Purchased', 'Closed'].includes(
      targetReq.status
    );
    if (hasPassedValidation && !isDad) {
      reportError('Only Dad can delete household requests that have passed the validation stage.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      requests: prev.requests.filter((r) => r.id !== id),
      shoppingList: prev.shoppingList.filter((item) => item.sourceRequestId !== id),
    }));
  };

  // Committee Meetings & In-App Call State
  const [activeCallSession, setActiveCallSession] = useState<{
    callee: FamilyMember;
    mode: 'audio' | 'video';
  } | null>(null);
  const [focusedMeetingId, setFocusedMeetingId] = useState<string | null>(null);
  const [focusedCalendarDate, setFocusedCalendarDate] = useState<string | null>(null);

  const handleStartInAppCall = useCallback(
    (callee: FamilyMember, mode: 'audio' | 'video' = 'video') => {
      setActiveCallSession({ callee, mode });
    },
    []
  );

  const handleAddMeeting = useCallback(
    (meetingData: Omit<MeetingEntry, 'id' | 'createdAt'>): MeetingEntry => {
      const committeeMembers = state.familyMembers.filter((m) => !isSystemAdminMember(m));
      const existingAttendeeIds = new Set((meetingData.attendees || []).map((a) => a.memberId));
      const mergedAttendees = [
        ...(meetingData.attendees || []).map((a) => ({
          ...a,
          rsvpStatus: a.rsvpStatus ?? ('Pending' as const),
        })),
        ...committeeMembers
          .filter((m) => !existingAttendeeIds.has(m.id))
          .map((m) => ({
            memberId: m.id,
            name: m.name,
            status: 'Present' as const,
            rsvpStatus: 'Pending' as const,
          })),
      ];
      const newMeeting: MeetingEntry = {
        ...meetingData,
        attendees: mergedAttendees,
        id: `meet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        meetings: [newMeeting, ...(prev.meetings || [])],
      }));
      setFocusedMeetingId(newMeeting.id);
      pushNotification({
        category: 'calendar',
        title: `Committee Meeting Scheduled: ${newMeeting.title}`,
        message: `${newMeeting.date} at ${newMeeting.time} · ${newMeeting.location} (Added to all member schedules)`,
        targetTab: 'meetings',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Committee Member',
      });
      return newMeeting;
    },
    [setState, state.familyMembers, pushNotification, activeMember?.id, activeMember?.name]
  );

  const handleAddSaccoDeposit = (input: {
    memberId: string;
    amount: number;
    paymentMethod: SaccoDepositEntry['paymentMethod'];
    weekNumber?: number;
    tierLabel?: string;
    reference?: string;
    proofs?: ProofAttachment[];
    notes?: string;
  }) => {
    const member = state.familyMembers.find((m) => m.id === input.memberId);
    const isTreasurer = isMumMember(activeMember);
    const isChairman = isDadMember(activeMember);
    const autoApproved = isTreasurer || isChairman || isSysAdmin;

    const newDeposit: SaccoDepositEntry = {
      id: `sac-dep-${Date.now()}`,
      memberId: input.memberId,
      memberName: member?.name ?? 'Household Member',
      amount: input.amount,
      date: new Date().toISOString().slice(0, 10),
      weekNumber: input.weekNumber,
      tierLabel: input.tierLabel,
      paymentMethod: input.paymentMethod,
      reference: input.reference,
      proofs: input.proofs,
      notes: input.notes,
      status: autoApproved ? 'Approved' : 'Pending',
      verifiedBy: autoApproved ? activeMember?.name : undefined,
      verifiedAt: autoApproved ? new Date().toISOString() : undefined,
      createdAt: new Date().toISOString(),
    };
    const depositWeekKey = getSaccoIsoWeekInfo(new Date()).weekKey;
    setState((prev) => {
      const nextDeposits = [newDeposit, ...(prev.saccoDeposits || [])];
      return {
        ...prev,
        saccoDeposits: nextDeposits,
        saccoWallets: ensureHouseholdSaccoWallets(
          prev.familyMembers,
          prev.saccoWallets || [],
          nextDeposits,
          prev.saccoLoans || []
        ),
        notifications: prev.notifications.map((n) =>
          n.category === 'sacco' &&
          n.dedupeKey?.includes(depositWeekKey) &&
          (n.recipientMemberIds === 'all' || n.recipientMemberIds.includes(input.memberId)) &&
          !n.readByMemberIds.includes(input.memberId)
            ? { ...n, readByMemberIds: [...n.readByMemberIds, input.memberId] }
            : n
        ),
      };
    });
    handleAddAuditLog({
      eventType: 'SACCO_DEPOSIT_RECORDED',
      category: 'Operations',
      actorName: activeMember?.name ?? 'System',
      actorId: activeMember?.id,
      target: newDeposit.memberName,
      description: `Recorded weekly Sacco deposit of ${input.amount} (Tier: ${input.tierLabel ?? 'Custom'}) with ${input.proofs?.length ?? 0} POP attached. Status: ${newDeposit.status}.`,
      severity: 'success',
    });
  };

  const handleSyncAllSaccoWallets = () => {
    const synced = ensureHouseholdSaccoWallets(
      state.familyMembers,
      state.saccoWallets || [],
      state.saccoDeposits || [],
      state.saccoLoans || []
    );
    setState((prev) => ({
      ...prev,
      saccoWallets: ensureHouseholdSaccoWallets(
        prev.familyMembers,
        prev.saccoWallets || [],
        prev.saccoDeposits || [],
        prev.saccoLoans || []
      ),
    }));
    if (auth.currentUser) {
      void syncAllSaccoWalletsToFirestore(synced, state.familyMembers, activeHouseholdId, {
        householdName: state.preferences.householdName,
        currency: state.preferences.currency,
      }).catch(() => {});
    }
    handleAddAuditLog({
      eventType: 'SACCO_WALLETS_PROVISIONED',
      category: 'Operations',
      actorName: activeMember?.name ?? 'Sacco Executive',
      actorId: activeMember?.id,
      target: `${synced.length} Household Wallets`,
      description: `Synchronized auto-provisioned Sacco wallets for all household members including Head of Household.`,
      severity: 'info',
    });
  };

  const handleSendSaccoWeeklyReminders = (targetMemberId?: string) => {
    const deposits = state.saccoDeposits || [];
    const { weekNumber, weekKey, missingMembers } = getMembersMissingWeeklySaccoDeposit(
      visibleFamilyMembers,
      deposits,
      new Date()
    );
    const recipients = targetMemberId
      ? missingMembers.filter((m) => m.id === targetMemberId)
      : missingMembers;

    if (recipients.length === 0) return;

    const stamp = Date.now();
    recipients.forEach((member) => {
      pushNotification({
        category: 'sacco',
        title: `Week ${weekNumber} Sacco Tier Reminder`,
        message: `${member.name}, please log your Week ${weekNumber} Sacco deposit tier (UGX 5,000–50,000) with Proof of Payment.`,
        targetTab: 'sacco',
        recipientMemberIds: [member.id],
        actorName: activeMember?.name ?? 'Sacco Executive',
        dedupeKey: `sacco-weekly-nudge-${weekKey}-${member.id}-${stamp}`,
      });
    });

    handleAddAuditLog({
      eventType: 'SACCO_WEEKLY_REMINDER_PUSHED',
      category: 'Operations',
      actorName: activeMember?.name ?? 'Sacco Executive',
      actorId: activeMember?.id,
      target: targetMemberId ? recipients[0]?.name ?? 'Member' : `${recipients.length} members`,
      description: `Sent Week ${weekNumber} Sacco deposit tier push reminders to ${recipients.map((r) => r.name).join(', ')}.`,
      severity: 'info',
    });
  };

  const handleVerifySaccoDeposit = (depositId: string, status: 'Approved' | 'Pending') => {
    setState((prev) => {
      const nextDeposits = (prev.saccoDeposits || []).map((d) =>
        d.id === depositId
          ? {
              ...d,
              status,
              verifiedBy: activeMember?.name ?? 'Sacco Executive',
              verifiedAt: new Date().toISOString(),
            }
          : d
      );
      return {
        ...prev,
        saccoDeposits: nextDeposits,
        saccoWallets: ensureHouseholdSaccoWallets(
          prev.familyMembers,
          prev.saccoWallets || [],
          nextDeposits,
          prev.saccoLoans || []
        ),
      };
    });
  };

  const handleAddSaccoGoal = (input: {
    title: string;
    targetAmount: number;
    deadline?: string;
    description?: string;
  }) => {
    const newGoal: SaccoSavingsGoal = {
      id: `sac-goal-${Date.now()}`,
      title: input.title,
      targetAmount: input.targetAmount,
      currentAmount: 0,
      deadline: input.deadline,
      description: input.description,
      createdBy: activeMember?.name ?? 'Head of Household',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      saccoGoals: [...(prev.saccoGoals || []), newGoal],
    }));
  };

  const handleContributeSaccoGoal = (goalId: string, amount: number) => {
    setState((prev) => ({
      ...prev,
      saccoGoals: (prev.saccoGoals || []).map((g) =>
        g.id === goalId ? { ...g, currentAmount: g.currentAmount + amount } : g
      ),
    }));
  };

  const handleAddSaccoLoan = (input: {
    amountRequested: number;
    purpose: string;
  }) => {
    if (!activeMember) return;
    const isApplicantDad = isDadMember(activeMember);
    const requiredApproverRole: 'Sacco Chairman (Dad)' | 'Sacco Treasurer (Mum)' = isApplicantDad
      ? 'Sacco Treasurer (Mum)'
      : 'Sacco Chairman (Dad)';

    const newLoan: SaccoLoanEntry = {
      id: `sac-loan-${Date.now()}`,
      memberId: activeMember.id,
      memberName: activeMember.name,
      memberRole: activeMember.role,
      amountRequested: input.amountRequested,
      amountRepaid: 0,
      purpose: input.purpose,
      interestRate: 0,
      status: 'Pending Approval',
      requiredApproverRole,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => {
      const nextLoans = [newLoan, ...(prev.saccoLoans || [])];
      return {
        ...prev,
        saccoLoans: nextLoans,
        saccoWallets: ensureHouseholdSaccoWallets(
          prev.familyMembers,
          prev.saccoWallets || [],
          prev.saccoDeposits || [],
          nextLoans
        ),
      };
    });

    handleAddAuditLog({
      eventType: 'SACCO_LOAN_REQUESTED',
      category: 'Operations',
      actorName: activeMember.name,
      actorId: activeMember.id,
      target: `${input.amountRequested} (0% Interest)`,
      description: `Submitted interest-free Sacco loan request of ${input.amountRequested} for "${input.purpose}". No guarantor or fixed period required. Required Approver: ${requiredApproverRole}.`,
      severity: 'info',
    });
  };

  const handleRepaySaccoLoan = (
    loanId: string,
    input: {
      amountPaid: number;
      paymentMethod: SaccoLoanRepayment['paymentMethod'];
      reference?: string;
      proofs: ProofAttachment[];
      notes?: string;
    }
  ) => {
    const loan = state.saccoLoans?.find((l) => l.id === loanId);
    if (!loan || input.amountPaid <= 0) return;

    const prevRepaid = loan.amountRepaid ?? 0;
    const nextRepaid = Math.min(loan.amountRequested, prevRepaid + input.amountPaid);
    const fullyRepaid = nextRepaid >= loan.amountRequested;
    const nowIso = new Date().toISOString();

    const newRepayment: SaccoLoanRepayment = {
      id: `sac-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      amountPaid: input.amountPaid,
      date: nowIso.slice(0, 10),
      paymentMethod: input.paymentMethod,
      reference: input.reference,
      proofs: input.proofs,
      notes: input.notes,
      recordedBy: activeMember?.name ?? loan.memberName,
      createdAt: nowIso,
    };

    setState((prev) => {
      const nextLoans = (prev.saccoLoans || []).map((l) =>
        l.id === loanId
          ? {
              ...l,
              amountRepaid: nextRepaid,
              repayments: [newRepayment, ...(l.repayments ?? [])],
              status: fullyRepaid ? ('Repaid' as const) : l.status,
            }
          : l
      );
      return {
        ...prev,
        saccoLoans: nextLoans,
        saccoWallets: ensureHouseholdSaccoWallets(
          prev.familyMembers,
          prev.saccoWallets || [],
          prev.saccoDeposits || [],
          nextLoans
        ),
      };
    });

    handleAddAuditLog({
      eventType: 'SACCO_LOAN_REPAYMENT',
      category: 'Operations',
      actorName: activeMember?.name ?? loan.memberName,
      actorId: activeMember?.id,
      target: loan.memberName,
      description: `Recorded 0% loan repayment of ${input.amountPaid} (${input.paymentMethod}) with ${input.proofs.length} proof attachment(s) on loan ${loanId} (${nextRepaid}/${loan.amountRequested} repaid).`,
      severity: 'success',
    });
  };

  const handleUpdateSaccoLoanStatus = (loanId: string, status: SaccoLoanEntry['status'], reason?: string) => {
    const loan = state.saccoLoans?.find((l) => l.id === loanId);
    if (!loan) return;

    // Check approval permissions:
    // If loan is by Household Head (Dad), must be approved by Mum (Sacco Treasurer)
    // If loan is by other members, must be approved by Household Head (Dad / Sacco Chairman)
    const isDad = isDadMember(activeMember);
    const isMum = isMumMember(activeMember);

    const isApplicantDad =
      loan.memberId === 'mem-1' ||
      loan.memberName === 'Head of Household' ||
      loan.requiredApproverRole === 'Sacco Treasurer (Mum)';

    if (isApplicantDad) {
      if (!isMum && !isSysAdmin) {
        reportError('Loans requested by the Household Head (Dad) can only be approved by Mum (Sacco Treasurer).');
        return;
      }
    } else {
      if (!isDad && !isSysAdmin) {
        reportError('Loans requested by household members must be approved by the Household Head (Dad / Sacco Chairman).');
        return;
      }
    }

    setState((prev) => {
      const nextLoans = (prev.saccoLoans || []).map((l) =>
        l.id === loanId
          ? {
              ...l,
              status,
              approvedBy: status === 'Approved' || status === 'Disbursed' ? activeMember?.name : l.approvedBy,
              approvedAt: status === 'Approved' || status === 'Disbursed' ? new Date().toISOString() : l.approvedAt,
              rejectionReason: status === 'Rejected' ? reason : l.rejectionReason,
            }
          : l
      );
      return {
        ...prev,
        saccoLoans: nextLoans,
        saccoWallets: ensureHouseholdSaccoWallets(
          prev.familyMembers,
          prev.saccoWallets || [],
          prev.saccoDeposits || [],
          nextLoans
        ),
      };
    });

    handleAddAuditLog({
      eventType: 'SACCO_LOAN_STATUS_UPDATED',
      category: 'Operations',
      actorName: activeMember?.name ?? 'Sacco Executive',
      actorId: activeMember?.id,
      target: loan.memberName,
      description: `Loan ${loanId} (${loan.amountRequested}) updated to ${status}. Approved by: ${activeMember?.name}.`,
      severity: status === 'Rejected' ? 'warning' : 'success',
    });
  };

  const handleUpdateMeeting = useCallback((updated: MeetingEntry) => {
    setState((prev) => ({
      ...prev,
      meetings: (prev.meetings || []).map((m) => (m.id === updated.id ? updated : m)),
    }));
  }, [setState]);

  const handleDeleteMeeting = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      meetings: (prev.meetings || []).filter((m) => m.id !== id),
    }));
  }, [setState]);

  // Bills & Utilities CRUD
  const handleAddBill = (input: Omit<BillEntry, 'id' | 'createdAt'>) => {
    const newBill: BillEntry = {
      ...input,
      requestedBy: input.requestedBy ?? activeMember?.name ?? 'Head of Household',
      id: `bill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, bills: [...prev.bills, newBill] }));
    pushNotification({
      category: 'bill',
      title: `New Bill Logged: ${newBill.title}`,
      message: `${newBill.category} · Due ${newBill.dueDate} (${newBill.requestedBy})`,
      targetTab: 'bills',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? newBill.requestedBy ?? 'Member',
    });
  };

  const handleUpdateBill = (id: string, patch: Partial<BillEntry>) => {
    const existingBill = state.bills.find((b) => b.id === id);
    const rearmingReminder = Boolean(
      existingBill &&
        ((patch.remindMe === true && !existingBill.remindMe) ||
          (patch.dueDate && patch.dueDate !== existingBill.dueDate) ||
          (patch.responsibleMemberId &&
            patch.responsibleMemberId !== existingBill.responsibleMemberId))
    );
    const oldDedupeKey = existingBill
      ? `bill-remind-me-3d-${id}-${existingBill.dueDate}`
      : null;
    if (rearmingReminder && oldDedupeKey) {
      dispatchedBillReminderKeysRef.current.delete(oldDedupeKey);
    }

    setState((prev) => ({
      ...prev,
      bills: prev.bills.map((b) => {
        if (b.id !== id) return b;
        const nextStatus = patch.status ?? b.status;
        const resetCloseOut = nextStatus !== 'Paid';
        return {
          ...b,
          ...patch,
          ...(resetCloseOut
            ? { closedOut: false, closedBy: undefined, closedAt: undefined }
            : {}),
        };
      }),
      ...(rearmingReminder && oldDedupeKey
        ? {
            notifications: prev.notifications.filter((n) => n.dedupeKey !== oldDedupeKey),
          }
        : {}),
    }));
    if (existingBill && patch.status === 'Paid' && existingBill.status !== 'Paid') {
      pushNotification({
        category: 'bill',
        title: `Bill Marked Paid: ${existingBill.title}`,
        message: `${activeMember?.name ?? 'Member'} marked "${existingBill.title}" as Paid. Requestor can attach proof & close out.`,
        targetTab: 'bills',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Member',
      });
    }
  };

  const handleBulkMarkBillsPaid = (ids: string[], paidDate: string) => {
    const unpaidTargets = state.bills.filter((b) => ids.includes(b.id) && b.status !== 'Paid');
    if (unpaidTargets.length === 0) return;

    const targetIds = new Set(unpaidTargets.map((b) => b.id));
    setState((prev) => ({
      ...prev,
      bills: prev.bills.map((b) =>
        targetIds.has(b.id)
          ? {
              ...b,
              amountPaid: b.amountDue,
              status: 'Paid',
              paidDate,
            }
          : b
      ),
    }));

    pushNotification({
      category: 'bill',
      title: `Bulk Bills Paid (${unpaidTargets.length})`,
      message: `${activeMember?.name ?? 'Member'} marked ${unpaidTargets.length} bill${
        unpaidTargets.length === 1 ? '' : 's'
      } as Paid on ${paidDate}.`,
      targetTab: 'bills',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Member',
    });
  };

  const handleCloseOutBill = (billId: string) => {
    const targetBill = state.bills.find((b) => b.id === billId);
    if (!targetBill) return;
    if (targetBill.status !== 'Paid') {
      reportError('Mark the bill as Paid before closing it out.', {
        category: 'validation',
        context: 'household-record',
      });
      return;
    }
    const requesterName = (targetBill.requestedBy ?? 'Head of Household').trim().toLowerCase();
    const activeName = (activeMember?.name ?? '').trim().toLowerCase();
    if (!activeName || activeName !== requesterName) {
      reportError(
        `Only the requesting member (${targetBill.requestedBy ?? 'Head of Household'}) can close out this bill.`,
        {
          category: 'permission',
          context: 'household-record',
        }
      );
      return;
    }
    if ((targetBill.proofs ?? []).length === 0) {
      reportError('Attach proof of payment before closing out this bill.', {
        category: 'validation',
        context: 'household-record',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      bills: prev.bills.map((b) => {
        if (b.id !== billId) return b;
        const billRequester = (b.requestedBy ?? 'Head of Household').trim().toLowerCase();
        const billHasProof = (b.proofs ?? []).length > 0;
        if (
          b.status !== 'Paid' ||
          b.closedOut ||
          !billHasProof ||
          !activeName ||
          activeName !== billRequester
        ) {
          return b;
        }
        return {
          ...b,
          closedOut: true,
          closedBy: activeMember?.name ?? billRequester,
          closedAt: nowIso,
        };
      }),
    }));
    if (!targetBill.closedOut) {
      pushNotification({
        category: 'bill',
        title: `Bill Closed Out: ${targetBill.title}`,
        message: `${activeMember?.name ?? 'Requestor'} verified payment proof and closed out "${targetBill.title}".`,
        targetTab: 'bills',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Member',
      });
    }
  };

  const handleAttachBillProof = (billId: string, proof: ProofAttachment) => {
    setState((prev) => ({
      ...prev,
      bills: prev.bills.map((b) =>
        b.id === billId ? { ...b, proofs: [...(b.proofs ?? []), proof] } : b
      ),
    }));
  };

  const handleRemoveBillProof = (billId: string, proofId: string) => {
    setState((prev) => ({
      ...prev,
      bills: prev.bills.map((b) =>
        b.id === billId
          ? { ...b, proofs: (b.proofs ?? []).filter((p) => p.id !== proofId) }
          : b
      ),
    }));
  };

  const handleDeleteBill = (id: string) => {
    setState((prev) => ({ ...prev, bills: prev.bills.filter((b) => b.id !== id) }));
  };

  const handleAddRecurringRule = (
    input: Omit<RecurringBillRule, 'id' | 'createdAt'>
  ) => {
    const newRule: RecurringBillRule = {
      ...input,
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => {
      const withRule: HubState = {
        ...prev,
        recurringRules: [...prev.recurringRules, newRule],
      };
      return syncRecurringCycles(withRule).nextState;
    });
  };

  const handleToggleRecurringAuto = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) =>
        r.id === id ? { ...r, autoGenerate: !r.autoGenerate } : r
      ),
    }));
  };

  const handleDeleteRecurringRule = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.filter((r) => r.id !== id),
    }));
  };

  const handleForceTriggerCycles = (ruleId?: string): string => {
    const prevCount = state.bills.length;
    const result = forceTriggerRecurringCycles(state, ruleId);
    setState(result.nextState);
    if (result.nextState.bills.length > prevCount) {
      pushNotification({
        category: 'bill',
        title: 'Monthly Cycle Bills Generated',
        message: result.summaryLabel,
        targetTab: 'bills',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Home Management Hub',
      });
    }
    return result.summaryLabel;
  };

  const handleAddCustomBillCategory = (name: string, emoji?: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const lower = cleanName.toLowerCase();
    const newCat: CustomBillCategory = {
      id: `bcat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      emoji: emoji?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => {
      const existing = prev.customBillCategories ?? [];
      if (existing.some((c) => c.name.trim().toLowerCase() === lower)) {
        return prev;
      }
      return {
        ...prev,
        customBillCategories: [...existing, newCat],
      };
    });
  };

  const handleRenameCustomBillCategory = (
    oldName: string,
    newName: string,
    emoji?: string
  ) => {
    const cleanNew = newName.trim();
    const oldLower = oldName.trim().toLowerCase();
    if (!cleanNew || !oldLower) return;
    setState((prev) => {
      const existing = prev.customBillCategories ?? [];
      return {
        ...prev,
        customBillCategories: existing.map((c) =>
          c.name.trim().toLowerCase() === oldLower
            ? { ...c, name: cleanNew, emoji: emoji?.trim() || c.emoji }
            : c
        ),
        bills: prev.bills.map((b) =>
          b.category.trim().toLowerCase() === oldLower ? { ...b, category: cleanNew } : b
        ),
        recurringRules: prev.recurringRules.map((r) =>
          r.category.trim().toLowerCase() === oldLower ? { ...r, category: cleanNew } : r
        ),
      };
    });
  };

  const handleDeleteCustomBillCategory = (name: string) => {
    const targetLower = name.trim().toLowerCase();
    if (!targetLower) return;
    setState((prev) => ({
      ...prev,
      customBillCategories: (prev.customBillCategories ?? []).filter(
        (c) => c.name.trim().toLowerCase() !== targetLower
      ),
    }));
  };

  // Meals CRUD
  const handleAddMeal = (input: Omit<MealPlanEntry, 'id'>) => {
    const meal: MealPlanEntry = {
      ...input,
      id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({ ...prev, meals: [...prev.meals, meal] }));
    pushNotification({
      category: 'meal',
      title: `Meal Planned: ${meal.date} ${meal.slot}`,
      message: `${meal.dishName} added to the menu (awaiting Mum's validation).`,
      targetTab: 'meals',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Member',
    });
  };

  const handleUpdateMeal = (
    id: string,
    patch: Partial<Omit<MealPlanEntry, 'id'>>
  ) => {
    setState((prev) => ({
      ...prev,
      meals: prev.meals.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const handleDeleteMeal = (id: string) => {
    setState((prev) => ({ ...prev, meals: prev.meals.filter((m) => m.id !== id) }));
  };

  const handleAddRecipe = (input: Omit<HouseholdRecipe, 'id'>) => {
    const newRecipe: HouseholdRecipe = {
      ...input,
      id: `rec-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      isCustom: true,
    };
    setState((prev) => {
      const baseRecipes = Array.isArray(prev.recipes) ? prev.recipes : DEFAULT_HOUSEHOLD_RECIPES;
      return {
        ...prev,
        recipes: [newRecipe, ...baseRecipes],
      };
    });
  };

  const handleToggleRecipeTag = (recipeId: string, tag: RecipeTag) => {
    setState((prev) => {
      const baseRecipes = Array.isArray(prev.recipes) ? prev.recipes : DEFAULT_HOUSEHOLD_RECIPES;
      return {
        ...prev,
        recipes: baseRecipes.map((rec) => {
          if (rec.id !== recipeId) return rec;
          const hasTag = rec.tags.includes(tag);
          const nextTags = hasTag ? rec.tags.filter((t) => t !== tag) : [...rec.tags, tag];
          return { ...rec, tags: nextTags };
        }),
      };
    });
  };

  const handleDeleteRecipe = (recipeId: string) => {
    setState((prev) => {
      const baseRecipes = Array.isArray(prev.recipes) ? prev.recipes : DEFAULT_HOUSEHOLD_RECIPES;
      return {
        ...prev,
        recipes: baseRecipes.filter((rec) => rec.id !== recipeId),
      };
    });
  };

  const handleToggleMealValidated = (id: string) => {
    const canValidateMeals =
      isMumMember(activeMember) || Boolean(activeMember?.rights?.canValidateMeals);
    if (!canValidateMeals) {
      reportError(
        'Only Mum or a member granted the Validate Meals right can validate planned meals.',
        {
          category: 'permission',
          context: 'household-record',
        }
      );
      return;
    }
    const existingMeal = state.meals.find((m) => m.id === id);
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      meals: prev.meals.map((m) => {
        if (m.id !== id) return m;
        const nextVal = !m.validated;
        return {
          ...m,
          validated: nextVal,
          validatedBy: nextVal ? activeMember?.name : undefined,
          validatedAt: nextVal ? nowIso : undefined,
        };
      }),
    }));
    if (existingMeal && !existingMeal.validated) {
      pushNotification({
        category: 'meal',
        title: `Meal Validated by Mum: ${existingMeal.dishName}`,
        message: `${existingMeal.date} ${existingMeal.slot} has been approved by ${activeMember?.name ?? 'Mum'}.`,
        targetTab: 'meals',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Mum',
      });
    }
  };

  const handleSendIngredientsToShopping = (ingredients: string[], dishName: string) => {
    const items: ShoppingItem[] = ingredients.map((name) => ({
      id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      category: 'Kitchen',
      quantity: '1 pack',
      estimatedPrice: 0,
      checked: false,
      addedFrom: `Meal: ${dishName}`,
    }));
    setState((prev) => ({ ...prev, shoppingList: [...items, ...prev.shoppingList] }));
  };

  // Tasks CRUD
  const handleAddTask = (input: Omit<HouseholdTask, 'id' | 'createdAt'>) => {
    const nowIso = new Date().toISOString();
    const task: HouseholdTask = {
      ...input,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
    };

    const assignedNameNorm = task.assignedTo.trim().toLowerCase();
    const matchedAssignee = stateRef.current.familyMembers.find(
      (m) =>
        !isSystemAdminMember(m) &&
        (m.name.trim().toLowerCase() === assignedNameNorm ||
          (m.accountLabel && m.accountLabel.trim().toLowerCase() === assignedNameNorm))
    );

    setState((prev) => {
      const assignee = prev.familyMembers.find(
        (m) =>
          !isSystemAdminMember(m) &&
          (m.name.trim().toLowerCase() === assignedNameNorm ||
            (m.accountLabel && m.accountLabel.trim().toLowerCase() === assignedNameNorm))
      );
      let nextMessages = prev.messages;
      if (assignee) {
        const hasEmail = isRegisteredEmail(assignee.email);
        const taskInboxMessage: MailboxMessage = {
          id: `msg-task-${task.id}-${Math.random().toString(36).slice(2, 6)}`,
          householdId: activeHouseholdId,
          householdName: prev.preferences.householdName,
          fromMemberId: activeMember?.id ?? 'mem-admin',
          fromName: activeMember?.name ?? 'Household Admin',
          toMemberId: assignee.id,
          toName: assignee.name,
          toEmail: hasEmail ? assignee.email.trim() : undefined,
          deliveryChannel: hasEmail ? 'Registered Mailbox' : 'In-App',
          deliveryStatus: 'Delivered',
          subject: `New Task Assigned: ${task.title} (${task.priority} Priority)`,
          body: [
            `Hello ${assignee.name},`,
            '',
            `You have been assigned a new household task by ${activeMember?.name ?? 'Household Hub'}:`,
            '',
            `Task: ${task.title}`,
            `Category: ${task.category}`,
            `Priority: ${task.priority}`,
            `Due Date: ${task.dueDate || 'Not set'}`,
            `Recurrence: ${task.recurrence}`,
            ...(task.notes ? [`Notes: ${task.notes}`] : []),
            '',
            'Open Task Management to update its status as you work on it.',
          ].join('\n'),
          tag: 'Reminder',
          read: false,
          starred: task.priority === 'High',
          sentAt: nowIso,
        };
        nextMessages = [taskInboxMessage, ...prev.messages];
      }
      return {
        ...prev,
        tasks: [task, ...prev.tasks],
        messages: nextMessages,
      };
    });

    pushNotification({
      category: 'task',
      title: `New Task (${task.priority}): ${task.title}`,
      message: `Assigned to ${task.assignedTo} · Due ${task.dueDate}.${matchedAssignee ? ' Delivered to personal inbox.' : ''}`,
      targetTab: 'tasks',
      recipientMemberIds: matchedAssignee ? [matchedAssignee.id] : 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Member',
    });
  };

  const handleAddTasksFromMeeting = useCallback(
    (inputs: Array<Omit<HouseholdTask, 'id' | 'createdAt'>>): HouseholdTask[] => {
      if (inputs.length === 0) return [];
      const nowIso = new Date().toISOString();
      const nonSysMembers = stateRef.current.familyMembers.filter(
        (m) => !isSystemAdminMember(m)
      );

      const createdTasks: HouseholdTask[] = inputs.map((input, idx) => {
        const rawAssignee = input.assignedTo.trim().toLowerCase();
        const matched = nonSysMembers.find(
          (m) =>
            m.name.trim().toLowerCase() === rawAssignee ||
            (m.firstName && m.firstName.trim().toLowerCase() === rawAssignee) ||
            (m.accountLabel && m.accountLabel.trim().toLowerCase() === rawAssignee) ||
            m.name.trim().toLowerCase().includes(rawAssignee)
        );
        return {
          ...input,
          assignedTo: matched?.name ?? (input.assignedTo || nonSysMembers[0]?.name || 'Head of Household'),
          id: `task-mtg-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: nowIso,
        };
      });

      setState((prev) => ({
        ...prev,
        tasks: [...createdTasks, ...prev.tasks],
      }));

      pushNotification({
        category: 'task',
        title: `${createdTasks.length} Meeting Action Item${createdTasks.length === 1 ? '' : 's'} Added`,
        message: createdTasks.map((t) => `${t.title} (${t.assignedTo})`).slice(0, 3).join(' · '),
        targetTab: 'tasks',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Meetings Recorder',
      });

      return createdTasks;
    },
    [activeMember?.id, activeMember?.name, pushNotification, setState]
  );

  const buildNextRecurringTask = (task: HouseholdTask): HouseholdTask | null => {
    if (task.recurrence === 'Once') return null;
    const baseDate = task.dueDate || toLocalDateKey();
    let nextDueDate = baseDate;
    if (task.recurrence === 'Daily') {
      nextDueDate = addDaysToLocalDateKey(baseDate, 1);
    } else if (task.recurrence === 'Weekly') {
      nextDueDate = addDaysToLocalDateKey(baseDate, 7);
    } else if (task.recurrence === 'Monthly') {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseDate.trim());
      if (match) {
        const year = Number(match[1]);
        const monthIndex = Number(match[2]) - 1;
        const day = Number(match[3]);
        const nextMonth = new Date(year, monthIndex + 1, 1);
        nextDueDate = formatDueDateForMonth(nextMonth.getFullYear(), nextMonth.getMonth(), day);
      } else {
        const now = new Date();
        const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        nextDueDate = formatDueDateForMonth(
          nextMonth.getFullYear(),
          nextMonth.getMonth(),
          now.getDate()
        );
      }
    }
    return {
      id: `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: task.title,
      category: task.category,
      assignedTo: task.assignedTo,
      dueDate: nextDueDate,
      recurrence: task.recurrence,
      priority: task.priority,
      status: 'To Do',
      notes: task.notes,
      createdAt: new Date().toISOString(),
    };
  };

  const handleUpdateTaskStatus = (id: string, status: TaskStatus) => {
    const existingTask = state.tasks.find((t) => t.id === id);
    let spawnedRecurringTask: HouseholdTask | null = null;
    setState((prev) => {
      const updated = prev.tasks.map((t) => (t.id === id ? { ...t, status } : t));
      const target = prev.tasks.find((t) => t.id === id);
      if (target && status === 'Done' && target.status !== 'Done' && target.recurrence !== 'Once') {
        const candidate = buildNextRecurringTask(target);
        if (
          candidate &&
          !updated.some(
            (t) =>
              t.status !== 'Done' &&
              t.title.trim().toLowerCase() === candidate.title.trim().toLowerCase() &&
              t.dueDate === candidate.dueDate
          )
        ) {
          spawnedRecurringTask = candidate;
          return {
            ...prev,
            tasks: [candidate, ...updated],
          };
        }
      }
      return {
        ...prev,
        tasks: updated,
      };
    });
    if (existingTask && status === 'Done' && existingTask.status !== 'Done') {
      pushNotification({
        category: 'task',
        title: `Task Completed: ${existingTask.title}`,
        message: spawnedRecurringTask
          ? `${activeMember?.name ?? existingTask.assignedTo} completed "${existingTask.title}". Next ${existingTask.recurrence.toLowerCase()} occurrence scheduled for ${(spawnedRecurringTask as HouseholdTask).dueDate}.`
          : `${activeMember?.name ?? existingTask.assignedTo} completed "${existingTask.title}".`,
        targetTab: 'tasks',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Member',
      });
    }
  };

  const handleToggleTaskDone = (id: string) => {
    const target = state.tasks.find((t) => t.id === id);
    if (!target) return;
    handleUpdateTaskStatus(id, target.status === 'Done' ? 'To Do' : 'Done');
  };

  const handleUpdateTaskPriority = (id: string, priority: TaskPriority) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, priority } : t)),
    }));
  };

  const handleDeleteTask = (id: string) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
  };

  const handleAutoDistributeTasks = () => {
    const assignable = visibleFamilyMembers.filter(
      (m) =>
        m.name.trim().toLowerCase() !== 'system administrator' &&
        String(m.role).trim().toLowerCase() !== 'system administrator'
    );
    if (assignable.length === 0) return;

    setState((prev) => {
      let memberIdx = 0;
      const updatedTasks = prev.tasks.map((t) => {
        if (t.status === 'Done') return t;
        const assignedMember = assignable[memberIdx % assignable.length];
        memberIdx++;
        return { ...t, assignedTo: assignedMember.name };
      });
      return { ...prev, tasks: updatedTasks };
    });

    pushNotification({
      category: 'task',
      title: 'Smart Chore Auto-Distributor',
      message: `Successfully balanced active household chores evenly across ${assignable.length} family members.`,
      targetTab: 'tasks',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Household Admin',
    });
  };

  // Family Events CRUD
  const handleAddEvent = (input: Omit<FamilyEvent, 'id'>) => {
    const ev: FamilyEvent = {
      ...input,
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({ ...prev, events: [...prev.events, ev] }));
    pushNotification({
      category: 'calendar',
      title: `New Family Event: ${ev.title}`,
      message: `Scheduled for ${ev.date}${ev.time ? ` at ${ev.time}` : ''}.`,
      targetTab: 'calendar',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Member',
    });
  };

  const handleDeleteEvent = (id: string) => {
    setState((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== id) }));
  };

  // Ledger Accounts & Transactions CRUD
  const handleAddAccount = (input: Omit<LedgerAccount, 'id'>) => {
    const acc: LedgerAccount = {
      ...input,
      id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({ ...prev, ledgerAccounts: [...prev.ledgerAccounts, acc] }));
  };

  const handleUpdateAccount = (id: string, patch: Partial<Omit<LedgerAccount, 'id'>>) => {
    setState((prev) => ({
      ...prev,
      ledgerAccounts: prev.ledgerAccounts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const handleDeleteAccount = (id: string) => {
    setState((prev) => ({
      ...prev,
      ledgerAccounts: prev.ledgerAccounts.filter((a) => a.id !== id),
      ledgerTransactions: prev.ledgerTransactions.filter((t) => t.accountId !== id),
    }));
  };

  const handleAddTransaction = (input: Omit<LedgerTransaction, 'id'>) => {
    const tx: LedgerTransaction = {
      ...input,
      id: `ltx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({
      ...prev,
      ledgerTransactions: [tx, ...prev.ledgerTransactions],
    }));
  };

  const handleDeleteTransaction = (id: string) => {
    setState((prev) => ({
      ...prev,
      ledgerTransactions: prev.ledgerTransactions.filter((t) => t.id !== id),
    }));
  };

  // Expenses & Budgets CRUD
  const handleUpdateSpendingCap = (monthlySpendingCap: number) => {
    setState((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, monthlySpendingCap },
    }));
  };

  const handleUpdateCategoryBudget = (category: string, monthlyLimit: number) => {
    setState((prev) => {
      const exists = prev.categoryBudgets.some((b) => b.category === category);
      return {
        ...prev,
        categoryBudgets: exists
          ? prev.categoryBudgets.map((b) =>
              b.category === category ? { ...b, monthlyLimit } : b
            )
          : [...prev.categoryBudgets, { category, monthlyLimit }],
      };
    });
  };

  const handleAddExpense = (input: Omit<ExpenseEntry, 'id' | 'createdAt'>) => {
    const newExp: ExpenseEntry = {
      ...input,
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, expenses: [newExp, ...prev.expenses] }));
  };

  const handleDeleteExpense = (id: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
  };

  // Shopping & Inventory CRUD
  const handleAddShoppingItem = (input: Omit<ShoppingItem, 'id'>) => {
    const item: ShoppingItem = {
      ...input,
      id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({ ...prev, shoppingList: [item, ...prev.shoppingList] }));
  };

  const handleToggleShoppingChecked = (id: string) => {
    setState((prev) => ({
      ...prev,
      shoppingList: prev.shoppingList.map((i) =>
        i.id === id ? { ...i, checked: !i.checked } : i
      ),
    }));
  };

  const handleDeleteShoppingItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      shoppingList: prev.shoppingList.filter((i) => i.id !== id),
    }));
  };

  const handleClearCheckedShopping = () => {
    setState((prev) => ({
      ...prev,
      shoppingList: prev.shoppingList.filter((i) => !i.checked),
    }));
  };

  const dispatchLowStockEmailMailboxNotice = (
    itemName: string,
    qty: number,
    minThreshold: number,
    unit: string,
    location: string
  ) => {
    const recipients = state.familyMembers
      .map((m) => m.email)
      .filter((em) => Boolean(em) && em !== '—' && em.includes('@'));
    if (recipients.length === 0) return;

    const nowIso = new Date().toISOString();
    const emailNotice: MailboxMessage = {
      id: `msg-lowstock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromMemberId: activeMember?.id ?? 'mem-1',
      fromName: 'Inventory Alerts',
      toMemberId: 'all',
      toName: `Email Alert (${recipients.join(', ')})`,
      subject: `📧 Low-Stock Email Alert: ${itemName}`,
      body: `${itemName} in ${location} is at ${qty} ${unit} (threshold: ≤ ${minThreshold} ${unit}).\n\nLow-stock email alert queued for: ${recipients.join(', ')}.`,
      tag: 'Reminder',
      read: false,
      starred: false,
      sentAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      messages: [emailNotice, ...prev.messages],
    }));
  };

  const handleAddInventoryItem = (input: Omit<InventoryItem, 'id' | 'updatedAt'>) => {
    const nowIso = new Date().toISOString();
    const initialLog: InventoryUsageEntry | undefined =
      input.quantity > 0
        ? {
            id: `invlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: nowIso.slice(0, 10),
            delta: input.quantity,
            quantityAfter: input.quantity,
            type: 'restock',
            note: 'Initial stock logged',
          }
        : undefined;
    const item: InventoryItem = {
      ...input,
      lowStockEmailAlert: input.lowStockEmailAlert ?? true,
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      updatedAt: nowIso,
      usageHistory: input.usageHistory ?? (initialLog ? [initialLog] : []),
    };
    setState((prev) => ({ ...prev, inventory: [item, ...prev.inventory] }));
    if (item.quantity <= item.minThreshold) {
      pushNotification({
        category: 'inventory',
        title: `Low Stock Alert: ${item.name}`,
        message: `${item.name} is at ${item.quantity} ${item.unit} (minimum ${item.minThreshold} ${item.unit})${
          item.lowStockEmailAlert !== false ? ' · Email alert enabled' : ''
        }.`,
        targetTab: 'inventory',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Member',
      });
      if (item.lowStockEmailAlert !== false) {
        dispatchLowStockEmailMailboxNotice(
          item.name,
          item.quantity,
          item.minThreshold,
          item.unit,
          item.location
        );
      }
    }
  };

  const handleAdjustInventoryQty = (id: string, delta: number, note?: string) => {
    const existingItem = state.inventory.find((i) => i.id === id);
    const nextQty = existingItem ? Math.max(0, existingItem.quantity + delta) : 0;
    const actualDelta = existingItem ? nextQty - existingItem.quantity : 0;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((i) => {
        if (i.id !== id) return i;
        const computedNext = Math.max(0, i.quantity + delta);
        const appliedDelta = computedNext - i.quantity;
        const nextHistory =
          appliedDelta !== 0
            ? [
                ...(i.usageHistory ?? []),
                {
                  id: `invlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  date: nowIso.slice(0, 10),
                  delta: appliedDelta,
                  quantityAfter: computedNext,
                  type: appliedDelta < 0 ? ('consumption' as const) : ('restock' as const),
                  note: note?.trim() || undefined,
                },
              ].slice(-90)
            : i.usageHistory;
        return {
          ...i,
          quantity: computedNext,
          updatedAt: nowIso,
          usageHistory: nextHistory,
        };
      }),
    }));
    if (
      existingItem &&
      actualDelta < 0 &&
      existingItem.quantity > existingItem.minThreshold &&
      nextQty <= existingItem.minThreshold
    ) {
      const emailEnabled = existingItem.lowStockEmailAlert !== false;
      pushNotification({
        category: 'inventory',
        title: `Low Stock Alert: ${existingItem.name}`,
        message: `${existingItem.name} dropped to ${nextQty} ${existingItem.unit}. Time to restock${
          emailEnabled ? ' (email alert triggered)' : ''
        }.`,
        targetTab: 'inventory',
        recipientMemberIds: 'all',
        actorMemberId: activeMember?.id,
        actorName: activeMember?.name ?? 'Member',
      });
      if (emailEnabled) {
        dispatchLowStockEmailMailboxNotice(
          existingItem.name,
          nextQty,
          existingItem.minThreshold,
          existingItem.unit,
          existingItem.location
        );
      }
    }
  };

  const handleToggleInventoryEmailAlert = (id: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((item) =>
        item.id === id
          ? { ...item, lowStockEmailAlert: item.lowStockEmailAlert === false }
          : item
      ),
    }));
  };

  const handleUpdateDefaultInventoryThreshold = (nextThreshold: number) => {
    const clean = Math.max(0, Number(nextThreshold) || 0);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        defaultInventoryAlertThreshold: clean,
      },
    }));
  };

  const handleDeleteInventoryItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.filter((i) => i.id !== id),
    }));
  };

  const handleDeleteMultipleRequests = (ids: string[]) => {
    setState((prev) => ({
      ...prev,
      requests: prev.requests.filter((r) => !ids.includes(r.id)),
      shoppingList: prev.shoppingList.filter((item) => !item.sourceRequestId || !ids.includes(item.sourceRequestId)),
    }));
  };

  const handleBatchUpdateRequestStatus = (ids: string[], newStatus: RequestStatus) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      let nextShoppingList = [...prev.shoppingList];
      const updatedRequests = prev.requests.map((r) => {
        if (!ids.includes(r.id)) return r;
        const updated: HouseholdRequest = {
          ...r,
          status: newStatus,
          updatedAt: nowIso,
          ...(newStatus === 'Validated'
            ? { validatedBy: activeMember?.name ?? 'Admin', validatedAt: nowIso }
            : {}),
          ...(newStatus === 'Approved'
            ? { approvedBy: activeMember?.name ?? 'Head of Household', approvedAt: nowIso }
            : {}),
        };
        if (newStatus === 'Approved') {
          nextShoppingList = upsertApprovedRequestInShoppingList(updated, nextShoppingList, activeMember?.name);
        }
        return updated;
      });
      return {
        ...prev,
        requests: updatedRequests,
        shoppingList: nextShoppingList,
      };
    });

    pushNotification({
      category: 'request',
      title: `Bulk Requests ${newStatus} (${ids.length} items)`,
      message: `${activeMember?.name ?? 'Admin'} updated ${ids.length} household requests to ${newStatus}.`,
      targetTab: newStatus === 'Approved' ? 'inventory' : 'requests',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Home Management Hub',
    });
  };

  const handleDeleteMultipleBills = (ids: string[]) => {
    setState((prev) => ({
      ...prev,
      bills: prev.bills.filter((b) => !ids.includes(b.id)),
    }));
  };

  const handleDeleteMultipleTasks = (ids: string[]) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !ids.includes(t.id)),
    }));
  };

  const handleBatchUpdateTaskStatus = (ids: string[], newStatus: TaskStatus) => {
    setState((prev) => {
      const updated = prev.tasks.map((t) => (ids.includes(t.id) ? { ...t, status: newStatus } : t));
      if (newStatus !== 'Done') {
        return { ...prev, tasks: updated };
      }
      const spawned: HouseholdTask[] = [];
      for (const task of prev.tasks) {
        if (!ids.includes(task.id) || task.status === 'Done' || task.recurrence === 'Once') continue;
        const candidate = buildNextRecurringTask(task);
        if (
          candidate &&
          ![...updated, ...spawned].some(
            (t) =>
              t.status !== 'Done' &&
              t.title.trim().toLowerCase() === candidate.title.trim().toLowerCase() &&
              t.dueDate === candidate.dueDate
          )
        ) {
          spawned.push(candidate);
        }
      }
      return {
        ...prev,
        tasks: [...spawned, ...updated],
      };
    });
    pushNotification({
      category: 'task',
      title: `Tasks Updated to ${newStatus} (${ids.length})`,
      message: `${activeMember?.name ?? 'Admin'} marked ${ids.length} task(s) as ${newStatus}.`,
      targetTab: 'tasks',
      recipientMemberIds: 'all',
      actorMemberId: activeMember?.id,
      actorName: activeMember?.name ?? 'Home Management Hub',
    });
  };

  const handleDeleteMultipleShoppingItems = (ids: string[]) => {
    setState((prev) => ({
      ...prev,
      shoppingList: prev.shoppingList.filter((i) => !ids.includes(i.id)),
    }));
  };

  const handleDeleteMultipleInventoryItems = (ids: string[]) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.filter((i) => !ids.includes(i.id)),
    }));
  };

  const handleUpdatePreferences = (
    currencyOrPatch: CurrencyCode | Partial<HubPreferences>,
    householdName?: string,
    accentTheme?: AccentTheme,
    nextColorMode?: ColorMode,
    categoryAlertThresholds?: Record<string, number>
  ) => {
    setState((prev) => {
      if (typeof currencyOrPatch === 'object' && currencyOrPatch !== null) {
        return {
          ...prev,
          preferences: {
            ...prev.preferences,
            ...currencyOrPatch,
          },
        };
      }
      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          currency: currencyOrPatch as CurrencyCode,
          householdName: householdName ?? prev.preferences.householdName,
          accentTheme: accentTheme ?? prev.preferences.accentTheme,
          colorMode: nextColorMode ?? prev.preferences.colorMode ?? 'light',
          ...(categoryAlertThresholds !== undefined ? { categoryAlertThresholds } : {}),
        },
      };
    });
  };

  const handleChangeAccentTheme = (accentTheme: AccentTheme) => {
    setState((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, accentTheme },
    }));
  };

  const handleChangeColorMode = (nextColorMode: ColorMode) => {
    setState((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, colorMode: nextColorMode },
    }));
  };

  const handleToggleColorMode = () => {
    handleChangeColorMode(colorMode === 'dark' ? 'light' : 'dark');
  };

  const handleImportState = (next: HubState) => {
    try {
      const normalizedMembers = deduplicateSystemAdminMembers(
        (next.familyMembers ?? []).map((m) => ({
          ...m,
          notificationPrefs: m.notificationPrefs ?? createDefaultNotificationPrefs(),
        }))
      );
      const withBirthdays: HubState = {
        ...next,
        familyMembers: normalizedMembers,
        messages: next.messages ?? [],
        notifications: Array.isArray(next.notifications) ? next.notifications : [],
        events: syncMemberBirthdaysToEvents(normalizedMembers, next.events ?? []),
        shoppingList: syncApprovedRequestsToShoppingList(
          next.requests ?? [],
          next.shoppingList ?? []
        ),
        preferences: {
          ...next.preferences,
          householdId: PRIMARY_HOUSEHOLD_ID,
          colorMode: next.preferences?.colorMode === 'dark' ? 'dark' : 'light',
          emailInvitationRuleEnabled: next.preferences?.emailInvitationRuleEnabled ?? false,
        },
      };
      const synced = syncRecurringCycles(withBirthdays).nextState;
      setMultiStore((prev) => {
        const targetId = PRIMARY_HOUSEHOLD_ID;
        const currentWs =
          prev.households[targetId] ??
          prev.households[prev.activeHouseholdId] ??
          Object.values(prev.households)[0];
        if (!currentWs) return prev;
        return enforceSingleMainHouseholdStore({
          ...prev,
          activeHouseholdId: targetId,
          households: {
            [targetId]: {
              ...currentWs,
              householdId: targetId,
              state: {
                ...synced,
                preferences: {
                  ...synced.preferences,
                  householdId: targetId,
                },
              },
              updatedAt: new Date().toISOString(),
            },
          },
        });
      });
    } catch (err) {
      reportError(err, { context: 'household-record' });
    }
  };

  if (!authenticatedMember) {
    if (isSupabaseConfigured() && !supabaseSyncReady) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/30 to-indigo-50/30 text-slate-800 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 dark:text-slate-100 p-6">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white/90 p-6 text-center shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-teal-600 border-t-transparent dark:border-teal-400" />
            <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Syncing household records...
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Loading households, member profiles, and real-time sync state.
            </p>
          </div>
        </div>
      );
    }

    const isActivationRoute =
      typeof window !== 'undefined' &&
      (window.location.pathname === '/activate-account' ||
        new URLSearchParams(window.location.search).has('oobCode') ||
        new URLSearchParams(window.location.search).has('activate'));

    const pendingInviteToken = pendingInvite?.token;

    if (isActivationRoute || pendingInviteToken) {
      return (
        <>
          <ActivateAccountView
            householdName={state.preferences.householdName}
            members={state.familyMembers}
            households={multiStore.households}
            colorMode={colorMode}
            onToggleColorMode={handleToggleColorMode}
            onAuthenticated={handleAuthenticated}
            onSetMemberPin={handleSetMemberPin}
            onForgotPasswordClick={handleNotifyAdminForgotPassword}
          />
          <ErrorDisplay errors={appErrors} onDismiss={dismissError} variant="toast" />
        </>
      );
    }

    return (
      <>
        <LoginView
          householdName={state.preferences.householdName}
          members={state.familyMembers}
          households={multiStore.households}
          invitedHouseholdId={invitedHouseholdId}
          invitedMember={invitedMember}
          invitedToken={pendingInviteToken}
          colorMode={colorMode}
          onToggleColorMode={handleToggleColorMode}
          onAuthenticated={handleAuthenticated}
          onSetMemberPin={handleSetMemberPin}
          onForgotPasswordClick={handleNotifyAdminForgotPassword}
          sessionNotice={sessionNotice}
          onClearSessionNotice={() => setSessionNotice(null)}
          isOnline={isOnline}
          unsyncedChanges={unsyncedChanges}
        />
        <ErrorDisplay errors={appErrors} onDismiss={dismissError} variant="toast" />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-slate-50 via-teal-50/25 to-indigo-50/25 text-slate-900 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 dark:text-slate-100 transition-colors">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        accentTheme={state.preferences.accentTheme}
        onChangeAccentTheme={handleChangeAccentTheme}
        colorMode={colorMode}
        onChangeColorMode={handleChangeColorMode}
        familyMembers={visibleFamilyMembers}
        activeMember={activeMember}
        activeMemberId={activeMemberId}
        isTestEnvironment={isTestEnvironment}
        onLogout={handleLogout}
        badges={badges}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          householdName={state.preferences.householdName}
          activeMember={activeMember}
          notifications={state.notifications}
          browserNotificationPermission={browserNotificationPermission}
          colorMode={colorMode}
          onToggleColorMode={handleToggleColorMode}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSelectTab={handleSelectTab}
          onLogout={handleLogout}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClearReadNotifications={handleClearReadNotifications}
          onEnableBrowserNotifications={handleEnableBrowserNotifications}
          isOnline={isOnline}
          unsyncedChanges={unsyncedChanges}
          justSyncedCount={justSyncedCount}
          lastModifiedOfflineAt={lastModifiedOfflineAt}
          lastSyncedAt={lastSyncedAt ?? state.lastSyncedAt ?? null}
          deviceSyncs={liveDeviceSyncs}
          currentDeviceId={deviceId}
          currentDeviceName={deviceName}
          onUpdateDeviceName={handleUpdateDeviceName}
          onSyncNow={handleSyncNow}
          globalSearch={globalSearch}
          onGlobalSearchChange={setGlobalSearch}
          searchSummary={searchSummary}
          familyMembers={visibleFamilyMembers}
          onStartVideoCall={handleStartInAppCall}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {activeTab === 'overview' && (
            <OverviewView
              householdName={state.preferences.householdName}
              familyMembers={visibleFamilyMembers}
              activeMember={activeMember}
              activeMemberId={activeMemberId}
              preferences={state.preferences}
              bills={state.bills}
              expenses={state.expenses}
              tasks={state.tasks}
              saccoWallets={state.saccoWallets || []}
              saccoDeposits={state.saccoDeposits || []}
              saccoLoans={state.saccoLoans || []}
              requests={state.requests}
              meals={state.meals}
              shoppingList={state.shoppingList}
              inventory={state.inventory}
              events={state.events}
              meetings={state.meetings || []}
              unreadMessagesCount={badges.unreadMessages}
              currency={state.preferences.currency}
              monthlySpendingCap={state.preferences.monthlySpendingCap}
              prayerRequests={state.prayerRequests ?? []}
              onAddPrayerRequest={handleAddPrayerRequest}
              onTogglePrayedRequest={handleTogglePrayedRequest}
              onDeletePrayerRequest={handleDeletePrayerRequest}
              onToggleTaskDone={handleToggleTaskDone}
              onOpenDailyReadings={() => handleSelectTab('readings')}
              onOpenTab={handleSelectTab}
            />
          )}

          {activeTab === 'readings' && (
            <DailyReadingsView
              householdName={state.preferences.householdName}
              isOnline={isOnline}
              prayerRequests={state.prayerRequests ?? []}
              activeMemberId={activeMemberId}
              isAdmin={Boolean(activeMember?.isAdmin)}
              onAddPrayerRequest={handleAddPrayerRequest}
              onTogglePrayedRequest={handleTogglePrayedRequest}
              onDeletePrayerRequest={handleDeletePrayerRequest}
            />
          )}

          {activeTab === 'social' && (
            <FamilySocialView
              posts={state.socialPosts ?? []}
              announcements={state.announcements}
              members={visibleFamilyMembers}
              activeMember={activeMember}
              globalSearch={globalSearch}
              onAddPost={handleAddSocialPost}
              onToggleLikePost={handleToggleLikeSocialPost}
              onAddComment={handleAddSocialComment}
              onDeletePost={handleDeleteSocialPost}
              onAddAnnouncement={handleAddAnnouncement}
              onTogglePinAnnouncement={handleTogglePinAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onStartVideoCall={handleStartInAppCall}
            />
          )}

          {activeTab === 'family' && (
            <FamilyDirectoryView
              members={state.familyMembers}
              activeMember={activeMember}
              activeMemberId={activeMemberId}
              householdName={state.preferences.householdName}
              globalSearch={globalSearch}
              allHouseholds={isSysAdmin ? multiStore.households : undefined}
              activeHouseholdId={activeHouseholdId}
              onSelectHousehold={isSysAdmin ? handleSelectHousehold : undefined}
              onAddMember={handleAddMember}
              onUpdateMember={handleUpdateMember}
              onDeleteMember={handleDeleteMember}
              onGenerateTempPin={handleGenerateTempPin}
              onReportError={reportError}
              isFirebaseConnected={Boolean(firebaseUser)}
              firebaseUserEmail={firebaseUser?.email ?? undefined}
              onConnectFirebaseCloudSync={handleConnectFirebaseCloudSync}
              onDisconnectFirebaseCloudSync={handleDisconnectFirebaseCloudSync}
              onStartVideoCall={handleStartInAppCall}
            />
          )}

          {activeTab === 'mailbox' && (
            <MailboxView
              messages={mailboxMessages}
              members={mailboxMembers}
              activeMember={activeMember}
              activeMemberId={activeMemberId}
              isSysAdmin={isSysAdmin}
              globalSearch={globalSearch}
              onSendMessage={handleSendMessage}
              onToggleRead={handleToggleMessageRead}
              onToggleStar={handleToggleMessageStar}
              onDeleteMessage={handleDeleteMessage}
              onAcceptInvitationLink={handleAcceptInvitationLink}
              onReportError={reportError}
              onStartVideoCall={handleStartInAppCall}
            />
          )}

          {activeTab === 'requests' && (
            <HouseholdRequestsView
              requests={state.requests}
              customRequestItems={state.customRequestItems}
              members={visibleFamilyMembers}
              activeMember={activeMember}
              currency={state.preferences.currency}
              isOnline={isOnline}
              globalSearch={globalSearch}
              onAddRequest={handleAddRequest}
              onSaveCustomRequestItem={handleSaveCustomRequestItem}
              onUpdateStatus={handleUpdateRequestStatus}
              onReturnForAmendment={handleReturnRequestForAmendment}
              onAmendResubmit={handleAmendResubmitRequest}
              onAttachProof={handleAttachRequestProof}
              onRemoveProof={handleRemoveRequestProof}
              onDeleteRequest={handleDeleteRequest}
              onDeleteMultipleRequests={handleDeleteMultipleRequests}
              onBatchUpdateStatus={handleBatchUpdateRequestStatus}
              onReportError={reportError}
            />
          )}

          {activeTab === 'bills' && (
            <BillsUtilitiesView
              bills={state.bills}
              expenses={state.expenses}
              recurringRules={state.recurringRules}
              customCategories={state.customBillCategories ?? []}
              ledgerAccounts={state.ledgerAccounts}
              familyMembers={visibleFamilyMembers}
              activeMember={activeMember}
              currency={state.preferences.currency}
              monthlySpendingCap={state.preferences.monthlySpendingCap}
              lastCycleSyncAt={state.lastCycleSyncAt}
              globalSearch={globalSearch}
              onUpdateSpendingCap={handleUpdateSpendingCap}
              onAddBill={handleAddBill}
              onUpdateBill={handleUpdateBill}
              onBulkMarkBillsPaid={handleBulkMarkBillsPaid}
              onRecordLedgerExpense={handleAddTransaction}
              onCloseOutBill={handleCloseOutBill}
              onAttachBillProof={handleAttachBillProof}
              onRemoveBillProof={handleRemoveBillProof}
              onDeleteBill={handleDeleteBill}
              onDeleteMultipleBills={handleDeleteMultipleBills}
              onAddRecurringRule={handleAddRecurringRule}
              onToggleRecurringAuto={handleToggleRecurringAuto}
              onDeleteRecurringRule={handleDeleteRecurringRule}
              onForceTriggerCycles={handleForceTriggerCycles}
              onAddCustomCategory={handleAddCustomBillCategory}
              onRenameCustomCategory={handleRenameCustomBillCategory}
              onDeleteCustomCategory={handleDeleteCustomBillCategory}
            />
          )}

          {activeTab === 'meals' && (
            <MealPlannerView
              meals={state.meals}
              recipes={state.recipes ?? DEFAULT_HOUSEHOLD_RECIPES}
              members={visibleFamilyMembers}
              activeMember={activeMember}
              globalSearch={globalSearch}
              onAddMeal={handleAddMeal}
              onUpdateMeal={handleUpdateMeal}
              onToggleMealValidated={handleToggleMealValidated}
              onDeleteMeal={handleDeleteMeal}
              onSendIngredientsToShopping={handleSendIngredientsToShopping}
              onAddRecipe={handleAddRecipe}
              onToggleRecipeTag={handleToggleRecipeTag}
              onDeleteRecipe={handleDeleteRecipe}
            />
          )}

          {activeTab === 'tasks' && (
            <TaskManagerView
              tasks={state.tasks}
              members={visibleFamilyMembers}
              globalSearch={globalSearch}
              onAddTask={handleAddTask}
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onUpdateTaskPriority={handleUpdateTaskPriority}
              onDeleteTask={handleDeleteTask}
              onDeleteMultipleTasks={handleDeleteMultipleTasks}
              onBatchUpdateTaskStatus={handleBatchUpdateTaskStatus}
              onAutoDistributeTasks={handleAutoDistributeTasks}
            />
          )}

          {activeTab === 'calendar' && (
            <FamilyCalendarView
              events={state.events}
              bills={state.bills}
              members={visibleFamilyMembers}
              meetings={state.meetings || []}
              activeMember={activeMember}
              focusedDate={focusedCalendarDate}
              globalSearch={globalSearch}
              onClearFocusedDate={() => setFocusedCalendarDate(null)}
              onAddEvent={handleAddEvent}
              onDeleteEvent={handleDeleteEvent}
              onAddMeeting={handleAddMeeting}
              onDeleteMeeting={handleDeleteMeeting}
              onOpenMeeting={(meetingId) => {
                setFocusedMeetingId(meetingId);
                setActiveTab('meetings');
              }}
            />
          )}

          {activeTab === 'meetings' && (
            <MeetingsView
              meetings={state.meetings || []}
              familyMembers={visibleFamilyMembers}
              activeMember={activeMember}
              existingTasks={state.tasks}
              currency={state.preferences.currency}
              onAddMeeting={handleAddMeeting}
              onUpdateMeeting={handleUpdateMeeting}
              onDeleteMeeting={handleDeleteMeeting}
              onAddTasksFromMeeting={handleAddTasksFromMeeting}
              onOpenTasksTab={() => setActiveTab('tasks')}
              onOpenCalendar={(meetingDate) => {
                if (meetingDate) setFocusedCalendarDate(meetingDate);
                setActiveTab('calendar');
              }}
              selectedMeetingId={focusedMeetingId}
              onSelectMeetingId={(id) => setFocusedMeetingId(id)}
              onStartVideoCall={handleStartInAppCall}
            />
          )}

          {activeTab === 'sacco' && (
            <SaccoView
              members={visibleFamilyMembers}
              activeMember={activeMember}
              currency={state.preferences.currency}
              colorMode={colorMode}
              householdName={state.preferences.householdName}
              deposits={state.saccoDeposits || []}
              goals={state.saccoGoals || []}
              loans={state.saccoLoans || []}
              wallets={state.saccoWallets || []}
              notifications={state.notifications}
              browserNotificationPermission={browserNotificationPermission}
              onEnableBrowserNotifications={handleEnableBrowserNotifications}
              onSendWeeklyReminders={handleSendSaccoWeeklyReminders}
              onSyncWallets={handleSyncAllSaccoWallets}
              onAddDeposit={handleAddSaccoDeposit}
              onVerifyDeposit={handleVerifySaccoDeposit}
              onAddGoal={handleAddSaccoGoal}
              onContributeGoal={handleContributeSaccoGoal}
              onAddLoan={handleAddSaccoLoan}
              onRepayLoan={handleRepaySaccoLoan}
              onUpdateLoanStatus={handleUpdateSaccoLoanStatus}
              onReportError={reportError}
            />
          )}

          {(activeTab === 'analytics' || activeTab === 'ledger' || activeTab === 'calculator') &&
            (Boolean(activeMember?.isAdmin) || isSysAdmin) && (
              <FinancesHubView
                activeSubTab={financesSubTab}
                onChangeSubTab={setFinancesSubTab}
                bills={state.bills}
                expenses={state.expenses}
                categoryBudgets={state.categoryBudgets}
                categoryAlertThresholds={state.preferences.categoryAlertThresholds}
                currency={state.preferences.currency}
                colorMode={colorMode}
                monthlySpendingCap={state.preferences.monthlySpendingCap}
                householdName={state.preferences.householdName}
                globalSearch={globalSearch}
                onUpdateSpendingCap={handleUpdateSpendingCap}
                onUpdateCategoryBudget={handleUpdateCategoryBudget}
                onAddExpense={handleAddExpense}
                onDeleteExpense={handleDeleteExpense}
                accounts={state.ledgerAccounts}
                transactions={state.ledgerTransactions}
                onAddAccount={handleAddAccount}
                onUpdateAccount={handleUpdateAccount}
                onDeleteAccount={handleDeleteAccount}
                onAddTransaction={handleAddTransaction}
                onDeleteTransaction={handleDeleteTransaction}
              />
            )}

          {activeTab === 'inventory' && (
            <ShoppingInventoryView
              shoppingList={state.shoppingList}
              inventory={state.inventory}
              familyMembers={visibleFamilyMembers}
              currency={state.preferences.currency}
              defaultAlertThreshold={state.preferences.defaultInventoryAlertThreshold ?? 2}
              globalSearch={globalSearch}
              onAddShoppingItem={handleAddShoppingItem}
              onToggleShoppingChecked={handleToggleShoppingChecked}
              onDeleteShoppingItem={handleDeleteShoppingItem}
              onClearCheckedShopping={handleClearCheckedShopping}
              onAddInventoryItem={handleAddInventoryItem}
              onAdjustInventoryQty={handleAdjustInventoryQty}
              onToggleInventoryEmailAlert={handleToggleInventoryEmailAlert}
              onUpdateDefaultAlertThreshold={handleUpdateDefaultInventoryThreshold}
              onDeleteInventoryItem={handleDeleteInventoryItem}
              onDeleteMultipleInventoryItems={handleDeleteMultipleInventoryItems}
              onDeleteMultipleShoppingItems={handleDeleteMultipleShoppingItems}
            />
          )}

          {(activeTab === 'settings' || activeTab === 'backup') && (
            <SettingsView
              activeMember={activeMember}
              members={visibleFamilyMembers}
              preferences={state.preferences}
              browserNotificationPermission={browserNotificationPermission}
              onUpdateOwnProfile={handleUpdateOwnProfile}
              onUpdateOwnPin={handleUpdateOwnPin}
              onUpdateOwnNotificationPrefs={handleUpdateOwnNotificationPrefs}
              onActivateNotificationsForAllMembers={handleActivateNotificationsForAllMembers}
              onEnableBrowserNotifications={handleEnableBrowserNotifications}
              onSendTestNotification={handleSendTestNotification}
              onUpdatePreferences={handleUpdatePreferences}
              onChangeColorMode={handleChangeColorMode}
              onUpdateSpendingCap={handleUpdateSpendingCap}
              onUpdateDefaultInventoryThreshold={handleUpdateDefaultInventoryThreshold}
              deviceSyncs={liveDeviceSyncs}
              currentDeviceId={deviceId}
              lastSyncedAt={lastSyncedAt ?? state.lastSyncedAt ?? null}
              onSyncNow={handleSyncNow}
              onOpenTab={handleSelectTab}
              onLogout={handleLogout}
              activeSection={activeTab === 'backup' ? 'backup' : settingsSubTab}
              onChangeSection={setSettingsSubTab}
              backupProps={
                Boolean(activeMember?.isAdmin) || isSysAdmin
                  ? {
                      state,
                      isSysAdmin,
                      isTestEnvironment,
                      onToggleTestEnvironment: isSysAdmin ? handleToggleTestEnvironment : undefined,
                      onImportState: handleImportState,
                    }
                  : undefined
              }
              adminDashboardProps={
                Boolean(activeMember?.isAdmin) || isSysAdmin
                  ? {
                      activeMember,
                      members: visibleFamilyMembers,
                      households: multiStore.households,
                      activeHouseholdId,
                      isTestEnvironment,
                      onToggleTestEnvironment: isSysAdmin ? handleToggleTestEnvironment : undefined,
                      onSelectHousehold: handleSelectHousehold,
                      onUpdateHousehold: isSysAdmin ? handleUpdateHousehold : undefined,
                      onDeleteHousehold: isSysAdmin ? handleDeleteHousehold : undefined,
                      onAssignHouseholdAdmin: handleAssignHouseholdAdmin,
                      onDeleteHouseholdAdmin: isSysAdmin ? handleDeleteHouseholdAdmin : undefined,
                      onIssueHouseholdAdminCredentials: isSysAdmin ? handleIssueHouseholdAdminCredentials : undefined,
                      preferences: state.preferences,
                      auditLogs: state.auditLogs || [],
                      colorMode,
                      householdCount: Object.keys(multiStore.households).length,
                      onUpdateMember: (updated: FamilyMember) => handleUpdateMember(updated.id, updated),
                      onAddMember: (memberData: any, options?: any) => handleAddMember(memberData, options),
                      onDeleteMember: (memberId: string) => {
                        handleDeleteMember(memberId);
                      },
                      onUpdatePreferences: (prefs: Partial<HubPreferences>) => handleUpdatePreferences(prefs as HubPreferences),
                      onAddAuditLog: handleAddAuditLog,
                      onClearAuditLogs: handleClearAuditLogs,
                      onSetMemberPin: handleSetMemberPin,
                      onPublishCleanProductionState: handlePublishCleanProductionState,
                      onRegisterHousehold: undefined,
                      onStartVideoCall: handleStartInAppCall,
                    }
                  : undefined
              }
            />
          )}
        </main>

        <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 text-xs text-slate-500 dark:text-slate-400 sm:px-6 lg:px-8">
            <span>Home Management Hub · {state.preferences.householdName}</span>
          </div>
        </footer>
      </div>

      {inactivitySecondsLeft !== null && (
        <div
          role="alertdialog"
          aria-label="Session inactivity warning"
          className="fixed bottom-4 left-4 z-50 flex max-w-sm items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 shadow-lg dark:border-amber-800 dark:bg-amber-950/95 dark:text-amber-100"
        >
          <div>
            <p className="font-display font-bold">Inactive Session Timeout</p>
            <p className="mt-0.5 text-[11px] leading-snug">
              Signing out automatically in{' '}
              <span className="font-mono font-bold">{inactivitySecondsLeft}s</span> unless activity resumes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              lastActivityAtRef.current = Date.now();
              setInactivitySecondsLeft(null);
            }}
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 shrink-0 transition-colors"
          >
            Stay Signed In
          </button>
        </div>
      )}

      <ErrorDisplay
        errors={appErrors}
        onDismiss={dismissError}
        variant="toast"
      />

      {toastNotifications.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
        >
          {toastNotifications.map((toast) => {
            const meta = NOTIFICATION_CATEGORY_META[toast.category];
            return (
              <div
                key={toast.id}
                className="flex items-start gap-3 rounded-xl border border-teal-200 bg-white p-3.5 shadow-lg dark:border-teal-800 dark:bg-slate-900"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-base dark:bg-teal-950/60">
                  {meta.emoji}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    handleMarkNotificationRead(toast.id);
                    if (toast.targetTab) handleSelectTab(toast.targetTab);
                    dismissToastNotification(toast.id);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <Bell className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                      {toast.title}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {toast.message}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => dismissToastNotification(toast.id)}
                  aria-label="Dismiss alert"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {activeCallSession && activeMember && (
        <VideoCallModal
          caller={activeMember}
          callee={activeCallSession.callee}
          initialMode={activeCallSession.mode}
          onEndCall={() => setActiveCallSession(null)}
        />
      )}
    </div>
  );
}
