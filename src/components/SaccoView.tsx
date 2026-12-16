import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Coins,
  CreditCard,
  Crown,
  Download,
  Eye,
  FileCheck,
  FileText,
  History,
  Landmark,
  LayoutGrid,
  Paperclip,
  PartyPopper,
  PiggyBank,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Target,
  Trophy,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDadMember, isMumMember } from '../data/householdCatalog';
import {
  ColorMode,
  CurrencyCode,
  FamilyMember,
  MemberNotification,
  ProofAttachment,
  SaccoDepositEntry,
  SaccoLoanEntry,
  SaccoLoanRepayment,
  SaccoMemberWallet,
  SaccoSavingsGoal,
  SaccoWalletTransaction,
} from '../types/hub';
import {
  exportSaccoExecutiveAuditPdf,
  exportSaccoMemberWeeklyPdf,
} from '../utils/exportReport';
import {
  getDepositStatusForSaccoWeek,
  getSaccoIsoWeekInfo,
} from '../utils/notifications';
import { ensureHouseholdSaccoWallets } from '../utils/saccoWallets';
import { formatMoney } from '../utils/storage';
import { MemberAvatar } from './MemberAvatar';
import {
  SaccoCashflowEquityWidget,
  SaccoComplianceMatrixWidget,
  SaccoDividendEstimatorWidget,
} from './SaccoAnalyticsWidgets';

interface SaccoViewProps {
  members: FamilyMember[];
  activeMember?: FamilyMember;
  currency: CurrencyCode;
  colorMode?: ColorMode;
  householdName?: string;
  deposits?: SaccoDepositEntry[];
  goals?: SaccoSavingsGoal[];
  loans?: SaccoLoanEntry[];
  wallets?: SaccoMemberWallet[];
  notifications?: MemberNotification[];
  browserNotificationPermission?: NotificationPermission | 'unsupported';
  onEnableBrowserNotifications?: () => Promise<NotificationPermission | 'unsupported'>;
  onSendWeeklyReminders?: (targetMemberId?: string) => void;
  onSyncWallets?: () => void;
  onAddDeposit: (input: {
    memberId: string;
    amount: number;
    paymentMethod: SaccoDepositEntry['paymentMethod'];
    weekNumber?: number;
    tierLabel?: string;
    reference?: string;
    proofs?: ProofAttachment[];
    notes?: string;
  }) => void;
  onVerifyDeposit?: (depositId: string, status: 'Approved' | 'Pending') => void;
  onAddGoal: (input: {
    title: string;
    targetAmount: number;
    deadline?: string;
    description?: string;
  }) => void;
  onContributeGoal: (goalId: string, amount: number) => void;
  onAddLoan: (input: {
    amountRequested: number;
    purpose: string;
  }) => void;
  onRepayLoan?: (
    loanId: string,
    input: {
      amountPaid: number;
      paymentMethod: SaccoLoanRepayment['paymentMethod'];
      reference?: string;
      proofs: ProofAttachment[];
      notes?: string;
    }
  ) => void;
  onUpdateLoanStatus: (loanId: string, status: SaccoLoanEntry['status'], reason?: string) => void;
  onReportError?: (error: unknown) => void;
}

// Weekly Savings Tiers between UGX 5,000 and UGX 50,000
const WEEKLY_TIERS = [
  { id: 'tier-1', name: 'Tier 1 (Starter)', amount: 5000, badge: 'Starter' },
  { id: 'tier-2', name: 'Tier 2 (Bronze)', amount: 10000, badge: 'Bronze' },
  { id: 'tier-3', name: 'Tier 3 (Silver)', amount: 20000, badge: 'Silver' },
  { id: 'tier-4', name: 'Tier 4 (Gold)', amount: 30000, badge: 'Gold' },
  { id: 'tier-5', name: 'Tier 5 (Platinum)', amount: 40000, badge: 'Platinum' },
  { id: 'tier-6', name: 'Tier 6 (Diamond)', amount: 50000, badge: 'Diamond' },
];

function getWeekNumber(date = new Date()): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function AnimatedCurrency({
  amount,
  currency,
  className = '',
  prefix = '',
  duration = 700,
}: {
  amount: number;
  currency: CurrencyCode;
  className?: string;
  prefix?: string;
  duration?: number;
}) {
  const [displayValue, setDisplayValue] = useState(amount);
  const prevRef = useRef(amount);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = amount;
    if (startVal === endVal) {
      setDisplayValue(endVal);
      return;
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      prevRef.current = endVal;
      setDisplayValue(endVal);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startVal + (endVal - startVal) * eased);
      setDisplayValue(current);
      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        prevRef.current = endVal;
        setDisplayValue(endVal);
      }
    };
    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [amount, duration]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatMoney(displayValue, currency)}
    </span>
  );
}

function AnimatedProgressBar({
  percentage,
  barClassName = 'bg-teal-600',
  trackClassName = 'bg-slate-200/80 dark:bg-slate-800',
  heightClassName = 'h-2',
  label,
}: {
  percentage: number;
  barClassName?: string;
  trackClassName?: string;
  heightClassName?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const [widthPct, setWidthPct] = useState(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => setWidthPct(clamped));
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  return (
    <div
      className={`w-full overflow-hidden rounded-full ${trackClassName} ${heightClassName}`}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress'}
    >
      <div
        className={`${heightClassName} rounded-full transition-[width] duration-700 ease-out ${barClassName}`}
        style={{ width: `${widthPct}%` }}
      />
    </div>
  );
}

function SaccoWidget({
  title,
  subtitle,
  icon,
  iconClassName = 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
  badge,
  actions,
  defaultCollapsed = false,
  className = '',
  children,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  iconClassName?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  defaultCollapsed?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  return (
    <section
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs transition-all duration-300 hover:shadow-md flex flex-col ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 ${iconClassName}`}>
            {icon}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {title}
              </h3>
              {badge}
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {actions}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>
      {!collapsed && <div className="p-5 flex-1">{children}</div>}
    </section>
  );
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rotation: number;
  vRot: number;
  color: string;
  opacity: number;
  shape: 'rect' | 'circle' | 'ribbon';
  wobblePhase: number;
}

const CONFETTI_COLORS = [
  '#d97706', // amber gold
  '#0f766e', // sacco teal
  '#10b981', // emerald
  '#f59e0b', // bright gold
  '#4f46e5', // indigo
  '#ec4899', // festive rose
  '#06b6d4', // cyan
];

function ConfettiBurstOverlay({ burstKey }: { burstKey: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstKey <= 0) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const W = window.innerWidth;
    const H = window.innerHeight;
    const particles: ConfettiParticle[] = [];

    const spawnCannon = (originX: number, originY: number, angleCenter: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = angleCenter + (Math.random() - 0.5) * 0.95;
        const speed = 7 + Math.random() * 11;
        const shapes: ConfettiParticle['shape'][] = ['rect', 'circle', 'ribbon'];
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          w: 6 + Math.random() * 6,
          h: 4 + Math.random() * 8,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.24,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          opacity: 1,
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          wobblePhase: Math.random() * Math.PI * 2,
        });
      }
    };

    // Dual lower-corner cannons + center celebratory shower
    spawnCannon(W * 0.18, H * 0.78, -Math.PI * 0.35, 55);
    spawnCannon(W * 0.82, H * 0.78, -Math.PI * 0.65, 55);
    spawnCannon(W * 0.5, H * 0.35, -Math.PI * 0.5, 45);

    let rafId = 0;
    const startTime = performance.now();

    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, W, H);

      let alive = 0;
      for (const p of particles) {
        p.vy += 0.24; // gravity
        p.vx *= 0.988; // air drag
        p.vy *= 0.992;
        p.wobblePhase += 0.12;
        p.x += p.vx + Math.sin(p.wobblePhase) * 0.6;
        p.y += p.vy;
        p.rotation += p.vRot;

        if (elapsed > 1900) {
          p.opacity = Math.max(0, p.opacity - 0.025);
        }

        if (p.opacity > 0.01 && p.y < H + 40) {
          alive++;
          ctx.save();
          ctx.globalAlpha = p.opacity;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;

          if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.w * 0.42, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.shape === 'ribbon') {
            ctx.fillRect(-p.w * 0.7, -p.h * 0.22, p.w * 1.4, p.h * 0.44);
          } else {
            ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          }
          ctx.restore();
        }
      }

      if (alive > 0 && elapsed < 4200) {
        rafId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, W, H);
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [burstKey]);

  if (burstKey <= 0) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100]"
    />
  );
}

export function SaccoView({
  members,
  activeMember,
  currency,
  colorMode = 'light',
  householdName,
  deposits = [],
  goals = [],
  loans = [],
  wallets = [],
  notifications = [],
  browserNotificationPermission = 'default',
  onEnableBrowserNotifications,
  onSendWeeklyReminders,
  onSyncWallets,
  onAddDeposit,
  onVerifyDeposit,
  onAddGoal,
  onContributeGoal,
  onAddLoan,
  onRepayLoan,
  onUpdateLoanStatus,
  onReportError,
}: SaccoViewProps) {
  const currentWeekInfo = useMemo(() => getSaccoIsoWeekInfo(new Date()), []);
  const currentCalWeek = currentWeekInfo.weekNumber;
  const [subTab, setSubTab] = useState<
    'overview' | 'wallets' | 'loans' | 'analytics' | 'charter'
  >('overview');

  // Modals
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [repayLoanTarget, setRepayLoanTarget] = useState<SaccoLoanEntry | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayMethod, setRepayMethod] = useState<SaccoLoanRepayment['paymentMethod']>('Mobile Money');
  const [repayRef, setRepayRef] = useState('');
  const [repayNotes, setRepayNotes] = useState('');
  const [repayProofs, setRepayProofs] = useState<ProofAttachment[]>([]);
  const [repayUploadError, setRepayUploadError] = useState<string | null>(null);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [popViewerAttachment, setPopViewerAttachment] = useState<ProofAttachment | null>(null);

  // Selected wallet member (defaults to activeMember if wallet holder, else first household member)
  const [selectedWalletMemberId, setSelectedWalletMemberId] = useState<string>(
    activeMember?.id ?? members[0]?.id ?? ''
  );

  // Directory, Loans & Audit Filters
  const [walletSearch, setWalletSearch] = useState('');
  const [walletStatusFilter, setWalletStatusFilter] = useState<'all' | 'due' | 'logged'>('all');
  const [loanStatusFilter, setLoanStatusFilter] = useState<'all' | 'needs-action' | 'active' | 'repaid'>('all');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'All' | SaccoWalletTransaction['type']>('All');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [walletSyncNotice, setWalletSyncNotice] = useState<string | null>(null);

  // Weekly Payments Report State
  const [reportMemberId, setReportMemberId] = useState<string>(
    activeMember?.id ?? members[0]?.id ?? ''
  );
  const [reportWeekFrom, setReportWeekFrom] = useState<number>(1);
  const [reportWeekTo, setReportWeekTo] = useState<number>(52);
  const [reportStatusFilter, setReportStatusFilter] = useState<'All' | 'Approved' | 'Pending'>('All');
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  // Deposit Form State (Weekly model)
  const [depositTargetMemberId, setDepositTargetMemberId] = useState<string>(
    activeMember?.role !== 'System Administrator'
      ? activeMember?.id ?? members[0]?.id ?? ''
      : members[0]?.id ?? ''
  );
  const [selectedTier, setSelectedTier] = useState<number>(20000);
  const [customAmount, setCustomAmount] = useState('');
  const [isCustomTier, setIsCustomTier] = useState(false);
  const [depositWeek, setDepositWeek] = useState(currentCalWeek);
  const [depositMethod, setDepositMethod] = useState<SaccoDepositEntry['paymentMethod']>('Mobile Money');
  const [depositRef, setDepositRef] = useState('');
  const [depositNotes, setDepositNotes] = useState('');
  const [uploadedProofs, setUploadedProofs] = useState<ProofAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [depositNotice, setDepositNotice] = useState<string | null>(null);

  // Goal Form State
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [goalDesc, setGoalDesc] = useState('');
  const [goalNotice, setGoalNotice] = useState<string | null>(null);

  // Contribute Goal State
  const [contributeGoalId, setContributeGoalId] = useState<string | null>(null);
  const [contributeAmount, setContributeAmount] = useState('');

  // Loan Form State (0% Interest-Free, No Guarantor, No Fixed Repayment Period)
  const [loanAmount, setLoanAmount] = useState('');
  const [loanPurpose, setLoanPurpose] = useState('');
  const [loanNotice, setLoanNotice] = useState<string | null>(null);

  // Articles search state
  const [articlesSearch, setArticlesSearch] = useState('');
  const [expandedArticle, setExpandedArticle] = useState<number | null>(1);

  // Celebratory Confetti State for Achieved Goals
  const [confettiBurstKey, setConfettiBurstKey] = useState(0);
  const [achievedGoalBanner, setAchievedGoalBanner] = useState<{
    title: string;
    targetAmount: number;
  } | null>(null);
  const prevGoalCompletedRef = useRef<Record<string, boolean> | null>(null);

  const triggerGoalCelebration = useCallback((goal: SaccoSavingsGoal) => {
    setConfettiBurstKey((k) => k + 1);
    setAchievedGoalBanner({
      title: goal.title,
      targetAmount: goal.targetAmount,
    });
  }, []);

  useEffect(() => {
    const currentStatusMap: Record<string, boolean> = {};
    for (const g of goals) {
      currentStatusMap[g.id] = g.targetAmount > 0 && g.currentAmount >= g.targetAmount;
    }

    if (prevGoalCompletedRef.current === null) {
      prevGoalCompletedRef.current = currentStatusMap;
      return;
    }

    const newlyCompleted = goals.find(
      (g) =>
        g.targetAmount > 0 &&
        g.currentAmount >= g.targetAmount &&
        !prevGoalCompletedRef.current?.[g.id]
    );
    prevGoalCompletedRef.current = currentStatusMap;

    if (newlyCompleted) {
      triggerGoalCelebration(newlyCompleted);
    }
  }, [goals, triggerGoalCelebration]);

  // Escape-key dismissal across all Sacco modals
  useEffect(() => {
    const anyModalOpen =
      depositModalOpen ||
      goalModalOpen ||
      loanModalOpen ||
      Boolean(repayLoanTarget) ||
      statementModalOpen ||
      reportModalOpen ||
      Boolean(popViewerAttachment) ||
      Boolean(contributeGoalId);
    if (!anyModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (popViewerAttachment) {
        setPopViewerAttachment(null);
        return;
      }
      if (contributeGoalId) {
        setContributeGoalId(null);
        return;
      }
      setDepositModalOpen(false);
      setGoalModalOpen(false);
      setLoanModalOpen(false);
      setRepayLoanTarget(null);
      setStatementModalOpen(false);
      setReportModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    depositModalOpen,
    goalModalOpen,
    loanModalOpen,
    repayLoanTarget,
    statementModalOpen,
    reportModalOpen,
    popViewerAttachment,
    contributeGoalId,
  ]);

  // Quick Loan Repayment Estimator Calculator State (0% Interest-Free)
  const [estPrincipal, setEstPrincipal] = useState<string>('250000');
  const [estMode, setEstMode] = useState<'by-installment' | 'by-duration'>('by-installment');
  const [estCadence, setEstCadence] = useState<'weekly' | 'monthly'>('weekly');
  const [estInstallment, setEstInstallment] = useState<string>('25000');
  const [estPeriods, setEstPeriods] = useState<number>(10);

  // Key Member Roles
  const dadMember = useMemo(() => members.find((m) => isDadMember(m)), [members]);
  const mumMember = useMemo(() => members.find((m) => isMumMember(m)), [members]);

  const isCurrentActiveDad = isDadMember(activeMember);
  const isCurrentActiveMum = isMumMember(activeMember);
  const isSysAdmin = activeMember?.role === 'System Administrator';
  const canInspectOtherReports = isCurrentActiveDad || isCurrentActiveMum || isSysAdmin;

  // Weekly Sacco Tier Compliance & Push Reminder Status
  const [reminderPushNotice, setReminderPushNotice] = useState<string | null>(null);
  const memberWeekStatusMap = useMemo(() => {
    const map: Record<string, 'Approved' | 'Pending' | 'Missing'> = {};
    for (const m of members) {
      map[m.id] = getDepositStatusForSaccoWeek(
        m.id,
        deposits,
        currentWeekInfo.weekNumber,
        currentWeekInfo.isoYear
      );
    }
    return map;
  }, [members, deposits, currentWeekInfo.weekNumber, currentWeekInfo.isoYear]);

  const missingWeeklyMembers = useMemo(
    () => members.filter((m) => memberWeekStatusMap[m.id] === 'Missing'),
    [members, memberWeekStatusMap]
  );

  const isActiveMemberMissingThisWeek = Boolean(
    activeMember && !isSysAdmin && memberWeekStatusMap[activeMember.id] === 'Missing'
  );

  const pushedWeekMemberIds = useMemo(() => {
    const set = new Set<string>();
    for (const n of notifications) {
      if (
        n.category === 'sacco' &&
        n.dedupeKey &&
        n.dedupeKey.includes(currentWeekInfo.weekKey)
      ) {
        if (Array.isArray(n.recipientMemberIds)) {
          n.recipientMemberIds.forEach((id) => set.add(id));
        }
      }
    }
    return set;
  }, [notifications, currentWeekInfo.weekKey]);

  // Persisted & Auto-Provisioned Individual Sacco Member Wallets (including Head of Household)
  const memberWallets = useMemo<SaccoMemberWallet[]>(
    () => ensureHouseholdSaccoWallets(members, wallets, deposits, loans),
    [members, wallets, deposits, loans]
  );

  const walletByMemberId = useMemo(() => {
    const map: Record<string, SaccoMemberWallet> = {};
    for (const w of memberWallets) {
      map[w.memberId] = w;
    }
    return map;
  }, [memberWallets]);

  // Balances calculation (kept in sync with verified deposits)
  const memberBalances = useMemo(() => {
    const map: Record<string, { total: number; count: number; lastDate?: string }> = {};
    for (const m of members) {
      map[m.id] = { total: 0, count: 0 };
    }
    for (const d of deposits) {
      if (d.status === 'Approved') {
        if (!map[d.memberId]) {
          map[d.memberId] = { total: 0, count: 0 };
        }
        map[d.memberId].total += d.amount;
        map[d.memberId].count += 1;
        if (!map[d.memberId].lastDate || d.date > map[d.memberId].lastDate!) {
          map[d.memberId].lastDate = d.date;
        }
      }
    }
    return map;
  }, [members, deposits]);

  const totalPoolSavings = useMemo(() => {
    return Object.values(memberBalances).reduce((s, acc) => s + acc.total, 0);
  }, [memberBalances]);

  const totalOutstandingLoans = useMemo(() => {
    return loans
      .filter((l) => l.status === 'Approved' || l.status === 'Disbursed')
      .reduce((s, l) => s + Math.max(0, l.amountRequested - (l.amountRepaid ?? 0)), 0);
  }, [loans]);

  const pendingDepositsCount = useMemo(() => {
    return deposits.filter((d) => d.status === 'Pending').length;
  }, [deposits]);

  const reserveFund = Math.round(totalPoolSavings * 0.05);
  const netLiquidity = Math.max(0, totalPoolSavings - totalOutstandingLoans);

  const myWallet = activeMember ? walletByMemberId[activeMember.id] : undefined;
  const mySavings = myWallet?.availableBalance ?? 0;
  const myDepositsCount = activeMember ? memberBalances[activeMember.id]?.count ?? 0 : 0;

  const activeInspectedWalletId =
    selectedWalletMemberId && walletByMemberId[selectedWalletMemberId]
      ? selectedWalletMemberId
      : activeMember?.id ?? members[0]?.id ?? '';
  const inspectedWallet = walletByMemberId[activeInspectedWalletId];

  const loanEstimate = useMemo(() => {
    const principal = Math.max(0, Number(estPrincipal) || 0);
    const maxCreditCapacity = mySavings * 3;
    const withinCreditLimit = principal === 0 || principal <= maxCreditCapacity || Boolean(activeMember?.isAdmin) || isCurrentActiveDad;
    const additionalSavingsNeeded =
      principal > maxCreditCapacity ? Math.ceil((principal - maxCreditCapacity) / 3) : 0;

    let installment = 0;
    let totalInstallments = 0;
    let finalInstallment = 0;

    if (principal > 0) {
      if (estMode === 'by-installment') {
        const rawInst = Math.max(1000, Number(estInstallment) || 0);
        installment = Math.min(principal, rawInst);
        totalInstallments = Math.max(1, Math.ceil(principal / installment));
        const rem = principal - installment * (totalInstallments - 1);
        finalInstallment = rem > 0 ? rem : installment;
      } else {
        totalInstallments = Math.max(1, estPeriods);
        installment = Math.ceil(principal / totalInstallments);
        const rem = principal - installment * (totalInstallments - 1);
        finalInstallment = rem > 0 ? rem : installment;
      }
    }

    const totalDays = estCadence === 'weekly' ? totalInstallments * 7 : totalInstallments * 30;
    const payoffDate = new Date(Date.now() + totalDays * 86400000);
    const payoffDateLabel =
      principal > 0
        ? payoffDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';

    const capacityRatioPct =
      maxCreditCapacity > 0
        ? Math.min(100, Math.round((principal / maxCreditCapacity) * 100))
        : principal > 0
        ? 100
        : 0;

    return {
      principal,
      installment,
      totalInstallments,
      finalInstallment,
      payoffDateLabel,
      maxCreditCapacity,
      withinCreditLimit,
      additionalSavingsNeeded,
      capacityRatioPct,
    };
  }, [estPrincipal, estMode, estCadence, estInstallment, estPeriods, mySavings, activeMember, isCurrentActiveDad]);

  const inspectedWalletTransactions = useMemo<SaccoWalletTransaction[]>(() => {
    if (!activeInspectedWalletId) return [];
    const txns: SaccoWalletTransaction[] = [];

    for (const d of deposits) {
      if (d.memberId !== activeInspectedWalletId) continue;
      txns.push({
        id: `wtx-${d.id}`,
        memberId: d.memberId,
        memberName: d.memberName,
        type: 'Weekly Deposit',
        amount: d.amount,
        date: d.date,
        status: d.status === 'Approved' ? 'Completed' : 'Pending Verification',
        reference: d.reference,
        proofAttachment: d.proofs?.[0],
        notes: `${d.tierLabel ?? 'Weekly Contribution'}${d.weekNumber ? ` · Week ${d.weekNumber}` : ''}${d.notes ? ` · ${d.notes}` : ''}`,
        createdAt: d.createdAt,
      });
    }

    for (const l of loans) {
      if (l.memberId !== activeInspectedWalletId) continue;
      if (l.status === 'Approved' || l.status === 'Disbursed' || l.status === 'Repaid') {
        txns.push({
          id: `wtx-loan-${l.id}`,
          memberId: l.memberId,
          memberName: l.memberName,
          type: 'Loan Disbursement',
          amount: l.amountRequested,
          date: (l.approvedAt ?? l.createdAt).slice(0, 10),
          status: 'Completed',
          notes: `0% Loan · ${l.purpose}`,
          createdAt: l.approvedAt ?? l.createdAt,
        });
      }
      if (l.repayments && l.repayments.length > 0) {
        for (const rep of l.repayments) {
          txns.push({
            id: `wtx-repay-${rep.id}`,
            memberId: l.memberId,
            memberName: l.memberName,
            type: 'Loan Repayment',
            amount: rep.amountPaid,
            date: rep.date,
            status: 'Completed',
            reference: rep.reference,
            proofAttachment: rep.proofs?.[0],
            notes: `Principal repayment (${rep.paymentMethod}) on "${l.purpose}"${rep.notes ? ` · ${rep.notes}` : ''}`,
            createdAt: rep.createdAt,
          });
        }
      } else if ((l.amountRepaid ?? 0) > 0) {
        txns.push({
          id: `wtx-repay-${l.id}`,
          memberId: l.memberId,
          memberName: l.memberName,
          type: 'Loan Repayment',
          amount: l.amountRepaid ?? 0,
          date: l.createdAt.slice(0, 10),
          status: 'Completed',
          notes: `Principal repayment on "${l.purpose}"`,
          createdAt: l.createdAt,
        });
      }
    }

    return txns.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [activeInspectedWalletId, deposits, loans]);

  // File upload handler for Proof of Loan Repayment (POR)
  const handleRepayProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRepayUploadError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    if (file.size > 5 * 1024 * 1024) {
      setRepayUploadError('File size exceeds 5MB limit. Please upload a smaller proof image or PDF.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const newProof: ProofAttachment = {
        id: `por-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        dataUrl,
        uploadedBy: activeMember?.name ?? 'Member',
        uploadedAt: new Date().toISOString(),
        note: `Loan repayment proof (${repayLoanTarget?.purpose ?? 'Sacco Loan'})`,
      };
      setRepayProofs((prev) => [...prev, newProof]);
    };
    reader.onerror = () => {
      setRepayUploadError('Failed to read proof file. Please try another image or PDF.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // File upload handler for Proof of Payment (POP)
  const handlePopFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('File size exceeds 5MB limit. Please upload a smaller receipt image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const newProof: ProofAttachment = {
        id: `pop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        dataUrl,
        uploadedBy: activeMember?.name ?? 'Member',
        uploadedAt: new Date().toISOString(),
        note: `Week ${depositWeek} POP receipt`,
      };
      setUploadedProofs((prev) => [...prev, newProof]);
    };
    reader.onerror = () => {
      setUploadError('Failed to read file. Please try another image.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const openDepositModalForMember = useCallback(
    (targetMemberId?: string, tierAmt?: number, weekNum?: number) => {
      const fallbackId =
        activeMember && !isSysAdmin
          ? activeMember.id
          : members[0]?.id ?? '';
      const resolvedId =
        targetMemberId && members.some((m) => m.id === targetMemberId)
          ? targetMemberId
          : fallbackId;
      setDepositTargetMemberId(resolvedId);
      if (tierAmt !== undefined) {
        setSelectedTier(tierAmt);
        setIsCustomTier(false);
      }
      if (weekNum !== undefined) {
        setDepositWeek(weekNum);
      }
      setDepositModalOpen(true);
    },
    [activeMember, isSysAdmin, members]
  );

  const handleDepositSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalAmount = isCustomTier ? Number(customAmount) : selectedTier;

    if (isNaN(finalAmount) || finalAmount < 5000 || finalAmount > 50000) {
      onReportError?.(new Error('Weekly deposit must be between UGX 5,000 and UGX 50,000.'));
      return;
    }

    const effectiveTargetId = canInspectOtherReports
      ? depositTargetMemberId || activeMember?.id || members[0]?.id
      : activeMember?.id;

    const targetMember = members.find((m) => m.id === effectiveTargetId);
    if (!targetMember) {
      onReportError?.(new Error('Please select a household member wallet to credit.'));
      return;
    }

    // Require POP for every weekly payment
    if (uploadedProofs.length === 0) {
      setUploadError('Please attach Proof of Payment (POP receipt or screenshot) for this weekly deposit.');
      return;
    }

    const tierObj = WEEKLY_TIERS.find((t) => t.amount === finalAmount);
    const tierLabel = tierObj ? `${tierObj.name}: ${formatMoney(finalAmount, currency)}` : `Custom: ${formatMoney(finalAmount, currency)}`;

    onAddDeposit({
      memberId: targetMember.id,
      amount: finalAmount,
      paymentMethod: depositMethod,
      weekNumber: depositWeek,
      tierLabel,
      reference: depositRef.trim() || undefined,
      proofs: uploadedProofs,
      notes: depositNotes.trim() || undefined,
    });

    setDepositModalOpen(false);
    setUploadedProofs([]);
    setDepositRef('');
    setDepositNotes('');
    setCustomAmount('');
    setUploadError(null);
    setDepositNotice(
      `Week ${depositWeek} deposit of ${formatMoney(finalAmount, currency)} credited to ${targetMember.name} with Proof of Payment.`
    );
    setTimeout(() => setDepositNotice(null), 5000);
  };

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(goalTarget);
    if (!goalTitle.trim() || isNaN(target) || target <= 0) {
      onReportError?.(new Error('Please provide a goal title and valid target amount.'));
      return;
    }
    onAddGoal({
      title: goalTitle.trim(),
      targetAmount: target,
      deadline: goalDeadline || undefined,
      description: goalDesc.trim() || undefined,
    });
    setGoalTitle('');
    setGoalTarget('');
    setGoalDeadline('');
    setGoalDesc('');
    setGoalModalOpen(false);
    setGoalNotice('New household savings goal created.');
    setTimeout(() => setGoalNotice(null), 4000);
  };

  const handleContributeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributeGoalId) return;
    const amt = Number(contributeAmount);
    if (isNaN(amt) || amt <= 0) return;
    onContributeGoal(contributeGoalId, amt);
    setContributeGoalId(null);
    setContributeAmount('');
  };

  // Interest-Free Loan Application (No Guarantor & No Repayment Period required)
  const handleLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(loanAmount);
    if (isNaN(amt) || amt <= 0) {
      onReportError?.(new Error('Please enter a valid loan request amount.'));
      return;
    }

    const maxLimit = mySavings * 3;
    if (amt > maxLimit && !activeMember?.isAdmin && !isDadMember(activeMember)) {
      onReportError?.(new Error(`Loan exceeds maximum borrowing limit of 3x your savings (${formatMoney(maxLimit, currency)}).`));
      return;
    }

    onAddLoan({
      amountRequested: amt,
      purpose: loanPurpose.trim() || 'Household Development / Emergency',
    });

    setLoanAmount('');
    setLoanPurpose('');
    setLoanModalOpen(false);

    const approverName = isCurrentActiveDad ? 'Sacco Treasurer (Mum)' : 'Sacco Chairman (Dad)';
    setLoanNotice(`0% Interest-free loan application submitted (no guarantor or fixed repayment period needed). Awaiting approval from ${approverName}.`);
    setTimeout(() => setLoanNotice(null), 6000);
  };

  const handleRepaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayLoanTarget) return;
    const amt = Number(repayAmount);
    const remaining = Math.max(0, repayLoanTarget.amountRequested - (repayLoanTarget.amountRepaid ?? 0));
    if (isNaN(amt) || amt <= 0 || amt > remaining) {
      onReportError?.(new Error(`Please enter a valid amount paid between 1 and ${formatMoney(remaining, currency)}.`));
      return;
    }
    if (repayProofs.length === 0) {
      setRepayUploadError('Please attach Proof of Repayment (receipt screenshot, bank slip, or confirmation) before submitting.');
      return;
    }

    onRepayLoan?.(repayLoanTarget.id, {
      amountPaid: amt,
      paymentMethod: repayMethod,
      reference: repayRef.trim() || undefined,
      proofs: repayProofs,
      notes: repayNotes.trim() || undefined,
    });

    setLoanNotice(`Recorded 0% loan repayment of ${formatMoney(amt, currency)} with Proof of Repayment toward "${repayLoanTarget.purpose}".`);
    setTimeout(() => setLoanNotice(null), 5000);
    setRepayLoanTarget(null);
    setRepayAmount('');
    setRepayRef('');
    setRepayNotes('');
    setRepayProofs([]);
    setRepayUploadError(null);
  };

  // Individual Weekly Payment Report Data & Export helpers
  const effectiveReportMemberId = canInspectOtherReports
    ? (reportMemberId || activeMember?.id || members[0]?.id || '')
    : (activeMember?.id || members[0]?.id || '');

  const reportMember = useMemo(
    () => members.find((m) => m.id === effectiveReportMemberId) ?? activeMember ?? members[0],
    [members, effectiveReportMemberId, activeMember]
  );
  const reportWallet = reportMember ? walletByMemberId[reportMember.id] : undefined;

  const filteredReportDeposits = useMemo(() => {
    if (!reportMember) return [];
    return deposits
      .filter((d) => {
        if (d.memberId !== reportMember.id) return false;
        if (reportStatusFilter !== 'All' && d.status !== reportStatusFilter) return false;
        const wk = d.weekNumber ?? getWeekNumber(new Date(d.date));
        if (wk < reportWeekFrom || wk > reportWeekTo) return false;
        return true;
      })
      .sort((a, b) => (b.weekNumber ?? 0) - (a.weekNumber ?? 0) || b.date.localeCompare(a.date));
  }, [deposits, reportMember, reportStatusFilter, reportWeekFrom, reportWeekTo]);

  const reportStats = useMemo(() => {
    const approved = filteredReportDeposits.filter((d) => d.status === 'Approved');
    const pending = filteredReportDeposits.filter((d) => d.status === 'Pending');
    const totalApproved = approved.reduce((s, d) => s + d.amount, 0);
    const totalPending = pending.reduce((s, d) => s + d.amount, 0);
    const withPop = filteredReportDeposits.filter((d) => (d.proofs?.length ?? 0) > 0).length;
    const avgWeekly = approved.length > 0 ? Math.round(totalApproved / approved.length) : 0;
    return {
      totalCount: filteredReportDeposits.length,
      approvedCount: approved.length,
      pendingCount: pending.length,
      totalApproved,
      totalPending,
      withPop,
      avgWeekly,
    };
  }, [filteredReportDeposits]);

  const openMemberWeeklyReport = (memberId?: string) => {
    if (memberId) {
      setReportMemberId(memberId);
    } else if (activeMember?.id) {
      setReportMemberId(activeMember.id);
    }
    setReportModalOpen(true);
  };

  const handleExportWeeklyCsv = () => {
    if (!reportMember) return;
    const escapeCsv = (val: string | number | undefined) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };

    const lines: string[] = [
      ['Basaliza Family Sacco — Individual Weekly Payments Report'].map(escapeCsv).join(','),
      ['Member Name', reportMember.name, 'Role', reportMember.role].map(escapeCsv).join(','),
      ['Wallet Number', reportWallet?.walletNumber ?? 'N/A', 'Week Range', `Week ${reportWeekFrom} - Week ${reportWeekTo}`].map(escapeCsv).join(','),
      ['Generated On', new Date().toLocaleString(), 'Status Filter', reportStatusFilter].map(escapeCsv).join(','),
      ['Total Verified Paid', formatMoney(reportStats.totalApproved, currency), 'Pending Verification', formatMoney(reportStats.totalPending, currency)].map(escapeCsv).join(','),
      '',
      ['Week #', 'Date', 'Savings Tier', `Amount (${currency})`, 'Payment Method', 'Reference', 'POP Attached', 'Status', 'Verified By', 'Notes']
        .map(escapeCsv)
        .join(','),
      ...filteredReportDeposits.map((d) =>
        [
          d.weekNumber ? `Week ${d.weekNumber}` : 'N/A',
          d.date,
          d.tierLabel ?? 'Weekly Deposit',
          d.amount,
          d.paymentMethod,
          d.reference ?? '',
          d.proofs && d.proofs.length > 0 ? `Yes (${d.proofs.map((p) => p.fileName).join('; ')})` : 'No',
          d.status,
          d.verifiedBy ?? (d.status === 'Pending' ? 'Awaiting Treasurer' : ''),
          d.notes ?? '',
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = reportMember.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.href = url;
    link.download = `sacco-weekly-payments-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setReportNotice(`Exported CSV weekly payments report for ${reportMember.name}.`);
    setTimeout(() => setReportNotice(null), 4000);
  };

  const handleExportWeeklyHtml = () => {
    if (!reportMember) return;
    const esc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const rowsHtml = filteredReportDeposits
      .map(
        (d) => `
        <tr>
          <td>${d.weekNumber ? `Week ${d.weekNumber}` : '—'}</td>
          <td>${esc(d.date)}</td>
          <td>${esc(d.tierLabel ?? 'Weekly Deposit')}</td>
          <td style="text-align:right;font-weight:700;">${esc(formatMoney(d.amount, currency))}</td>
          <td>${esc(d.paymentMethod)}</td>
          <td>${esc(d.reference ?? '—')}</td>
          <td>${d.proofs && d.proofs.length > 0 ? `Attached (${d.proofs.length})` : 'None'}</td>
          <td><span class="badge ${d.status === 'Approved' ? 'ok' : 'pend'}">${esc(d.status)}</span></td>
          <td>${esc(d.verifiedBy ?? '—')}</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Weekly Sacco Payments Report - ${esc(reportMember.name)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; background: #fff; }
    .hdr { border-bottom: 2px solid #0f766e; padding-bottom: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
    h1 { margin: 0; font-size: 20px; color: #0f172a; }
    .sub { font-size: 12px; color: #475569; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8fafc; }
    .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
    .val { font-size: 16px; font-weight: 700; margin-top: 4px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 9px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .badge { padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; }
    .ok { background: #dcfce7; color: #166534; }
    .pend { background: #fef3c7; color: #92400e; }
    .ftr { margin-top: 28px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>Basaliza Family Sacco — Individual Weekly Payments Report</h1>
      <div class="sub">Member: <strong>${esc(reportMember.name)}</strong> (${esc(reportMember.role)}) · Wallet: <strong>${esc(reportWallet?.walletNumber ?? 'N/A')}</strong></div>
      <div class="sub">Scope: Week ${reportWeekFrom} to Week ${reportWeekTo} · Status: ${esc(reportStatusFilter)}</div>
    </div>
    <div class="sub" style="text-align:right;">
      Generated: ${esc(new Date().toLocaleString())}<br/>
      0% Interest Mutual Savings Hub
    </div>
  </div>
  <div class="grid">
    <div class="card"><div class="lbl">Verified Paid</div><div class="val">${esc(formatMoney(reportStats.totalApproved, currency))}</div></div>
    <div class="card"><div class="lbl">Pending POP</div><div class="val">${esc(formatMoney(reportStats.totalPending, currency))}</div></div>
    <div class="card"><div class="lbl">Payments Logged</div><div class="val">${reportStats.totalCount} (${reportStats.withPop} w/ POP)</div></div>
    <div class="card"><div class="lbl">Avg Weekly Deposit</div><div class="val">${esc(formatMoney(reportStats.avgWeekly, currency))}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Week</th><th>Date</th><th>Tier</th><th style="text-align:right;">Amount</th><th>Channel</th><th>Reference</th><th>POP</th><th>Status</th><th>Verified By</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="9" style="text-align:center;color:#64748b;padding:24px;">No weekly deposits match the selected filters.</td></tr>'}
    </tbody>
  </table>
  <div class="ftr">
    <span>Sacco Chairman: ${esc(dadMember?.name ?? 'Dad (Household Head)')}</span>
    <span>Sacco Treasurer: ${esc(mumMember?.name ?? 'Mum')}</span>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = reportMember.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.href = url;
    link.download = `sacco-weekly-report-${slug}-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setReportNotice(`Downloaded formatted weekly report (.html) for ${reportMember.name}.`);
    setTimeout(() => setReportNotice(null), 4000);
  };

  const handleExportWeeklyPdf = () => {
    if (!reportMember) return;
    exportSaccoMemberWeeklyPdf({
      householdName,
      currency,
      memberName: reportMember.name,
      memberRole: reportMember.role,
      walletNumber: reportWallet?.walletNumber ?? 'N/A',
      weekFrom: reportWeekFrom,
      weekTo: reportWeekTo,
      statusFilter: reportStatusFilter,
      totalApproved: reportStats.totalApproved,
      totalPending: reportStats.totalPending,
      avgWeekly: reportStats.avgWeekly,
      chairmanName: dadMember?.name ?? 'Dad (Household Head)',
      treasurerName: mumMember?.name ?? 'Mum (Parent)',
      rows: filteredReportDeposits.map((d) => ({
        weekLabel: d.weekNumber ? `Week ${d.weekNumber}` : '-',
        date: d.date,
        tierLabel: d.tierLabel ?? 'Weekly Deposit',
        amount: d.amount,
        paymentMethod: d.paymentMethod,
        reference: d.reference ?? '-',
        popLabel: d.proofs && d.proofs.length > 0 ? `Attached (${d.proofs.length})` : 'None',
        status: d.status,
        verifiedBy: d.verifiedBy ?? (d.status === 'Pending' ? 'Awaiting Treasurer' : '-'),
      })),
    });

    setReportNotice(`Generated official PDF weekly payments statement for ${reportMember.name}.`);
    setTimeout(() => setReportNotice(null), 4000);
  };

  const handleExportExecutiveAuditPdf = () => {
    exportSaccoExecutiveAuditPdf({
      householdName,
      currency,
      currentWeek: currentCalWeek,
      chairmanName: dadMember?.name ?? 'Dad (Household Head)',
      treasurerName: mumMember?.name ?? 'Mum (Parent)',
      totalPoolSavings,
      reserveFund,
      totalOutstandingLoans,
      netLiquidity,
      pendingDepositsCount,
      wallets: memberWallets
        .slice()
        .sort((a, b) => b.availableBalance - a.availableBalance)
        .map((w) => ({
          memberName: w.memberName,
          memberRole: w.memberRole,
          walletNumber: w.walletNumber,
          availableBalance: w.availableBalance,
          pendingBalance: w.pendingBalance,
          activeLoanBalance: w.activeLoanBalance,
          netSavings: w.netSavings,
          poolSharePct: totalPoolSavings > 0 ? Math.round((w.availableBalance / totalPoolSavings) * 100) : 0,
          weeklyStreak: w.weeklyStreak,
        })),
      loans: loans.map((l) => ({
        memberName: l.memberName,
        purpose: l.purpose,
        amountRequested: l.amountRequested,
        amountRepaid: l.amountRepaid ?? (l.status === 'Repaid' ? l.amountRequested : 0),
        outstanding:
          l.status === 'Repaid' || l.status === 'Rejected'
            ? 0
            : Math.max(0, l.amountRequested - (l.amountRepaid ?? 0)),
        status: l.status,
        approverRole: l.requiredApproverRole,
      })),
    });

    setReportNotice('Exported official Sacco Executive Balance Sheet & Audit PDF.');
    setTimeout(() => setReportNotice(null), 4500);
  };

  // Check if active user can approve a given loan
  const canApproveLoan = (loan: SaccoLoanEntry) => {
    const isApplicantDad =
      loan.memberId === 'mem-1' ||
      loan.memberName === 'Head of Household' ||
      loan.requiredApproverRole === 'Sacco Treasurer (Mum)';

    if (isApplicantDad) {
      // Must be Mum (Sacco Treasurer) or System Admin
      return isCurrentActiveMum || isSysAdmin;
    } else {
      // Must be Dad (Sacco Chairman) or System Admin
      return isCurrentActiveDad || isSysAdmin;
    }
  };

  // Sacco Articles / By-Laws Catalog
  const SACCO_ARTICLES = [
    {
      articleNumber: 1,
      title: 'Name, Foundation & Mutual Spirit',
      tag: 'Constitution',
      summary:
        'The Sacco is officially named the "Basaliza Family Mutual Assistance & Savings Hub". It operates as an informal family cooperative aimed at fostering sound financial discipline, mutual trust, and collective safety reserves.',
      clauses: [
        'Every registered member of the household is eligible and encouraged to participate actively.',
        'The Sacco is organized on principles of absolute transparency, mutual aid, and unreserved accountability.',
        'All pooled assets are held in trust exclusively for household welfare, educational advances, emergency medical security, and agreed development projects.',
      ],
    },
    {
      articleNumber: 2,
      title: 'Executive Leadership & Responsibilities',
      tag: 'Governance',
      summary:
        'The governance of the Sacco is anchored by two permanent executive offices: the Sacco Chairman (Dad / Head of Household) and the Sacco Treasurer (Mum).',
      clauses: [
        'Sacco Chairman (Dad / Head of Household): Presides over general Sacco administration, signs off on household investment goals, and scrutinizes and approves loan applications from other household members.',
        'Sacco Treasurer (Mum): Custodian of all weekly savings collections, responsible for verifying Proof of Payment (POP) submissions, managing the reserve buffer, and approving all loan applications submitted by the Sacco Chairman.',
        'General Assembly: Composed of all household members, with full transparency into pool reserves and passbook balances.',
      ],
    },
    {
      articleNumber: 3,
      title: 'Weekly Deposit Scheme & Contribution Tiers',
      tag: 'Weekly Savings',
      summary:
        'Savings are remitted on a strict weekly cycle (Week 1 through Week 52), with members choosing from graduated weekly contribution tiers ranging from UGX 5,000 to UGX 50,000.',
      clauses: [
        'Tier 1: UGX 5,000 per week (Starter Saver for younger household members).',
        'Tier 2: UGX 10,000 per week (Bronze Saver).',
        'Tier 3: UGX 20,000 per week (Silver Saver).',
        'Tier 4: UGX 30,000 per week (Gold Saver).',
        'Tier 5: UGX 40,000 per week (Platinum Saver).',
        'Tier 6: UGX 50,000 per week (Diamond Saver).',
        'Custom weekly contributions are permitted provided they remain within the UGX 5,000 to UGX 50,000 boundary.',
        'Members must maintain consistent weekly contributions to remain in good standing for borrowing facilities.',
      ],
    },
    {
      articleNumber: 4,
      title: 'Mandatory Proof of Payment (POP) Verification',
      tag: 'Audit & POP',
      summary:
        'To prevent omissions and maintain a pristine financial audit trail, every weekly contribution must be accompanied by digital Proof of Payment (POP).',
      clauses: [
        'Eligible POP includes Mobile Money transaction SMS screenshots, bank transfer slips, or signed cash receipts.',
        'Submissions without an attached POP will remain in "Pending Verification" status until verified by the Sacco Treasurer (Mum).',
        'The Sacco Treasurer holds the authority to review, confirm, or request clarification on any submitted POP.',
      ],
    },
    {
      articleNumber: 5,
      title: '0% Interest-Free Credit Facility (No Guarantor · Flexible)',
      tag: 'Zero Interest',
      summary:
        'All loans and advances extended to family members are strictly 0% interest-free, require no guarantor, and carry no fixed repayment period.',
      clauses: [
        'The Sacco rejects usury and interest: Members only repay the exact principal amount disbursed.',
        'No Guarantor Required: Members qualify solely based on their own verified Sacco wallet savings standing.',
        'Flexible Open-Ended Repayment: Loans have no fixed repayment deadline; members repay principal installments flexibly until cleared.',
        'Maximum borrowing limit is set at three times (3x) the member’s total accumulated personal wallet savings.',
        'Eligible purposes include school tuition fees, emergency medical treatments, home maintenance, and essential family initiatives.',
      ],
    },
    {
      articleNumber: 6,
      title: 'Separation of Powers for Loan Approval',
      tag: 'Checks & Balances',
      summary:
        'To eliminate conflicts of interest and uphold integrity, a strict two-tier approval hierarchy is enforced across all loan applications.',
      clauses: [
        'Loans by General Members: Any loan application submitted by children, relatives, staff, or general members must be scrutinized and approved by the Sacco Chairman (Dad).',
        'Loans by the Sacco Chairman (Dad): Any loan application submitted by the Sacco Chairman must be scrutinized and approved exclusively by the Sacco Treasurer (Mum).',
        'No executive or member is permitted to approve their own loan application under any circumstances.',
      ],
    },
    {
      articleNumber: 7,
      title: 'Emergency Reserve Buffer & Annual Dividends',
      tag: 'Safety & Surplus',
      summary:
        'The Sacco operates a statutory 5% emergency reserve buffer, while projected surplus earnings and bank dividends are shared proportionally at year end.',
      clauses: [
        'A mandatory reserve fund of 5% of total pool savings must remain in liquid reserves at all times.',
        'Net liquidity (Pool minus active loans) is audited weekly by the Sacco Treasurer.',
        'At the close of each calendar year, accrued interest or cooperative earnings are distributed to members proportionally according to their verified share balances.',
      ],
    },
    {
      articleNumber: 8,
      title: 'Personal Member Wallets & Weekly Payment Reports',
      tag: 'Wallets & Reporting',
      summary:
        'Every Sacco member holds an individual digital Sacco wallet tracking verified savings, pending POP submissions, and active loan balances, with self-service weekly report exports.',
      clauses: [
        'Each member account is assigned a unique Wallet Number (WAL-SAC-XX) displaying real-time verified savings and net wallet equity.',
        'Every member can generate, filter by week range or status, print, and export (CSV / HTML) their individual report of weekly payments at any time.',
        'All wallet inflows and loan repayments are logged chronologically with attached Proof of Payment references.',
      ],
    },
  ];

  const filteredArticles = useMemo(() => {
    if (!articlesSearch.trim()) return SACCO_ARTICLES;
    const q = articlesSearch.toLowerCase();
    return SACCO_ARTICLES.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.clauses.some((c) => c.toLowerCase().includes(q))
    );
  }, [articlesSearch]);

  const pendingDepositsList = useMemo(
    () => deposits.filter((d) => d.status === 'Pending'),
    [deposits]
  );

  const pendingLoansForMyApproval = useMemo(
    () =>
      loans.filter((l) => {
        if (l.status !== 'Pending Approval') return false;
        const isApplicantDad =
          l.memberId === 'mem-1' ||
          l.memberName === 'Head of Household' ||
          l.requiredApproverRole === 'Sacco Treasurer (Mum)';
        return isApplicantDad
          ? isCurrentActiveMum || isSysAdmin
          : isCurrentActiveDad || isSysAdmin;
      }),
    [loans, isCurrentActiveDad, isCurrentActiveMum, isSysAdmin]
  );

  const filteredDirectoryMembers = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return members
      .filter((m) => {
        const w = walletByMemberId[m.id];
        if (!w) return false;
        const status = memberWeekStatusMap[m.id] ?? 'Missing';
        if (walletStatusFilter === 'due' && status !== 'Missing') return false;
        if (walletStatusFilter === 'logged' && status === 'Missing') return false;
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.role.toLowerCase().includes(q) ||
          w.walletNumber.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          (walletByMemberId[b.id]?.availableBalance ?? 0) -
          (walletByMemberId[a.id]?.availableBalance ?? 0)
      );
  }, [members, walletByMemberId, memberWeekStatusMap, walletSearch, walletStatusFilter]);

  const filteredLoans = useMemo(() => {
    return loans
      .filter((l) => {
        if (loanStatusFilter === 'needs-action') return l.status === 'Pending Approval';
        if (loanStatusFilter === 'active') return l.status === 'Disbursed' || l.status === 'Approved';
        if (loanStatusFilter === 'repaid') return l.status === 'Repaid' || l.status === 'Rejected';
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [loans, loanStatusFilter]);

  const filteredWalletTransactions = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return inspectedWalletTransactions.filter((tx) => {
      if (ledgerTypeFilter !== 'All' && tx.type !== ledgerTypeFilter) return false;
      if (!q) return true;
      return (
        tx.type.toLowerCase().includes(q) ||
        tx.status.toLowerCase().includes(q) ||
        tx.date.toLowerCase().includes(q) ||
        (tx.notes?.toLowerCase().includes(q) ?? false) ||
        (tx.reference?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [inspectedWalletTransactions, ledgerTypeFilter, ledgerSearch]);

  const totalActionItemsCount =
    (isActiveMemberMissingThisWeek ? 1 : 0) +
    (isCurrentActiveMum || isCurrentActiveDad || isSysAdmin ? pendingDepositsList.length : 0) +
    pendingLoansForMyApproval.length;

  return (
    <div className="space-y-6">
      <ConfettiBurstOverlay burstKey={confettiBurstKey} />

      {/* Executive Leadership Header */}
      <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/90 via-teal-50/40 to-white dark:border-amber-900/60 dark:from-slate-900 dark:via-amber-950/20 dark:to-slate-900 p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-700 text-white shadow-sm shrink-0">
              <PiggyBank className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Home Sacco &amp; Savings Hub
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Weekly Deposit Club · 0% Interest Credit · Auto-Provisioned Member Wallets ({memberWallets.length} Active)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openDepositModalForMember(activeMember?.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Make Weekly Deposit</span>
            </button>
            <button
              type="button"
              onClick={() => setLoanModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Apply for 0% Loan</span>
            </button>
            <button
              type="button"
              onClick={() => openMemberWeeklyReport(activeMember?.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/40 px-3 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span>Weekly Report</span>
            </button>
            <button
              type="button"
              onClick={handleExportExecutiveAuditPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Scale className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
              <span>Audit PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setStatementModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
              <span>Passbook</span>
            </button>
          </div>
        </div>

        {/* Executive Roles Bar */}
        <div className="mt-4 pt-4 border-t border-amber-200/60 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/80 dark:bg-slate-800/70 px-3.5 py-2.5 border border-amber-100 dark:border-slate-700/60">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 shrink-0">
              <Crown className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                Sacco Chairman
              </span>
              <p className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                {dadMember ? dadMember.name : 'Dad (Head of Household)'}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Approves Member Loans · Governance
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-white/80 dark:bg-slate-800/70 px-3.5 py-2.5 border border-teal-100 dark:border-slate-700/60">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 shrink-0">
              <Landmark className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-400">
                Sacco Treasurer
              </span>
              <p className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                {mumMember ? mumMember.name : 'Mum (Parent)'}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Verifies POPs · Approves Chairman Loans
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-white/80 dark:bg-slate-800/70 px-3.5 py-2.5 border border-slate-200 dark:border-slate-700/60">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 shrink-0">
              <Scale className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                Approval Protocol
              </span>
              <p className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                Dual Separation of Powers
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Dad approved by Mum · Others by Dad
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Feedback Notices */}
      {depositNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 animate-fadeIn">
          {depositNotice}
        </div>
      )}

      {loanNotice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-semibold text-teal-900 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-200 animate-fadeIn">
          {loanNotice}
        </div>
      )}

      {reportNotice && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-semibold text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200 animate-fadeIn">
          {reportNotice}
        </div>
      )}

      {reminderPushNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200 animate-fadeIn">
          {reminderPushNotice}
        </div>
      )}

      {walletSyncNotice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-semibold text-teal-900 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-200 animate-fadeIn">
          {walletSyncNotice}
        </div>
      )}

      {/* ACTIVE MEMBER WEEKLY DEPOSIT TIER REMINDER BANNER */}
      {isActiveMemberMissingThisWeek && activeMember && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50/70 to-amber-50 p-4 shadow-xs dark:border-amber-800 dark:from-amber-950/60 dark:via-slate-900 dark:to-amber-950/40 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-600 text-white shrink-0">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Week {currentCalWeek} Sacco Deposit Reminder · Tier Due
              </p>
              <p className="mt-0.5 text-[11px] text-slate-700 dark:text-slate-300">
                {activeMember.name}, log your Week {currentCalWeek} savings tier (UGX 5,000–50,000) with Proof of Payment to credit wallet {myWallet?.walletNumber}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {[5000, 20000, 50000].map((quickAmt) => (
              <button
                key={quickAmt}
                type="button"
                onClick={() => openDepositModalForMember(activeMember.id, quickAmt, currentCalWeek)}
                className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 transition-colors whitespace-nowrap"
              >
                {formatMoney(quickAmt, currency)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => openDepositModalForMember(activeMember.id, undefined, currentCalWeek)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors shadow-xs whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Log Week {currentCalWeek} POP</span>
            </button>
          </div>
        </div>
      )}

      {achievedGoalBanner && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-amber-50/70 to-teal-50 px-4 py-3.5 text-emerald-950 shadow-sm dark:border-emerald-800 dark:from-emerald-950/70 dark:via-amber-950/30 dark:to-teal-950/50 dark:text-emerald-100">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold">
                Savings Goal Achieved: {achievedGoalBanner.title}
              </p>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                100% of the {formatMoney(achievedGoalBanner.targetAmount, currency)} household target has been reached.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfettiBurstKey((k) => k + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
            >
              <PartyPopper className="h-3.5 w-3.5" />
              <span>Replay Confetti</span>
            </button>
            <button
              type="button"
              onClick={() => setAchievedGoalBanner(null)}
              aria-label="Dismiss goal celebration banner"
              className="rounded-lg border border-emerald-300 dark:border-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* KPI STAT ROW (Animated Currency & Progress Bars) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Sacco Pool</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400">
              <Coins className="h-4 w-4" />
            </div>
          </div>
          <div className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            <AnimatedCurrency amount={totalPoolSavings} currency={currency} />
          </div>
          <AnimatedProgressBar
            percentage={totalPoolSavings > 0 ? Math.min(100, Math.round((netLiquidity / totalPoolSavings) * 100)) : 0}
            barClassName="bg-amber-600"
            heightClassName="h-1.5"
            label="Liquid pool ratio"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {totalPoolSavings > 0 ? `${Math.round((netLiquidity / totalPoolSavings) * 100)}% liquid across ${memberWallets.length} wallets` : `${memberWallets.length} active member wallets`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate pr-2">
              {myWallet ? `My Wallet (${myWallet.walletNumber})` : 'Household Wallets'}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 shrink-0">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {myWallet ? (
              <AnimatedCurrency amount={mySavings} currency={currency} />
            ) : (
              <span className="tabular-nums">{memberWallets.length} Active</span>
            )}
          </div>
          <AnimatedProgressBar
            percentage={
              myWallet
                ? Math.min(100, Math.round((myWallet.weeklyStreak / 52) * 100))
                : members.length > 0
                ? Math.round((memberWallets.length / members.length) * 100)
                : 0
            }
            barClassName="bg-teal-600"
            heightClassName="h-1.5"
            label={myWallet ? 'Annual weekly streak' : 'Household wallet coverage'}
          />
          <p className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold tabular-nums">
            {myWallet ? (
              <>0% Credit Limit: <AnimatedCurrency amount={mySavings * 3} currency={currency} /> (3x)</>
            ) : (
              <>Including {dadMember?.name ?? 'Head of Household'}</>
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">0% Interest Loans Out</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400">
              <CreditCard className="h-4 w-4" />
            </div>
          </div>
          <div className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            <AnimatedCurrency amount={totalOutstandingLoans} currency={currency} />
          </div>
          <AnimatedProgressBar
            percentage={totalPoolSavings > 0 ? Math.min(100, Math.round((totalOutstandingLoans / totalPoolSavings) * 100)) : 0}
            barClassName="bg-indigo-600"
            heightClassName="h-1.5"
            label="Loan utilization"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Net Liquidity: <AnimatedCurrency amount={netLiquidity} currency={currency} />
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Current Week Cycle</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
              <Calendar className="h-4 w-4" />
            </div>
          </div>
          <div className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            Week {currentCalWeek} <span className="text-xs font-normal text-slate-400">/ 52</span>
          </div>
          <AnimatedProgressBar
            percentage={Math.round((currentCalWeek / 52) * 100)}
            barClassName="bg-emerald-600"
            heightClassName="h-1.5"
            label="Year progress"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            5% Buffer: <AnimatedCurrency amount={reserveFund} currency={currency} />
          </p>
        </div>
      </div>

      {/* ORGANIZED 5-TAB SACCO WORKSPACE NAVIGATION */}
      <div
        role="tablist"
        aria-label="Sacco workspace sections"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3"
      >
        {(
          [
            {
              id: 'overview',
              label: 'Overview',
              icon: LayoutGrid,
              badge: totalActionItemsCount > 0 ? String(totalActionItemsCount) : undefined,
              badgeTone: 'bg-amber-500 text-white',
            },
            {
              id: 'wallets',
              label: 'Wallets & Weekly Tiers',
              icon: Wallet,
              badge:
                pendingDepositsCount > 0
                  ? `${pendingDepositsCount} POP`
                  : missingWeeklyMembers.length > 0
                  ? `${missingWeeklyMembers.length} Due`
                  : undefined,
              badgeTone:
                pendingDepositsCount > 0
                  ? 'bg-rose-500 text-white'
                  : 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300',
            },
            {
              id: 'loans',
              label: '0% Loans & Estimator',
              icon: CreditCard,
              badge:
                pendingLoansForMyApproval.length > 0
                  ? String(pendingLoansForMyApproval.length)
                  : undefined,
              badgeTone: 'bg-teal-600 text-white',
            },
            {
              id: 'analytics',
              label: 'Analytics & Goals',
              icon: BarChart3,
            },
            {
              id: 'charter',
              label: 'Ledger & Articles',
              icon: BookOpen,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
              {'badge' in tab && tab.badge && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                    isActive ? 'bg-white/20 text-white' : tab.badgeTone
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* WORKSPACE CONTENT GRID */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-stretch">
        {/* OVERVIEW: CONDITIONAL EXECUTIVE PRIORITY ACTION QUEUE */}
        {subTab === 'overview' &&
          (pendingLoansForMyApproval.length > 0 ||
            ((isCurrentActiveMum || isCurrentActiveDad || isSysAdmin) && pendingDepositsList.length > 0)) && (
            <div className="xl:col-span-12">
              <div className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                    <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Executive Action Queue
                    </h2>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pendingDepositsList.length} POP verification{pendingDepositsList.length === 1 ? '' : 's'} · {pendingLoansForMyApproval.length} loan approval{pendingLoansForMyApproval.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {pendingDepositsList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSubTab('wallets')}
                        className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap"
                      >
                        Review in Wallets →
                      </button>
                    )}
                    {pendingLoansForMyApproval.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSubTab('loans')}
                        className="text-[11px] font-semibold text-teal-800 dark:text-teal-300 hover:underline whitespace-nowrap"
                      >
                        Open Loans →
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {(isCurrentActiveMum || isCurrentActiveDad || isSysAdmin) &&
                    pendingDepositsList.slice(0, 4).map((d) => (
                      <div
                        key={`queue-dep-${d.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 dark:border-amber-800/70 bg-white dark:bg-slate-900 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            POP Check · {d.memberName} · <span className="text-amber-700 dark:text-amber-400 tabular-nums">{formatMoney(d.amount, currency)}</span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {d.weekNumber ? `Week ${d.weekNumber}` : d.date} · {d.paymentMethod}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {d.proofs && d.proofs.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setPopViewerAttachment(d.proofs![0])}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                            >
                              <Eye className="h-3 w-3 text-teal-600" />
                              <span>POP</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onVerifyDeposit?.(d.id, 'Approved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
                          >
                            <Check className="h-3 w-3" />
                            <span>Verify</span>
                          </button>
                        </div>
                      </div>
                    ))}

                  {pendingLoansForMyApproval.slice(0, 4).map((l) => (
                    <div
                      key={`queue-loan-${l.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-teal-200/80 dark:border-teal-800/70 bg-white dark:bg-slate-900 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          0% Loan · {l.memberName} · <span className="text-teal-700 dark:text-teal-400 tabular-nums">{formatMoney(l.amountRequested, currency)}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {l.purpose}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateLoanStatus(l.id, 'Disbursed')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
                        >
                          <Check className="h-3 w-3" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateLoanStatus(l.id, 'Rejected', 'Declined during executive review')}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-2 py-1 text-[11px] font-semibold text-white transition-colors"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

        {/* OVERVIEW ROW: PERSONAL SACCO WALLET (or Executive Oversight for SysAdmin) + GOVERNANCE */}
        {subTab === 'overview' && (
          <>
            <div className="xl:col-span-7 flex flex-col">
              {myWallet ? (
                <SaccoWidget
                  className="flex-1"
                  title={`My Sacco Wallet (${myWallet.walletNumber})`}
                  subtitle={`${myWallet.memberName} · ${myWallet.memberRole} · Auto-provisioned & synced`}
                  icon={<Wallet className="h-5 w-5" />}
                  iconClassName="bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400"
                  badge={
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="rounded-md bg-teal-100 dark:bg-teal-950/70 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                        {myWallet.weeklyStreak} / 52 Weeks
                      </span>
                      {isActiveMemberMissingThisWeek ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 dark:bg-amber-950/80 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-300">
                          <BellRing className="h-3 w-3" />
                          <span>Wk {currentCalWeek} Due</span>
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                          Wk {currentCalWeek} Logged
                        </span>
                      )}
                    </div>
                  }
                  actions={
                    <button
                      type="button"
                      onClick={() => openMemberWeeklyReport(activeMember?.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 transition-colors whitespace-nowrap"
                    >
                      <Download className="h-3 w-3" />
                      <span>Weekly Report</span>
                    </button>
                  }
                >
                  <div className="rounded-2xl border border-teal-800/40 bg-gradient-to-br from-slate-900 via-teal-950 to-amber-950 p-5 text-white shadow-md space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs">
                        <span className="text-[10px] uppercase tracking-wider text-teal-200">Verified Balance</span>
                        <p className="mt-1 font-display text-base sm:text-lg font-bold text-white">
                          <AnimatedCurrency amount={myWallet.availableBalance} currency={currency} />
                        </p>
                      </div>
                      <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs">
                        <span className="text-[10px] uppercase tracking-wider text-amber-200">Pending POP</span>
                        <p className="mt-1 font-display text-base sm:text-lg font-bold text-amber-200">
                          <AnimatedCurrency amount={myWallet.pendingBalance} currency={currency} />
                        </p>
                      </div>
                      <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs">
                        <span className="text-[10px] uppercase tracking-wider text-rose-200">Active 0% Loan</span>
                        <p className="mt-1 font-display text-base sm:text-lg font-bold text-rose-200">
                          <AnimatedCurrency amount={myWallet.activeLoanBalance} currency={currency} />
                        </p>
                      </div>
                      <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs">
                        <span className="text-[10px] uppercase tracking-wider text-emerald-200">Net Equity</span>
                        <p className="mt-1 font-display text-base sm:text-lg font-bold text-emerald-300">
                          <AnimatedCurrency amount={myWallet.netSavings} currency={currency} />
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-teal-200 font-medium">Annual Weekly Streak</span>
                          <span className="font-mono font-bold text-white">
                            {myWallet.weeklyStreak} / 52 wks ({Math.min(100, Math.round((myWallet.weeklyStreak / 52) * 100))}%)
                          </span>
                        </div>
                        <AnimatedProgressBar
                          percentage={(myWallet.weeklyStreak / 52) * 100}
                          barClassName="bg-amber-400"
                          trackClassName="bg-white/15"
                          heightClassName="h-2"
                          label="Annual weekly deposit streak"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-teal-200 font-medium">Share of Sacco Pool</span>
                          <span className="font-mono font-bold text-white">
                            {totalPoolSavings > 0 ? Math.round((myWallet.availableBalance / totalPoolSavings) * 100) : 0}%
                          </span>
                        </div>
                        <AnimatedProgressBar
                          percentage={totalPoolSavings > 0 ? (myWallet.availableBalance / totalPoolSavings) * 100 : 0}
                          barClassName="bg-emerald-400"
                          trackClassName="bg-white/15"
                          heightClassName="h-2"
                          label="Wallet pool share"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/15 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <span className="text-xs text-teal-100">
                          3x Credit Capacity: <strong className="text-white"><AnimatedCurrency amount={myWallet.availableBalance * 3} currency={currency} /></strong>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openDepositModalForMember(myWallet.memberId)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Top Up Week {currentCalWeek}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLoanModalOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>0% Loan</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-200 mr-1">
                          Quick Week {currentCalWeek} Tier:
                        </span>
                        {WEEKLY_TIERS.map((tier) => (
                          <button
                            key={`ov-tier-${tier.id}`}
                            type="button"
                            onClick={() => openDepositModalForMember(myWallet.memberId, tier.amount, currentCalWeek)}
                            className="rounded-lg border border-white/20 bg-white/10 hover:bg-amber-600 hover:border-amber-500 px-2 py-1 text-[11px] font-semibold text-white transition-colors tabular-nums whitespace-nowrap"
                          >
                            {formatMoney(tier.amount, currency)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </SaccoWidget>
              ) : (
                <SaccoWidget
                  className="flex-1"
                  title="Household Sacco Treasury Oversight"
                  subtitle="System Administrator view across all auto-provisioned member wallets"
                  icon={<Wallet className="h-5 w-5" />}
                  iconClassName="bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400"
                  actions={
                    onSyncWallets && (
                      <button
                        type="button"
                        onClick={() => {
                          onSyncWallets();
                          setWalletSyncNotice(`Verified and synchronized ${memberWallets.length} household Sacco wallets.`);
                          setTimeout(() => setWalletSyncNotice(null), 4000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 transition-colors"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Sync Wallets</span>
                      </button>
                    )
                  }
                >
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                        <span className="text-[10px] text-slate-500 block">Provisioned Wallets</span>
                        <strong className="font-display text-lg text-slate-900 dark:text-slate-100 tabular-nums">
                          {memberWallets.length}
                        </strong>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                        <span className="text-[10px] text-slate-500 block">Pending POPs</span>
                        <strong className="font-display text-lg text-amber-700 dark:text-amber-400 tabular-nums">
                          {pendingDepositsCount}
                        </strong>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                        <span className="text-[10px] text-slate-500 block">Week {currentCalWeek} Due</span>
                        <strong className="font-display text-lg text-rose-700 dark:text-rose-400 tabular-nums">
                          {missingWeeklyMembers.length}
                        </strong>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                        <span className="text-[10px] text-slate-500 block">Active Goals</span>
                        <strong className="font-display text-lg text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {goals.length}
                        </strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSubTab('wallets')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        <span>Open Wallets Directory</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openDepositModalForMember(members[0]?.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Upload className="h-3.5 w-3.5 text-amber-700" />
                        <span>Log Deposit for Member</span>
                      </button>
                    </div>
                  </div>
                </SaccoWidget>
              )}
            </div>

            <div className="xl:col-span-5 flex flex-col">
              <SaccoWidget
                className="flex-1"
                title="Sacco Governance & Rules"
                subtitle="Executive controls & charter highlights"
                icon={<ShieldCheck className="h-5 w-5" />}
                iconClassName="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400"
                actions={
                  <button
                    type="button"
                    onClick={() => setSubTab('charter')}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
                  >
                    8 Articles →
                  </button>
                }
              >
                <div className="flex h-full flex-col justify-between gap-4">
                  <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Auto-Provisioned Wallets:</strong> Every household member including Head of Household holds an active wallet.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Weekly Deposit Tiers:</strong> UGX 5,000 – UGX 50,000 per week with mandatory Proof of Payment.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-indigo-700 dark:text-indigo-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>0% Interest Loans:</strong> No guarantor &amp; no fixed repayment period; attach Proof of Repayment when paying back.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Dual Loan Approval:</strong> Dad approved by Mum (Treasurer); members approved by Dad (Chairman).
                      </span>
                    </li>
                  </ul>

                  <button
                    type="button"
                    onClick={() => setSubTab('charter')}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>Open Ledger &amp; Sacco Articles</span>
                  </button>
                </div>
              </SaccoWidget>
            </div>

            {/* OVERVIEW SNAPSHOT: AUTO-PROVISIONED HOUSEHOLD WALLETS */}
            <div className="xl:col-span-12">
              <SaccoWidget
                title="Household Member Wallets Snapshot"
                subtitle="Every household member—including Head of Household—automatically maintains an active Sacco wallet"
                icon={<LayoutGrid className="h-5 w-5" />}
                iconClassName="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400"
                badge={
                  <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                    {memberWallets.length} Active Wallets
                  </span>
                }
                actions={
                  <button
                    type="button"
                    onClick={() => setSubTab('wallets')}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
                  >
                    Manage All Wallets →
                  </button>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="pb-2.5 pr-3">Member &amp; Role</th>
                        <th className="pb-2.5 pr-3">Wallet Number</th>
                        <th className="pb-2.5 pr-3">Week {currentCalWeek}</th>
                        <th className="pb-2.5 pr-3 text-right">Verified Savings</th>
                        <th className="pb-2.5 pr-3 text-right">Active 0% Loan</th>
                        <th className="pb-2.5 pr-3 text-right">Net Equity</th>
                        <th className="pb-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {members
                        .slice()
                        .sort((a, b) => (walletByMemberId[b.id]?.availableBalance ?? 0) - (walletByMemberId[a.id]?.availableBalance ?? 0))
                        .map((m) => {
                          const w = walletByMemberId[m.id];
                          if (!w) return null;
                          const weekStatus = memberWeekStatusMap[m.id] ?? 'Missing';
                          const isSelf = activeMember?.id === m.id;
                          return (
                            <tr key={`snap-${m.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                              <td className="py-3 pr-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <MemberAvatar member={m} size="sm" />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {m.name} {isSelf ? '(You)' : ''}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      {m.role}
                                      {isDadMember(m) ? ' · Chairman' : isMumMember(m) ? ' · Treasurer' : ''}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {w.walletNumber}
                              </td>
                              <td className="py-3 pr-3 whitespace-nowrap">
                                {weekStatus === 'Approved' ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                                    <Check className="h-3 w-3" />
                                    <span>Paid</span>
                                  </span>
                                ) : weekStatus === 'Pending' ? (
                                  <span className="rounded-md bg-teal-100 dark:bg-teal-950/70 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                                    POP Pending
                                  </span>
                                ) : (
                                  <span className="rounded-md bg-amber-100 dark:bg-amber-950/80 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-300">
                                    Tier Due
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                                {formatMoney(w.availableBalance, currency)}
                              </td>
                              <td className="py-3 pr-3 text-right font-semibold text-rose-700 dark:text-rose-400 tabular-nums whitespace-nowrap">
                                {formatMoney(w.activeLoanBalance, currency)}
                              </td>
                              <td className="py-3 pr-3 text-right font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                                {formatMoney(w.netSavings, currency)}
                              </td>
                              <td className="py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {(isSelf || canInspectOtherReports) && (
                                    <button
                                      type="button"
                                      onClick={() => openDepositModalForMember(m.id, undefined, currentCalWeek)}
                                      className="rounded-lg bg-amber-700 hover:bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
                                    >
                                      Top Up
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedWalletMemberId(m.id);
                                      setSubTab('charter');
                                    }}
                                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                  >
                                    Ledger
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </SaccoWidget>
            </div>
          </>
        )}

        {/* TAB 2: WALLETS & WEEKLY TIERS DIRECTORY */}
        {subTab === 'wallets' && (
          <div className="xl:col-span-12">
            <SaccoWidget
              title="Household Member Sacco Wallets & Leaderboard"
              subtitle="Auto-provisioned live wallets for all household members including Head of Household, with animated balances and weekly export"
              icon={<LayoutGrid className="h-5 w-5" />}
              iconClassName="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400"
              badge={
                <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                  {filteredDirectoryMembers.length} of {memberWallets.length} Wallets
                </span>
              }
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
                    <input
                      type="text"
                      value={walletSearch}
                      onChange={(e) => setWalletSearch(e.target.value)}
                      placeholder="Search member or WAL..."
                      aria-label="Search member wallets"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 py-1 pl-7 pr-2.5 text-[11px] text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none w-44"
                    />
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'due', label: 'Week Due' },
                        { id: 'logged', label: 'Logged' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWalletStatusFilter(opt.id)}
                        className={`rounded-md px-2 py-1 transition-colors whitespace-nowrap ${
                          walletStatusFilter === opt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {canInspectOtherReports && onSyncWallets && (
                    <button
                      type="button"
                      onClick={() => {
                        onSyncWallets();
                        setWalletSyncNotice(`Verified and synchronized ${memberWallets.length} household Sacco wallets.`);
                        setTimeout(() => setWalletSyncNotice(null), 4000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Sync Wallets</span>
                    </button>
                  )}
                </div>
              }
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredDirectoryMembers.length === 0 ? (
                  <div className="col-span-full py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No household member wallets match your current search or filter.
                  </div>
                ) : (
                  filteredDirectoryMembers.map((m, idx) => {
                    const w = walletByMemberId[m.id];
                    if (!w) return null;
                    const isSelected = activeInspectedWalletId === m.id;
                    const isSelf = activeMember?.id === m.id;
                    const isDad = isDadMember(m);
                    const isMum = isMumMember(m);
                    const poolSharePct = totalPoolSavings > 0 ? Math.round((w.availableBalance / totalPoolSavings) * 100) : 0;
                    const streakPct = Math.min(100, Math.round((w.weeklyStreak / 52) * 100));

                    const memberLoans = loans.filter(
                      (l) => l.memberId === m.id && (l.status === 'Approved' || l.status === 'Disbursed' || l.status === 'Repaid')
                    );
                    const totalBorrowed = memberLoans.reduce((s, l) => s + l.amountRequested, 0);
                    const totalRepaid = memberLoans.reduce(
                      (s, l) => s + (l.amountRepaid ?? (l.status === 'Repaid' ? l.amountRequested : 0)),
                      0
                    );
                    const loanRepaidPct = totalBorrowed > 0 ? Math.round((totalRepaid / totalBorrowed) * 100) : 100;

                    const weekStatus = memberWeekStatusMap[m.id] ?? 'Missing';
                    const wasReminderSent = pushedWeekMemberIds.has(m.id);

                    return (
                      <div
                        key={m.id}
                        className={`rounded-2xl border p-4 transition-all duration-200 hover:shadow-md flex flex-col justify-between gap-3 ${
                          isSelected
                            ? 'border-amber-600 bg-amber-50/40 dark:border-amber-600 dark:bg-amber-950/20 shadow-sm'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950/60 font-bold text-[11px] text-amber-800 dark:text-amber-300 shrink-0">
                                {idx + 1}
                              </span>
                              <MemberAvatar member={m} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                                    {m.name} {isSelf ? '(You)' : ''}
                                  </p>
                                  {isDad && (
                                    <span className="rounded bg-amber-100 dark:bg-amber-950 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:text-amber-300">
                                      Chairman
                                    </span>
                                  )}
                                  {isMum && (
                                    <span className="rounded bg-teal-100 dark:bg-teal-950 px-1.5 py-0.5 text-[9px] font-bold text-teal-800 dark:text-teal-300">
                                      Treasurer
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                  {w.walletNumber} · {m.role}
                                </p>
                              </div>
                            </div>

                            <div className="shrink-0">
                              {weekStatus === 'Missing' ? (
                                <span
                                  title={
                                    wasReminderSent
                                      ? `Automated Week ${currentCalWeek} push reminder active`
                                      : `Week ${currentCalWeek} deposit tier not yet logged`
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-amber-100 dark:bg-amber-950/80 border border-amber-300/70 dark:border-amber-800 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-300"
                                >
                                  <BellRing className="h-3 w-3" />
                                  <span>Wk {currentCalWeek} Due</span>
                                </span>
                              ) : weekStatus === 'Pending' ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-teal-100 dark:bg-teal-950/70 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                                  <span>Wk {currentCalWeek} POP</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                                  <Check className="h-3 w-3" />
                                  <span>Wk {currentCalWeek} Paid</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-slate-100 dark:border-slate-800 py-2.5 text-xs">
                            <div>
                              <span className="text-[10px] text-slate-400 block">Verified Savings</span>
                              <strong className="text-slate-900 dark:text-slate-100">
                                <AnimatedCurrency amount={w.availableBalance} currency={currency} />
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Pending POP</span>
                              <strong className="text-amber-700 dark:text-amber-400">
                                <AnimatedCurrency amount={w.pendingBalance} currency={currency} />
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Active Loan</span>
                              <strong className="text-rose-700 dark:text-rose-400">
                                <AnimatedCurrency amount={w.activeLoanBalance} currency={currency} />
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Net Equity</span>
                              <strong className="text-emerald-700 dark:text-emerald-400">
                                <AnimatedCurrency amount={w.netSavings} currency={currency} />
                              </strong>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-slate-500 dark:text-slate-400">Weekly Consistency</span>
                                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                                  {w.weeklyStreak} / 52 wks ({streakPct}%)
                                </span>
                              </div>
                              <AnimatedProgressBar
                                percentage={streakPct}
                                barClassName="bg-teal-600"
                                heightClassName="h-1.5"
                                label={`${m.name} weekly streak`}
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-slate-500 dark:text-slate-400">Pool Share</span>
                                <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                                  {poolSharePct}% of Sacco pool
                                </span>
                              </div>
                              <AnimatedProgressBar
                                percentage={poolSharePct}
                                barClassName="bg-amber-600"
                                heightClassName="h-1.5"
                                label={`${m.name} pool share`}
                              />
                            </div>

                            {totalBorrowed > 0 && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-slate-500 dark:text-slate-400">Loan Repayment Progress</span>
                                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                    {loanRepaidPct}% cleared
                                  </span>
                                </div>
                                <AnimatedProgressBar
                                  percentage={loanRepaidPct}
                                  barClassName="bg-emerald-600"
                                  heightClassName="h-1.5"
                                  label={`${m.name} loan repayment progress`}
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pt-1">
                          {(isSelf || canInspectOtherReports) && (
                            <button
                              type="button"
                              onClick={() => openDepositModalForMember(m.id, undefined, currentCalWeek)}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-700 hover:bg-amber-800 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Top Up</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedWalletMemberId(m.id);
                              setSubTab('charter');
                            }}
                            className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            Inspect Ledger
                          </button>
                          {(isSelf || canInspectOtherReports) && (
                            <button
                              type="button"
                              onClick={() => openMemberWeeklyReport(m.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 transition-colors whitespace-nowrap"
                              title="Generate & export weekly payments report"
                            >
                              <Download className="h-3 w-3" />
                              <span>Report</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </SaccoWidget>
          </div>
        )}

        {/* WEEKLY SAVINGS TIERS & POP QUEUE (In Wallets & Weekly Tiers tab) */}
        {subTab === 'wallets' && (
          <div className="xl:col-span-12">
            <SaccoWidget
              title="Weekly Savings & POP Verification"
              subtitle={`Week ${currentCalWeek} · Tiers UGX 5,000 – 50,000 with Proof of Payment`}
              icon={<Calendar className="h-5 w-5" />}
              iconClassName="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400"
              badge={
                pendingDepositsCount > 0 ? (
                  <span className="rounded-md bg-rose-100 dark:bg-rose-950/70 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                    {pendingDepositsCount} Pending POP
                  </span>
                ) : undefined
              }
              actions={
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openMemberWeeklyReport(activeMember?.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/40 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 whitespace-nowrap"
                  >
                    <Download className="h-3 w-3" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openDepositModalForMember(activeMember?.id)}
                    className="rounded-lg bg-amber-700 hover:bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
                  >
                    + Deposit
                  </button>
                </div>
              }
            >
              <div className="space-y-5">
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                    Select Weekly Tier (UGX 5,000 – UGX 50,000)
                  </h4>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {WEEKLY_TIERS.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => openDepositModalForMember(activeMember?.id, tier.amount, currentCalWeek)}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 text-center transition-all duration-200 hover:border-amber-600"
                      >
                        <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                          {tier.badge}
                        </span>
                        <p className="mt-1 font-display text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(tier.amount, currency)}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Automated Weekly Push Reminders & Member Compliance */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bell className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Week {currentCalWeek} Automated Tier Reminders
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {missingWeeklyMembers.length === 0
                            ? 'All household members have logged their weekly tier.'
                            : `${missingWeeklyMembers.length} of ${members.length} members still due · Auto-push active`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {browserNotificationPermission === 'default' && onEnableBrowserNotifications && (
                        <button
                          type="button"
                          onClick={async () => {
                            const perm = await onEnableBrowserNotifications();
                            setReminderPushNotice(
                              perm === 'granted'
                                ? 'Device push notifications enabled for weekly Sacco tier reminders.'
                                : 'In-app Sacco reminder badges remain active.'
                            );
                            setTimeout(() => setReminderPushNotice(null), 4000);
                          }}
                          className="rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 transition-colors"
                        >
                          Enable Device Push
                        </button>
                      )}
                      {canInspectOtherReports && missingWeeklyMembers.length > 0 && onSendWeeklyReminders && (
                        <button
                          type="button"
                          onClick={() => {
                            onSendWeeklyReminders();
                            setReminderPushNotice(
                              `Dispatched Week ${currentCalWeek} push reminders to ${missingWeeklyMembers.length} member${missingWeeklyMembers.length === 1 ? '' : 's'}.`
                            );
                            setTimeout(() => setReminderPushNotice(null), 4000);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-700 hover:bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
                        >
                          <BellRing className="h-3 w-3" />
                          <span>Send Push Reminder ({missingWeeklyMembers.length})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {missingWeeklyMembers.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {missingWeeklyMembers.map((mm) => (
                        <div
                          key={mm.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {mm.name}
                          </span>
                          <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            {pushedWeekMemberIds.has(mm.id) ? 'Reminder Sent' : 'Pending Tier'}
                          </span>
                          {canInspectOtherReports && onSendWeeklyReminders && (
                            <button
                              type="button"
                              onClick={() => {
                                onSendWeeklyReminders(mm.id);
                                setReminderPushNotice(`Sent Week ${currentCalWeek} push reminder to ${mm.name}.`);
                                setTimeout(() => setReminderPushNotice(null), 3500);
                              }}
                              title={`Send weekly tier push reminder to ${mm.name}`}
                              className="rounded bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-300 hover:bg-amber-200"
                            >
                              Nudge
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Treasurer POP Verification Queue */}
                {(isCurrentActiveMum || isCurrentActiveDad || isSysAdmin) && pendingDepositsCount > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200 text-xs">
                      <FileCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                      <span>POP Review Queue ({pendingDepositsCount} awaiting Treasurer)</span>
                    </div>
                    <div className="space-y-2">
                      {deposits
                        .filter((d) => d.status === 'Pending')
                        .map((d) => (
                          <div
                            key={d.id}
                            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 p-3"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                                  {d.memberName}
                                </span>
                                <span className="font-display font-bold text-xs text-amber-700 dark:text-amber-400">
                                  {formatMoney(d.amount, currency)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {d.date} {d.weekNumber ? `· Week ${d.weekNumber}` : ''} {d.reference ? `· Ref: ${d.reference}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {d.proofs && d.proofs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setPopViewerAttachment(d.proofs![0])}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                                >
                                  <Eye className="h-3 w-3 text-teal-600" />
                                  <span>POP</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onVerifyDeposit?.(d.id, 'Approved')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
                              >
                                <Check className="h-3 w-3" />
                                <span>Verify</span>
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* My Recent Weekly Contribution Log */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      My Weekly Deposits ({deposits.filter((d) => d.memberId === activeMember?.id).length})
                    </h4>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {deposits.filter((d) => d.memberId === activeMember?.id).length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                        No weekly deposits recorded yet. Tap "+ Deposit" above to begin!
                      </p>
                    ) : (
                      deposits
                        .filter((d) => d.memberId === activeMember?.id)
                        .map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                                  {formatMoney(d.amount, currency)}
                                </span>
                                <span className="rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                  {d.weekNumber ? `Wk ${d.weekNumber}` : 'Weekly'}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    d.status === 'Approved'
                                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  }`}
                                >
                                  {d.status}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {d.date} · {d.paymentMethod} {d.verifiedBy ? `· ${d.verifiedBy}` : ''}
                              </p>
                            </div>
                            {d.proofs && d.proofs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setPopViewerAttachment(d.proofs![0])}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 shrink-0"
                              >
                                <Paperclip className="h-3 w-3 text-amber-600" />
                                <span>POP</span>
                              </button>
                            )}
                          </div>
                        ))
                    )}
                  </div>
                </div>
              </div>
            </SaccoWidget>
          </div>
        )}

        {/* WIDGET 5: 0% INTEREST LOANS & REPAYMENT PLANS WITH PROOF */}
        {subTab === 'loans' && (
          <div className="xl:col-span-7 flex flex-col">
            <SaccoWidget
              className="flex-1"
              title="0% Loans & Repayment Plans"
              subtitle="No guarantor · Flexible repayment · Proof of repayment required"
              icon={<CreditCard className="h-5 w-5" />}
              iconClassName="bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400"
              badge={
                <span className="rounded-md bg-teal-100 dark:bg-teal-950/70 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                  0% Interest
                </span>
              }
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'needs-action', label: 'Needs Action' },
                        { id: 'active', label: 'Active' },
                        { id: 'repaid', label: 'Repaid' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLoanStatusFilter(opt.id)}
                        className={`rounded-md px-2 py-1 transition-colors whitespace-nowrap ${
                          loanStatusFilter === opt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLoanModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 hover:bg-teal-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Apply</span>
                  </button>
                </div>
              }
            >
              <div className="space-y-3.5 max-h-[560px] overflow-y-auto pr-1">
                {filteredLoans.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-10 text-center">
                    {loans.length === 0
                      ? 'No loan applications yet. Members can borrow up to 3x their wallet savings at 0% interest with no guarantor or fixed repayment period.'
                      : 'No loans match the selected status filter.'}
                  </p>
                ) : (
                  filteredLoans.map((l) => {
                    const canApprove = canApproveLoan(l);
                    const isDadApplicant =
                      l.memberId === 'mem-1' ||
                      l.memberName === 'Head of Household' ||
                      l.requiredApproverRole === 'Sacco Treasurer (Mum)';
                    const repaid = l.amountRepaid ?? (l.status === 'Repaid' ? l.amountRequested : 0);
                    const remaining = Math.max(0, l.amountRequested - repaid);
                    const repaidPct = l.amountRequested > 0 ? Math.min(100, Math.round((repaid / l.amountRequested) * 100)) : 0;
                    const canRecordRepayment =
                      (l.status === 'Disbursed' || l.status === 'Approved') &&
                      remaining > 0 &&
                      (activeMember?.id === l.memberId || isCurrentActiveMum || isCurrentActiveDad || isSysAdmin);

                    return (
                      <div
                        key={l.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                                {l.memberName}
                              </span>
                              <span className="font-display font-bold text-sm text-teal-700 dark:text-teal-400">
                                <AnimatedCurrency amount={l.amountRequested} currency={currency} />
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  l.status === 'Disbursed' || l.status === 'Repaid'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : l.status === 'Pending Approval'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {l.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              Purpose: <strong className="text-slate-900 dark:text-slate-100">{l.purpose}</strong>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              0% Interest · No guarantor · Approver: {isDadApplicant ? 'Sacco Treasurer (Mum)' : 'Sacco Chairman (Dad)'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {l.status === 'Pending Approval' && (
                              canApprove ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onUpdateLoanStatus(l.id, 'Disbursed')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors"
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>Approve</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onUpdateLoanStatus(l.id, 'Rejected', 'Exceeded limit or insufficient reserves')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors"
                                  >
                                    <X className="h-3 w-3" />
                                    <span>Reject</span>
                                  </button>
                                </>
                              ) : (
                                <span className="rounded-lg bg-slate-200/80 dark:bg-slate-800 px-2.5 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                  Awaiting {isDadApplicant ? 'Mum' : 'Dad'}
                                </span>
                              )
                            )}
                            {canRecordRepayment && onRepayLoan && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRepayLoanTarget(l);
                                  setRepayAmount('');
                                  setRepayRef('');
                                  setRepayNotes('');
                                  setRepayProofs([]);
                                  setRepayUploadError(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 hover:bg-teal-800 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors"
                              >
                                <Upload className="h-3 w-3" />
                                <span>Pay &amp; Attach Proof</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {(l.status === 'Disbursed' || l.status === 'Approved' || l.status === 'Repaid') && (
                          <div className="space-y-1.5 rounded-lg bg-white dark:bg-slate-900/80 p-3 border border-slate-100 dark:border-slate-800">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                Repayment Plan ({repaidPct}% cleared)
                              </span>
                              <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                                Paid: <strong>{formatMoney(repaid, currency)}</strong> · Bal: <strong>{formatMoney(remaining, currency)}</strong>
                              </span>
                            </div>
                            <AnimatedProgressBar
                              percentage={repaidPct}
                              barClassName={repaidPct >= 100 ? 'bg-emerald-600' : 'bg-teal-600'}
                              heightClassName="h-2"
                              label={`Repayment progress for ${l.purpose}`}
                            />

                            {l.repayments && l.repayments.length > 0 && (
                              <div className="pt-2 space-y-1.5 border-t border-slate-100 dark:border-slate-800 mt-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Repayment Submissions &amp; Proof Attachments ({l.repayments.length})
                                </span>
                                {l.repayments.map((rep) => (
                                  <div
                                    key={rep.id}
                                    className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 dark:bg-slate-800/60 rounded-lg px-2.5 py-1.5"
                                  >
                                    <div className="min-w-0 truncate">
                                      <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                                        +{formatMoney(rep.amountPaid, currency)}
                                      </strong>{' '}
                                      <span className="text-slate-500 dark:text-slate-400">
                                        · {rep.date} · {rep.paymentMethod}
                                        {rep.reference ? ` · Ref: ${rep.reference}` : ''}
                                      </span>
                                    </div>
                                    {rep.proofs && rep.proofs.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setPopViewerAttachment(rep.proofs[0])}
                                        className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-slate-100 shrink-0"
                                      >
                                        <Paperclip className="h-2.5 w-2.5" />
                                        <span>Proof ({rep.proofs.length})</span>
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </SaccoWidget>
          </div>
        )}

        {/* WIDGET 6: QUICK LOAN REPAYMENT ESTIMATOR CALCULATOR */}
        {subTab === 'loans' && (
          <div className="xl:col-span-5 flex flex-col">
            <SaccoWidget
              title="Quick Loan Repayment Estimator"
              subtitle="0% interest-free · Plan weekly or monthly repayments at your own pace"
              icon={<Calculator className="h-5 w-5" />}
              iconClassName="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400"
              badge={
                <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                  0% Interest
                </span>
              }
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setLoanAmount(String(loanEstimate.principal || 100000));
                    setLoanModalOpen(true);
                  }}
                  className="rounded-lg bg-teal-700 hover:bg-teal-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
                >
                  Apply Now
                </button>
              }
            >
              <div className="space-y-4 text-xs">
                {/* Active Loan or Borrowing Limit Quick Fill */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    Quick fill:
                  </span>
                  {[100000, 250000, 500000, 1000000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEstPrincipal(String(preset))}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                        Number(estPrincipal) === preset
                          ? 'bg-indigo-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {formatMoney(preset, currency)}
                    </button>
                  ))}
                  {mySavings > 0 && (
                    <button
                      type="button"
                      onClick={() => setEstPrincipal(String(mySavings * 3))}
                      className="rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-2 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100"
                    >
                      Max 3x Limit
                    </button>
                  )}
                  {loans
                    .filter(
                      (l) =>
                        (l.status === 'Disbursed' || l.status === 'Approved') &&
                        l.amountRequested - (l.amountRepaid ?? 0) > 0
                    )
                    .slice(0, 1)
                    .map((activeLoan) => {
                      const rem = Math.max(0, activeLoan.amountRequested - (activeLoan.amountRepaid ?? 0));
                      return (
                        <button
                          key={activeLoan.id}
                          type="button"
                          onClick={() => setEstPrincipal(String(rem))}
                          className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100"
                        >
                          Active Balance ({formatMoney(rem, currency)})
                        </button>
                      );
                    })}
                </div>

                {/* Principal Amount Input & Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sacco-estimator-principal"
                      className="font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Loan Principal ({currency})
                    </label>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatMoney(loanEstimate.principal, currency)}
                    </span>
                  </div>
                  <input
                    id="sacco-estimator-principal"
                    type="number"
                    min="10000"
                    step="10000"
                    value={estPrincipal}
                    onChange={(e) => setEstPrincipal(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-indigo-600 focus:outline-none tabular-nums"
                  />
                  <input
                    type="range"
                    aria-label="Loan principal slider"
                    min={10000}
                    max={Math.max(2000000, mySavings * 3 || 1000000)}
                    step={10000}
                    value={Math.min(Math.max(10000, loanEstimate.principal), Math.max(2000000, mySavings * 3 || 1000000))}
                    onChange={(e) => setEstPrincipal(e.target.value)}
                    className="w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                {/* Planning Mode & Cadence Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Repayment Cadence
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                      <button
                        type="button"
                        onClick={() => setEstCadence('weekly')}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                          estCadence === 'weekly'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        Weekly
                      </button>
                      <button
                        type="button"
                        onClick={() => setEstCadence('monthly')}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                          estCadence === 'monthly'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        Monthly
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Estimate By
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                      <button
                        type="button"
                        onClick={() => setEstMode('by-installment')}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                          estMode === 'by-installment'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        Amount / Pay
                      </button>
                      <button
                        type="button"
                        onClick={() => setEstMode('by-duration')}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                          estMode === 'by-duration'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        Target Time
                      </button>
                    </div>
                  </div>
                </div>

                {estMode === 'by-installment' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="sacco-estimator-installment"
                        className="font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Planned {estCadence === 'weekly' ? 'Weekly' : 'Monthly'} Payment ({currency})
                      </label>
                      <div className="flex items-center gap-1">
                        {[10000, 25000, 50000, 100000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setEstInstallment(String(amt))}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                              Number(estInstallment) === amt
                                ? 'bg-teal-700 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            {amt / 1000}k
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      id="sacco-estimator-installment"
                      type="number"
                      min="1000"
                      step="1000"
                      value={estInstallment}
                      onChange={(e) => setEstInstallment(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none tabular-nums"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="sacco-estimator-periods"
                        className="font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Target Payoff Timeline
                      </label>
                      <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                        {estPeriods} {estCadence === 'weekly' ? (estPeriods === 1 ? 'week' : 'weeks') : (estPeriods === 1 ? 'month' : 'months')}
                      </span>
                    </div>
                    <input
                      id="sacco-estimator-periods"
                      type="range"
                      min={1}
                      max={estCadence === 'weekly' ? 52 : 24}
                      step={1}
                      value={Math.min(estPeriods, estCadence === 'weekly' ? 52 : 24)}
                      onChange={(e) => setEstPeriods(Number(e.target.value))}
                      className="w-full accent-teal-600 cursor-pointer"
                    />
                  </div>
                )}

                {/* Estimated Schedule Output Panel */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                        Est. {estCadence === 'weekly' ? 'Weekly' : 'Monthly'} Payment
                      </span>
                      <strong className="font-display text-base text-teal-700 dark:text-teal-400">
                        <AnimatedCurrency amount={loanEstimate.installment} currency={currency} />
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                        Payoff Schedule (0% Interest)
                      </span>
                      <strong className="font-display text-base text-slate-900 dark:text-slate-100 tabular-nums">
                        {loanEstimate.principal > 0
                          ? `${loanEstimate.totalInstallments} ${
                              estCadence === 'weekly'
                                ? loanEstimate.totalInstallments === 1
                                  ? 'week'
                                  : 'weeks'
                                : loanEstimate.totalInstallments === 1
                                ? 'month'
                                : 'months'
                            }`
                          : '—'}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      Interest Charged: <strong className="text-emerald-700 dark:text-emerald-400">{formatMoney(0, currency)} (0%)</strong>
                    </span>
                    <span>
                      Clears around: <strong className="text-slate-900 dark:text-slate-100">{loanEstimate.payoffDateLabel}</strong>
                    </span>
                  </div>

                  {loanEstimate.principal > 0 && loanEstimate.finalInstallment !== loanEstimate.installment && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Final balancing installment: <strong className="tabular-nums">{formatMoney(loanEstimate.finalInstallment, currency)}</strong>
                    </p>
                  )}

                  {/* 3x Wallet Borrowing Capacity Meter */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        3x Wallet Credit Usage ({formatMoney(loanEstimate.maxCreditCapacity, currency)} max)
                      </span>
                      <span
                        className={`font-semibold ${
                          loanEstimate.withinCreditLimit
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {loanEstimate.withinCreditLimit
                          ? 'Eligible Now'
                          : `Need +${formatMoney(loanEstimate.additionalSavingsNeeded, currency)} saved`}
                      </span>
                    </div>
                    <AnimatedProgressBar
                      percentage={loanEstimate.capacityRatioPct}
                      barClassName={loanEstimate.withinCreditLimit ? 'bg-emerald-600' : 'bg-amber-600'}
                      heightClassName="h-1.5"
                      label="3x borrowing limit utilization"
                    />
                  </div>
                </div>
              </div>
            </SaccoWidget>
          </div>
        )}

        {/* PROFESSIONAL ANALYTICS: CASHFLOW, EQUITY & DIVIDEND ESTIMATOR */}
        {subTab === 'analytics' && (
          <div className="xl:col-span-7 flex flex-col">
            <SaccoCashflowEquityWidget
              wallets={memberWallets}
              deposits={deposits}
              loans={loans}
              currency={currency}
              currentWeek={currentCalWeek}
              totalPoolSavings={totalPoolSavings}
              colorMode={colorMode}
            />
          </div>
        )}

        {subTab === 'analytics' && (
          <div className="xl:col-span-5 flex flex-col">
            <SaccoDividendEstimatorWidget
              wallets={memberWallets}
              totalPoolSavings={totalPoolSavings}
              currency={currency}
            />
          </div>
        )}

        {subTab === 'wallets' && (
          <div className="xl:col-span-12">
            <SaccoComplianceMatrixWidget
              members={members}
              deposits={deposits}
              currentWeek={currentCalWeek}
              currentIsoYear={currentWeekInfo.isoYear}
              activeMemberId={activeMember?.id}
              canManageReminders={canInspectOtherReports}
              onQuickLogWeek={(wk) => openDepositModalForMember(activeMember?.id, undefined, wk)}
              onNudgeMember={
                onSendWeeklyReminders
                  ? (member) => {
                      onSendWeeklyReminders(member.id);
                      setReminderPushNotice(`Sent Week ${currentCalWeek} push reminder to ${member.name}.`);
                      setTimeout(() => setReminderPushNotice(null), 3500);
                    }
                  : undefined
              }
            />
          </div>
        )}

        {/* WIDGET 7: HOUSEHOLD SAVINGS GOALS */}
        {subTab === 'analytics' && (
          <div className="xl:col-span-12">
            <SaccoWidget
              title="Household Savings Goals"
              subtitle="Collective targets for family projects & safety reserves"
              icon={<Target className="h-5 w-5" />}
              iconClassName="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400"
              actions={
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-700 hover:bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Goal</span>
                </button>
              }
            >
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {goals.map((g) => {
                  const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100)) : 0;
                  const isAchieved = g.targetAmount > 0 && g.currentAmount >= g.targetAmount;
                  return (
                    <div
                      key={g.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all duration-300 ${
                        isAchieved
                          ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/20 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                            {g.title}
                          </h4>
                          {isAchieved ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-950/80 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 shrink-0">
                              <Trophy className="h-3 w-3" />
                              <span>Achieved</span>
                            </span>
                          ) : (
                            <span className="rounded-md bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 shrink-0 tabular-nums">
                              {pct}%
                            </span>
                          )}
                        </div>
                        {g.description && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{g.description}</p>
                        )}
                        <AnimatedProgressBar
                          percentage={pct}
                          barClassName={isAchieved ? 'bg-emerald-600' : 'bg-amber-700'}
                          heightClassName="h-2"
                          label={g.title}
                        />
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          <span><AnimatedCurrency amount={g.currentAmount} currency={currency} /></span>
                          <span className="text-slate-400 tabular-nums">Target: {formatMoney(g.targetAmount, currency)}</span>
                        </div>
                      </div>

                      {isAchieved ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => triggerGoalCelebration(g)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 py-1.5 text-[11px] font-semibold text-white transition-colors"
                          >
                            <PartyPopper className="h-3.5 w-3.5" />
                            <span>Celebrate Goal</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setContributeGoalId(g.id)}
                            className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 transition-colors"
                          >
                            + Add
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setContributeGoalId(g.id)}
                          className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/40 py-1.5 text-[11px] font-semibold text-amber-950 dark:text-amber-200 hover:bg-amber-100 transition-colors"
                        >
                          + Allocate Savings
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </SaccoWidget>
          </div>
        )}

        {/* WIDGET 8: WALLET ACTIVITY & AUDIT LEDGER (Searchable & Filterable) */}
        {subTab === 'charter' && inspectedWallet && (
          <div className="xl:col-span-12">
            <SaccoWidget
              title={`Wallet Activity & Audit Log — ${inspectedWallet.memberName}`}
              subtitle={`${inspectedWallet.walletNumber} · Deposits, POPs, loan disbursements & repayment proofs`}
              icon={<History className="h-5 w-5" />}
              iconClassName="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
                    <input
                      type="text"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder="Filter ref or notes..."
                      aria-label="Filter wallet transactions"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 py-1 pl-7 pr-2 text-[11px] text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none w-36"
                    />
                  </div>
                  <select
                    value={ledgerTypeFilter}
                    onChange={(e) =>
                      setLedgerTypeFilter(e.target.value as 'All' | SaccoWalletTransaction['type'])
                    }
                    aria-label="Filter transaction type"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <option value="All">All Types</option>
                    <option value="Weekly Deposit">Weekly Deposit</option>
                    <option value="Loan Disbursement">Loan Disbursement</option>
                    <option value="Loan Repayment">Loan Repayment</option>
                  </select>
                  <select
                    value={activeInspectedWalletId}
                    onChange={(e) => setSelectedWalletMemberId(e.target.value)}
                    aria-label="Inspect wallet member"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  {(activeMember?.id === inspectedWallet.memberId || canInspectOtherReports) && (
                    <button
                      type="button"
                      onClick={() => openMemberWeeklyReport(inspectedWallet.memberId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 hover:bg-teal-800 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
                    >
                      <Download className="h-3 w-3" />
                      <span>Weekly Report</span>
                    </button>
                  )}
                </div>
              }
            >
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto pr-1">
                {filteredWalletTransactions.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No matching wallet transactions found for {inspectedWallet.memberName}.
                  </p>
                ) : (
                  filteredWalletTransactions.map((tx) => {
                    const isCredit = tx.type === 'Weekly Deposit' || tx.type === 'Loan Repayment';
                    return (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`flex h-8 w-8 items-center justify-center rounded-xl shrink-0 ${
                              isCredit
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowDownLeft className="h-4 w-4" />
                            ) : (
                              <ArrowUpRight className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                                {tx.type}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  tx.status === 'Completed'
                                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                }`}
                              >
                                {tx.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {tx.date} {tx.notes ? `· ${tx.notes}` : ''} {tx.reference ? `· Ref: ${tx.reference}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {tx.proofAttachment && (
                            <button
                              type="button"
                              onClick={() => setPopViewerAttachment(tx.proofAttachment!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                            >
                              <Paperclip className="h-3 w-3 text-amber-600" />
                              <span>Proof</span>
                            </button>
                          )}
                          <span
                            className={`font-display text-xs sm:text-sm font-bold tabular-nums ${
                              isCredit
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-indigo-700 dark:text-indigo-400'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatMoney(tx.amount, currency)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </SaccoWidget>
          </div>
        )}

        {/* WIDGET 8: SACCO CONSTITUTION & 8 CORE ARTICLES */}
        {subTab === 'charter' && (
          <div className="xl:col-span-12">
            <SaccoWidget
              title="Basaliza Family Sacco Constitution & Articles"
              subtitle="Official governance by-laws, weekly deposit rules, zero-interest terms & wallet reporting"
              icon={<BookOpen className="h-5 w-5" />}
              iconClassName="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400"
              badge={
                <span className="rounded-md bg-amber-100 dark:bg-amber-950 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                  8 Core Articles
                </span>
              }
              actions={
                <div className="flex items-center gap-2">
                  <div className="relative hidden sm:block">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
                    <input
                      type="text"
                      value={articlesSearch}
                      onChange={(e) => setArticlesSearch(e.target.value)}
                      placeholder="Search articles..."
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 pl-7 pr-2.5 text-[11px] text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none w-44"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                  >
                    <Printer className="h-3 w-3" />
                    <span className="hidden sm:inline">Print</span>
                  </button>
                </div>
              }
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {filteredArticles.map((art) => {
                  const isExpanded = expandedArticle === art.articleNumber || Boolean(articlesSearch.trim());
                  return (
                    <div
                      key={art.articleNumber}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 space-y-2.5"
                    >
                      <div
                        onClick={() => setExpandedArticle(isExpanded ? null : art.articleNumber)}
                        className="flex items-center justify-between cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-950/60 font-bold text-[11px] text-amber-800 dark:text-amber-300 shrink-0">
                            Art. {art.articleNumber}
                          </span>
                          <div>
                            <h4 className="font-display font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                              {art.title}
                            </h4>
                            <span className="rounded bg-slate-200/70 dark:bg-slate-700 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                              {art.tag}
                            </span>
                          </div>
                        </div>
                        <span className="text-slate-400">
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {art.summary}
                      </p>

                      {isExpanded && (
                        <ul className="pt-2 border-t border-slate-200/70 dark:border-slate-700 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                          {art.clauses.map((clause, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                              <span>{clause}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </SaccoWidget>
          </div>
        )}
      </div>

      {/* WEEKLY DEPOSIT MODAL WITH TIERS AND MANDATORY POP */}
      {depositModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDepositModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  Record Weekly Sacco Deposit
                </h3>
                <p className="text-[11px] text-slate-500">
                  Select weekly tier (UGX 5,000–50,000) and attach Proof of Payment (POP)
                </p>
              </div>
              <button
                type="button"
                aria-label="Close deposit modal"
                onClick={() => setDepositModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleDepositSubmit} className="space-y-4 text-xs">
              {canInspectOtherReports && members.length > 0 && (
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Credit Member Wallet
                  </label>
                  <select
                    value={depositTargetMemberId}
                    onChange={(e) => setDepositTargetMemberId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role}) — {walletByMemberId[m.id]?.walletNumber ?? 'Active Wallet'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Week Number Picker */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Week of the Year
                  </label>
                  <select
                    value={depositWeek}
                    onChange={(e) => setDepositWeek(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                  >
                    {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => (
                      <option key={w} value={w}>
                        Week {w} {w === currentCalWeek ? '(Current Week)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Payment Channel
                  </label>
                  <select
                    value={depositMethod}
                    onChange={(e) => setDepositMethod(e.target.value as SaccoDepositEntry['paymentMethod'])}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="Mobile Money">Mobile Money (MTN / Airtel)</option>
                    <option value="Cash">Cash Deposit to Treasurer</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Savings Deduction">Savings Deduction</option>
                  </select>
                </div>
              </div>

              {/* Weekly Tier Selection (UGX 5,000 to UGX 50,000) */}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Select Weekly Savings Tier (UGX 5,000 to UGX 50,000) *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {WEEKLY_TIERS.map((tier) => {
                    const isSelected = !isCustomTier && selectedTier === tier.amount;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => {
                          setSelectedTier(tier.amount);
                          setIsCustomTier(false);
                        }}
                        className={`rounded-xl border p-2.5 text-center transition-all ${
                          isSelected
                            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/70 font-bold text-amber-900 dark:text-amber-200 shadow-2xs'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        <span className="block text-[10px] text-slate-500">{tier.badge}</span>
                        <strong className="block text-xs">{formatMoney(tier.amount, currency)}</strong>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => setIsCustomTier(!isCustomTier)}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    {isCustomTier ? '← Use standard preset tiers' : '+ Enter custom weekly amount (5,000 - 50,000)'}
                  </button>
                  {isCustomTier && (
                    <input
                      type="number"
                      min="5000"
                      max="50000"
                      step="1000"
                      required
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder="e.g. 25000"
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                    />
                  )}
                </div>
              </div>

              {/* Transaction Ref */}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Transaction Reference / Receipt ID (Optional)
                </label>
                <input
                  type="text"
                  value={depositRef}
                  onChange={(e) => setDepositRef(e.target.value)}
                  placeholder="e.g. MM261214A or Bank Slip #104"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                />
              </div>

              {/* MANDATORY PROOF OF PAYMENT (POP) ATTACHMENT */}
              <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-amber-600" />
                    <span>Attach Proof of Payment (POP) *</span>
                  </span>
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                    Mandatory for verification
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Upload Mobile Money confirmation screenshot, bank deposit slip, or receipt photo.
                </p>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition-colors">
                  <Upload className="h-3.5 w-3.5 text-amber-600" />
                  <span>Choose POP Image / Receipt</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handlePopFileUpload}
                    className="hidden"
                  />
                </label>

                {uploadError && (
                  <p className="text-[11px] font-semibold text-rose-600">{uploadError}</p>
                )}

                {uploadedProofs.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {uploadedProofs.map((p, idx) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 p-2 border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate text-slate-800 dark:text-slate-200">{p.fileName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUploadedProofs((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-700 text-xs p-1"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={depositNotes}
                  onChange={(e) => setDepositNotes(e.target.value)}
                  placeholder="e.g. Week 50 savings contribution"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDepositModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-700 px-5 py-2 text-xs font-semibold text-white hover:bg-amber-800 transition-colors shadow-xs"
                >
                  Submit Deposit with POP
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 0% INTEREST LOAN APPLICATION MODAL (No Guarantor, No Repayment Period) */}
      {loanModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setLoanModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  Apply for 0% Interest-Free Loan
                </h3>
                <p className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
                  Zero Interest · No Guarantor Needed · No Fixed Repayment Period
                </p>
              </div>
              <button
                type="button"
                aria-label="Close loan modal"
                onClick={() => setLoanModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleLoanSubmit} className="space-y-4 text-xs">
              <div className="rounded-xl bg-teal-50 dark:bg-teal-950/40 p-3 border border-teal-200/60 dark:border-teal-900/60 text-xs text-teal-900 dark:text-teal-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Scale className="h-3.5 w-3.5 text-teal-700" />
                  <span>Approval Authority &amp; Terms</span>
                </p>
                <p className="text-[11px] leading-relaxed">
                  {isCurrentActiveDad
                    ? 'As the Household Head (Dad), your loan application will be reviewed and approved by Mum (Sacco Treasurer).'
                    : 'Your loan application will be reviewed and approved by the Household Head (Dad / Sacco Chairman).'}
                  {' '}No guarantor or fixed repayment period is required.
                </p>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Loan Amount Requested ({currency})
                </label>
                <input
                  type="number"
                  required
                  min="10000"
                  step="5000"
                  value={loanAmount}
                  onChange={(e) => setLoanAmount(e.target.value)}
                  placeholder="e.g. 500000"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Your wallet savings: {formatMoney(mySavings, currency)} (Max borrowing: {formatMoney(mySavings * 3, currency)})
                </p>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Purpose of Loan
                </label>
                <input
                  type="text"
                  required
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  placeholder="e.g. Term 1 School Fees Advance / Medical Emergency"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setLoanModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors shadow-xs"
                >
                  Submit 0% Loan Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOAN REPAYMENT MODAL WITH AMOUNT PAID INPUT & MANDATORY PROOF OF REPAYMENT */}
      {repayLoanTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setRepayLoanTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  Record 0% Loan Repayment
                </h3>
                <p className="text-[11px] text-slate-500">
                  Input amount paid and attach Proof of Repayment
                </p>
              </div>
              <button
                type="button"
                aria-label="Close repayment modal"
                onClick={() => setRepayLoanTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRepaySubmit} className="space-y-4 text-xs">
              {(() => {
                const paidSoFar = repayLoanTarget.amountRepaid ?? 0;
                const remBal = Math.max(0, repayLoanTarget.amountRequested - paidSoFar);
                return (
                  <>
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-1.5 border border-slate-200 dark:border-slate-700">
                      <p className="font-bold text-slate-900 dark:text-slate-100">{repayLoanTarget.memberName}</p>
                      <p className="text-slate-500 dark:text-slate-400">{repayLoanTarget.purpose}</p>
                      <div className="flex justify-between pt-1 text-[11px]">
                        <span>Principal: <strong>{formatMoney(repayLoanTarget.amountRequested, currency)}</strong></span>
                        <span className="font-semibold text-teal-700 dark:text-teal-400">
                          Remaining: {formatMoney(remBal, currency)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-medium text-slate-700 dark:text-slate-300">
                          Amount Paid ({currency}) *
                        </label>
                        <div className="flex items-center gap-1">
                          {[0.25, 0.5, 1].map((frac) => {
                            const preset = Math.max(1000, Math.round(remBal * frac));
                            return (
                              <button
                                key={frac}
                                type="button"
                                onClick={() => setRepayAmount(String(frac === 1 ? remBal : Math.min(remBal, preset)))}
                                className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-teal-100 hover:text-teal-800"
                              >
                                {frac === 1 ? 'Full' : `${frac * 100}%`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <input
                        type="number"
                        required
                        min="1"
                        max={remBal}
                        step="any"
                        value={repayAmount}
                        onChange={(e) => setRepayAmount(e.target.value)}
                        placeholder={`Enter amount paid (up to ${remBal})`}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Payment Channel
                        </label>
                        <select
                          value={repayMethod}
                          onChange={(e) => setRepayMethod(e.target.value as SaccoLoanRepayment['paymentMethod'])}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                        >
                          <option value="Mobile Money">Mobile Money</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="Cash">Cash to Treasurer</option>
                          <option value="Wallet Deduction">Wallet Deduction</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Reference ID (Optional)
                        </label>
                        <input
                          type="text"
                          value={repayRef}
                          onChange={(e) => setRepayRef(e.target.value)}
                          placeholder="e.g. MM-REP-901"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* MANDATORY PROOF OF REPAYMENT ATTACHMENT */}
                    <div className="rounded-xl border border-dashed border-teal-300 dark:border-teal-700 bg-teal-50/40 dark:bg-teal-950/30 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Paperclip className="h-3.5 w-3.5 text-teal-600" />
                          <span>Attach Proof of Repayment *</span>
                        </span>
                        <span className="text-[10px] text-teal-700 dark:text-teal-400 font-semibold">
                          Mandatory
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Upload Mobile Money confirmation screenshot, bank slip, or signed repayment receipt.
                      </p>
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition-colors">
                        <Upload className="h-3.5 w-3.5 text-teal-600" />
                        <span>Choose Proof Image / PDF</span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={handleRepayProofUpload}
                          className="hidden"
                        />
                      </label>

                      {repayUploadError && (
                        <p className="text-[11px] font-semibold text-rose-600">{repayUploadError}</p>
                      )}

                      {repayProofs.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {repayProofs.map((p, idx) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 p-2 border border-slate-200 dark:border-slate-800 text-xs"
                            >
                              <div className="flex items-center gap-2 truncate">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                <span className="truncate text-slate-800 dark:text-slate-200">{p.fileName}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setRepayProofs((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-rose-500 hover:text-rose-700 text-xs p-1"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={repayNotes}
                        onChange={(e) => setRepayNotes(e.target.value)}
                        placeholder="e.g. Partial repayment installment"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                      />
                    </div>

                    <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setRepayLoanTarget(null)}
                        className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                      >
                        Submit Repayment &amp; Proof
                      </button>
                    </div>
                  </>
                );
              })()}
            </form>
          </div>
        </div>
      )}

      {/* INDIVIDUAL WEEKLY PAYMENTS REPORT GENERATOR & EXPORT MODAL */}
      {reportModalOpen && reportMember && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setReportModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  Individual Weekly Payments Report
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Generate, filter, print, or export individual weekly contribution statements
                </p>
              </div>
              <button
                type="button"
                aria-label="Close weekly payments report"
                onClick={() => setReportModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Report Filters */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Member Account
                </label>
                {canInspectOtherReports ? (
                  <select
                    value={effectiveReportMemberId}
                    onChange={(e) => setReportMemberId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    {reportMember.name}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  From Week
                </label>
                <select
                  value={reportWeekFrom}
                  onChange={(e) => setReportWeekFrom(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => (
                    <option key={w} value={w}>
                      Week {w}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  To Week
                </label>
                <select
                  value={reportWeekTo}
                  onChange={(e) => setReportWeekTo(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => (
                    <option key={w} value={w}>
                      Week {w}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Status Filter
                </label>
                <select
                  value={reportStatusFilter}
                  onChange={(e) => setReportStatusFilter(e.target.value as 'All' | 'Approved' | 'Pending')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="All">All Submissions</option>
                  <option value="Approved">Approved Only</option>
                  <option value="Pending">Pending Verification</option>
                </select>
              </div>
            </div>

            {/* Report Summary Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3">
                <span className="text-[10px] text-slate-500 block">Wallet ID</span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {reportWallet?.walletNumber ?? 'N/A'}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3">
                <span className="text-[10px] text-slate-500 block">Verified Weekly Paid</span>
                <strong className="text-emerald-700 dark:text-emerald-400">
                  {formatMoney(reportStats.totalApproved, currency)}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3">
                <span className="text-[10px] text-slate-500 block">Pending POP</span>
                <strong className="text-amber-700 dark:text-amber-400">
                  {formatMoney(reportStats.totalPending, currency)}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3">
                <span className="text-[10px] text-slate-500 block">Payments / POP Rate</span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {reportStats.totalCount} ({reportStats.withPop} w/ POP)
                </strong>
              </div>
            </div>

            {/* Report Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5">Week</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Tier</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Channel</th>
                    <th className="px-3 py-2.5">POP</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredReportDeposits.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-slate-500 dark:text-slate-400">
                        No weekly payments found for {reportMember.name} in the selected filter range.
                      </td>
                    </tr>
                  ) : (
                    filteredReportDeposits.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-3 py-2.5 font-mono font-semibold">
                          {d.weekNumber ? `Wk ${d.weekNumber}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{d.date}</td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">
                          {d.tierLabel ?? 'Weekly Deposit'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-slate-100">
                          {formatMoney(d.amount, currency)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{d.paymentMethod}</td>
                        <td className="px-3 py-2.5">
                          {d.proofs && d.proofs.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setPopViewerAttachment(d.proofs![0])}
                              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-semibold hover:underline"
                            >
                              <Paperclip className="h-3 w-3" />
                              <span>View</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">None</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              d.status === 'Approved'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Export Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Average weekly deposit: <strong>{formatMoney(reportStats.avgWeekly, currency)}</strong>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportWeeklyPdf}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white px-3.5 py-2 text-xs font-semibold text-white transition-colors shadow-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export PDF (.pdf)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportWeeklyCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors shadow-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV (.csv)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportWeeklyHtml}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors shadow-xs"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Export Statement (.html)</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POP VIEWER MODAL */}
      {popViewerAttachment && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPopViewerAttachment(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Paperclip className="h-4 w-4 text-amber-600" />
                <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate max-w-[280px]">
                  {popViewerAttachment.fileName}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close proof viewer"
                onClick={() => setPopViewerAttachment(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 flex items-center justify-center">
              {popViewerAttachment.mimeType.startsWith('image/') || popViewerAttachment.dataUrl.startsWith('data:image/') ? (
                <img
                  src={popViewerAttachment.dataUrl}
                  alt={popViewerAttachment.fileName}
                  className="max-h-[50vh] max-w-full rounded-lg object-contain shadow-xs"
                />
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">
                  <FileText className="mx-auto h-12 w-12 text-slate-400 mb-2" />
                  <p>Document Attachment: {popViewerAttachment.fileName}</p>
                </div>
              )}
            </div>

            <div className="text-xs text-slate-500 flex justify-between items-center">
              <span>Uploaded by {popViewerAttachment.uploadedBy}</span>
              <a
                href={popViewerAttachment.dataUrl}
                download={popViewerAttachment.fileName}
                className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-semibold hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* PASSBOOK STATEMENT MODAL */}
      {statementModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setStatementModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  Official Sacco Member Passbook
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Verified wallet standing, weekly streak &amp; executive certification
                </p>
              </div>
              <button
                type="button"
                aria-label="Close member passbook"
                onClick={() => setStatementModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between font-bold">
                  <span>Member Account:</span>
                  <span>{myWallet?.memberName ?? activeMember?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Wallet Number:</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {myWallet?.walletNumber ?? 'Executive Oversight'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Designation:</span>
                  <span>{myWallet?.memberRole ?? activeMember?.role}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200/70 dark:border-slate-700/70 pt-2">
                  <span>Verified Weekly Savings:</span>
                  <span className="font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                    {formatMoney(mySavings, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Pending POP Verification:</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-300 tabular-nums">
                    {formatMoney(myWallet?.pendingBalance ?? 0, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Active 0% Loan Balance:</span>
                  <span className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                    {formatMoney(myWallet?.activeLoanBalance ?? 0, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Net Wallet Equity:</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatMoney(myWallet?.netSavings ?? mySavings, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200/70 dark:border-slate-700/70 pt-2">
                  <span>0% Interest Credit Entitlement (3x):</span>
                  <span className="font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                    {formatMoney(mySavings * 3, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Weekly Streak &amp; Pool Share:</span>
                  <span className="font-mono tabular-nums">
                    {myWallet?.weeklyStreak ?? myDepositsCount}/52 wks ·{' '}
                    {totalPoolSavings > 0 ? Math.round((mySavings / totalPoolSavings) * 100) : 0}% of pool
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 space-y-1">
                <p className="font-bold">Executive Certification:</p>
                <p>
                  Sacco Chairman: {dadMember?.name ?? 'Dad (Household Head)'} · Sacco Treasurer: {mumMember?.name ?? 'Mum'}
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStatementModalOpen(false);
                    openMemberWeeklyReport(myWallet?.memberId ?? activeMember?.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 px-3.5 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Weekly Report Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 transition-colors shadow-xs"
                >
                  Print / Save Passbook
                </button>
                <button
                  type="button"
                  onClick={() => setStatementModalOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATE GOAL MODAL */}
      {goalModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setGoalModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                Create Savings Goal
              </h3>
              <button
                type="button"
                aria-label="Close goal modal"
                onClick={() => setGoalModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleGoalSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Goal Title
                </label>
                <input
                  type="text"
                  required
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Solar Power Inverter"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Amount ({currency})
                </label>
                <input
                  type="number"
                  required
                  min="10000"
                  step="10000"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="e.g. 1500000"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Deadline (Optional)
                </label>
                <input
                  type="date"
                  value={goalDeadline}
                  onChange={(e) => setGoalDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={goalDesc}
                  onChange={(e) => setGoalDesc(e.target.value)}
                  placeholder="e.g. Backup power for study & work"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-700 px-5 py-2 text-xs font-semibold text-white hover:bg-amber-800 transition-colors shadow-xs"
                >
                  Save Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ALLOCATE SAVINGS TO GOAL MODAL */}
      {contributeGoalId && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setContributeGoalId(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                Allocate Savings to Goal
              </h3>
              <button
                type="button"
                aria-label="Close allocation modal"
                onClick={() => setContributeGoalId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleContributeSubmit} className="space-y-4 text-xs">
              {(() => {
                const targetGoal = goals.find((g) => g.id === contributeGoalId);
                const remainingToGoal = targetGoal
                  ? Math.max(0, targetGoal.targetAmount - targetGoal.currentAmount)
                  : 0;
                return (
                  <>
                    {targetGoal && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1">
                        <p className="font-bold text-slate-900 dark:text-slate-100">{targetGoal.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Saved: {formatMoney(targetGoal.currentAmount, currency)} / {formatMoney(targetGoal.targetAmount, currency)}
                        </p>
                      </div>
                    )}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-medium text-slate-700 dark:text-slate-300">
                          Contribution Amount ({currency})
                        </label>
                        {remainingToGoal > 0 && (
                          <button
                            type="button"
                            onClick={() => setContributeAmount(String(remainingToGoal))}
                            className="rounded bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200"
                          >
                            Complete Goal ({formatMoney(remainingToGoal, currency)})
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        required
                        min="1000"
                        step="500"
                        value={contributeAmount}
                        onChange={(e) => setContributeAmount(e.target.value)}
                        placeholder="e.g. 50000"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-700 focus:outline-none tabular-nums"
                      />
                    </div>
                  </>
                );
              })()}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setContributeGoalId(null)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-700 px-5 py-2 text-xs font-semibold text-white hover:bg-amber-800 transition-colors shadow-xs"
                >
                  Add Contribution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
