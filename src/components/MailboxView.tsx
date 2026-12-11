import { Check, Copy, ExternalLink, Mail, MailOpen, PenSquare, PhoneCall, Search, Send, Star, Trash2, Video } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FamilyMember, MailboxMessage } from '../types/hub';
import {
  isRegisteredEmail,
} from '../utils/auth';
import {
  formatFullLastSeenTooltip,
  formatLastSeenTimestamp,
  isMemberEffectivelyOnline,
} from '../utils/presence';
import { AppError, ErrorDisplay, normalizeAppError, NormalizeErrorOptions } from './ErrorDisplay';
import { MemberAvatar } from './MemberAvatar';

interface MailboxViewProps {
  messages: MailboxMessage[];
  members: FamilyMember[];
  activeMember?: FamilyMember;
  activeMemberId?: string;
  householdName?: string;
  isSysAdmin?: boolean;
  globalSearch?: string;
  onSendMessage: (input: Omit<MailboxMessage, 'id' | 'sentAt' | 'read' | 'starred'>) => void;
  onToggleRead: (id: string) => void;
  onToggleStar: (id: string) => void;
  onDeleteMessage: (id: string) => void;
  onAcceptInvitationLink?: (token: string, memberId?: string) => void;
  onReportError?: (error: unknown, options?: NormalizeErrorOptions) => AppError;
  onStartVideoCall?: (member: FamilyMember, mode?: 'audio' | 'video') => void;
}

function formatMailboxLabel(m: FamilyMember): string {
  const tags: string[] = [];
  if (m.accountLabel) tags.push(m.accountLabel);
  if (m.isAdmin) tags.push('Admin');
  return tags.length > 0 ? `${m.name} (${tags.join(' · ')})` : m.name;
}

const TAG_EMOJI: Record<MailboxMessage['tag'], string> = {
  Family: '🏡',
  'Utility Notice': '⚡',
  School: '🎒',
  Reminder: '⏰',
};

const FOLDER_EMOJI: Record<'inbox' | 'sent' | 'starred', string> = {
  inbox: '📥',
  sent: '📤',
  starred: '⭐',
};

export function MailboxView({
  messages,
  members,
  activeMember: propActiveMember,
  activeMemberId,
  isSysAdmin = false,
  globalSearch = '',
  onSendMessage,
  onToggleRead,
  onToggleStar,
  onDeleteMessage,
  onAcceptInvitationLink,
  onReportError,
  onStartVideoCall,
}: MailboxViewProps) {
  const viewerId = propActiveMember?.id ?? activeMemberId ?? members[0]?.id ?? 'mem-1';
  const [folder, setFolder] = useState<'inbox' | 'sent' | 'starred'>('inbox');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(messages[0]?.id ?? null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  const viewer = propActiveMember ?? members.find((m) => m.id === viewerId) ?? members[0];

  // Compose state (internal household messaging only)
  const [toMemberId, setToMemberId] = useState<string>('all');
  const [composeError, setComposeError] = useState<AppError | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [tag, setTag] = useState<MailboxMessage['tag']>('Family');
  const [sentFeedback, setSentFeedback] = useState<string | null>(null);

  const visibleMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    const gq = globalSearch.trim().toLowerCase();
    return messages
      .filter((msg) => {
        if (folder === 'inbox') {
          const matchesAdminAlias = Boolean(viewer?.isAdmin) && msg.toMemberId === 'admin';
          if (msg.toMemberId !== viewerId && msg.toMemberId !== 'all' && !matchesAdminAlias) {
            return false;
          }
        } else if (folder === 'sent') {
          if (msg.fromMemberId !== viewerId) return false;
        } else if (folder === 'starred') {
          if (!msg.starred) return false;
        }
        const matchesTerm = (term: string) =>
          msg.subject.toLowerCase().includes(term) ||
          msg.body.toLowerCase().includes(term) ||
          msg.fromName.toLowerCase().includes(term) ||
          msg.toName.toLowerCase().includes(term) ||
          (msg.toEmail ?? '').toLowerCase().includes(term) ||
          msg.tag.toLowerCase().includes(term);
        if (q && !matchesTerm(q)) return false;
        if (gq && !matchesTerm(gq)) return false;
        return true;
      })
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  }, [messages, folder, viewerId, viewer?.isAdmin, search, globalSearch]);

  const selectedMessage =
    visibleMessages.find((m) => m.id === selectedId) ?? visibleMessages[0] ?? null;

  const unreadCount = useMemo(
    () =>
      messages.filter(
        (m) =>
          !m.read &&
          (m.toMemberId === viewerId ||
            m.toMemberId === 'all' ||
            (Boolean(viewer?.isAdmin) && m.toMemberId === 'admin'))
      ).length,
    [messages, viewerId, viewer?.isAdmin]
  );

  const showComposeError = (err: unknown, options?: NormalizeErrorOptions) => {
    const normalized = onReportError
      ? onReportError(err, options)
      : normalizeAppError(err, options);
    setComposeError(normalized);
  };

  const handleCompose = (e: React.FormEvent) => {
    e.preventDefault();
    setComposeError(null);
    if (!subject.trim() || !body.trim() || !viewer) {
      showComposeError('Please enter both a subject and message body before sending.', {
        category: 'validation',
      });
      return;
    }

    const recipient =
      toMemberId === 'all'
        ? {
            id: 'all',
            name: isSysAdmin ? 'All Assigned Household Admins' : 'All Household',
            email: undefined,
          }
        : members.find((m) => m.id === toMemberId) ?? {
            id: 'all',
            name: isSysAdmin ? 'All Assigned Household Admins' : 'All Household',
            email: undefined,
          };

    onSendMessage({
      fromMemberId: viewer.id,
      fromName: viewer.name,
      toMemberId: recipient.id,
      toName: recipient.name,
      deliveryChannel: 'In-App',
      subject: subject.trim(),
      body: body.trim(),
      tag,
    });
    setSubject('');
    setBody('');
    setSentFeedback(`Message sent to ${recipient.name}.`);
    setTimeout(() => setSentFeedback(null), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Household Notes &amp; Utility Notices · {unreadCount} Unread
              {viewer ? ` · ${viewer.email}` : ''}
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📬 Personal Mailbox &amp; Inbox
            </h1>
          </div>
        </div>

      </div>

      {/* Compose Message */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
              <PenSquare className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                ✉️ Compose Household Message
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isSysAdmin ? (
                  <>
                    Sending internally as{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      System Administrator
                    </strong>{' '}
                    · Scope restricted to Assigned Household Admins only
                  </>
                ) : (
                  <>
                    Sending internally as{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{viewer?.name}</strong> ·
                    Internal household &amp; System Administrator messaging only
                  </>
                )}
              </p>
            </div>
          </div>

          {sentFeedback && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {sentFeedback}
            </span>
          )}
        </div>

        <div className="mt-3">
          <ErrorDisplay
            error={composeError}
            onDismiss={() => setComposeError(null)}
            variant="banner"
          />
        </div>

        <form onSubmit={handleCompose} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label htmlFor="msg-to" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Recipient
            </label>
            <select
              id="msg-to"
              value={toMemberId}
              onChange={(e) => {
                setToMemberId(e.target.value);
                setComposeError(null);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="all">
                All Household
              </option>
              {members
                .filter((m) => m.id !== viewerId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {formatMailboxLabel(m)}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="msg-tag" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Category Tag
            </label>
            <select
              id="msg-tag"
              value={tag}
              onChange={(e) => setTag(e.target.value as MailboxMessage['tag'])}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="Family">🏡 Family</option>
              <option value="Utility Notice">⚡ Utility Notice</option>
              <option value="School">🎒 School</option>
              <option value="Reminder">⏰ Reminder</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="msg-subject" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Subject
            </label>
            <input
              id="msg-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. UEDCL meter token shared"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="msg-body" className="sr-only">
              Message body
            </label>
            <textarea
              id="msg-body"
              rows={2}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your note to the household..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Send Message</span>
            </button>
          </div>
        </form>
      </section>

      {/* Mailbox Split Pane */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
              {(['inbox', 'sent', 'starred'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFolder(f)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                    folder === f
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {FOLDER_EMOJI[f]} {f}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[140px]">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search mail..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 pl-8 pr-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {visibleMessages.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No messages in {folder}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleMessages.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                const senderMember = members.find((m) => m.id === msg.fromMemberId);
                const isExternalMsg = Boolean(
                  msg.isExternal ||
                    msg.toMemberId === 'external' ||
                    msg.deliveryChannel === 'External Email'
                );
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(msg.id);
                      if (!msg.read) onToggleRead(msg.id);
                    }}
                    className={`w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-teal-50/60 dark:bg-teal-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-2 truncate ${
                          msg.read
                            ? 'font-medium text-slate-700 dark:text-slate-300'
                            : 'font-bold text-slate-950 dark:text-white'
                        }`}
                      >
                        {senderMember && <MemberAvatar member={senderMember} size="xs" showOnlineStatus />}
                        <span className="truncate">
                          {isExternalMsg ? '🌐' : msg.read ? '📩' : '📨'} {msg.fromName} →{' '}
                          {msg.toName}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        {msg.sentAt.slice(0, 10)}
                      </span>
                    </div>
                    <p
                      className={`mt-1 truncate text-xs ${
                        msg.read ? 'text-slate-700 dark:text-slate-300' : 'font-semibold text-slate-950 dark:text-white'
                      }`}
                    >
                      {msg.subject}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {TAG_EMOJI[msg.tag]} {msg.tag}
                      {msg.householdName ? ` · 🏡 ${msg.householdName}` : ''}
                      {isExternalMsg ? ' · 🌐 External Email' : ''}
                      {msg.toEmail ? ` · ✉️ ${msg.toEmail}` : ''} · {msg.body}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          {selectedMessage ? (
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div className="flex items-start gap-3 min-w-0">
                  {(() => {
                    const senderMember = members.find(
                      (m) => m.id === selectedMessage.fromMemberId
                    );
                    const senderOnline = isMemberEffectivelyOnline(senderMember);
                    return (
                      <>
                        <MemberAvatar
                          member={senderMember}
                          size="md"
                          showOnlineStatus={Boolean(senderMember)}
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {TAG_EMOJI[selectedMessage.tag]} {selectedMessage.tag} ·{' '}
                            {selectedMessage.sentAt.replace('T', ' ').slice(0, 16)}
                            {selectedMessage.householdName && (
                              <span className="ml-2 rounded bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 dark:text-indigo-200">
                                {selectedMessage.householdName}
                              </span>
                            )}
                            {selectedMessage.deliveryChannel === 'Registered Mailbox' && (
                              <span className="ml-2 rounded bg-teal-100 dark:bg-teal-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900 dark:text-teal-200">
                                Registered Mailbox
                              </span>
                            )}
                          </p>
                          <h2 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                            {selectedMessage.subject}
                          </h2>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                            From{' '}
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {selectedMessage.fromName}
                            </span>
                            {senderMember && (
                              <span
                                title={formatFullLastSeenTooltip(senderMember.lastSeenAt)}
                                className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                                  senderOnline
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                ({senderOnline
                                  ? 'Online now'
                                  : `Last seen ${formatLastSeenTimestamp(senderMember.lastSeenAt)}`})
                              </span>
                            )}{' '}
                            to{' '}
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {selectedMessage.toName}
                            </span>
                            {selectedMessage.toEmail && (
                              <span className="ml-1.5 font-mono text-[11px] text-teal-800 dark:text-teal-300">
                                ({selectedMessage.toEmail})
                              </span>
                            )}
                            {selectedMessage.replyTo && (
                              <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                · Reply-To: <span className="font-mono">{selectedMessage.replyTo}</span>
                              </span>
                            )}
                          </p>
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onStartVideoCall && (() => {
                    const senderMember = members.find(
                      (m) => m.id === selectedMessage.fromMemberId
                    );
                    if (!senderMember || senderMember.id === viewerId) return null;
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartVideoCall(senderMember, 'audio')}
                          aria-label={`Audio call ${senderMember.name}`}
                          title={`In-app audio call ${senderMember.name}`}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2 py-1 text-[11px] font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-900 hover:text-white dark:hover:bg-teal-700 transition-colors"
                        >
                          <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Call</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartVideoCall(senderMember, 'video')}
                          aria-label={`Video call ${senderMember.name}`}
                          title={`In-app video call ${senderMember.name}`}
                          className="inline-flex items-center gap-1 rounded-md bg-teal-900 dark:bg-teal-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Video</span>
                        </button>
                      </>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => onToggleStar(selectedMessage.id)}
                    aria-label="Toggle star"
                    className={`rounded-md p-1.5 transition-colors ${
                      selectedMessage.starred
                        ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/60'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Star className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleRead(selectedMessage.id)}
                    title={selectedMessage.read ? 'Mark as unread' : 'Mark as read'}
                    className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <MailOpen className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMessage(selectedMessage.id)}
                    aria-label="Delete message"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {selectedMessage.body}
              </div>

              {selectedMessage.inviteLink && (() => {
                const targetMember = members.find(
                  (m) => m.id === (selectedMessage.inviteMemberId ?? selectedMessage.toMemberId)
                );
                const recipientEmail =
                  selectedMessage.toEmail ??
                  (isRegisteredEmail(targetMember?.email) ? targetMember?.email : undefined);

                return (
                  <div className="mt-5 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/35 p-4 space-y-3">
                    <div>
                      <p className="font-display text-xs font-bold text-teal-950 dark:text-teal-200">
                        🔑 Household Login Details
                      </p>
                      {recipientEmail && (
                        <p className="mt-0.5 text-[11px] font-medium text-teal-800 dark:text-teal-300">
                          Registered Email:{' '}
                          <span className="font-mono font-semibold">{recipientEmail}</span>
                        </p>
                      )}
                      <p className="mt-1 break-all font-mono text-[11px] text-teal-900 dark:text-teal-300">
                        {selectedMessage.inviteLink}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onAcceptInvitationLink && selectedMessage.inviteToken && (
                        <button
                          type="button"
                          onClick={() =>
                            onAcceptInvitationLink(
                              selectedMessage.inviteToken ?? '',
                              selectedMessage.inviteMemberId
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open Sign-In</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(selectedMessage.inviteLink ?? '');
                            setCopiedInviteId(selectedMessage.id);
                            window.setTimeout(() => setCopiedInviteId(null), 2200);
                          } catch {
                            // Clipboard unavailable
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100/60 dark:hover:bg-slate-700 transition-colors"
                      >
                        {copiedInviteId === selectedMessage.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy App URL</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
            <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a message from the left to read its contents.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
