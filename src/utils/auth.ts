import { FamilyMember, MailboxMessage } from '../types/hub';

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Ugandan local '07...' vs '+2567...' for seamless matching
  if (digits.startsWith('256') && digits.length === 12) {
    return digits.slice(3);
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return digits.slice(1);
  }
  return digits;
}

export function findMemberByIdentifier(
  members: FamilyMember[],
  rawIdentifier: string
): FamilyMember | undefined {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();

  // 1. Exact email match
  const byEmail = members.find(
    (m) => m.email && m.email !== '—' && m.email.trim().toLowerCase() === lower
  );
  if (byEmail) return byEmail;

  // 2. Exact username (accountLabel) match
  const byAccountLabel = members.find(
    (m) => m.accountLabel && m.accountLabel.trim().toLowerCase() === lower
  );
  if (byAccountLabel) return byAccountLabel;

  // 3. Exact full name match
  const byFullName = members.find(
    (m) => m.name && m.name.trim().toLowerCase() === lower
  );
  if (byFullName) return byFullName;

  // 4. Exact firstName + surname match (when middle name is stored separately)
  const byFirstLast = members.find((m) => {
    const combined = [m.firstName, m.surname]
      .filter(Boolean)
      .join(' ')
      .trim()
      .toLowerCase();
    return Boolean(combined && combined === lower);
  });
  if (byFirstLast) return byFirstLast;

  // 5. Phone number match (normalized or raw digits)
  const inputDigits = normalizePhoneDigits(trimmed);
  const rawDigits = trimmed.replace(/\D/g, '');
  if (inputDigits.length >= 6 || rawDigits.length >= 6) {
    const byPhone = members.find((m) => {
      if (!m.phone || m.phone === '—') return false;
      const memberNorm = normalizePhoneDigits(m.phone);
      const memberRaw = m.phone.replace(/\D/g, '');
      return (
        (inputDigits.length >= 6 && memberNorm === inputDigits) ||
        (rawDigits.length >= 6 && memberRaw === rawDigits)
      );
    });
    if (byPhone) return byPhone;
  }

  // 6. Unique single-name (first name or surname) match
  const firstOrLastMatches = members.filter((m) => {
    const first = (m.firstName ?? '').trim().toLowerCase();
    const last = (m.surname ?? '').trim().toLowerCase();
    return (Boolean(first) && first === lower) || (Boolean(last) && last === lower);
  });
  if (firstOrLastMatches.length === 1) {
    return firstOrLastMatches[0];
  }

  // 7. Unique email local-part match
  const emailLocalMatches = members.filter((m) => {
    if (!m.email || m.email === '—' || !m.email.includes('@')) return false;
    const localPart = m.email.split('@')[0]?.trim().toLowerCase();
    return Boolean(localPart && localPart === lower);
  });
  if (emailLocalMatches.length === 1) {
    return emailLocalMatches[0];
  }

  // 8. Legacy administrator aliases
  if (
    lower === 'innocent.basaliza@homemanagementhub.local' ||
    lower === 'homemanagement-hub.com' ||
    lower === 'sysadmin' ||
    lower === 'system administrator' ||
    lower === 'admin'
  ) {
    const admin = members.find(
      (m) =>
        m.id === 'mem-admin' ||
        m.role === 'System Administrator' ||
        m.isAdmin
    );
    if (admin) return admin;
  }

  return undefined;
}

export function isSystemAdminMember(
  member?: Pick<FamilyMember, 'id' | 'role' | 'email' | 'isAdmin'> | null
): boolean {
  if (!member) return false;
  // Generated household admins (mem-hh-admin-*) are household admins, not platform root system admin
  if (member.id.startsWith('mem-hh-admin-')) {
    return false;
  }
  const emailLower = (member.email ?? '').trim().toLowerCase();
  // Root platform System Administrator credentials
  if (
    member.id === 'mem-admin' ||
    member.id.startsWith('mem-admin-') ||
    emailLower === 'innocent.basaliza@homemanagementhub.local' ||
    emailLower === 'admin@homemanagementhub.local' ||
    emailLower === 'admin@homemanagementhub.com' ||
    emailLower === 'homemanagement-hub.com'
  ) {
    return true;
  }
  return member.role === 'System Administrator';
}

export function isHouseholdAdminMember(
  member?: Pick<FamilyMember, 'id' | 'role' | 'email' | 'isAdmin'> | null
): boolean {
  if (!member) return false;
  return Boolean(member.isAdmin) && !isSystemAdminMember(member);
}

export function isLegacySeededAdmin(
  member?: Pick<FamilyMember, 'id' | 'email'> | null
): boolean {
  if (!member) return false;
  const emailLower = (member.email ?? '').trim().toLowerCase();
  return (
    member.id === 'mem-admin' ||
    emailLower === 'innocent.basaliza@homemanagementhub.local' ||
    emailLower === 'homemanagement-hub.com'
  );
}

export function findAdminByEmailOrUsername(
  members: FamilyMember[],
  rawIdentifier: string
): FamilyMember | undefined {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  const adminCandidates = members.filter(
    (m) => Boolean(m.isAdmin) || isSystemAdminMember(m)
  );
  if (adminCandidates.length === 0) return undefined;

  // 1. Exact email match
  const byEmail = adminCandidates.find(
    (m) => m.email && m.email !== '—' && m.email.trim().toLowerCase() === lower
  );
  if (byEmail) return byEmail;

  // 2. Exact username / accountLabel match
  const byUsername = adminCandidates.find(
    (m) => m.accountLabel && m.accountLabel.trim().toLowerCase() === lower
  );
  if (byUsername) return byUsername;

  // 3. Exact full name match
  const byName = adminCandidates.find(
    (m) => m.name && m.name.trim().toLowerCase() === lower
  );
  if (byName) return byName;

  // 4. Email local-part match
  const byEmailLocalPart = adminCandidates.find((m) => {
    if (!m.email || !m.email.includes('@')) return false;
    const localPart = m.email.split('@')[0]?.trim().toLowerCase();
    return Boolean(localPart && localPart === lower);
  });
  if (byEmailLocalPart) return byEmailLocalPart;

  // 5. Legacy seeded admin aliases (only for the legacy/primary seeded admin)
  if (
    lower === 'admin' ||
    lower === 'system administrator' ||
    lower === 'innocent.basaliza@homemanagementhub.local' ||
    lower === 'homemanagement-hub.com'
  ) {
    return adminCandidates.find((m) => isLegacySeededAdmin(m));
  }

  return undefined;
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function generateTemporaryPin(length = 6): string {
  const bytes = new Uint32Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 10);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String(bytes[i] % 10);
  }
  return out;
}

export function generateRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateInvitationToken(): string {
  return generateRandomHex(12);
}

export function buildInvitationLink(
  memberId: string,
  token: string,
  householdId?: string
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://homemanagementhub.local';
  const url = new URL(origin);
  url.searchParams.set('invite', token);
  url.searchParams.set('member', memberId);
  if (householdId) {
    url.searchParams.set('household', householdId);
  }
  return url.toString();
}

export function generateMemberEmail(
  firstName: string,
  middleName?: string,
  surname?: string
): string {
  const cleanSegment = (value?: string) =>
    (value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  const first = cleanSegment(firstName);
  const middle = cleanSegment(middleName);
  const last = cleanSegment(surname);

  const firstAndMiddle = `${first}${middle}`;
  if (!firstAndMiddle && !last) return '';

  const localPart = last
    ? firstAndMiddle
      ? `${firstAndMiddle}.${last}`
      : last
    : firstAndMiddle;

  return `${localPart}@homemanagementhub.local`;
}

export function isRegisteredEmail(email?: string): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  if (!trimmed || trimmed === '—' || trimmed.includes(' ')) return false;
  const parts = trimmed.split('@');
  if (parts.length !== 2) return false;
  return parts[0].length > 0 && parts[1].includes('.') && parts[1].length >= 3;
}

export function getAppBaseUrl(): string {
  if (typeof window === 'undefined') return 'https://homemanagementhub.web.app';
  return window.location.origin;
}

export function buildExternalMailtoHref(
  toEmail: string,
  subject: string,
  body: string
): string | null {
  if (!isRegisteredEmail(toEmail)) return null;
  return `mailto:${encodeURIComponent(toEmail.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildGmailComposeHref(
  toEmail: string,
  subject: string,
  body: string
): string | null {
  if (!isRegisteredEmail(toEmail)) return null;
  const url = new URL('https://mail.google.com/mail/');
  url.searchParams.set('view', 'cm');
  url.searchParams.set('fs', '1');
  url.searchParams.set('to', toEmail.trim());
  url.searchParams.set('su', subject);
  url.searchParams.set('body', body);
  return url.toString();
}

export function buildAdminRecoveryEmailDetails(params: {
  type: 'username' | 'password';
  householdName?: string;
  adminName: string;
  adminEmail: string;
  requesterIdentifier?: string;
}): {
  toEmail: string;
  subject: string;
  body: string;
  mailtoHref: string | null;
  gmailHref: string | null;
} {
  const hhName = params.householdName?.trim() || 'Basaliza Hub';
  const toEmail = params.adminEmail.trim();
  const requesterInfo = params.requesterIdentifier?.trim() || '(Not specified)';

  const subject =
    params.type === 'username'
      ? `${hhName} — Forgot Username Request`
      : `${hhName} — Forgot Password / PIN Reset Request`;

  const body =
    params.type === 'username'
      ? [
          `Hello ${params.adminName},`,
          '',
          `I need help recovering my username / login ID for ${hhName}.`,
          '',
          `My entered name, phone, or email: ${requesterInfo}`,
          '',
          'Please send me my registered username or login details so I can sign in.',
          '',
          'Thank you.',
        ].join('\n')
      : [
          `Hello ${params.adminName},`,
          '',
          `I forgot my Security PIN / password for ${hhName} and need assistance resetting it or receiving a temporary PIN.`,
          '',
          `My entered email, phone, name, or username: ${requesterInfo}`,
          '',
          'Please issue a temporary PIN or help reset my access.',
          '',
          'Thank you.',
        ].join('\n');

  return {
    toEmail,
    subject,
    body,
    mailtoHref: buildExternalMailtoHref(toEmail, subject, body),
    gmailHref: buildGmailComposeHref(toEmail, subject, body),
  };
}

export function buildMailtoLoginDetailsHref(
  email: string,
  memberName: string,
  householdName: string,
  loginIdentifier: string,
  appUrl: string,
  tempPin?: string
): string | null {
  if (!isRegisteredEmail(email)) return null;
  const subject = `${householdName} — Your Home Management Hub App Login Details`;
  const pinLine = tempPin
    ? `Temporary PIN: ${tempPin}\n(You will be prompted to set your personal 4–6 digit PIN on first sign-in.)`
    : 'PIN: Use your personal 4–6 digit PIN (or click "Forgot Password" on the login screen if you need Admin assistance).';
  const body = `Hello ${memberName},\n\nHere are your login details for ${householdName} on Home Management Hub:\n\nApp URL: ${appUrl}\nLogin ID: ${loginIdentifier}\n${pinLine}\n`;
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildMailtoInviteHref(
  email: string,
  memberName: string,
  householdName: string,
  inviteLink: string,
  tempPin?: string
): string | null {
  if (!isRegisteredEmail(email)) return null;
  const subject = `Home Management Hub Login Details — ${householdName}`;
  const pinLine = tempPin
    ? `\nFirst Temporary PIN: ${tempPin}\n`
    : '\nUse your registered PIN (or click "Forgot Password" on the login screen if you need assistance).\n';
  const body = `Hello ${memberName},\n\nHere are your login details for ${householdName} on Home Management Hub.\n\nApp URL: ${getAppBaseUrl()}\nRegistered Email: ${email.trim()}${pinLine}`;
  void inviteLink;
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function formatWhatsAppHref(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed || trimmed === '—') return null;
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length < 6) return null;
  // Convert Ugandan local 07XXXXXXXX to 2567XXXXXXXX for wa.me links
  if (digits.startsWith('0') && digits.length === 10) {
    digits = `256${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}`;
}

export function formatMemberCredentialsMessage(
  member: Pick<FamilyMember, 'name' | 'email' | 'phone' | 'role' | 'pinHash' | 'mustChangePin'>,
  options: {
    householdName: string;
    appUrl?: string;
    tempPin?: string;
    adminName?: string;
  }
): string {
  const appUrl = options.appUrl ?? getAppBaseUrl();
  const hasEmail = isRegisteredEmail(member.email);
  const loginId = hasEmail
    ? member.email.trim()
    : member.phone && member.phone !== '—'
    ? member.phone.trim()
    : member.name;
  const senderLabel = options.adminName ? ` from Admin (${options.adminName})` : '';
  const pinLine = options.tempPin
    ? `Temporary PIN: ${options.tempPin}\nNote: Sign in with this temporary PIN, then choose your personal 4–6 digit PIN.`
    : member.mustChangePin
    ? 'PIN: Use the temporary PIN issued by Admin (generate a fresh Temp PIN above if needed).'
    : member.pinHash
    ? 'PIN: Use your personal 4–6 digit PIN (or use "Temp PIN" if Admin resets it).'
    : 'PIN: Ask Admin to issue your temporary 4–6 digit PIN.';

  return [
    `Hello ${member.name},`,
    '',
    `Here are your Home Management Hub login credentials for ${options.householdName}${senderLabel}:`,
    '',
    `App URL: ${appUrl}`,
    `Member Role: ${member.role}`,
    `Login ID: ${loginId}`,
    ...(hasEmail && member.phone && member.phone !== '—' ? [`Phone: ${member.phone.trim()}`] : []),
    pinLine,
  ].join('\n');
}

export function formatBulkMemberCredentialsMessage(
  members: FamilyMember[],
  options: {
    householdName: string;
    appUrl?: string;
    adminName?: string;
  }
): string {
  const appUrl = options.appUrl ?? getAppBaseUrl();
  const header = [
    `${options.householdName} — Home Management Hub Registered Member Login Credentials`,
    `Prepared by Admin (${options.adminName ?? 'Admin'})`,
    `App URL: ${appUrl}`,
    '---',
  ];

  const blocks = members.map((member, index) => {
    const hasEmail = isRegisteredEmail(member.email);
    const loginId = hasEmail
      ? member.email.trim()
      : member.phone && member.phone !== '—'
      ? member.phone.trim()
      : member.name;
    const pinStatus = member.mustChangePin
      ? 'Temporary PIN pending'
      : member.pinHash
      ? 'Personal PIN configured'
      : 'Use Admin-issued Temp PIN';
    return [
      `${index + 1}. ${member.name} (${member.role}${member.accountLabel ? ` · ${member.accountLabel}` : ''})`,
      `   Login ID: ${loginId}`,
      ...(hasEmail && member.phone && member.phone !== '—' ? [`   Phone: ${member.phone.trim()}`] : []),
      `   PIN Status: ${pinStatus}`,
    ].join('\n');
  });

  return [...header, ...blocks].join('\n\n');
}

export function createMemberLoginDetailsMessage(
  member: FamilyMember,
  options: {
    householdName: string;
    senderId?: string;
    senderName?: string;
    tempPin?: string;
    nowIso?: string;
    preserveAcceptedStatus?: boolean;
  }
): {
  updatedMember: FamilyMember;
  message: MailboxMessage;
  appUrl: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const appUrl = getAppBaseUrl();
  const hasEmail = isRegisteredEmail(member.email);
  const registeredEmail = hasEmail ? member.email.trim() : undefined;
  const loginId = registeredEmail
    ? registeredEmail
    : member.phone && member.phone !== '—'
    ? member.phone
    : member.name;

  const senderId = options.senderId ?? 'mem-admin';
  const senderName = options.senderName ?? 'Admin';

  const subject = options.tempPin
    ? `🔑 Home Management Hub Login Details & Temporary PIN for ${member.name}`
    : `🔑 Home Management Hub Login Details for ${member.name}`;

  const body = options.tempPin
    ? `Hello ${member.name},\n\nAdmin (${senderName}) has prepared your login details for ${options.householdName} on Home Management Hub.\n\nApp URL: ${appUrl}\nLogin ID: ${loginId}\nTemporary PIN: ${options.tempPin}\n\nSign in at the App URL above with your Login ID and Temporary PIN, then set your personal 4–6 digit PIN.`
    : `Hello ${member.name},\n\nHere are your login details for ${options.householdName} on Home Management Hub from Admin (${senderName}).\n\nApp URL: ${appUrl}\nLogin ID: ${loginId}\n\nSign in at the App URL above using your Login ID and personal 4–6 digit PIN.`;

  const message: MailboxMessage = {
    id: `msg-login-${member.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fromMemberId: senderId,
    fromName: senderName,
    toMemberId: member.id,
    toName: member.name,
    toEmail: registeredEmail,
    deliveryChannel: hasEmail ? 'Registered Mailbox' : 'In-App',
    subject,
    body,
    tag: 'Family',
    sentAt: nowIso,
    read: false,
    starred: Boolean(options.tempPin),
  };

  const nextStatus: FamilyMember['invitationStatus'] =
    options.preserveAcceptedStatus && member.invitationStatus === 'Accepted'
      ? 'Accepted'
      : 'Pending';

  const updatedMember: FamilyMember = {
    ...member,
    invitationStatus: nextStatus,
    invitedAt: member.invitedAt ?? nowIso,
  };

  return { updatedMember, message, appUrl };
}

export function createRegisteredMailboxInvitation(
  member: FamilyMember,
  options: {
    householdName: string;
    householdId?: string;
    senderId?: string;
    senderName?: string;
    tempPin?: string;
    nowIso?: string;
    preserveAcceptedStatus?: boolean;
  }
): {
  updatedMember: FamilyMember;
  message: MailboxMessage;
  inviteLink: string;
  token: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const token = member.invitationToken ?? generateInvitationToken();
  const inviteLink = buildInvitationLink(member.id, token, options.householdId);
  const { updatedMember, message } = createMemberLoginDetailsMessage(member, {
    ...options,
    nowIso,
  });
  return { updatedMember, message, inviteLink, token };
}

export function ensureRegisteredMailboxInvitations(
  members: FamilyMember[],
  messages: MailboxMessage[],
  householdName: string,
  sender?: { id: string; name: string },
  nowIso = new Date().toISOString(),
  householdId?: string
): {
  familyMembers: FamilyMember[];
  messages: MailboxMessage[];
  dispatchedMembers: FamilyMember[];
} {
  const newMessages: MailboxMessage[] = [];
  const dispatchedMembers: FamilyMember[] = [];

  const updatedMembers = members.map((member) => {
    if (!isRegisteredEmail(member.email)) {
      return member;
    }

    const emailNormalized = member.email.trim().toLowerCase();
    const hasInviteMsg = messages.some(
      (msg) =>
        Boolean(msg.inviteLink) &&
        (msg.inviteMemberId === member.id || msg.toMemberId === member.id) &&
        (!msg.toEmail || msg.toEmail.trim().toLowerCase() === emailNormalized)
    );

    if (hasInviteMsg && member.invitationToken && member.invitationStatus) {
      return member;
    }

    const { updatedMember, message } = createRegisteredMailboxInvitation(member, {
      householdName,
      householdId,
      senderId: sender?.id,
      senderName: sender?.name,
      nowIso,
      preserveAcceptedStatus: true,
    });
    newMessages.push(message);
    dispatchedMembers.push(updatedMember);
    return updatedMember;
  });

  return {
    familyMembers: updatedMembers,
    messages: newMessages.length > 0 ? [...newMessages, ...messages] : messages,
    dispatchedMembers,
  };
}

// Pure-TS SHA-256 fallback only when crypto.subtle is unavailable in non-HTTPS contexts
function sha256FallbackHex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
    0x5be0cd19,
  ];

  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return H.map((val) => val.toString(16).padStart(8, '0')).join('');
}

async function digestPinWithSalt(pin: string, salt: string): Promise<string> {
  const payload = `${salt}:${pin.trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const buffer = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256FallbackHex(payload);
}

export async function createPinRecord(
  pin: string
): Promise<{ pinHash: string; pinSalt: string }> {
  const pinSalt = generateRandomHex(16);
  const pinHash = await digestPinWithSalt(pin, pinSalt);
  return { pinHash, pinSalt };
}

export async function verifyMemberPin(member: FamilyMember, pin: string): Promise<boolean> {
  if (!isValidPinFormat(pin)) {
    return false;
  }
  const trimmedPin = pin.trim();

  const isSysAdmin = isSystemAdminMember(member);

  // 1. Default temporary PIN '12345'
  // Always accepted for System Administrator first sign-in / temporary PIN,
  // or for any member with mustChangePin or without a configured personal PIN
  if (trimmedPin === '12345') {
    if (isSysAdmin || member.mustChangePin || !member.pinHash || !member.pinSalt) {
      return true;
    }
    const hasConfiguredPersonalPin =
      Boolean(member.pinHash && member.pinSalt) && member.mustChangePin === false;
    if (!hasConfiguredPersonalPin) {
      return true;
    }
  }

  // 2. Verify against stored personal pinHash / pinSalt
  if (member.pinHash && member.pinSalt) {
    const computed = await digestPinWithSalt(trimmedPin, member.pinSalt);
    if (computed.length === member.pinHash.length) {
      let mismatch = 0;
      for (let i = 0; i < computed.length; i++) {
        mismatch |= computed.charCodeAt(i) ^ member.pinHash.charCodeAt(i);
      }
      if (mismatch === 0) {
        return true;
      }
    }
  }

  return false;
}

export function verifyForgotPasswordChallenge(
  member: FamilyMember,
  challenge: { birthday?: string; fullName?: string; secondaryContact?: string }
): boolean {
  if (member.birthday && /^\d{4}-\d{2}-\d{2}$/.test(member.birthday.trim())) {
    return (challenge.birthday ?? '').trim() === member.birthday.trim();
  }
  const enteredName = (challenge.fullName ?? '').trim().toLowerCase();
  if (!enteredName || enteredName !== member.name.trim().toLowerCase()) {
    return false;
  }
  const secondary = (challenge.secondaryContact ?? '').trim();
  if (!secondary) return false;
  const matched = findMemberByIdentifier([member], secondary);
  return Boolean(matched);
}
