import { RealtimeChannel } from '@supabase/supabase-js';
import {
  CurrencyCode,
  FamilyMember,
  HouseholdWorkspace,
  HubPreferences,
  HubState,
  MultiHouseholdStore,
} from '../types/hub';
import {
  enforceSingleMainHouseholdStore,
  ensureSystemAdminInStore,
} from '../utils/households';
import { normalizeHubState, PRIMARY_HOUSEHOLD_ID } from '../utils/storage';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

export interface HouseholdRow {
  id: string;
  household_name: string;
  currency: CurrencyCode;
  preferences: HubPreferences;
  hub_data: Omit<HubState, 'familyMembers' | 'preferences'>;
  created_at: string;
  updated_at: string;
}

export interface HouseholdMemberRow {
  id: string;
  household_id: string;
  name: string;
  first_name: string | null;
  middle_name: string | null;
  surname: string | null;
  role: FamilyMember['role'];
  email: string;
  phone: string | null;
  photo_url: string | null;
  birthday: string | null;
  dietary_notes: string | null;
  is_admin: boolean;
  account_label: string | null;
  rights: FamilyMember['rights'] | null;
  notification_prefs: FamilyMember['notificationPrefs'] | null;
  pin_hash: string | null;
  pin_salt: string | null;
  must_change_pin: boolean;
  temp_pin_issued_at: string | null;
  invitation_token: string | null;
  invitation_status: 'Pending' | 'Accepted' | null;
  invited_at: string | null;
  is_online: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at?: string;
}

export interface MemberPasskeyRow {
  member_id: string;
  household_id: string;
  credential_id: string;
  device_name: string | null;
  registered_at: string;
}

export interface DevotionSyncState {
  morningReminderTime: string;
  eveningReminderTime: string;
  morningPrayedDates: Record<string, boolean>;
  eveningPrayedDates: Record<string, boolean>;
  customIntentions: Record<string, string[]>;
}

const DEFAULT_DEVOTION_STATE: DevotionSyncState = {
  morningReminderTime: '07:00',
  eveningReminderTime: '20:30',
  morningPrayedDates: {},
  eveningPrayedDates: {},
  customIntentions: {},
};

const OFFLINE_PASSKEYS_STORAGE_KEY = 'basaliza_hub_passkeys_v1';
const OFFLINE_DEVOTION_STORAGE_KEY = 'basaliza_hub_devotion_v1';

const passkeyMemoryCache = new Map<string, MemberPasskeyRow>(
  (() => {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const raw = window.localStorage.getItem(OFFLINE_PASSKEYS_STORAGE_KEY);
      if (!raw) return [];
      const rows = JSON.parse(raw) as MemberPasskeyRow[];
      return Array.isArray(rows) ? rows.map((r) => [r.member_id, r] as [string, MemberPasskeyRow]) : [];
    } catch {
      return [];
    }
  })()
);

function persistPasskeysLocally() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      OFFLINE_PASSKEYS_STORAGE_KEY,
      JSON.stringify(Array.from(passkeyMemoryCache.values()))
    );
  } catch {
    // Ignore storage quota errors
  }
}

let devotionMemoryCache: DevotionSyncState = (() => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_DEVOTION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DevotionSyncState>;
        return {
          morningReminderTime: parsed.morningReminderTime || '07:00',
          eveningReminderTime: parsed.eveningReminderTime || '20:30',
          morningPrayedDates: parsed.morningPrayedDates ?? {},
          eveningPrayedDates: parsed.eveningPrayedDates ?? {},
          customIntentions: parsed.customIntentions ?? {},
        };
      }
    } catch {
      // Ignore corrupt devotion cache
    }
  }
  return { ...DEFAULT_DEVOTION_STATE };
})();
const devotionListeners = new Set<(state: DevotionSyncState) => void>();

export function getCachedPasskey(memberId: string): MemberPasskeyRow | undefined {
  return passkeyMemoryCache.get(memberId);
}

export function setCachedPasskey(row: MemberPasskeyRow): void {
  passkeyMemoryCache.set(row.member_id, row);
  persistPasskeysLocally();
}

export function getCachedDevotionState(): DevotionSyncState {
  return devotionMemoryCache;
}

export function subscribeDevotionState(listener: (state: DevotionSyncState) => void): () => void {
  devotionListeners.add(listener);
  return () => {
    devotionListeners.delete(listener);
  };
}

function notifyDevotionListeners(next: DevotionSyncState) {
  devotionMemoryCache = next;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(OFFLINE_DEVOTION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  devotionListeners.forEach((cb) => cb(next));
}

export function mapRowToFamilyMember(row: HouseholdMemberRow): FamilyMember {
  return {
    id: row.id,
    name: row.name,
    firstName: row.first_name ?? undefined,
    middleName: row.middle_name ?? undefined,
    surname: row.surname ?? undefined,
    role: row.role,
    email: row.email,
    phone: row.phone ?? undefined,
    photoUrl: row.photo_url ?? undefined,
    birthday: row.birthday ?? undefined,
    dietaryNotes: row.dietary_notes ?? undefined,
    isAdmin: Boolean(row.is_admin),
    accountLabel: row.account_label ?? undefined,
    rights: row.rights ?? undefined,
    notificationPrefs: row.notification_prefs ?? undefined,
    pinHash: row.pin_hash ?? undefined,
    pinSalt: row.pin_salt ?? undefined,
    mustChangePin: Boolean(row.must_change_pin),
    tempPinIssuedAt: row.temp_pin_issued_at ?? undefined,
    invitationToken: row.invitation_token ?? undefined,
    invitationStatus: row.invitation_status ?? undefined,
    invitedAt: row.invited_at ?? undefined,
    isOnline: Boolean(row.is_online),
    lastSeenAt: row.last_seen_at ?? undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapFamilyMemberToRow(
  member: FamilyMember,
  householdId: string
): Omit<HouseholdMemberRow, 'updated_at'> {
  return {
    id: member.id,
    household_id: householdId,
    name: member.name,
    first_name: member.firstName ?? null,
    middle_name: member.middleName ?? null,
    surname: member.surname ?? null,
    role: member.role,
    email: member.email || '—',
    phone: member.phone ?? null,
    photo_url: member.photoUrl ?? null,
    birthday: member.birthday ?? null,
    dietary_notes: member.dietaryNotes ?? null,
    is_admin: Boolean(member.isAdmin),
    account_label: member.accountLabel ?? null,
    rights: member.rights ?? null,
    notification_prefs: member.notificationPrefs ?? null,
    pin_hash: member.pinHash ?? null,
    pin_salt: member.pinSalt ?? null,
    must_change_pin: Boolean(member.mustChangePin),
    temp_pin_issued_at: member.tempPinIssuedAt ?? null,
    invitation_token: member.invitationToken ?? null,
    invitation_status: member.invitationStatus ?? null,
    invited_at: member.invitedAt ?? null,
    is_online: Boolean(member.isOnline),
    last_seen_at: member.lastSeenAt ?? null,
    created_at: member.createdAt || new Date().toISOString(),
  };
}

function splitHubStateForStorage(ws: HouseholdWorkspace): HouseholdRow {
  const { familyMembers: _members, preferences, ...hubData } = ws.state;
  void _members;
  return {
    id: ws.householdId,
    household_name: preferences.householdName || 'Basaliza Hub',
    currency: preferences.currency === 'USD' ? 'USD' : 'UGX',
    preferences,
    hub_data: hubData,
    created_at: ws.createdAt || new Date().toISOString(),
    updated_at: ws.updatedAt || new Date().toISOString(),
  };
}

function assembleHouseholdWorkspace(
  row: HouseholdRow,
  members: FamilyMember[]
): HouseholdWorkspace {
  const assembledRaw: Partial<HubState> = {
    ...(row.hub_data ?? {}),
    familyMembers: members,
    preferences: {
      ...(row.preferences ?? {}),
      householdId: row.id,
      householdName: row.preferences?.householdName ?? row.household_name,
      currency: row.preferences?.currency ?? row.currency,
    } as HubPreferences,
  };
  const cleanState = normalizeHubState(assembledRaw, row.id);
  return {
    householdId: row.id,
    state: cleanState,
    createdAt: row.created_at || cleanState.lastCycleSyncAt || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export async function fetchMultiHouseholdStoreFromSupabase(
  fallbackSeedStore: MultiHouseholdStore,
  preferredActiveHouseholdId?: string
): Promise<{
  store: MultiHouseholdStore;
  seededRemote: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { store: fallbackSeedStore, seededRemote: false };
  }

  const [hhRes, memRes, pkRes, settingsRes] = await Promise.all([
    client.from('households').select('*').order('created_at', { ascending: true }),
    client.from('household_members').select('*').order('created_at', { ascending: true }),
    client.from('member_passkeys').select('*'),
    client.from('app_settings').select('*'),
  ]);

  if (hhRes.error) throw new Error(hhRes.error.message);
  if (memRes.error) throw new Error(memRes.error.message);

  if (!pkRes.error && Array.isArray(pkRes.data)) {
    passkeyMemoryCache.clear();
    for (const pk of pkRes.data as MemberPasskeyRow[]) {
      passkeyMemoryCache.set(pk.member_id, pk);
    }
    persistPasskeysLocally();
  }

  let testEnvironment = Boolean(fallbackSeedStore.testEnvironment);
  let savedActiveHouseholdId = preferredActiveHouseholdId;

  if (!settingsRes.error && Array.isArray(settingsRes.data)) {
    for (const row of settingsRes.data as Array<{ key: string; value: Record<string, unknown> }>) {
      if (row.key === 'workspace_meta' && row.value) {
        if (typeof row.value.testEnvironment === 'boolean') {
          testEnvironment = row.value.testEnvironment;
        }
        if (!savedActiveHouseholdId && typeof row.value.activeHouseholdId === 'string') {
          savedActiveHouseholdId = row.value.activeHouseholdId;
        }
      } else if (row.key === 'devotion_state' && row.value) {
        const val = row.value as Partial<DevotionSyncState>;
        notifyDevotionListeners({
          morningReminderTime: val.morningReminderTime || '07:00',
          eveningReminderTime: val.eveningReminderTime || '20:30',
          morningPrayedDates: val.morningPrayedDates ?? {},
          eveningPrayedDates: val.eveningPrayedDates ?? {},
          customIntentions: val.customIntentions ?? {},
        });
      }
    }
  }

  const hhRows = (hhRes.data ?? []) as HouseholdRow[];
  const memRows = (memRes.data ?? []) as HouseholdMemberRow[];

  if (hhRows.length === 0) {
    await persistMultiHouseholdStoreToSupabase(fallbackSeedStore, null);
    return { store: fallbackSeedStore, seededRemote: true };
  }

  const extraHouseholdIds = hhRows
    .map((h) => h.id)
    .filter((id) => id !== PRIMARY_HOUSEHOLD_ID);

  const duplicateSysAdminMemberIds = memRows
    .filter((row) => {
      const emailLower = (row.email ?? '').trim().toLowerCase();
      const isSysAdmin =
        row.role === 'System Administrator' ||
        emailLower === 'innocent.basaliza@homemanagementhub.local' ||
        emailLower === 'admin@homemanagementhub.local' ||
        emailLower === 'admin@homemanagementhub.com' ||
        emailLower === 'homemanagement-hub.com';
      return isSysAdmin && (row.household_id !== PRIMARY_HOUSEHOLD_ID || row.id !== 'mem-admin');
    })
    .map((row) => row.id);

  if (duplicateSysAdminMemberIds.length > 0) {
    void client
      .from('household_members')
      .delete()
      .in('id', duplicateSysAdminMemberIds)
      .then(() => {});
  }
  if (extraHouseholdIds.length > 0) {
    void client
      .from('household_members')
      .delete()
      .in('household_id', extraHouseholdIds)
      .then(() =>
        client.from('households').delete().in('id', extraHouseholdIds)
      );
  }

  const membersByHousehold = new Map<string, FamilyMember[]>();
  for (const row of memRows) {
    const mapped = mapRowToFamilyMember(row);
    const list = membersByHousehold.get(row.household_id) ?? [];
    list.push(mapped);
    membersByHousehold.set(row.household_id, list);
  }

  const households: Record<string, HouseholdWorkspace> = {};
  for (const hhRow of hhRows) {
    const members = membersByHousehold.get(hhRow.id) ?? [];
    households[hhRow.id] = assembleHouseholdWorkspace(hhRow, members);
  }

  const keys = Object.keys(households);
  const resolvedActiveId =
    (households[PRIMARY_HOUSEHOLD_ID] ? PRIMARY_HOUSEHOLD_ID : undefined) ??
    (savedActiveHouseholdId && households[savedActiveHouseholdId]
      ? savedActiveHouseholdId
      : undefined) ??
    keys[0] ??
    PRIMARY_HOUSEHOLD_ID;

  const assembledStore = enforceSingleMainHouseholdStore({
    version: 2,
    activeHouseholdId: resolvedActiveId,
    testEnvironment,
    households,
  });

  if (extraHouseholdIds.length > 0 || duplicateSysAdminMemberIds.length > 0) {
    void persistMultiHouseholdStoreToSupabase(assembledStore, null).catch(() => {});
  }

  return { store: assembledStore, seededRemote: false };
}

function getMemberSyncSignature(m: FamilyMember): string {
  return JSON.stringify({
    name: m.name,
    firstName: m.firstName ?? null,
    middleName: m.middleName ?? null,
    surname: m.surname ?? null,
    role: m.role,
    email: m.email,
    phone: m.phone ?? null,
    photoUrl: m.photoUrl ?? null,
    birthday: m.birthday ?? null,
    dietaryNotes: m.dietaryNotes ?? null,
    isAdmin: Boolean(m.isAdmin),
    accountLabel: m.accountLabel ?? null,
    rights: m.rights ?? null,
    notificationPrefs: m.notificationPrefs ?? null,
    pinHash: m.pinHash ?? null,
    pinSalt: m.pinSalt ?? null,
    mustChangePin: Boolean(m.mustChangePin),
    tempPinIssuedAt: m.tempPinIssuedAt ?? null,
    invitationToken: m.invitationToken ?? null,
    invitationStatus: m.invitationStatus ?? null,
    invitedAt: m.invitedAt ?? null,
    isOnline: Boolean(m.isOnline),
    lastSeenAt: m.lastSeenAt ?? null,
  });
}

function getHouseholdPayloadSignature(ws: HouseholdWorkspace): string {
  const row = splitHubStateForStorage(ws);
  return JSON.stringify({
    household_name: row.household_name,
    currency: row.currency,
    preferences: row.preferences,
    hub_data: row.hub_data,
  });
}

export async function persistMultiHouseholdStoreToSupabase(
  nextStore: MultiHouseholdStore,
  prevStore: MultiHouseholdStore | null
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const cleanNextStore = enforceSingleMainHouseholdStore(nextStore);
  const prevHouseholds = prevStore?.households ?? {};
  const nextHouseholds = cleanNextStore.households;

  // 1. Upsert created/changed households first (parent rows before member FK rows)
  const householdsToUpsert: HouseholdRow[] = [];
  for (const [hhId, ws] of Object.entries(nextHouseholds)) {
    const prevWs = prevHouseholds[hhId];
    if (!prevWs || getHouseholdPayloadSignature(prevWs) !== getHouseholdPayloadSignature(ws)) {
      householdsToUpsert.push(splitHubStateForStorage(ws));
    }
  }

  if (householdsToUpsert.length > 0) {
    const { error } = await client
      .from('households')
      .upsert(householdsToUpsert, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  // 2. Upsert created/changed members & delete removed members
  const prevMembersMap = new Map<string, { householdId: string; sig: string }>();
  for (const [hhId, ws] of Object.entries(prevHouseholds)) {
    for (const m of ws.state.familyMembers) {
      prevMembersMap.set(m.id, { householdId: hhId, sig: getMemberSyncSignature(m) });
    }
  }

  const membersToUpsert: Omit<HouseholdMemberRow, 'updated_at'>[] = [];
  const nextMemberIds = new Set<string>();

  for (const [hhId, ws] of Object.entries(nextHouseholds)) {
    for (const m of ws.state.familyMembers) {
      nextMemberIds.add(m.id);
      const prevEntry = prevMembersMap.get(m.id);
      const nextSig = getMemberSyncSignature(m);
      if (!prevEntry || prevEntry.householdId !== hhId || prevEntry.sig !== nextSig) {
        membersToUpsert.push(mapFamilyMemberToRow(m, hhId));
      }
    }
  }

  if (membersToUpsert.length > 0) {
    const { error } = await client
      .from('household_members')
      .upsert(membersToUpsert, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  if (prevStore) {
    const deletedMemberIds = Array.from(prevMembersMap.keys()).filter(
      (id) => !nextMemberIds.has(id)
    );
    if (deletedMemberIds.length > 0) {
      const { error } = await client
        .from('household_members')
        .delete()
        .in('id', deletedMemberIds);
      if (error) throw new Error(error.message);
    }

    const deletedHouseholdIds = Object.keys(prevHouseholds).filter(
      (id) => !nextHouseholds[id]
    );
    if (deletedHouseholdIds.length > 0) {
      const { error } = await client
        .from('households')
        .delete()
        .in('id', deletedHouseholdIds);
      if (error) throw new Error(error.message);
    }
  }

  // 3. Persist global workspace meta (testEnvironment, initial default activeHouseholdId)
  if (!prevStore || prevStore.testEnvironment !== cleanNextStore.testEnvironment) {
    const { error } = await client.from('app_settings').upsert(
      {
        key: 'workspace_meta',
        value: {
          testEnvironment: Boolean(cleanNextStore.testEnvironment),
          activeHouseholdId: cleanNextStore.activeHouseholdId,
        },
      },
      { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
  }
}

export async function syncMemberPresenceToSupabase(
  memberId: string,
  isOnline: boolean,
  lastSeenAt: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !memberId) return;
  const { error } = await client
    .from('household_members')
    .update({
      is_online: isOnline,
      last_seen_at: lastSeenAt,
    })
    .eq('id', memberId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function upsertPasskeyInSupabase(
  record: MemberPasskeyRow
): Promise<void> {
  setCachedPasskey(record);
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('member_passkeys')
    .upsert(record, { onConflict: 'member_id' });
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchPasskeyFromSupabase(
  memberId: string
): Promise<MemberPasskeyRow | null> {
  const cached = passkeyMemoryCache.get(memberId);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return cached ?? null;
  }
  const client = getSupabaseClient();
  if (!client) return cached ?? null;
  try {
    const { data, error } = await client
      .from('member_passkeys')
      .select('*')
      .eq('member_id', memberId)
      .maybeSingle();
    if (error) return cached ?? null;
    if (data) {
      const row = data as MemberPasskeyRow;
      setCachedPasskey(row);
      return row;
    }
  } catch {
    return cached ?? null;
  }
  return cached ?? null;
}

export async function saveDevotionStateToSupabase(
  partial: Partial<DevotionSyncState>
): Promise<DevotionSyncState> {
  const next: DevotionSyncState = {
    ...devotionMemoryCache,
    ...partial,
    morningPrayedDates:
      partial.morningPrayedDates ?? devotionMemoryCache.morningPrayedDates,
    eveningPrayedDates:
      partial.eveningPrayedDates ?? devotionMemoryCache.eveningPrayedDates,
    customIntentions:
      partial.customIntentions ?? devotionMemoryCache.customIntentions,
  };
  notifyDevotionListeners(next);

  const client = getSupabaseClient();
  if (client) {
    await client.from('app_settings').upsert(
      {
        key: 'devotion_state',
        value: next,
      },
      { onConflict: 'key' }
    );
  }
  return next;
}

export function subscribeToSupabaseRealtime(handlers: {
  onDatabaseChanged: () => void;
  onMemberChanged?: (
    eventType: 'INSERT' | 'UPDATE' | 'DELETE',
    memberRow: HouseholdMemberRow | null,
    oldId?: string
  ) => void;
  onStatusChange?: (status: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED') => void;
}): () => void {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured()) {
    return () => {};
  }

  let debounceTimer: number | null = null;
  const scheduleRefetch = () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      handlers.onDatabaseChanged();
    }, 180);
  };

  const channel: RealtimeChannel = client
    .channel('hmh-realtime-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'households' },
      () => {
        scheduleRefetch();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'household_members' },
      (payload) => {
        if (handlers.onMemberChanged) {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string } | null;
            handlers.onMemberChanged('DELETE', null, oldRow?.id);
          } else {
            handlers.onMemberChanged(
              payload.eventType,
              payload.new as HouseholdMemberRow
            );
          }
        }
        scheduleRefetch();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'member_passkeys' },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldPk = payload.old as { member_id?: string } | null;
          if (oldPk?.member_id) {
            passkeyMemoryCache.delete(oldPk.member_id);
            persistPasskeysLocally();
          }
        } else if (payload.new) {
          const row = payload.new as MemberPasskeyRow;
          setCachedPasskey(row);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'app_settings' },
      (payload) => {
        const nextRow = payload.new as { key?: string; value?: Record<string, unknown> } | null;
        if (nextRow?.key === 'devotion_state' && nextRow.value) {
          const val = nextRow.value as Partial<DevotionSyncState>;
          notifyDevotionListeners({
            morningReminderTime: val.morningReminderTime || '07:00',
            eveningReminderTime: val.eveningReminderTime || '20:30',
            morningPrayedDates: val.morningPrayedDates ?? {},
            eveningPrayedDates: val.eveningPrayedDates ?? {},
            customIntentions: val.customIntentions ?? {},
          });
        } else {
          scheduleRefetch();
        }
      }
    )
    .subscribe((status) => {
      if (
        status === 'SUBSCRIBED' ||
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        handlers.onStatusChange?.(status);
      }
    });

  return () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    void client.removeChannel(channel);
  };
}
