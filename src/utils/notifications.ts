import {
  FamilyMember,
  MemberNotification,
  MemberNotificationPrefs,
  NotificationCategory,
} from '../types/hub';

export const NOTIFICATION_CATEGORY_META: Record<
  NotificationCategory,
  { label: string; emoji: string }
> = {
  announcement: { label: 'Family Announcements', emoji: '📢' },
  request: { label: 'Household Requests & Shopping', emoji: '📋' },
  bill: { label: 'Bills & Utilities', emoji: '🧾' },
  budget: { label: 'Monthly Budget Alerts (>80%)', emoji: '💰' },
  meal: { label: 'Meal Plans & Validation', emoji: '🍽️' },
  task: { label: 'Household Tasks', emoji: '✅' },
  calendar: { label: 'Calendar & Birthdays', emoji: '📅' },
  mailbox: { label: 'Personal Mailbox', emoji: '📬' },
  inventory: { label: 'Inventory & Low Stock', emoji: '📦' },
  security: { label: 'Account & Invitations', emoji: '🔐' },
  social: { label: 'Family Social Feed', emoji: '📸' },
};

export function createDefaultNotificationPrefs(): MemberNotificationPrefs {
  return {
    enabled: true,
    browserPush: true,
    categories: {
      announcement: true,
      request: true,
      bill: true,
      budget: true,
      meal: true,
      task: true,
      calendar: true,
      mailbox: true,
      inventory: true,
      security: true,
      social: true,
    },
  };
}

export function getEffectiveNotificationPrefs(
  member?: FamilyMember
): MemberNotificationPrefs {
  const defaults = createDefaultNotificationPrefs();
  if (!member?.notificationPrefs) return defaults;
  return {
    enabled: member.notificationPrefs.enabled ?? true,
    browserPush: member.notificationPrefs.browserPush ?? true,
    categories: {
      ...defaults.categories,
      ...(member.notificationPrefs.categories ?? {}),
    },
  };
}

export function isNotificationVisibleToMember(
  notification: MemberNotification,
  member?: FamilyMember
): boolean {
  if (!member) return false;
  if (notification.dismissedByMemberIds?.includes(member.id)) return false;

  const isTarget =
    notification.recipientMemberIds === 'all' ||
    notification.recipientMemberIds.includes(member.id);
  if (!isTarget) return false;

  const prefs = getEffectiveNotificationPrefs(member);
  if (!prefs.enabled) return false;
  return prefs.categories[notification.category] !== false;
}

export function getNotificationsForMember(
  notifications: MemberNotification[],
  member?: FamilyMember
): MemberNotification[] {
  if (!member) return [];
  return notifications.filter((n) => isNotificationVisibleToMember(n, member));
}

export function getUnreadNotificationsForMember(
  notifications: MemberNotification[],
  member?: FamilyMember
): MemberNotification[] {
  if (!member) return [];
  return getNotificationsForMember(notifications, member).filter(
    (n) => !n.readByMemberIds.includes(member.id)
  );
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function sendBrowserNotification(
  title: string,
  body: string,
  tag?: string
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
    });
  } catch {
    // Ignore browser notification restrictions cleanly
  }
}

export function formatRelativeNotificationTime(isoString: string): string {
  const ts = new Date(isoString).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(isoString).toLocaleDateString();
}
