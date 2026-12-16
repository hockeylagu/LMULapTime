import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ReplayCacheSummary,
  ReplayScanStatus,
  ScanStatus,
} from '../../../../shared/types/index.js';
import { apiErrorMessage, fetchJson } from '../../../api/apiClient.js';
import { useRequest } from '../../../api/useRequest.js';
import { countReplays, ReplayCounts } from './replayModel.js';

export interface ReplayCacheState {
  /** null until the first load finishes (or fails). */
  replays: ReplayCacheSummary[] | null;
  counts: ReplayCounts | null;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
  isScanRunning: boolean;
}

/** Loads the cached replay list and reloads it when a scan ends, keeping the list on screen meanwhile. */
export function useReplayCache(replayScanStatus?: ScanStatus | ReplayScanStatus | null): ReplayCacheState {
  const isScanRunning = !!replayScanStatus?.running;
  const [scansEnded, setScansEnded] = useState(0);
  const wasScanRunning = useRef(isScanRunning);
  useEffect(() => {
    if (wasScanRunning.current && !isScanRunning) setScansEnded(count => count + 1);
    wasScanRunning.current = isScanRunning;
  }, [isScanRunning]);

  const { data: replays, error, loading, reload } = useRequest('replay-cache', async (_, signal) => {
    const data = await fetchJson<ReplayCacheSummary[]>('/api/replays/cache', { signal });
    return Array.isArray(data) ? data : [];
  }, { refresh: scansEnded });
  const counts = useMemo(() => (replays ? countReplays(replays) : null), [replays]);

  return {
    replays,
    counts,
    isLoading: loading,
    error: error === null ? null : apiErrorMessage(error, 'Unable to load the cached replays.'),
    reload,
    isScanRunning,
  };
}
