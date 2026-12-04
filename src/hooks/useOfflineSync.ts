import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HubState } from '../types/hub';
import {
  detectPlatformLabel,
  getOrCreateDeviceId,
  getStoredDeviceName,
  saveStoredDeviceName,
} from '../utils/deviceSync';

const OFFLINE_QUEUE_KEY = 'home_management_hub_offline_queue_v1';
const STORAGE_KEY = 'home_management_hub_state_v1';
const SYNC_CHANNEL_NAME = 'home_management_hub_sync_v1';

interface OfflineQueueSnapshot {
  unsyncedChanges: number;
  lastModifiedOfflineAt: string | null;
  lastSyncedAt: string | null;
}

function readOfflineQueue(): OfflineQueueSnapshot {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) {
      return {
        unsyncedChanges: 0,
        lastModifiedOfflineAt: null,
        lastSyncedAt: typeof navigator !== 'undefined' && navigator.onLine ? new Date().toISOString() : null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<OfflineQueueSnapshot>;
    return {
      unsyncedChanges: typeof parsed.unsyncedChanges === 'number' ? parsed.unsyncedChanges : 0,
      lastModifiedOfflineAt: parsed.lastModifiedOfflineAt ?? null,
      lastSyncedAt:
        parsed.lastSyncedAt ??
        (typeof navigator !== 'undefined' && navigator.onLine ? new Date().toISOString() : null),
    };
  } catch {
    return {
      unsyncedChanges: 0,
      lastModifiedOfflineAt: null,
      lastSyncedAt: null,
    };
  }
}

function writeOfflineQueue(snapshot: OfflineQueueSnapshot): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore localStorage quota errors gracefully
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function useOfflineSync(
  state: HubState,
  onExternalSync?: (nextState: HubState) => void
) {
  const isOnline = useOnlineStatus();
  const [queue, setQueue] = useState<OfflineQueueSnapshot>(() => readOfflineQueue());
  const [justSyncedCount, setJustSyncedCount] = useState<number>(0);
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const platformLabel = useMemo(() => detectPlatformLabel(), []);
  const [deviceName, setDeviceNameState] = useState<string>(() => getStoredDeviceName());
  const isFirstRender = useRef(true);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const suppressBroadcastRef = useRef(false);
  const currentHouseholdIdRef = useRef<string>(state.preferences?.householdId ?? 'hh-primary');
  currentHouseholdIdRef.current = state.preferences?.householdId ?? 'hh-primary';

  const setDeviceName = useCallback((name: string) => {
    const saved = saveStoredDeviceName(name);
    setDeviceNameState(saved);
    return saved;
  }, []);

  useEffect(() => {
    writeOfflineQueue(queue);
  }, [queue]);

  // Set up cross-tab / cross-window synchronization via BroadcastChannel & storage events
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channelRef.current = bc;
      bc.onmessage = (event) => {
        const payload = event.data as {
          type?: string;
          sourceDeviceId?: string;
          syncedAt?: string;
          householdId?: string;
        };
        if (payload?.type === 'STATE_UPDATED') {
          try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw) as HubState;
            const incomingHouseholdId = parsed.preferences?.householdId ?? 'hh-primary';
            if (incomingHouseholdId !== currentHouseholdIdRef.current) {
              return;
            }
            suppressBroadcastRef.current = true;
            onExternalSync?.(parsed);
            setQueue((prev) => ({
              ...prev,
              lastSyncedAt: payload.syncedAt ?? new Date().toISOString(),
            }));
          } catch {
            // Ignore malformed external storage payloads
          }
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as HubState;
          const incomingHouseholdId = parsed.preferences?.householdId ?? 'hh-primary';
          if (incomingHouseholdId !== currentHouseholdIdRef.current) {
            return;
          }
          suppressBroadcastRef.current = true;
          onExternalSync?.(parsed);
          setQueue((prev) => ({
            ...prev,
            lastSyncedAt: parsed.lastSyncedAt ?? new Date().toISOString(),
          }));
        } catch {
          // Ignore malformed storage payload
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, [onExternalSync]);

  // Track offline mutations or broadcast online sync updates
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (suppressBroadcastRef.current) {
      suppressBroadcastRef.current = false;
      return;
    }

    if (!isOnline) {
      setQueue((prev) => ({
        ...prev,
        unsyncedChanges: prev.unsyncedChanges + 1,
        lastModifiedOfflineAt: new Date().toISOString(),
      }));
    } else {
      const nowIso = new Date().toISOString();
      setQueue((prev) => ({
        ...prev,
        lastSyncedAt: nowIso,
      }));
      channelRef.current?.postMessage({
        type: 'STATE_UPDATED',
        sourceDeviceId: deviceId,
        syncedAt: nowIso,
      });
    }
  }, [state, isOnline, deviceId]);

  // Automatically reconcile queued offline edits once connectivity returns
  useEffect(() => {
    if (!isOnline || queue.unsyncedChanges === 0) return;

    const syncedCount = queue.unsyncedChanges;
    const timer = window.setTimeout(() => {
      const nowIso = new Date().toISOString();
      setQueue((prev) => ({
        unsyncedChanges: 0,
        lastModifiedOfflineAt: prev.lastModifiedOfflineAt,
        lastSyncedAt: nowIso,
      }));
      setJustSyncedCount(syncedCount);
      channelRef.current?.postMessage({
        type: 'STATE_UPDATED',
        sourceDeviceId: deviceId,
        syncedAt: nowIso,
      });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [isOnline, queue.unsyncedChanges, deviceId]);

  useEffect(() => {
    if (justSyncedCount <= 0) return;
    const clearTimer = window.setTimeout(() => setJustSyncedCount(0), 4000);
    return () => window.clearTimeout(clearTimer);
  }, [justSyncedCount]);

  const markLocalChangesSynced = useCallback(() => {
    const count = queue.unsyncedChanges;
    const nowIso = new Date().toISOString();
    setQueue((prev) => ({
      unsyncedChanges: 0,
      lastModifiedOfflineAt: prev.lastModifiedOfflineAt,
      lastSyncedAt: nowIso,
    }));
    if (count > 0) setJustSyncedCount(count);
    channelRef.current?.postMessage({
      type: 'STATE_UPDATED',
      sourceDeviceId: deviceId,
      syncedAt: nowIso,
    });
    return nowIso;
  }, [queue.unsyncedChanges, deviceId]);

  return {
    isOnline,
    unsyncedChanges: queue.unsyncedChanges,
    lastModifiedOfflineAt: queue.lastModifiedOfflineAt,
    lastSyncedAt: queue.lastSyncedAt,
    justSyncedCount,
    deviceId,
    deviceName,
    setDeviceName,
    platformLabel,
    markLocalChangesSynced,
  };
}
