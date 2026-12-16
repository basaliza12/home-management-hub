import {
  DEFAULT_CORE_CATEGORY_BUDGETS,
  getDefaultMemberRights,
} from '../data/householdCatalog';
import {
  CurrencyCode,
  FamilyMember,
  HouseholdAdminResolution,
  HouseholdWorkspace,
  HubState,
  MultiHouseholdStore,
} from '../types/hub';
import {
  createPinRecord,
  findMemberByIdentifier,
  isLegacySeededAdmin,
  isSystemAdminMember,
} from './auth';
import { createDefaultNotificationPrefs } from './notifications';
import { ensureHouseholdSaccoWallets } from './saccoWallets';
import {
  DEFAULT_HOUSEHOLD_NAME,
  deduplicateSystemAdminMembers,
  loadHubState,
  normalizeHubState,
  PRIMARY_HOUSEHOLD_ID,
  saveHubState,
} from './storage';

const OFFLINE_MULTI_STORE_KEY = 'basaliza_hub_multi_store_v2';
let inMemoryMultiStoreCache: MultiHouseholdStore | null = null;

export function hasCachedOfflineMultiStore(): boolean {
  if (inMemoryMultiStoreCache) return true;
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return Boolean(window.localStorage.getItem(OFFLINE_MULTI_STORE_KEY));
  } catch {
    return false;
  }
}

export function ensureSystemAdminInStore(store: MultiHouseholdStore): MultiHouseholdStore {
  const primaryId =
    (store.households[PRIMARY_HOUSEHOLD_ID] ? PRIMARY_HOUSEHOLD_ID : undefined) ??
    (store.households[store.activeHouseholdId] ? store.activeHouseholdId : undefined) ??
    Object.keys(store.households)[0];

  if (!primaryId || !store.households[primaryId]) {
    return store;
  }

  const nowIso = new Date().toISOString();
  const targetWs = store.households[primaryId];
  const dedupedMembers = deduplicateSystemAdminMembers(targetWs.state.familyMembers);
  const existingSysAdmin = dedupedMembers.find((m) => isSystemAdminMember(m));

  const finalMembers: FamilyMember[] = existingSysAdmin
    ? dedupedMembers
    : [
        {
          id: 'mem-admin',
          name: 'Innocent Basaliza',
          firstName: 'Innocent',
          surname: 'Basaliza',
          role: 'System Administrator',
          email: 'innocent.basaliza@homemanagementhub.local',
          accountLabel: 'sysadmin',
          isAdmin: true,
          rights: getDefaultMemberRights('System Administrator', true, false),
          notificationPrefs: createDefaultNotificationPrefs(),
          mustChangePin: true,
          createdAt: nowIso,
        },
        ...dedupedMembers,
      ];

  const mainWs: HouseholdWorkspace = {
    ...targetWs,
    householdId: PRIMARY_HOUSEHOLD_ID,
    state: {
      ...targetWs.state,
      familyMembers: finalMembers,
      preferences: {
        ...targetWs.state.preferences,
        householdId: PRIMARY_HOUSEHOLD_ID,
        householdName: targetWs.state.preferences.householdName || DEFAULT_HOUSEHOLD_NAME,
      },
    },
    updatedAt: targetWs.updatedAt || nowIso,
  };

  return {
    version: 2,
    activeHouseholdId: PRIMARY_HOUSEHOLD_ID,
    testEnvironment: Boolean(store.testEnvironment),
    households: {
      [PRIMARY_HOUSEHOLD_ID]: mainWs,
    },
  };
}

export function enforceSingleMainHouseholdStore(store: MultiHouseholdStore): MultiHouseholdStore {
  const targetWs =
    store.households[PRIMARY_HOUSEHOLD_ID] ??
    store.households[store.activeHouseholdId] ??
    Object.values(store.households)[0];

  if (!targetWs) {
    return store;
  }

  const normalizedState = normalizeHubState(targetWs.state, PRIMARY_HOUSEHOLD_ID);
  return ensureSystemAdminInStore({
    version: 2,
    activeHouseholdId: PRIMARY_HOUSEHOLD_ID,
    testEnvironment: Boolean(store.testEnvironment),
    households: {
      [PRIMARY_HOUSEHOLD_ID]: {
        householdId: PRIMARY_HOUSEHOLD_ID,
        state: {
          ...normalizedState,
          preferences: {
            ...normalizedState.preferences,
            householdId: PRIMARY_HOUSEHOLD_ID,
            householdName: normalizedState.preferences.householdName || DEFAULT_HOUSEHOLD_NAME,
          },
        },
        createdAt: targetWs.createdAt || new Date().toISOString(),
        updatedAt: targetWs.updatedAt || new Date().toISOString(),
      },
    },
  });
}

function buildCompactStoreForStorage(store: MultiHouseholdStore): MultiHouseholdStore {
  const households: Record<string, HouseholdWorkspace> = {};
  for (const [hhId, ws] of Object.entries(store.households)) {
    households[hhId] = {
      ...ws,
      state: {
        ...ws.state,
        familyMembers: ws.state.familyMembers.map((m) => ({
          ...m,
          photoUrl: m.photoUrl && m.photoUrl.length > 8000 ? undefined : m.photoUrl,
        })),
        socialPosts: ws.state.socialPosts?.map((p) => ({
          ...p,
          photoUrl: p.photoUrl && p.photoUrl.length > 8000 ? undefined : p.photoUrl,
        })),
        meetings: ws.state.meetings?.map((m) => ({
          ...m,
          documents: m.documents?.map((d) => ({
            ...d,
            dataUrl: d.dataUrl && d.dataUrl.length > 8000 ? '' : d.dataUrl,
          })),
        })),
        requests: ws.state.requests.map((req) => ({
          ...req,
          proofs: req.proofs?.map((pr) => ({
            ...pr,
            dataUrl: pr.dataUrl && pr.dataUrl.length > 8000 ? '' : pr.dataUrl,
          })),
        })),
        bills: ws.state.bills.map((b) => ({
          ...b,
          proofs: b.proofs?.map((pr) => ({
            ...pr,
            dataUrl: pr.dataUrl && pr.dataUrl.length > 8000 ? '' : pr.dataUrl,
          })),
        })),
      },
    };
  }
  return { ...store, households };
}

export function loadMultiHouseholdStore(): MultiHouseholdStore {
  if (inMemoryMultiStoreCache) {
    return inMemoryMultiStoreCache;
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_MULTI_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MultiHouseholdStore>;
        if (parsed && parsed.households && Object.keys(parsed.households).length > 0) {
          const normalizedHouseholds: Record<string, HouseholdWorkspace> = {};
          for (const [hhId, ws] of Object.entries(parsed.households)) {
            if (!ws?.state) continue;
            normalizedHouseholds[hhId] = {
              householdId: ws.householdId || hhId,
              state: normalizeHubState(ws.state, ws.householdId || hhId),
              createdAt: ws.createdAt || new Date().toISOString(),
              updatedAt: ws.updatedAt || new Date().toISOString(),
            };
          }
          const hhKeys = Object.keys(normalizedHouseholds);
          if (hhKeys.length > 0) {
            const primaryKey = normalizedHouseholds[PRIMARY_HOUSEHOLD_ID] ? PRIMARY_HOUSEHOLD_ID : hhKeys[0];
            const primaryWs = normalizedHouseholds[primaryKey];
            primaryWs.householdId = PRIMARY_HOUSEHOLD_ID;
            primaryWs.state.preferences.householdId = PRIMARY_HOUSEHOLD_ID;
            primaryWs.state.preferences.householdName = DEFAULT_HOUSEHOLD_NAME;
            const singleHouseholdRecord: Record<string, HouseholdWorkspace> = {
              [PRIMARY_HOUSEHOLD_ID]: primaryWs,
            };
            const restored = enforceSingleMainHouseholdStore({
              version: 2,
              activeHouseholdId: PRIMARY_HOUSEHOLD_ID,
              testEnvironment: Boolean(parsed.testEnvironment),
              households: singleHouseholdRecord,
            });
            saveMultiHouseholdStore(restored);
            return restored;
          }
        }
      }
    } catch {
      // Ignore invalid localStorage payload and fall back cleanly
    }
  }

  const initialHubState = loadHubState();
  const primaryId = initialHubState.preferences.householdId || PRIMARY_HOUSEHOLD_ID;
  const nowIso = new Date().toISOString();
  const initialState: HubState = {
    ...initialHubState,
    preferences: {
      ...initialHubState.preferences,
      householdId: primaryId,
      householdName: initialHubState.preferences.householdName || DEFAULT_HOUSEHOLD_NAME,
    },
  };
  const seededStore = ensureSystemAdminInStore({
    version: 2,
    activeHouseholdId: primaryId,
    testEnvironment: false,
    households: {
      [primaryId]: {
        householdId: primaryId,
        state: initialState,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
  });
  saveMultiHouseholdStore(seededStore);
  return seededStore;
}

export function saveMultiHouseholdStore(store: MultiHouseholdStore): void {
  inMemoryMultiStoreCache = store;
  const activeWorkspace = store.households[store.activeHouseholdId];
  if (activeWorkspace?.state) {
    saveHubState(activeWorkspace.state);
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(OFFLINE_MULTI_STORE_KEY, JSON.stringify(store));
    } catch {
      try {
        window.localStorage.setItem(
          OFFLINE_MULTI_STORE_KEY,
          JSON.stringify(buildCompactStoreForStorage(store))
        );
      } catch {
        // Ignore storage quota failures silently
      }
    }
  }
}

export function findHouseholdByName(
  households: Record<string, HouseholdWorkspace>,
  rawHouseholdName: string
): HouseholdWorkspace | undefined {
  const target = rawHouseholdName.trim().toLowerCase();
  if (!target) return undefined;
  return Object.values(households).find(
    (ws) => (ws.state.preferences.householdName ?? '').trim().toLowerCase() === target
  );
}

export function findSystemAdminInStore(
  households: Record<string, HouseholdWorkspace>
): { householdId: string; householdState: HubState; member: FamilyMember } | undefined {
  for (const ws of Object.values(households)) {
    const sysAdmin = ws.state.familyMembers.find((m) => isSystemAdminMember(m));
    if (sysAdmin) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        member: sysAdmin,
      };
    }
  }
  return undefined;
}

export function findHouseholdByAdminIdentifier(
  households: Record<string, HouseholdWorkspace>,
  rawIdentifier: string
): HouseholdAdminResolution | undefined {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();

  const workspaces = Object.values(households);

  const getAdmins = (ws: HouseholdWorkspace): FamilyMember[] =>
    ws.state.familyMembers.filter((m) => Boolean(m.isAdmin) || isSystemAdminMember(m));

  // Pass 1: Exact admin email match across all households
  for (const ws of workspaces) {
    const match = getAdmins(ws).find(
      (m) => m.email && m.email !== '—' && m.email.trim().toLowerCase() === lower
    );
    if (match) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        adminMember: match,
      };
    }
  }

  // Pass 2: Exact admin username (accountLabel) match across all households
  for (const ws of workspaces) {
    const match = getAdmins(ws).find(
      (m) => m.accountLabel && m.accountLabel.trim().toLowerCase() === lower
    );
    if (match) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        adminMember: match,
      };
    }
  }

  // Pass 3: Exact admin full name match across all households
  for (const ws of workspaces) {
    const match = getAdmins(ws).find(
      (m) => m.name && m.name.trim().toLowerCase() === lower
    );
    if (match) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        adminMember: match,
      };
    }
  }

  // Pass 4: Unique email local-part match across all households
  for (const ws of workspaces) {
    const match = getAdmins(ws).find((m) => {
      if (!m.email || !m.email.includes('@')) return false;
      const localPart = m.email.split('@')[0]?.trim().toLowerCase();
      return Boolean(localPart && localPart === lower);
    });
    if (match) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        adminMember: match,
      };
    }
  }

  // Pass 5: Legacy generic admin aliases ONLY for the seeded/primary legacy household
  if (
    lower === 'admin' ||
    lower === 'system administrator' ||
    lower === 'innocent.basaliza@homemanagementhub.local' ||
    lower === 'homemanagement-hub.com'
  ) {
    for (const ws of workspaces) {
      const legacyAdmin = getAdmins(ws).find((m) => isLegacySeededAdmin(m));
      if (legacyAdmin) {
        return {
          householdId: ws.householdId,
          householdState: ws.state,
          adminMember: legacyAdmin,
        };
      }
    }
  }

  return undefined;
}

export function isAdminIdentifierAvailable(
  households: Record<string, HouseholdWorkspace>,
  email: string,
  username?: string,
  excludeHouseholdId?: string,
  excludeMemberId?: string
): { ok: boolean; reason?: string } {
  const cleanEmail = email.trim().toLowerCase();
  const cleanUser = (username ?? '').trim().toLowerCase();

  for (const ws of Object.values(households)) {
    const admins = ws.state.familyMembers.filter(
      (m) => Boolean(m.isAdmin) || isSystemAdminMember(m)
    );
    for (const admin of admins) {
      if (ws.householdId === excludeHouseholdId && admin.id === excludeMemberId) {
        continue;
      }
      const existingEmail = (admin.email ?? '').trim().toLowerCase();
      const existingUser = (admin.accountLabel ?? '').trim().toLowerCase();

      if (cleanEmail && existingEmail && existingEmail !== '—' && existingEmail === cleanEmail) {
        return {
          ok: false,
          reason:
            'That administrator email is already registered to another household. Each household requires a distinct administrator email.',
        };
      }
      if (cleanUser && (existingUser === cleanUser || existingEmail === cleanUser)) {
        return {
          ok: false,
          reason:
            'That administrator username is already in use by another household. Choose a distinct username.',
        };
      }
    }
  }

  return { ok: true };
}

export function getHouseholdAssignedAdmin(
  workspace?: HouseholdWorkspace | null
): FamilyMember | undefined {
  if (!workspace || !workspace.state?.familyMembers) return undefined;
  // 1. Explicit assigned household admin: isAdmin === true and not platform system admin
  const explicit = workspace.state.familyMembers.find(
    (m) => Boolean(m.isAdmin) && !isSystemAdminMember(m)
  );
  if (explicit) return explicit;
  // 2. Head of Household role
  const head = workspace.state.familyMembers.find((m) => m.role === 'Head of Household');
  if (head) return head;
  // 3. First non-system-admin member or first member
  return (
    workspace.state.familyMembers.find((m) => !isSystemAdminMember(m)) ??
    workspace.state.familyMembers[0]
  );
}

export function findHeadOfHouseholdAdmin(
  members: FamilyMember[] = [],
  households?: Record<string, HouseholdWorkspace>
): { admin?: FamilyMember; name: string; email: string; householdId?: string } {
  const candidates: { member: FamilyMember; householdId?: string }[] = [];

  if (households && Object.keys(households).length > 0) {
    for (const ws of Object.values(households)) {
      for (const m of ws.state.familyMembers) {
        candidates.push({ member: m, householdId: ws.householdId });
      }
    }
  }
  for (const m of members) {
    if (!candidates.some((c) => c.member.id === m.id)) {
      candidates.push({ member: m });
    }
  }

  const pickBest = (list: { member: FamilyMember; householdId?: string }[]) => {
    const withRealEmail = list.find(
      ({ member }) =>
        member.email &&
        member.email !== '—' &&
        member.email.includes('@') &&
        !member.email.toLowerCase().endsWith('.local')
    );
    if (withRealEmail) return withRealEmail;
    return list.find(({ member }) => member.email && member.email !== '—' && member.email.includes('@')) ?? list[0];
  };

  const headAdmins = candidates.filter(
    ({ member }) =>
      member.role === 'Head of Household' && Boolean(member.isAdmin) && !isSystemAdminMember(member)
  );
  const headRole = candidates.filter(
    ({ member }) => member.role === 'Head of Household' && !isSystemAdminMember(member)
  );
  const hhAdmins = candidates.filter(
    ({ member }) => Boolean(member.isAdmin) && !isSystemAdminMember(member)
  );
  const anyAdmins = candidates.filter(({ member }) => Boolean(member.isAdmin));

  const chosen =
    (headAdmins.length > 0 ? pickBest(headAdmins) : undefined) ??
    (headRole.length > 0 ? pickBest(headRole) : undefined) ??
    (hhAdmins.length > 0 ? pickBest(hhAdmins) : undefined) ??
    (anyAdmins.length > 0 ? pickBest(anyAdmins) : undefined);

  const rawEmail = chosen?.member.email?.trim() ?? '';
  const hasUsableEmail =
    Boolean(rawEmail) &&
    rawEmail !== '—' &&
    rawEmail.includes('@') &&
    !rawEmail.toLowerCase().endsWith('.local');

  const resolvedEmail = hasUsableEmail
    ? rawEmail
    : rawEmail && rawEmail !== '—' && rawEmail.includes('@')
    ? rawEmail
    : 'Basaliza12@gmail.com';

  return {
    admin: chosen?.member,
    name: chosen?.member.name || 'Head of Household',
    email: resolvedEmail,
    householdId: chosen?.householdId,
  };
}

export async function createNewHouseholdWorkspace(params: {
  householdName: string;
  adminName: string;
  adminEmail: string;
  adminUsername?: string;
  currency?: CurrencyCode;
  pin: string;
  mustChangePin?: boolean;
  residenceAddress?: string;
  residenceNotes?: string;
}): Promise<HouseholdWorkspace> {
  const now = new Date();
  const isoNow = now.toISOString();
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const householdId = `hh-${suffix}`;
  const adminId = `mem-hh-admin-${suffix}`;

  const { pinHash, pinSalt } = await createPinRecord(params.pin.trim());
  const cleanHouseholdName = params.householdName.trim();
  const cleanAdminName = params.adminName.trim() || 'Household Administrator';
  const cleanAdminEmail = params.adminEmail.trim().toLowerCase();
  const cleanAdminUsername = params.adminUsername?.trim() || 'Household Admin';
  const cleanResidenceAddress = params.residenceAddress?.trim() || '';
  const cleanResidenceNotes = params.residenceNotes?.trim() || '';
  const requirePinChange = params.mustChangePin !== false;

  const adminMember: FamilyMember = {
    id: adminId,
    name: cleanAdminName,
    role: 'Head of Household',
    email: cleanAdminEmail,
    accountLabel: cleanAdminUsername,
    isAdmin: true,
    rights: getDefaultMemberRights('Head of Household', true, false),
    notificationPrefs: createDefaultNotificationPrefs(),
    pinHash,
    pinSalt,
    mustChangePin: requirePinChange,
    tempPinIssuedAt: requirePinChange ? isoNow : undefined,
    invitationStatus: requirePinChange ? 'Pending' : 'Accepted',
    createdAt: isoNow,
  };

  const currency: CurrencyCode = params.currency === 'USD' ? 'USD' : 'UGX';
  const defaultCap = currency === 'USD' ? 1200 : 2500000;

  const state: HubState = {
    familyMembers: [adminMember],
    announcements: [],
    messages: [],
    notifications: [],
    requests: [],
    customRequestItems: {},
    customBillCategories: [],
    prayerRequests: [],
    recurringRules: [],
    bills: [],
    expenses: [],
    meals: [],
    tasks: [],
    events: [],
    ledgerAccounts: [],
    ledgerTransactions: [],
    categoryBudgets: DEFAULT_CORE_CATEGORY_BUDGETS.map((b) => ({ ...b })),
    shoppingList: [],
    inventory: [],
    socialPosts: [],
    saccoDeposits: [],
    saccoGoals: [],
    saccoLoans: [],
    saccoWallets: ensureHouseholdSaccoWallets([adminMember], [], [], []),
    preferences: {
      householdId,
      currency,
      householdName: cleanHouseholdName,
      monthlySpendingCap: defaultCap,
      accentTheme: 'teal',
      colorMode: 'light',
      activeMemberId: adminId,
      defaultInventoryAlertThreshold: 2,
      emailInvitationRuleEnabled: false,
      autoSignoutMinutes: 5,
      strictExternalEmailBlocked: true,
      requireMealValidation: false,
      autoGenerateRecurringBills: true,
      residenceAddress: cleanResidenceAddress || undefined,
      residenceNotes: cleanResidenceNotes || undefined,
      residenceAddedBy: cleanResidenceAddress ? 'System Administrator' : undefined,
      residenceAddedAt: cleanResidenceAddress ? isoNow : undefined,
      residenceSetupCompleted: Boolean(cleanResidenceAddress),
    },
    lastCycleSyncAt: isoNow,
    lastSyncedAt: isoNow,
    deviceSyncs: [],
    auditLogs: [
      {
        id: `audit-hh-${suffix}`,
        timestamp: isoNow,
        eventType: 'HOUSEHOLD_REGISTERED',
        category: 'System',
        actorName: 'System Administrator',
        actorId: 'mem-admin',
        target: cleanHouseholdName,
        description: `Created clean household workspace "${cleanHouseholdName}" with assigned Household Admin ${cleanAdminEmail}.`,
        severity: 'success',
      },
    ],
  };

  return {
    householdId,
    state,
    createdAt: isoNow,
    updatedAt: isoNow,
  };
}

export function findHouseholdForMemberOrInvite(
  households: Record<string, HouseholdWorkspace>,
  params: { householdId?: string | null; memberId?: string | null; inviteToken?: string | null }
): { householdId: string; householdState: HubState; member?: FamilyMember } | undefined {
  if (params.householdId && households[params.householdId]) {
    const ws = households[params.householdId];
    const member = ws.state.familyMembers.find(
      (m) =>
        (params.inviteToken && m.invitationToken === params.inviteToken) ||
        (params.memberId && m.id === params.memberId)
    );
    return { householdId: ws.householdId, householdState: ws.state, member };
  }

  for (const ws of Object.values(households)) {
    const member = ws.state.familyMembers.find(
      (m) =>
        (params.inviteToken && m.invitationToken === params.inviteToken) ||
        (params.memberId && m.id === params.memberId)
    );
    if (member) {
      return { householdId: ws.householdId, householdState: ws.state, member };
    }
  }

  return undefined;
}

export function findMemberAcrossHouseholdsByIdentifier(
  households: Record<string, HouseholdWorkspace>,
  rawIdentifier: string,
  preferredHouseholdId?: string
): { householdId: string; householdState: HubState; member: FamilyMember } | undefined {
  if (preferredHouseholdId && households[preferredHouseholdId]) {
    const ws = households[preferredHouseholdId];
    const matched = findMemberByIdentifier(ws.state.familyMembers, rawIdentifier);
    if (matched) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        member: matched,
      };
    }
  }

  for (const ws of Object.values(households)) {
    const matched = findMemberByIdentifier(ws.state.familyMembers, rawIdentifier);
    if (matched) {
      return {
        householdId: ws.householdId,
        householdState: ws.state,
        member: matched,
      };
    }
  }

  return undefined;
}
