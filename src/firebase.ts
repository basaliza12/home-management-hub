import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { getDefaultMemberRights, isMumMember } from './data/householdCatalog';
import type {
  CurrencyCode,
  FamilyMember,
  MemberRights,
  SaccoMemberWallet,
} from './types/hub';
import { isSystemAdminMember } from './utils/auth';
import { deduplicateSystemAdminMembers } from './utils/storage';

setLogLevel('silent');

const app = initializeApp(firebaseConfig);

let firestoreInstance;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = firestoreInstance;
export const auth = getAuth(app);
export const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isFirestoreOfflineOrUnavailable(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('unavailable') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('client is offline')
  );
}

let connectionVerified = false;

export async function testConnection(): Promise<void> {
  if (connectionVerified) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionVerified = true;
  } catch (error) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code ?? '').toLowerCase()
        : '';
    // permission-denied means Cloud Firestore backend was successfully reached and enforced rules
    if (code === 'permission-denied') {
      connectionVerified = true;
      return;
    }
    if (isFirestoreOfflineOrUnavailable(error)) {
      // Backend is temporarily unreachable or client is in offline mode; skip noisy retry error
      return;
    }
  }
}

void testConnection();
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void testConnection();
  });
}

export function mapFirebaseAuthErrorMessage(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const rawMessage =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';

  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address registered with Firebase Authentication.';
  }
  if (code === 'auth/user-not-found') {
    return 'No Firebase Authentication account exists for that email address yet. Verify your email or ask Admin for a temporary PIN.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). Enable Email/Password or contact Admin.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many password reset requests were made. Please wait a few minutes before requesting another reset email.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network timeout while contacting Firebase Authentication. Please check your internet connection and try again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing Cloud Firestore authorization.';
  }
  if (code === 'auth/missing-email') {
    return 'Please enter your registered email address.';
  }
  return rawMessage || 'Unable to complete Firebase Authentication request.';
}

export async function sendFirebasePasswordResetEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid registered email address.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (error) {
    throw new Error(mapFirebaseAuthErrorMessage(error));
  }
}

export async function signInWithGoogleForCloudSync(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (error) {
    throw new Error(mapFirebaseAuthErrorMessage(error));
  }
}

export async function signOutFirebaseAuth(): Promise<void> {
  await signOut(auth);
}

export interface HouseholdFirestoreMeta {
  householdName?: string;
  currency?: CurrencyCode;
}

export interface FirestoreMemberDoc {
  id: string;
  householdId: string;
  householdOwnerUid: string;
  name: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  role: FamilyMember['role'];
  email: string;
  phone?: string;
  birthday?: string;
  dietaryNotes?: string;
  accountLabel?: string;
  isAdmin: boolean;
  invitationStatus?: 'Pending' | 'Accepted';
  rights: MemberRights;
  isOnline?: boolean;
  lastSeenAt?: string;
  createdAt: string;
  updatedAt: string;
  updatedByUid?: string;
}

function normalizeRightsForFirestore(member: FamilyMember): MemberRights {
  if (member.isAdmin || member.role === 'System Administrator' || member.role === 'Head of Household') {
    return {
      canManageBills: true,
      canValidateRequests: true,
      canApproveRequests: true,
      canValidateMeals: true,
      canAssignTasks: true,
      canEditCalendar: true,
      canManageLedger: true,
      canEditInventory: true,
    };
  }
  const defaults = getDefaultMemberRights(
    member.role,
    Boolean(member.isAdmin),
    isMumMember(member)
  );
  return {
    canManageBills: Boolean(member.rights?.canManageBills ?? defaults.canManageBills),
    canValidateRequests: Boolean(
      member.rights?.canValidateRequests ?? defaults.canValidateRequests
    ),
    canApproveRequests: Boolean(
      member.rights?.canApproveRequests ?? defaults.canApproveRequests
    ),
    canValidateMeals: Boolean(member.rights?.canValidateMeals ?? defaults.canValidateMeals),
    canAssignTasks: Boolean(member.rights?.canAssignTasks ?? defaults.canAssignTasks),
    canEditCalendar: Boolean(member.rights?.canEditCalendar ?? defaults.canEditCalendar),
    canManageLedger: Boolean(member.rights?.canManageLedger ?? defaults.canManageLedger),
    canEditInventory: Boolean(member.rights?.canEditInventory ?? defaults.canEditInventory),
  };
}

function clampString(value: string | undefined, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export function sanitizeMemberForFirestore(
  member: FamilyMember,
  householdId = 'hh-primary',
  householdOwnerUid?: string,
  updatedByUid?: string
): FirestoreMemberDoc {
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const ownerUid = (
    householdOwnerUid?.trim() ||
    updatedByUid?.trim() ||
    auth.currentUser?.uid ||
    'system'
  ).slice(0, 128);
  const isSysAdmin = isSystemAdminMember(member);
  const accountLabel = clampString(member.accountLabel, 60);

  const docData: FirestoreMemberDoc = {
    id: member.id.slice(0, 128),
    householdId: cleanHouseholdId,
    householdOwnerUid: ownerUid,
    name: (member.name.trim() || (isSysAdmin ? 'Innocent Basaliza' : 'Family Member')).slice(0, 120),
    role: isSysAdmin ? 'System Administrator' : member.role,
    email: (
      member.email.trim() ||
      (isSysAdmin ? 'innocent.basaliza@homemanagementhub.local' : '—')
    ).slice(0, 160),
    isAdmin: isSysAdmin ? true : Boolean(member.isAdmin),
    rights: isSysAdmin
      ? getDefaultMemberRights('System Administrator', true, false)
      : normalizeRightsForFirestore(member),
    createdAt: (member.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: new Date().toISOString().slice(0, 64),
  };

  const phone = clampString(member.phone, 40);
  const firstName = clampString(member.firstName, 60);
  const middleName = clampString(member.middleName, 60);
  const surname = clampString(member.surname, 60);
  const birthday = clampString(member.birthday, 20);
  const dietaryNotes = clampString(member.dietaryNotes, 300);
  const lastSeenAt = clampString(member.lastSeenAt, 64);

  if (phone) docData.phone = phone;
  if (firstName) docData.firstName = firstName;
  if (middleName) docData.middleName = middleName;
  if (surname) docData.surname = surname;
  if (birthday) docData.birthday = birthday;
  if (dietaryNotes) docData.dietaryNotes = dietaryNotes;
  if (accountLabel) docData.accountLabel = accountLabel;
  if (member.invitationStatus === 'Pending' || member.invitationStatus === 'Accepted') {
    docData.invitationStatus = member.invitationStatus;
  }
  if (typeof member.isOnline === 'boolean') {
    docData.isOnline = member.isOnline;
  }
  if (lastSeenAt) {
    docData.lastSeenAt = lastSeenAt;
  }
  if (updatedByUid && updatedByUid.length <= 128) {
    docData.updatedByUid = updatedByUid;
  }

  return docData;
}

async function ensureHouseholdDocInFirestore(
  householdId = 'hh-primary',
  meta?: HouseholdFirestoreMeta
): Promise<string> {
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}`;
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) {
    throw new Error('Firebase authentication is required before syncing household records.');
  }
  try {
    const hhRef = doc(db, 'households', cleanHouseholdId);
    const snap = await getDoc(hhRef);
    const nowIso = new Date().toISOString().slice(0, 64);
    const cleanName = (meta?.householdName?.trim() || 'Household Workspace').slice(0, 120);
    const currency: CurrencyCode = meta?.currency === 'USD' ? 'USD' : 'UGX';

    if (!snap.exists()) {
      await setDoc(hhRef, {
        householdId: cleanHouseholdId,
        householdName: cleanName,
        currency,
        ownerUid: currentUid.slice(0, 128),
        adminUids: [currentUid.slice(0, 128)],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      return currentUid.slice(0, 128);
    }

    const existing = snap.data() as {
      ownerUid?: string;
      adminUids?: string[];
      createdAt?: string;
      householdName?: string;
      currency?: CurrencyCode;
    };
    const ownerUid = (existing.ownerUid || currentUid).slice(0, 128);
    const existingAdmins = Array.isArray(existing.adminUids)
      ? existing.adminUids.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [ownerUid];
    const adminUids = existingAdmins.includes(ownerUid)
      ? existingAdmins.slice(0, 10)
      : [ownerUid, ...existingAdmins].slice(0, 10);

    await setDoc(hhRef, {
      householdId: cleanHouseholdId,
      householdName: cleanName || existing.householdName || 'Household Workspace',
      currency: meta?.currency ? currency : (existing.currency === 'USD' ? 'USD' : 'UGX'),
      ownerUid,
      adminUids,
      createdAt: (existing.createdAt || nowIso).slice(0, 64),
      updatedAt: nowIso,
    });
    return ownerUid;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMemberToFirestore(
  member: FamilyMember,
  householdId = 'hh-primary',
  householdMeta?: HouseholdFirestoreMeta,
  knownOwnerUid?: string
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}/members/${member.id}`;
  try {
    const ownerUid =
      knownOwnerUid ?? (await ensureHouseholdDocInFirestore(cleanHouseholdId, householdMeta));
    const memberRef = doc(db, 'households', cleanHouseholdId, 'members', member.id);
    const existingSnap = await getDoc(memberRef);
    const payload = sanitizeMemberForFirestore(
      member,
      cleanHouseholdId,
      ownerUid,
      auth.currentUser?.uid
    );
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<FirestoreMemberDoc>;
      if (existingData.createdAt) {
        payload.createdAt = String(existingData.createdAt).slice(0, 64);
      }
      if (existingData.householdOwnerUid) {
        payload.householdOwnerUid = String(existingData.householdOwnerUid).slice(0, 128);
      }
    }
    await setDoc(memberRef, payload);
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllMembersToFirestore(
  members: FamilyMember[],
  householdId = 'hh-primary',
  householdMeta?: HouseholdFirestoreMeta
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const uniqueMembers = deduplicateSystemAdminMembers(members);
  try {
    const ownerUid = await ensureHouseholdDocInFirestore(cleanHouseholdId, householdMeta);
    for (const member of uniqueMembers) {
      await syncMemberToFirestore(member, cleanHouseholdId, householdMeta, ownerUid);
    }
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    throw error;
  }
}

export async function cleanupExtraHouseholdsAndDuplicatesInFirestore(
  firebaseUser: User,
  primaryHouseholdId = 'hh-primary',
  isAppAdmin = false
): Promise<{ deletedHouseholds: number; deletedDuplicateMembers: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { deletedHouseholds: 0, deletedDuplicateMembers: 0 };
  }
  const cleanPrimaryId = (primaryHouseholdId.trim() || 'hh-primary').slice(0, 128);
  const canManage = isAppAdmin || isBootstrappedAdminEmail(firebaseUser.email);
  if (!canManage) {
    return { deletedHouseholds: 0, deletedDuplicateMembers: 0 };
  }

  let deletedHouseholds = 0;
  let deletedDuplicateMembers = 0;

  try {
    const householdsRef = collection(db, 'households');
    const hhQuery = isBootstrappedAdminEmail(firebaseUser.email)
      ? query(householdsRef, limit(50))
      : query(householdsRef, where('ownerUid', '==', firebaseUser.uid), limit(50));
    const hhSnap = await getDocs(hhQuery);

    for (const hhDoc of hhSnap.docs) {
      if (hhDoc.id === cleanPrimaryId) continue;
      try {
        const extraMembersSnap = await getDocs(
          query(collection(db, 'households', hhDoc.id, 'members'), limit(100))
        );
        for (const memberDoc of extraMembersSnap.docs) {
          if (memberDoc.id === 'mem-admin') continue;
          try {
            await deleteDoc(doc(db, 'households', hhDoc.id, 'members', memberDoc.id));
          } catch {
            // Skip protected or permission-restricted docs cleanly
          }
        }
        await deleteDoc(doc(db, 'households', hhDoc.id));
        deletedHouseholds += 1;
      } catch (err) {
        if (isFirestoreOfflineOrUnavailable(err)) return { deletedHouseholds, deletedDuplicateMembers };
      }
    }

    const primaryMembersPath = `households/${cleanPrimaryId}/members`;
    const primaryMembersSnap = await getDocs(
      query(collection(db, 'households', cleanPrimaryId, 'members'), limit(100))
    );
    for (const memberDoc of primaryMembersSnap.docs) {
      const data = memberDoc.data() as Partial<FirestoreMemberDoc>;
      const emailLower = (data.email ?? '').trim().toLowerCase();
      const isSysAdminAccount =
        isSystemAdminMember({
          id: memberDoc.id,
          role: data.role ?? 'Relative',
          email: data.email ?? '',
          isAdmin: Boolean(data.isAdmin),
        }) ||
        emailLower === 'innocent.basaliza@homemanagementhub.local' ||
        emailLower === 'admin@homemanagementhub.local' ||
        emailLower === 'admin@homemanagementhub.com' ||
        emailLower === 'homemanagement-hub.com';

      if (isSysAdminAccount && memberDoc.id !== 'mem-admin') {
        try {
          await deleteDoc(doc(db, 'households', cleanPrimaryId, 'members', memberDoc.id));
          deletedDuplicateMembers += 1;
        } catch (err) {
          if (isFirestoreOfflineOrUnavailable(err)) {
            return { deletedHouseholds, deletedDuplicateMembers };
          }
          handleFirestoreError(err, OperationType.DELETE, `${primaryMembersPath}/${memberDoc.id}`);
        }
      }
    }
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) {
      return { deletedHouseholds, deletedDuplicateMembers };
    }
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code ?? '').toLowerCase()
        : '';
    if (code === 'permission-denied') {
      return { deletedHouseholds, deletedDuplicateMembers };
    }
    handleFirestoreError(error, OperationType.LIST, 'households');
  }

  return { deletedHouseholds, deletedDuplicateMembers };
}

export async function syncMemberPresenceToFirestore(
  memberId: string,
  isOnline: boolean,
  lastSeenAt: string,
  householdId = 'hh-primary'
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const cleanMemberId = memberId.trim().slice(0, 128);
  if (!cleanMemberId) return;
  const path = `households/${cleanHouseholdId}/members/${cleanMemberId}`;
  try {
    const memberRef = doc(db, 'households', cleanHouseholdId, 'members', cleanMemberId);
    const snap = await getDoc(memberRef);
    if (!snap.exists()) return;
    await updateDoc(memberRef, {
      isOnline: Boolean(isOnline),
      lastSeenAt: lastSeenAt.slice(0, 64),
      updatedAt: new Date().toISOString().slice(0, 64),
      updatedByUid: currentUid.slice(0, 128),
    });
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemberFromFirestore(
  memberId: string,
  householdId = 'hh-primary'
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}/members/${memberId}`;
  try {
    await deleteDoc(doc(db, 'households', cleanHouseholdId, 'members', memberId));
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (
    normalized === 'innocent.basaliza@homemanagementhub.local' ||
    normalized === 'homemanagement-hub.com' ||
    normalized === 'basaliza12@gmail.com'
  );
}

export function isFirebaseAdminEmail(
  email?: string | null,
  knownAdminEmails: string[] = []
): boolean {
  if (!email) return false;
  if (isBootstrappedAdminEmail(email)) {
    return true;
  }
  const normalized = email.trim().toLowerCase();
  return knownAdminEmails.some((e) => e.trim().toLowerCase() === normalized);
}

export function subscribeToFirestoreMembers(
  firebaseUser: User,
  householdId: string,
  onMembers: (members: FirestoreMemberDoc[]) => void,
  onError: (error: unknown) => void,
  isAppAdmin = false
): Unsubscribe {
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}/members`;
  const membersRef = collection(db, 'households', cleanHouseholdId, 'members');
  const q = isBootstrappedAdminEmail(firebaseUser.email)
    ? query(membersRef, limit(100))
    : isAppAdmin
    ? query(membersRef, where('householdOwnerUid', '==', firebaseUser.uid), limit(100))
    : query(membersRef, where('email', '==', firebaseUser.email ?? ''), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: FirestoreMemberDoc[] = snapshot.docs.map(
        (d) => d.data() as FirestoreMemberDoc
      );
      onMembers(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export interface FirestoreSaccoWalletDoc {
  memberId: string;
  householdId: string;
  householdOwnerUid: string;
  memberName: string;
  memberRole: SaccoMemberWallet['memberRole'];
  memberEmail?: string;
  walletNumber: string;
  availableBalance: number;
  pendingBalance: number;
  totalLifetimeDeposited: number;
  activeLoanBalance: number;
  netSavings: number;
  weeklyStreak: number;
  preferredTier?: string;
  lastDepositDate?: string;
  status: 'Active' | 'Suspended';
  autoProvisioned: boolean;
  createdAt: string;
  updatedAt: string;
  updatedByUid?: string;
}

const VALID_WALLET_ROLES = new Set([
  'Head of Household',
  'Parent',
  'Child',
  'Relative',
  'Household Staff',
]);

export function sanitizeSaccoWalletForFirestore(
  wallet: SaccoMemberWallet,
  householdId = 'hh-primary',
  householdOwnerUid?: string,
  memberEmail?: string,
  updatedByUid?: string
): FirestoreSaccoWalletDoc {
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const ownerUid = (
    householdOwnerUid?.trim() ||
    updatedByUid?.trim() ||
    auth.currentUser?.uid ||
    'system'
  ).slice(0, 128);

  const cleanRole = VALID_WALLET_ROLES.has(wallet.memberRole)
    ? wallet.memberRole
    : 'Relative';
  const cleanWalletNumber = (
    wallet.walletNumber.replace(/[^a-zA-Z0-9-]/g, '') || 'WAL-SAC-000'
  ).slice(0, 40);

  const clampAmount = (n: number) =>
    Math.max(0, Math.min(1000000000, Number.isFinite(n) ? Math.round(n) : 0));
  const netSavings = Math.max(
    -1000000000,
    Math.min(1000000000, Number.isFinite(wallet.netSavings) ? Math.round(wallet.netSavings) : 0)
  );

  const payload: FirestoreSaccoWalletDoc = {
    memberId: wallet.memberId.slice(0, 128),
    householdId: cleanHouseholdId,
    householdOwnerUid: ownerUid,
    memberName: (wallet.memberName.trim() || 'Household Member').slice(0, 120),
    memberRole: cleanRole,
    walletNumber: cleanWalletNumber,
    availableBalance: clampAmount(wallet.availableBalance),
    pendingBalance: clampAmount(wallet.pendingBalance),
    totalLifetimeDeposited: clampAmount(wallet.totalLifetimeDeposited),
    activeLoanBalance: clampAmount(wallet.activeLoanBalance),
    netSavings,
    weeklyStreak: Math.max(0, Math.min(520, Math.round(wallet.weeklyStreak || 0))),
    status: wallet.status === 'Suspended' ? 'Suspended' : 'Active',
    autoProvisioned: wallet.autoProvisioned !== false,
    createdAt: (wallet.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: (wallet.updatedAt || new Date().toISOString()).slice(0, 64),
  };

  const cleanEmail = clampString(memberEmail, 160);
  const cleanTier = clampString(wallet.preferredTier, 80);
  const cleanLastDate = clampString(wallet.lastDepositDate, 20);
  if (cleanEmail) payload.memberEmail = cleanEmail;
  if (cleanTier) payload.preferredTier = cleanTier;
  if (cleanLastDate) payload.lastDepositDate = cleanLastDate;
  if (updatedByUid && updatedByUid.length <= 128) {
    payload.updatedByUid = updatedByUid;
  }

  return payload;
}

export async function syncSaccoWalletToFirestore(
  wallet: SaccoMemberWallet,
  householdId = 'hh-primary',
  memberEmail?: string,
  householdMeta?: HouseholdFirestoreMeta,
  knownOwnerUid?: string
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!auth.currentUser) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}/saccoWallets/${wallet.memberId}`;
  try {
    const ownerUid =
      knownOwnerUid ?? (await ensureHouseholdDocInFirestore(cleanHouseholdId, householdMeta));
    const walletRef = doc(db, 'households', cleanHouseholdId, 'saccoWallets', wallet.memberId);
    const existingSnap = await getDoc(walletRef);
    const payload = sanitizeSaccoWalletForFirestore(
      wallet,
      cleanHouseholdId,
      ownerUid,
      memberEmail,
      auth.currentUser?.uid
    );
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<FirestoreSaccoWalletDoc>;
      if (existingData.createdAt) {
        payload.createdAt = String(existingData.createdAt).slice(0, 64);
      }
      if (existingData.householdOwnerUid) {
        payload.householdOwnerUid = String(existingData.householdOwnerUid).slice(0, 128);
      }
      if (existingData.walletNumber) {
        payload.walletNumber = String(existingData.walletNumber).slice(0, 40);
      }
    }
    await setDoc(walletRef, payload);
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllSaccoWalletsToFirestore(
  wallets: SaccoMemberWallet[],
  members: FamilyMember[],
  householdId = 'hh-primary',
  householdMeta?: HouseholdFirestoreMeta
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!auth.currentUser || wallets.length === 0) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const memberEmailMap = new Map(members.map((m) => [m.id, m.email]));
  try {
    const ownerUid = await ensureHouseholdDocInFirestore(cleanHouseholdId, householdMeta);
    for (const wallet of wallets) {
      await syncSaccoWalletToFirestore(
        wallet,
        cleanHouseholdId,
        memberEmailMap.get(wallet.memberId),
        householdMeta,
        ownerUid
      );
    }
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    throw error;
  }
}

export async function deleteSaccoWalletFromFirestore(
  memberId: string,
  householdId = 'hh-primary'
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!auth.currentUser) return;
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}/saccoWallets/${memberId}`;
  try {
    await deleteDoc(doc(db, 'households', cleanHouseholdId, 'saccoWallets', memberId));
  } catch (error) {
    if (isFirestoreOfflineOrUnavailable(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToFirestoreSaccoWallets(
  firebaseUser: User,
  householdId: string,
  onWallets: (wallets: FirestoreSaccoWalletDoc[]) => void,
  onError: (error: unknown) => void,
  isAppAdmin = false
): Unsubscribe {
  const cleanHouseholdId = (householdId.trim() || 'hh-primary').slice(0, 128);
  const path = `households/${cleanHouseholdId}/saccoWallets`;
  const walletsRef = collection(db, 'households', cleanHouseholdId, 'saccoWallets');
  const q = isBootstrappedAdminEmail(firebaseUser.email)
    ? query(walletsRef, limit(100))
    : isAppAdmin
    ? query(walletsRef, where('householdOwnerUid', '==', firebaseUser.uid), limit(100))
    : query(walletsRef, where('memberEmail', '==', firebaseUser.email ?? ''), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: FirestoreSaccoWalletDoc[] = snapshot.docs.map(
        (d) => d.data() as FirestoreSaccoWalletDoc
      );
      onWallets(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}
