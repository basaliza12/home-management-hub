import {
  Bell,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Home,
  Laptop,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShoppingBasket,
  Sun,
  Trash2,
  UtensilsCrossed,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  ColorMode,
  DeviceSyncRecord,
  FamilyMember,
  MemberNotification,
} from '../types/hub';
import {
  formatExactSyncTimestamp,
  formatRelativeSyncTime,
} from '../utils/deviceSync';
import {
  formatRelativeNotificationTime,
  getEffectiveNotificationPrefs,
  getNotificationsForMember,
  getUnreadNotificationsForMember,
  NOTIFICATION_CATEGORY_META,
} from '../utils/notifications';
import { MemberAvatar } from './MemberAvatar';
import { isSystemAdminMember } from '../utils/auth';

interface TopBarProps {
  activeTab: ActiveTab;
  householdName: string;
  activeMember?: FamilyMember;
  notifications: MemberNotification[];
  browserNotificationPermission: NotificationPermission | 'unsupported';
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onOpenMobileMenu: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onLogout: () => void;
  onMarkNotificationRead: (notificationId: string) => void;
  onMarkAllNotificationsRead: () => void;
  onClearReadNotifications: () => void;
  onEnableBrowserNotifications: () => Promise<NotificationPermission | 'unsupported'>;
  isOnline: boolean;
  unsyncedChanges: number;
  justSyncedCount: number;
  lastModifiedOfflineAt: string | null;
  lastSyncedAt: string | null;
  deviceSyncs: DeviceSyncRecord[];
  currentDeviceId: string;
  currentDeviceName: string;
  onUpdateDeviceName: (name: string) => void;
  onSyncNow: () => void;
  globalSearch?: string;
  onGlobalSearchChange?: (q: string) => void;
  searchSummary?: { tab: ActiveTab; label: string; count: number }[];
  familyMembers?: FamilyMember[];
  onStartVideoCall?: (member: FamilyMember, mode?: 'audio' | 'video') => void;
}

const TAB_LABELS: Record<ActiveTab, string> = {
  overview: 'Household Command Center',
  readings: 'Daily Readings',
  social: 'Family Social Feed',
  family: 'Family Members Directory & Management',
  mailbox: 'Personal Mailbox & Inbox',
  requests: 'Household Request Management',
  bills: 'Bills & Utilities',
  meals: 'Household Meal Planner',
  tasks: 'Household Task Management',
  calendar: 'Family Calendar & Events',
  meetings: 'Committee Meetings & AI Minutes',
  sacco: 'Home Sacco & Savings Hub',
  ledger: 'Finances & Budgets',
  analytics: 'Finances & Budgets',
  calculator: 'Finances & Budgets',
  inventory: 'Household Shopping List & Inventory Stock',
  settings: 'Settings & Backup',
  backup: 'Settings & Backup',
  admin: 'System Administrator Dashboard',
};

export function TopBar({
  activeTab,
  householdName,
  activeMember,
  notifications,
  browserNotificationPermission,
  colorMode,
  onToggleColorMode,
  onOpenMobileMenu,
  onSelectTab,
  onLogout,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClearReadNotifications,
  onEnableBrowserNotifications,
  isOnline,
  unsyncedChanges,
  justSyncedCount,
  lastModifiedOfflineAt,
  lastSyncedAt,
  deviceSyncs,
  currentDeviceId,
  currentDeviceName,
  onUpdateDeviceName,
  onSyncNow,
  globalSearch = '',
  onGlobalSearchChange,
  searchSummary = [],
  familyMembers = [],
  onStartVideoCall,
}: TopBarProps) {
  const [offlineInfoOpen, setOfflineInfoOpen] = useState(false);
  const [syncPopoverOpen, setSyncPopoverOpen] = useState(false);
  const [callMenuOpen, setCallMenuOpen] = useState(false);
  const [quickHubOpen, setQuickHubOpen] = useState(false);
  const [deviceNameDraft, setDeviceNameDraft] = useState(currentDeviceName);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const offlineRef = useRef<HTMLDivElement>(null);
  const syncRef = useRef<HTMLDivElement>(null);
  const callMenuRef = useRef<HTMLDivElement>(null);
  const quickHubRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const memberNotifications = useMemo(
    () => getNotificationsForMember(notifications, activeMember),
    [notifications, activeMember]
  );
  const unreadNotifications = useMemo(
    () => getUnreadNotificationsForMember(notifications, activeMember),
    [notifications, activeMember]
  );
  const memberPrefs = getEffectiveNotificationPrefs(activeMember);

  const latestSyncIso = useMemo(() => {
    const timestamps = [
      ...(lastSyncedAt ? [lastSyncedAt] : []),
      ...deviceSyncs.map((d) => d.lastSyncedAt).filter(Boolean),
    ].sort((a, b) => b.localeCompare(a));
    return timestamps[0] ?? lastSyncedAt;
  }, [lastSyncedAt, deviceSyncs]);

  useEffect(() => {
    setDeviceNameDraft(currentDeviceName);
  }, [currentDeviceName]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (offlineRef.current && !offlineRef.current.contains(e.target as Node)) {
        setOfflineInfoOpen(false);
      }
      if (syncRef.current && !syncRef.current.contains(e.target as Node)) {
        setSyncPopoverOpen(false);
      }
      if (callMenuRef.current && !callMenuRef.current.contains(e.target as Node)) {
        setCallMenuOpen(false);
      }
      if (quickHubRef.current && !quickHubRef.current.contains(e.target as Node)) {
        setQuickHubOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOfflineInfoOpen(false);
      setSyncPopoverOpen(false);
      setCallMenuOpen(false);
      setQuickHubOpen(false);
      setNotifOpen(false);
      setSearchOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    if (!onGlobalSearchChange) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
        return;
      }
      if (e.key === '/' && !isEditingField && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onGlobalSearchChange]);

  return (
    <header className="sticky top-0 z-30 border-b border-teal-200/70 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="h-1 w-full bg-gradient-to-r from-teal-700 via-teal-500 to-indigo-500" />
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-6 px-4 py-3 sm:px-6 lg:px-8">
        {/* Zone 1: Mobile Menu + Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden shrink-0"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2 text-sm min-w-0">
            <button
              type="button"
              onClick={() => onSelectTab('overview')}
              className="hidden md:inline-flex items-center gap-1.5 font-display font-semibold text-teal-800 dark:text-teal-300 hover:underline whitespace-nowrap"
            >
              <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{householdName}</span>
            </button>
            <span className="text-slate-300 dark:text-slate-600 hidden md:inline" aria-hidden="true">
              /
            </span>
            <span className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[220px] sm:max-w-[360px]">
              {activeTab === 'family' && isSystemAdminMember(activeMember)
                ? 'Household Directory'
                : activeTab === 'settings' && !activeMember?.isAdmin && !isSystemAdminMember(activeMember)
                ? 'Settings'
                : TAB_LABELS[activeTab]}
            </span>
          </div>
        </div>

        {/* Zone 2: Global Search + Offline / Theme Toggle / Member Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {onGlobalSearchChange && (
            <div ref={searchRef} className="relative">
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={globalSearch}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    onGlobalSearchChange(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      onGlobalSearchChange('');
                      setSearchOpen(false);
                      searchInputRef.current?.blur();
                    }
                  }}
                  placeholder="Search workspace"
                  aria-label="Global workspace search"
                  className="w-36 sm:w-48 lg:w-56 rounded-lg border border-slate-200 bg-slate-50/80 pl-8 pr-8 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500 dark:focus:bg-slate-900 transition-colors"
                />
                {globalSearch.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      onGlobalSearchChange('');
                      setSearchOpen(false);
                    }}
                    aria-label="Clear search"
                    className="absolute right-1.5 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2 hidden sm:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-500"
                  >
                    /
                  </kbd>
                )}
              </div>

              {searchOpen && globalSearch.trim() && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-800/80">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Matching Sections
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                      {searchSummary.reduce((sum, item) => sum + item.count, 0)} hits
                    </span>
                  </div>
                  {searchSummary.length === 0 ? (
                    <p className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No matching items found across tabs.
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {searchSummary.map((item) => (
                        <button
                          key={item.tab}
                          type="button"
                          onClick={() => {
                            onSelectTab(item.tab);
                            setSearchOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-teal-50/60 dark:hover:bg-slate-800 ${
                            activeTab === item.tab
                              ? 'bg-teal-50/50 font-semibold text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="font-mono tabular-nums rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                            {item.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* One-Stop Quick Hub Menu */}
          <div ref={quickHubRef} className="relative">
            <button
              type="button"
              onClick={() => setQuickHubOpen((v) => !v)}
              aria-expanded={quickHubOpen}
              aria-label="Quick household shortcuts"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Quick Hub</span>
            </button>

            {quickHubOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider dark:border-slate-800 dark:text-slate-400">
                  Quick Jump
                </div>
                <div className="py-1 space-y-0.5">
                  {(
                    [
                      { tab: 'sacco' as ActiveTab, label: 'Home Sacco & Weekly POP', icon: PiggyBank, color: 'text-amber-600' },
                      { tab: 'requests' as ActiveTab, label: 'Household Requests', icon: ClipboardList, color: 'text-violet-600' },
                      { tab: 'tasks' as ActiveTab, label: 'Household Tasks', icon: CheckSquare, color: 'text-teal-600' },
                      { tab: 'bills' as ActiveTab, label: 'Bills & Utilities', icon: Receipt, color: 'text-blue-600' },
                      { tab: 'meals' as ActiveTab, label: 'Meal Planner', icon: UtensilsCrossed, color: 'text-emerald-600' },
                      { tab: 'inventory' as ActiveTab, label: 'Shopping & Stock', icon: ShoppingBasket, color: 'text-cyan-600' },
                      { tab: 'calendar' as ActiveTab, label: 'Family Calendar', icon: CalendarDays, color: 'text-rose-600' },
                    ] as const
                  ).map((entry) => {
                    const Icon = entry.icon;
                    return (
                      <button
                        key={entry.tab}
                        type="button"
                        onClick={() => {
                          setQuickHubOpen(false);
                          onSelectTab(entry.tab);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-teal-50/80 hover:text-teal-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${entry.color}`} aria-hidden="true" />
                        <span className="truncate">{entry.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {onStartVideoCall && familyMembers && familyMembers.length > 0 && (
            <div ref={callMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCallMenuOpen((v) => !v)}
                aria-label="Start audio or video call"
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900 transition hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-900/60"
              >
                <Video className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Call</span>
              </button>

              {callMenuOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 px-2.5 py-1.5 pb-2 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      In-App Secure Call
                    </span>
                    <span className="text-[10px] text-teal-600 dark:text-teal-400 font-mono">HD P2P</span>
                  </div>
                  <div className="max-h-56 overflow-y-auto py-1 divide-y divide-slate-50 dark:divide-slate-800">
                    {familyMembers
                      .filter((m) => m.id !== activeMember?.id)
                      .map((member) => (
                        <div
                          key={member.id}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-teal-50/70 dark:hover:bg-slate-800/80"
                        >
                          <MemberAvatar member={member} size="sm" showOnlineStatus />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {member.name}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {member.role}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setCallMenuOpen(false);
                                onStartVideoCall(member, 'audio');
                              }}
                              aria-label={`Audio call ${member.name}`}
                              title={`Audio Call ${member.name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 hover:bg-teal-800 hover:text-white transition-colors"
                            >
                              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCallMenuOpen(false);
                                onStartVideoCall(member, 'video');
                              }}
                              aria-label={`Video call ${member.name}`}
                              title={`Video Call ${member.name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-teal-800 text-white hover:bg-teal-700 transition-colors"
                            >
                              <Video className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!isOnline && (
            <div ref={offlineRef} className="relative">
              <button
                type="button"
                role="status"
                aria-live="polite"
                aria-expanded={offlineInfoOpen}
                onClick={() => setOfflineInfoOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 whitespace-nowrap"
              >
                <WifiOff className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <span>Offline</span>
                <span className="font-mono tabular-nums text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  {unsyncedChanges > 0
                    ? `· ${unsyncedChanges} unsynced`
                    : '· Unsynced local changes'}
                </span>
              </button>

              {offlineInfoOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-amber-200 bg-white p-4 shadow-lg dark:border-amber-800 dark:bg-slate-900">
                  <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                    Offline Mode Active
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Cached app files and local storage keep Home Management Hub working without internet.
                    {unsyncedChanges > 0 ? (
                      <>
                        {' '}
                        <strong className="font-semibold text-amber-900 dark:text-amber-300">
                          {unsyncedChanges} unsynced{' '}
                          {unsyncedChanges === 1 ? 'change' : 'changes'}
                        </strong>{' '}
                        saved locally on this device.
                      </>
                    ) : (
                      ' Any edits made while offline are saved locally and marked unsynced until connection returns.'
                    )}
                  </p>
                  {lastModifiedOfflineAt && (
                    <p className="mt-2 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      Last offline save: {new Date(lastModifiedOfflineAt).toLocaleTimeString()}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {isOnline && (
            <div ref={syncRef} className="relative">
              <button
                type="button"
                onClick={() => setSyncPopoverOpen((v) => !v)}
                aria-expanded={syncPopoverOpen}
                title={`Last synced across family devices: ${formatExactSyncTimestamp(latestSyncIso)}`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  justSyncedCount > 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-500 dark:hover:bg-slate-700'
                }`}
              >
                {justSyncedCount > 0 ? (
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw
                    className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="hidden md:inline">
                  {justSyncedCount > 0
                    ? `Synced ${justSyncedCount} change${justSyncedCount === 1 ? '' : 's'}`
                    : 'Synced'}
                </span>
                <span className="font-mono tabular-nums text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {formatRelativeSyncTime(latestSyncIso)}
                </span>
              </button>

              {syncPopoverOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/80">
                    <div>
                      <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                        Family Devices Sync Status
                      </p>
                      <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        Last household sync: {formatExactSyncTimestamp(latestSyncIso)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSyncNow()}
                      className="inline-flex items-center gap-1 rounded-md bg-teal-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>Sync Now</span>
                    </button>
                  </div>

                  <div className="border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
                    <label
                      htmlFor="topbar-device-name"
                      className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                    >
                      This Device Name
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        id="topbar-device-name"
                        type="text"
                        value={deviceNameDraft}
                        onChange={(e) => setDeviceNameDraft(e.target.value)}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateDeviceName(deviceNameDraft)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 shrink-0"
                      >
                        Rename
                      </button>
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {deviceSyncs.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        No family devices registered yet.
                      </p>
                    ) : (
                      deviceSyncs.map((dev) => {
                        const isSelf = dev.deviceId === currentDeviceId;
                        return (
                          <div
                            key={dev.deviceId}
                            className={`flex items-start justify-between gap-3 px-4 py-2.5 ${
                              isSelf ? 'bg-teal-50/40 dark:bg-teal-950/30' : ''
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <Laptop
                                className="mt-0.5 h-3.5 w-3.5 text-teal-800 dark:text-teal-400 shrink-0"
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {dev.deviceName}
                                  {isSelf && (
                                    <span className="ml-1.5 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900 dark:bg-teal-900/60 dark:text-teal-200">
                                      This device
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {dev.memberName} · {dev.platform}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  dev.status === 'Synced'
                                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                }`}
                              >
                                {dev.status}
                              </span>
                              <p className="mt-0.5 font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                                {formatRelativeSyncTime(dev.lastSyncedAt)}
                              </p>
                              <p className="font-mono tabular-nums text-[10px] text-slate-400 dark:text-slate-500">
                                {formatExactSyncTimestamp(dev.lastSyncedAt)}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleColorMode}
            aria-label={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="group relative inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-500 dark:hover:bg-slate-700 shadow-2xs transition-all duration-300 hover:scale-[1.02] whitespace-nowrap overflow-hidden"
          >
            <span className="relative flex h-4 w-4 items-center justify-center">
              <Sun
                className={`absolute h-4 w-4 text-amber-500 transition-all duration-500 ease-out transform ${
                  colorMode === 'dark'
                    ? 'rotate-90 scale-0 opacity-0'
                    : 'rotate-0 scale-100 opacity-100'
                }`}
                aria-hidden="true"
              />
              <Moon
                className={`absolute h-4 w-4 text-indigo-400 transition-all duration-500 ease-out transform ${
                  colorMode === 'dark'
                    ? 'rotate-0 scale-100 opacity-100'
                    : '-rotate-90 scale-0 opacity-0'
                }`}
                aria-hidden="true"
              />
            </span>
            <span className="hidden sm:inline transition-colors duration-300">
              {colorMode === 'dark' ? 'Light' : 'Dark'}
            </span>
          </button>

          {activeMember && (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-2.5 dark:border-slate-700">
              {/* Member Notifications Bell */}
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-expanded={notifOpen}
                  aria-label={`Notifications (${unreadNotifications.length} unread)`}
                  title={
                    memberPrefs.enabled
                      ? `Notifications active (${unreadNotifications.length} unread)`
                      : 'Notifications muted in Settings'
                  }
                  className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:border-teal-700 hover:bg-teal-50 hover:text-teal-900 dark:border-slate-700 dark:text-slate-200 dark:hover:border-teal-500 dark:hover:bg-slate-800 dark:hover:text-teal-300 transition-colors"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadNotifications.length > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-teal-900 px-1 text-[10px] leading-none font-mono tabular-nums font-bold text-white shadow-xs dark:bg-teal-600">
                      {unreadNotifications.length > 99 ? '99+' : unreadNotifications.length}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden dark:border-slate-700 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/80">
                      <div>
                        <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                          Notifications for {activeMember.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {memberPrefs.enabled
                            ? `${unreadNotifications.length} unread · Alerts active`
                            : 'Alerts paused · Re-enable in Settings'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {unreadNotifications.length > 0 && (
                          <button
                            type="button"
                            onClick={onMarkAllNotificationsRead}
                            title="Mark all as read"
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-slate-700"
                          >
                            <CheckCheck className="h-3 w-3" aria-hidden="true" />
                            <span>Mark read</span>
                          </button>
                        )}
                        {memberNotifications.some((n) =>
                          n.readByMemberIds.includes(activeMember.id)
                        ) && (
                          <button
                            type="button"
                            onClick={onClearReadNotifications}
                            title="Clear read notifications"
                            className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {browserNotificationPermission === 'default' && (
                      <div className="flex items-center justify-between gap-2 border-b border-teal-100 bg-teal-50/60 px-4 py-2.5 text-[11px] dark:border-teal-900 dark:bg-teal-950/50">
                        <span className="text-teal-950 font-medium dark:text-teal-200">
                          Enable device pop-up alerts for {activeMember.name}?
                        </span>
                        <button
                          type="button"
                          onClick={onEnableBrowserNotifications}
                          className="rounded bg-teal-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
                        >
                          Enable
                        </button>
                      </div>
                    )}

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {memberNotifications.length === 0 ? (
                        <div className="px-4 py-8 text-center">
                          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            No notifications right now
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                            Updates on bills, requests, meals, tasks, calendar events, and mailbox
                            messages appear here automatically.
                          </p>
                        </div>
                      ) : (
                        memberNotifications.slice(0, 25).map((n) => {
                          const isUnread = !n.readByMemberIds.includes(activeMember.id);
                          const meta = NOTIFICATION_CATEGORY_META[n.category];
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                onMarkNotificationRead(n.id);
                                onSelectTab(n.targetTab);
                                setNotifOpen(false);
                              }}
                              className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-start gap-2.5 ${
                                isUnread
                                  ? 'bg-teal-50/35 dark:bg-teal-950/35'
                                  : 'bg-white dark:bg-slate-900'
                              }`}
                            >
                              <span className="text-sm shrink-0 mt-0.5" aria-hidden="true">
                                {meta.emoji}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p
                                    className={`text-xs truncate ${
                                      isUnread
                                        ? 'font-bold text-slate-900 dark:text-slate-100'
                                        : 'font-medium text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    {n.title}
                                  </p>
                                  <span className="font-mono tabular-nums text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                                    {formatRelativeNotificationTime(n.createdAt)}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                                  {n.message}
                                </p>
                              </div>
                              {isUnread && (
                                <span
                                  className="mt-1.5 h-2 w-2 rounded-full bg-teal-700 dark:bg-teal-400 shrink-0"
                                  aria-label="Unread"
                                />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-right dark:border-slate-800 dark:bg-slate-800/70">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onSelectTab('settings');
                        }}
                        className="text-[11px] font-semibold text-teal-900 hover:underline dark:text-teal-300"
                      >
                        Notification Settings →
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectTab('settings')}
                title="Open profile & settings"
                className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                <MemberAvatar member={activeMember} size="xs" />
                <span className="hidden sm:inline truncate max-w-[120px]">
                  {activeMember.name}
                </span>
                <Settings className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 sm:hidden" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-800 dark:hover:bg-red-950/60 dark:hover:text-red-300 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
