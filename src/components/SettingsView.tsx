import {
  Bell,
  Camera,
  CheckCircle2,
  HardDriveDownload,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  Moon,
  Palette,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  UserCog,
  Users,
  Fingerprint,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { composeFullName, splitMemberNameParts } from '../data/householdCatalog';
import {
  AccentTheme,
  ActiveTab,
  ColorMode,
  CurrencyCode,
  DeviceSyncRecord,
  FamilyMember,
  HubPreferences,
  HubState,
  MemberNotificationPrefs,
  NotificationCategory,
} from '../types/hub';
import { isRegisteredEmail, isSystemAdminMember, isValidPinFormat } from '../utils/auth';
import {
  formatExactSyncTimestamp,
  formatRelativeSyncTime,
} from '../utils/deviceSync';
import {
  getEffectiveNotificationPrefs,
  NOTIFICATION_CATEGORY_META,
} from '../utils/notifications';
import { readFileAsMemberPhoto } from '../utils/storage';
import { hasRegisteredPasskey, registerPasskeyCredential } from '../utils/webauthn';
import { BackupPublishView } from './BackupPublishView';
import { MemberAvatar } from './MemberAvatar';
import { PWAInstallButton } from './PWAInstallButton';
import { ACCENT_THEME_OPTIONS } from './SidebarNav';

interface SettingsViewProps {
  activeMember: FamilyMember;
  members: FamilyMember[];
  preferences: HubPreferences;
  browserNotificationPermission: NotificationPermission | 'unsupported';
  onUpdateOwnProfile: (
    patch: Partial<
      Pick<
        FamilyMember,
        'name' | 'firstName' | 'middleName' | 'surname' | 'email' | 'phone' | 'birthday' | 'dietaryNotes' | 'photoUrl'
      >
    >
  ) => void;
  onUpdateOwnPin: (
    currentPin: string,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateOwnNotificationPrefs: (prefs: MemberNotificationPrefs) => void;
  onActivateNotificationsForAllMembers: () => void;
  onEnableBrowserNotifications: () => Promise<NotificationPermission | 'unsupported'>;
  onSendTestNotification: () => void;
  onUpdatePreferences: (
    currency: CurrencyCode,
    householdName: string,
    accentTheme: AccentTheme,
    colorMode?: ColorMode,
    categoryAlertThresholds?: Record<string, number>
  ) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onUpdateSpendingCap: (cap: number) => void;
  onUpdateDefaultInventoryThreshold: (threshold: number) => void;
  deviceSyncs: DeviceSyncRecord[];
  currentDeviceId: string;
  lastSyncedAt: string | null;
  onSyncNow: () => void;
  onOpenTab: (tab: ActiveTab) => void;
  onLogout: () => void;
  activeSection?: 'general' | 'budget-alerts' | 'backup';
  onChangeSection?: (section: 'general' | 'budget-alerts' | 'backup') => void;
  backupProps?: {
    state: HubState;
    isSysAdmin?: boolean;
    isTestEnvironment?: boolean;
    onToggleTestEnvironment?: (enabled: boolean) => void;
    onImportState: (next: HubState) => void;
  };
}

export function SettingsView({
  activeMember,
  members,
  preferences,
  browserNotificationPermission,
  onUpdateOwnProfile,
  onUpdateOwnPin,
  onUpdateOwnNotificationPrefs,
  onActivateNotificationsForAllMembers,
  onEnableBrowserNotifications,
  onSendTestNotification,
  onUpdatePreferences,
  onChangeColorMode,
  onUpdateSpendingCap,
  onUpdateDefaultInventoryThreshold,
  deviceSyncs,
  currentDeviceId,
  lastSyncedAt,
  onSyncNow,
  onOpenTab,
  onLogout,
  activeSection,
  onChangeSection,
  backupProps,
}: SettingsViewProps) {
  const isSysAdmin = isSystemAdminMember(activeMember);
  const canAccessBackup = Boolean(backupProps && (Boolean(activeMember?.isAdmin) || isSysAdmin));

  // Profile & Photo
  const initialNameParts = splitMemberNameParts(activeMember);
  const [firstName, setFirstName] = useState(initialNameParts.firstName);
  const [middleName, setMiddleName] = useState(initialNameParts.middleName);
  const [surname, setSurname] = useState(initialNameParts.surname);
  const [email, setEmail] = useState(activeMember.email === '—' ? '' : activeMember.email);
  const [phone, setPhone] = useState(
    !activeMember.phone || activeMember.phone === '—' ? '' : activeMember.phone
  );
  const [birthday, setBirthday] = useState(activeMember.birthday ?? '');
  const [dietaryNotes, setDietaryNotes] = useState(activeMember.dietaryNotes ?? '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // PIN Security
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  // Biometric / Passkey state
  const [passkeyActive, setPasskeyActive] = useState(() => hasRegisteredPasskey(activeMember.id));
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  const handleRegisterPasskey = async () => {
    setPasskeyError(null);
    setPasskeyNotice(null);
    setPasskeyBusy(true);
    try {
      const res = await registerPasskeyCredential(
        activeMember.id,
        activeMember.name,
        preferences.householdName,
        preferences.householdId
      );
      if (!res.success) {
        setPasskeyError(res.error ?? 'Failed to register biometric passkey.');
        return;
      }
      setPasskeyActive(true);
      setPasskeyNotice('Biometric Passkey / Face ID successfully registered and activated for this device.');
      setTimeout(() => setPasskeyNotice(null), 4000);
    } catch (err: any) {
      setPasskeyError(err?.message ?? 'Failed to register biometric passkey.');
    } finally {
      setPasskeyBusy(false);
    }
  };

  // Household & Appearance
  const [householdName, setHouseholdName] = useState(preferences.householdName);
  const [currency, setCurrency] = useState<CurrencyCode>(preferences.currency);
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(preferences.accentTheme);
  const [spendingCap, setSpendingCap] = useState(String(preferences.monthlySpendingCap));
  const [defaultInvThreshold, setDefaultInvThreshold] = useState(
    String(preferences.defaultInventoryAlertThreshold ?? 2)
  );
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);

  // Settings sub-section navigation state (controlled or local fallback)
  const [localSubTab, setLocalSubTab] = useState<'general' | 'budget-alerts' | 'backup'>('general');
  const rawSection = activeSection ?? localSubTab;
  const settingsSubTab: 'general' | 'budget-alerts' | 'backup' =
    rawSection === 'backup' && !canAccessBackup
      ? 'general'
      : rawSection === 'budget-alerts' && isSysAdmin
      ? 'general'
      : rawSection;
  const setSettingsSubTab = (next: 'general' | 'budget-alerts' | 'backup') => {
    setLocalSubTab(next);
    onChangeSection?.(next);
  };
  const [categoryThresholds, setCategoryThresholds] = useState<Record<string, number>>(() => {
    return preferences.categoryAlertThresholds ?? {
      Kitchen: 80,
      Household: 80,
      'Bills & Utilities': 90,
      General: 80,
      Bathroom: 80,
      Bedroom: 80,
      'Living Room': 80,
      Personal: 80,
      School: 80,
    };
  });
  const [budgetAlertsNotice, setBudgetAlertsNotice] = useState<string | null>(null);

  const handleSaveBudgetAlerts = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePreferences(
      preferences.currency,
      preferences.householdName,
      preferences.accentTheme,
      preferences.colorMode,
      categoryThresholds
    );
    setBudgetAlertsNotice('Custom budget alert threshold percentages saved successfully. Real-time notifications active.');
    setTimeout(() => setBudgetAlertsNotice(null), 4000);
  };

  useEffect(() => {
    setPasskeyActive(hasRegisteredPasskey(activeMember.id));
  }, [activeMember.id]);

  useEffect(() => {
    const parts = splitMemberNameParts(activeMember);
    setFirstName(parts.firstName);
    setMiddleName(parts.middleName);
    setSurname(parts.surname);
    setEmail(activeMember.email === '—' ? '' : activeMember.email);
    setPhone(!activeMember.phone || activeMember.phone === '—' ? '' : activeMember.phone);
    setBirthday(activeMember.birthday ?? '');
    setDietaryNotes(activeMember.dietaryNotes ?? '');
  }, [activeMember]);

  useEffect(() => {
    setHouseholdName(preferences.householdName);
    setCurrency(preferences.currency);
    setAccentTheme(preferences.accentTheme);
    setSpendingCap(String(preferences.monthlySpendingCap));
    setDefaultInvThreshold(String(preferences.defaultInventoryAlertThreshold ?? 2));
    setCategoryThresholds({
      Kitchen: 80,
      Household: 80,
      'Bills & Utilities': 90,
      General: 80,
      Bathroom: 80,
      Bedroom: 80,
      'Living Room': 80,
      Personal: 80,
      School: 80,
      ...(preferences.categoryAlertThresholds ?? {}),
    });
  }, [preferences]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileError(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await readFileAsMemberPhoto(file);
      onUpdateOwnProfile({ photoUrl: dataUrl });
      setProfileNotice('Member photo updated.');
      window.setTimeout(() => setProfileNotice(null), 3000);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not update photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const composedName = composeFullName(firstName, middleName, surname);
    if (!firstName.trim() || !composedName) return;
    setProfileError(null);
    if (isSysAdmin) {
      onUpdateOwnProfile({
        name: composedName,
        firstName: firstName.trim(),
        middleName: middleName.trim() || undefined,
        surname: surname.trim() || undefined,
        email: email.trim() || '—',
      });
    } else {
      onUpdateOwnProfile({
        name: composedName,
        firstName: firstName.trim(),
        middleName: middleName.trim() || undefined,
        surname: surname.trim() || undefined,
        email: email.trim() || '—',
        phone: phone.trim() || undefined,
        birthday: birthday || undefined,
        dietaryNotes: dietaryNotes.trim() || undefined,
      });
    }
    setProfileNotice('Profile details saved.');
    window.setTimeout(() => setProfileNotice(null), 3000);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinNotice(null);

    if (!isValidPinFormat(newPin)) {
      setPinError('New PIN must be 4 to 6 numeric digits.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setPinError('New PIN and confirmation PIN do not match.');
      return;
    }

    setPinBusy(true);
    try {
      const res = await onUpdateOwnPin(currentPin.trim(), newPin.trim());
      if (!res.ok) {
        setPinError(res.error ?? 'Could not update PIN.');
        return;
      }
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinNotice('Your login PIN has been updated.');
      window.setTimeout(() => setPinNotice(null), 3500);
    } finally {
      setPinBusy(false);
    }
  };

  const handleSaveAppearance = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePreferences(
      currency,
      householdName.trim() || 'Basaliza Hub',
      accentTheme,
      currentColorMode,
      preferences.categoryAlertThresholds
    );
    const parsedCap = Math.max(0, Number(spendingCap) || 0);
    onUpdateSpendingCap(parsedCap);
    const parsedThreshold = Math.max(0, Number(defaultInvThreshold) || 0);
    onUpdateDefaultInventoryThreshold(parsedThreshold);
    setPrefsNotice('Household appearance, budget & inventory threshold settings saved.');
    window.setTimeout(() => setPrefsNotice(null), 3000);
  };

  // Notifications
  const [notifNotice, setNotifNotice] = useState<string | null>(null);
  const myNotifPrefs = getEffectiveNotificationPrefs(activeMember);
  const membersWithAlertsOn = members.filter(
    (m) => getEffectiveNotificationPrefs(m).enabled
  ).length;

  const activePinCount = members.filter((m) => Boolean(m.pinHash)).length;
  const pendingInviteCount = members.filter((m) => m.invitationStatus === 'Pending').length;
  const registeredEmailCount = members.filter((m) => isRegisteredEmail(m.email)).length;

  const currentColorMode: ColorMode = preferences.colorMode === 'dark' ? 'dark' : 'light';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {canAccessBackup
                ? 'Account Profile, Preferences, Budget Alerts & JSON Backup / Publishing'
                : 'Account Profile, Member Photo, Login PIN & Household Preferences'}
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {canAccessBackup ? '⚙️ Settings & Backup' : '⚙️ Settings'}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-red-300 hover:bg-red-50 hover:text-red-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>

      {(!isSysAdmin || canAccessBackup) && (
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={settingsSubTab === 'general'}
            onClick={() => setSettingsSubTab('general')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              settingsSubTab === 'general'
                ? 'bg-teal-900 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            ⚙️ General Settings &amp; Profile
          </button>
          {!isSysAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={settingsSubTab === 'budget-alerts'}
              onClick={() => setSettingsSubTab('budget-alerts')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                settingsSubTab === 'budget-alerts'
                  ? 'bg-teal-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              🎯 Budget Alerts Configuration
            </button>
          )}
          {canAccessBackup && (
            <button
              type="button"
              role="tab"
              aria-selected={settingsSubTab === 'backup'}
              onClick={() => setSettingsSubTab('backup')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                settingsSubTab === 'backup'
                  ? 'bg-teal-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Backup, Export &amp; Publishing</span>
            </button>
          )}
        </div>
      )}

      {!isSysAdmin && settingsSubTab === 'budget-alerts' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 max-w-3xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                🎯 Real-Time Budget Alerts Configuration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure custom percentage threshold limits for each expense category. When household spending reaches or exceeds a threshold, automated browser notifications trigger instantly.
              </p>
            </div>
            {budgetAlertsNotice && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {budgetAlertsNotice}
              </span>
            )}
          </div>

          <form onSubmit={handleSaveBudgetAlerts} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {['Kitchen', 'Household', 'Bills & Utilities', 'General', 'Bathroom', 'Bedroom', 'Living Room', 'Personal', 'School'].map((cat) => (
                <div key={cat} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{cat}</span>
                    <span className="font-mono text-xs font-bold text-teal-800 dark:text-teal-300">
                      {categoryThresholds[cat] ?? 80}% Threshold
                    </span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="150"
                    step="5"
                    value={categoryThresholds[cat] ?? 80}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCategoryThresholds((prev) => ({ ...prev, [cat]: val }));
                    }}
                    className="w-full accent-teal-800 dark:accent-teal-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                    <span>10%</span>
                    <span>50%</span>
                    <span>100% (Cap)</span>
                    <span>150%</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-900 dark:bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800 transition-colors shadow-sm"
              >
                <span>Save Budget Alert Thresholds</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {canAccessBackup && settingsSubTab === 'backup' && backupProps && (
        <BackupPublishView
          embeddedInSettings
          state={backupProps.state}
          isSysAdmin={backupProps.isSysAdmin}
          isTestEnvironment={backupProps.isTestEnvironment}
          onToggleTestEnvironment={backupProps.onToggleTestEnvironment}
          onUpdatePreferences={onUpdatePreferences}
          onImportState={backupProps.onImportState}
        />
      )}

      {settingsSubTab === 'general' && (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Profile & Member Photo */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
                <UserCog className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isSysAdmin ? '🛡️ System Administrator Profile' : '🪪 My Profile & Member Photo'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isSysAdmin
                    ? 'System Administrator accounts store only Name, Role, and Email'
                    : 'Update your portrait, contact details, and birthday'}
                </p>
              </div>
            </div>
            {profileNotice && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {profileNotice}
              </span>
            )}
          </div>

          {profileError && (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200">
              {profileError}
            </p>
          )}

          {/* Member Photo Controls (hidden for System Administrator) */}
          {!isSysAdmin && (
            <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/60">
              <MemberAvatar member={activeMember} size="xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  {activeMember.name}
                  {activeMember.accountLabel ? ` · ${activeMember.accountLabel}` : ''}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeMember.role}
                  {activeMember.isAdmin ? ' · Admin' : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors">
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{photoBusy ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={photoBusy}
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                  {activeMember.photoUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdateOwnProfile({ photoUrl: undefined })}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-red-950/50 dark:hover:text-red-300 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="settings-first-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  First Name
                </label>
                <input
                  id="settings-first-name"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-middle-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Middle Name
                </label>
                <input
                  id="settings-middle-name"
                  type="text"
                  value={middleName}
                  onChange={(e) => setMiddleName(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-surname"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Surname
                </label>
                <input
                  id="settings-surname"
                  type="text"
                  value={surname}
                  onChange={(e) => setSurname(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isSysAdmin ? 'System Administrator Email / Login ID' : 'Login Email Address'}
              </label>
              <input
                id="settings-email"
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {isSysAdmin ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Account Role
                </label>
                <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                  System Administrator
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="settings-phone"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Login Phone Number
                  </label>
                  <input
                    id="settings-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 7XX XXX XXX"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-bday"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Birthday (Synced to Calendar)
                  </label>
                  <input
                    id="settings-bday"
                    type="date"
                    value={birthday}
                    onChange={(e) => setBirthday(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-diet"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Dietary / Care Notes
                  </label>
                  <input
                    id="settings-diet"
                    type="text"
                    value={dietaryNotes}
                    onChange={(e) => setDietaryNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2 pt-1">
              <button
                type="submit"
                className="rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                Save Profile Details
              </button>
            </div>
          </form>
        </section>

        {/* 2. Security & PIN Management */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  🔐 Login PIN &amp; Security
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage your 4–6 digit sign-in PIN and session access
                </p>
              </div>
            </div>
            {pinNotice && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {pinNotice}
              </span>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              {activeMember.mustChangePin ? (
                <span className="text-amber-800 dark:text-amber-300">
                  ⏳ Temporary Admin PIN active — update to a personal PIN below
                </span>
              ) : activeMember.pinHash ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Personal PIN Active
                </span>
              ) : (
                <span className="text-slate-600 dark:text-slate-300">No PIN set yet</span>
              )}
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              Invitation Status:{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {activeMember.invitationStatus ?? 'Active'}
              </span>{' '}
              · Login supported via registered email or phone number.
            </p>
          </div>

          {pinError && (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200">
              {pinError}
            </p>
          )}

          <form onSubmit={handlePinSubmit} className="mt-4 space-y-3.5">
            {activeMember.pinHash && (
              <div>
                <label
                  htmlFor="sec-cur-pin"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Current PIN
                </label>
                <input
                  id="sec-cur-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter current PIN"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sec-new-pin"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  New PIN (4–6 digits)
                </label>
                <input
                  id="sec-new-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="4–6 numeric digits"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="sec-confirm-pin"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm New PIN
                </label>
                <input
                  id="sec-confirm-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Re-enter new PIN"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pinBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{pinBusy ? 'Updating PIN...' : 'Update My PIN'}</span>
            </button>
          </form>

          {activeMember.isAdmin && !isSysAdmin && (
            <div className="mt-6 space-y-3">
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between dark:border-teal-900 dark:bg-teal-950/40">
                <div>
                  <p className="text-xs font-bold text-teal-950 dark:text-teal-200">
                    👑 Admin Member Access Overview
                  </p>
                  <p className="mt-0.5 text-xs text-teal-900 dark:text-teal-300">
                    <span className="font-mono tabular-nums font-semibold">{activePinCount}</span> of{' '}
                    <span className="font-mono tabular-nums font-semibold">{members.length}</span>{' '}
                    members have active PINs ·{' '}
                    <span className="font-mono tabular-nums font-semibold">
                      {pendingInviteCount}
                    </span>{' '}
                    awaiting login details
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTab('family')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-900 hover:text-white dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200 dark:hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Manage Login Details &amp; PINs</span>
                </button>
              </div>

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 dark:border-indigo-900/70 dark:bg-indigo-950/35">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-indigo-800 dark:text-indigo-300" aria-hidden="true" />
                      <p className="text-xs font-bold text-indigo-950 dark:text-indigo-200">
                        🔑 Copy-and-Paste Login Credentials for Admin
                      </p>
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-teal-100 text-teal-900 dark:bg-teal-900/70 dark:text-teal-200">
                        Manual Copy &amp; Send
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-indigo-900/90 dark:text-indigo-300">
                      Generate a ready-to-copy message with login credentials for{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        {registeredEmailCount}
                      </span>{' '}
                      registered member{registeredEmailCount === 1 ? '' : 's'} in Family Directory
                      so Admin can copy, paste, and send it manually.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenTab('family')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 transition-colors"
                  >
                    <Users className="h-3 w-3" aria-hidden="true" />
                    <span>Open Family Directory to Copy Credentials</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Biometric Sign-In & Passkeys (Face ID / Touch ID) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-800 text-white shrink-0">
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                🧬 Biometric Sign-In &amp; Passkeys (Face ID / Touch ID)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Secure your account with hardware-backed biometrics for passwordless sign-in
              </p>
            </div>
          </div>
          {passkeyNotice && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {passkeyNotice}
            </span>
          )}
        </div>

        {passkeyError && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200">
            {passkeyError}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/60">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {passkeyActive
                ? '🟢 Biometric Passkey Active on this Device'
                : '⚪ Biometric Passkey Not Registered Yet'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {passkeyActive
                ? 'You can sign in instantly using Touch ID, Face ID, or Windows Hello on the login screen.'
                : 'Click below to register your device biometrics and enable one-touch sign-in.'}
            </p>
          </div>
          <button
            type="button"
            disabled={passkeyBusy}
            onClick={handleRegisterPasskey}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-900 dark:bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors shadow-sm whitespace-nowrap"
          >
            <Fingerprint className="h-4 w-4 text-teal-300" aria-hidden="true" />
            <span>{passkeyBusy ? 'Registering Passkey...' : passkeyActive ? 'Re-register Passkey 🔄' : 'Activate Face ID / Passkey ✨'}</span>
          </button>
        </div>
      </section>

      {/* 3. Household Appearance & Preferences */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
              <Palette className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                🎨 Appearance, Theme Mode, Currency &amp; Household Defaults
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between Light and Dark Mode, customize accent color, household name, currency, and spending cap
              </p>
            </div>
          </div>
          {prefsNotice && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {prefsNotice}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveAppearance} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {!isSysAdmin && (
            <>
              <div>
                <label
                  htmlFor="pref-hh-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Household Name
                </label>
                <input
                  id="pref-hh-name"
                  type="text"
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="pref-hh-curr"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Currency Format
                </label>
                <select
                  id="pref-hh-curr"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="UGX">UGX (Ugandan Shillings)</option>
                  <option value="USD">USD (US Dollars)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-hh-cap"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Monthly Spending Cap ({currency})
                </label>
                <input
                  id="pref-hh-cap"
                  type="number"
                  min="0"
                  step="any"
                  value={spendingCap}
                  onChange={(e) => setSpendingCap(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="pref-hh-inv-threshold"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Default Inventory Alert Threshold
                </label>
                <input
                  id="pref-hh-inv-threshold"
                  type="number"
                  min="0"
                  step="1"
                  value={defaultInvThreshold}
                  onChange={(e) => setDefaultInvThreshold(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </>
          )}

          <div className="sm:col-span-2 lg:col-span-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Theme Mode (Font &amp; Surface Contrast)
              </span>
              <div className="mt-2 inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeColorMode('light')}
                  aria-pressed={currentColorMode === 'light'}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    currentColorMode === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span>Light Mode</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeColorMode('dark')}
                  aria-pressed={currentColorMode === 'dark'}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    currentColorMode === 'dark'
                      ? 'bg-slate-950 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                  <span>Dark Mode</span>
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Accent Color Theme
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {ACCENT_THEME_OPTIONS.map((opt) => {
                  const selected = accentTheme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setAccentTheme(opt.id);
                        onUpdatePreferences(
                          currency,
                          householdName.trim() || 'Basaliza Hub',
                          opt.id,
                          currentColorMode
                        );
                      }}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-teal-400 dark:bg-teal-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: opt.swatchHex }}
                        aria-hidden="true"
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="submit"
              className="rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
            >
              Save Preferences
            </button>
            <PWAInstallButton />
          </div>
        </form>
      </section>

      {/* 4. Notifications & Alerts (Active for All Members) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-900 text-white shrink-0">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                🔔 Notifications &amp; Household Alerts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isSysAdmin ? (
                  'Manage alert preferences for your System Administrator session'
                ) : (
                  <>
                    <span className="font-mono tabular-nums font-semibold text-emerald-800 dark:text-emerald-300">
                      {membersWithAlertsOn} of {members.length}
                    </span>{' '}
                    family members have notifications active across household workflows
                  </>
                )}
              </p>
            </div>
          </div>

          {notifNotice && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {notifNotice}
            </span>
          )}
        </div>

        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={myNotifPrefs.enabled}
                  onChange={(e) => {
                    onUpdateOwnNotificationPrefs({
                      ...myNotifPrefs,
                      enabled: e.target.checked,
                    });
                    setNotifNotice(
                      e.target.checked
                        ? 'Notifications activated for your account.'
                        : 'Notifications paused for your account.'
                    );
                    window.setTimeout(() => setNotifNotice(null), 2500);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                />
                <span>Receive In-App &amp; Household Notifications ({activeMember.name})</span>
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400 pl-6">
                Device Push Status:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {browserNotificationPermission === 'granted'
                    ? 'Enabled on this browser'
                    : browserNotificationPermission === 'denied'
                    ? 'Blocked in browser site settings'
                    : browserNotificationPermission === 'unsupported'
                    ? 'In-app alerts only (browser unsupported)'
                    : 'Ready to enable'}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {browserNotificationPermission === 'default' && (
                <button
                  type="button"
                  onClick={async () => {
                    const perm = await onEnableBrowserNotifications();
                    setNotifNotice(
                      perm === 'granted'
                        ? 'Browser push notifications enabled.'
                        : 'In-app notifications remain active.'
                    );
                    window.setTimeout(() => setNotifNotice(null), 3000);
                  }}
                  className="rounded-lg bg-teal-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                >
                  Enable Device Push
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onSendTestNotification();
                  setNotifNotice('Test notification sent.');
                  window.setTimeout(() => setNotifNotice(null), 2500);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                Send Test Alert
              </button>

              {activeMember.isAdmin && !isSysAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onActivateNotificationsForAllMembers();
                    setNotifNotice('Notifications activated for all family members.');
                    window.setTimeout(() => setNotifNotice(null), 3000);
                  }}
                  className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  Activate for All Members
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(NOTIFICATION_CATEGORY_META) as NotificationCategory[]).map((cat) => {
              const meta = NOTIFICATION_CATEGORY_META[cat];
              const checked = myNotifPrefs.enabled && myNotifPrefs.categories[cat] !== false;
              return (
                <label
                  key={cat}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800 cursor-pointer hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    disabled={!myNotifPrefs.enabled}
                    checked={checked}
                    onChange={(e) =>
                      onUpdateOwnNotificationPrefs({
                        ...myNotifPrefs,
                        categories: {
                          ...myNotifPrefs.categories,
                          [cat]: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900"
                  />
                  <span>
                    {meta.emoji} {meta.label}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Family Devices Sync Status */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
              <Laptop className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                🔄 Family Devices &amp; Last Sync Timestamps
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest household sync:{' '}
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {formatExactSyncTimestamp(lastSyncedAt)}
                </span>{' '}
                ({formatRelativeSyncTime(lastSyncedAt)})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSyncNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sync Devices Now</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(isSysAdmin
            ? deviceSyncs.filter((dev) => dev.memberId === activeMember.id || dev.deviceId === currentDeviceId)
            : deviceSyncs
          ).map((dev) => {
            const isSelf = dev.deviceId === currentDeviceId;
            return (
              <div
                key={dev.deviceId}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${
                  isSelf
                    ? 'border-teal-200 bg-teal-50/40 dark:border-teal-900 dark:bg-teal-950/30'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {dev.deviceName}
                    {isSelf && (
                      <span className="ml-1.5 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900 dark:bg-teal-900/60 dark:text-teal-200">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {dev.memberName} · {dev.platform}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      dev.status === 'Synced'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    }`}
                  >
                    {dev.status}
                  </span>
                  <p className="mt-1 font-mono tabular-nums text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {formatRelativeSyncTime(dev.lastSyncedAt)}
                  </p>
                  <p className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                    {formatExactSyncTimestamp(dev.lastSyncedAt)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
        </>
      )}
    </div>
  );
}
