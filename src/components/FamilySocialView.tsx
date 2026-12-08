import {
  Camera,
  Heart,
  ImagePlus,
  Megaphone,
  MessageCircle,
  PhoneCall,
  Pin,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FamilyAnnouncement, FamilyMember, SocialPost } from '../types/hub';
import { isSystemAdminMember } from '../utils/auth';
import { readFileAsSocialPhoto } from '../utils/storage';
import { ErrorDisplay } from './ErrorDisplay';
import { MemberAvatar } from './MemberAvatar';

interface FamilySocialViewProps {
  posts: SocialPost[];
  announcements: FamilyAnnouncement[];
  members: FamilyMember[];
  activeMember?: FamilyMember;
  globalSearch?: string;
  onAddPost: (input: {
    content: string;
    photoUrl?: string;
    photoCaption?: string;
    topic?: SocialPost['topic'];
  }) => void;
  onToggleLikePost: (postId: string) => void;
  onAddComment: (postId: string, text: string) => void;
  onDeletePost: (postId: string) => void;
  onAddAnnouncement: (input: Omit<FamilyAnnouncement, 'id' | 'createdAt'>) => void;
  onTogglePinAnnouncement: (id: string) => void;
  onDeleteAnnouncement: (id: string) => void;
  onStartVideoCall?: (member: FamilyMember, mode?: 'audio' | 'video') => void;
}

const TOPICS: NonNullable<SocialPost['topic']>[] = [
  'Family Life',
  'Celebration',
  'Faith & Reflection',
  'Kitchen & Garden',
  'General',
];

const TOPIC_EMOJI: Record<NonNullable<SocialPost['topic']>, string> = {
  'Family Life': '🏡',
  Celebration: '🎉',
  'Faith & Reflection': '✝️',
  'Kitchen & Garden': '🌿',
  General: '💬',
};

function formatPostTime(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function FamilySocialView({
  posts,
  announcements,
  members,
  activeMember,
  globalSearch = '',
  onAddPost,
  onToggleLikePost,
  onAddComment,
  onDeletePost,
  onAddAnnouncement,
  onTogglePinAnnouncement,
  onDeleteAnnouncement,
  onStartVideoCall,
}: FamilySocialViewProps) {
  const householdRoster = useMemo(
    () => members.filter((m) => !isSystemAdminMember(m)),
    [members]
  );

  // Family Announcements composer state
  const [showAnnouncementComposer, setShowAnnouncementComposer] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annAuthor, setAnnAuthor] = useState(
    activeMember?.role === 'System Administrator'
      ? householdRoster[0]?.name ?? 'Head of Household'
      : activeMember?.name ?? 'Head of Household'
  );
  const [annPinned, setAnnPinned] = useState(false);

  useEffect(() => {
    const preferredAuthor =
      activeMember?.role === 'System Administrator'
        ? householdRoster[0]?.name
        : activeMember?.name;
    if (
      annAuthor === 'Head of Household' ||
      (householdRoster.length > 0 && !householdRoster.some((m) => m.name === annAuthor))
    ) {
      if (preferredAuthor) setAnnAuthor(preferredAuthor);
    }
  }, [activeMember, householdRoster, annAuthor]);

  const [topicFilter, setTopicFilter] = useState<'All' | NonNullable<SocialPost['topic']>>('All');
  const [content, setContent] = useState('');
  const [topic, setTopic] = useState<NonNullable<SocialPost['topic']>>('Family Life');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [photoCaption, setPhotoCaption] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const sortedAnnouncements = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return [...announcements]
      .filter((a) => {
        if (!gq) return true;
        return (
          a.title.toLowerCase().includes(gq) ||
          a.message.toLowerCase().includes(gq) ||
          a.author.toLowerCase().includes(gq)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [announcements, globalSearch]);

  const handleSubmitAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    onAddAnnouncement({
      title: annTitle.trim(),
      message: annMessage.trim(),
      author: annAuthor || 'Head of Household',
      pinned: annPinned,
    });
    setAnnTitle('');
    setAnnMessage('');
    setAnnPinned(false);
    setShowAnnouncementComposer(false);
  };

  const visiblePosts = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return [...posts]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((p) => {
        if (topicFilter !== 'All' && (p.topic ?? 'General') !== topicFilter) return false;
        if (gq) {
          return (
            p.content.toLowerCase().includes(gq) ||
            p.authorName.toLowerCase().includes(gq) ||
            (p.photoCaption ?? '').toLowerCase().includes(gq) ||
            (p.topic ?? '').toLowerCase().includes(gq) ||
            p.comments.some(
              (c) =>
                c.text.toLowerCase().includes(gq) ||
                c.authorName.toLowerCase().includes(gq)
            )
          );
        }
        return true;
      });
  }, [posts, topicFilter, globalSearch]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadBusy(true);
    try {
      const dataUrl = await readFileAsSocialPhoto(file);
      setPhotoUrl(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach photo.');
    } finally {
      setUploadBusy(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!content.trim() && !photoUrl) {
      setErrorMsg('Write a thought or attach a family photo before posting.');
      return;
    }
    onAddPost({
      content: content.trim(),
      photoUrl,
      photoCaption: photoUrl && photoCaption.trim() ? photoCaption.trim() : undefined,
      topic,
    });
    setContent('');
    setPhotoUrl(undefined);
    setPhotoCaption('');
  };

  const handleCommentSubmit = (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    const draft = (commentDrafts[postId] ?? '').trim();
    if (!draft) return;
    onAddComment(postId, draft);
    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
  };

  const photoCount = useMemo(() => posts.filter((p) => Boolean(p.photoUrl)).length, [posts]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {announcements.length} Announcement{announcements.length === 1 ? '' : 's'} · {posts.length} Family Update
              {posts.length === 1 ? '' : 's'} · {photoCount} Shared Photo
              {photoCount === 1 ? '' : 's'} · Private to Your Household
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📸 Family Social Feed &amp; Photo Moments
            </h1>
          </div>
        </div>
      </div>

      {/* Family Announcements Widget */}
      <section
        aria-label="Family Announcements"
        className="rounded-xl border border-teal-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-teal-100 dark:border-slate-800 bg-gradient-to-r from-teal-50/90 via-white to-sky-50/70 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-900 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-900 text-white shrink-0">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                <span className="font-mono tabular-nums">{announcements.length}</span> Active Notice
                {announcements.length === 1 ? '' : 's'}
              </p>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                📢 Family Announcements
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAnnouncementComposer((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showAnnouncementComposer ? 'Cancel' : 'Add Notice'}</span>
          </button>
        </div>

        <div className="p-6">
          {showAnnouncementComposer && (
            <form
              onSubmit={handleSubmitAnnouncement}
              className="mb-5 space-y-3 rounded-lg border border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/30 p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ann-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Announcement Title
                  </label>
                  <input
                    id="ann-title"
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="e.g. Saturday Family Clean-Up"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ann-author" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Posted By
                  </label>
                  <select
                    id="ann-author"
                    value={annAuthor}
                    onChange={(e) => setAnnAuthor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  >
                    {(householdRoster.length > 0 ? householdRoster : members).map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.accountLabel ? `${m.name} (${m.accountLabel})` : m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ann-message" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Message
                </label>
                <textarea
                  id="ann-message"
                  required
                  rows={3}
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  placeholder="Share an update, reminder, or celebration with the family..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annPinned}
                    onChange={(e) => setAnnPinned(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-teal-900 focus:ring-teal-800"
                  />
                  <span>📌 Pin announcement to top</span>
                </label>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                >
                  Publish Announcement
                </button>
              </div>
            </form>
          )}

          {sortedAnnouncements.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No family announcements posted yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {sortedAnnouncements.map((ann) => (
                <article
                  key={ann.id}
                  className={`rounded-lg border p-4 transition-colors ${
                    ann.pinned
                      ? 'border-teal-200 dark:border-teal-800/70 bg-teal-50/45 dark:bg-teal-950/35'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{ann.author}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(ann.createdAt).toLocaleDateString()}
                        </span>
                        {ann.pinned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-teal-900 dark:text-teal-300">
                              <Pin className="h-3 w-3" aria-hidden="true" />
                              Pinned
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ann.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">{ann.message}</p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePinAnnouncement(ann.id)}
                        title={ann.pinned ? 'Unpin announcement' : 'Pin announcement'}
                        aria-label={ann.pinned ? `Unpin ${ann.title}` : `Pin ${ann.title}`}
                        className={`rounded p-1.5 transition-colors ${
                          ann.pinned
                            ? 'text-teal-900 dark:text-teal-200 bg-teal-100 dark:bg-teal-900/60 hover:bg-teal-200/70 dark:hover:bg-teal-800/70'
                            : 'text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAnnouncement(ann.id)}
                        aria-label={`Delete ${ann.title}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Share a View / Photo Composer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <MemberAvatar member={activeMember} size="sm" />
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Share a Family View or Photo Moment
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Posting as {activeMember?.name ?? 'Household Member'}
            </p>
          </div>
        </div>

        {errorMsg && (
          <ErrorDisplay
            error={errorMsg}
            onDismiss={() => setErrorMsg(null)}
            variant="banner"
            className="mt-3"
          />
        )}

        <form onSubmit={handleCreatePost} className="mt-4 space-y-3">
          <textarea
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Share a reflection, family milestone, weekend update, or kitchen win..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />

          {photoUrl && (
            <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
              <button
                type="button"
                onClick={() => {
                  setPhotoUrl(undefined);
                  setPhotoCaption('');
                }}
                aria-label="Remove attached photo"
                className="absolute right-4 top-4 rounded-full bg-slate-900/75 p-1.5 text-white hover:bg-slate-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <img
                src={photoUrl}
                alt={photoCaption || 'Attached family photo preview'}
                className="max-h-72 w-full rounded-lg object-cover"
              />
              <input
                type="text"
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                placeholder="Add an optional photo caption..."
                className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors">
                <ImagePlus className="h-3.5 w-3.5 text-teal-800 dark:text-teal-400" aria-hidden="true" />
                <span>{uploadBusy ? 'Processing...' : photoUrl ? 'Change Photo' : 'Attach Photo'}</span>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              <select
                aria-label="Select post topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value as NonNullable<SocialPost['topic']>)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {TOPIC_EMOJI[t]} {t}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={uploadBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Share with Family</span>
            </button>
          </div>
        </form>
      </section>

      {/* Topic Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(['All', ...TOPICS] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTopicFilter(t)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              topicFilter === t
                ? 'bg-teal-900 text-white font-semibold dark:bg-teal-700'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {t === 'All' ? 'All Moments' : `${TOPIC_EMOJI[t]} ${t}`}
          </button>
        ))}
      </div>

      {/* Feed List */}
      {visiblePosts.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <Camera className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            No family posts yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Be the first to share a reflection, announcement, or household photo above.
          </p>
        </section>
      ) : (
        <div className="space-y-5">
          {visiblePosts.map((post) => {
            const authorMember = members.find((m) => m.id === post.authorId);
            const hasLiked = activeMember
              ? post.likedByMemberIds.includes(activeMember.id)
              : false;
            const canDelete =
              Boolean(activeMember?.isAdmin) || activeMember?.id === post.authorId;
            const postTopic = post.topic ?? 'General';

            return (
              <article
                key={post.id}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatar
                      member={
                        authorMember ?? {
                          name: post.authorName,
                          role: 'Parent',
                        }
                      }
                      size="md"
                      showOnlineStatus={Boolean(authorMember)}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {post.authorName}
                        </p>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {TOPIC_EMOJI[postTopic]} {postTopic}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {formatPostTime(post.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onStartVideoCall && authorMember && authorMember.id !== activeMember?.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartVideoCall(authorMember, 'audio')}
                          aria-label={`Audio call ${authorMember.name}`}
                          title={`In-app audio call ${authorMember.name}`}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2 py-1 text-[11px] font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-900 hover:text-white dark:hover:bg-teal-700 transition-colors"
                        >
                          <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Call</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartVideoCall(authorMember, 'video')}
                          aria-label={`Video call ${authorMember.name}`}
                          title={`In-app video call ${authorMember.name}`}
                          className="inline-flex items-center gap-1 rounded-md bg-teal-900 dark:bg-teal-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Video</span>
                        </button>
                      </>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeletePost(post.id)}
                        aria-label="Delete post"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {post.content && (
                  <p className="px-5 pb-3 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                    {post.content}
                  </p>
                )}

                {post.photoUrl && (
                  <div className="px-5 pb-3">
                    <img
                      src={post.photoUrl}
                      alt={post.photoCaption || `Photo shared by ${post.authorName}`}
                      className="max-h-[420px] w-full rounded-xl border border-slate-200 object-cover dark:border-slate-800"
                    />
                    {post.photoCaption && (
                      <p className="mt-1.5 text-xs italic text-slate-500 dark:text-slate-400">
                        {post.photoCaption}
                      </p>
                    )}
                  </div>
                )}

                {/* Reaction & Comments Footer */}
                <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/40 space-y-3">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onToggleLikePost(post.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                        hasLiked
                          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${hasLiked ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                      <span className="font-mono tabular-nums">{post.likedByMemberIds.length}</span>
                      <span>{post.likedByMemberIds.length === 1 ? 'Like' : 'Likes'}</span>
                    </button>

                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="font-mono tabular-nums">{post.comments.length}</span>
                      <span>{post.comments.length === 1 ? 'Comment' : 'Comments'}</span>
                    </span>
                  </div>

                  {post.comments.length > 0 && (
                    <div className="space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                      {post.comments.map((comment) => (
                        <div
                          key={comment.id}
                          className="rounded-lg bg-white px-3 py-2 text-xs dark:bg-slate-900"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {comment.authorName}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-slate-400">
                              {formatPostTime(comment.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-700 dark:text-slate-300">{comment.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => handleCommentSubmit(e, post.id)}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={commentDrafts[post.id] ?? ''}
                      onChange={(e) =>
                        setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                      }
                      placeholder="Write a warm family comment..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-600"
                    >
                      Reply
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
