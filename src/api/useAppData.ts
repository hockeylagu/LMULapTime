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
  const [serverStarting, setServerStarting] = useState(false);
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
  const loadedDataRevision = useRef<string | null>(null);
  const referenceHandled = useRef<string | null>(null);

  const fetchData = useCallback(async (bumpRevision = true, suppressUnreachableError = false, controller = new AbortController()): Promise<boolean> => {
    dataAbort.current?.abort();
    dataAbort.current = controller;
    try {
      const statusData = await fetchJson<AppStatus>('/api/status', { signal: controller.signal });
      if (!mounted.current || controller.signal.aborted) return false;
      const nextLogoSource = `${statusData.serverInstanceId ?? ''}:${statusData.dataPlugin?.revision ?? ''}`;
      setVehicleLogoSource(nextLogoSource);
      setVehicleOutlineSource(nextLogoSource);
      setStatus(statusData);
      if (bumpRevision) setRevision(value => value + 1);
      setDataError(null);
      loaded.current = true;
      setServerStarting(false);
      startTransition(() => setLoading(false));
      return true;
    } catch (err: unknown) {
      if (mounted.current && !isAbortError(err) && !controller.signal.aborted) {
        if (!loaded.current && serverUnreachable(err)) setServerStarting(true);
        else if (!(suppressUnreachableError && serverUnreachable(err))) {
          setDataError(apiErrorMessage(err, 'Unable to refresh session data.'));
        }
      }
      return false;
    }
  }, []);

  const applyScanStatus = useCallback(async (
    scan: ScanStatus,
    generation: number,
    speculativeStatus?: Promise<boolean> | null,
  ): Promise<{ active: boolean; retry: boolean }> => {
    pollFailures.current = 0;
    unreachableSince.current = null;
    setReplayScanStatus(scan);
    setStatusError(null);
    const reference = scan.referenceLaptimes;
    let referenceRefreshed = false;
    if (reference?.checked && reference.completedAt && reference.completedAt !== referenceHandled.current) {
      referenceHandled.current = reference.completedAt;
      if (reference.refreshed) {
        referenceRefreshed = true;
        invalidateReferenceLaptimes();
      }
      const updatedCount = reference.diff?.updated.length ?? 0;
      if (updatedCount > 0 && readSeenReference() !== reference.completedAt) {
        writeSeenReference(reference.completedAt);
        setReferenceUpdateCount(updatedCount);
      }
    }
    const key = snapshotKey(scan);
    // Initial healthy status load does not bump revision so optimistically mounted routes do not double-fetch.
    const dataChanged = referenceRefreshed || (loaded.current && scan.dataRevision !== loadedDataRevision.current);
    let retry = false;
    if (!loaded.current || key !== loadedKey.current) {
      const success = speculativeStatus ? await speculativeStatus : await fetchData(dataChanged);
      if (generation !== pollGeneration.current || !mounted.current) return { active: false, retry: false };
      if (success) {
        loadedKey.current = key;
        loadedDataRevision.current = scan.dataRevision ?? null;
      } else retry = true;
    }
    const running = scan.running || scan.sessionScan?.running || scan.telemetryScan?.running ||
      scan.sessionProjectionBackfill?.running || (reference?.started && !reference.checked);
    // Work held for a game session waits for its end, which the server announces (scan-started): no polling meanwhile.
    const active = running || (!scan.heldForLiveSession && (scan.refreshQueued || scan.allComplete === false));
    return { active, retry };
  }, [fetchData]);

  const startScanPolling = useCallback(() => {
    clearTimeout(pollTimer.current);
    scanAbort.current?.abort();
    dataAbort.current?.abort();
    const generation = ++pollGeneration.current;
    const poll = async (): Promise<void> => {
      if (!mounted.current || generation !== pollGeneration.current) return;
      const controller = new AbortController();
      scanAbort.current = controller;
      // On initial load, fire /api/status alongside /api/scan/status to eliminate a sequential round-trip.
      const statusController = !loaded.current && unreachableSince.current === null ? new AbortController() : null;
      const speculativeStatus = statusController ? fetchData(false, true, statusController) : null;
      try {
        const scan = await fetchJson<ScanStatus>('/api/scan/status', { signal: controller.signal });
        if (!mounted.current || generation !== pollGeneration.current) return;
        const { active, retry } = await applyScanStatus(scan, generation, speculativeStatus);
        if (!mounted.current || generation !== pollGeneration.current) return;
        if (active || retry) pollTimer.current = setTimeout(() => { void poll(); }, retry ? SERVER_RETRY_MS : 1000);
      } catch (err: unknown) {
        // A newer poll may already own dataAbort.current when this scan rejects.
        statusController?.abort();
        if (!mounted.current || generation !== pollGeneration.current || isAbortError(err)) return;
        // The last progress we saw is out of date once the server stops answering (a restart ends every scan).
        setReplayScanStatus(null);
        const now = Date.now();
        unreachableSince.current = serverUnreachable(err) ? unreachableSince.current ?? now : null;
        if (unreachableSince.current !== null && now - unreachableSince.current < SERVER_START_GRACE_MS) {
          if (!loaded.current) setServerStarting(true);
          pollTimer.current = setTimeout(() => { void poll(); }, SERVER_START_RETRY_MS);
          return;
        }
        setServerStarting(false);
        pollFailures.current += 1;
        setStatusError(apiErrorMessage(err, 'Unable to check processing progress.'));
        pollTimer.current = setTimeout(() => { void poll(); }, serverRetryDelay(pollFailures.current));
      }
    };
    void poll();
  }, [applyScanStatus, fetchData]);

  const handleScanStatusPush = useCallback((scan: ScanStatus) => {
    if (!mounted.current) return;
    // Cancel any queued fallback poll; SSE is actively delivering fresh state.
    clearTimeout(pollTimer.current);
    const generation = pollGeneration.current;
    void applyScanStatus(scan, generation).then(({ active, retry }) => {
      if (!mounted.current || generation !== pollGeneration.current) return;
      if (retry) pollTimer.current = setTimeout(() => { startScanPolling(); }, SERVER_RETRY_MS);
      else if (active) pollTimer.current = setTimeout(() => { startScanPolling(); }, 3000);
    });
  }, [applyScanStatus, startScanPolling]);

  const refresh = useCallback(async (forceRefresh = false): Promise<void> => {
    const attempt = async (): Promise<void> => {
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
        loadedDataRevision.current = null;
      } catch (err: unknown) {
        if (mounted.current && !isAbortError(err)) setDataError(apiErrorMessage(err, 'Unable to start the directory refresh.'));
      } finally {
        if (mounted.current && generation === pollGeneration.current) {
          setIsRefreshing(false);
          if (acknowledged) startScanPolling();
          else pollTimer.current = setTimeout(() => { void attempt(); }, SERVER_RETRY_MS);
        }
      }
    };
    await attempt();
  }, [startScanPolling]);

  // The server can start a scan by itself (after a session); its events push live status and wake polling if needed.
  useAppEvents({
    onScanStarted: startScanPolling,
    // A scan may have grown a class's sequence map and rebuilt its sequence passes.
    onScanFinished: () => { loadedKey.current = null; sequenceMapsChanged(); startScanPolling(); },
    onScanStatus: handleScanStatusPush,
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

  return { status, loading, serverStarting, isRefreshing, replayScanStatus, gameRunning,
    referenceUpdateCount, setReferenceUpdateCount, revision, error: statusError ?? dataError,
    fetchData: refresh, refreshReplayScanStatus: startScanPolling };
}
