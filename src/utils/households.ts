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
import { loadHubState, normalizeHubState, PRIMARY_HOUSEHOLD_ID, saveHubState } from './storage';

export const MULTI_HOUSEHOLD_STORAGE_KEY = 'home_management_hub_multi_v2';

export function ensureSystemAdminInStore(store: MultiHouseholdStore): MultiHouseholdStore {
  const existingSysAdmin = findSystemAdminInStore(store.households);
  if (existingSysAdmin) {
    return store;
  }

  const targetId =
    (store.households[PRIMARY_HOUSEHOLD_ID] ? PRIMARY_HOUSEHOLD_ID : undefined) ??
    (store.households[store.activeHouseholdId] ? store.activeHouseholdId : undefined) ??
    Object.keys(store.households)[0];

  if (!targetId || !store.households[targetId]) {
    return store;
  }

  const nowIso = new Date().toISOString();
  const targetWs = store.households[targetId];
  const defaultSysAdmin: FamilyMember = {
    id: 'mem-admin',
    name: 'System Administrator',
    role: 'System Administrator',
    email: 'admin@homemanagementhub.local',
    accountLabel: 'sysadmin',
    isAdmin: true,
    rights: getDefaultMemberRights('System Administrator', true, false),
    notificationPrefs: createDefaultNotificationPrefs(),
    mustChangePin: true,
    createdAt: nowIso,
  };

  return {
    ...store,
    households: {
      ...store.households,
      [targetId]: {
        ...targetWs,
        state: {
          ...targetWs.state,
          familyMembers: [defaultSysAdmin, ...targetWs.state.familyMembers],
        },
        updatedAt: nowIso,
      },
    },
  };
}

export function loadMultiHouseholdStore(): MultiHouseholdStore {
  try {
    const raw = localStorage.getItem(MULTI_HOUSEHOLD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MultiHouseholdStore>;
      if (parsed && parsed.households && typeof parsed.households === 'object') {
        const normalizedHouseholds: Record<string, HouseholdWorkspace> = {};
        for (const [hhId, ws] of Object.entries(parsed.households)) {
          if (!ws || !ws.state) continue;
          const cleanState = normalizeHubState(ws.state, hhId);
          normalizedHouseholds[hhId] = {
            householdId: hhId,
            state: {
              ...cleanState,
              preferences: {
                ...cleanState.preferences,
                householdId: hhId,
              },
            },
            createdAt: ws.createdAt || cleanState.lastCycleSyncAt || new Date().toISOString(),
            updatedAt: ws.updatedAt || new Date().toISOString(),
          };
        }

        const keys = Object.keys(normalizedHouseholds);
        if (keys.length > 0) {
          const activeId =
            parsed.activeHouseholdId && normalizedHouseholds[parsed.activeHouseholdId]
              ? parsed.activeHouseholdId
              : keys[0];
          const store = ensureSystemAdminInStore({
            version: 2,
            activeHouseholdId: activeId,
            testEnvironment: Boolean(parsed.testEnvironment),
            households: normalizedHouseholds,
          });
          saveMultiHouseholdStore(store);
          return store;
        }
      }
    }
  } catch {
    // Fall back to migrating single-household state cleanly
  }

  const legacyState = loadHubState();
  const primaryId = legacyState.preferences.householdId || PRIMARY_HOUSEHOLD_ID;
  const nowIso = new Date().toISOString();
  const initialState: HubState = {
    ...legacyState,
    preferences: {
      ...legacyState.preferences,
      householdId: primaryId,
    },
  };
  const migratedStore = ensureSystemAdminInStore({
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
  saveMultiHouseholdStore(migratedStore);
  return migratedStore;
}

export function saveMultiHouseholdStore(store: MultiHouseholdStore): void {
  try {
    localStorage.setItem(MULTI_HOUSEHOLD_STORAGE_KEY, JSON.stringify(store));
    const activeWorkspace = store.households[store.activeHouseholdId];
    if (activeWorkspace?.state) {
      saveHubState(activeWorkspace.state);
    }
  } catch {
    // Ignore storage quota errors gracefully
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
    lower === 'admin@homemanagementhub.com' ||
    lower === 'admin@homemanagementhub.local' ||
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
