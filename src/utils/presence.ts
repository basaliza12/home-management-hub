import { FamilyMember } from '../types/hub';

/**
 * Treat a member marked `isOnline: true` as offline if no heartbeat/activity
 * has been recorded for more than 6 minutes (5-min auto-signout + 1-min grace).
 */
export const PRESENCE_STALE_THRESHOLD_MS = 6 * 60 * 1000;

export function isMemberEffectivelyOnline(
  member?: Pick<FamilyMember, 'isOnline' | 'lastSeenAt'> | null,
  nowMs: number = Date.now()
): boolean {
  if (!member?.isOnline) return false;
  if (!member.lastSeenAt) return true;
  const lastSeenMs = Date.parse(member.lastSeenAt);
  if (!Number.isFinite(lastSeenMs)) return true;
  return nowMs - lastSeenMs <= PRESENCE_STALE_THRESHOLD_MS;
}

export function formatLastSeenTimestamp(
  iso?: string,
  nowMs: number = Date.now()
): string {
  if (!iso) return 'Never signed in';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Never signed in';

  const diffMs = Math.max(0, nowMs - ts);
  const diffMins = Math.floor(diffMs / 60_000);

  if (diffMs < 60_000) {
    return 'Just now';
  }
  if (diffMins < 60) {
    return `${diffMins}m ago`;
  }

  const date = new Date(ts);
  const nowDate = new Date(nowMs);
  const timeStr = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (date.toDateString() === nowDate.toDateString()) {
    const diffHours = Math.floor(diffMins / 60);
    return diffHours <= 4
      ? `${diffHours}h ago (${timeStr})`
      : `Today at ${timeStr}`;
  }

  const yesterday = new Date(nowDate);
  yesterday.setDate(nowDate.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Yesterday at ${timeStr}`;
  }

  const dateStr =
    date.getFullYear() === nowDate.getFullYear()
      ? date.toLocaleDateString([], { month: 'short', day: 'numeric' })
      : date.toLocaleDateString([], {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });

  return `${dateStr} at ${timeStr}`;
}

export function formatFullLastSeenTooltip(iso?: string): string {
  if (!iso) return 'No sign-in activity recorded yet';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'No sign-in activity recorded yet';
  return new Date(ts).toLocaleString([], {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getMemberPresenceLabel(
  member?: Pick<FamilyMember, 'isOnline' | 'lastSeenAt'> | null,
  nowMs: number = Date.now()
): string {
  if (isMemberEffectivelyOnline(member, nowMs)) {
    return 'Online · Active now';
  }
  if (member?.lastSeenAt) {
    return `Offline · Last seen ${formatLastSeenTimestamp(member.lastSeenAt, nowMs)}`;
  }
  return 'Offline · Never signed in';
}
