import { useState, useEffect, useEffectEvent, useCallback, useRef, startTransition } from 'react';
import type { AppStatus, ScanStatus } from '../../shared/types/index.js';
import { ApiError, fetchJson, postJson, isAbortError, apiErrorMessage } from './apiClient.js';
import { sequenceMapsChanged } from './cornerApi.js';
import { invalidateReferenceLaptimes } from './referenceApi.js';
import { setVehicleLogoSource } from './vehicles/vehicleLogosApi.js';
import { setVehicleOutlineSource } from './vehicles/vehicleOutlinesApi.js';
import { isDemoMode } from './anonymizeData.js';
import { useAppEvents } from './useAppEvents.js';

const SERVER_RETRY_MS = 2000;
/** An unreachable server is asked less and less often, down to once every 15 seconds. */
const SERVER_RETRY_MAX_MS = 15000;
/**
 * A server that stops answering is starting or restarting (the dev watcher restarts it on every server change) for this long: it is
 * asked every second and no error shows. Past it, the outage shows and the retries back off.
 */
const SERVER_START_GRACE_MS = 30_000;
const SERVER_START_RETRY_MS = 1000;

/** No answer from the server: the request failed, or the dev proxy answered for it (502, 504). */
function serverUnreachable(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 502 || error.status === 504;
}

const REFERENCE_SEEN_KEY = 'lmu.referenceUpdateSeen';

function readSeenReference(): string | null {
  try { return localStorage.getItem(REFERENCE_SEEN_KEY); } catch { return null; }
}

function writeSeenReference(completedAt: string): void {
  try { localStorage.setItem(REFERENCE_SEEN_KEY, completedAt); } catch { /* storage unavailable: the toast may show again */ }
}

/** Asks the server to scan the LMU folders for new results, replays and telemetry (a manual refresh). */
export function requestDirectoryScan(signal?: AbortSignal): Promise<unknown> {
  return postJson('/api/scan', {}, { signal });
}

export function serverRetryDelay(failures: number): number {
  return Math.min(SERVER_RETRY_MS * 2 ** Math.max(0, failures - 1), SERVER_RETRY_MAX_MS);
}

// Completion timestamps catch scans that start and finish between polls. Revisions also catch
// metadata and rain updates inside a replay, before the whole library finishes processing.
function snapshotKey(scan: ScanStatus): string {
  return JSON.stringify([scan.dataRevision, scan.finishedAt, scan.sessionScan?.finishedAt,
    scan.telemetryScan?.finishedAt, scan.referenceLaptimes?.completedAt, scan.sessionProjectionBackfill?.finishedAt]);
}

/** `onGameStarted`: LMU started and the auto-open setting asks for the live dashboard. */
export function useAppData({ onGameStarted }: { onGameStarted?: () => void } = {}) {
  const demoMode = isDemoMode();
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [replayScanStatus, setReplayScanStatus] = useState<ScanStatus | null>(null);
  const [referenceUpdateCount, setReferenceUpdateCount] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [dataError, setDataError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [gameRunning, setGameRunning] = useState(false);
  const mounted = useRef(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dataAbort = useRef<AbortController | null>(null);
  const scanAbort = useRef<AbortController | null>(null);
  const refreshAbort = useRef<AbortController | null>(null);
  const pollGeneration = useRef(0);
  const pollFailures = useRef(0);
  const unreachableSince = useRef<number | null>(null);
  const loaded = useRef(false);
  const loadedKey = useRef<string | null>(null);
  const referenceHandled = useRef<string | null>(null);

  const fetchData = useCallback(async (): Promise<boolean> => {
    dataAbort.current?.abort();
    const controller = new AbortController();
    dataAbort.current = controller;
    try {
      const statusData = await fetchJson<AppStatus>('/api/status', { signal: controller.signal });
      if (!mounted.current || controller.signal.aborted) return false;
      const nextLogoSource = `${statusData.serverInstanceId ?? ''}:${statusData.dataPlugin?.revision ?? ''}`;
      setVehicleLogoSource(nextLogoSource);
      setVehicleOutlineSource(nextLogoSource);
      setStatus(statusData);
      setRevision(value => value + 1);
      setDataError(null);
      loaded.current = true;
      startTransition(() => setLoading(false));
      return true;
    } catch (err: unknown) {
      if (mounted.current && !isAbortError(err) && !controller.signal.aborted) {
        setDataError(apiErrorMessage(err, 'Unable to refresh session data.'));
      }
      return false;
    }
  }, []);

  const startScanPolling = useCallback(() => {
    clearTimeout(pollTimer.current);
    scanAbort.current?.abort();
    dataAbort.current?.abort();
    const generation = ++pollGeneration.current;
    const poll = async (): Promise<void> => {
      if (!mounted.current || generation !== pollGeneration.current) return;
      const controller = new AbortController();
      scanAbort.current = controller;
      let retry = false;
      try {
        const scan = await fetchJson<ScanStatus>('/api/scan/status', { signal: controller.signal });
        if (!mounted.current || generation !== pollGeneration.current) return;
        pollFailures.current = 0;
        unreachableSince.current = null;
        setReplayScanStatus(scan);
        setStatusError(null);
        const reference = scan.referenceLaptimes;
        if (reference?.checked && reference.completedAt && reference.completedAt !== referenceHandled.current) {
          referenceHandled.current = reference.completedAt;
          if (reference.refreshed) invalidateReferenceLaptimes();
          const updatedCount = reference.diff?.updated.length ?? 0;
          if (updatedCount > 0 && readSeenReference() !== reference.completedAt) {
            writeSeenReference(reference.completedAt);
            setReferenceUpdateCount(updatedCount);
          }
        }
        const key = snapshotKey(scan);
        if (!loaded.current || key !== loadedKey.current) {
          const success = await fetchData();
          if (generation !== pollGeneration.current || !mounted.current) return;
          if (success) loadedKey.current = key;
          else retry = true;
        }
        const running = scan.running || scan.sessionScan?.running || scan.telemetryScan?.running ||
          scan.sessionProjectionBackfill?.running || (reference?.started && !reference.checked);
        // Work held for a game session waits for its end, which the server announces (scan-started): no polling meanwhile.
        const active = running || (!scan.heldForLiveSession && (scan.refreshQueued || scan.allComplete === false));
        if (active || retry) pollTimer.current = setTimeout(() => { void poll(); }, retry ? SERVER_RETRY_MS : 1000);
      } catch (err: unknown) {
        if (!mounted.current || generation !== pollGeneration.current || isAbortError(err)) return;
        // The last progress we saw is out of date once the server stops answering (a restart ends every scan).
        setReplayScanStatus(null);
        const now = Date.now();
        unreachableSince.current = serverUnreachable(err) ? unreachableSince.current ?? now : null;
        if (unreachableSince.current !== null && now - unreachableSince.current < SERVER_START_GRACE_MS) {
          pollTimer.current = setTimeout(() => { void poll(); }, SERVER_START_RETRY_MS);
          return;
        }
        pollFailures.current += 1;
        setStatusError(apiErrorMessage(err, 'Unable to check processing progress.'));
        pollTimer.current = setTimeout(() => { void poll(); }, serverRetryDelay(pollFailures.current));
      }
    };
    void poll();
  }, [fetchData]);

  const refresh = useCallback(async (forceRefresh = false): Promise<void> => {
    if (!mounted.current) return;
    setIsRefreshing(true);
    // Supersede an in-flight poll before triggering a refresh; old responses cannot win.
    const generation = ++pollGeneration.current;
    refreshAbort.current?.abort();
    const controller = new AbortController();
    refreshAbort.current = controller;
    let acknowledged = false;
    clearTimeout(pollTimer.current);
    scanAbort.current?.abort();
    dataAbort.current?.abort();
    try {
      if (forceRefresh) await requestDirectoryScan(controller.signal);
      acknowledged = true;
      loadedKey.current = null;
    } catch (err: unknown) {
      if (mounted.current && !isAbortError(err)) setDataError(apiErrorMessage(err, 'Unable to start the directory refresh.'));
    } finally {
      if (mounted.current && generation === pollGeneration.current) {
        setIsRefreshing(false);
        if (acknowledged) startScanPolling();
        else pollTimer.current = setTimeout(() => { void refresh(forceRefresh); }, SERVER_RETRY_MS);
      }
    }
    // oxlint-disable-next-line react/memo-dependencies -- startScanPolling is stable, but react-hooks/exhaustive-deps needs it listed
  }, [startScanPolling]);

  // The server can start a scan by itself (after a session); its events wake the polling that would otherwise be idle.
  useAppEvents({
    onScanStarted: startScanPolling,
    // A scan may have grown a class's sequence map and rebuilt its sequence passes.
    onScanFinished: () => { loadedKey.current = null; sequenceMapsChanged(); startScanPolling(); },
    onGameStarted,
    onGameRunning: setGameRunning,
    // A restarted server may have refreshed the benchmarks before the stream was back; the poll compares its snapshot key.
    onReconnected: startScanPolling,
  }, true);

  // Cancels whatever timers and requests are current when the effect ends.
  const cancelPending = useEffectEvent(() => {
    mounted.current = false;
    ++pollGeneration.current;
    clearTimeout(pollTimer.current);
    scanAbort.current?.abort();
    dataAbort.current?.abort();
    refreshAbort.current?.abort();
  });
  useEffect(() => {
    mounted.current = true;
    // Route changes can enter or leave demo mode without reloading the app.
    loadedKey.current = null;
    startScanPolling();
    return () => cancelPending();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- demoMode re-runs the load when a route enters or leaves demo mode
  }, [startScanPolling, demoMode]);

  return { status, loading, isRefreshing, replayScanStatus, gameRunning,
    referenceUpdateCount, setReferenceUpdateCount, revision, error: statusError ?? dataError,
    fetchData: refresh, refreshReplayScanStatus: startScanPolling };
}
