import {
  BarChart3,
  BookOpen,
  BookOpenText,
  Calculator,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  HardDriveDownload,
  Home,
  LogOut,
  Mail,
  Moon,
  Palette,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sun,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AccentTheme, ActiveTab, ColorMode, FamilyMember } from '../types/hub';
import { isSystemAdminMember } from '../utils/auth';
import { MemberAvatar } from './MemberAvatar';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  accentTheme: AccentTheme;
  onChangeAccentTheme: (theme: AccentTheme) => void;
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  familyMembers: FamilyMember[];
  activeMember?: FamilyMember;
  activeMemberId: string;
  isTestEnvironment?: boolean;
  onLogout: () => void;
  badges: {
    unreadMessages: number;
    openRequests: number;
    pendingBills: number;
    openTasks: number;
    lowStock: number;
  };
}

interface NavItemConfig {
  id: ActiveTab;
  label: string;
  icon: typeof Home;
  iconColorClass: string;
  badgeCount?: number;
}

export const ACCENT_THEME_OPTIONS: {
  id: AccentTheme;
  label: string;
  swatchHex: string;
}[] = [
  { id: 'teal', label: 'Teal', swatchHex: '#134e4a' },
  { id: 'slate', label: 'Slate', swatchHex: '#0f172a' },
  { id: 'indigo', label: 'Indigo', swatchHex: '#312e81' },
  { id: 'emerald', label: 'Emerald', swatchHex: '#064e3b' },
  { id: 'rose', label: 'Rose', swatchHex: '#881337' },
];

export function SidebarNav({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  accentTheme,
  onChangeAccentTheme,
  colorMode,
  onChangeColorMode,
  familyMembers,
  activeMember: propActiveMember,
  activeMemberId,
  isTestEnvironment = false,
  onLogout,
  badges,
}: SidebarNavProps) {
  const activeMember =
    propActiveMember ??
    familyMembers.find((m) => m.id === activeMemberId) ??
    familyMembers.find((m) => m.isAdmin) ??
    familyMembers[0];

  const isSysAdmin = isSystemAdminMember(activeMember);

  const householdWorkspaceGroups: { title: string; items: NavItemConfig[] }[] = [
    ...(!isSysAdmin && activeMember?.isAdmin
      ? [
          {
            title: '🛡️ Administration',
            items: [
              {
                id: 'admin' as ActiveTab,
                label: 'Admin Dashboard',
                icon: ShieldCheck,
                iconColorClass: 'text-rose-600',
              },
            ],
          },
        ]
      : []),
    {
      title: '🏡 Workspace',
      items: [
        { id: 'overview', label: 'Main Dashboard', icon: Home, iconColorClass: 'text-amber-600' },
        { id: 'readings', label: 'Prayers & Readings', icon: BookOpenText, iconColorClass: 'text-amber-700' },
        { id: 'social', label: 'Family Social', icon: Sparkles, iconColorClass: 'text-pink-600' },
        ...(!isSysAdmin
          ? [
              {
                id: 'family' as ActiveTab,
                label: 'Family Directory',
                icon: Users,
                iconColorClass: 'text-indigo-600',
              },
              {
                id: 'mailbox' as ActiveTab,
                label: 'Personal Mailbox',
                icon: Mail,
                iconColorClass: 'text-sky-600',
                badgeCount: badges.unreadMessages,
              },
              {
                id: 'settings' as ActiveTab,
                label: 'Settings',
                icon: Settings,
                iconColorClass: 'text-teal-700',
              },
            ]
          : []),
      ],
    },
    {
      title: '🧺 Home Operations',
      items: [
        {
          id: 'requests',
          label: 'Household Requests',
          icon: ClipboardList,
          iconColorClass: 'text-violet-600',
          badgeCount: badges.openRequests,
        },
        {
          id: 'meals',
          label: 'Meal Planner',
          icon: UtensilsCrossed,
          iconColorClass: 'text-emerald-600',
        },
        {
          id: 'tasks',
          label: 'Task Management',
          icon: CheckSquare,
          iconColorClass: 'text-teal-700',
          badgeCount: badges.openTasks,
        },
        {
          id: 'calendar',
          label: 'Family Calendar',
          icon: CalendarDays,
          iconColorClass: 'text-rose-600',
        },
        {
          id: 'inventory',
          label: 'Shopping & Inventory',
          icon: ShoppingBasket,
          iconColorClass: 'text-cyan-600',
          badgeCount: badges.lowStock,
        },
        {
          id: 'bills',
          label: 'Bills & Utilities',
          icon: Receipt,
          iconColorClass: 'text-blue-600',
          badgeCount: badges.pendingBills,
        },
      ],
    },
    ...(!isSysAdmin && activeMember?.isAdmin
      ? [
          {
            title: '💳 Finances & Publishing',
            items: [
              {
                id: 'analytics' as ActiveTab,
                label: 'Spending Analytics',
                icon: BarChart3,
                iconColorClass: 'text-fuchsia-600',
              },
              {
                id: 'ledger' as ActiveTab,
                label: 'Ledger Accounts',
                icon: BookOpen,
                iconColorClass: 'text-indigo-700',
              },
              {
                id: 'calculator' as ActiveTab,
                label: 'Calculator',
                icon: Calculator,
                iconColorClass: 'text-emerald-600',
              },
              {
                id: 'backup' as ActiveTab,
                label: 'Backup & Deploy',
                icon: HardDriveDownload,
                iconColorClass: 'text-slate-600',
              },
            ],
          },
        ]
      : []),
  ];

  const sysAdminCoreGroups: { title: string; items: NavItemConfig[] }[] = [
    {
      title: '🛡️ System Administration',
      items: [
        {
          id: 'admin',
          label: 'System Admin Dashboard',
          icon: ShieldCheck,
          iconColorClass: 'text-rose-600',
        },
        {
          id: 'family',
          label: 'Household Directory',
          icon: Users,
          iconColorClass: 'text-indigo-600',
        },
        {
          id: 'mailbox',
          label: 'Personal Mailbox',
          icon: Mail,
          iconColorClass: 'text-sky-600',
          badgeCount: badges.unreadMessages,
        },
      ],
    },
    {
      title: '⚙️ Platform & Account',
      items: [
        {
          id: 'backup',
          label: 'Backup & Deploy',
          icon: HardDriveDownload,
          iconColorClass: 'text-slate-600',
        },
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
          iconColorClass: 'text-teal-700',
        },
      ],
    },
  ];

  const groups: { title: string; items: NavItemConfig[] }[] = isSysAdmin
    ? isTestEnvironment
      ? [...sysAdminCoreGroups, ...householdWorkspaceGroups]
      : sysAdminCoreGroups
    : householdWorkspaceGroups;

  const handleSelect = (tab: ActiveTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-gradient-to-b from-white via-white to-teal-50/40 border-r border-slate-200 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 dark:border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-teal-50/80 via-white to-sky-50/60 px-5 py-4 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
        <button
          type="button"
          onClick={() => handleSelect(isSysAdmin ? 'admin' : 'overview')}
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-800 rounded"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-teal-900 text-xs font-bold text-white shadow-xs">
            HM
          </span>
          <span>Home Management Hub</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 lg:hidden"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Workspace sections" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="px-3 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              {group.title}
            </p>
            <div className="mt-1.5 space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-teal-900 text-white font-semibold shadow-xs'
                        : 'text-slate-700 hover:bg-teal-50/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-white' : item.iconColorClass
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span
                        className={`font-mono tabular-nums text-[11px] shrink-0 ${
                          isActive
                            ? 'text-teal-100'
                            : 'text-slate-500 dark:text-slate-400 font-semibold'
                        }`}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Signed-In Account, Light/Dark Switch & Accent Theme Picker */}
      <div className="border-t border-slate-200 px-4 py-3.5 bg-teal-50/35 space-y-4 dark:border-slate-800 dark:bg-slate-900/90">
        {activeMember && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <MemberAvatar member={activeMember} size="md" showOnlineStatus />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                  {activeMember.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {activeMember.accountLabel || activeMember.role}
                  {activeMember.isAdmin
                    ? isSysAdmin
                      ? ' · System Admin'
                      : ' · Household Admin'
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSelect('settings')}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-teal-800 hover:text-teal-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-500 dark:hover:text-teal-300 transition-colors"
              >
                <Settings className="h-3 w-3" aria-hidden="true" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onLogout();
                }}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/60 dark:hover:text-red-300 transition-colors"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}

        <div className="border-t border-slate-200/80 pt-3 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Display Mode
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => onChangeColorMode('light')}
                aria-pressed={colorMode === 'light'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  colorMode === 'light'
                    ? 'bg-teal-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Sun className="h-3 w-3" aria-hidden="true" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeColorMode('dark')}
                aria-pressed={colorMode === 'dark'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  colorMode === 'dark'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Moon className="h-3 w-3" aria-hidden="true" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <Palette className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>Accent Theme</span>
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
                {accentTheme}
              </span>
            </div>
            <div
              role="group"
              aria-label="Choose accent color theme"
              className="mt-2 flex flex-wrap items-center gap-1.5"
            >
              {ACCENT_THEME_OPTIONS.map((option) => {
                const isSelected = accentTheme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`Set ${option.label} accent theme`}
                    onClick={() => onChangeAccentTheme(option.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border-slate-900 bg-white text-slate-950 shadow-xs dark:border-teal-400 dark:bg-slate-800 dark:text-slate-100'
                        : 'border-slate-200 bg-white/80 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: option.swatchHex }}
                      aria-hidden="true"
                    />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <PWAInstallButton compact />
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{navContent}</aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-68 max-w-[85vw] h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
