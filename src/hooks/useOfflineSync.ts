import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HubState } from '../types/hub';
import {
  detectPlatformLabel,
  getOrCreateDeviceId,
  getStoredDeviceName,
  saveStoredDeviceName,
} from '../utils/deviceSync';

const SYNC_CHANNEL_NAME = 'home_management_hub_sync_v1';

interface OfflineQueueSnapshot {
  unsyncedChanges: number;
  lastModifiedOfflineAt: string | null;
  lastSyncedAt: string | null;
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
  const [queue, setQueue] = useState<OfflineQueueSnapshot>(() => ({
    unsyncedChanges: 0,
    lastModifiedOfflineAt: null,
    lastSyncedAt:
      typeof navigator !== 'undefined' && navigator.onLine ? new Date().toISOString() : null,
  }));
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

  // Cross-tab BroadcastChannel synchronization without localStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;

    const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channelRef.current = bc;
    bc.onmessage = (event) => {
      const payload = event.data as {
        type?: string;
        sourceDeviceId?: string;
        syncedAt?: string;
        householdId?: string;
        state?: HubState;
      };
      if (payload?.type === 'STATE_UPDATED' && payload.state) {
        const incomingHouseholdId = payload.state.preferences?.householdId ?? 'hh-primary';
        if (incomingHouseholdId !== currentHouseholdIdRef.current) {
          return;
        }
        suppressBroadcastRef.current = true;
        onExternalSync?.(payload.state);
        setQueue((prev) => ({
          ...prev,
          lastSyncedAt: payload.syncedAt ?? new Date().toISOString(),
        }));
      }
    };

    return () => {
      bc.close();
      channelRef.current = null;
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
        householdId: currentHouseholdIdRef.current,
        state,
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
        householdId: currentHouseholdIdRef.current,
        state,
      });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [isOnline, queue.unsyncedChanges, deviceId, state]);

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
      householdId: currentHouseholdIdRef.current,
      state,
    });
    return nowIso;
  }, [queue.unsyncedChanges, deviceId, state]);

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
