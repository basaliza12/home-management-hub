import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  FlaskConical,
  KeyRound,
  Lock,
  MapPin,
  Pencil,
  PhoneCall,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sliders,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  AuditLogEntry,
  ColorMode,
  CurrencyCode,
  FamilyMember,
  HouseholdWorkspace,
  HubPreferences,
} from '../types/hub';
import { composeFullName, getDefaultMemberRights, isDadMember } from '../data/householdCatalog';
import {
  formatMemberCredentialsMessage,
  formatWhatsAppHref,
  generateMemberEmail,
  generateTemporaryPin,
  getAppBaseUrl,
  isHouseholdAdminMember,
  isLegacySeededAdmin,
  isSystemAdminMember,
  isValidPinFormat,
} from '../utils/auth';
import { getHouseholdAssignedAdmin } from '../utils/households';
import {
  formatFullLastSeenTooltip,
  formatLastSeenTimestamp,
  isMemberEffectivelyOnline,
} from '../utils/presence';
import { downloadTextFile, escapeCsvCell, formatMoney, toLocalDateKey } from '../utils/storage';
import { MemberAvatar } from './MemberAvatar';

interface AdminDashboardProps {
  activeMember: FamilyMember;
  members: FamilyMember[];
  preferences: HubPreferences;
  auditLogs: AuditLogEntry[];
  colorMode: ColorMode;
  householdCount?: number;
  households?: Record<string, HouseholdWorkspace>;
  activeHouseholdId?: string;
  isTestEnvironment?: boolean;
  onToggleTestEnvironment?: (enabled: boolean) => void;
  onSelectHousehold?: (householdId: string) => void;
  onUpdateHousehold?: (
    householdId: string,
    patch: {
      householdName?: string;
      currency?: CurrencyCode;
      residenceAddress?: string;
      residenceNotes?: string;
    }
  ) => void;
  onDeleteHousehold?: (householdId: string) => void;
  onAssignHouseholdAdmin?: (
    householdId: string,
    adminInput: {
      name: string;
      email: string;
      accountLabel?: string;
      pin?: string;
      isTemporary?: boolean;
    }
  ) => Promise<void>;
  onDeleteHouseholdAdmin?: (householdId: string, adminMemberId: string) => void;
  onIssueHouseholdAdminCredentials?: (
    householdId: string,
    customPin?: string
  ) => Promise<{
    tempPin: string;
    appUrl: string;
    householdName: string;
    adminName: string;
    adminEmail: string;
    adminUsername?: string;
  }>;
  onUpdateMember: (member: FamilyMember) => void;
  onAddMember: (
    memberData: Omit<FamilyMember, 'id' | 'createdAt'>,
    options?: { tempPin?: string }
  ) => void | Promise<unknown>;
  onDeleteMember: (memberId: string) => void;
  onUpdatePreferences: (prefs: Partial<HubPreferences>) => void;
  onAddAuditLog: (entry: Omit<AuditLogEntry, 'id' | 'timestamp'>) => void;
  onClearAuditLogs?: () => void;
  onSetMemberPin: (
    memberId: string,
    pin: string,
    options?: { isTemporary?: boolean; markInviteAccepted?: boolean }
  ) => Promise<void>;
  onPublishCleanProductionState?: () => void;
  onRegisterHousehold?: (input: {
    householdName: string;
    adminName: string;
    adminEmail: string;
    adminUsername?: string;
    currency: CurrencyCode;
    pin: string;
    residenceAddress?: string;
    residenceNotes?: string;
    mustChangePin?: boolean;
  }) => Promise<{ householdId: string; adminMember: FamilyMember; tempPin?: string }>;
  onStartVideoCall?: (member: FamilyMember, mode?: 'audio' | 'video') => void;
}

type AdminSection = 'users' | 'audit' | 'config';

const ROLE_OPTIONS: FamilyMember['role'][] = [
  'System Administrator',
  'Head of Household',
  'Parent',
  'Child',
  'Relative',
  'Household Staff',
];

export function AdminDashboard({
  activeMember,
  members,
  preferences,
  auditLogs,
  householdCount = 1,
  households,
  activeHouseholdId,
  isTestEnvironment = false,
  onToggleTestEnvironment,
  onSelectHousehold,
  onUpdateHousehold,
  onDeleteHousehold,
  onAssignHouseholdAdmin,
  onDeleteHouseholdAdmin,
  onIssueHouseholdAdminCredentials,
  onUpdateMember,
  onAddMember,
  onDeleteMember,
  onUpdatePreferences,
  onAddAuditLog,
  onSetMemberPin,
  onPublishCleanProductionState,
  onRegisterHousehold,
  onStartVideoCall,
}: AdminDashboardProps) {
  const [activeSection, setActiveSection] = useState<AdminSection>('users');

  // User Management State
  const [searchMember, setSearchMember] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isNewHouseholdModalOpen, setIsNewHouseholdModalOpen] = useState(false);
  const [newHhName, setNewHhName] = useState('');
  const [newHhCurrency, setNewHhCurrency] = useState<CurrencyCode>('UGX');
  const [newHhAdminName, setNewHhAdminName] = useState('');
  const [newHhAdminEmail, setNewHhAdminEmail] = useState('');
  const [newHhAdminUsername, setNewHhAdminUsername] = useState('');
  const [newHhPin, setNewHhPin] = useState('');
  const [newHhResidenceAddress, setNewHhResidenceAddress] = useState('');
  const [newHhResidenceNotes, setNewHhResidenceNotes] = useState('');
  const [newHhBusy, setNewHhBusy] = useState(false);

  // Edit / Delete Household State (System Admin)
  const [editHouseholdId, setEditHouseholdId] = useState<string | null>(null);
  const [editHhName, setEditHhName] = useState('');
  const [editHhCurrency, setEditHhCurrency] = useState<CurrencyCode>('UGX');
  const [editHhResidenceAddress, setEditHhResidenceAddress] = useState('');
  const [editHhResidenceNotes, setEditHhResidenceNotes] = useState('');
  const [confirmDeleteHouseholdId, setConfirmDeleteHouseholdId] = useState<string | null>(null);
  const [confirmDeleteHhAdminTarget, setConfirmDeleteHhAdminTarget] = useState<{
    householdId: string;
    adminId: string;
  } | null>(null);

  // First-time Household Admin Credentials Modal & Copyable Banner
  const [issueCredsModal, setIssueCredsModal] = useState<{
    householdId: string;
    householdName: string;
    adminName: string;
    adminEmail: string;
  } | null>(null);
  const [issueCredsCustomPin, setIssueCredsCustomPin] = useState('');
  const [issueCredsBusy, setIssueCredsBusy] = useState(false);
  const [issuedHhCredsBanner, setIssuedHhCredsBanner] = useState<{
    householdName: string;
    adminName: string;
    adminEmail: string;
    adminUsername?: string;
    tempPin: string;
    appUrl: string;
  } | null>(null);
  const [copiedHhCreds, setCopiedHhCreds] = useState(false);

  // Assign Household Admin State
  const [isAssignAdminModalOpen, setIsAssignAdminModalOpen] = useState(false);
  const [assignTargetHouseholdId, setAssignTargetHouseholdId] = useState<string | null>(null);
  const [assignTargetHouseholdName, setAssignTargetHouseholdName] = useState('');
  const [assignTargetAdminName, setAssignTargetAdminName] = useState('');
  const [assignTargetAdminEmail, setAssignTargetAdminEmail] = useState('');
  const [assignTargetAdminUsername, setAssignTargetAdminUsername] = useState('');
  const [assignTargetAdminPin, setAssignTargetAdminPin] = useState('');
  const [assignAdminBusy, setAssignAdminBusy] = useState(false);

  const [tempPinModalMember, setTempPinModalMember] = useState<FamilyMember | null>(null);
  const [generatedTempPin, setGeneratedTempPin] = useState('12345');
  const [copiedMemberId, setCopiedMemberId] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [confirmCleanProduction, setConfirmCleanProduction] = useState(false);

  // New Member Form State
  const [newFirstName, setNewFirstName] = useState('');
  const [newMiddleName, setNewMiddleName] = useState('');
  const [newSurname, setNewSurname] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+256 ');
  const [newRole, setNewRole] = useState<FamilyMember['role']>('Parent');
  const [newAccountLabel, setNewAccountLabel] = useState('');
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [newDietary, setNewDietary] = useState('');

  // Audit Logs State
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<string>('all');
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<string>('all');
  const [isAddAuditNoteOpen, setIsAddAuditNoteOpen] = useState(false);
  const [customNoteText, setCustomNoteText] = useState('');
  const [customNoteCategory, setCustomNoteCategory] = useState<AuditLogEntry['category']>('Security');

  // Config State
  const [cfgHouseholdName, setCfgHouseholdName] = useState(preferences.householdName || 'Home Management Hub');
  const [cfgCurrency, setCfgCurrency] = useState<CurrencyCode>(preferences.currency || 'UGX');
  const [cfgSpendingCap, setCfgSpendingCap] = useState(String(preferences.monthlySpendingCap || 2500000));
  const [cfgAutoSignoutMinutes, setCfgAutoSignoutMinutes] = useState(
    preferences.autoSignoutMinutes !== undefined ? preferences.autoSignoutMinutes : 5
  );
  const [cfgStrictEmailBlocked, setCfgStrictEmailBlocked] = useState(
    preferences.strictExternalEmailBlocked !== undefined ? preferences.strictExternalEmailBlocked : true
  );
  const [cfgRequireMealValidation, setCfgRequireMealValidation] = useState(
    preferences.requireMealValidation !== undefined ? preferences.requireMealValidation : false
  );
  const [cfgAutoGenerateRecurringBills, setCfgAutoGenerateRecurringBills] = useState(
    preferences.autoGenerateRecurringBills !== undefined ? preferences.autoGenerateRecurringBills : true
  );
  const [cfgAlertThreshold, setCfgAlertThreshold] = useState(
    String(preferences.defaultInventoryAlertThreshold ?? 2)
  );

  const showFeedback = (msg: string) => {
    setActionErrorMsg(null);
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(null), 4000);
  };

  const showError = (msg: string) => {
    setActionSuccessMsg(null);
    setActionErrorMsg(msg);
    setTimeout(() => setActionErrorMsg(null), 5000);
  };

  const isSysAdmin = isSystemAdminMember(activeMember);
  const isHhAdmin = isHouseholdAdminMember(activeMember);

  // Filtered Members:
  // System administrator can ONLY see household and its assigned admin!
  // All other household members are strictly hidden from the System Administrator.
  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      if (isSysAdmin && (!m.isAdmin || isSystemAdminMember(m))) {
        return false;
      }
      const matchRole = roleFilter === 'all' || m.role === roleFilter;
      const term = searchMember.trim().toLowerCase();
      const matchSearch =
        !term ||
        m.name.toLowerCase().includes(term) ||
        m.email.toLowerCase().includes(term) ||
        (m.phone ?? '').toLowerCase().includes(term) ||
        (m.accountLabel && m.accountLabel.toLowerCase().includes(term));
      return matchRole && matchSearch;
    });
  }, [members, searchMember, roleFilter, isSysAdmin]);

  const handleOpenAssignAdminModal = (hhId: string, currentAdmin?: FamilyMember) => {
    const ws = households ? households[hhId] : undefined;
    setAssignTargetHouseholdId(hhId);
    setAssignTargetHouseholdName(ws?.state.preferences.householdName || 'Household Workspace');
    setAssignTargetAdminName(currentAdmin?.name || '');
    setAssignTargetAdminEmail(currentAdmin?.email || '');
    setAssignTargetAdminUsername(currentAdmin?.accountLabel || '');
    setAssignTargetAdminPin('');
    setIsAssignAdminModalOpen(true);
  };

  const handleAssignAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAssignHouseholdAdmin || !assignTargetHouseholdId) return;
    if (!assignTargetAdminName.trim() || !assignTargetAdminEmail.trim()) {
      showError('Administrator name and email are required.');
      return;
    }
    if (assignTargetAdminPin && !isValidPinFormat(assignTargetAdminPin)) {
      showError('Admin PIN must be 4 to 6 numeric digits.');
      return;
    }
    setAssignAdminBusy(true);
    try {
      await onAssignHouseholdAdmin(assignTargetHouseholdId, {
        name: assignTargetAdminName.trim(),
        email: assignTargetAdminEmail.trim().toLowerCase(),
        accountLabel: assignTargetAdminUsername.trim() || undefined,
        pin: assignTargetAdminPin.trim() || undefined,
        isTemporary: true,
      });
      if (assignTargetAdminPin.trim()) {
        setIssuedHhCredsBanner({
          householdName: assignTargetHouseholdName,
          adminName: assignTargetAdminName.trim(),
          adminEmail: assignTargetAdminEmail.trim().toLowerCase(),
          adminUsername: assignTargetAdminUsername.trim() || undefined,
          tempPin: assignTargetAdminPin.trim(),
          appUrl: getAppBaseUrl(),
        });
      }
      showFeedback(`Successfully updated assigned Household Admin for "${assignTargetHouseholdName}".`);
      setIsAssignAdminModalOpen(false);
    } catch (err: any) {
      showError(err?.message ?? 'Unable to assign Household Admin.');
    } finally {
      setAssignAdminBusy(false);
    }
  };

  const handleOpenEditHouseholdModal = (ws: HouseholdWorkspace) => {
    setEditHouseholdId(ws.householdId);
    setEditHhName(ws.state.preferences.householdName || '');
    setEditHhCurrency(ws.state.preferences.currency || 'UGX');
    setEditHhResidenceAddress(ws.state.preferences.residenceAddress || '');
    setEditHhResidenceNotes(ws.state.preferences.residenceNotes || '');
  };

  const handleSaveHouseholdEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateHousehold || !editHouseholdId) return;
    if (!editHhName.trim()) {
      showError('Household name cannot be empty.');
      return;
    }
    onUpdateHousehold(editHouseholdId, {
      householdName: editHhName.trim(),
      currency: editHhCurrency,
      residenceAddress: editHhResidenceAddress.trim(),
      residenceNotes: editHhResidenceNotes.trim(),
    });
    showFeedback(`Updated household "${editHhName.trim()}".`);
    setEditHouseholdId(null);
  };

  const handleIssueFirstTimeCredsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onIssueHouseholdAdminCredentials || !issueCredsModal) return;
    if (issueCredsCustomPin.trim() && !isValidPinFormat(issueCredsCustomPin.trim())) {
      showError('Custom PIN must be 4 to 6 numeric digits.');
      return;
    }
    setIssueCredsBusy(true);
    try {
      const issued = await onIssueHouseholdAdminCredentials(
        issueCredsModal.householdId,
        issueCredsCustomPin.trim() || undefined
      );
      setIssuedHhCredsBanner(issued);
      setCopiedHhCreds(false);
      showFeedback(
        `Issued first-time login credentials for ${issued.adminName} (${issued.householdName}).`
      );
      setIssueCredsModal(null);
      setIssueCredsCustomPin('');
    } catch (err: any) {
      showError(err?.message ?? 'Unable to issue first-time credentials.');
    } finally {
      setIssueCredsBusy(false);
    }
  };

  // Scoped Audit Logs: System Administrator only sees household-provisioning & system/config logs (no private member details)
  const scopedAuditLogs = useMemo(() => {
    const list = auditLogs || [];
    if (!isSysAdmin) return list;
    return list.filter(
      (log) =>
        log.category === 'System' ||
        log.category === 'Configuration' ||
        log.eventType === 'HOUSEHOLD_REGISTERED' ||
        log.eventType === 'HOUSEHOLD_ADMIN_ASSIGNED' ||
        log.eventType === 'SYSTEM_CONFIG_UPDATED' ||
        log.eventType === 'ADMIN_MANUAL_NOTE' ||
        log.eventType === 'PRODUCTION_DATABASE_CLEANED'
    );
  }, [auditLogs, isSysAdmin]);

  // Filtered Audit Logs
  const filteredAuditLogs = useMemo(() => {
    return scopedAuditLogs.filter((log) => {
      const matchCat = auditCategoryFilter === 'all' || log.category === auditCategoryFilter;
      const matchSev = auditSeverityFilter === 'all' || log.severity === auditSeverityFilter;
      const term = auditSearch.trim().toLowerCase();
      const matchTerm =
        !term ||
        log.eventType.toLowerCase().includes(term) ||
        log.description.toLowerCase().includes(term) ||
        log.actorName.toLowerCase().includes(term) ||
        (log.target && log.target.toLowerCase().includes(term));
      return matchCat && matchSev && matchTerm;
    });
  }, [scopedAuditLogs, auditSearch, auditCategoryFilter, auditSeverityFilter]);

  // Handle Issue / Reset Temporary PIN
  const handleOpenTempPinModal = (member: FamilyMember) => {
    setTempPinModalMember(member);
    setGeneratedTempPin('12345');
  };

  const handleApplyTempPin = async () => {
    if (!tempPinModalMember) return;
    if (!/^\d{4,6}$/.test(generatedTempPin.trim())) {
      showError('Please enter a 4 to 6 digit numeric PIN.');
      return;
    }

    await onSetMemberPin(tempPinModalMember.id, generatedTempPin.trim(), {
      isTemporary: true,
    });

    onAddAuditLog({
      eventType: 'PASSWORD_RESET',
      category: 'Security',
      actorName: activeMember.name || 'System Administrator',
      actorId: activeMember.id,
      target: tempPinModalMember.name,
      description: `Issued temporary default PIN (${generatedTempPin.trim()}) for ${tempPinModalMember.name}. Password change required on next login.`,
      severity: 'security',
    });

    // Auto copy credentials to clipboard
    const msg = formatMemberCredentialsMessage(tempPinModalMember, {
      householdName: preferences.householdName || 'Home Management Hub',
      tempPin: generatedTempPin.trim(),
      adminName: activeMember.name,
    });
    navigator.clipboard?.writeText(msg).catch(() => {});

    showFeedback(`Temporary PIN issued and login credentials copied for ${tempPinModalMember.name}!`);
    setTempPinModalMember(null);
  };

  // Handle Copy Member Login Credentials
  const handleCopyCredentials = (member: FamilyMember) => {
    const isDefaultAdmin = isSystemAdminMember(member);

    const tempPinHint = member.mustChangePin
      ? '12345'
      : !member.pinHash && isDefaultAdmin
      ? '12345'
      : undefined;

    const msg = formatMemberCredentialsMessage(member, {
      householdName: preferences.householdName || 'Home Management Hub',
      tempPin: tempPinHint,
      adminName: activeMember.name,
    });

    navigator.clipboard?.writeText(msg).then(() => {
      setCopiedMemberId(member.id);
      showFeedback(`Login credentials for ${member.name} copied to clipboard!`);
      setTimeout(() => setCopiedMemberId(null), 2500);
    });
  };

  // Handle Bulk Copy Credentials
  const handleBulkCopyCredentials = () => {
    const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://homemanagement-hub.com';
    const header = [
      `🛡️ ${preferences.householdName || 'Home Management Hub'} — Member Login Directory`,
      `Prepared by System Administrator: ${activeMember.name}`,
      `App URL: ${appUrl}`,
      '--------------------------------------------------',
    ];

    const lines = members.map((m, idx) => {
      const isSysAdmin = isSystemAdminMember(m);
      const creds = isSysAdmin
        ? `Admin ID: ${m.email}${m.accountLabel ? ` (Username: ${m.accountLabel})` : ''} | PIN: ${m.mustChangePin || !m.pinHash ? 'Temp PIN (12345)' : 'Personal PIN set'}`
        : `Login ID: ${m.email || m.phone || m.name} | PIN: ${m.mustChangePin ? 'Temp PIN (12345)' : m.pinHash ? 'Personal PIN set' : 'Ask Admin'}`;
      return `${idx + 1}. ${m.name} (${m.role}${m.accountLabel ? ` · ${m.accountLabel}` : ''})\n   ${creds}`;
    });

    const fullText = [...header, ...lines].join('\n\n');
    navigator.clipboard?.writeText(fullText).then(() => {
      showFeedback('All member login credentials copied to clipboard!');
    });
  };

  // Handle Add Member Submit
  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isSysAdminRole = newRole === 'System Administrator';
    if (!newFirstName.trim()) {
      showError(isSysAdminRole ? 'Administrator name is required.' : 'First name is required.');
      return;
    }
    if (isSysAdminRole && !newEmail.trim()) {
      showError('Email / login username is required for System Administrator accounts.');
      return;
    }

    const fullName = isSysAdminRole
      ? newFirstName.trim()
      : composeFullName(newFirstName, newMiddleName, newSurname);
    const effectiveAdmin = isSysAdminRole || newIsAdmin;
    const defaultRights = getDefaultMemberRights(newRole, effectiveAdmin, false);
    const resolvedEmail = isSysAdminRole
      ? newEmail.trim()
      : newEmail.trim() || generateMemberEmail(newFirstName, newMiddleName, newSurname) || '—';

    try {
      await onAddMember(
        isSysAdminRole
          ? {
              name: fullName,
              email: resolvedEmail,
              accountLabel: newAccountLabel.trim() || undefined,
              role: 'System Administrator',
              isAdmin: true,
              rights: defaultRights,
              mustChangePin: true,
              invitationStatus: 'Pending',
            }
          : {
              name: fullName,
              firstName: newFirstName.trim(),
              middleName: newMiddleName.trim() || undefined,
              surname: newSurname.trim() || undefined,
              email: resolvedEmail,
              phone: newPhone.trim() || undefined,
              role: newRole,
              accountLabel: newAccountLabel.trim() || undefined,
              dietaryNotes: newDietary.trim() || undefined,
              isAdmin: effectiveAdmin,
              rights: defaultRights,
              mustChangePin: true,
              invitationStatus: 'Pending',
            },
        { tempPin: '12345' }
      );
    } catch (err: any) {
      showError(err?.message ?? 'Unable to register account.');
      return;
    }

    onAddAuditLog({
      eventType: 'MEMBER_REGISTERED',
      category: 'User Management',
      actorName: activeMember.name || 'System Administrator',
      actorId: activeMember.id,
      target: fullName,
      description: `Registered new ${isSysAdminRole ? 'System Administrator' : 'member'} ${fullName} (${newRole}) with initial rights.`,
      severity: isSysAdminRole ? 'security' : 'info',
    });

    showFeedback(`Added ${isSysAdminRole ? 'System Administrator' : 'member'} ${fullName}!`);
    setIsAddModalOpen(false);
    setNewFirstName('');
    setNewMiddleName('');
    setNewSurname('');
    setNewEmail('');
    setNewPhone('+256 ');
    setNewRole('Parent');
    setNewIsAdmin(false);
    setNewAccountLabel('');
    setNewDietary('');
  };

  const handleCreateAnotherHouseholdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRegisterHousehold) return;
    if (!newHhName.trim() || !newHhAdminName.trim() || !newHhAdminEmail.trim()) {
      showError('Household name, Administrator name, and email are required.');
      return;
    }
    if (newHhPin.trim() && !isValidPinFormat(newHhPin.trim())) {
      showError('Admin PIN must be 4 to 6 numeric digits.');
      return;
    }
    setNewHhBusy(true);
    try {
      const createdName = newHhName.trim();
      const pinToUse = newHhPin.trim() || generateTemporaryPin();
      const res = await onRegisterHousehold({
        householdName: createdName,
        adminName: newHhAdminName.trim(),
        adminEmail: newHhAdminEmail.trim().toLowerCase(),
        adminUsername: newHhAdminUsername.trim() || undefined,
        currency: newHhCurrency,
        pin: pinToUse,
        residenceAddress: newHhResidenceAddress.trim() || undefined,
        residenceNotes: newHhResidenceNotes.trim() || undefined,
        mustChangePin: true,
      });
      setIssuedHhCredsBanner({
        householdName: createdName,
        adminName: res.adminMember.name,
        adminEmail: res.adminMember.email,
        adminUsername: res.adminMember.accountLabel,
        tempPin: res.tempPin || pinToUse,
        appUrl: getAppBaseUrl(),
      });
      setCopiedHhCreds(false);
      showFeedback(
        `Created clean household "${createdName}" with first-time credentials for Admin ${res.adminMember.email}.`
      );
      setIsNewHouseholdModalOpen(false);
      setNewHhName('');
      setNewHhAdminName('');
      setNewHhAdminEmail('');
      setNewHhAdminUsername('');
      setNewHhPin('');
      setNewHhResidenceAddress('');
      setNewHhResidenceNotes('');
    } catch (err: any) {
      showError(err?.message ?? 'Unable to create household workspace.');
    } finally {
      setNewHhBusy(false);
    }
  };

  // Handle Save System Config
  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const capNum = parseFloat(cfgSpendingCap) || 2500000;
    const thresholdNum = parseInt(cfgAlertThreshold, 10) || 2;

    onUpdatePreferences({
      householdName: cfgHouseholdName.trim() || 'Home Management Hub',
      currency: cfgCurrency as any,
      monthlySpendingCap: capNum,
      autoSignoutMinutes: cfgAutoSignoutMinutes,
      strictExternalEmailBlocked: cfgStrictEmailBlocked,
      requireMealValidation: cfgRequireMealValidation,
      autoGenerateRecurringBills: cfgAutoGenerateRecurringBills,
      defaultInventoryAlertThreshold: thresholdNum,
    });

    onAddAuditLog({
      eventType: 'SYSTEM_CONFIG_UPDATED',
      category: 'Configuration',
      actorName: activeMember.name || 'System Administrator',
      actorId: activeMember.id,
      target: 'HubPreferences',
      description: `Updated system-wide configuration: Household Name "${cfgHouseholdName}", Inactivity Timeout ${cfgAutoSignoutMinutes}m, Strict Email Filter ${cfgStrictEmailBlocked ? 'ON' : 'OFF'}.`,
      severity: 'info',
    });

    showFeedback('System configurations successfully saved!');
  };

  // Export Audit Logs as CSV
  const handleExportAuditCsv = () => {
    const headers = ['ID', 'Timestamp', 'EventType', 'Category', 'Severity', 'Actor', 'Target', 'Description'];
    const rows = filteredAuditLogs.map((log) => [
      escapeCsvCell(log.id),
      escapeCsvCell(log.timestamp),
      escapeCsvCell(log.eventType),
      escapeCsvCell(log.category),
      escapeCsvCell(log.severity),
      escapeCsvCell(log.actorName),
      escapeCsvCell(log.target || '—'),
      escapeCsvCell(log.description),
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadTextFile(`audit-log-${toLocalDateKey()}.csv`, csvContent, 'text/csv');
  };

  // Export Audit Logs as JSON
  const handleExportAuditJson = () => {
    const jsonStr = JSON.stringify(filteredAuditLogs, null, 2);
    downloadTextFile(
      `audit-log-${toLocalDateKey()}.json`,
      jsonStr,
      'application/json'
    );
  };

  // Add Manual Audit Note
  const handleAddManualAuditNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customNoteText.trim()) return;

    onAddAuditLog({
      eventType: 'ADMIN_MANUAL_NOTE',
      category: customNoteCategory,
      actorName: activeMember.name || 'System Administrator',
      actorId: activeMember.id,
      target: 'System Audit Record',
      description: customNoteText.trim(),
      severity: 'info',
    });

    showFeedback('Manual audit note recorded.');
    setCustomNoteText('');
    setIsAddAuditNoteOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Hero */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 p-6 text-white shadow-xl dark:border dark:border-slate-800">
        <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/20 text-teal-400 ring-1 ring-teal-400/30">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-teal-300">
                Unified Governance Console
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-white md:text-3xl">
              {isSysAdmin ? 'System Administrator Dashboard' : 'Household Admin Dashboard'}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">
              {isSysAdmin
                ? 'Provision household workspaces and assign each household’s dedicated Household Admin. Other household members remain private to their Household Admin.'
                : 'Manage household member credentials, inspect real-time audit logs, and configure household security policies.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isSysAdmin && onToggleTestEnvironment && (
              <button
                type="button"
                onClick={() => onToggleTestEnvironment(!isTestEnvironment)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold ring-1 transition ${
                  isTestEnvironment
                    ? 'bg-amber-400/20 text-amber-200 ring-amber-400/50 hover:bg-amber-400/30'
                    : 'bg-white/10 text-slate-200 ring-white/20 hover:bg-white/15'
                }`}
                title="Toggle Test Environment mode for safe sandbox testing"
              >
                <FlaskConical className="h-4 w-4 shrink-0" />
                <span>
                  Test Environment: {isTestEnvironment ? 'ON (Sandbox Mode)' : 'OFF (Live · All Tabs)'}
                </span>
              </button>
            )}
            <div className="rounded-xl bg-white/10 px-4 py-2.5 backdrop-blur-xs ring-1 ring-white/15">
              <div className="text-[11px] font-medium text-slate-300">
                {isSysAdmin ? 'System Admin Account' : 'Household Admin Account'}
              </div>
              <div className="font-mono text-xs font-bold text-teal-200">
                {activeMember.email || 'admin@homemanagementhub.local'}
                {isSysAdmin && (activeMember.accountLabel || 'sysadmin')
                  ? ` · @${activeMember.accountLabel || 'sysadmin'}`
                  : ''}
              </div>
            </div>
            {isSysAdmin ? (
              onRegisterHousehold && (
                <button
                  type="button"
                  onClick={() => setIsNewHouseholdModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
                >
                  <Plus className="h-4 w-4" />
                  Add Household &amp; Assign Admin
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handleBulkCopyCredentials}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
              >
                <Copy className="h-4 w-4" />
                Copy Member Credentials Roster
              </button>
            )}
          </div>
        </div>

        {/* Quick KPI Cards Bar */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-white/5 p-3.5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              {isSysAdmin ? (
                <Building2 className="h-4 w-4 text-teal-400" />
              ) : (
                <Users className="h-4 w-4 text-teal-400" />
              )}
              {isSysAdmin ? 'Total Households' : 'Household Members'}
            </div>
            <div className="mt-1.5 text-xl font-bold text-white tabular-nums">
              {isSysAdmin ? Object.keys(households ?? {}).length || householdCount : members.length}
            </div>
            <div className="text-[11px] text-teal-300">
              {isSysAdmin
                ? `${Object.values(households ?? {}).filter((ws) => Boolean(getHouseholdAssignedAdmin(ws))).length} Assigned Household Admins`
                : `${members.filter((m) => m.isAdmin).length} Admin · ${members.filter((m) => !isSystemAdminMember(m)).length} Household Members`}
            </div>
          </div>

          <div className="rounded-xl bg-white/5 p-3.5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Lock className="h-4 w-4 text-emerald-400" />
              Security Posture
            </div>
            <div className="mt-1.5 text-xl font-bold text-emerald-300">Enforced</div>
            <div className="text-[11px] text-slate-300">
              {preferences.autoSignoutMinutes === 0
                ? 'Auto-lock disabled'
                : `${preferences.autoSignoutMinutes ?? 5}-min timeout`}{' '}
              · {householdCount} Workspace{householdCount === 1 ? '' : 's'}
            </div>
          </div>

          <div className="rounded-xl bg-white/5 p-3.5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <FileText className="h-4 w-4 text-sky-400" />
              Audit Log Events
            </div>
            <div className="mt-1.5 text-xl font-bold text-white tabular-nums">
              {scopedAuditLogs.length}
            </div>
            <div className="text-[11px] text-slate-300">
              {isSysAdmin ? 'System & household provisioning logs' : 'Active monitoring stream'}
            </div>
          </div>

          <div className="rounded-xl bg-white/5 p-3.5 ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Sliders className="h-4 w-4 text-amber-400" />
              Household Workspace
            </div>
            <div className="mt-1.5 truncate text-lg font-bold text-white">
              {preferences.householdName || 'Home Management Hub'}
            </div>
            <div className="text-[11px] text-slate-300">
              {isSysAdmin
                ? `${preferences.currency} · Assigned Admin Only`
                : `${preferences.currency} · Cap ${formatMoney(preferences.monthlySpendingCap, preferences.currency)}`}
            </div>
          </div>
        </div>
      </div>

      {/* Action Toast Notifications */}
      {actionErrorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 shadow-sm dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{actionErrorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionErrorMsg(null)}
            aria-label="Dismiss error"
            className="rounded p-1 text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {actionSuccessMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {/* Main Navigation Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveSection('users')}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
            activeSection === 'users'
              ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>{isSysAdmin ? 'Households & Assigned Admin' : 'User Accounts & Credentials'}</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {isSysAdmin ? Object.keys(households ?? {}).length || householdCount : members.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('audit')}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
            activeSection === 'audit'
              ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>System Audit Logs</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {scopedAuditLogs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('config')}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
            activeSection === 'config'
              ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Settings className="h-4 w-4" />
          <span>System-wide Configurations</span>
        </button>
      </div>

      {/* ========================================================= */}
      {/* SECTION 1: USER ACCOUNTS & MEMBER RIGHTS                  */}
      {/* ========================================================= */}
      {activeSection === 'users' && (
        <div className="space-y-6">
          {isSysAdmin && issuedHhCredsBanner && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-5 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/40">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-950 dark:text-emerald-100">
                    <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <span>
                      First-Time Household Admin Credentials Ready — {issuedHhCredsBanner.householdName}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-emerald-900 dark:text-emerald-200">
                    Share these credentials with <strong>{issuedHhCredsBanner.adminName}</strong>. They will sign in under{' '}
                    <strong>Household Admin</strong> using Household Name{' '}
                    <span className="font-mono font-bold">{issuedHhCredsBanner.householdName}</span> and will be prompted to set their personal PIN on first sign-in.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const credsText = [
                        `Home Management Hub — Household Admin First-Time Credentials`,
                        `Household Name: ${issuedHhCredsBanner.householdName}`,
                        `Role: Household Admin`,
                        `Admin Name: ${issuedHhCredsBanner.adminName}`,
                        `Login Email: ${issuedHhCredsBanner.adminEmail}`,
                        ...(issuedHhCredsBanner.adminUsername
                          ? [`Admin Username: ${issuedHhCredsBanner.adminUsername}`]
                          : []),
                        `First-Time Temporary PIN: ${issuedHhCredsBanner.tempPin}`,
                        `App URL: ${issuedHhCredsBanner.appUrl}`,
                      ].join('\n');
                      navigator.clipboard?.writeText(credsText).then(() => {
                        setCopiedHhCreds(true);
                        setTimeout(() => setCopiedHhCreds(false), 2500);
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    {copiedHhCreds ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedHhCreds ? 'Copied Credentials' : 'Copy Credentials'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssuedHhCredsBanner(null)}
                    aria-label="Dismiss credentials banner"
                    className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-200/70 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-emerald-200 bg-white p-3 text-xs dark:border-emerald-800 dark:bg-slate-900 sm:grid-cols-4">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">Household Name</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{issuedHhCredsBanner.householdName}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">Login Email</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100 break-all">{issuedHhCredsBanner.adminEmail}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">First-Time PIN</span>
                  <span className="font-mono text-sm font-bold tracking-widest text-emerald-700 dark:text-emerald-300">
                    {issuedHhCredsBanner.tempPin}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">Workspace Status</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">Clean · Zero Test Data</span>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* SYSTEM ADMINISTRATOR: GLOBAL HOUSEHOLD WORKSPACES         */}
          {/* ========================================================= */}
          {isSysAdmin && households && (
            <div className="rounded-2xl border border-teal-200 bg-white p-5 shadow-sm dark:border-teal-900/60 dark:bg-slate-900">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white dark:bg-teal-700 shrink-0">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      🏛️ Global Household Workspaces &amp; Assigned Admins
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      System Administrator Scope · Add, edit, or delete households, assign Household Admins, and issue first-time login credentials.
                    </p>
                  </div>
                </div>

                {onRegisterHousehold && (
                  <button
                    type="button"
                    onClick={() => setIsNewHouseholdModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-700 transition"
                  >
                    <Plus className="h-4 w-4" />
                    Add Household &amp; Assign Admin
                  </button>
                )}
              </div>

              {/* Household Workspaces Grid */}
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {Object.values(households).map((ws) => {
                  const assignedAdmin = getHouseholdAssignedAdmin(ws);
                  const isCurrentActive = ws.householdId === (activeHouseholdId ?? preferences.householdId);
                  const totalHouseholds = Object.keys(households).length;
                  const isConfirmingDeleteHh = confirmDeleteHouseholdId === ws.householdId;
                  const isConfirmingDeleteAdmin =
                    assignedAdmin &&
                    confirmDeleteHhAdminTarget?.householdId === ws.householdId &&
                    confirmDeleteHhAdminTarget?.adminId === assignedAdmin.id;

                  return (
                    <div
                      key={ws.householdId}
                      className={`relative flex flex-col justify-between rounded-xl border p-4.5 transition-all ${
                        isCurrentActive
                          ? 'border-teal-600 bg-teal-50/40 shadow-sm dark:border-teal-500 dark:bg-teal-950/20'
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                {ws.state.preferences.householdName || 'Household Workspace'}
                              </h3>
                              {isCurrentActive && (
                                <span className="rounded-md bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:bg-teal-900 dark:text-teal-200">
                                  Active Workspace
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              Workspace ID: {ws.householdId} · Currency: {ws.state.preferences.currency}
                            </p>
                            {ws.state.preferences.residenceAddress && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                <MapPin className="h-3 w-3 text-teal-700 dark:text-teal-400 shrink-0" />
                                <span className="truncate">{ws.state.preferences.residenceAddress}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Assigned Household Admin Details */}
                        <div className="mt-3.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-400">
                              Assigned Household Admin
                            </div>
                            {assignedAdmin && onDeleteHouseholdAdmin && (
                              isConfirmingDeleteAdmin ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteHouseholdAdmin(ws.householdId, assignedAdmin.id);
                                      setConfirmDeleteHhAdminTarget(null);
                                      showFeedback(
                                        `Removed Household Admin ${assignedAdmin.name} from ${ws.state.preferences.householdName}.`
                                      );
                                    }}
                                    className="rounded bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-800"
                                  >
                                    Confirm Remove
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteHhAdminTarget(null)}
                                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteHhAdminTarget({
                                      householdId: ws.householdId,
                                      adminId: assignedAdmin.id,
                                    })
                                  }
                                  className="text-[10px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                                >
                                  Remove Admin
                                </button>
                              )
                            )}
                          </div>
                          {assignedAdmin ? (
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                                  {assignedAdmin.name}
                                  {assignedAdmin.accountLabel && (
                                    <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                                      (@{assignedAdmin.accountLabel})
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                  {assignedAdmin.email}
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 shrink-0">
                                <ShieldCheck className="h-3 w-3" />
                                {assignedAdmin.mustChangePin ? 'First-Time PIN Pending' : 'Active Admin'}
                              </span>
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400 font-medium">
                              No Household Admin assigned yet.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Workspace Controls */}
                      <div className="mt-4 flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/60">
                        {onSelectHousehold && !isCurrentActive && (
                          <button
                            type="button"
                            onClick={() => onSelectHousehold(ws.householdId)}
                            className="rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-600 transition"
                          >
                            Switch
                          </button>
                        )}
                        {onUpdateHousehold && (
                          <button
                            type="button"
                            onClick={() => handleOpenEditHouseholdModal(ws)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit Household
                          </button>
                        )}
                        {onAssignHouseholdAdmin && (
                          <button
                            type="button"
                            onClick={() => handleOpenAssignAdminModal(ws.householdId, assignedAdmin)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition"
                          >
                            {assignedAdmin ? 'Edit Admin' : 'Assign Admin'}
                          </button>
                        )}
                        {assignedAdmin && onIssueHouseholdAdminCredentials && (
                          <button
                            type="button"
                            onClick={() => {
                              setIssueCredsModal({
                                householdId: ws.householdId,
                                householdName: ws.state.preferences.householdName || ws.householdId,
                                adminName: assignedAdmin.name,
                                adminEmail: assignedAdmin.email,
                              });
                              setIssueCredsCustomPin('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 transition"
                          >
                            <KeyRound className="h-3 w-3" />
                            First-Time Credentials
                          </button>
                        )}
                        {onDeleteHousehold && totalHouseholds > 1 && (
                          isConfirmingDeleteHh ? (
                            <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 dark:border-rose-800 dark:bg-rose-950/60">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteHousehold(ws.householdId);
                                  setConfirmDeleteHouseholdId(null);
                                  showFeedback(
                                    `Deleted household "${ws.state.preferences.householdName || ws.householdId}".`
                                  );
                                }}
                                className="rounded bg-rose-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-800"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteHouseholdId(null)}
                                className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteHouseholdId(ws.householdId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300 transition"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Privacy & Scope Notice for System Administrator */}
          {isSysAdmin && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200">
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>🛡️ System Administrator Confidentiality Scope</span>
              </div>
              <p className="mt-1 leading-relaxed">
                As System Administrator, you manage household workspaces and their assigned Household Admins.
                All other family members (children, relatives, household staff) are private to the household and can only be added and seen by their Household Admin.
                The list below displays only the assigned Household Admin for this workspace.
              </p>
            </div>
          )}

          {/* Controls Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={
                    isSysAdmin
                      ? 'Search assigned Household Admin...'
                      : 'Search members by name, email, phone...'
                  }
                  value={searchMember}
                  onChange={(e) => setSearchMember(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs placeholder-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </div>

              {!isSysAdmin && (
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  aria-label="Filter members by role"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">All Roles</option>
                  {ROLE_OPTIONS.filter((role) => role !== 'System Administrator').map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSysAdmin && onRegisterHousehold && (
                <button
                  type="button"
                  onClick={() => setIsNewHouseholdModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700 bg-white px-3.5 py-2 text-xs font-bold text-teal-900 shadow-xs hover:bg-teal-50 dark:border-teal-600 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-slate-800"
                >
                  <Building2 className="h-4 w-4" />
                  + Add Household &amp; Assign Admin
                </button>
              )}
              {isHhAdmin && (
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-800 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
                >
                  <UserPlus className="h-4 w-4" />
                  Register New Member
                </button>
              )}
            </div>
          </div>

          {/* Members List Cards */}
          <div className="space-y-4">
            {filteredMembers.map((member) => {
              const isPrimaryAdmin = isLegacySeededAdmin(member);
              const isSysAdminAccount = isSystemAdminMember(member);
              const adminCount = members.filter(
                (m) => Boolean(m.isAdmin) || isSystemAdminMember(m)
              ).length;
              const canDeleteMember =
                !isSysAdmin &&
                !isPrimaryAdmin &&
                member.id !== activeMember.id &&
                (!isSysAdminAccount || adminCount > 1);

              const waLink =
                isSysAdmin || isSysAdminAccount ? null : formatWhatsAppHref(member.phone ?? '');

              return (
                <div
                  key={member.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    {/* Member Info */}
                    <div className="flex items-start gap-4">
                      <MemberAvatar member={member} size="lg" showOnlineStatus />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                            {member.name}
                          </h3>
                          {member.accountLabel && (
                            <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                              {isSysAdminAccount ? `@${member.accountLabel}` : member.accountLabel}
                            </span>
                          )}
                          {member.isAdmin && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              <ShieldCheck className="h-3 w-3" />
                              {isSysAdminAccount ? 'System Administrator' : 'Administrator'}
                            </span>
                          )}
                          {isDadMember(member) && !member.isAdmin && (
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              Head of House
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span>Role: <strong>{isSysAdminAccount ? 'System Administrator' : member.role}</strong></span>
                          <span>Email: <strong>{member.email}</strong></span>
                          {!isSysAdminAccount && member.phone && (
                            <span>Phone: <strong>{member.phone}</strong></span>
                          )}
                          {!isSysAdminAccount && member.birthday && (
                            <span>Birthday: <strong>{member.birthday}</strong></span>
                          )}
                        </div>

                        {/* Status Badges */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {(() => {
                            const online = isMemberEffectivelyOnline(member);
                            const lastSeenText = formatLastSeenTimestamp(member.lastSeenAt);
                            return (
                              <>
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    online
                                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span>{online ? 'Online' : 'Offline'}</span>
                                </span>
                                <span
                                  title={formatFullLastSeenTooltip(member.lastSeenAt)}
                                  className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
                                >
                                  {online
                                    ? member.lastSeenAt
                                      ? `Active · ${lastSeenText}`
                                      : 'Active now'
                                    : `Last seen: ${lastSeenText}`}
                                </span>
                              </>
                            );
                          })()}
                          {member.mustChangePin ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <Clock className="h-3 w-3" />
                              Temporary PIN Active (Change Required)
                            </span>
                          ) : member.pinHash ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Personal PIN Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              <KeyRound className="h-3 w-3" />
                              Default Password (12345)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Admin Actions */}
                    <div className="flex flex-wrap items-center gap-2 self-start">
                      {onStartVideoCall && member.id !== activeMember.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartVideoCall(member, 'audio')}
                            aria-label={`Start in-app audio call with ${member.name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-900 hover:text-white dark:border-teal-700 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-700 transition-colors"
                          >
                            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                            Audio Call
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartVideoCall(member, 'video')}
                            aria-label={`Start in-app video call with ${member.name}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
                          >
                            <Video className="h-3.5 w-3.5" aria-hidden="true" />
                            Video Call
                          </button>
                        </>
                      )}
                      {waLink && (
                        <a
                          href={waLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      )}

                      {isSysAdmin && onAssignHouseholdAdmin && activeHouseholdId && (
                        <button
                          type="button"
                          onClick={() => handleOpenAssignAdminModal(activeHouseholdId, member)}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-950/60 dark:text-teal-200"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Reassign Admin
                        </button>
                      )}

                      {!isSysAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyCredentials(member)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {copiedMemberId === member.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                Copied!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy Logins
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenTempPinModal(member)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset Temp PIN
                          </button>
                        </>
                      )}

                      {canDeleteMember && (
                        confirmDeleteMemberId === member.id ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 dark:border-rose-800 dark:bg-rose-950/60">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteMember(member.id);
                                onAddAuditLog({
                                  eventType: 'MEMBER_DELETED',
                                  category: 'User Management',
                                  actorName: activeMember.name || 'System Administrator',
                                  actorId: activeMember.id,
                                  target: member.name,
                                  description: `Removed ${isSysAdminAccount ? 'System Administrator' : 'member'} ${member.name} from the roster.`,
                                  severity: 'warning',
                                });
                                setConfirmDeleteMemberId(null);
                                showFeedback(`Removed ${member.name} from the roster.`);
                              }}
                              className="rounded bg-rose-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-800"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMemberId(null)}
                              className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMemberId(member.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                            title="Delete member"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredMembers.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                <Users className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {isSysAdmin
                    ? 'No assigned Household Admin found for this workspace.'
                    : 'No members match your search criteria.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 2: SYSTEM AUDIT LOGS                              */}
      {/* ========================================================= */}
      {activeSection === 'audit' && (
        <div className="space-y-4">
          {/* Audit Controls & Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search logs by keyword, event, actor..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs placeholder-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </div>

              <select
                value={auditCategoryFilter}
                onChange={(e) => setAuditCategoryFilter(e.target.value)}
                aria-label="Filter audit logs by category"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">All Categories</option>
                {!isSysAdmin && <option value="Security">Security</option>}
                {!isSysAdmin && <option value="User Management">User Management</option>}
                <option value="Configuration">Configuration</option>
                <option value="System">System</option>
                {!isSysAdmin && <option value="Operations">Operations</option>}
              </select>

              <select
                value={auditSeverityFilter}
                onChange={(e) => setAuditSeverityFilter(e.target.value)}
                aria-label="Filter audit logs by severity"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">All Severities</option>
                <option value="security">Security Alert</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
                <option value="success">Success</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAddAuditNoteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Note
              </button>
              <button
                type="button"
                onClick={handleExportAuditCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportAuditJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
            </div>
          </div>

          {/* Audit Log Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Severity</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAuditLogs.map((log) => {
                    const sevBadge =
                      log.severity === 'security'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                        : log.severity === 'warning'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                        : log.severity === 'success'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';

                    return (
                      <tr
                        key={log.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {log.timestamp.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {log.eventType}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">
                          {log.category}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${sevBadge}`}
                          >
                            {log.severity}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                          {log.actorName}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">
                          {log.target || '—'}
                        </td>
                        <td className="max-w-md px-4 py-3 text-slate-700 dark:text-slate-300">
                          {log.description}
                        </td>
                      </tr>
                    );
                  })}

                  {filteredAuditLogs.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        No audit log records found matching your filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 3: SYSTEM-WIDE CONFIGURATIONS                     */}
      {/* ========================================================= */}
      {activeSection === 'config' && (
        <form onSubmit={handleSaveConfig} className="space-y-6">
          {/* Card 1: Household Identity & Finance */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Household Identity &amp; Financial Base
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Set the primary household branding, currency representation, and monthly ceiling.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Household Name
                </label>
                <input
                  type="text"
                  value={cfgHouseholdName}
                  onChange={(e) => setCfgHouseholdName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  placeholder="e.g. Home Management Hub"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Base Currency
                </label>
                <select
                  value={cfgCurrency}
                  onChange={(e) => setCfgCurrency(e.target.value as CurrencyCode)}
                  aria-label="Base Currency"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="UGX">UGX (Ugandan Shillings)</option>
                  <option value="USD">USD (US Dollars)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Monthly Spending Cap ({cfgCurrency})
                </label>
                <input
                  type="number"
                  value={cfgSpendingCap}
                  onChange={(e) => setCfgSpendingCap(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Card 2: Security & Session Policies */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Security Governance &amp; Access Policies
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Configure session auto-lockouts, external communication restrictions, and defaults.
            </p>

            <div className="mt-4 space-y-4">
              {/* 5-Min Inactivity Auto Sign-out Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Auto Sign-out After Inactivity (5 Minutes)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Automatically signs out idle members after 5 minutes of inactivity to protect
                    sensitive family records.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgAutoSignoutMinutes === 5}
                  onChange={(e) => setCfgAutoSignoutMinutes(e.target.checked ? 5 : 0)}
                  className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
              </div>

              {/* Strict External Email Blocking Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Strict External Email Dispatch Lock
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Prohibits outbound background emails to external internet addresses. Restricts
                    member onboarding to direct WhatsApp links and In-App credential copying.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgStrictEmailBlocked}
                  onChange={(e) => setCfgStrictEmailBlocked(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
              </div>

              {/* Recurring Bill Cycle Generation */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Auto-Generate Monthly Utility Bill Cycles
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Automatically generates pending entries for recurring electricity, water, and internet bills.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgAutoGenerateRecurringBills}
                  onChange={(e) => setCfgAutoGenerateRecurringBills(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
              </div>

              {/* Require Meal Validation */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Require Designated Meal Validation
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Enforces that meals planned by household cooks must be validated by an authorized member.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgRequireMealValidation}
                  onChange={(e) => setCfgRequireMealValidation(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
              </div>

              {/* Inventory Alert Threshold */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Default Inventory Low-Stock Threshold
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Stock quantity below which items automatically appear on the shopping list.
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={cfgAlertThreshold}
                  onChange={(e) => setCfgAlertThreshold(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Clean Production Reset Shortcut */}
          {onPublishCleanProductionState && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-6 dark:border-amber-900/60 dark:bg-amber-950/20">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    Publish Clean Production Database State
                  </h4>
                  <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                    Purges all test transactions, test requests, test bills, and sample accounts,
                    retaining only Head of Household and System Administrator accounts with clean balances.
                  </p>
                </div>
                {confirmCleanProduction ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onPublishCleanProductionState();
                        onAddAuditLog({
                          eventType: 'PRODUCTION_DATABASE_CLEANED',
                          category: 'System',
                          actorName: activeMember.name || 'System Administrator',
                          actorId: activeMember.id,
                          target: 'Database Production State',
                          description: 'Clean production state published. Test transactions and sample records purged.',
                          severity: 'warning',
                        });
                        setConfirmCleanProduction(false);
                        showFeedback('Production database cleaned successfully!');
                      }}
                      className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-800"
                    >
                      Confirm Purge
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCleanProduction(false)}
                      className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-800 dark:text-amber-200"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCleanProduction(true)}
                    className="shrink-0 rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-800"
                  >
                    Clean Test Data
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-800 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-teal-700"
            >
              <Check className="h-4 w-4" />
              Save System Configurations
            </button>
          </div>
        </form>
      )}

      {/* ========================================================= */}
      {/* MODAL: RESET / ISSUE TEMPORARY PIN                        */}
      {/* ========================================================= */}
      {tempPinModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <KeyRound className="h-5 w-5 text-teal-600" />
                Issue Temporary PIN
              </div>
              <button
                type="button"
                onClick={() => setTempPinModalMember(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Generate a temporary default PIN for <strong>{tempPinModalMember.name}</strong>.
                They will use this PIN to sign in, and will be prompted to set their personal
                PIN on their first session.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Temporary 4–6 Digit PIN
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="text"
                    value={generatedTempPin}
                    onChange={(e) => setGeneratedTempPin(e.target.value)}
                    maxLength={6}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-center font-mono text-base font-bold tracking-widest text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setGeneratedTempPin(generateTemporaryPin(5))}
                    className="shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Random
                  </button>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Recommended default: <strong>12345</strong>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTempPinModalMember(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyTempPin}
                className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
              >
                Set PIN &amp; Copy Credentials
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: REGISTER NEW MEMBER                                */}
      {/* ========================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <UserPlus className="h-5 w-5 text-teal-600" />
                Register New Household Member
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddMemberSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Account Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as FamilyMember['role'];
                    setNewRole(nextRole);
                    if (nextRole === 'System Administrator') {
                      setNewIsAdmin(true);
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {ROLE_OPTIONS.filter((r) => isSysAdmin || r !== 'System Administrator').map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {newRole === 'System Administrator' ? (
                <>
                  <div className="rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-2 text-[11px] text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-teal-200">
                    System Administrator accounts store <strong>Name</strong>,{' '}
                    <strong>Role (System Administrator)</strong>, <strong>Email</strong>, and optional{' '}
                    <strong>Username</strong> (used by members to unlock household sign-in).
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Administrator Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newFirstName}
                      onChange={(e) => setNewFirstName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      placeholder="e.g. Operations Admin"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Email Address (Login ID) *
                      </label>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="admin@household.org"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Admin Username (Optional)
                      </label>
                      <input
                        type="text"
                        value={newAccountLabel}
                        onChange={(e) => setNewAccountLabel(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="e.g. okello_admin"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        First Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={newFirstName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewFirstName(val);
                          setNewEmail(generateMemberEmail(val, newMiddleName, newSurname));
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="e.g. Maya"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Middle Name
                      </label>
                      <input
                        type="text"
                        value={newMiddleName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewMiddleName(val);
                          setNewEmail(generateMemberEmail(newFirstName, val, newSurname));
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="Optional"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Surname
                      </label>
                      <input
                        type="text"
                        value={newSurname}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewSurname(val);
                          setNewEmail(generateMemberEmail(newFirstName, newMiddleName, val));
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="e.g. Morgan"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Account Label
                    </label>
                    <input
                      type="text"
                      value={newAccountLabel}
                      onChange={(e) => setNewAccountLabel(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      placeholder="e.g. Eldest Daughter"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Email (Auto-Generated)
                      </label>
                      <input
                        type="text"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="firstnamemiddlename.surname@homemanagementhub.local"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Phone (WhatsApp)
                      </label>
                      <input
                        type="text"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        placeholder="+256 700 000 000"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newIsAdmin}
                        onChange={(e) => setNewIsAdmin(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      />
                      <span>Household Admin Privileges</span>
                    </label>
                  </div>
                </>
              )}

              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
                >
                  Register Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: MANUAL AUDIT LOG NOTE                              */}
      {/* ========================================================= */}
      {isAddAuditNoteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <FileText className="h-5 w-5 text-teal-600" />
                Record Manual Audit Log Note
              </div>
              <button
                type="button"
                onClick={() => setIsAddAuditNoteOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddManualAuditNote} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={customNoteCategory}
                  onChange={(e) => setCustomNoteCategory(e.target.value as any)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Security">Security</option>
                  <option value="User Management">User Management</option>
                  <option value="Configuration">Configuration</option>
                  <option value="Operations">Operations</option>
                  <option value="System">System</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Audit Entry Note
                </label>
                <textarea
                  required
                  rows={3}
                  value={customNoteText}
                  onChange={(e) => setCustomNoteText(e.target.value)}
                  placeholder="Record an official note, compliance check, or maintenance task..."
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddAuditNoteOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
                >
                  Record Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: CREATE ANOTHER HOUSEHOLD WORKSPACE                 */}
      {/* ========================================================= */}
      {isSysAdmin && isNewHouseholdModalOpen && onRegisterHousehold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <Building2 className="h-5 w-5 text-teal-600" />
                Create Clean Household Workspace
              </div>
              <button
                type="button"
                onClick={() => setIsNewHouseholdModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAnotherHouseholdSubmit} className="mt-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Creates a clean household workspace with zero sample/test data and issues first-time login credentials for its assigned Household Admin.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Household Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newHhName}
                    onChange={(e) => setNewHhName(e.target.value)}
                    placeholder="e.g. Namono Residence"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Currency
                  </label>
                  <select
                    value={newHhCurrency}
                    onChange={(e) => setNewHhCurrency(e.target.value as CurrencyCode)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="UGX">UGX</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Residence Address (Optional)
                  </label>
                  <input
                    type="text"
                    value={newHhResidenceAddress}
                    onChange={(e) => setNewHhResidenceAddress(e.target.value)}
                    placeholder="e.g. Plot 14 Kololo Hill"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Residence Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={newHhResidenceNotes}
                    onChange={(e) => setNewHhResidenceNotes(e.target.value)}
                    placeholder="e.g. Main residence"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Household Admin Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newHhAdminName}
                  onChange={(e) => setNewHhAdminName(e.target.value)}
                  placeholder="e.g. Sarah Namono"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Household Admin Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={newHhAdminEmail}
                    onChange={(e) => setNewHhAdminEmail(e.target.value)}
                    placeholder="sarah@example.com"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Admin Username (Optional)
                  </label>
                  <input
                    type="text"
                    value={newHhAdminUsername}
                    onChange={(e) => setNewHhAdminUsername(e.target.value)}
                    placeholder="e.g. sarah_admin"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    First-Time Admin PIN (4–6 digits, or leave blank to auto-generate)
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewHhPin(generateTemporaryPin())}
                    className="text-[11px] font-semibold text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Generate Random PIN
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={newHhPin}
                  onChange={(e) => setNewHhPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Leave blank to auto-generate"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono tracking-widest text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewHouseholdModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={newHhBusy}
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                >
                  {newHhBusy ? 'Creating...' : 'Create Clean Household & Issue Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: EDIT HOUSEHOLD WORKSPACE (SYSTEM ADMIN ONLY)       */}
      {/* ========================================================= */}
      {isSysAdmin && editHouseholdId && onUpdateHousehold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <Pencil className="h-5 w-5 text-teal-600" />
                Edit Household &amp; Residence Profile
              </div>
              <button
                type="button"
                onClick={() => setEditHouseholdId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHouseholdEdit} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Household Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editHhName}
                    onChange={(e) => setEditHhName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Currency
                  </label>
                  <select
                    value={editHhCurrency}
                    onChange={(e) => setEditHhCurrency(e.target.value as CurrencyCode)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="UGX">UGX</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Residence Address
                </label>
                <input
                  type="text"
                  value={editHhResidenceAddress}
                  onChange={(e) => setEditHhResidenceAddress(e.target.value)}
                  placeholder="e.g. Plot 14 Kololo Hill, Kampala"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Residence Notes
                </label>
                <input
                  type="text"
                  value={editHhResidenceNotes}
                  onChange={(e) => setEditHhResidenceNotes(e.target.value)}
                  placeholder="Optional residence summary or notes"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditHouseholdId(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
                >
                  Save Household Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: ISSUE FIRST-TIME HOUSEHOLD ADMIN CREDENTIALS       */}
      {/* ========================================================= */}
      {isSysAdmin && issueCredsModal && onIssueHouseholdAdminCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <KeyRound className="h-5 w-5 text-amber-600" />
                Issue First-Time Admin Credentials
              </div>
              <button
                type="button"
                onClick={() => setIssueCredsModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleIssueFirstTimeCredsSubmit} className="mt-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Issue a fresh first-time temporary PIN for <strong>{issueCredsModal.adminName}</strong> ({issueCredsModal.adminEmail}) in{' '}
                <strong>{issueCredsModal.householdName}</strong>. They will be required to change this PIN on first login.
              </p>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Temporary 4–6 Digit PIN (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIssueCredsCustomPin(generateTemporaryPin())}
                    className="text-[11px] font-semibold text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Generate Random
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={issueCredsCustomPin}
                  onChange={(e) => setIssueCredsCustomPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Leave blank to auto-generate random PIN"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-center font-mono text-base font-bold tracking-widest text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIssueCredsModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issueCredsBusy}
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                >
                  {issueCredsBusy ? 'Generating...' : 'Generate First-Time Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: ASSIGN / EDIT HOUSEHOLD ADMIN                      */}
      {/* ========================================================= */}
      {isAssignAdminModalOpen && onAssignHouseholdAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <ShieldCheck className="h-5 w-5 text-teal-600" />
                Assign / Edit Household Admin
              </div>
              <button
                type="button"
                onClick={() => setIsAssignAdminModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignAdminSubmit} className="mt-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Assign or update the dedicated Household Admin for <strong>{assignTargetHouseholdName}</strong> ({assignTargetHouseholdId}).
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Administrator Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={assignTargetAdminName}
                  onChange={(e) => setAssignTargetAdminName(e.target.value)}
                  placeholder="e.g. Dr. Patrick Mukasa"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Administrator Email (Login ID) *
                  </label>
                  <input
                    type="email"
                    required
                    value={assignTargetAdminEmail}
                    onChange={(e) => setAssignTargetAdminEmail(e.target.value)}
                    placeholder="admin@household.org"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Admin Username (Optional)
                  </label>
                  <input
                    type="text"
                    value={assignTargetAdminUsername}
                    onChange={(e) => setAssignTargetAdminUsername(e.target.value)}
                    placeholder="e.g. patrick_admin"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  New Admin PIN (Optional 4–6 numeric digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={assignTargetAdminPin}
                  onChange={(e) => setAssignTargetAdminPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Leave blank to retain current PIN"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono tracking-widest text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAssignAdminModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assignAdminBusy}
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                >
                  {assignAdminBusy ? 'Saving...' : 'Save Assigned Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
