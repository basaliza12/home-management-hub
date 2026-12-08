import {
  Bell,
  Camera,
  Check,
  Copy,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  composeFullName,
  getDefaultMemberRights,
  isMumMember,
  splitMemberNameParts,
} from '../data/householdCatalog';
import { FamilyMember, HouseholdWorkspace, MemberRights } from '../types/hub';
import {
  formatBulkMemberCredentialsMessage,
  formatMemberCredentialsMessage,
  formatWhatsAppHref,
  generateMemberEmail,
  generateTemporaryPin,
  getAppBaseUrl,
  isRegisteredEmail,
  isSystemAdminMember,
} from '../utils/auth';
import {
  createDefaultNotificationPrefs,
  getEffectiveNotificationPrefs,
} from '../utils/notifications';
import {
  formatFullLastSeenTooltip,
  formatLastSeenTimestamp,
  isMemberEffectivelyOnline,
} from '../utils/presence';
import { readFileAsMemberPhoto } from '../utils/storage';
import { AppError, ErrorDisplay, normalizeAppError, NormalizeErrorOptions } from './ErrorDisplay';
import { MemberAvatar } from './MemberAvatar';

interface FamilyDirectoryViewProps {
  members: FamilyMember[];
  activeMember?: FamilyMember;
  activeMemberId?: string;
  householdName?: string;
  allHouseholds?: Record<string, HouseholdWorkspace>;
  activeHouseholdId?: string;
  onSelectHousehold?: (householdId: string) => void;
  globalSearch?: string;
  onAddMember: (
    input: Omit<FamilyMember, 'id' | 'createdAt'>,
    options?: { tempPin?: string }
  ) => Promise<{ member: FamilyMember; tempPin?: string; inviteLink?: string }>;
  onUpdateMember: (id: string, patch: Partial<FamilyMember>) => void;
  onDeleteMember: (id: string) => void;
  onGenerateTempPin: (memberId: string) => Promise<{ tempPin: string; inviteLink: string }>;
  onReportError?: (error: unknown, options?: NormalizeErrorOptions) => AppError;
  isFirebaseConnected?: boolean;
  firebaseUserEmail?: string;
  onConnectFirebaseCloudSync?: () => Promise<void>;
  onDisconnectFirebaseCloudSync?: () => Promise<void>;
  onStartVideoCall?: (member: FamilyMember, mode?: 'audio' | 'video') => void;
}

const ROLES: FamilyMember['role'][] = [
  'System Administrator',
  'Head of Household',
  'Parent',
  'Child',
  'Relative',
  'Household Staff',
];

const ROLE_EMOJI: Record<FamilyMember['role'], string> = {
  'System Administrator': '🛡️',
  'Head of Household': '👑',
  Parent: '💐',
  Child: '🧒',
  Relative: '🤝',
  'Household Staff': '🧹',
};

const RIGHT_DEFINITIONS: { key: keyof MemberRights; label: string; description: string }[] = [
  {
    key: 'canValidateRequests',
    label: 'Validate Requests',
    description: "Validate household requests before approval",
  },
  {
    key: 'canApproveRequests',
    label: 'Approve Requests',
    description: "Approve validated household requests",
  },
  {
    key: 'canValidateMeals',
    label: 'Validate Meals',
    description: "Validate planned household meals",
  },
  { key: 'canManageBills', label: 'Manage Bills', description: 'Record utility payments & close out bills' },
  { key: 'canAssignTasks', label: 'Assign Tasks', description: 'Create & assign household chores' },
  { key: 'canEditCalendar', label: 'Edit Calendar', description: 'Schedule family calendar events' },
  {
    key: 'canManageLedger',
    label: 'Manage Ledger',
    description: 'Edit ledger accounts & transactions',
  },
  {
    key: 'canEditInventory',
    label: 'Edit Inventory',
    description: 'Adjust stock & shopping items',
  },
];

function formatTelHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.length >= 6 ? `tel:${cleaned}` : null;
}

function formatSmsHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.length >= 6 ? `sms:${cleaned}` : null;
}

export function FamilyDirectoryView({
  members,
  activeMember: propActiveMember,
  activeMemberId,
  householdName = 'Family Residence',
  allHouseholds,
  activeHouseholdId,
  onSelectHousehold,
  globalSearch = '',
  onAddMember,
  onUpdateMember,
  onDeleteMember,
  onGenerateTempPin,
  onReportError,
  isFirebaseConnected = false,
  firebaseUserEmail,
  onConnectFirebaseCloudSync,
  onDisconnectFirebaseCloudSync,
  onStartVideoCall,
}: FamilyDirectoryViewProps) {
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<FamilyMember['role'] | 'All'>('All');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Active signed-in member & Admin check
  const activeMember = useMemo(
    () =>
      propActiveMember ??
      members.find((m) => m.id === activeMemberId) ??
      members.find((m) => m.isAdmin) ??
      members[0],
    [propActiveMember, members, activeMemberId]
  );
  const isSysAdmin = isSystemAdminMember(activeMember);
  const isHouseholdAdmin = Boolean(activeMember?.isAdmin) && !isSysAdmin;
  const isCurrentUserAdmin = Boolean(activeMember?.isAdmin);

  // Add Member Form (Admin-only)
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [surname, setSurname] = useState('');
  const [role, setRole] = useState<FamilyMember['role']>('Parent');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthday, setBirthday] = useState('');
  const [dietaryNotes, setDietaryNotes] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [initialTempPin, setInitialTempPin] = useState('12345');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Copy-and-paste credentials message state (Admin-only)
  const [bulkCredentialsMessage, setBulkCredentialsMessage] = useState<string | null>(null);
  const [copiedBulk, setCopiedBulk] = useState(false);
  const [cardCredentialPreview, setCardCredentialPreview] = useState<{
    memberId: string;
    memberName: string;
    tempPin?: string;
    message: string;
  } | null>(null);
  const [copiedCardMessageId, setCopiedCardMessageId] = useState<string | null>(null);

  // Issued credential message banner after registration
  const [issuedCredential, setIssuedCredential] = useState<{
    memberName: string;
    email?: string;
    identifier: string;
    tempPin?: string;
    inviteLink: string;
    credentialMessage: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'pin' | 'link' | 'message' | null>(null);

  // Edit Member State (Admin-only)
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editMiddleName, setEditMiddleName] = useState('');
  const [editSurname, setEditSurname] = useState('');
  const [editRole, setEditRole] = useState<FamilyMember['role']>('Parent');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBirthday, setEditBirthday] = useState('');
  const [editDietaryNotes, setEditDietaryNotes] = useState('');
  const [editAccountLabel, setEditAccountLabel] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | undefined>(undefined);
  const [editPhotoError, setEditPhotoError] = useState<string | null>(null);

  // Rights Panel Edit/Save State, Feedback & Centralized Error Banner
  const [isEditingRights, setIsEditingRights] = useState(false);
  const [draftRightsByMemberId, setDraftRightsByMemberId] = useState<Record<string, MemberRights>>({});
  const [draftAdminByMemberId, setDraftAdminByMemberId] = useState<Record<string, boolean>>({});
  const [rightsFeedback, setRightsFeedback] = useState<string | null>(null);
  const [directoryError, setDirectoryError] = useState<AppError | null>(null);

  const showDirectoryError = (err: unknown, options?: NormalizeErrorOptions) => {
    const normalized = onReportError
      ? onReportError(err, options)
      : normalizeAppError(err, options);
    setDirectoryError(normalized);
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const gq = globalSearch.trim().toLowerCase();
    return members.filter((m) => {
      // System administrator can only see the household and its assigned Household Admin!
      if (isSysAdmin && (!m.isAdmin || isSystemAdminMember(m))) return false;
      if (roleFilter !== 'All' && m.role !== roleFilter) return false;
      const matchesQuery = (term: string) =>
        m.name.toLowerCase().includes(term) ||
        m.email.toLowerCase().includes(term) ||
        m.role.toLowerCase().includes(term) ||
        (m.phone ?? '').toLowerCase().includes(term) ||
        (m.accountLabel ?? '').toLowerCase().includes(term) ||
        (m.dietaryNotes ?? '').toLowerCase().includes(term) ||
        (m.isAdmin ? 'admin'.includes(term) : false);
      if (q && !matchesQuery(q)) return false;
      if (gq && !matchesQuery(gq)) return false;
      return true;
    });
  }, [members, search, globalSearch, roleFilter, isSysAdmin]);

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'new' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (target === 'new') setPhotoError(null);
    else setEditPhotoError(null);
    try {
      const dataUrl = await readFileAsMemberPhoto(file);
      if (target === 'new') setPhotoUrl(dataUrl);
      else setEditPhotoUrl(dataUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process selected photo.';
      if (target === 'new') setPhotoError(msg);
      else setEditPhotoError(msg);
    }
  };

  const handleCopyText = async (text: string, field: 'pin' | 'link' | 'message') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2200);
    } catch {
      // Clipboard API unavailable in restricted frames
    }
  };

  const handleCreateBulkCredentialsMessage = () => {
    if (!isCurrentUserAdmin) {
      showDirectoryError('Only an Admin account can prepare member login credentials.', {
        category: 'permission',
        context: 'member-registration',
      });
      return;
    }
    const registered = members.filter(
      (m) => isRegisteredEmail(m.email) || (m.phone && m.phone !== '—') || Boolean(m.pinHash)
    );
    const targetList = registered.length > 0 ? registered : members;
    const message = formatBulkMemberCredentialsMessage(targetList, {
      householdName,
      appUrl: getAppBaseUrl(),
      adminName: activeMember?.name,
    });
    setBulkCredentialsMessage(message);
    setCopiedBulk(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const composedName = composeFullName(firstName, middleName, surname);
    if (!isCurrentUserAdmin) {
      showDirectoryError('Only an Admin account can register family members.', {
        category: 'permission',
        context: 'member-registration',
      });
      return;
    }
    if (!firstName.trim() || !surname.trim() || !composedName) {
      showDirectoryError('Please enter both first name and surname to register a member.', {
        category: 'validation',
        context: 'member-registration',
      });
      return;
    }
    setDirectoryError(null);
    setSubmitting(true);
    try {
      const isSystemAdminRole = role === 'System Administrator';
      const mumAccount = accountLabel.toLowerCase().includes('mum');
      const cleanedPin = initialTempPin.replace(/\D/g, '').slice(0, 6);
      const effectiveTempPin =
        cleanedPin.length >= 4 && cleanedPin.length <= 6
          ? cleanedPin
          : '12345';

      const resolvedEmail =
        email.trim() ||
        (isSystemAdminRole ? '—' : generateMemberEmail(firstName, middleName, surname) || '—');

      const res = await onAddMember(
        isSystemAdminRole
          ? {
              name: composedName,
              firstName: firstName.trim(),
              middleName: middleName.trim() || undefined,
              surname: surname.trim(),
              role: 'System Administrator',
              email: resolvedEmail,
              accountLabel: accountLabel.trim() || undefined,
              isAdmin: true,
              rights: getDefaultMemberRights('System Administrator', true, false),
              notificationPrefs: createDefaultNotificationPrefs(),
            }
          : {
              name: composedName,
              firstName: firstName.trim(),
              middleName: middleName.trim() || undefined,
              surname: surname.trim(),
              role,
              email: resolvedEmail,
              phone: phone.trim() || undefined,
              birthday: birthday || undefined,
              dietaryNotes: dietaryNotes.trim() || undefined,
              accountLabel: accountLabel.trim() || undefined,
              photoUrl,
              isAdmin,
              rights: getDefaultMemberRights(role, isAdmin, mumAccount),
              notificationPrefs: createDefaultNotificationPrefs(),
            },
        {
          tempPin: effectiveTempPin,
        }
      );

      if (res.inviteLink) {
        const loginIdentifier =
          res.member.email && res.member.email !== '—'
            ? res.member.email
            : res.member.phone && res.member.phone !== '—'
            ? res.member.phone
            : res.member.name;
        const credentialMessage = formatMemberCredentialsMessage(res.member, {
          householdName,
          appUrl: res.inviteLink,
          tempPin: res.tempPin,
          adminName: activeMember?.name,
        });
        setIssuedCredential({
          memberName: res.member.name,
          email: isRegisteredEmail(res.member.email) ? res.member.email : undefined,
          identifier: loginIdentifier,
          tempPin: res.tempPin,
          inviteLink: res.inviteLink,
          credentialMessage,
        });
      }

      setFirstName('');
      setMiddleName('');
      setSurname('');
      setEmail('');
      setPhone('');
      setBirthday('');
      setDietaryNotes('');
      setAccountLabel('');
      setPhotoUrl(undefined);
      setPhotoError(null);
      setIsAdmin(false);
      setInitialTempPin(generateTemporaryPin());
      setFeedback(
        `Member registered. Copy the login credentials message below to send to ${res.member.name}.`
      );
      window.setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      showDirectoryError(err, { context: 'member-registration' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (member: FamilyMember) => {
    if (!isCurrentUserAdmin) return;
    const parts = splitMemberNameParts(member);
    setEditingMemberId(member.id);
    setEditFirstName(parts.firstName);
    setEditMiddleName(parts.middleName);
    setEditSurname(parts.surname);
    setEditRole(member.role);
    setEditEmail(member.email === '—' ? '' : member.email);
    setEditPhone(member.phone && member.phone !== '—' ? member.phone : '');
    setEditBirthday(member.birthday ?? '');
    setEditDietaryNotes(member.dietaryNotes ?? '');
    setEditAccountLabel(member.accountLabel ?? '');
    setEditPhotoUrl(member.photoUrl);
    setEditPhotoError(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const composedName = composeFullName(editFirstName, editMiddleName, editSurname);
    if (!isCurrentUserAdmin || !editingMemberId || !editFirstName.trim() || !composedName) return;
    const existingEditingMember = members.find((m) => m.id === editingMemberId);
    const isSystemAdminEdit =
      editRole === 'System Administrator' || isSystemAdminMember(existingEditingMember);
    const resolvedEditEmail =
      editEmail.trim() ||
      (isSystemAdminEdit
        ? '—'
        : generateMemberEmail(editFirstName, editMiddleName, editSurname) || '—');
    onUpdateMember(
      editingMemberId,
      isSystemAdminEdit
        ? {
            name: composedName,
            firstName: editFirstName.trim(),
            middleName: editMiddleName.trim() || undefined,
            surname: editSurname.trim() || undefined,
            role: 'System Administrator',
            email: resolvedEditEmail,
            phone: undefined,
            birthday: undefined,
            dietaryNotes: undefined,
            accountLabel: editAccountLabel.trim() || undefined,
            photoUrl: undefined,
            isAdmin: true,
          }
        : {
            name: composedName,
            firstName: editFirstName.trim(),
            middleName: editMiddleName.trim() || undefined,
            surname: editSurname.trim() || undefined,
            role: editRole,
            email: resolvedEditEmail,
            phone: editPhone.trim() || undefined,
            birthday: editBirthday || undefined,
            dietaryNotes: editDietaryNotes.trim() || undefined,
            accountLabel: editAccountLabel.trim() || undefined,
            photoUrl: editPhotoUrl,
          }
    );
    setEditingMemberId(null);
    setFeedback('Member details updated with assigned PIN preserved.');
    window.setTimeout(() => setFeedback(null), 3000);
  };

  const handleIssueTempPin = async (member: FamilyMember) => {
    if (!isCurrentUserAdmin) {
      showDirectoryError('Only Admin can generate temporary sign-in PINs.', {
        category: 'permission',
        context: 'member-registration',
      });
      return;
    }
    setDirectoryError(null);
    try {
      const result = await onGenerateTempPin(member.id);
      const message = formatMemberCredentialsMessage(member, {
        householdName,
        appUrl: result.inviteLink,
        tempPin: result.tempPin,
        adminName: activeMember?.name,
      });
      setCardCredentialPreview({
        memberId: member.id,
        memberName: member.name,
        tempPin: result.tempPin,
        message,
      });
      setFeedback(`Temporary PIN generated for ${member.name}. Copy the credentials message below to share.`);
      window.setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      showDirectoryError(err, { context: 'member-registration' });
    }
  };

  const handlePrepareCredentialsMessage = (member: FamilyMember) => {
    if (!isCurrentUserAdmin) {
      showDirectoryError('Only Admin can prepare member login credentials messages.', {
        category: 'permission',
        context: 'member-registration',
      });
      return;
    }
    setDirectoryError(null);
    const message = formatMemberCredentialsMessage(member, {
      householdName,
      appUrl: getAppBaseUrl(),
      adminName: activeMember?.name,
    });
    setCardCredentialPreview({
      memberId: member.id,
      memberName: member.name,
      message,
    });
  };

  const getBaseRightsForMember = (member: FamilyMember): MemberRights =>
    member.rights ??
    getDefaultMemberRights(member.role, Boolean(member.isAdmin), isMumMember(member));

  const handleStartEditRights = () => {
    if (!isCurrentUserAdmin) {
      showDirectoryError('Only an Admin account can edit Member Rights.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    setDirectoryError(null);
    const nextRightsMap: Record<string, MemberRights> = {};
    const nextAdminMap: Record<string, boolean> = {};
    for (const member of members) {
      nextRightsMap[member.id] = { ...getBaseRightsForMember(member) };
      nextAdminMap[member.id] = Boolean(member.isAdmin);
    }
    setDraftRightsByMemberId(nextRightsMap);
    setDraftAdminByMemberId(nextAdminMap);
    setIsEditingRights(true);
    setRightsFeedback(null);
  };

  const handleCancelEditRights = () => {
    setIsEditingRights(false);
    setDraftRightsByMemberId({});
    setDraftAdminByMemberId({});
  };

  const handleSaveRights = () => {
    if (!isCurrentUserAdmin) {
      showDirectoryError('Only an Admin account can save Member Rights.', {
        category: 'permission',
        context: 'household-record',
      });
      return;
    }
    setDirectoryError(null);
    try {
      let updatedCount = 0;
      for (const member of members) {
        const baseRights = getBaseRightsForMember(member);
        const draftRights = draftRightsByMemberId[member.id] ?? baseRights;
        const baseIsAdmin = Boolean(member.isAdmin);
        const isProtectedAdmin =
          (member.id === activeMember?.id && baseIsAdmin) ||
          isSystemAdminMember(member);
        const draftIsAdmin = isProtectedAdmin
          ? baseIsAdmin
          : Boolean(draftAdminByMemberId[member.id] ?? baseIsAdmin);

        const rightsChanged = RIGHT_DEFINITIONS.some(
          (def) => Boolean(draftRights[def.key]) !== Boolean(baseRights[def.key])
        );
        const adminChanged = draftIsAdmin !== baseIsAdmin;

        if (rightsChanged || adminChanged) {
          updatedCount += 1;
          onUpdateMember(member.id, {
            ...(rightsChanged ? { rights: draftRights } : {}),
            ...(adminChanged ? { isAdmin: draftIsAdmin } : {}),
          });
        }
      }

      setIsEditingRights(false);
      setDraftRightsByMemberId({});
      setDraftAdminByMemberId({});
      setRightsFeedback(
        updatedCount > 0
          ? isFirebaseConnected
            ? `Saved Member Rights for ${updatedCount} member${updatedCount === 1 ? '' : 's'} & synced to Cloud Firestore.`
            : `Saved Member Rights for ${updatedCount} member${updatedCount === 1 ? '' : 's'}.`
          : 'No Member Rights changes to save.'
      );
      window.setTimeout(() => {
        setRightsFeedback(null);
      }, 3500);
    } catch (err) {
      showDirectoryError(err, { context: 'household-record' });
    }
  };

  const handleToggleRight = (member: FamilyMember, rightKey: keyof MemberRights) => {
    if (!isCurrentUserAdmin || !isEditingRights) {
      return;
    }
    setDirectoryError(null);
    const currentRights = draftRightsByMemberId[member.id] ?? getBaseRightsForMember(member);
    const nextRights: MemberRights = {
      ...currentRights,
      [rightKey]: !currentRights[rightKey],
    };
    setDraftRightsByMemberId((prev) => ({
      ...prev,
      [member.id]: nextRights,
    }));
  };

  const handleConnectCloudSync = async () => {
    if (!onConnectFirebaseCloudSync) return;
    setCloudConnecting(true);
    setDirectoryError(null);
    try {
      await onConnectFirebaseCloudSync();
      setRightsFeedback('Connected Google Auth and synced all Member Rights to Cloud Firestore.');
      setTimeout(() => setRightsFeedback(null), 3500);
    } catch (err) {
      showDirectoryError(err, { context: 'household-record' });
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleGrantAllRights = (member: FamilyMember) => {
    if (!isCurrentUserAdmin || !isEditingRights) {
      return;
    }
    setDirectoryError(null);
    setDraftRightsByMemberId((prev) => ({
      ...prev,
      [member.id]: {
        canManageBills: true,
        canValidateRequests: true,
        canApproveRequests: true,
        canValidateMeals: true,
        canAssignTasks: true,
        canEditCalendar: true,
        canManageLedger: true,
        canEditInventory: true,
      },
    }));
  };

  const handleResetRoleRights = (member: FamilyMember) => {
    if (!isCurrentUserAdmin || !isEditingRights) {
      return;
    }
    setDirectoryError(null);
    setDraftRightsByMemberId((prev) => ({
      ...prev,
      [member.id]: getDefaultMemberRights(
        member.role,
        Boolean(draftAdminByMemberId[member.id] ?? member.isAdmin),
        isMumMember(member)
      ),
    }));
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 dark:bg-teal-700 text-white shrink-0">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isSysAdmin ? (
                <>
                  <span className="font-semibold text-teal-800 dark:text-teal-300">
                    {filteredMembers.length} Assigned Household Admin
                  </span>{' '}
                  · Household Members Managed Privately by Household Admin
                </>
              ) : (
                <>
                  <span className="tabular-nums">{members.length}</span> Member{members.length === 1 ? '' : 's'} ·{' '}
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {members.filter((m) => isMemberEffectivelyOnline(m, nowMs)).length} Online
                  </span>{' '}
                  · {members.filter((m) => m.isAdmin).length} Admin ·{' '}
                  {members.filter((m) => isRegisteredEmail(m.email)).length} Registered Email IDs
                </>
              )}
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isSysAdmin
                ? `🛡️ Assigned Household Admin (${householdName})`
                : '👨‍👩‍👧‍👦 Family Members Directory & Management'}
            </h1>
          </div>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
          {isCurrentUserAdmin ? (
            <>
              <ShieldCheck className="h-4 w-4 text-teal-900 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <span>
                Admin Mode:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {activeMember?.name}
                  {activeMember?.accountLabel ? ` (${activeMember.accountLabel})` : ''}
                </strong>
              </span>
            </>
          ) : (
            <>
              <Lock className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                Viewing as <strong className="text-slate-900 dark:text-slate-100">{activeMember?.name}</strong> (Member
                View)
              </span>
            </>
          )}
        </div>
      </div>

      <ErrorDisplay
        error={directoryError}
        onDismiss={() => setDirectoryError(null)}
        variant="banner"
      />

      {/* Admin Copy-and-Paste Login Credentials Message Builder (Household Admin only) */}
      {!isSysAdmin && (
      <section className="rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/30 p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-900 dark:bg-teal-700 text-white shrink-0">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  🔑 Admin Login Credentials Message
                </h2>
                <span className="rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap bg-teal-100 text-teal-900 dark:bg-teal-900/70 dark:text-teal-200">
                  Copy &amp; Paste Only · No Auto-Emails
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-mono tabular-nums font-semibold text-teal-900 dark:text-teal-300">
                  {members.filter((m) => isRegisteredEmail(m.email)).length}
                </span>{' '}
                of{' '}
                <span className="font-mono tabular-nums font-semibold">{members.length}</span>{' '}
                members have registered email IDs. Generate a formatted login credentials message
                for Admin to copy, paste, and send manually to registered members.
              </p>
            </div>
          </div>

          {isCurrentUserAdmin && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCreateBulkCredentialsMessage}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create Credentials Message</span>
              </button>
            </div>
          )}
        </div>

        {isCurrentUserAdmin && bulkCredentialsMessage && (
          <div className="rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Ready for Admin to Copy &amp; Paste
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(bulkCredentialsMessage);
                      setCopiedBulk(true);
                      window.setTimeout(() => setCopiedBulk(false), 2200);
                    } catch {
                      // Clipboard unavailable
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                >
                  {copiedBulk ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied Message</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy All Credentials</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkCredentialsMessage(null)}
                  aria-label="Close bulk credentials message"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <textarea
              readOnly
              rows={7}
              value={bulkCredentialsMessage}
              aria-label="Registered members login credentials message"
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 focus:border-teal-800 focus:outline-none"
            />
          </div>
        )}
      </section>
      )}

      {/* Add Family Member Form (Household Admin Only) */}
      {isSysAdmin ? (
        <section className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 p-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-teal-950 dark:text-teal-100">
              <ShieldCheck className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold">
                🛡️ System Administrator Access Scope
              </h2>
            </div>
            {allHouseholds && Object.keys(allHouseholds).length > 1 && onSelectHousehold && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="sysadmin-directory-household"
                  className="text-[11px] font-semibold text-teal-900 dark:text-teal-200 whitespace-nowrap"
                >
                  Household Workspace:
                </label>
                <select
                  id="sysadmin-directory-household"
                  value={activeHouseholdId ?? ''}
                  onChange={(e) => onSelectHousehold(e.target.value)}
                  className="rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                >
                  {Object.values(allHouseholds).map((ws) => (
                    <option key={ws.householdId} value={ws.householdId}>
                      {ws.state.preferences.householdName || ws.householdId}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <p className="text-xs text-teal-800 dark:text-teal-300 leading-relaxed">
            As System Administrator, your permissions are strictly limited to creating household workspaces and assigning their Household Admin in the Admin Dashboard.
            All other household members (children, relatives, household staff) are confidential and can only be added and seen by the Household Admin.
            You are viewing only the assigned Household Admin for <strong>{householdName}</strong>.
          </p>
        </section>
      ) : isHouseholdAdmin ? (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  ➕ Register New Family or Household Member
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Household Admin registration · Includes member photo, Admin-generated temporary PIN,
                  and login details for Admin to share
                </p>
              </div>
            </div>
            {feedback && <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{feedback}</span>}
          </div>

          {issuedCredential && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/50 p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                    🔑 Copy-and-Paste Login Credentials Ready for {issuedCredential.memberName}
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-900 dark:text-emerald-200">
                    Login ID:{' '}
                    <span className="font-mono font-semibold">{issuedCredential.identifier}</span>
                    {issuedCredential.email && (
                      <span className="ml-2 text-emerald-800 dark:text-emerald-300">
                        · Registered Email ({issuedCredential.email})
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIssuedCredential(null)}
                  aria-label="Dismiss credential notice"
                  className="rounded p-1 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {issuedCredential.tempPin && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Temporary PIN:</span>
                    <span className="font-mono font-bold tracking-widest text-slate-900 dark:text-slate-100">
                      {issuedCredential.tempPin}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(issuedCredential.tempPin!, 'pin')}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-teal-900 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60"
                    >
                      {copiedField === 'pin' ? (
                        <Check className="h-3 w-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedField === 'pin' ? 'Copied' : 'Copy PIN'}</span>
                    </button>
                  </div>
                )}

                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">App URL:</span>
                  <span className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {issuedCredential.inviteLink}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyText(issuedCredential.inviteLink, 'link')}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-teal-900 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 shrink-0"
                  >
                    {copiedField === 'link' ? (
                      <Check className="h-3 w-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedField === 'link' ? 'Copied' : 'Copy App URL'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyText(issuedCredential.credentialMessage, 'message')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap"
                >
                  {copiedField === 'message' ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {copiedField === 'message' ? 'Copied Message' : 'Copy Credentials Message'}
                  </span>
                </button>
              </div>

              <textarea
                readOnly
                rows={6}
                value={issuedCredential.credentialMessage}
                aria-label={`Copyable login credentials message for ${issuedCredential.memberName}`}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {/* Member Photo Upload Preview (omitted for System Administrator) */}
            {role !== 'System Administrator' && (
              <div className="lg:col-span-6 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
                <MemberAvatar
                  member={{
                    name: composeFullName(firstName, middleName, surname) || 'New Member',
                    role,
                    photoUrl,
                    isAdmin,
                  }}
                  size="lg"
                />
                <div className="flex-1 min-w-[200px]">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">📷 Member Photo (Optional)</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Displayed on directory cards, Personal Mailbox, Login, and Top Bar
                  </p>
                  {photoError && (
                    <p className="mt-1 text-[11px] font-medium text-red-700 dark:text-red-400">{photoError}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-teal-800 dark:hover:border-teal-500 hover:text-teal-900 dark:hover:text-teal-300 transition-colors">
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{photoUrl ? 'Change Photo' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handlePhotoUpload(e, 'new')}
                      className="hidden"
                    />
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl(undefined)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="lg:col-span-2">
              <label htmlFor="fam-first-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                First Name
              </label>
              <input
                id="fam-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => {
                  const nextFirst = e.target.value;
                  setFirstName(nextFirst);
                  if (role !== 'System Administrator') {
                    setEmail(generateMemberEmail(nextFirst, middleName, surname));
                  }
                }}
                placeholder="e.g. Grace"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="fam-middle-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Middle Name
              </label>
              <input
                id="fam-middle-name"
                type="text"
                value={middleName}
                onChange={(e) => {
                  const nextMiddle = e.target.value;
                  setMiddleName(nextMiddle);
                  if (role !== 'System Administrator') {
                    setEmail(generateMemberEmail(firstName, nextMiddle, surname));
                  }
                }}
                placeholder="Optional"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="fam-surname" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Surname
              </label>
              <input
                id="fam-surname"
                type="text"
                required
                value={surname}
                onChange={(e) => {
                  const nextSurname = e.target.value;
                  setSurname(nextSurname);
                  if (role !== 'System Administrator') {
                    setEmail(generateMemberEmail(firstName, middleName, nextSurname));
                  }
                }}
                placeholder="e.g. Morgan"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="fam-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Role
              </label>
              <select
                id="fam-role"
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as FamilyMember['role'];
                  setRole(nextRole);
                  if (nextRole === 'System Administrator') {
                    setIsAdmin(true);
                  } else if (!email.trim()) {
                    setEmail(generateMemberEmail(firstName, middleName, surname));
                  }
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              >
                {ROLES.filter((r) => isSysAdmin || r !== 'System Administrator').map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className={role === 'System Administrator' ? 'lg:col-span-2' : ''}>
              <label htmlFor="fam-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email (Auto-Generated Hub ID)
              </label>
              <input
                id="fam-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="firstnamemiddlename.surname@homemanagementhub.local"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
              {isRegisteredEmail(email) ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Auto-created internal login ID (assigned PIN remains active).</span>
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Format: firstnamemiddlename.surname@homemanagementhub.local
                </p>
              )}
            </div>

            {role !== 'System Administrator' && (
              <>
                <div>
                  <label htmlFor="fam-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Phone
                  </label>
                  <input
                    id="fam-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 7XX XXX XXX"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label htmlFor="fam-diet" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Dietary / Care Notes
                  </label>
                  <input
                    id="fam-diet"
                    type="text"
                    value={dietaryNotes}
                    onChange={(e) => setDietaryNotes(e.target.value)}
                    placeholder="Optional allergies or preferences"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="fam-bday" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Birthday
                  </label>
                  <input
                    id="fam-bday"
                    type="date"
                    value={birthday}
                    onChange={(e) => setBirthday(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="fam-label" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Account Label
                  </label>
                  <input
                    id="fam-label"
                    type="text"
                    value={accountLabel}
                    onChange={(e) => setAccountLabel(e.target.value)}
                    placeholder="e.g. Head of Household"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div className="lg:col-span-2">
              <label htmlFor="fam-temp-pin" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                First Temporary PIN (Admin-Generated)
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="fam-temp-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={initialTempPin}
                  onChange={(e) =>
                    setInitialTempPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setInitialTempPin(generateTemporaryPin())}
                  title="Generate fresh temporary PIN"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 lg:col-span-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={role === 'System Administrator' ? true : isAdmin}
                  disabled={role === 'System Administrator'}
                  onChange={(e) => setIsAdmin(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-teal-900 focus:ring-teal-800"
                />
                <span>
                  {role === 'System Administrator'
                    ? 'System Administrator (minimal account: Name, Role & Email only)'
                    : 'Admin access'}
                </span>
              </label>
            </div>

            <div className="flex items-end justify-end lg:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Registering...' : 'Register Member'}</span>
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/40 p-5 flex items-start gap-3">
          <Lock className="mt-0.5 h-4 w-4 text-amber-800 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm font-semibold text-amber-950 dark:text-amber-100">
              🔐 Admin-Only Member Registration
            </h2>
            <p className="mt-0.5 text-xs text-amber-900 dark:text-amber-200">
              Only the Admin account can add/register new family members, generate temporary PINs,
              send household invitations, edit registered profiles, or amend member rights. Sign in
              with an Admin account to manage directory registrations.
            </p>
          </div>
        </section>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRoleFilter('All')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              roleFilter === 'All'
                ? 'bg-slate-900 dark:bg-teal-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            All Roles
          </button>
          {!isSysAdmin &&
            ROLES.filter((r) => r !== 'System Administrator').map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  roleFilter === r
                    ? 'bg-slate-900 dark:bg-teal-700 text-white'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {ROLE_EMOJI[r]} {r}
              </button>
            ))}
        </div>

        <div className="flex items-center gap-3">
          {feedback && !isCurrentUserAdmin && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{feedback}</span>
          )}
          <div className="relative min-w-[220px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search family directory..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Directory Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filteredMembers.map((member) => {
          const isEditing = editingMemberId === member.id;
          const isSystemAdminAccount = isSystemAdminMember(member);
          const isEditingSysAdmin =
            editRole === 'System Administrator' || isSystemAdminMember(member);
          const phoneValue = member.phone ?? '';
          const telHref = !isSystemAdminAccount ? formatTelHref(phoneValue) : null;
          const smsHref = !isSystemAdminAccount ? formatSmsHref(phoneValue) : null;
          const whatsappHref = !isSystemAdminAccount ? formatWhatsAppHref(phoneValue) : null;

          return (
            <article
              key={member.id}
              className={`rounded-xl border bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 ${
                isEditing
                  ? 'border-teal-800 dark:border-teal-500 ring-1 ring-teal-800 dark:ring-teal-500'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {isEditing ? (
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Edit Registered Member
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingMemberId(null)}
                      aria-label="Cancel editing member"
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* Edit Member Photo (omitted for System Administrator) */}
                    {!isEditingSysAdmin && (
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-2.5">
                      <MemberAvatar
                        member={{
                          ...member,
                          name: composeFullName(editFirstName, editMiddleName, editSurname) || member.name,
                          role: editRole,
                          photoUrl: editPhotoUrl,
                        }}
                        size="md"
                      />
                      <div className="flex-1 min-w-[140px]">
                        <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">Member Photo</p>
                        {editPhotoError && (
                          <p className="text-[11px] text-red-700 dark:text-red-400">{editPhotoError}</p>
                        )}
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-800 dark:hover:border-teal-500">
                        <Camera className="h-3 w-3" aria-hidden="true" />
                        <span>{editPhotoUrl ? 'Change' : 'Upload'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handlePhotoUpload(e, 'edit')}
                          className="hidden"
                        />
                      </label>
                      {editPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => setEditPhotoUrl(undefined)}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    )}

                    <div className="sm:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor={`edit-first-${member.id}`}
                          className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          First Name
                        </label>
                        <input
                          id={`edit-first-${member.id}`}
                          type="text"
                          required
                          value={editFirstName}
                          onChange={(e) => {
                            const nextFirst = e.target.value;
                            setEditFirstName(nextFirst);
                            if (!isEditingSysAdmin) {
                              setEditEmail(
                                generateMemberEmail(nextFirst, editMiddleName, editSurname)
                              );
                            }
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-middle-${member.id}`}
                          className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          Middle Name
                        </label>
                        <input
                          id={`edit-middle-${member.id}`}
                          type="text"
                          value={editMiddleName}
                          onChange={(e) => {
                            const nextMiddle = e.target.value;
                            setEditMiddleName(nextMiddle);
                            if (!isEditingSysAdmin) {
                              setEditEmail(
                                generateMemberEmail(editFirstName, nextMiddle, editSurname)
                              );
                            }
                          }}
                          placeholder="Optional"
                          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-surname-${member.id}`}
                          className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          Surname
                        </label>
                        <input
                          id={`edit-surname-${member.id}`}
                          type="text"
                          value={editSurname}
                          onChange={(e) => {
                            const nextSurname = e.target.value;
                            setEditSurname(nextSurname);
                            if (!isEditingSysAdmin) {
                              setEditEmail(
                                generateMemberEmail(editFirstName, editMiddleName, nextSurname)
                              );
                            }
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`edit-role-${member.id}`}
                        className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                      >
                        Role
                      </label>
                      <select
                        id={`edit-role-${member.id}`}
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value as FamilyMember['role'])}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                      >
                        {ROLES.filter((r) => isEditingSysAdmin || r !== 'System Administrator').map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`edit-email-${member.id}`}
                          className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          Email
                        </label>
                        {!isEditingSysAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditEmail(
                                generateMemberEmail(editFirstName, editMiddleName, editSurname)
                              )
                            }
                            className="text-[10px] font-semibold text-teal-800 dark:text-teal-300 hover:underline"
                          >
                            Auto-format ID
                          </button>
                        )}
                      </div>
                      <input
                        id={`edit-email-${member.id}`}
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                      />
                    </div>

                    {!isEditingSysAdmin && (
                      <>
                        <div>
                          <label
                            htmlFor={`edit-phone-${member.id}`}
                            className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                          >
                            Phone Number
                          </label>
                          <input
                            id={`edit-phone-${member.id}`}
                            type="text"
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            placeholder="+256 7XX XXX XXX"
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-label-${member.id}`}
                            className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                          >
                            Account Label
                          </label>
                          <input
                            id={`edit-label-${member.id}`}
                            type="text"
                            value={editAccountLabel}
                            onChange={(e) => setEditAccountLabel(e.target.value)}
                            placeholder="e.g. Head of Household"
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-bday-${member.id}`}
                            className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                          >
                            Birthday
                          </label>
                          <input
                            id={`edit-bday-${member.id}`}
                            type="date"
                            value={editBirthday}
                            onChange={(e) => setEditBirthday(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`edit-diet-${member.id}`}
                            className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                          >
                            Dietary / Care Notes
                          </label>
                          <input
                            id={`edit-diet-${member.id}`}
                            type="text"
                            value={editDietaryNotes}
                            onChange={(e) => setEditDietaryNotes(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <KeyRound className="h-3 w-3 shrink-0" aria-hidden="true" />
                      Assigned PIN preserved automatically
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingMemberId(null)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-teal-900 dark:bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600"
                      >
                        Save Changes
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <MemberAvatar member={member} size="lg" showOnlineStatus />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                            {ROLE_EMOJI[member.role]} {member.name}
                          </h3>
                          {!isSystemAdminAccount && member.accountLabel && (
                            <span className="text-xs font-semibold text-teal-900 dark:text-teal-400">
                              · {member.accountLabel}
                            </span>
                          )}
                          {member.isAdmin && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              <ShieldCheck className="h-3.5 w-3.5 text-teal-900 dark:text-teal-400" aria-hidden="true" />
                              <span>Admin</span>
                            </span>
                          )}
                        </div>
                        {(() => {
                          const effectivelyOnline = isMemberEffectivelyOnline(member, nowMs);
                          const lastSeenText = formatLastSeenTimestamp(member.lastSeenAt, nowMs);
                          const lastSeenFull = formatFullLastSeenTooltip(member.lastSeenAt);
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${
                                  effectivelyOnline
                                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    effectivelyOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>{effectivelyOnline ? 'Online (Active Now)' : 'Offline'}</span>
                              </span>
                              <span
                                title={lastSeenFull}
                                className="font-mono tabular-nums text-slate-500 dark:text-slate-400"
                              >
                                {effectivelyOnline
                                  ? member.lastSeenAt
                                    ? `Active · ${lastSeenText}`
                                    : 'Active now'
                                  : `Last seen: ${lastSeenText}`}
                              </span>
                            </div>
                          );
                        })()}
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {member.role}
                          {!isSystemAdminAccount && member.birthday ? ` · 🎂 Born ${member.birthday}` : ''}
                        </p>
                        <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {member.mustChangePin ? (
                            <span className="text-amber-800 dark:text-amber-400">⏳ Temp PIN Pending</span>
                          ) : member.pinHash ? (
                            <span className="text-emerald-800 dark:text-emerald-400">🔑 Custom PIN Active</span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">🔒 PIN Not Yet Set</span>
                          )}
                          {' · '}
                          {member.invitationStatus === 'Pending' ? (
                            <span className="text-indigo-800 dark:text-indigo-400">✉️ Login Details Sent</span>
                          ) : member.invitationStatus === 'Accepted' ? (
                            <span className="text-emerald-800 dark:text-emerald-400">✅ Active Member</span>
                          ) : (
                            <span>Awaiting Login Details</span>
                          )}
                          {' · '}
                          {getEffectiveNotificationPrefs(member).enabled ? (
                            <span className="text-teal-800 dark:text-teal-400">🔔 Alerts On</span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">🔕 Alerts Paused</span>
                          )}
                        </p>
                      </div>
                    </div>

                    {!isSysAdmin && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(member)}
                          disabled={!isCurrentUserAdmin}
                          title={
                            isCurrentUserAdmin
                              ? `Edit ${member.name}`
                              : 'Only Admin can edit registered members'
                          }
                          aria-label={`Edit ${member.name}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-teal-800 dark:hover:border-teal-500 hover:text-teal-900 dark:hover:text-teal-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteMember(member.id)}
                          disabled={!isCurrentUserAdmin || members.length <= 1}
                          aria-label={`Remove ${member.name}`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Primary Contact & In-App Call Actions */}
                  <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                    {onStartVideoCall && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200/70 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/30 px-3 py-2">
                        <span className="text-[11px] font-semibold text-teal-900 dark:text-teal-200">
                          In-App Direct Call
                        </span>
                        {member.id === propActiveMember?.id ? (
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            Active Profile
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onStartVideoCall(member, 'audio')}
                              aria-label={`Start in-app audio call with ${member.name}`}
                              className="inline-flex items-center gap-1 rounded-md border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-900 hover:text-white dark:hover:bg-teal-700 transition-colors whitespace-nowrap"
                            >
                              <PhoneCall className="h-3 w-3" aria-hidden="true" />
                              <span>Audio Call</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartVideoCall(member, 'video')}
                              aria-label={`Start in-app video call with ${member.name}`}
                              className="inline-flex items-center gap-1 rounded-md bg-teal-900 dark:bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
                            >
                              <Video className="h-3 w-3" aria-hidden="true" />
                              <span>Video Call</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <p className="flex items-center gap-2 min-w-0">
                      <Mail className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {member.email}
                      </span>
                    </p>

                    {!isSystemAdminAccount && (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Phone className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                            {telHref ? (
                              <a
                                href={telHref}
                                className="font-mono tabular-nums font-semibold text-teal-900 dark:text-teal-400 hover:underline"
                              >
                                {phoneValue}
                              </a>
                            ) : (
                              <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                                {phoneValue || '—'}
                              </span>
                            )}
                          </div>

                          {(telHref || smsHref || whatsappHref) && (
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {telHref && (
                                <a
                                  href={telHref}
                                  aria-label={`Call ${member.name}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-teal-800 dark:hover:border-teal-600 hover:bg-teal-900 dark:hover:bg-teal-700 hover:text-white transition-colors"
                                >
                                  <Phone className="h-3 w-3" aria-hidden="true" />
                                  <span>Phone</span>
                                </a>
                              )}
                              {smsHref && (
                                <a
                                  href={smsHref}
                                  aria-label={`Text ${member.name}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-teal-800 dark:hover:border-teal-600 hover:bg-teal-900 dark:hover:bg-teal-700 hover:text-white transition-colors"
                                >
                                  <MessageSquare className="h-3 w-3" aria-hidden="true" />
                                  <span>Text</span>
                                </a>
                              )}
                              {whatsappHref && (
                                <a
                                  href={whatsappHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Contact ${member.name} via WhatsApp`}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 dark:text-emerald-300 hover:border-emerald-700 hover:bg-emerald-700 hover:text-white transition-colors"
                                >
                                  <MessageCircle className="h-3 w-3" aria-hidden="true" />
                                  <span>Contact via WhatsApp</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>

                        {member.dietaryNotes && (
                          <p className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                            <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                            <span>🍽️ Notes: {member.dietaryNotes}</span>
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {!isSysAdmin && isCurrentUserAdmin && (
                    <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const currentPrefs = getEffectiveNotificationPrefs(member);
                            onUpdateMember(member.id, {
                              notificationPrefs: {
                                ...currentPrefs,
                                enabled: !currentPrefs.enabled,
                              },
                            });
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            getEffectiveNotificationPrefs(member).enabled
                              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          <Bell className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {getEffectiveNotificationPrefs(member).enabled
                              ? 'Alerts Active'
                              : 'Activate Alerts'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIssueTempPin(member)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-teal-800 dark:hover:border-teal-600 hover:bg-teal-900 dark:hover:bg-teal-700 hover:text-white transition-colors"
                        >
                          <KeyRound className="h-3 w-3" aria-hidden="true" />
                          <span>Temp PIN</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrepareCredentialsMessage(member)}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/50 px-2.5 py-1 text-[11px] font-semibold text-indigo-900 dark:text-indigo-300 hover:border-indigo-700 hover:bg-indigo-700 hover:text-white transition-colors"
                        >
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          <span>Credentials Message</span>
                        </button>
                      </div>

                      {cardCredentialPreview?.memberId === member.id && (
                        <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/40 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-indigo-950 dark:text-indigo-200">
                              🔑 Copy &amp; Paste Credentials for {cardCredentialPreview.memberName}
                              {cardCredentialPreview.tempPin
                                ? ` (Temp PIN: ${cardCredentialPreview.tempPin})`
                                : ''}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(
                                      cardCredentialPreview.message
                                    );
                                    setCopiedCardMessageId(member.id);
                                    window.setTimeout(() => setCopiedCardMessageId(null), 2200);
                                  } catch {
                                    // Clipboard unavailable
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded bg-indigo-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-800 transition-colors"
                              >
                                {copiedCardMessageId === member.id ? (
                                  <>
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                    <span>Copy Message</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setCardCredentialPreview(null)}
                                aria-label="Close credentials message"
                                className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          <textarea
                            readOnly
                            rows={6}
                            value={cardCredentialPreview.message}
                            aria-label={`Copyable login credentials for ${member.name}`}
                            onFocus={(e) => e.currentTarget.select()}
                            className="w-full rounded border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 focus:border-indigo-700 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>

      {/* Member Rights Panel (Household Admin & Members only; hidden from System Administrator) */}
      {!isSysAdmin && (
      <section
        aria-label="Member Rights Panel"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isCurrentUserAdmin
                  ? isEditingRights
                    ? 'Editing Member Rights · Adjust checkboxes or presets, then click Save'
                    : 'Admin Rights Controls · Click Edit to amend household Member Rights'
                  : 'Read-Only Member Rights Matrix · Only Admin can amend member rights'}
              </p>
              <h2 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                🛡️ Member Rights
              </h2>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {rightsFeedback && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{rightsFeedback}</span>
            )}
            {isCurrentUserAdmin && !isEditingRights && (
              <button
                type="button"
                onClick={handleStartEditRights}
                aria-label="Edit member rights"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-800 hover:text-teal-900 dark:hover:border-teal-500 dark:hover:text-teal-300 transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
            {isCurrentUserAdmin && isEditingRights && (
              <>
                <button
                  type="button"
                  onClick={handleSaveRights}
                  aria-label="Save member rights"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelEditRights}
                  aria-label="Cancel editing member rights"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </>
            )}
            {isCurrentUserAdmin && !isFirebaseConnected && onConnectFirebaseCloudSync && (
              <button
                type="button"
                disabled={cloudConnecting}
                onClick={() => void handleConnectCloudSync()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${cloudConnecting ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{cloudConnecting ? 'Connecting Firestore...' : 'Sync Member Rights to Firestore'}</span>
              </button>
            )}
            {isCurrentUserAdmin && isFirebaseConnected && onDisconnectFirebaseCloudSync && (
              <button
                type="button"
                onClick={() => void onDisconnectFirebaseCloudSync()}
                title={firebaseUserEmail ? `Signed in as ${firebaseUserEmail}` : 'Firestore connected'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Firestore Synced{firebaseUserEmail ? ` (${firebaseUserEmail})` : ''}</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                <th className="py-3 pl-3 pr-4 font-semibold">Member</th>
                {RIGHT_DEFINITIONS.map((def) => (
                  <th
                    key={def.key}
                    title={def.description}
                    className="py-3 px-2.5 text-center font-semibold whitespace-nowrap"
                  >
                    {def.label}
                  </th>
                ))}
                <th className="py-3 px-2.5 text-center font-semibold whitespace-nowrap">
                  Admin Access
                </th>
                {isCurrentUserAdmin && isEditingRights && (
                  <th className="py-3 pl-3 pr-3 text-right font-semibold whitespace-nowrap">
                    Amend Presets
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {members.map((member) => {
                const rights = isEditingRights
                  ? draftRightsByMemberId[member.id] ?? getBaseRightsForMember(member)
                  : getBaseRightsForMember(member);
                const displayedIsAdmin = isEditingRights
                  ? Boolean(draftAdminByMemberId[member.id] ?? member.isAdmin)
                  : Boolean(member.isAdmin);
                const isActiveAdminSelf = member.id === activeMember?.id && Boolean(member.isAdmin);
                return (
                  <tr key={member.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pl-3 pr-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <MemberAvatar member={member} size="sm" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {ROLE_EMOJI[member.role]} {member.name}
                            {member.accountLabel ? ` (${member.accountLabel})` : ''}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{member.role}</p>
                        </div>
                      </div>
                    </td>

                    {RIGHT_DEFINITIONS.map((def) => {
                      const enabled = Boolean(rights[def.key]);
                      return (
                        <td key={def.key} className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={!isCurrentUserAdmin || !isEditingRights}
                            title={
                              !isCurrentUserAdmin
                                ? 'Only Admin can amend member rights'
                                : !isEditingRights
                                ? 'Click Edit to modify member rights'
                                : def.description
                            }
                            onChange={() => handleToggleRight(member, def.key)}
                            aria-label={`${def.label} right for ${member.name}`}
                            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-teal-900 focus:ring-teal-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          />
                        </td>
                      );
                    })}

                    <td className="py-3 px-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={displayedIsAdmin}
                        disabled={
                          !isCurrentUserAdmin ||
                          !isEditingRights ||
                          isActiveAdminSelf ||
                          isSystemAdminMember(member)
                        }
                        title={
                          isActiveAdminSelf || isSystemAdminMember(member)
                            ? 'System Administrator and active Admin keep Admin access'
                            : !isEditingRights
                            ? 'Click Edit to modify Admin access'
                            : `Toggle Admin access for ${member.name}`
                        }
                        onChange={() => {
                          if (
                            !isCurrentUserAdmin ||
                            !isEditingRights ||
                            isActiveAdminSelf ||
                            isSystemAdminMember(member)
                          ) {
                            return;
                          }
                          setDraftAdminByMemberId((prev) => ({
                            ...prev,
                            [member.id]: !displayedIsAdmin,
                          }));
                        }}
                        aria-label={`Admin access for ${member.name}`}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-teal-900 focus:ring-teal-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      />
                    </td>

                    {isCurrentUserAdmin && isEditingRights && (
                      <td className="py-3 pl-3 pr-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleGrantAllRights(member)}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-teal-800 dark:hover:border-teal-500 hover:text-teal-900 dark:hover:text-teal-300"
                        >
                          Grant All
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetRoleRights(member)}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          Default
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </div>
  );
}
