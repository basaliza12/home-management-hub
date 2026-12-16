import {
  createPublishedProductionState,
  createSeedState,
  getDefaultMemberRights,
  isMumMember,
  mergeCatalogRecipes,
  purgeTestDataForDeployment,
  syncDailyPrayerRequests,
  syncMemberBirthdaysToEvents,
} from '../data/householdCatalog';

export { purgeTestDataForDeployment };
import {
  BillCategory,
  BillEntry,
  CurrencyCode,
  CustomBillCategory,
  FamilyMember,
  HouseholdRequest,
  HubState,
  ProofAttachment,
  RecurringBillRule,
  ShoppingItem,
  TaskPriority,
  SaccoLoanEntry,
} from '../types/hub';
import { isSystemAdminMember } from './auth';
import { createSeedDeviceSyncs } from './deviceSync';
import { createDefaultNotificationPrefs } from './notifications';
import { ensureHouseholdSaccoWallets } from './saccoWallets';

export const PRIMARY_HOUSEHOLD_ID = 'hh-primary';
export const DEFAULT_HOUSEHOLD_NAME = 'Basaliza Hub';
const OFFLINE_HUB_STATE_STORAGE_KEY = 'basaliza_hub_offline_state_v1';
let inMemoryHubStateCache: HubState | null = null;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toMonthKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function toLocalDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDaysToLocalDateKey(dateKey: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  base.setDate(base.getDate() + deltaDays);
  return toLocalDateKey(base);
}

export function formatDueDateForMonth(year: number, monthIndex: number, day: number): string {
  const maxDay = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), maxDay);
  return `${year}-${pad2(monthIndex + 1)}-${pad2(safeDay)}`;
}

function addMonths(base: Date, delta: number): Date {
  return new Date(base.getFullYear(), base.getMonth() + delta, 1);
}

function getMonthTargetsForFrequency(rule: RecurringBillRule, referenceDate: Date): Date[] {
  const currentMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  if (rule.frequency === 'Monthly' || rule.frequency === 'Bi-Weekly') {
    return [currentMonth, addMonths(currentMonth, 1)];
  }
  if (rule.frequency === 'Quarterly') {
    return [currentMonth, addMonths(currentMonth, 3)];
  }
  if (rule.frequency === 'Termly') {
    return [currentMonth, addMonths(currentMonth, 4)];
  }
  return [currentMonth, addMonths(currentMonth, 12)];
}

export function syncRecurringCycles(
  state: HubState,
  referenceDate = new Date()
): { nextState: HubState; addedCount: number } {
  const existingKeys = new Set(
    state.bills.map((b) => b.cycleKey).filter((k): k is string => Boolean(k))
  );
  const newBills: BillEntry[] = [];
  const updatedRules: RecurringBillRule[] = state.recurringRules.map((rule) => {
    if (!rule.autoGenerate) return rule;

    const targetMonths = getMonthTargetsForFrequency(rule, referenceDate);
    let latestCycle = rule.lastGeneratedCycle;

    for (const target of targetMonths) {
      const y = target.getFullYear();
      const m = target.getMonth();
      const ym = `${y}-${pad2(m + 1)}`;

      if (rule.frequency === 'Bi-Weekly') {
        const firstDay = rule.dueDay <= 14 ? rule.dueDay : 1;
        const secondDay = Math.min(firstDay + 14, 28);
        for (const d of [firstDay, secondDay]) {
          const cycleKey = `${rule.id}_${ym}-${pad2(d)}`;
          if (!existingKeys.has(cycleKey)) {
            existingKeys.add(cycleKey);
            newBills.push({
              id: `bill-${rule.id}-${ym}-${pad2(d)}-${Math.random().toString(36).slice(2, 6)}`,
              category: rule.category,
              title: rule.title,
              dueDate: formatDueDateForMonth(y, m, d),
              amountDue: rule.amount,
              amountPaid: 0,
              status: 'Pending',
              requestedBy: rule.requestedBy ?? state.familyMembers.find((m) => m.role !== 'System Administrator')?.name ?? 'Head of Household',
              responsibleMemberId: rule.responsibleMemberId,
              remindMe: rule.remindMe,
              recurringRuleId: rule.id,
              cycleKey,
              createdAt: new Date().toISOString(),
            });
            latestCycle = ym;
          }
        }
      } else {
        const cycleKey = `${rule.id}_${ym}`;
        if (!existingKeys.has(cycleKey)) {
          existingKeys.add(cycleKey);
          newBills.push({
            id: `bill-${rule.id}-${ym}-${Math.random().toString(36).slice(2, 6)}`,
            category: rule.category,
            title: rule.title,
            dueDate: formatDueDateForMonth(y, m, rule.dueDay),
            amountDue: rule.amount,
            amountPaid: 0,
            status: 'Pending',
            requestedBy: rule.requestedBy ?? state.familyMembers.find((m) => m.role !== 'System Administrator')?.name ?? 'Head of Household',
            responsibleMemberId: rule.responsibleMemberId,
            remindMe: rule.remindMe,
            recurringRuleId: rule.id,
            cycleKey,
            createdAt: new Date().toISOString(),
          });
          latestCycle = ym;
        }
      }
    }

    return {
      ...rule,
      lastGeneratedCycle: latestCycle,
    };
  });

  if (newBills.length === 0) {
    return { nextState: state, addedCount: 0 };
  }

  return {
    nextState: {
      ...state,
      recurringRules: updatedRules,
      bills: [...state.bills, ...newBills],
      lastCycleSyncAt: new Date().toISOString(),
    },
    addedCount: newBills.length,
  };
}

export function forceTriggerRecurringCycles(
  state: HubState,
  targetRuleId?: string,
  referenceDate = new Date()
): { nextState: HubState; addedCount: number; summaryLabel: string } {
  const baseSync = syncRecurringCycles(state, referenceDate);
  let workingState = baseSync.nextState;
  let totalAdded = baseSync.addedCount;

  const existingKeys = new Set(
    workingState.bills.map((b) => b.cycleKey).filter((k): k is string => Boolean(k))
  );

  const forcedBills: BillEntry[] = [];
  const rulesToProcess = workingState.recurringRules.filter((r) =>
    targetRuleId ? r.id === targetRuleId : r.autoGenerate
  );

  const updatedRules = workingState.recurringRules.map((rule) => {
    if (!rulesToProcess.some((r) => r.id === rule.id)) return rule;

    const ruleBills = workingState.bills
      .filter((b) => b.recurringRuleId === rule.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    let nextMonthDate: Date;
    if (ruleBills.length > 0) {
      const lastDue = new Date(`${ruleBills[ruleBills.length - 1].dueDate}T00:00:00`);
      const stepMonths =
        rule.frequency === 'Annual'
          ? 12
          : rule.frequency === 'Termly'
          ? 4
          : rule.frequency === 'Quarterly'
          ? 3
          : 1;
      nextMonthDate = new Date(lastDue.getFullYear(), lastDue.getMonth() + stepMonths, 1);
    } else {
      nextMonthDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    }

    const y = nextMonthDate.getFullYear();
    const m = nextMonthDate.getMonth();
    const ym = `${y}-${pad2(m + 1)}`;
    const cycleKey =
      rule.frequency === 'Bi-Weekly'
        ? `${rule.id}_${ym}-${pad2(rule.dueDay <= 14 ? rule.dueDay : 1)}`
        : `${rule.id}_${ym}`;

    const alreadyAddedInSync =
      baseSync.addedCount > 0 &&
      baseSync.nextState.bills.some(
        (b) =>
          b.recurringRuleId === rule.id &&
          !state.bills.some((orig) => orig.id === b.id)
      );

    if (!alreadyAddedInSync && !existingKeys.has(cycleKey)) {
      existingKeys.add(cycleKey);
      const dueDay =
        rule.frequency === 'Bi-Weekly' ? (rule.dueDay <= 14 ? rule.dueDay : 1) : rule.dueDay;
      forcedBills.push({
        id: `bill-${rule.id}-${ym}-forced-${Math.random().toString(36).slice(2, 6)}`,
        category: rule.category,
        title: rule.title,
        dueDate: formatDueDateForMonth(y, m, dueDay),
        amountDue: rule.amount,
        amountPaid: 0,
        status: 'Pending',
        requestedBy: rule.requestedBy ?? workingState.familyMembers.find((m) => m.role !== 'System Administrator')?.name ?? 'Head of Household',
        responsibleMemberId: rule.responsibleMemberId,
        remindMe: rule.remindMe,
        recurringRuleId: rule.id,
        cycleKey,
        createdAt: new Date().toISOString(),
      });
      totalAdded += 1;
      return { ...rule, lastGeneratedCycle: ym };
    }

    return rule;
  });

  workingState = {
    ...workingState,
    recurringRules: updatedRules,
    bills: [...workingState.bills, ...forcedBills],
    lastCycleSyncAt: new Date().toISOString(),
  };

  return {
    nextState: workingState,
    addedCount: totalAdded,
    summaryLabel:
      totalAdded > 0
        ? `Generated ${totalAdded} upcoming bill cycle${totalAdded === 1 ? '' : 's'}.`
        : 'All recurring bill cycles are already up to date.',
  };
}

export function deduplicateSystemAdminMembers(members: FamilyMember[]): FamilyMember[] {
  const sysAdminMatches: FamilyMember[] = [];
  const regularMembers: FamilyMember[] = [];

  for (const m of members) {
    const emailLower = (m.email ?? '').trim().toLowerCase();
    const isSysAdminAccount =
      isSystemAdminMember(m) ||
      emailLower === 'innocent.basaliza@homemanagementhub.local' ||
      emailLower === 'admin@homemanagementhub.local' ||
      emailLower === 'admin@homemanagementhub.com' ||
      emailLower === 'homemanagement-hub.com';

    if (isSysAdminAccount) {
      sysAdminMatches.push(m);
    } else {
      regularMembers.push(m);
    }
  }

  if (sysAdminMatches.length === 0) {
    return regularMembers;
  }

  const sorted = [...sysAdminMatches].sort((a, b) => {
    const aScore =
      (a.pinHash ? (!a.mustChangePin ? 4 : 2) : 0) +
      (a.id === 'mem-admin' ? 1 : 0);
    const bScore =
      (b.pinHash ? (!b.mustChangePin ? 4 : 2) : 0) +
      (b.id === 'mem-admin' ? 1 : 0);
    return bScore - aScore;
  });

  const best = sorted[0];
  const withPin = sorted.find((m) => Boolean(m.pinHash && m.pinSalt));
  const withLabel = sorted.find((m) => Boolean(m.accountLabel && m.accountLabel.trim()));
  const withNotif = sorted.find((m) => Boolean(m.notificationPrefs));
  const withFirstName = sorted.find((m) => Boolean(m.firstName && m.firstName.trim()));
  const withMiddleName = sorted.find((m) => Boolean(m.middleName && m.middleName.trim()));
  const withSurname = sorted.find((m) => Boolean(m.surname && m.surname.trim()));
  const withPhone = sorted.find((m) => Boolean(m.phone && m.phone.trim() && m.phone !== '—'));
  const withPhoto = sorted.find((m) => Boolean(m.photoUrl && m.photoUrl.trim()));
  const withBirthday = sorted.find((m) => Boolean(m.birthday && m.birthday.trim()));
  const withDietary = sorted.find((m) => Boolean(m.dietaryNotes && m.dietaryNotes.trim()));
  const rawBestEmail = best.email?.trim() ?? '';
  const bestEmailLower = rawBestEmail.toLowerCase();
  const resolvedAdminEmail =
    !rawBestEmail ||
    rawBestEmail === '—' ||
    bestEmailLower === 'admin@homemanagementhub.local' ||
    bestEmailLower === 'admin@homemanagementhub.com' ||
    bestEmailLower === 'homemanagement-hub.com'
      ? 'innocent.basaliza@homemanagementhub.local'
      : rawBestEmail;
  const earliestCreatedAt = sorted
    .map((m) => m.createdAt)
    .filter(Boolean)
    .sort()[0];

  const resolvedFirstName =
    best.firstName?.trim() && best.firstName.trim() !== 'System'
      ? best.firstName.trim()
      : withFirstName?.firstName?.trim() && withFirstName.firstName.trim() !== 'System'
      ? withFirstName.firstName.trim()
      : 'Innocent';
  const resolvedSurname =
    best.surname?.trim() && best.surname.trim() !== 'Administrator'
      ? best.surname.trim()
      : withSurname?.surname?.trim() && withSurname.surname.trim() !== 'Administrator'
      ? withSurname.surname.trim()
      : 'Basaliza';

  const retainedAdmin: FamilyMember = {
    id: 'mem-admin',
    name:
      !best.name?.trim() || best.name.trim() === 'System Administrator'
        ? 'Innocent Basaliza'
        : best.name.trim(),
    firstName: resolvedFirstName,
    middleName: best.middleName?.trim() || withMiddleName?.middleName?.trim() || undefined,
    surname: resolvedSurname,
    role: 'System Administrator',
    email: resolvedAdminEmail,
    phone: best.phone?.trim() || withPhone?.phone?.trim() || undefined,
    photoUrl: best.photoUrl || withPhoto?.photoUrl || undefined,
    birthday: best.birthday?.trim() || withBirthday?.birthday?.trim() || undefined,
    dietaryNotes: best.dietaryNotes?.trim() || withDietary?.dietaryNotes?.trim() || undefined,
    accountLabel: withLabel?.accountLabel?.trim() || 'sysadmin',
    isAdmin: true,
    rights: getDefaultMemberRights('System Administrator', true, false),
    notificationPrefs:
      withNotif?.notificationPrefs ?? createDefaultNotificationPrefs(),
    pinHash: best.pinHash ?? withPin?.pinHash,
    pinSalt: best.pinSalt ?? withPin?.pinSalt,
    mustChangePin:
      best.pinHash !== undefined
        ? best.mustChangePin
        : withPin
        ? withPin.mustChangePin
        : best.mustChangePin ?? true,
    tempPinIssuedAt: best.tempPinIssuedAt ?? withPin?.tempPinIssuedAt,
    invitationToken: best.invitationToken,
    invitationStatus: best.invitationStatus,
    invitedAt: best.invitedAt,
    createdAt: earliestCreatedAt || best.createdAt || new Date().toISOString(),
    isOnline: sorted.some((m) => m.isOnline === true) ? true : best.isOnline,
    lastSeenAt:
      sorted
        .map((m) => m.lastSeenAt)
        .filter((v): v is string => Boolean(v && v.trim()))
        .sort()
        .pop() ?? undefined,
  };

  return [retainedAdmin, ...regularMembers];
}

export function normalizeHubState(
  parsed: Partial<HubState>,
  fallbackHouseholdId = PRIMARY_HOUSEHOLD_ID
): HubState {
  const defaults = createPublishedProductionState();
  const resolvedHouseholdId = parsed.preferences?.householdId ?? fallbackHouseholdId;
  if (!parsed || !Array.isArray(parsed.requests) || !Array.isArray(parsed.bills)) {
    return {
      ...defaults,
      preferences: {
        ...defaults.preferences,
        householdId: resolvedHouseholdId,
      },
    };
  }

  const rawMembers =
    Array.isArray(parsed.familyMembers) && parsed.familyMembers.length > 0
      ? parsed.familyMembers
      : defaults.familyMembers;

  const rawNormalizedMembers: FamilyMember[] = rawMembers.map((rawMember) => {
    const m = rawMember as FamilyMember & {
      defaultBillSplitPct?: unknown;
      isContributor?: unknown;
    };
    const emailLower = (m.email ?? '').toLowerCase();
    const isHouseholdAdminId = m.id.startsWith('mem-hh-admin-');
    const isPrimaryAdmin =
      !isHouseholdAdminId &&
      (m.id === 'mem-admin' ||
        m.id.startsWith('mem-admin-') ||
        emailLower === 'innocent.basaliza@homemanagementhub.local' ||
        emailLower === 'homemanagement-hub.com' ||
        m.role === 'System Administrator');
    const isHouseholdAdminAccount =
      isHouseholdAdminId || (Boolean(m.isAdmin) && !isPrimaryAdmin);
    const isSysAdmin = isPrimaryAdmin && !isHouseholdAdminAccount;
    const resolvedAdmin = isSysAdmin || isHouseholdAdminAccount ? true : Boolean(m.isAdmin);
    const resolvedRole: FamilyMember['role'] = isSysAdmin
      ? 'System Administrator'
      : (m.role === 'System Administrator' && isHouseholdAdminAccount ? 'Head of Household' : m.role);
    const defaultNotifPrefs = createDefaultNotificationPrefs();
    const normalizedPrefs = m.notificationPrefs
      ? {
          enabled: m.notificationPrefs.enabled ?? true,
          browserPush: m.notificationPrefs.browserPush ?? true,
          categories: {
            ...defaultNotifPrefs.categories,
            ...(m.notificationPrefs.categories ?? {}),
          },
        }
      : defaultNotifPrefs;

    if (isSysAdmin) {
      const trimmedEmail = m.email?.trim() ?? '';
      const sysEmailLower = trimmedEmail.toLowerCase();
      const trimmedFirst = m.firstName?.trim() ?? '';
      const trimmedSurname = m.surname?.trim() ?? '';
      return {
        id: m.id,
        name:
          !m.name?.trim() || m.name.trim() === 'System Administrator'
            ? 'Innocent Basaliza'
            : m.name.trim(),
        firstName: trimmedFirst && trimmedFirst !== 'System' ? trimmedFirst : 'Innocent',
        middleName: m.middleName?.trim() || undefined,
        surname: trimmedSurname && trimmedSurname !== 'Administrator' ? trimmedSurname : 'Basaliza',
        role: 'System Administrator',
        email:
          !trimmedEmail ||
          trimmedEmail === '—' ||
          sysEmailLower === 'admin@homemanagementhub.local' ||
          sysEmailLower === 'admin@homemanagementhub.com' ||
          sysEmailLower === 'homemanagement-hub.com'
            ? 'innocent.basaliza@homemanagementhub.local'
            : trimmedEmail,
        phone: m.phone,
        photoUrl: m.photoUrl,
        birthday: m.birthday,
        dietaryNotes: m.dietaryNotes,
        accountLabel: m.accountLabel?.trim() || 'sysadmin',
        isAdmin: true,
        rights: getDefaultMemberRights('System Administrator', true, false),
        notificationPrefs: normalizedPrefs,
        pinHash: m.pinHash,
        pinSalt: m.pinSalt,
        mustChangePin: m.mustChangePin,
        tempPinIssuedAt: m.tempPinIssuedAt,
        invitationToken: m.invitationToken,
        invitationStatus: m.invitationStatus,
        invitedAt: m.invitedAt,
        createdAt: m.createdAt || new Date().toISOString(),
        isOnline: typeof m.isOnline === 'boolean' ? m.isOnline : undefined,
        lastSeenAt:
          typeof m.lastSeenAt === 'string' && m.lastSeenAt.trim()
            ? m.lastSeenAt
            : undefined,
      };
    }

      const accountLabel =
        m.id === 'mem-1'
          ? m.accountLabel ?? 'Head of House Account'
          : m.id === 'mem-2'
          ? m.accountLabel ?? "Mum's Account"
          : m.accountLabel;
      const mumFlag = isMumMember({ ...m, accountLabel });
      const defaultRights = getDefaultMemberRights(resolvedRole, resolvedAdmin, mumFlag);

      const cleanMember: FamilyMember = {
        id: m.id,
        name: m.name,
        firstName: m.firstName,
        middleName: m.middleName,
        surname: m.surname,
        role: resolvedRole,
        email: m.email,
        phone: m.phone,
        photoUrl: m.photoUrl,
        birthday: m.birthday,
        dietaryNotes: m.dietaryNotes,
        isAdmin: resolvedAdmin,
        accountLabel,
        rights: resolvedAdmin
          ? getDefaultMemberRights('System Administrator', true, false)
          : {
              ...defaultRights,
              ...(m.rights ?? {}),
              canValidateRequests:
                m.rights?.canValidateRequests ?? defaultRights.canValidateRequests,
              canValidateMeals: m.rights?.canValidateMeals ?? defaultRights.canValidateMeals,
            },
        notificationPrefs: normalizedPrefs,
        pinHash: m.pinHash,
        pinSalt: m.pinSalt,
        mustChangePin: m.mustChangePin,
        tempPinIssuedAt: m.tempPinIssuedAt,
        invitationToken: m.invitationToken,
        invitationStatus: m.invitationStatus,
        invitedAt: m.invitedAt,
        createdAt: m.createdAt,
        isOnline: typeof m.isOnline === 'boolean' ? m.isOnline : undefined,
        lastSeenAt:
          typeof m.lastSeenAt === 'string' && m.lastSeenAt.trim()
            ? m.lastSeenAt
            : undefined,
      };
      return cleanMember;
    });

    const familyMembers: FamilyMember[] = deduplicateSystemAdminMembers(rawNormalizedMembers);

    const recurringRules = Array.isArray(parsed.recurringRules)
      ? parsed.recurringRules
      : defaults.recurringRules;

    const normalizedBills: BillEntry[] = parsed.bills.map((rawBill) => {
      const b = rawBill as BillEntry & { splits?: unknown };
      const matchingRule = recurringRules.find((r) => r.id === b.recurringRuleId);
      const fallbackRequester =
        b.requestedBy ??
        matchingRule?.requestedBy ??
        familyMembers.find((m) => m.role !== 'System Administrator')?.name ??
        'Head of Household';
      const { splits: _removedSplits, ...restBill } = b;
      void _removedSplits;
      return {
        ...restBill,
        requestedBy: fallbackRequester,
      };
    });

    const defaultActiveMemberId =
      familyMembers.find((m) => m.isAdmin)?.id ?? familyMembers[0]?.id ?? 'mem-admin';

    const rawEvents = Array.isArray(parsed.events) ? parsed.events : defaults.events;
    const syncedEvents = syncMemberBirthdaysToEvents(familyMembers, rawEvents);
    const rawShoppingList = Array.isArray(parsed.shoppingList)
      ? parsed.shoppingList
      : defaults.shoppingList;
    const syncedShoppingList = syncApprovedRequestsToShoppingList(
      parsed.requests,
      rawShoppingList
    );

    const rawHhName = parsed.preferences?.householdName?.trim() ?? '';
    const householdName =
      !rawHhName ||
      rawHhName === 'Home Management Hub' ||
      rawHhName === 'Family Residence' ||
      rawHhName === 'Household Workspace'
        ? DEFAULT_HOUSEHOLD_NAME
        : rawHhName;
    const emailInvitationRuleEnabled = parsed.preferences?.emailInvitationRuleEnabled ?? false;
    const rawMessages = Array.isArray(parsed.messages) ? parsed.messages : defaults.messages;

    const saccoDeposits = Array.isArray(parsed.saccoDeposits)
      ? parsed.saccoDeposits
      : defaults.saccoDeposits ?? [];
    const saccoGoals = Array.isArray(parsed.saccoGoals)
      ? parsed.saccoGoals
      : defaults.saccoGoals ?? [];
    const saccoLoans: SaccoLoanEntry[] = Array.isArray(parsed.saccoLoans)
      ? parsed.saccoLoans.map((l) => ({
          ...l,
          interestRate: 0,
          amountRepaid:
            typeof l.amountRepaid === 'number'
              ? l.amountRepaid
              : l.status === 'Repaid'
              ? l.amountRequested
              : 0,
          repayments: Array.isArray(l.repayments) ? l.repayments : [],
          requiredApproverRole:
            l.requiredApproverRole ??
            (l.memberId === 'mem-1' || l.memberName === 'Head of Household'
              ? 'Sacco Treasurer (Mum)'
              : 'Sacco Chairman (Dad)'),
        }))
      : defaults.saccoLoans ?? [];
    const saccoWallets = ensureHouseholdSaccoWallets(
      familyMembers,
      Array.isArray(parsed.saccoWallets) ? parsed.saccoWallets : defaults.saccoWallets ?? [],
      saccoDeposits,
      saccoLoans
    );

    const migrated: HubState = {
      familyMembers,
      announcements: Array.isArray(parsed.announcements)
        ? parsed.announcements
        : defaults.announcements,
      messages: rawMessages,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : defaults.notifications,
      requests: parsed.requests.map((req) => {
        const { unitCost, totalAmount } = resolveRequestCosts(req);
        return {
          ...req,
          unitCost,
          estimatedCost: totalAmount,
        };
      }),
      customRequestItems:
        parsed.customRequestItems && typeof parsed.customRequestItems === 'object'
          ? parsed.customRequestItems
          : {},
      customBillCategories: Array.isArray(parsed.customBillCategories)
        ? parsed.customBillCategories.filter(
            (c): c is CustomBillCategory =>
              Boolean(c && typeof c.name === 'string' && c.name.trim())
          )
        : [],
      prayerRequests: syncDailyPrayerRequests(
        Array.isArray(parsed.prayerRequests) ? parsed.prayerRequests : []
      ),
      recurringRules,
      bills: normalizedBills,
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : defaults.expenses,
      meals: Array.isArray(parsed.meals) ? parsed.meals : defaults.meals,
      recipes: mergeCatalogRecipes(parsed.recipes),
      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks.map((t) => {
            const rawPrio = String(t.priority ?? 'Medium');
            const normalizedPrio: TaskPriority =
              rawPrio === 'Urgent' || rawPrio === 'High'
                ? 'High'
                : rawPrio === 'Low'
                ? 'Low'
                : 'Medium';
            return { ...t, priority: normalizedPrio };
          })
        : defaults.tasks,
      events: syncMemberBirthdaysToEvents(familyMembers, syncedEvents),
      ledgerAccounts: Array.isArray(parsed.ledgerAccounts)
        ? parsed.ledgerAccounts
        : defaults.ledgerAccounts,
      ledgerTransactions: Array.isArray(parsed.ledgerTransactions)
        ? parsed.ledgerTransactions
        : defaults.ledgerTransactions,
      categoryBudgets: Array.isArray(parsed.categoryBudgets)
        ? parsed.categoryBudgets
        : defaults.categoryBudgets,
      shoppingList: syncedShoppingList,
      inventory: Array.isArray(parsed.inventory)
        ? parsed.inventory.map((item) => {
            const defaultMatch = defaults.inventory.find((d) => d.id === item.id);
            const withHistory =
              Array.isArray(item.usageHistory) && item.usageHistory.length > 0
                ? item
                : defaultMatch?.usageHistory
                ? { ...item, usageHistory: defaultMatch.usageHistory }
                : item;
            return {
              ...withHistory,
              lowStockEmailAlert: item.lowStockEmailAlert ?? true,
            };
          })
        : defaults.inventory,
      socialPosts: Array.isArray(parsed.socialPosts)
        ? parsed.socialPosts
        : defaults.socialPosts ?? [],
      meetings: Array.isArray(parsed.meetings)
        ? parsed.meetings
        : defaults.meetings ?? [],
      saccoDeposits,
      saccoGoals,
      saccoLoans,
      saccoWallets,
      preferences: {
        householdId: resolvedHouseholdId,
        currency: parsed.preferences?.currency ?? 'UGX',
        householdName,
        monthlySpendingCap:
          typeof parsed.preferences?.monthlySpendingCap === 'number'
            ? parsed.preferences.monthlySpendingCap
            : defaults.preferences.monthlySpendingCap,
        accentTheme: parsed.preferences?.accentTheme ?? 'teal',
        colorMode: parsed.preferences?.colorMode === 'dark' ? 'dark' : 'light',
        activeMemberId: parsed.preferences?.activeMemberId ?? defaultActiveMemberId,
        defaultInventoryAlertThreshold:
          typeof parsed.preferences?.defaultInventoryAlertThreshold === 'number'
            ? Math.max(0, parsed.preferences.defaultInventoryAlertThreshold)
            : 2,
        emailInvitationRuleEnabled,
        autoSignoutMinutes:
          typeof parsed.preferences?.autoSignoutMinutes === 'number'
            ? parsed.preferences.autoSignoutMinutes
            : defaults.preferences.autoSignoutMinutes ?? 5,
        strictExternalEmailBlocked:
          parsed.preferences?.strictExternalEmailBlocked ??
          defaults.preferences.strictExternalEmailBlocked ??
          true,
        requireMealValidation:
          parsed.preferences?.requireMealValidation ??
          defaults.preferences.requireMealValidation ??
          false,
        autoGenerateRecurringBills:
          parsed.preferences?.autoGenerateRecurringBills ??
          defaults.preferences.autoGenerateRecurringBills ??
          true,
        residenceAddress: parsed.preferences?.residenceAddress,
        residenceAddedBy: parsed.preferences?.residenceAddedBy,
        residenceAddedAt: parsed.preferences?.residenceAddedAt,
        residenceNotes: parsed.preferences?.residenceNotes,
        residenceSetupCompleted: parsed.preferences?.residenceSetupCompleted,
        categoryAlertThresholds: parsed.preferences?.categoryAlertThresholds,
      },
      lastCycleSyncAt: parsed.lastCycleSyncAt ?? defaults.lastCycleSyncAt,
      lastSyncedAt: parsed.lastSyncedAt ?? parsed.lastCycleSyncAt ?? defaults.lastSyncedAt,
      deviceSyncs: Array.isArray(parsed.deviceSyncs) ? parsed.deviceSyncs : [],
      auditLogs:
        Array.isArray(parsed.auditLogs) && parsed.auditLogs.length > 0
          ? parsed.auditLogs
          : defaults.auditLogs ?? [],
    };

  return syncRecurringCycles(migrated).nextState;
}

function buildCompactStateForStorage(state: HubState): HubState {
  return {
    ...state,
    familyMembers: state.familyMembers.map((m) => ({
      ...m,
      photoUrl: m.photoUrl && m.photoUrl.length > 8000 ? undefined : m.photoUrl,
    })),
    socialPosts: state.socialPosts?.map((p) => ({
      ...p,
      photoUrl: p.photoUrl && p.photoUrl.length > 8000 ? undefined : p.photoUrl,
    })),
    meetings: state.meetings?.map((m) => ({
      ...m,
      documents: m.documents?.map((d) => ({
        ...d,
        dataUrl: d.dataUrl && d.dataUrl.length > 8000 ? '' : d.dataUrl,
      })),
    })),
    requests: state.requests.map((req) => ({
      ...req,
      proofs: req.proofs?.map((pr) => ({
        ...pr,
        dataUrl: pr.dataUrl && pr.dataUrl.length > 8000 ? '' : pr.dataUrl,
      })),
    })),
    bills: state.bills.map((b) => ({
      ...b,
      proofs: b.proofs?.map((pr) => ({
        ...pr,
        dataUrl: pr.dataUrl && pr.dataUrl.length > 8000 ? '' : pr.dataUrl,
      })),
    })),
  };
}

export function loadHubState(): HubState {
  if (inMemoryHubStateCache) {
    return inMemoryHubStateCache;
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_HUB_STATE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HubState>;
        const normalized = normalizeHubState(parsed, PRIMARY_HOUSEHOLD_ID);
        inMemoryHubStateCache = normalized;
        return normalized;
      }
    } catch {
      // Ignore corrupt localStorage snapshot and fall back cleanly
    }
  }
  const seeded = createPublishedProductionState();
  const withId: HubState = {
    ...seeded,
    preferences: {
      ...seeded.preferences,
      householdId: PRIMARY_HOUSEHOLD_ID,
      householdName: DEFAULT_HOUSEHOLD_NAME,
    },
  };
  const { nextState } = syncRecurringCycles(withId);
  inMemoryHubStateCache = nextState;
  return nextState;
}

export function saveHubState(state: HubState): void {
  inMemoryHubStateCache = state;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(OFFLINE_HUB_STATE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      try {
        window.localStorage.setItem(
          OFFLINE_HUB_STATE_STORAGE_KEY,
          JSON.stringify(buildCompactStateForStorage(state))
        );
      } catch {
        // Ignore storage quota failures silently
      }
    }
  }
}

export function formatMoney(amount: number, currency: CurrencyCode = 'UGX'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(safe);
  }
  return `UGX ${new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(safe))}`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const BILL_KEYWORD_RULES: { keywords: string[]; category: BillCategory }[] = [
  {
    keywords: ['uedcl', 'yaka', 'electricity', 'electric', 'umeme', 'power', 'kwh'],
    category: 'Electricity(UEDCL)',
  },
  {
    keywords: ['nwsc', 'water', 'sewerage', 'national water'],
    category: 'Water(NWSC)',
  },
  {
    keywords: ['rent', 'landlord', 'lease', 'tenancy', 'housing', 'apartment'],
    category: 'Rent',
  },
  {
    keywords: ['garbage', 'waste', 'trash', 'refuse', 'rubbish', 'kcca', 'bin'],
    category: 'Garbage Collection',
  },
  {
    keywords: ['internet', 'wifi', 'wi-fi', 'fiber', 'broadband', 'router', 'data'],
    category: 'Home Internet',
  },
  {
    keywords: ['tv', 'television', 'dstv', 'gotv', 'startimes', 'bouquet', 'decoder', 'cable'],
    category: 'Television Subscription',
  },
  {
    keywords: ['security', 'guard', 'alarm', 'patrol', 'cctv', 'watch'],
    category: 'Security',
  },
  {
    keywords: ['school', 'fees', 'tuition', 'term', 'bursar', 'academy', 'college'],
    category: 'School fees',
  },
];

export interface BillCategorySuggestion {
  category: BillCategory;
  reason: string;
}

export const DEFAULT_BILL_CATEGORY_EMOJI: Record<string, string> = {
  'Electricity(UEDCL)': '⚡',
  'Water(NWSC)': '💧',
  Rent: '🏠',
  'Garbage Collection': '🗑️',
  'Home Internet': '📶',
  'Television Subscription': '📺',
  Security: '🛡️',
  'School fees': '🎓',
};

export function getBillCategoryEmoji(
  category: string,
  customCategories: CustomBillCategory[] = []
): string {
  if (DEFAULT_BILL_CATEGORY_EMOJI[category]) {
    return DEFAULT_BILL_CATEGORY_EMOJI[category];
  }
  const normalized = category.trim().toLowerCase();
  const customMatch = customCategories.find(
    (c) => c.name.trim().toLowerCase() === normalized
  );
  if (customMatch?.emoji) return customMatch.emoji;

  if (normalized.includes('internet') || normalized.includes('wifi') || normalized.includes('fiber')) {
    return '🌐';
  }
  if (normalized.includes('insurance') || normalized.includes('cover')) {
    return '🛡️';
  }
  if (normalized.includes('education') || normalized.includes('school') || normalized.includes('tuition')) {
    return '🎓';
  }
  if (normalized.includes('health') || normalized.includes('medical') || normalized.includes('clinic')) {
    return '🩺';
  }
  if (normalized.includes('transport') || normalized.includes('fuel') || normalized.includes('car')) {
    return '🚗';
  }
  if (normalized.includes('loan') || normalized.includes('bank') || normalized.includes('mortgage')) {
    return '🏦';
  }
  return '🏷️';
}

export function resolveBillResponsibleMember(
  bill: Pick<BillEntry, 'responsibleMemberId' | 'requestedBy'>,
  familyMembers: FamilyMember[]
): FamilyMember | undefined {
  const nonSysMembers = familyMembers.filter((m) => m.role !== 'System Administrator');
  if (bill.responsibleMemberId) {
    const byId = nonSysMembers.find((m) => m.id === bill.responsibleMemberId);
    if (byId) return byId;
  }
  const targetName = (bill.requestedBy ?? '').trim().toLowerCase();
  if (targetName) {
    const byName = nonSysMembers.find(
      (m) =>
        m.name.trim().toLowerCase() === targetName ||
        (m.accountLabel ?? '').trim().toLowerCase() === targetName
    );
    if (byName) return byName;
  }
  return nonSysMembers.find((m) => Boolean(m.isAdmin)) ?? nonSysMembers[0];
}

export function suggestBillCategory(
  billName: string,
  recurringRules: RecurringBillRule[] = [],
  previousBills: BillEntry[] = [],
  customCategories: CustomBillCategory[] = []
): BillCategorySuggestion | null {
  const normalized = billName.trim().toLowerCase();
  if (normalized.length < 2) return null;

  // 1. Check matching recurring rules first
  for (const rule of recurringRules) {
    const ruleTitle = rule.title.toLowerCase();
    const provider = (rule.providerAccount ?? '').toLowerCase();
    const tokens = normalized.split(/\s+/).filter((t) => t.length >= 3);
    if (
      ruleTitle.includes(normalized) ||
      (provider && provider.includes(normalized)) ||
      tokens.some((tok) => ruleTitle.includes(tok) || (provider && provider.includes(tok)))
    ) {
      return {
        category: rule.category,
        reason: `Matched recurring rule "${rule.title}"`,
      };
    }
  }

  // 2. Check custom categories created by the household
  for (const custom of customCategories) {
    const catLower = custom.name.trim().toLowerCase();
    if (!catLower) continue;
    const catTokens = catLower.split(/\s+/).filter((t) => t.length >= 3);
    if (
      normalized.includes(catLower) ||
      catLower.includes(normalized) ||
      catTokens.some((tok) => normalized.includes(tok))
    ) {
      return {
        category: custom.name,
        reason: `Matched custom category "${custom.name}"`,
      };
    }
  }

  // 3. Check explicit utility keywords (e.g., NWSC, UEDCL, Rent, Fiber, etc.)
  for (const rule of BILL_KEYWORD_RULES) {
    const matchedKeyword = rule.keywords.find((kw) => normalized.includes(kw));
    if (matchedKeyword) {
      return {
        category: rule.category,
        reason: `Matched keyword "${matchedKeyword.toUpperCase()}"`,
      };
    }
  }

  // 4. Check previous bill history
  const sortedPrev = [...previousBills].sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const tokens = normalized.split(/\s+/).filter((t) => t.length >= 3);
  for (const bill of sortedPrev) {
    const prevTitle = bill.title.toLowerCase();
    if (
      prevTitle.includes(normalized) ||
      normalized.includes(prevTitle) ||
      tokens.some((tok) => prevTitle.includes(tok))
    ) {
      return {
        category: bill.category,
        reason: `Matched previous bill "${bill.title}"`,
      };
    }
  }

  return null;
}

export function parseRequestQuantityNumber(quantity: string): number {
  const trimmed = (quantity ?? '').trim().replace(/,/g, '');
  if (!trimmed) return 1;
  const leadingMatch = trimmed.match(/^(\d+(?:\.\d+)?)/);
  if (leadingMatch) {
    const parsed = Number(leadingMatch[1]);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
  }
  const anyMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
  if (anyMatch) {
    const parsed = Number(anyMatch[1]);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
  }
  return 1;
}

export function calculateRequestTotalAmount(quantity: string, unitCost: number): number {
  const qtyCount = parseRequestQuantityNumber(quantity);
  const safeUnit = Math.max(0, Number(unitCost) || 0);
  return Math.round(qtyCount * safeUnit * 100) / 100;
}

export function resolveRequestCosts(
  req: Pick<HouseholdRequest, 'quantity' | 'unitCost' | 'estimatedCost'>
): { qtyCount: number; unitCost: number; totalAmount: number } {
  const qtyCount = parseRequestQuantityNumber(req.quantity);
  if (typeof req.unitCost === 'number' && Number.isFinite(req.unitCost)) {
    const safeUnit = Math.max(0, req.unitCost);
    return {
      qtyCount,
      unitCost: safeUnit,
      totalAmount: Math.round(qtyCount * safeUnit * 100) / 100,
    };
  }
  const totalAmount = Math.max(0, Number(req.estimatedCost) || 0);
  const derivedUnit =
    qtyCount > 0 ? Math.round((totalAmount / qtyCount) * 100) / 100 : totalAmount;
  return {
    qtyCount,
    unitCost: derivedUnit,
    totalAmount,
  };
}

export function upsertApprovedRequestInShoppingList(
  request: HouseholdRequest,
  shoppingList: ShoppingItem[],
  approverName?: string
): ShoppingItem[] {
  const sourceLabel = `Approved by ${approverName ?? request.approvedBy ?? 'Dad'}`;
  const { totalAmount } = resolveRequestCosts(request);
  const existingIdx = shoppingList.findIndex(
    (item) =>
      item.sourceRequestId === request.id ||
      (!item.sourceRequestId &&
        item.name.trim().toLowerCase() === request.item.trim().toLowerCase() &&
        item.category === request.category)
  );

  if (existingIdx >= 0) {
    return shoppingList.map((item, idx) =>
      idx === existingIdx
        ? {
            ...item,
            name: request.item,
            category: request.category,
            quantity: request.quantity,
            estimatedPrice: totalAmount,
            addedFrom: sourceLabel,
            sourceRequestId: request.id,
          }
        : item
    );
  }

  const newItem: ShoppingItem = {
    id: `shop-req-${request.id}-${Math.random().toString(36).slice(2, 6)}`,
    name: request.item,
    category: request.category,
    quantity: request.quantity,
    estimatedPrice: totalAmount,
    checked: false,
    addedFrom: sourceLabel,
    sourceRequestId: request.id,
  };
  return [newItem, ...shoppingList];
}

export function syncApprovedRequestsToShoppingList(
  requests: HouseholdRequest[],
  shoppingList: ShoppingItem[]
): ShoppingItem[] {
  let nextList = [...shoppingList];
  for (const req of requests) {
    if (req.status === 'Approved') {
      const alreadyLinked = nextList.some((item) => item.sourceRequestId === req.id);
      if (!alreadyLinked) {
        nextList = upsertApprovedRequestInShoppingList(req, nextList, req.approvedBy);
      }
    }
  }
  return nextList;
}

function compressImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function readFileAsProofAttachment(
  file: File,
  uploadedBy: string,
  note?: string
): Promise<ProofAttachment> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('File must be under 4 MB.');
  }
  let dataUrl = '';
  let mimeType = file.type || 'application/octet-stream';

  if (mimeType.startsWith('image/')) {
    dataUrl = await compressImageDataUrl(file);
    mimeType = 'image/jpeg';
  } else {
    if (file.size > 1.5 * 1024 * 1024) {
      throw new Error('PDF / document attachments must be under 1.5 MB for offline storage.');
    }
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.readAsDataURL(file);
    });
  }

  return {
    id: `proof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fileName: file.name,
    mimeType,
    dataUrl,
    uploadedBy,
    uploadedAt: new Date().toISOString(),
    note: note?.trim() || undefined,
  };
}

export function readFileAsMemberPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Please choose a valid image file (JPG, PNG, or WebP).'));
  }
  if (file.size > 5 * 1024 * 1024) {
    return Promise.reject(new Error('Photo must be under 5 MB.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - minSide) / 2);
        const sy = Math.max(0, (img.height - minSide) / 2);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function readFileAsSocialPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
  }
  if (file.size > 5 * 1024 * 1024) {
    return Promise.reject(new Error('Photo must be under 5 MB.'));
  }
  return compressImageDataUrl(file);
}
