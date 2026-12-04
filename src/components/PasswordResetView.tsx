import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import { sendFirebasePasswordResetEmail } from '../firebase';
import { ColorMode } from '../types/hub';
import { ErrorDisplay } from './ErrorDisplay';

interface PasswordResetViewProps {
  householdName?: string;
  initialEmail?: string;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onBack: () => void;
  onSwitchToPinReset?: () => void;
  onNotifyAdmin?: (email: string) => void;
  onPromptEmailAdmin?: () => void;
}

export function PasswordResetView({
  householdName = 'Basaliza Hub',
  initialEmail = '',
  colorMode,
  onToggleColorMode,
  onBack,
  onSwitchToPinReset,
  onNotifyAdmin,
  onPromptEmailAdmin,
}: PasswordResetViewProps) {
  const resolvedHouseholdName = householdName?.trim() || 'Basaliza Hub';
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid registered email address.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onNotifyAdmin?.(trimmedEmail);
      setErrorMsg(
        'You are currently offline. You can reset your PIN locally using household identity verification below, or email the Head of Household for assistance.'
      );
      return;
    }

    setBusy(true);
    try {
      await sendFirebasePasswordResetEmail(trimmedEmail);
      onNotifyAdmin?.(trimmedEmail);
      setSuccessMsg(
        `A secure password reset email has been dispatched to ${trimmedEmail} via Firebase Authentication. Follow the link in your inbox (or spam folder) to reset your credentials independently.`
      );
    } catch (err: any) {
      setErrorMsg(
        err?.message ?? 'Failed to send password reset email. Please verify your email address.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/30 to-indigo-50/30 px-4 py-8 sm:px-6 lg:px-8 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="mx-auto grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900 shadow-xl">
        {/* Left Info Panel */}
        <section className="flex flex-col justify-between bg-gradient-to-b from-teal-900 via-teal-900 to-indigo-950 p-6 text-white sm:p-8 lg:col-span-5">
          <div>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-display text-sm font-bold text-white border border-white/20">
                BH
              </span>
              <div>
                <p className="text-xs font-medium text-teal-100">{resolvedHouseholdName}</p>
                <h1 className="font-display text-xl font-bold tracking-tight text-white">
                  Password Recovery
                </h1>
              </div>
            </div>

            <div className="mt-8 space-y-4 text-xs leading-relaxed text-teal-100">
              <div className="rounded-xl border border-white/15 bg-teal-950/50 p-4">
                <p className="font-display text-sm font-semibold text-white">
                  Account & PIN Recovery
                </p>
                <p className="mt-1.5 text-teal-100/90">
                  Trigger a password reset email when online, verify your household identity offline to reset your PIN, or email the Head of Household directly.
                </p>
              </div>

              <ul className="space-y-2 text-teal-100/90">
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span>Encrypted Token Verification</span>
                </li>
                <li className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span>Offline PIN Recovery Supported</span>
                </li>
              </ul>
            </div>
          </div>

          <p className="mt-8 border-t border-white/15 pt-4 text-[11px] text-teal-200/90">
            {resolvedHouseholdName} Security Protocol
          </p>
        </section>

        {/* Right Form Panel */}
        <section className="relative flex flex-col justify-center p-6 sm:p-10 lg:col-span-7 dark:text-slate-100">
          <div className="mb-4 flex justify-between items-center">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Sign In</span>
            </button>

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

          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-700 text-white shrink-0">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-indigo-800 dark:text-indigo-300">
                Self-Service Recovery
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Password & PIN Reset
              </h2>
            </div>
          </div>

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

          <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reset-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Registered Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. name@example.com"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50 transition-colors shadow-sm"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Sending Password Reset Email...' : 'Send Firebase Password Reset Email'}</span>
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-4 flex flex-col items-center gap-2.5 text-center dark:border-slate-800">
            {onPromptEmailAdmin && (
              <button
                type="button"
                onClick={onPromptEmailAdmin}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:underline dark:text-teal-300"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Email Household Admin (Head of Household)</span>
              </button>
            )}
            {onSwitchToPinReset && (
              <button
                type="button"
                onClick={onSwitchToPinReset}
                className="text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              >
                Verify household identity to reset your PIN (works offline)
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:underline dark:text-slate-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Sign In</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
