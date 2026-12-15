import {
  BarChart3,
  BellRing,
  Check,
  Clock,
  Landmark,
  PieChart as PieChartIcon,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ColorMode,
  CurrencyCode,
  FamilyMember,
  SaccoDepositEntry,
  SaccoLoanEntry,
  SaccoMemberWallet,
} from '../types/hub';
import { getDepositStatusForSaccoWeek, getSaccoIsoWeekInfo } from '../utils/notifications';
import { formatMoney } from '../utils/storage';

const EQUITY_PALETTE = [
  '#0f766e', // deep teal
  '#d97706', // amber gold
  '#4f46e5', // indigo
  '#059669', // emerald
  '#0284c7', // sky blue
  '#db2777', // rose
  '#7c3aed', // violet
  '#ea580c', // warm orange
];

function formatCompactMoney(value: number, currency: CurrencyCode): string {
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const prefix = currency === 'USD' ? '$' : '';
  if (abs >= 1_000_000) return `${prefix}${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${prefix}${Math.round(value / 1_000)}k`;
  return `${prefix}${value}`;
}

export function SaccoCashflowEquityWidget({
  wallets,
  deposits,
  loans,
  currency,
  currentWeek,
  totalPoolSavings,
  colorMode = 'light',
}: {
  wallets: SaccoMemberWallet[];
  deposits: SaccoDepositEntry[];
  loans: SaccoLoanEntry[];
  currency: CurrencyCode;
  currentWeek: number;
  totalPoolSavings: number;
  colorMode?: ColorMode;
}) {
  const [chartTab, setChartTab] = useState<'cashflow' | 'equity'>('cashflow');
  const isDark = colorMode === 'dark';
  const gridStroke = isDark ? '#334155' : '#e2e8f0';
  const axisColor = isDark ? '#94a3b8' : '#64748b';

  const weeklyCashflowData = useMemo(() => {
    const startWk = Math.max(1, currentWeek - 7);
    const weeks: number[] = [];
    for (let wk = startWk; wk <= currentWeek; wk++) {
      weeks.push(wk);
    }

    return weeks.map((wk) => {
      const weekDeposits = deposits
        .filter((d) => {
          const dWk = d.weekNumber ?? getSaccoIsoWeekInfo(new Date(d.date)).weekNumber;
          return dWk === wk && d.status === 'Approved';
        })
        .reduce((s, d) => s + d.amount, 0);

      const weekPending = deposits
        .filter((d) => {
          const dWk = d.weekNumber ?? getSaccoIsoWeekInfo(new Date(d.date)).weekNumber;
          return dWk === wk && d.status === 'Pending';
        })
        .reduce((s, d) => s + d.amount, 0);

      let weekLoansOut = 0;
      let weekRepayments = 0;

      for (const l of loans) {
        if (l.status === 'Approved' || l.status === 'Disbursed' || l.status === 'Repaid') {
          const loanDate = (l.approvedAt ?? l.createdAt).slice(0, 10);
          const lWk = getSaccoIsoWeekInfo(new Date(loanDate)).weekNumber;
          if (lWk === wk) weekLoansOut += l.amountRequested;
        }
        if (l.repayments && l.repayments.length > 0) {
          for (const rep of l.repayments) {
            const rWk = getSaccoIsoWeekInfo(new Date(rep.date)).weekNumber;
            if (rWk === wk) weekRepayments += rep.amountPaid;
          }
        }
      }

      return {
        weekLabel: `Wk ${wk}`,
        weekNumber: wk,
        verifiedDeposits: weekDeposits,
        pendingPop: weekPending,
        loansDisbursed: weekLoansOut,
        repayments: weekRepayments,
      };
    });
  }, [deposits, loans, currentWeek]);

  const equityData = useMemo(() => {
    const positive = wallets
      .filter((w) => w.availableBalance > 0)
      .sort((a, b) => b.availableBalance - a.availableBalance)
      .map((w, idx) => ({
        memberId: w.memberId,
        name: w.memberName,
        walletNumber: w.walletNumber,
        value: w.availableBalance,
        pct: totalPoolSavings > 0 ? Math.round((w.availableBalance / totalPoolSavings) * 1000) / 10 : 0,
        color: EQUITY_PALETTE[idx % EQUITY_PALETTE.length],
      }));

    if (positive.length === 0) {
      return [
        {
          memberId: 'empty',
          name: 'No Verified Deposits Yet',
          walletNumber: '-',
          value: 1,
          pct: 100,
          color: isDark ? '#334155' : '#cbd5e1',
        },
      ];
    }
    return positive;
  }, [wallets, totalPoolSavings, isDark]);

  const windowStats = useMemo(() => {
    const total8WkDeposits = weeklyCashflowData.reduce((s, w) => s + w.verifiedDeposits, 0);
    const total8WkRepayments = weeklyCashflowData.reduce((s, w) => s + w.repayments, 0);
    const total8WkLoans = weeklyCashflowData.reduce((s, w) => s + w.loansDisbursed, 0);
    return { total8WkDeposits, total8WkRepayments, total8WkLoans };
  }, [weeklyCashflowData]);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs transition-all duration-300 hover:shadow-md flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 shrink-0">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              Cooperative Cashflow &amp; Equity Analytics
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              8-week deposit inflows vs. 0% loan velocity and verified member equity shares
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setChartTab('cashflow')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              chartTab === 'cashflow'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Cashflow</span>
          </button>
          <button
            type="button"
            onClick={() => setChartTab('equity')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              chartTab === 'equity'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <PieChartIcon className="h-3.5 w-3.5" />
            <span>Member Equity</span>
          </button>
        </div>
      </header>

      <div className="p-5 space-y-4">
        {/* Mini 8-week summary strip */}
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">8-Wk Verified Inflow</span>
            <strong className="font-display text-sm sm:text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
              {formatMoney(windowStats.total8WkDeposits, currency)}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">8-Wk 0% Loans Out</span>
            <strong className="font-display text-sm sm:text-base font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
              {formatMoney(windowStats.total8WkLoans, currency)}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">8-Wk Loan Repaid</span>
            <strong className="font-display text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(windowStats.total8WkRepayments, currency)}
            </strong>
          </div>
        </div>

        {chartTab === 'cashflow' ? (
          <div className="space-y-3">
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyCashflowData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="weekLabel" stroke={axisColor} fontSize={11} />
                  <YAxis
                    tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                    stroke={axisColor}
                    fontSize={11}
                    width={54}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      const row = payload[0].payload as (typeof weeklyCashflowData)[number];
                      return (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-xl text-xs space-y-1.5">
                          <div className="font-bold text-slate-900 dark:text-slate-100">{label} Cashflow</div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-teal-700 dark:text-teal-400">Verified Deposits</span>
                            <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                              {formatMoney(row.verifiedDeposits, currency)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-amber-700 dark:text-amber-400">Pending POP</span>
                            <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                              {formatMoney(row.pendingPop, currency)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-emerald-700 dark:text-emerald-400">Loan Repayments</span>
                            <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                              {formatMoney(row.repayments, currency)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-indigo-700 dark:text-indigo-400">0% Loans Disbursed</span>
                            <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                              {formatMoney(row.loansDisbursed, currency)}
                            </strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="verifiedDeposits" name="Verified Deposits" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="repayments" name="Loan Repayments" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="loansDisbursed" name="0% Loans Disbursed" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-teal-700" />
                Verified Weekly Deposits
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                Loan Repayments
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600" />
                0% Loans Disbursed
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-center">
            <div className="md:col-span-6 h-[250px] relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={equityData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={3}
                  >
                    {equityData.map((item) => (
                      <Cell
                        key={item.memberId}
                        fill={item.color}
                        stroke={isDark ? '#0f172a' : '#ffffff'}
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload as (typeof equityData)[number];
                      if (d.memberId === 'empty') return null;
                      return (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-xl text-xs space-y-1">
                          <div className="font-bold text-slate-900 dark:text-slate-100">{d.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">{d.walletNumber}</div>
                          <div className="font-display font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                            {formatMoney(d.value, currency)} ({d.pct}%)
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] font-medium text-slate-400">Total Equity</span>
                <strong className="font-display text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(totalPoolSavings, currency)}
                </strong>
              </div>
            </div>

            <div className="md:col-span-6 space-y-2 max-h-[250px] overflow-y-auto pr-1">
              {equityData.map((item) => (
                <div
                  key={item.memberId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-slate-100 truncate">{item.name}</p>
                      <p className="font-mono text-[10px] text-slate-400 truncate">{item.walletNumber}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {item.memberId === 'empty' ? formatMoney(0, currency) : formatMoney(item.value, currency)}
                    </p>
                    <p className="font-mono text-[10px] font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                      {item.memberId === 'empty' ? '0%' : `${item.pct}% share`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function SaccoComplianceMatrixWidget({
  members,
  deposits,
  currentWeek,
  currentIsoYear,
  activeMemberId,
  canManageReminders,
  onQuickLogWeek,
  onNudgeMember,
}: {
  members: FamilyMember[];
  deposits: SaccoDepositEntry[];
  currentWeek: number;
  currentIsoYear: number;
  activeMemberId?: string;
  canManageReminders: boolean;
  onQuickLogWeek: (weekNumber: number) => void;
  onNudgeMember?: (member: FamilyMember) => void;
}) {
  const recentWeeks = useMemo(() => {
    const start = Math.max(1, currentWeek - 7);
    const list: number[] = [];
    for (let w = start; w <= currentWeek; w++) {
      list.push(w);
    }
    return list;
  }, [currentWeek]);

  const rows = useMemo(() => {
    return members.map((m) => {
      const cells = recentWeeks.map((wk) => {
        const status = getDepositStatusForSaccoWeek(m.id, deposits, wk, currentIsoYear);
        return { wk, status };
      });
      const loggedCount = cells.filter((c) => c.status === 'Approved' || c.status === 'Pending').length;
      const compliancePct = recentWeeks.length > 0 ? Math.round((loggedCount / recentWeeks.length) * 100) : 0;
      const currentStatus = cells[cells.length - 1]?.status ?? 'Missing';
      return { member: m, cells, loggedCount, compliancePct, currentStatus };
    });
  }, [members, deposits, recentWeeks, currentIsoYear]);

  const overallCompliancePct = useMemo(() => {
    if (rows.length === 0) return 0;
    const sum = rows.reduce((s, r) => s + r.compliancePct, 0);
    return Math.round(sum / rows.length);
  }, [rows]);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs transition-all duration-300 hover:shadow-md flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Weekly Contribution Compliance Matrix
              </h3>
              <span className="rounded-md bg-teal-100 dark:bg-teal-950/70 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300 tabular-nums">
                {overallCompliancePct}% Avg Compliance
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Rolling {recentWeeks.length}-week attendance across Weeks {recentWeeks[0]}–{recentWeeks[recentWeeks.length - 1]}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
            Verified
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-teal-500" />
            POP Queued
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-300 dark:bg-amber-700" />
            Due
          </span>
        </div>
      </header>

      <div className="p-5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              <th className="py-2 pr-3 font-semibold">Member</th>
              {recentWeeks.map((wk) => (
                <th
                  key={wk}
                  className={`px-1.5 py-2 text-center font-mono ${
                    wk === currentWeek ? 'text-amber-700 dark:text-amber-400 font-bold' : ''
                  }`}
                >
                  W{wk}
                </th>
              ))}
              <th className="pl-3 py-2 text-right font-semibold">Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {rows.map(({ member, cells, compliancePct, currentStatus }) => {
              const isSelf = member.id === activeMemberId;
              return (
                <tr key={member.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[140px]">
                        {member.name}
                      </span>
                      {canManageReminders && currentStatus === 'Missing' && onNudgeMember && (
                        <button
                          type="button"
                          onClick={() => onNudgeMember(member)}
                          title={`Send Week ${currentWeek} reminder to ${member.name}`}
                          className="rounded bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-200 shrink-0"
                        >
                          <BellRing className="inline h-2.5 w-2.5 mr-0.5" />
                          Nudge
                        </button>
                      )}
                    </div>
                  </td>

                  {cells.map(({ wk, status }) => (
                    <td key={wk} className="px-1.5 py-2 text-center">
                      {status === 'Approved' ? (
                        <span
                          title={`Week ${wk}: Verified Paid`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : status === 'Pending' ? (
                        <span
                          title={`Week ${wk}: POP Pending Treasurer Verification`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300"
                        >
                          <Clock className="h-3 w-3" />
                        </span>
                      ) : isSelf ? (
                        <button
                          type="button"
                          onClick={() => onQuickLogWeek(wk)}
                          title={`Log Week ${wk} deposit tier & POP`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-dashed border-amber-400 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition-colors"
                        >
                          +
                        </button>
                      ) : (
                        <span
                          title={`Week ${wk}: Tier Not Yet Logged`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-400"
                        >
                          —
                        </span>
                      )}
                    </td>
                  ))}

                  <td className="pl-3 py-2 text-right font-mono font-bold tabular-nums">
                    <span
                      className={
                        compliancePct >= 75
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : compliancePct >= 40
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {compliancePct}%
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function SaccoDividendEstimatorWidget({
  wallets,
  totalPoolSavings,
  currency,
}: {
  wallets: SaccoMemberWallet[];
  totalPoolSavings: number;
  currency: CurrencyCode;
}) {
  const [projectedSurplus, setProjectedSurplus] = useState<string>('500000');

  const calculation = useMemo(() => {
    const gross = Math.max(0, Number(projectedSurplus) || 0);
    const reserveRetention = Math.round(gross * 0.05); // Article 7 mandatory 5% emergency reserve
    const distributablePool = Math.max(0, gross - reserveRetention);

    const rows = wallets
      .slice()
      .sort((a, b) => b.availableBalance - a.availableBalance)
      .map((w) => {
        const shareRatio = totalPoolSavings > 0 ? w.availableBalance / totalPoolSavings : 0;
        const projectedPayout = Math.round(distributablePool * shareRatio);
        return {
          memberId: w.memberId,
          memberName: w.memberName,
          walletNumber: w.walletNumber,
          verifiedSavings: w.availableBalance,
          sharePct: Math.round(shareRatio * 1000) / 10,
          projectedPayout,
        };
      });

    return { gross, reserveRetention, distributablePool, rows };
  }, [projectedSurplus, wallets, totalPoolSavings]);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs transition-all duration-300 hover:shadow-md flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 shrink-0">
            <Landmark className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Year-End Surplus &amp; Dividend Estimator
              </h3>
              <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                Article 7 Model
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Retains mandatory 5% emergency reserve and distributes 95% proportionally by verified wallet share
            </p>
          </div>
        </div>
      </header>

      <div className="p-5 space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Projected Cooperative Earnings / Bank Surplus ({currency})
            </label>
            <input
              type="number"
              min="0"
              step="50000"
              value={projectedSurplus}
              onChange={(e) => setProjectedSurplus(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-bold text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none tabular-nums"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[250000, 500000, 1000000, 2500000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setProjectedSurplus(String(preset))}
                className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors tabular-nums ${
                  Number(projectedSurplus) === preset
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {formatCompactMoney(preset, currency)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
            <span className="text-[10px] text-slate-500 block">Gross Surplus</span>
            <strong className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatMoney(calculation.gross, currency)}
            </strong>
          </div>
          <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-3">
            <span className="text-[10px] text-amber-800 dark:text-amber-300 block">5% Reserve Retention</span>
            <strong className="font-display text-sm font-bold text-amber-900 dark:text-amber-200 tabular-nums">
              {formatMoney(calculation.reserveRetention, currency)}
            </strong>
          </div>
          <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-3">
            <span className="text-[10px] text-emerald-800 dark:text-emerald-300 block">95% Member Payout</span>
            <strong className="font-display text-sm font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
              {formatMoney(calculation.distributablePool, currency)}
            </strong>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 font-semibold">Member Wallet</th>
                <th className="px-3 py-2 text-right font-semibold">Verified Pool</th>
                <th className="px-3 py-2 text-right font-semibold">Share %</th>
                <th className="px-3 py-2 text-right font-semibold">Est. Dividend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {calculation.rows.map((r) => (
                <tr key={r.memberId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-3 py-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 block">{r.memberName}</span>
                    <span className="font-mono text-[10px] text-slate-400">{r.walletNumber}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatMoney(r.verifiedSavings, currency)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {r.sharePct}%
                  </td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{formatMoney(r.projectedPayout, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
