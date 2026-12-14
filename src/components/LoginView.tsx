import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorMode,
  FamilyMember,
  HouseholdWorkspace,
} from '../types/hub';
import {
  buildAdminRecoveryEmailDetails,
  findMemberByIdentifier,
  isSystemAdminMember,
  isValidPinFormat,
  verifyForgotPasswordChallenge,
  verifyMemberPin,
} from '../utils/auth';
import {
  findHeadOfHouseholdAdmin,
  findMemberAcrossHouseholdsByIdentifier,
} from '../utils/households';
import {
  sendEmailViaResend,
  sendPasswordResetOrMagicLinkEmail,
} from '../utils/resendEmail';
import { authenticateWithPasskey } from '../utils/webauthn';
import { ErrorDisplay } from './ErrorDisplay';
import { MemberAvatar } from './MemberAvatar';
import { PasswordResetView } from './PasswordResetView';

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
    recoveryType?: 'username' | 'password';
  }) => void;
  sessionNotice?: string | null;
  onClearSessionNotice?: () => void;
  isOnline?: boolean;
  unsyncedChanges?: number;
}

type AuthMode =
  | 'login'
  | 'forgot'
  | 'setup-admin'
  | 'change-temp-pin'
  | 'password-reset';

interface AdminEmailPromptState {
  type: 'username' | 'password';
  requesterInput: string;
  sentNotice: string | null;
  copied: boolean;
  sending: boolean;
}

const HERO_HOME_IMAGE = '/src/assets/images/overview_family_home_1795763977266.jpg';
const SINGLE_HOUSEHOLD_NAME = 'Basaliza Hub';

export function LoginView({
  householdName = SINGLE_HOUSEHOLD_NAME,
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
  isOnline = true,
  unsyncedChanges = 0,
}: LoginViewProps) {
  const activeHouseholdName =
    householdName &&
    householdName !== 'Home Management Hub' &&
    householdName !== 'Family Residence'
      ? householdName
      : SINGLE_HOUSEHOLD_NAME;

  const validInviteActive = Boolean(
    invitedMember &&
      invitedToken &&
      invitedMember.invitationToken &&
      invitedMember.invitationToken === invitedToken
  );

  const [mode, setMode] = useState<AuthMode>('login');

  // Single-household login form: ONLY Email / Phone Number / Name / Username + Security PIN
  const [identifier, setIdentifier] = useState(() => {
    if (validInviteActive && invitedMember) {
      return invitedMember.email !== '—' ? invitedMember.email : invitedMember.phone ?? invitedMember.name;
    }
    return '';
  });
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Automatic Household Admin (Head of Household) Email Prompt for Forgot Username / Password
  const [adminEmailPrompt, setAdminEmailPrompt] = useState<AdminEmailPromptState | null>(null);

  // First-Time Admin PIN Setup state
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

  // Household member profile selection state & PIN input ref
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [isMemberDropdownOpen, setIsMemberDropdownOpen] = useState(false);
  const [dropdownFilterActive, setDropdownFilterActive] = useState(false);
  const memberDropdownRef = useRef<HTMLDivElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

  // Streamlined Forgot Password modal & Temporary Password notification state
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotUsername, setForgotUsername] = useState('');
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);
  const [tempPasswordNotice, setTempPasswordNotice] = useState<{
    isOpen: boolean;
    memberName: string;
    username: string;
    tempPin: string;
    member: FamilyMember;
    householdId?: string;
  } | null>(null);
  const [copiedTempPin, setCopiedTempPin] = useState(false);
  const [showForgotUsernameNotice, setShowForgotUsernameNotice] = useState(false);

  useEffect(() => {
    if (validInviteActive && invitedMember) {
      setMode('login');
      setIdentifier(
        invitedMember.email && invitedMember.email !== '—'
          ? invitedMember.email
          : invitedMember.phone ?? invitedMember.name
      );
      setAuthNotice(
        `Invitation link active for ${invitedMember.name}. Enter your temporary PIN to activate your account and create your personal PIN.`
      );
    }
  }, [validInviteActive, invitedMember]);

  const headAdminInfo = useMemo(
    () => findHeadOfHouseholdAdmin(members, households),
    [members, households]
  );

  const primaryHouseholdId = useMemo(() => {
    if (invitedHouseholdId && households?.[invitedHouseholdId]) {
      return invitedHouseholdId;
    }
    if (households) {
      const entries = Object.values(households);
      const basaliza = entries.find(
        (ws) =>
          (ws.state.preferences?.householdName ?? '').trim().toLowerCase() === 'basaliza hub'
      );
      return basaliza?.householdId ?? entries[0]?.householdId;
    }
    return undefined;
  }, [households, invitedHouseholdId]);

  const lookupMemberEverywhere = (
    rawId: string
  ): { member: FamilyMember; householdId?: string; householdName?: string } | undefined => {
    const clean = rawId.trim();
    if (!clean) return undefined;

    if (households && Object.keys(households).length > 0) {
      const hit = findMemberAcrossHouseholdsByIdentifier(
        households,
        clean,
        primaryHouseholdId
      );
      if (hit) {
        return {
          member: hit.member,
          householdId: hit.householdId,
          householdName: hit.householdState.preferences?.householdName || activeHouseholdName,
        };
      }
    }
    const localHit = findMemberByIdentifier(members, clean);
    return localHit
      ? { member: localHit, householdId: invitedHouseholdId, householdName: activeHouseholdName }
      : undefined;
  };

  const selectableMembers = useMemo(() => {
    const list: FamilyMember[] = [];
    const seen = new Set<string>();

    for (const m of members) {
      if (m && m.id && !seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }

    if (households && Object.keys(households).length > 0) {
      const targetHh = primaryHouseholdId
        ? households[primaryHouseholdId]
        : Object.values(households)[0];
      if (targetHh?.state?.familyMembers) {
        for (const m of targetHh.state.familyMembers) {
          if (m && m.id && !seen.has(m.id)) {
            seen.add(m.id);
            list.push(m);
          }
        }
      }
    }

    return list;
  }, [members, households, primaryHouseholdId]);

  const selectedMember = useMemo(() => {
    if (selectedMemberId) {
      const match = selectableMembers.find((m) => m.id === selectedMemberId);
      if (match) return match;
    }
    const cleanId = identifier.trim().toLowerCase();
    if (!cleanId) return null;
    return (
      selectableMembers.find(
        (m) =>
          (m.email && m.email !== '—' && m.email.toLowerCase() === cleanId) ||
          (m.accountLabel && m.accountLabel.toLowerCase() === cleanId) ||
          m.name.toLowerCase() === cleanId
      ) ?? null
    );
  }, [selectedMemberId, identifier, selectableMembers]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        memberDropdownRef.current &&
        !memberDropdownRef.current.contains(event.target as Node)
      ) {
        setIsMemberDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const dropdownMembers = useMemo(() => {
    if (!dropdownFilterActive) return selectableMembers;
    const term = identifier.trim().toLowerCase();
    if (!term) return selectableMembers;
    return selectableMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(term) ||
        (m.email && m.email !== '—' && m.email.toLowerCase().includes(term)) ||
        (m.accountLabel && m.accountLabel.toLowerCase().includes(term)) ||
        (m.phone && m.phone.toLowerCase().includes(term)) ||
        m.role.toLowerCase().includes(term)
    );
  }, [selectableMembers, dropdownFilterActive, identifier]);

  const handleSelectMember = (m: FamilyMember) => {
    setSelectedMemberId(m.id);
    const bestIdentifier =
      m.email && m.email !== '—'
        ? m.email
        : m.accountLabel && m.accountLabel.trim() !== ''
        ? m.accountLabel
        : m.name;
    setIdentifier(bestIdentifier);
    setIsMemberDropdownOpen(false);
    setDropdownFilterActive(false);
    setAuthError(null);
    setAuthNotice(null);
    setTimeout(() => {
      pinInputRef.current?.focus();
    }, 50);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    const cleanUsername = forgotUsername.trim();
    if (!cleanUsername) {
      setForgotError('Please enter your username, email, or name.');
      return;
    }
    setForgotBusy(true);
    try {
      const hit = lookupMemberEverywhere(cleanUsername);
      if (!hit) {
        setForgotError(
          `No registered household member found matching "${cleanUsername}". Please verify your username or select your profile from the directory.`
        );
        return;
      }

      const tempPin = '12345';
      await onSetMemberPin(
        hit.member.id,
        tempPin,
        {
          isTemporary: true,
          markInviteAccepted: true,
        },
        hit.householdId
      );

      onForgotPasswordClick?.({
        identifier: cleanUsername,
        member: hit.member,
        stage: 'submitted',
        householdId: hit.householdId,
        recoveryType: 'password',
      });

      setIsForgotModalOpen(false);
      setTempPasswordNotice({
        isOpen: true,
        memberName: hit.member.name,
        username:
          hit.member.email && hit.member.email !== '—'
            ? hit.member.email
            : hit.member.accountLabel || hit.member.name,
        tempPin,
        member: hit.member,
        householdId: hit.householdId,
      });
    } catch (err: any) {
      setForgotError(err?.message || 'Failed to issue temporary password. Please try again.');
    } finally {
      setForgotBusy(false);
    }
  };

  const resolveLoginSubject = ():
    | { ok: true; member: FamilyMember; householdId?: string; resolvedHouseholdName: string }
    | { ok: false; error: string } => {
    const cleanId = identifier.trim();
    if (!cleanId) {
      return {
        ok: false,
        error: 'Please enter your Email, Phone Number, Name, or Username.',
      };
    }

    const hit = lookupMemberEverywhere(cleanId);
    if (!hit) {
      return {
        ok: false,
        error: `No ${activeHouseholdName} account matches that email, phone number, name, or username.`,
      };
    }

    return {
      ok: true,
      member: hit.member,
      householdId: hit.householdId,
      resolvedHouseholdName: hit.householdName || activeHouseholdName,
    };
  };

  const openAdminRecoveryPrompt = (type: 'username' | 'password') => {
    setAuthError(null);
    setAuthNotice(null);
    const trimmedId = identifier.trim();
    const matched = trimmedId ? lookupMemberEverywhere(trimmedId) : undefined;
    onForgotPasswordClick?.({
      identifier: trimmedId || undefined,
      member: matched?.member,
      stage: 'clicked',
      householdId: matched?.householdId ?? headAdminInfo.householdId ?? primaryHouseholdId,
      recoveryType: type,
    });
    setAdminEmailPrompt({
      type,
      requesterInput: trimmedId,
      sentNotice: null,
      copied: false,
      sending: false,
    });
  };

  const promptEmailDetails = useMemo(() => {
    if (!adminEmailPrompt) return null;
    return buildAdminRecoveryEmailDetails({
      type: adminEmailPrompt.type,
      householdName: activeHouseholdName,
      adminName: headAdminInfo.name,
      adminEmail: headAdminInfo.email,
      requesterIdentifier: adminEmailPrompt.requesterInput,
    });
  }, [adminEmailPrompt, activeHouseholdName, headAdminInfo.name, headAdminInfo.email]);

  const recordAdminPromptSubmission = (statusText: string) => {
    if (!adminEmailPrompt) return;
    const reqId = adminEmailPrompt.requesterInput.trim();
    const matched = reqId ? lookupMemberEverywhere(reqId) : undefined;
    onForgotPasswordClick?.({
      identifier: reqId || headAdminInfo.email,
      member: matched?.member,
      stage: 'submitted',
      householdId: matched?.householdId ?? headAdminInfo.householdId ?? primaryHouseholdId,
      recoveryType: adminEmailPrompt.type,
    });
    setAdminEmailPrompt((prev) =>
      prev
        ? {
            ...prev,
            sentNotice: statusText,
          }
        : null
    );
  };

  const handleDispatchAdminEmailAndNotification = async () => {
    if (!adminEmailPrompt || !promptEmailDetails) return;
    const reqId = adminEmailPrompt.requesterInput.trim();
    const matched = reqId ? lookupMemberEverywhere(reqId) : undefined;

    setAdminEmailPrompt((prev) => (prev ? { ...prev, sending: true, sentNotice: null } : null));
    try {
      onForgotPasswordClick?.({
        identifier: reqId || headAdminInfo.email,
        member: matched?.member,
        stage: 'submitted',
        householdId: matched?.householdId ?? headAdminInfo.householdId ?? primaryHouseholdId,
        recoveryType: adminEmailPrompt.type,
      });

      if (isOnline) {
        await sendEmailViaResend({
          to: promptEmailDetails.toEmail,
          subject: promptEmailDetails.subject,
          text: promptEmailDetails.body,
          html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:10px;"><h2 style="margin-top:0;color:#134e4a;">${promptEmailDetails.subject}</h2><pre style="white-space:pre-wrap;font-family:inherit;color:#334155;">${promptEmailDetails.body.replace(/</g, '&lt;')}</pre></div>`,
        });
      }

      setAdminEmailPrompt((prev) =>
        prev
          ? {
              ...prev,
              sending: false,
              sentNotice: isOnline
                ? `Request sent to ${headAdminInfo.name} (${headAdminInfo.email}) and delivered to their Household Admin inbox.`
                : `Offline mode: request queued in ${headAdminInfo.name}'s inbox and will sync automatically when online. You can also tap "Send Email via Mail App" above.`,
            }
          : null
      );
    } catch {
      setAdminEmailPrompt((prev) =>
        prev
          ? {
              ...prev,
              sending: false,
              sentNotice: `Saved to ${headAdminInfo.name}'s in-app mailbox. Tap "Send Email via Mail App" to send directly from your email client.`,
            }
          : null
      );
    }
  };

  const handleCopyAdminEmail = async () => {
    if (!promptEmailDetails || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(
        `To: ${promptEmailDetails.toEmail}\nSubject: ${promptEmailDetails.subject}\n\n${promptEmailDetails.body}`
      );
      setAdminEmailPrompt((prev) => (prev ? { ...prev, copied: true } : null));
      window.setTimeout(() => {
        setAdminEmailPrompt((prev) => (prev ? { ...prev, copied: false } : null));
      }, 2500);
    } catch {
      // Ignore clipboard failures
    }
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

    const isSysAdmin = isSystemAdminMember(matched);
    const hasConfiguredPersonalPin =
      Boolean(matched.pinHash && matched.pinSalt) && matched.mustChangePin === false;

    const isTempPinAccess =
      pin.trim() === '12345' &&
      (isSysAdmin || !hasConfiguredPersonalPin || Boolean(matched.mustChangePin));

    if (!isTempPinAccess && (!matched.pinHash || !matched.pinSalt)) {
      if (matched.isAdmin) {
        setSetupTarget({ member: matched, householdId: resolvedHhId });
        setMode('setup-admin');
        setPin('');
        return;
      }
      setAuthError(
        'Your account does not have an active PIN yet. Ask your Household Admin (Head of Household) to generate your first temporary PIN.'
      );
      return;
    }

    if (!isValidPinFormat(pin)) {
      setAuthError('Please enter your 4 to 6 digit numeric Security PIN.');
      return;
    }

    setBusy(true);
    try {
      const ok = await verifyMemberPin(matched, pin);
      if (!ok) {
        setAuthError(
          'Incorrect Security PIN. Please try again or click "Forgot Password / Reset PIN".'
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
      setAuthError(
        'No registered member found with that email, phone number, name, or username.'
      );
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
    if (!isOnline) {
      setAuthError(
        'You are offline. Verify your household details below to reset your PIN offline, or use the Email Household Admin prompt.'
      );
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetOrMagicLinkEmail(
        emailToReset,
        hit?.member.name ?? 'Family Member',
        hit?.householdName ?? activeHouseholdName
      );
      setResetEmailSent(true);
      onForgotPasswordClick?.({
        identifier: emailToReset,
        member: hit?.member ?? forgotTarget?.member ?? undefined,
        stage: 'submitted',
        householdId: hit?.householdId ?? forgotTarget?.householdId,
        recoveryType: 'password',
      });
      setAuthNotice(
        `Password reset & magic link email dispatched to ${emailToReset}.`
      );
    } catch (err: any) {
      setAuthError(err?.message ?? 'Failed to send password reset email.');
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
        'Verification details did not match our household directory. Check your details or email the Head of Household for a temporary PIN.'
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
        `PIN reset successfully for ${forgotTarget.member.name}. You can now sign in with your new Security PIN${
          !isOnline ? ' (will sync automatically when online)' : ''
        }.`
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
        householdName={activeHouseholdName}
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
            recoveryType: 'password',
          });
        }}
        onPromptEmailAdmin={() => {
          setMode('login');
          openAdminRecoveryPrompt('password');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/30 to-indigo-50/30 px-4 py-8 sm:px-6 lg:px-8 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Left Welcome Column */}
        <section className="flex flex-col justify-between bg-gradient-to-b from-teal-900 via-teal-900 to-indigo-950 p-6 text-white sm:p-8 lg:col-span-5">
          <div>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-display text-sm font-bold text-white border border-white/20">
                BH
              </span>
              <div>
                <p className="text-xs font-medium text-teal-100">Household Portal</p>
                <h1 className="font-display text-xl font-bold tracking-tight text-white">
                  {activeHouseholdName}
                </h1>
              </div>
            </div>

            <div className="mt-6 overflow-hidden rounded-xl border border-white/15 bg-teal-950/40">
              {!heroImgFailed ? (
                <img
                  src={HERO_HOME_IMAGE}
                  alt={`Warm sunlit family living room at ${activeHouseholdName}`}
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
                {activeHouseholdName} Operations Workspace
              </p>
              <p className="text-teal-100/85">
                Sign in with your Email, Phone Number, Name, or Username and your personal Security
                PIN. Works online and offline with automatic real-time sync.
              </p>
            </div>
          </div>

          <p className="mt-8 border-t border-white/15 pt-4 text-[11px] text-teal-200/90">
            {activeHouseholdName} · Offline-Ready Sync
          </p>
        </section>

        {/* Right Auth Panel */}
        <section className="relative flex flex-col justify-center p-6 sm:p-10 lg:col-span-7 dark:text-slate-100">
          <div className="mb-4 flex items-center justify-between gap-3">
            {!isOnline ? (
              <div
                role="status"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
              >
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Offline mode · Cached sign-in active
                  {unsyncedChanges > 0 ? ` (${unsyncedChanges} pending sync)` : ''}
                </span>
              </div>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {activeHouseholdName}
              </span>
            )}

            <button
              type="button"
              onClick={onToggleColorMode}
              aria-label={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="group relative inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 shadow-2xs transition-all duration-300 hover:scale-[1.02] whitespace-nowrap shrink-0 overflow-hidden"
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
              <span className="transition-colors duration-300">
                {colorMode === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </span>
            </button>
          </div>

          {validInviteActive && invitedMember && mode === 'login' && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/50">
              <MemberAvatar member={invitedMember} size="md" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  Invitation Active for {invitedMember.name}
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
                    Set Primary Admin PIN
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

          {/* MODE 2: STREAMLINED BASALIZA HUB SIGN IN */}
          {mode === 'login' && (
            <div>
              {sessionNotice && (
                <div
                  role="status"
                  className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200"
                >
                  <span>{sessionNotice}</span>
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

              <div className="mb-5">
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                  Sign In to {activeHouseholdName}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Select your profile from the username dropdown or enter your username, then input your PIN.
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {/* Field 1: Email, Phone Number, Name, or Username with Household Members Dropdown */}
                <div ref={memberDropdownRef} className="relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Username / Household Member
                    </label>
                    {selectedMember && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemberId(null);
                          setIdentifier('');
                          setDropdownFilterActive(false);
                          setIsMemberDropdownOpen(true);
                        }}
                        className="text-[11px] font-semibold text-teal-800 hover:underline dark:text-teal-300"
                      >
                        Switch Member
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    {selectedMember ? (
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                        <MemberAvatar member={selectedMember} size="xs" />
                      </span>
                    ) : (
                      <Mail
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                    )}
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      role="combobox"
                      aria-expanded={isMemberDropdownOpen}
                      aria-controls="login-member-dropdown"
                      aria-autocomplete="list"
                      value={identifier}
                      onFocus={() => {
                        if (selectableMembers.length > 0) {
                          setDropdownFilterActive(false);
                          setIsMemberDropdownOpen(true);
                        }
                      }}
                      onClick={() => {
                        if (selectableMembers.length > 0) {
                          setDropdownFilterActive(false);
                          setIsMemberDropdownOpen(true);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setIsMemberDropdownOpen(false);
                        }
                      }}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        setSelectedMemberId(null);
                        setDropdownFilterActive(true);
                        if (selectableMembers.length > 0) {
                          setIsMemberDropdownOpen(true);
                        }
                        if (authError) setAuthError(null);
                      }}
                      placeholder={
                        selectableMembers.length > 0
                          ? 'Select household member or type username'
                          : 'Enter your username or email'
                      }
                      className={`w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-3 ${
                        selectedMember ? 'pl-11' : 'pl-10'
                      } pr-16 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none shadow-sm`}
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                      {identifier && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMemberId(null);
                            setIdentifier('');
                            setDropdownFilterActive(false);
                            setIsMemberDropdownOpen(true);
                          }}
                          aria-label="Clear selected member"
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {selectableMembers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownFilterActive(false);
                            setIsMemberDropdownOpen((open) => !open);
                          }}
                          aria-label="Show household members dropdown"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${
                              isMemberDropdownOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedMember && (
                    <p className="mt-1.5 text-[11px] font-medium text-teal-800 dark:text-teal-300 truncate">
                      Selected: <span className="font-bold">{selectedMember.name}</span> ·{' '}
                      {isSystemAdminMember(selectedMember)
                        ? 'System Administrator'
                        : selectedMember.role}
                    </p>
                  )}

                  {isMemberDropdownOpen && selectableMembers.length > 0 && (
                    <div
                      id="login-member-dropdown"
                      role="listbox"
                      aria-label="Household members"
                      className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
                        <span>Household Members ({dropdownMembers.length})</span>
                        {dropdownFilterActive && (
                          <button
                            type="button"
                            onClick={() => setDropdownFilterActive(false)}
                            className="text-teal-700 dark:text-teal-400 hover:underline normal-case font-semibold"
                          >
                            Show all
                          </button>
                        )}
                      </div>
                      {dropdownMembers.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          No matching household member found. Keep typing your email, phone, or username.
                        </p>
                      ) : (
                        <div className="space-y-0.5">
                          {dropdownMembers.map((m) => {
                            const isSelected = selectedMember?.id === m.id;
                            const isSysAdmin = isSystemAdminMember(m);
                            const secondary =
                              m.email && m.email !== '—'
                                ? m.email
                                : m.accountLabel || m.phone || m.role;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => handleSelectMember(m)}
                                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-teal-50 text-teal-950 dark:bg-teal-950/60 dark:text-teal-100'
                                    : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <MemberAvatar member={m} size="xs" />
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-bold">
                                      {m.name}
                                      <span className="ml-1.5 font-normal text-[11px] text-slate-500 dark:text-slate-400">
                                        ({isSysAdmin ? 'System Admin' : m.role})
                                      </span>
                                    </p>
                                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                      {secondary}
                                    </p>
                                  </div>
                                </div>
                                {isSelected && (
                                  <Check
                                    className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Field 2: Security PIN */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-pin"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Security PIN {selectedMember ? `for ${selectedMember.name}` : '(4–6 Digits)'}
                    </label>
                  </div>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      ref={pinInputRef}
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
                    Enter your 4–6 digit personal PIN or temporary PIN.
                  </p>
                </div>

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-900 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <UserCheck className="h-4 w-4 text-teal-200" aria-hidden="true" />
                    <span>
                      {busy
                        ? 'Signing In...'
                        : selectedMember
                        ? `Sign In as ${selectedMember.name} →`
                        : `Sign In to ${activeHouseholdName} →`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBiometricSignIn}
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 px-5 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-colors whitespace-nowrap"
                  >
                    <Fingerprint
                      className="h-4 w-4 text-teal-700 dark:text-teal-400"
                      aria-hidden="true"
                    />
                    <span>Sign in with Fingerprint / Face ID (Passkey)</span>
                  </button>
                </div>
              </form>

              {/* Forgot Username & Forgot Password / Reset PIN buttons */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setShowForgotUsernameNotice(true)}
                  className="font-semibold text-teal-800 hover:text-teal-950 dark:text-teal-300 dark:hover:text-teal-200 hover:underline whitespace-nowrap shrink-0"
                >
                  Forgot Username?
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const candidate =
                      identifier.trim() ||
                      (selectedMember?.email && selectedMember.email !== '—'
                        ? selectedMember.email
                        : selectedMember?.accountLabel || selectedMember?.name) ||
                      '';
                    setForgotUsername(candidate);
                    setForgotError(null);
                    setIsForgotModalOpen(true);
                  }}
                  className="font-semibold text-indigo-700 hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-300 hover:underline whitespace-nowrap shrink-0"
                >
                  Forgot Password / Reset PIN?
                </button>
              </div>
            </div>
          )}

          {/* MODE 3: SELF-SERVICE PIN / PASSWORD RESET */}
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
                    Reset Your Member PIN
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
                      Registered Email, Phone Number, Name, or Username
                    </label>
                    <input
                      id="forgot-identifier"
                      type="text"
                      required
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="Enter your email, phone, name, or username"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 transition-colors"
                    >
                      Verify Identity & Reset PIN {isOnline ? '' : '(Works Offline)'}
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
                          ? 'Sending Reset Email...'
                          : resetEmailSent
                          ? 'Resend Password Reset Email'
                          : 'Send Password Reset Email'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAdminRecoveryPrompt('password')}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Email Household Admin ({headAdminInfo.name})</span>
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
                    Welcome, {tempTarget.member.name}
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

      {/* Automatic Prompt: Email Household Admin (Head of Household) for Forgot Username or Forgot Password */}
      {adminEmailPrompt && promptEmailDetails && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-recovery-prompt-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                    {activeHouseholdName} · Household Admin Support
                  </p>
                  <h3
                    id="admin-recovery-prompt-title"
                    className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
                  >
                    {adminEmailPrompt.type === 'username'
                      ? 'Email Head of Household for Username'
                      : 'Email Head of Household for Password / PIN'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminEmailPrompt(null)}
                aria-label="Close recovery prompt"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {adminEmailPrompt.type === 'username'
                ? 'Send an email directly to the Household Admin (Head of Household) to retrieve your registered username or login ID.'
                : 'Send an email to the Household Admin (Head of Household) to request a temporary PIN or password reset assistance.'}
            </p>

            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-500 dark:text-slate-400">
                  Recipient (Head of Household)
                </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {headAdminInfo.name} · {headAdminInfo.email}
                </span>
              </div>

              <div>
                <label
                  htmlFor="recovery-requester-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Your Name, Phone, or Email (helps Head of Household identify you)
                </label>
                <input
                  id="recovery-requester-input"
                  type="text"
                  value={adminEmailPrompt.requesterInput}
                  onChange={(e) =>
                    setAdminEmailPrompt((prev) =>
                      prev ? { ...prev, requesterInput: e.target.value, sentNotice: null } : null
                    )
                  }
                  placeholder="Enter your name, phone number, or email"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Subject: <span className="font-normal">{promptEmailDetails.subject}</span>
                </p>
                <pre className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2.5 font-sans text-[11px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  {promptEmailDetails.body}
                </pre>
              </div>
            </div>

            {adminEmailPrompt.sentNotice && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{adminEmailPrompt.sentNotice}</span>
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {promptEmailDetails.mailtoHref && (
                  <a
                    href={promptEmailDetails.mailtoHref}
                    onClick={() =>
                      recordAdminPromptSubmission(
                        `Opened email draft to ${headAdminInfo.name} (${headAdminInfo.email}) and alerted them in-app.`
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
                  >
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    <span>Send Email via Mail App</span>
                  </a>
                )}

                {promptEmailDetails.gmailHref && (
                  <a
                    href={promptEmailDetails.gmailHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      recordAdminPromptSubmission(
                        `Opened Gmail compose to ${headAdminInfo.name} (${headAdminInfo.email}) and alerted them in-app.`
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Compose in Gmail</span>
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={adminEmailPrompt.sending}
                  onClick={() => void handleDispatchAdminEmailAndNotification()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50/70 px-4 py-2.5 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-900/60 transition-colors whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {adminEmailPrompt.sending
                      ? 'Sending Request...'
                      : 'Send In-App & Email Alert'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyAdminEmail()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  {adminEmailPrompt.copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{adminEmailPrompt.copied ? 'Message Copied' : 'Copy Email Message'}</span>
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              {adminEmailPrompt.type === 'password' ? (
                <button
                  type="button"
                  onClick={() => {
                    setForgotIdentifier(adminEmailPrompt.requesterInput.trim());
                    setForgotTarget(null);
                    setAdminEmailPrompt(null);
                    setMode('forgot');
                  }}
                  className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  Or continue to Self-Service PIN / Password Reset →
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Your Head of Household can view & reply via Directory or Email.
                </span>
              )}

              <button
                type="button"
                onClick={() => setAdminEmailPrompt(null)}
                className="font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. Modal: Input Username for Forgot Password */}
      {isForgotModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-800 text-white shadow-sm shrink-0">
                  <KeyRound className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                    {activeHouseholdName}
                  </span>
                  <h3
                    id="forgot-modal-title"
                    className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
                  >
                    Forgot Password
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsForgotModalOpen(false);
                  setForgotError(null);
                }}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Please enter your username below and click <strong>Submit</strong>. A pop-up notification will display your temporary password to log in and reset your password.
            </p>

            {forgotError && (
              <div
                role="alert"
                className="mt-3.5 rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                {forgotError}
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="forgot-username-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Username, Email, or Name
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="forgot-username-input"
                    type="text"
                    required
                    autoFocus
                    value={forgotUsername}
                    onChange={(e) => {
                      setForgotUsername(e.target.value);
                      if (forgotError) setForgotError(null);
                    }}
                    placeholder="Enter your username, email, or name"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              {selectableMembers.length > 0 && (
                <div>
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Or select your household profile:
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                    {selectableMembers.map((m) => {
                      const u =
                        m.email && m.email !== '—'
                          ? m.email
                          : m.accountLabel && m.accountLabel.trim() !== ''
                          ? m.accountLabel
                          : m.name;
                      const isChosen = forgotUsername.trim().toLowerCase() === u.toLowerCase();
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setForgotUsername(u);
                            if (forgotError) setForgotError(null);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                            isChosen
                              ? 'border-teal-700 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                              : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <MemberAvatar member={m} size="xs" />
                          <span>{m.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotModalOpen(false);
                    setForgotError(null);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={forgotBusy || !forgotUsername.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {forgotBusy ? (
                    <span>Issuing Password...</span>
                  ) : (
                    <>
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Submit</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Pop-up Notification: Shows Temporary Password to Use and Instructions to Reset Once Logged In */}
      {tempPasswordNotice?.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="temp-password-popup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs animate-in fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-teal-200 bg-white p-6 shadow-2xl dark:border-teal-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-800 text-white shadow-sm shrink-0">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                    Pop-Up Notification
                  </span>
                  <h3
                    id="temp-password-popup-title"
                    className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
                  >
                    Temporary Password Ready
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTempPasswordNotice(null)}
                aria-label="Close notification"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              A temporary password has been generated for{' '}
              <strong className="text-slate-900 dark:text-slate-100">{tempPasswordNotice.memberName}</strong>.
            </p>

            {/* Temporary Password Highlight Box */}
            <div className="my-4 rounded-xl border border-teal-300 bg-teal-50/80 p-4 dark:border-teal-800/80 dark:bg-teal-950/50">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-900 dark:text-teal-200">
                  Temporary Password to Use:
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(tempPasswordNotice.tempPin);
                      setCopiedTempPin(true);
                      setTimeout(() => setCopiedTempPin(false), 2000);
                    } catch {}
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 dark:text-teal-300 dark:hover:bg-teal-900/60 transition-colors"
                >
                  {copiedTempPin ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="py-2.5 text-center">
                <span className="font-mono text-3xl font-extrabold tracking-widest text-teal-950 dark:text-teal-100">
                  {tempPasswordNotice.tempPin}
                </span>
              </div>

              <div className="mt-2 rounded-lg bg-teal-100/70 p-2.5 text-center dark:bg-teal-900/40">
                <p className="text-xs font-semibold text-teal-950 dark:text-teal-100">
                  🔒 Use this temporary password to log in.
                </p>
                <p className="mt-0.5 text-[11px] text-teal-800 dark:text-teal-300">
                  You will be prompted to reset your password and create a new personal PIN once logged in.
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const { member, householdId, username } = tempPasswordNotice;
                  setIdentifier(username);
                  setSelectedMemberId(member.id);
                  setPin('');
                  setTempTarget({ member, householdId });
                  setMode('change-temp-pin');
                  setTempPasswordNotice(null);
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                <span>Log In &amp; Reset Password Now →</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIdentifier(tempPasswordNotice.username);
                  setSelectedMemberId(tempPasswordNotice.member.id);
                  setPin(tempPasswordNotice.tempPin);
                  setTempPasswordNotice(null);
                  setTimeout(() => {
                    pinInputRef.current?.focus();
                  }, 50);
                }}
                className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                Fill on Sign In Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Modal: Directory of Household Usernames */}
      {showForgotUsernameNotice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-800 text-white shrink-0">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    Household Directory Usernames
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tap your profile to select your username
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotUsernameNotice(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 max-h-60 overflow-y-auto">
              {selectableMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    handleSelectMember(m);
                    setShowForgotUsernameNotice(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-2.5 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MemberAvatar member={m} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{m.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {m.email && m.email !== '—' ? m.email : m.accountLabel || m.role}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0">
                    Select &amp; Enter PIN →
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-right">
              <button
                type="button"
                onClick={() => setShowForgotUsernameNotice(false)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
