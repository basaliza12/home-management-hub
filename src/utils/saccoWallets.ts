import type {
  FamilyMember,
  SaccoDepositEntry,
  SaccoLoanEntry,
  SaccoMemberWallet,
} from '../types/hub';
import { isSystemAdminMember } from './auth';

/**
 * Every household member—including the Head of Household—must automatically receive
 * a personal Sacco wallet. Only the platform-level System Administrator operator account
 * is excluded (unless they also carry a Head of Household designation).
 */
export function isSaccoWalletEligibleMember(
  member?: Pick<FamilyMember, 'id' | 'role' | 'email' | 'isAdmin'> | null
): boolean {
  if (!member || !member.id) return false;
  if (member.role === 'Head of Household') return true;
  return !isSystemAdminMember(member);
}

export function buildDeterministicWalletNumber(
  memberId: string,
  index: number,
  usedNumbers?: Set<string>
): string {
  const cleanId = memberId
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(-3)
    .padStart(3, '0');
  const baseCandidate = `WAL-SAC-${String(index + 1).padStart(2, '0')}-${cleanId}`;
  if (!usedNumbers || !usedNumbers.has(baseCandidate)) {
    usedNumbers?.add(baseCandidate);
    return baseCandidate;
  }
  let suffix = 2;
  let candidate = `${baseCandidate}-${suffix}`;
  while (usedNumbers.has(candidate)) {
    suffix += 1;
    candidate = `${baseCandidate}-${suffix}`;
  }
  usedNumbers.add(candidate);
  return candidate;
}

export function ensureHouseholdSaccoWallets(
  familyMembers: FamilyMember[],
  existingWallets: SaccoMemberWallet[] = [],
  deposits: SaccoDepositEntry[] = [],
  loans: SaccoLoanEntry[] = []
): SaccoMemberWallet[] {
  const eligibleMembers = familyMembers.filter((m) => isSaccoWalletEligibleMember(m));
  const existingMap = new Map<string, SaccoMemberWallet>();
  const usedWalletNumbers = new Set<string>();

  for (const w of existingWallets) {
    if (w && w.memberId) {
      existingMap.set(w.memberId, w);
      if (w.walletNumber) {
        usedWalletNumbers.add(w.walletNumber);
      }
    }
  }

  const nowIso = new Date().toISOString();

  return eligibleMembers.map((member, idx) => {
    const existing = existingMap.get(member.id);
    const memberDeposits = deposits.filter((d) => d.memberId === member.id);
    const approvedDeposits = memberDeposits.filter((d) => d.status === 'Approved');
    const pendingDeposits = memberDeposits.filter((d) => d.status === 'Pending');

    const availableBalance = approvedDeposits.reduce((sum, d) => sum + d.amount, 0);
    const pendingBalance = pendingDeposits.reduce((sum, d) => sum + d.amount, 0);
    const totalLifetimeDeposited = availableBalance + pendingBalance;

    const activeLoanBalance = loans
      .filter(
        (l) =>
          l.memberId === member.id &&
          (l.status === 'Approved' || l.status === 'Disbursed')
      )
      .reduce(
        (sum, l) => sum + Math.max(0, l.amountRequested - (l.amountRepaid ?? 0)),
        0
      );

    const netSavings = availableBalance - activeLoanBalance;
    const weeklyStreak = new Set(
      approvedDeposits.map((d) => d.weekNumber ?? d.date)
    ).size;

    const sortedDeposits = [...memberDeposits].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    const preferredTier = sortedDeposits[0]?.tierLabel ?? existing?.preferredTier;
    const lastDepositDate = sortedDeposits[0]?.date ?? existing?.lastDepositDate;

    const walletNumber =
      existing?.walletNumber?.trim() ||
      buildDeterministicWalletNumber(member.id, idx, usedWalletNumbers);

    const unchanged =
      existing &&
      existing.memberName === member.name &&
      existing.memberRole === member.role &&
      existing.walletNumber === walletNumber &&
      existing.availableBalance === availableBalance &&
      existing.pendingBalance === pendingBalance &&
      existing.totalLifetimeDeposited === totalLifetimeDeposited &&
      existing.activeLoanBalance === activeLoanBalance &&
      existing.netSavings === netSavings &&
      existing.weeklyStreak === weeklyStreak &&
      (existing.preferredTier ?? '') === (preferredTier ?? '') &&
      (existing.lastDepositDate ?? '') === (lastDepositDate ?? '') &&
      (existing.status ?? 'Active') === (existing.status ?? 'Active');

    const createdAt = existing?.createdAt || member.createdAt || nowIso;
    const updatedAt = unchanged ? existing?.updatedAt || createdAt : nowIso;

    return {
      memberId: member.id,
      memberName: member.name,
      memberRole: member.role,
      walletNumber,
      availableBalance,
      pendingBalance,
      totalLifetimeDeposited,
      activeLoanBalance,
      netSavings,
      weeklyStreak,
      preferredTier,
      lastDepositDate,
      status: existing?.status === 'Suspended' ? 'Suspended' : 'Active',
      autoProvisioned: existing?.autoProvisioned ?? true,
      createdAt,
      updatedAt,
    };
  });
}

export function areSaccoWalletsEqual(
  a: SaccoMemberWallet[] = [],
  b: SaccoMemberWallet[] = []
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const wa = a[i];
    const wb = b[i];
    if (
      wa.memberId !== wb.memberId ||
      wa.memberName !== wb.memberName ||
      wa.memberRole !== wb.memberRole ||
      wa.walletNumber !== wb.walletNumber ||
      wa.availableBalance !== wb.availableBalance ||
      wa.pendingBalance !== wb.pendingBalance ||
      wa.totalLifetimeDeposited !== wb.totalLifetimeDeposited ||
      wa.activeLoanBalance !== wb.activeLoanBalance ||
      wa.netSavings !== wb.netSavings ||
      wa.weeklyStreak !== wb.weeklyStreak ||
      (wa.preferredTier ?? '') !== (wb.preferredTier ?? '') ||
      (wa.lastDepositDate ?? '') !== (wb.lastDepositDate ?? '') ||
      (wa.status ?? 'Active') !== (wb.status ?? 'Active')
    ) {
      return false;
    }
  }
  return true;
}
