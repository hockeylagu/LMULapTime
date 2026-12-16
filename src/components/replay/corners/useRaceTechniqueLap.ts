import { useEffect, useState, useSyncExternalStore } from 'react';
import type { RaceReplayOverview, ReplayTrajectoryData } from '../../../../shared/types/replay.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { readRaceLap } from './raceLapRequest.js';
import { lapAt } from '../race/raceLaps.js';
import type { RaceClock } from '../race/raceClock.js';

export interface RaceTechniqueLapState {
  trajectory: ReplayTrajectoryData | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Loads the followed car's current lap VCR trajectory on demand for Race Technique only,
 * reusing the same lap resolution and cancellable fetch as `useRaceCockpitLap` without fetching
 * cockpit extras. Keyed on (slot, lapNumber) so a previous lap's trajectory is never shown
 * during a lap or driver switch.
 */
export function useRaceTechniqueLap(
  active: boolean,
  sessionId: string,
  overview: RaceReplayOverview,
  clock: RaceClock,
  followSlot: number | null,
): RaceTechniqueLapState {
  const lapKey = useSyncExternalStore(clock.subscribe, () => {
    if (!active || followSlot === null) return null;
    const lap = lapAt(overview, followSlot, clock.getState().timeSec);
    return lap ? `${followSlot}:${lap.lapNumber}:${lap.driverOrdinal}:${lap.lapOrdinal}` : null;
  });

  const [retryTick, setRetryTick] = useState(0);
  const requestKey = lapKey ? `${sessionId}:${lapKey}#${retryTick}` : null;
  const [state, setState] = useState<{
    key: string;
    trajectory: ReplayTrajectoryData | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!active || !requestKey || followSlot === null) return;
    const lap = lapAt(overview, followSlot, clock.getState().timeSec);
    if (!lap) return;
    const controller = new AbortController();
    readRaceLap(sessionId, lap.driverOrdinal, lap.lapOrdinal, controller.signal).then(
      trajectory => {
        if (controller.signal.aborted) return;
        setState({ key: requestKey, trajectory: trajectory.points.length > 0 ? trajectory : null, error: null });
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ key: requestKey, trajectory: null, error: apiErrorMessage(err, 'Lap trajectory is unavailable.') });
      },
    );
    return () => controller.abort();
  }, [active, requestKey, sessionId, overview, clock, followSlot]);

  const current = requestKey && state?.key === requestKey ? state : null;
  return {
    trajectory: current?.trajectory ?? null,
    loading: Boolean(active && requestKey && !current),
    error: current?.error ?? null,
    retry: () => {
      setState(null);
      setRetryTick(n => n + 1);
    },
  };
}
