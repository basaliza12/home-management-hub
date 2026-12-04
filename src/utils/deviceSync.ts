import { DeviceSyncRecord, FamilyMember } from '../types/hub';

const DEVICE_ID_KEY = 'home_hub_device_id_v1';
const DEVICE_NAME_KEY = 'home_hub_device_name_v1';

export function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent;
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
    ? 'Chrome'
    : ua.includes('Firefox/')
    ? 'Firefox'
    : ua.includes('Safari/')
    ? 'Safari'
    : 'Browser';

  const os = /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
    ? 'Android'
    : /Mac OS X/i.test(ua)
    ? 'macOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : 'Desktop';

  return `${browser} · ${os}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev-browser-1';
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return 'dev-browser-1';
  }
}

export function getStoredDeviceName(): string {
  const fallback = `This Device (${detectPlatformLabel()})`;
  if (typeof window === 'undefined') return fallback;
  try {
    return localStorage.getItem(DEVICE_NAME_KEY) || fallback;
  } catch {
    return fallback;
  }
}

export function saveStoredDeviceName(name: string): string {
  const cleaned = name.trim() || `This Device (${detectPlatformLabel()})`;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(DEVICE_NAME_KEY, cleaned);
    } catch {
      // Ignore storage errors gracefully
    }
  }
  return cleaned;
}

export function createSeedDeviceSyncs(
  members: FamilyMember[],
  baseDate = new Date()
): DeviceSyncRecord[] {
  const ts = (minutesAgo: number) =>
    new Date(baseDate.getTime() - minutesAgo * 60 * 1000).toISOString();

  const defaults: Array<{
    memberMatch: (m: FamilyMember) => boolean;
    deviceId: string;
    deviceName: string;
    platform: string;
    minutesAgo: number;
  }> = [
    {
      memberMatch: (m) => m.id === 'mem-1' || Boolean(m.isAdmin),
      deviceId: 'dev-seed-dad-phone',
      deviceName: "Dad's Mobile Phone",
      platform: 'Chrome · Android',
      minutesAgo: 2,
    },
    {
      memberMatch: (m) =>
        m.id === 'mem-2' || (m.accountLabel ?? '').toLowerCase().includes('mum'),
      deviceId: 'dev-seed-mum-tablet',
      deviceName: "Mum's Family Tablet",
      platform: 'Safari · iOS',
      minutesAgo: 9,
    },
    {
      memberMatch: (m) => m.id === 'mem-3',
      deviceId: 'dev-seed-daniel-laptop',
      deviceName: "Daniel's Study Laptop",
      platform: 'Chrome · Windows',
      minutesAgo: 28,
    },
    {
      memberMatch: (m) => m.id === 'mem-4',
      deviceId: 'dev-seed-home-hub',
      deviceName: 'Kitchen Shared Tablet',
      platform: 'PWA · Android',
      minutesAgo: 45,
    },
  ];

  const records: DeviceSyncRecord[] = [];
  for (const d of defaults) {
    const member = members.find(d.memberMatch);
    if (!member) continue;
    records.push({
      deviceId: d.deviceId,
      deviceName: d.deviceName,
      memberId: member.id,
      memberName: member.name,
      platform: d.platform,
      lastSyncedAt: ts(d.minutesAgo),
      status: 'Synced',
    });
  }
  return records;
}

export function upsertDeviceSyncRecord(
  records: DeviceSyncRecord[] | undefined,
  nextRecord: DeviceSyncRecord
): DeviceSyncRecord[] {
  const list = Array.isArray(records) ? records : [];
  const filtered = list.filter((r) => r.deviceId !== nextRecord.deviceId);
  return [nextRecord, ...filtered]
    .sort((a, b) => b.lastSyncedAt.localeCompare(a.lastSyncedAt))
    .slice(0, 12);
}

export function formatRelativeSyncTime(isoString?: string | null): string {
  if (!isoString) return 'Not synced yet';
  const ts = new Date(isoString).getTime();
  if (!Number.isFinite(ts)) return 'Not synced yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(isoString).toLocaleDateString();
}

export function formatExactSyncTimestamp(isoString?: string | null): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
