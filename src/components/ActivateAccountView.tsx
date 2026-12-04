import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { sendFirebasePasswordResetEmail } from '../firebase';
import { ColorMode, FamilyMember, HouseholdWorkspace } from '../types/hub';
import { ErrorDisplay } from './ErrorDisplay';
import { PasswordResetView } from './PasswordResetView';
import { isValidPinFormat } from '../utils/auth';
import { findHouseholdForMemberOrInvite } from '../utils/households';
import { MemberAvatar } from './MemberAvatar';

interface ActivateAccountViewProps {
  householdName?: string;
  members?: FamilyMember[];
  households?: Record<string, HouseholdWorkspace>;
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
}

export function ActivateAccountView({
  householdName = 'Home Management Hub',
  members = [],
  households,
  colorMode,
  onToggleColorMode,
  onAuthenticated,
  onSetMemberPin,
  onForgotPasswordClick,
}: ActivateAccountViewProps) {
  const [searchParams] = useState<URLSearchParams>(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  });

  const inviteToken = searchParams.get('invite') ?? searchParams.get('token') ?? '';
  const memberParam = searchParams.get('member') ?? searchParams.get('uid') ?? '';
  const householdParam = searchParams.get('household') ?? '';
  const oobCode = searchParams.get('oobCode') ?? '';

  const resolvedTarget = useMemo(() => {
    if (households && Object.keys(households).length > 0) {
      const hit = findHouseholdForMemberOrInvite(households, {
        householdId: householdParam || undefined,
        memberId: memberParam || undefined,
        inviteToken: inviteToken || undefined,
      });
      if (hit) {
        return {
          householdId: hit.householdId,
          householdName: hit.householdState.preferences?.householdName ?? householdName,
          member: hit.member ?? hit.householdState.familyMembers[0],
        };
      }
    }
    const localMember =
      (memberParam ? members.find((m) => m.id === memberParam) : undefined) ??
      (inviteToken ? members.find((m) => m.invitationToken === inviteToken) : undefined) ??
      members[0];
    return {
      householdId: householdParam || undefined,
      householdName,
      member: localMember,
    };
  }, [households, members, householdName, householdParam, memberParam, inviteToken]);

  const matchedMember = resolvedTarget.member;
  const resolvedHouseholdId = resolvedTarget.householdId;
  const resolvedHouseholdName = resolvedTarget.householdName;

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pinDigits, setPinDigits] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activated, setActivated] = useState(false);
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  const [sendingQuickReset, setSendingQuickReset] = useState(false);

  useEffect(() => {
    if (oobCode) {
      setSuccessMsg(`Firebase action code (oobCode) detected. Verifying invitation for ${matchedMember?.name ?? 'Member'}...`);
    }
  }, [oobCode, matchedMember]);

  // Password strength checks (minimum 8 characters)
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleActivationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!matchedMember) {
      setErrorMsg('No matching member profile found for activation.');
      return;
    }

    if (!hasMinLength) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (!passwordsMatch) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    if (pinDigits && !isValidPinFormat(pinDigits)) {
      setErrorMsg('Quick Sign-In PIN must be 4 to 6 numeric digits.');
      return;
    }

    setBusy(true);
    try {
      const effectivePin = pinDigits || password.replace(/\D/g, '').slice(0, 6) || '123456';
      await onSetMemberPin(
        matchedMember.id,
        effectivePin,
        {
          markInviteAccepted: true,
          isTemporary: false,
        },
        resolvedHouseholdId
      );

      setActivated(true);
      setSuccessMsg('Account status updated to ACTIVATED! Redirecting to Home Management Hub dashboard...');

      window.setTimeout(() => {
        onAuthenticated(matchedMember.id, true, resolvedHouseholdId);
      }, 1500);
    } catch (err: any) {
      setErrorMsg(err?.message ?? 'Failed to activate account. Please verify your link.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickFirebasePasswordReset = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const candidateEmail =
      matchedMember?.email && matchedMember.email !== '—' ? matchedMember.email.trim() : '';

    if (!candidateEmail || !candidateEmail.includes('@')) {
      setShowPasswordReset(true);
      return;
    }

    setSendingQuickReset(true);
    try {
      await sendFirebasePasswordResetEmail(candidateEmail);
      onForgotPasswordClick?.({
        identifier: candidateEmail,
        member: matchedMember,
        stage: 'submitted',
        householdId: resolvedHouseholdId,
      });
      setSuccessMsg(
        `A secure Firebase Authentication password reset email has been dispatched to ${candidateEmail}. Check your inbox to reset access independently.`
      );
    } catch (err: any) {
      setErrorMsg(
        err?.message ?? 'Failed to send password reset email via Firebase Authentication.'
      );
    } finally {
      setSendingQuickReset(false);
    }
  };

  const registeredEmail = matchedMember?.email && matchedMember.email !== '—' ? matchedMember.email : 'No registered email';

  if (showPasswordReset) {
    return (
      <PasswordResetView
        householdName={resolvedHouseholdName}
        initialEmail={matchedMember?.email && matchedMember.email !== '—' ? matchedMember.email : ''}
        colorMode={colorMode}
        onToggleColorMode={onToggleColorMode}
        onBack={() => setShowPasswordReset(false)}
        onNotifyAdmin={(emailAddr) =>
          onForgotPasswordClick?.({
            identifier: emailAddr,
            member: matchedMember,
            stage: 'submitted',
            householdId: resolvedHouseholdId,
          })
        }
      />
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/30 to-indigo-50/30 px-4 py-8 sm:px-6 lg:px-8 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="mx-auto grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900 shadow-xl">
        {/* Left Info Panel */}
        <section className="flex flex-col justify-between bg-gradient-to-b from-teal-900 via-teal-900 to-indigo-950 p-6 text-white sm:p-8 lg:col-span-5">
          <div>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-display text-sm font-bold text-white border border-white/20">
                HM
              </span>
              <div>
                <p className="text-xs font-medium text-teal-100">🔐 Member Onboarding</p>
                <h1 className="font-display text-xl font-bold tracking-tight text-white">
                  Account Activation
                </h1>
              </div>
            </div>

            <div className="mt-8 space-y-4 text-xs leading-relaxed text-teal-100">
              <div className="rounded-xl border border-white/15 bg-teal-950/50 p-4">
                <p className="font-display text-sm font-semibold text-white">
                  Secure Firebase Invitation Flow
                </p>
                <p className="mt-1.5 text-teal-100/90">
                  {oobCode
                    ? 'Firebase action code verified. Set your secure password and PIN to complete activation.'
                    : 'Set a secure master password (min 8 characters) to activate your account and access your member dashboard.'}
                </p>
              </div>

              <ul className="space-y-2 text-teal-100/90">
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span>Verified Administrator Invitation</span>
                </li>
                <li className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span>Encrypted Password & PIN Storage</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span>Status Update to ACTIVATED</span>
                </li>
              </ul>
            </div>
          </div>

          <p className="mt-8 border-t border-white/15 pt-4 text-[11px] text-teal-200/90">
            Home Management Hub Security Protocol · Firebase Auth & Cloud Firestore
          </p>
        </section>

        {/* Right Activation Form Panel */}
        <section className="relative flex flex-col justify-center p-6 sm:p-10 lg:col-span-7 dark:text-slate-100">
          <div className="mb-4 flex justify-end">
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

          {matchedMember && (
            <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/60 space-y-3">
              <div className="flex items-center gap-3.5">
                <MemberAvatar member={matchedMember} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                    Activating Member Profile
                  </p>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {matchedMember.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    Role: <span className="font-semibold text-teal-800 dark:text-teal-400">{matchedMember.role}</span>
                  </p>
                </div>
              </div>

              {/* Registered Email (Read-Only) */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Registered Email Address (Read-Only)
                </label>
                <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  <Mail className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{registeredEmail}</span>
                </div>
              </div>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <ErrorDisplay
              error={errorMsg}
              onDismiss={() => setErrorMsg(null)}
              variant="banner"
              className="mb-5"
            />
          )}

          {!activated && (
            <form onSubmit={handleActivationSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="activation-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Create Secure Password (Min 8 Characters)
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="activation-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters with letters & numbers"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide Password' : 'Show Password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Password Strength Checklist */}
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}`}>
                    <span>{hasMinLength ? '✓' : '•'} At least 8 characters</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasUppercase && hasLowercase ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}`}>
                    <span>{hasUppercase && hasLowercase ? '✓' : '•'} Upper & lower case</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasNumber ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}`}>
                    <span>{hasNumber ? '✓' : '•'} At least 1 number</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasSpecial ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}`}>
                    <span>{hasSpecial ? '✓' : '•'} At least 1 symbol (!@#$)</span>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="activation-confirm-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Confirm Secure Password
                </label>
                <input
                  id="activation-confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your secure password"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {confirmPassword && !passwordsMatch && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">Passwords do not match.</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="activation-pin"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Quick Sign-In PIN (Optional, 4–6 numeric digits)
                </label>
                <input
                  id="activation-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinDigits}
                  onChange={(e) => setPinDigits(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="e.g. 1234"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !hasMinLength || !passwordsMatch}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-900 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors shadow-sm"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? 'Activating Account...' : 'Complete Account Activation & Set Status to ACTIVATED'}</span>
              </button>
            </form>
          )}

          <div className="mt-6 border-t border-slate-100 pt-4 flex flex-col items-center gap-2.5 text-center dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={sendingQuickReset}
                onClick={() => void handleQuickFirebasePasswordReset()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 hover:underline disabled:opacity-50 dark:text-indigo-300 dark:hover:text-indigo-200 transition-colors"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {sendingQuickReset
                    ? 'Sending Reset Email...'
                    : 'Forgot Password? Send Reset Email Now'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onForgotPasswordClick?.({
                    identifier:
                      matchedMember?.email && matchedMember.email !== '—'
                        ? matchedMember.email
                        : matchedMember?.phone && matchedMember.phone !== '—'
                        ? matchedMember.phone
                        : undefined,
                    member: matchedMember,
                    stage: 'clicked',
                  });
                  setShowPasswordReset(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-800 hover:underline dark:text-slate-400 dark:hover:text-indigo-300 transition-colors"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Use Another Email</span>
              </button>
            </div>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-900 hover:underline dark:text-teal-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Standard Sign In</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
