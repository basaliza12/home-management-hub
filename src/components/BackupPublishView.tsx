import { Download, FlaskConical, HardDrive, Package, Rocket, RotateCcw, SlidersHorizontal, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPublishedProductionState, createSeedState } from '../data/householdCatalog';
import { AccentTheme, CurrencyCode, HubState } from '../types/hub';
import { ExportFormat, exportTableData } from '../utils/exportReport';
import { downloadTextFile, formatMoney, toLocalDateKey } from '../utils/storage';
import { ExportFormatButton } from './ExportFormatButton';
import { PWAInstallButton } from './PWAInstallButton';
import { ACCENT_THEME_OPTIONS } from './SidebarNav';

interface BackupPublishViewProps {
  state: HubState;
  isSysAdmin?: boolean;
  isTestEnvironment?: boolean;
  embeddedInSettings?: boolean;
  onToggleTestEnvironment?: (enabled: boolean) => void;
  onUpdatePreferences: (
    currency: CurrencyCode,
    householdName: string,
    accentTheme: AccentTheme
  ) => void;
  onImportState: (next: HubState) => void;
}

export function BackupPublishView({
  state,
  isSysAdmin = false,
  isTestEnvironment = false,
  embeddedInSettings = false,
  onToggleTestEnvironment,
  onUpdatePreferences,
  onImportState,
}: BackupPublishViewProps) {
  const [householdName, setHouseholdName] = useState(state.preferences.householdName);
  const [currency, setCurrency] = useState<CurrencyCode>(state.preferences.currency);
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(state.preferences.accentTheme);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHouseholdName(state.preferences.householdName);
    setCurrency(state.preferences.currency);
    setAccentTheme(state.preferences.accentTheme);
  }, [
    state.preferences.householdName,
    state.preferences.currency,
    state.preferences.accentTheme,
  ]);

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePreferences(currency, householdName.trim() || 'Family Residence', accentTheme);
    setStatusMessage('Workspace preferences saved.');
    setTimeout(() => setStatusMessage(null), 3000);
  };

  const handleExportJson = () => {
    const filename = `home-hub-backup-${toLocalDateKey()}.json`;
    downloadTextFile(filename, JSON.stringify(state, null, 2), 'application/json');
    setStatusMessage(`Downloaded ${filename}.`);
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleExportHouseholdSummary = (format: ExportFormat) => {
    const totalBillsDue = state.bills.reduce((s, b) => s + b.amountDue, 0);
    const totalBillsPaid = state.bills.reduce((s, b) => s + b.amountPaid, 0);
    const totalExpenses = state.expenses.reduce((s, e) => s + e.amount, 0);
    const headers = ['Section', 'Count / Metric', 'Summary Details'];
    const rows: (string | number)[][] = [
      ['Family Members', state.familyMembers.length, state.familyMembers.map((m) => m.name).join(', ')],
      ['Household Requests', state.requests.length, `${state.requests.filter((r) => r.status === 'Approved' || r.status === 'Purchased' || r.status === 'Closed').length} approved or completed`],
      ['Bills & Utilities', state.bills.length, `Due ${formatMoney(totalBillsDue, state.preferences.currency)} / Paid ${formatMoney(totalBillsPaid, state.preferences.currency)}`],
      ['Recorded Expenses', state.expenses.length, `Total ${formatMoney(totalExpenses, state.preferences.currency)}`],
      ['Household Tasks', state.tasks.length, `${state.tasks.filter((t) => t.status === 'Done').length} completed`],
      ['Calendar Events', state.events.length, `${state.events.length} scheduled family events & birthdays`],
      ['Committee Meetings', (state.meetings ?? []).length, `${(state.meetings ?? []).filter((m) => m.status === 'Completed').length} completed · ${(state.meetings ?? []).length} total`],
      ['Meal Plans', state.meals.length, `${state.meals.filter((m) => m.validated).length} validated by Mum`],
      ['Shopping & Inventory', `${state.shoppingList.length} / ${state.inventory.length}`, `${state.inventory.filter((i) => i.quantity <= i.minThreshold).length} low stock items`],
    ];
    exportTableData(format, {
      filenameBase: `home-hub-household-report-${toLocalDateKey()}`,
      title: `${state.preferences.householdName} - Full Summary Report`,
      subtitle: `Currency: ${state.preferences.currency}`,
      headers,
      rows,
    });
    setStatusMessage(`Exported household report as ${format.toUpperCase()}.`);
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as HubState;
      if (!parsed || !Array.isArray(parsed.requests) || !Array.isArray(parsed.bills)) {
        setStatusMessage('Invalid backup file format. Please choose a Home Management Hub JSON export.');
        return;
      }
      onImportState(parsed);
      setStatusMessage('Backup restored successfully.');
    } catch {
      setStatusMessage('Could not read the selected JSON file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetDemo = () => {
    const fresh = createSeedState();
    onImportState(fresh);
    setHouseholdName(fresh.preferences.householdName);
    setCurrency(fresh.preferences.currency);
    setAccentTheme(fresh.preferences.accentTheme);
    setStatusMessage('Restored default Home Management Hub sample schedule & requests.');
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const handlePublishCleanApp = () => {
    const published = createPublishedProductionState(state);
    onImportState(published);
    setStatusMessage('App published: Purged all test member accounts, test transactions, and mock household data while preserving the System Administrator account and core settings.');
    setTimeout(() => setStatusMessage(null), 4500);
  };

  return (
    <div className="space-y-6">
      {!embeddedInSettings && (
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <HardDrive className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Zero-Cost Static Persistence · Free Hosting Ready
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Backup, Settings &amp; Publishing
            </h1>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs font-medium text-emerald-900 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}

      {isSysAdmin && onToggleTestEnvironment && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                System Administrator Environment Scope
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {isTestEnvironment
                  ? 'Test Environment is ON: System Administrator has full access to all application modules in test mode.'
                  : 'Production Mode is active: System Administrator has full access to all application tabs and governance controls.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onToggleTestEnvironment(!isTestEnvironment)}
            aria-pressed={isTestEnvironment}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isTestEnvironment
                ? 'bg-amber-600 text-white hover:bg-amber-700'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isTestEnvironment ? 'Test Environment: ON (Switch to Production)' : 'Enable Test Environment'}
            </span>
          </button>
        </section>
      )}

      <div className={`grid grid-cols-1 gap-6 ${embeddedInSettings ? '' : 'lg:grid-cols-2'}`}>
        {/* Workspace Preferences (shown standalone; SettingsView already renders preferences) */}
        {!embeddedInSettings && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Household Preferences
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Customize your residence label, display currency, and UI accent color theme.
                </p>
              </div>
            </div>

            <form onSubmit={handleSavePrefs} className="mt-5 space-y-4">
              <div>
                <label htmlFor="pref-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Household Name
                </label>
                <input
                  id="pref-name"
                  type="text"
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pref-currency" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Currency Format
                </label>
                <select
                  id="pref-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                >
                  <option value="UGX">UGX (Ugandan Shillings)</option>
                  <option value="USD">USD (US Dollars)</option>
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Color Theme Accent
                </span>
                <div className="mt-1.5 flex flex-wrap gap-2">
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
                            householdName.trim() || 'Family Residence',
                            opt.id
                          );
                        }}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-700 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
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

              <button
                type="submit"
                className="rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
              >
                Save Preferences
              </button>
            </form>
          </section>
        )}

        {/* JSON Backup & Restore */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
              <Package className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Portable Data Backup &amp; Restore
            </h2>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Household records sync with your Firebase Cloud database alongside offline-resilient browser persistence. Export a full JSON snapshot anytime to archive records or migrate between environments.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Full Backup (.json)</span>
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restore from Backup</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Sample Data</span>
            </button>

            <button
              type="button"
              onClick={handlePublishCleanApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
            >
              <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Publish App (Keep System Admin Only &amp; Clean Data)</span>
            </button>

            <ExportFormatButton label="Report" onExport={handleExportHouseholdSummary} />

            <PWAInstallButton />
          </div>
        </section>
      </div>

      {/* Free Deployment Checklist */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
            <Rocket className="h-4 w-4" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            GitHub Safe Sync &amp; Domain Publishing Workflow
          </h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <div>
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Safe GitHub Push &amp; CI Check
            </p>
            <p className="mt-1.5">
              Hardened <code className="font-mono text-slate-800 dark:text-slate-200">.gitignore</code> rules block local{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">.env</code> keys and credentials from commits, while{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">.github/workflows/ci-build.yml</code> runs TypeScript lint &amp; production build checks on every push before your domain updates:
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-100 dark:bg-slate-800 p-2 font-mono text-[11px] text-slate-800 dark:text-slate-200">
              git status &amp;&amp; git add -A &amp;&amp; git commit -m &quot;Update household hub&quot; &amp;&amp; git push origin main
            </pre>
          </div>

          <div>
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Firebase Hosting &amp; Rules
            </p>
            <p className="mt-1.5">
              This app is configured with <code className="font-mono text-slate-800 dark:text-slate-200">firebase.json</code>,{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">.firebaserc</code>, and{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">firestore.indexes.json</code> for publishing to{' '}
              <span className="font-semibold text-teal-900 dark:text-teal-300">*.web.app</span>. Run{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">npm run deploy:hosting</code> after signing in with Firebase CLI.
            </p>
          </div>

          <div>
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              3. Published Domain Auto-Deploy
            </p>
            <p className="mt-1.5">
              Includes <code className="font-mono text-slate-800 dark:text-slate-200">vercel.json</code>,{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">netlify.toml</code>, and AI Studio GitHub export support. Pushing your exported code to your linked GitHub{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">main</code> branch automatically rebuilds and updates your live domain.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
