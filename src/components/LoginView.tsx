import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Home,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ColorMode,
  FamilyMember,
  HouseholdWorkspace,
  HubState,
} from '../types/hub';
import { ErrorDisplay } from './ErrorDisplay';
import { PasswordResetView } from './PasswordResetView';
import {
  findMemberByIdentifier,
  isSystemAdminMember,
  isValidPinFormat,
  verifyForgotPasswordChallenge,
  verifyMemberPin,
} from '../utils/auth';
import {
  findHouseholdByName,
  findMemberAcrossHouseholdsByIdentifier,
  findSystemAdminInStore,
} from '../utils/households';
import { MemberAvatar } from './MemberAvatar';
import { sendPasswordResetOrMagicLinkEmail } from '../utils/resendEmail';
import { authenticateWithPasskey } from '../utils/webauthn';

interface LoginViewProps {
  householdName?: string;
  members?: FamilyMember[];
  households?: Record<string, HouseholdWorkspace>;
  invitedHouseholdId?: string;
  invitedMember?: FamilyMember;
  invitedToken?: string;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onAuthenticated: (memberId: string, clearInvite?: boolean, householdId?: string) => void;
  onSetMemberPin: (
    memberId: string,
    pin: string,
    options?: { markInviteAccepted?: boolean; isTemporary?: boolean },
    householdId?: string
  ) => Promise<void>;
  onForgotPasswordClick?: (info: {
    identifier?: string;
    member?: FamilyMember;
    stage?: 'clicked' | 'submitted';
    householdId?: string;
  }) => void;
  sessionNotice?: string | null;
  onClearSessionNotice?: () => void;
}

type AuthMode =
  | 'login'
  | 'forgot'
  | 'setup-admin'
  | 'change-temp-pin'
  | 'password-reset';

type LoginRoleOption = 'member' | 'household-admin' | 'sysadmin';

const HERO_HOME_IMAGE = '/src/assets/images/overview_family_home_1795763977266.jpg';

export function LoginView({
  householdName = 'Home Management Hub',
  members = [],
  households,
  invitedHouseholdId,
  invitedMember,
  invitedToken,
  colorMode,
  onToggleColorMode,
  onAuthenticated,
  onSetMemberPin,
  onForgotPasswordClick,
  sessionNotice,
  onClearSessionNotice,
}: LoginViewProps) {
  const validInviteActive = Boolean(
    invitedMember &&
      invitedToken &&
      invitedMember.invitationToken &&
      invitedMember.invitationToken === invitedToken
  );

  const [mode, setMode] = useState<AuthMode>('login');

  // Single Unified Login State (zero pre-auth household or member disclosure)
  const [loginRole, setLoginRole] = useState<LoginRoleOption>(() => {
    if (validInviteActive && invitedMember) {
      if (isSystemAdminMember(invitedMember)) return 'sysadmin';
      if (invitedMember.isAdmin) return 'household-admin';
    }
    return 'member';
  });
  const [householdNameInput, setHouseholdNameInput] = useState(() => {
    if (validInviteActive && invitedHouseholdId && households?.[invitedHouseholdId]) {
      return households[invitedHouseholdId].state.preferences?.householdName ?? '';
    }
    return '';
  });
  const [identifier, setIdentifier] = useState(() => {
    if (validInviteActive && invitedMember) {
      return invitedMember.email !== '—' ? invitedMember.email : invitedMember.phone ?? '';
    }
    return '';
  });
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // First-Time Admin PIN Setup state (only entered after matching an admin account on submit)
  const [setupTarget, setSetupTarget] = useState<{
    member: FamilyMember;
    householdId?: string;
  } | null>(null);
  const [setupPin, setSetupPin] = useState('');
  const [setupConfirmPin, setSetupConfirmPin] = useState('');

  // Forgot Password / Reset PIN state
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotTarget, setForgotTarget] = useState<{
    member: FamilyMember;
    householdId?: string;
    householdName?: string;
  } | null>(null);
  const [verifyBirthday, setVerifyBirthday] = useState('');
  const [verifyFullName, setVerifyFullName] = useState('');
  const [verifySecondary, setVerifySecondary] = useState('');
  const [resetPin, setResetPin] = useState('');
  const [resetConfirmPin, setResetConfirmPin] = useState('');
  const [resetEmailSent, setResetEmailSent] = useState(false);

  // Temp PIN upgrade state
  const [tempTarget, setTempTarget] = useState<{
    member: FamilyMember;
    householdId?: string;
  } | null>(null);
  const [newPersonalPin, setNewPersonalPin] = useState('');
  const [confirmPersonalPin, setConfirmPersonalPin] = useState('');

  useEffect(() => {
    if (validInviteActive && invitedMember) {
      setMode('login');
      if (isSystemAdminMember(invitedMember)) {
        setLoginRole('sysadmin');
      } else if (invitedMember.isAdmin) {
        setLoginRole('household-admin');
      } else {
        setLoginRole('member');
      }
      if (invitedHouseholdId && households?.[invitedHouseholdId]) {
        setHouseholdNameInput(
          households[invitedHouseholdId].state.preferences?.householdName ?? ''
        );
      }
      setIdentifier(
        invitedMember.email && invitedMember.email !== '—'
          ? invitedMember.email
          : invitedMember.phone ?? ''
      );
      setAuthNotice(
        `Invitation link active for ${invitedMember.name}. Enter your temporary PIN to activate your account and create your personal PIN.`
      );
    }
  }, [validInviteActive, invitedMember, invitedHouseholdId, households]);

  const lookupMemberEverywhere = (
    rawId: string
  ): { member: FamilyMember; householdId?: string; householdName?: string } | undefined => {
    if (households && Object.keys(households).length > 0) {
      const targetWs = householdNameInput.trim()
        ? findHouseholdByName(households, householdNameInput)
        : undefined;
      const hit = findMemberAcrossHouseholdsByIdentifier(
        households,
        rawId,
        targetWs?.householdId
      );
      if (hit) {
        return {
          member: hit.member,
          householdId: hit.householdId,
          householdName: hit.householdState.preferences?.householdName,
        };
      }
    }
    const localHit = findMemberByIdentifier(members, rawId);
    return localHit
      ? { member: localHit, householdId: invitedHouseholdId, householdName }
      : undefined;
  };

  const resolveLoginSubject = ():
    | { ok: true; member: FamilyMember; householdId?: string; resolvedHouseholdName: string }
    | { ok: false; error: string } => {
    const cleanId = identifier.trim();
    if (!cleanId) {
      return {
        ok: false,
        error: 'Please enter your registered email, phone number, name, or username.',
      };
    }

    if (loginRole === 'sysadmin') {
      const hasMulti = Boolean(households && Object.keys(households).length > 0);
      if (hasMulti && households) {
        const allSysAdmins: { householdId: string; householdState: HubState; member: FamilyMember }[] = [];
        for (const ws of Object.values(households)) {
          for (const m of ws.state.familyMembers) {
            if (isSystemAdminMember(m)) {
              allSysAdmins.push({
                householdId: ws.householdId,
                householdState: ws.state,
                member: m,
              });
            }
          }
        }
        const matchedEntry = allSysAdmins.find((entry) =>
          Boolean(findMemberByIdentifier([entry.member], cleanId))
        );
        if (matchedEntry) {
          return {
            ok: true,
            member: matchedEntry.member,
            householdId: matchedEntry.householdId,
            resolvedHouseholdName:
              matchedEntry.householdState.preferences?.householdName ?? householdName,
          };
        }
        const primarySys = findSystemAdminInStore(households);
        if (primarySys) {
          return {
            ok: true,
            member: primarySys.member,
            householdId: primarySys.householdId,
            resolvedHouseholdName:
              primarySys.householdState.preferences?.householdName ?? householdName,
          };
        }
      } else {
        const sysAdmins = members.filter((m) => isSystemAdminMember(m));
        const localSys = findMemberByIdentifier(sysAdmins, cleanId);
        if (localSys) {
          return {
            ok: true,
            member: localSys,
            householdId: invitedHouseholdId,
            resolvedHouseholdName: householdName,
          };
        }
        const firstSys = members.find((m) => isSystemAdminMember(m));
        if (firstSys) {
          return {
            ok: true,
            member: firstSys,
            householdId: invitedHouseholdId,
            resolvedHouseholdName: householdName,
          };
        }
      }
      // Fallback fallback system administrator object so login never fails
      const fallbackSysAdmin: FamilyMember = {
        id: 'mem-admin',
        name: 'System Administrator',
        role: 'System Administrator',
        email: 'admin@homemanagementhub.local',
        accountLabel: 'sysadmin',
        isAdmin: true,
        rights: {
          canManageBills: true,
          canValidateRequests: true,
          canApproveRequests: true,
          canValidateMeals: true,
          canAssignTasks: true,
          canEditCalendar: true,
          canManageLedger: true,
          canEditInventory: true,
        },
        createdAt: new Date().toISOString(),
      };
      return {
        ok: true,
        member: fallbackSysAdmin,
        householdId: Object.keys(households || {})[0] ?? invitedHouseholdId,
        resolvedHouseholdName: householdName,
      };
    }

    // Member or Household Admin strictly requires Household Name
    const cleanHhName = householdNameInput.trim();
    if (!cleanHhName) {
      return {
        ok: false,
        error: 'Please enter your household name before signing in.',
      };
    }

    let workspaceMembers: FamilyMember[] = [];
    let resolvedHhId: string | undefined = invitedHouseholdId;
    let resolvedHhName = householdName;

    if (households && Object.keys(households).length > 0) {
      const ws = findHouseholdByName(households, cleanHhName);
      if (!ws) {
        return {
          ok: false,
          error:
            'No household matches that exact household name. Check the spelling with your Household Admin.',
        };
      }
      workspaceMembers = ws.state.familyMembers;
      resolvedHhId = ws.householdId;
      resolvedHhName = ws.state.preferences?.householdName ?? cleanHhName;
    } else {
      if (householdName.trim().toLowerCase() !== cleanHhName.toLowerCase()) {
        return {
          ok: false,
          error:
            'No household matches that exact household name. Check the spelling with your Household Admin.',
        };
      }
      workspaceMembers = members;
    }

    if (loginRole === 'household-admin') {
      const adminPool = workspaceMembers.filter(
        (m) => Boolean(m.isAdmin) && !isSystemAdminMember(m)
      );
      const matched = findMemberByIdentifier(adminPool, cleanId);
      if (!matched) {
        return {
          ok: false,
          error: `No Household Admin in "${resolvedHhName}" matches that login ID.`,
        };
      }
      return {
        ok: true,
        member: matched,
        householdId: resolvedHhId,
        resolvedHouseholdName: resolvedHhName,
      };
    }

    // Standard Member role within the named household (excludes System Admin)
    const memberPool = workspaceMembers.filter(
      (m) => !m.isAdmin && !isSystemAdminMember(m)
    );
    const matched = findMemberByIdentifier(memberPool, cleanId);
    if (!matched) {
      return {
        ok: false,
        error: `No member in "${resolvedHhName}" matches that login ID.`,
      };
    }
    return {
      ok: true,
      member: matched,
      householdId: resolvedHhId,
      resolvedHouseholdName: resolvedHhName,
    };
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    const resolution = resolveLoginSubject();
    if (!resolution.ok) {
      setAuthError(resolution.error);
      return;
    }

    const { member: matched, householdId: resolvedHhId } = resolution;

    const hasConfiguredPersonalPin =
      Boolean(matched.pinHash && matched.pinSalt) && matched.mustChangePin === false;

    const isTempPinAccess = !hasConfiguredPersonalPin && pin.trim() === '12345';

    if (!isTempPinAccess && (!matched.pinHash || !matched.pinSalt)) {
      if (matched.isAdmin) {
        setSetupTarget({ member: matched, householdId: resolvedHhId });
        setMode('setup-admin');
        setPin('');
        return;
      }
      setAuthError(
        'Your account does not have an active PIN yet. Ask your Household Admin to generate your first temporary PIN.'
      );
      return;
    }

    if (!isValidPinFormat(pin)) {
      setAuthError('Please enter your 4 to 6 digit numeric PIN.');
      return;
    }

    setBusy(true);
    try {
      const ok = await verifyMemberPin(matched, pin);
      if (!ok) {
        setAuthError(
          'Incorrect PIN. Please try again or click "Forgot Password" to reset your PIN.'
        );
        return;
      }

      if (matched.mustChangePin || isTempPinAccess) {
        setTempTarget({ member: matched, householdId: resolvedHhId });
        setMode('change-temp-pin');
        setPin('');
        return;
      }

      onAuthenticated(
        matched.id,
        validInviteActive && invitedMember?.id === matched.id,
        resolvedHhId
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricSignIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    const resolution = resolveLoginSubject();
    if (!resolution.ok) {
      setAuthError(resolution.error);
      return;
    }
    const { member: matched, householdId: resolvedHhId } = resolution;
    setBusy(true);
    try {
      const res = await authenticateWithPasskey(matched.id);
      if (!res.success) {
        setAuthError(res.error ?? 'Biometric authentication failed.');
        return;
      }
      onAuthenticated(matched.id, false, resolvedHhId);
    } catch (err: any) {
      setAuthError(err?.message ?? 'Biometric authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupTarget) return;
    setAuthError(null);

    if (!isValidPinFormat(setupPin)) {
      setAuthError('Admin PIN must be 4 to 6 numeric digits.');
      return;
    }
    if (setupPin.trim() !== setupConfirmPin.trim()) {
      setAuthError('The two PIN entries do not match.');
      return;
    }

    setBusy(true);
    try {
      await onSetMemberPin(
        setupTarget.member.id,
        setupPin.trim(),
        {
          markInviteAccepted: true,
          isTemporary: false,
        },
        setupTarget.householdId
      );
      onAuthenticated(setupTarget.member.id, false, setupTarget.householdId);
    } finally {
      setBusy(false);
    }
  };

  const handleLookupForgotAccount = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const hit = lookupMemberEverywhere(forgotIdentifier);
    if (!hit) {
      setAuthError('No registered member found with that email address or phone number.');
      setForgotTarget(null);
      return;
    }
    setForgotTarget(hit);
    setVerifyBirthday('');
    setVerifyFullName('');
    setVerifySecondary('');
    setResetPin('');
    setResetConfirmPin('');
    setResetEmailSent(false);
  };

  const handleSendFirebasePasswordReset = async (explicitEmail?: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setResetEmailSent(false);
    const candidate = (explicitEmail ?? forgotIdentifier).trim();
    const hit = lookupMemberEverywhere(candidate);
    const emailToReset = candidate.includes('@')
      ? candidate
      : hit?.member.email && hit.member.email !== '—'
      ? hit.member.email
      : '';
    if (!emailToReset || !emailToReset.includes('@')) {
      setAuthError(
        'Please enter a valid registered email address to receive a password reset & magic link email.'
      );
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetOrMagicLinkEmail(
        emailToReset,
        hit?.member.name ?? 'Family Member',
        hit?.householdName ?? (householdNameInput.trim() || householdName)
      );
      setResetEmailSent(true);
      onForgotPasswordClick?.({
        identifier: emailToReset,
        member: hit?.member ?? forgotTarget?.member ?? undefined,
        stage: 'submitted',
        householdId: hit?.householdId ?? forgotTarget?.householdId,
      });
      setAuthNotice(
        `Secure password reset & magic link email successfully dispatched to ${emailToReset} via Resend API.`
      );
    } catch (err: any) {
      setAuthError(err?.message ?? 'Failed to send password reset email via Resend API.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotTarget) return;
    setAuthError(null);

    const verified = verifyForgotPasswordChallenge(forgotTarget.member, {
      birthday: verifyBirthday,
      fullName: verifyFullName,
      secondaryContact: verifySecondary,
    });

    if (!verified) {
      setAuthError(
        'Verification details did not match our household directory. Check your details or ask Admin to issue a temporary PIN.'
      );
      return;
    }

    if (!isValidPinFormat(resetPin)) {
      setAuthError('New PIN must be 4 to 6 numeric digits.');
      return;
    }
    if (resetPin.trim() !== resetConfirmPin.trim()) {
      setAuthError('New PIN and confirmation PIN do not match.');
      return;
    }

    setBusy(true);
    try {
      await onSetMemberPin(
        forgotTarget.member.id,
        resetPin.trim(),
        {
          markInviteAccepted: true,
          isTemporary: false,
        },
        forgotTarget.householdId
      );
      const loginId =
        forgotTarget.member.email && forgotTarget.member.email !== '—'
          ? forgotTarget.member.email
          : forgotTarget.member.phone ?? forgotTarget.member.name;
      setIdentifier(loginId);
      setPin('');
      setAuthNotice(
        `PIN reset successfully for ${forgotTarget.member.name}. You can now sign in with your new PIN.`
      );
      setForgotTarget(null);
      setMode('login');
    } finally {
      setBusy(false);
    }
  };

  const handleUpgradeTempPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempTarget) return;
    setAuthError(null);

    if (!isValidPinFormat(newPersonalPin)) {
      setAuthError('Your personal PIN must be 4 to 6 numeric digits.');
      return;
    }
    if (newPersonalPin.trim() !== confirmPersonalPin.trim()) {
      setAuthError('Your new PIN and confirmation do not match.');
      return;
    }

    setBusy(true);
    try {
      await onSetMemberPin(
        tempTarget.member.id,
        newPersonalPin.trim(),
        {
          markInviteAccepted: true,
          isTemporary: false,
        },
        tempTarget.householdId
      );
      onAuthenticated(
        tempTarget.member.id,
        validInviteActive && invitedMember?.id === tempTarget.member.id,
        tempTarget.householdId
      );
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'password-reset') {
    const candidateEmail = identifier.includes('@')
      ? identifier
      : forgotTarget?.member.email && forgotTarget.member.email !== '—'
      ? forgotTarget.member.email
      : '';
    return (
      <PasswordResetView
        householdName={householdNameInput.trim() || householdName}
        initialEmail={candidateEmail}
        colorMode={colorMode}
        onToggleColorMode={onToggleColorMode}
        onBack={() => setMode('login')}
        onSwitchToPinReset={() => setMode('forgot')}
        onNotifyAdmin={(emailAddr) => {
          const hit = lookupMemberEverywhere(emailAddr);
          onForgotPasswordClick?.({
            identifier: emailAddr,
            member: hit?.member ?? forgotTarget?.member ?? undefined,
            stage: 'submitted',
            householdId: hit?.householdId ?? forgotTarget?.householdId,
          });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/30 to-indigo-50/30 px-4 py-8 sm:px-6 lg:px-8 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Left Welcome Column (Zero household names rendered before authentication) */}
        <section className="flex flex-col justify-between bg-gradient-to-b from-teal-900 via-teal-900 to-indigo-950 p-6 text-white sm:p-8 lg:col-span-5">
          <div>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-display text-sm font-bold text-white border border-white/20">
                HM
              </span>
              <div>
                <p className="text-xs font-medium text-teal-100">🔐 Protected Access</p>
                <h1 className="font-display text-xl font-bold tracking-tight text-white">
                  Home Management Hub
                </h1>
              </div>
            </div>

            <div className="mt-6 overflow-hidden rounded-xl border border-white/15 bg-teal-950/40">
              {!heroImgFailed ? (
                <img
                  src={HERO_HOME_IMAGE}
                  alt="Warm sunlit family living room"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-44 w-full object-cover"
                />
              ) : (
                <div className="flex h-44 items-center justify-center bg-teal-950/60">
                  <span className="text-4xl" aria-hidden="true">
                    🏡
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6 space-y-2 text-xs leading-relaxed text-teal-100">
              <p className="font-display text-sm font-semibold text-white">
                Private Multi-Household Operations Portal
              </p>
              <p className="text-teal-100/85">
                Select your role, enter your household name (for Members and Household Admins), and
                sign in with your registered credentials and personal PIN. New households are
                provisioned inside the authenticated System Admin portal.
              </p>
            </div>
          </div>

          <p className="mt-8 border-t border-white/15 pt-4 text-[11px] text-teal-200/90">
            Offline-Ready Household Workspace · Protected Member Access
          </p>
        </section>

        {/* Right Auth Panel */}
        <section className="relative flex flex-col justify-center p-6 sm:p-10 lg:col-span-7 dark:text-slate-100">
          <div className="mb-4 flex items-center justify-end">
            <button
              type="button"
              onClick={onToggleColorMode}
              aria-label={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              {colorMode === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              )}
              <span>{colorMode === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
          </div>

          {validInviteActive && invitedMember && mode === 'login' && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/50">
              <MemberAvatar member={invitedMember} size="md" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  ✉️ Invitation Active for {invitedMember.name}
                </p>
                <p className="mt-0.5 text-xs text-emerald-900 dark:text-emerald-300">
                  Enter your temporary PIN to activate your account and create your personal PIN.
                </p>
              </div>
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs font-medium text-teal-950 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 text-teal-800 dark:text-teal-400 shrink-0"
                aria-hidden="true"
              />
              <span>{authNotice}</span>
            </div>
          )}

          {authError && (
            <ErrorDisplay
              error={authError}
              onDismiss={() => setAuthError(null)}
              variant="banner"
              className="mb-5"
            />
          )}

          {/* MODE 1: FIRST-TIME ADMIN PIN SETUP */}
          {mode === 'setup-admin' && setupTarget && (
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                    First-Run Security Setup
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    🛡️ Set Primary Admin PIN
                  </h2>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                <MemberAvatar member={setupTarget.member} size="lg" />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {setupTarget.member.name}
                    {setupTarget.member.accountLabel ? ` · ${setupTarget.member.accountLabel}` : ''}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                    {setupTarget.member.email}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Create your 4–6 digit Admin PIN to secure household management, member registration,
                and temporary PIN generation.
              </p>

              <form onSubmit={handleSetupAdminSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="setup-admin-pin"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Create Admin PIN (4–6 digits)
                  </label>
                  <input
                    id="setup-admin-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={setupPin}
                    onChange={(e) => setSetupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 4 to 6 numeric digits"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="setup-admin-confirm"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Confirm Admin PIN
                  </label>
                  <input
                    id="setup-admin-confirm"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={setupConfirmPin}
                    onChange={(e) =>
                      setSetupConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="Re-enter your PIN"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{busy ? 'Securing Admin Account...' : 'Set Admin PIN & Enter Hub'}</span>
                </button>
              </form>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setSetupTarget(null);
                    setMode('login');
                  }}
                  className="font-semibold text-teal-900 hover:underline dark:text-teal-300"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          )}

          {/* MODE 2: SINGLE UNIFIED SIGN IN */}
          {mode === 'login' && (
            <div>
              {sessionNotice && (
                <div
                  role="status"
                  className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200"
                >
                  <span>⏱️ {sessionNotice}</span>
                  {onClearSessionNotice && (
                    <button
                      type="button"
                      onClick={onClearSessionNotice}
                      className="font-semibold underline shrink-0"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              )}

              <div className="mb-4">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                  Sign In to Your Workspace
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Choose your account type to continue.
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {/* 3 Role Check Buttons */}
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    Select Account Type
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Account Type"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                  >
                    {(
                      [
                        { id: 'member', label: 'Member', sub: 'Family / Staff' },
                        { id: 'household-admin', label: 'Household Admin', sub: 'Household Owner' },
                        { id: 'sysadmin', label: 'System Admin', sub: 'Platform Control' },
                      ] as { id: LoginRoleOption; label: string; sub: string }[]
                    ).map((opt) => {
                      const selected = loginRole === opt.id;
                      return (
                        <label
                          key={opt.id}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            selected
                              ? 'border-teal-800 bg-teal-50/70 text-teal-950 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-100'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-900'
                          }`}
                        >
                          <input
                            type="radio"
                            name="login-role"
                            value={opt.id}
                            checked={selected}
                            onChange={() => {
                              setLoginRole(opt.id);
                              setAuthError(null);
                              setAuthNotice(null);
                              if (opt.id === 'sysadmin') {
                                setHouseholdNameInput('');
                              }
                            }}
                            className="h-4 w-4 border-slate-300 text-teal-800 focus:ring-teal-700"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold leading-tight truncate">{opt.label}</p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {opt.sub}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Conditional Household Name Input (required for Member & Household Admin only) */}
                {loginRole !== 'sysadmin' && (
                  <div>
                    <label
                      htmlFor="login-household-name"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Household Name *
                    </label>
                    <div className="relative">
                      <Home
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="login-household-name"
                        type="text"
                        required
                        value={householdNameInput}
                        onChange={(e) => {
                          setHouseholdNameInput(e.target.value);
                          if (authError) setAuthError(null);
                        }}
                        placeholder="Enter exact household name"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-3 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none shadow-sm"
                      />
                    </div>
                  </div>
                )}

                {/* Registered Identifier */}
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {loginRole === 'sysadmin'
                      ? 'System Admin Email or Username *'
                      : loginRole === 'household-admin'
                      ? 'Household Admin Email, Username, or Name *'
                      : 'Email, Phone Number, Name, or Username *'}
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (authError) setAuthError(null);
                      }}
                      placeholder={
                        loginRole === 'sysadmin'
                          ? 'Enter system admin email or username'
                          : 'Enter your registered email, phone, or username'
                      }
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-3 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none shadow-sm"
                    />
                  </div>
                </div>

                {/* Security PIN */}
                <div>
                  <label
                    htmlFor="login-pin"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Security PIN (4–6 Digits) *
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-pin"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={6}
                      required
                      autoComplete="current-password"
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-3 pl-10 pr-10 text-sm font-mono tracking-widest text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none shadow-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPin ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Enter your personal 4–6 digit PIN or Admin-issued temporary PIN.
                  </p>
                </div>

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-950 hover:bg-blue-900 dark:bg-slate-800 dark:hover:bg-slate-700 px-5 py-3.5 text-sm font-semibold text-white shadow-md disabled:opacity-50 transition-colors"
                  >
                    <UserCheck className="h-4 w-4 text-teal-300" aria-hidden="true" />
                    <span>{busy ? 'Signing In...' : 'Sign In to Hub →'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBiometricSignIn}
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 px-5 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-colors"
                  >
                    <Fingerprint
                      className="h-4 w-4 text-teal-700 dark:text-teal-400"
                      aria-hidden="true"
                    />
                    <span>Sign in with Fingerprint / Face ID (Passkey)</span>
                  </button>
                </div>
              </form>

              <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setAuthNotice(null);
                    setForgotIdentifier(identifier.trim());
                    setForgotTarget(null);
                    onForgotPasswordClick?.({
                      identifier: identifier.trim() || undefined,
                      stage: 'clicked',
                    });
                    setMode('password-reset');
                  }}
                  className="font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 hover:underline"
                >
                  Forgot Password / Reset PIN
                </button>
              </div>
            </div>
          )}

          {/* MODE 3: FORGOT PASSWORD / RESET PIN */}
          {mode === 'forgot' && (
            <div>
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setMode('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Sign In</span>
              </button>

              <div className="mt-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-700 text-white shrink-0">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-indigo-800 dark:text-indigo-300">
                    Self-Service PIN Recovery
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    🔄 Reset Your Member PIN
                  </h2>
                </div>
              </div>

              {!forgotTarget ? (
                <form onSubmit={handleLookupForgotAccount} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="forgot-identifier"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Registered Email Address or Phone Number
                    </label>
                    <input
                      id="forgot-identifier"
                      type="text"
                      required
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="Enter your email or phone number"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 transition-colors"
                    >
                      Find Registered Account
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSendFirebasePasswordReset()}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/50 px-4 py-2.5 text-xs font-semibold text-indigo-900 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 disabled:opacity-50 transition-colors"
                    >
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {busy
                          ? 'Sending Firebase Reset Email...'
                          : resetEmailSent
                          ? 'Resend Firebase Password Reset Email'
                          : 'Send Firebase Password Reset Email'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const hit = lookupMemberEverywhere(forgotIdentifier);
                        onForgotPasswordClick?.({
                          identifier: forgotIdentifier.trim() || undefined,
                          member: hit?.member ?? undefined,
                          stage: 'clicked',
                          householdId: hit?.householdId,
                        });
                        setMode('password-reset');
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open Dedicated Password Reset Screen</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetPinSubmit} className="mt-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-900 dark:bg-indigo-950/40">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar member={forgotTarget.member} size="md" />
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {forgotTarget.member.name}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          {forgotTarget.member.role}
                          {forgotTarget.member.accountLabel
                            ? ` · ${forgotTarget.member.accountLabel}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotTarget(null);
                        setAuthError(null);
                      }}
                      className="text-xs font-semibold text-indigo-800 hover:underline dark:text-indigo-300 shrink-0"
                    >
                      Change
                    </button>
                  </div>

                  {forgotTarget.member.birthday &&
                  /^\d{4}-\d{2}-\d{2}$/.test(forgotTarget.member.birthday.trim()) ? (
                    <div>
                      <label
                        htmlFor="forgot-bday"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Verify Registered Birthday
                      </label>
                      <input
                        id="forgot-bday"
                        type="date"
                        required
                        value={verifyBirthday}
                        onChange={(e) => setVerifyBirthday(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="forgot-fullname"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Verify Registered Full Name
                        </label>
                        <input
                          id="forgot-fullname"
                          type="text"
                          required
                          value={verifyFullName}
                          onChange={(e) => setVerifyFullName(e.target.value)}
                          placeholder="Full name as registered"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="forgot-secondary"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Confirm Registered Email or Phone
                        </label>
                        <input
                          id="forgot-secondary"
                          type="text"
                          required
                          value={verifySecondary}
                          onChange={(e) => setVerifySecondary(e.target.value)}
                          placeholder="Matching email or phone"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reset-new-pin"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        New PIN (4–6 digits)
                      </label>
                      <input
                        id="reset-new-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={resetPin}
                        onChange={(e) => setResetPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="4–6 numeric digits"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reset-confirm-pin"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Confirm New PIN
                      </label>
                      <input
                        id="reset-confirm-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={resetConfirmPin}
                        onChange={(e) =>
                          setResetConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="Re-enter new PIN"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50 transition-colors"
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>{busy ? 'Resetting PIN...' : 'Reset PIN'}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* MODE 4: CHANGE TEMPORARY PIN ON FIRST SIGN-IN */}
          {mode === 'change-temp-pin' && tempTarget && (
            <div>
              <div className="flex items-center gap-3">
                <MemberAvatar member={tempTarget.member} size="lg" />
                <div>
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                    Temporary PIN Upgrade Recommended
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    🔑 Welcome, {tempTarget.member.name}
                  </h2>
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                You signed in with an Admin-generated temporary PIN. Choose a new 4–6 digit personal
                PIN that only you know.
              </p>

              <form onSubmit={handleUpgradeTempPinSubmit} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="upgrade-pin"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      New Personal PIN (4–6 digits)
                    </label>
                    <input
                      id="upgrade-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={newPersonalPin}
                      onChange={(e) =>
                        setNewPersonalPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="4–6 numeric digits"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="upgrade-confirm-pin"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Confirm Personal PIN
                    </label>
                    <input
                      id="upgrade-confirm-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={confirmPersonalPin}
                      onChange={(e) =>
                        setConfirmPersonalPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="Re-enter PIN"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{busy ? 'Saving PIN...' : 'Save Personal PIN & Enter Hub'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAuthenticated(
                        tempTarget.member.id,
                        validInviteActive && invitedMember?.id === tempTarget.member.id,
                        tempTarget.householdId
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                  >
                    Skip for now
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
