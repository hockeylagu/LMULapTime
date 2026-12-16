import { useMemo } from 'react';
import { lapCounts } from '../cornerCard/cornerInsight.js';
import { getCachedCornerInsightIndex, useSequenceMapGeneration } from '../cornerCard/useCornerInsightIndex.js';
import type { CornerSegmentKind } from '../../../../shared/types/corners/cornerPasses.js';
import { ReplayMetadata, ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { computeCornerConsistencyStats, CornerConsistencyStat, placeStatsOnLap } from '../../../utils/cornerConsistency.js';
import { fetchSessionCornerPasses, fetchSessionSequencePasses } from '../../../api/replayApi.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { useRequest } from '../../../api/useRequest.js';

const NO_CORNER_STATS: CornerConsistencyStat[] = [];
const NO_EXCLUDED_LAPS: ReadonlySet<number> = new Set();

export interface UseCornerConsistencyResult {
  cornerStats: CornerConsistencyStat[];
  isLoading: boolean;
  /** Why there are no corner stats (no replay, passes not built), when the load said so. */
  unavailableReason: string | null;
}

/** The displayed lap, to place each turn on: its distances, and its corners. */
export interface CornerConsistencyPlacement {
  dists: readonly number[];
  corners: ReadonlyArray<{ cornerNumber: number; entryDistM: number; exitDistM: number }>;
}

/**
 * The selected driver's corner passes for the session (lazily - only when `enabled`), reusing a loaded all-car
 * response when available for the same session, segment kind and map generation, and otherwise fetching only that
 * driver. Computes repeatability over the driver's eligible laps in matching conditions, minus user exclusions.
 */
export function useCornerConsistency(
  enabled: boolean,
  activeSessionId: string | null,
  metadata: ReplayMetadata | null,
  selectedDriverSlot: number | null,
  trajectory: ReplayTrajectoryData | null,
  excludedLaps: ReadonlySet<number> = NO_EXCLUDED_LAPS,
  placement?: CornerConsistencyPlacement,
  segments: CornerSegmentKind = 'turns'
): UseCornerConsistencyResult {
  const mapGeneration = useSequenceMapGeneration();
  const driverOrdinal = trajectory?.driverOrdinal
    ?? metadata?.drivers.find(item => item.slot === selectedDriverSlot)?.sessionDriverOrdinal;
  const resolvedSlot = selectedDriverSlot
    ?? trajectory?.driverSlot
    ?? metadata?.drivers.find(item => item.sessionDriverOrdinal === driverOrdinal)?.slot
    ?? null;

  const cachedIndex = enabled && activeSessionId ? getCachedCornerInsightIndex(activeSessionId, segments) : null;
  const request = enabled && !cachedIndex && activeSessionId && driverOrdinal !== undefined
    ? { sessionId: activeSessionId, driverOrdinal, segments, mapGeneration }
    : null;
  const { data: response, error, loading } = useRequest(request, ({ sessionId, driverOrdinal: ordinal, segments: kind }, signal) =>
    (kind === 'sequences' ? fetchSessionSequencePasses : fetchSessionCornerPasses)(sessionId, ordinal, { signal }));
  const passes = cachedIndex?.data ?? (response?.available ? response : null);
  const points = trajectory?.points;
  const shownLap = trajectory?.currentLap;
  const cornerStats = useMemo(() => {
    if (!passes) return NO_CORNER_STATS;
    // Resolve the driver's slot explicitly (slot 0 is valid); never pick the first returned car.
    const slot = resolvedSlot ?? (passes.cars.length === 1 ? passes.cars[0].slot : null);
    if (slot === null) return NO_CORNER_STATS;
    const carClass = passes.cars.find(c => c.slot === slot)?.carClass;
    const laps = passes.laps.filter(lap => lap.slot === slot);
    const shownLapRecord = shownLap !== undefined ? laps.find(lap => lap.lapNumber === shownLap) : undefined;
    if (shownLapRecord?.wet == null) return NO_CORNER_STATS;
    const wet = shownLapRecord.wet;
    const counted = new Set(
      laps
        .filter(lap => lapCounts(lap) && lap.wet === wet && !excludedLaps.has(lap.lapNumber))
        .map(lap => lap.lapNumber)
    );
    const driverPasses = passes.passes.filter(pass => pass.slot === slot);
    const classTurns = passes.turns.filter(turn => !turn.sequence || turn.sequence.carClass === carClass);
    const stats = computeCornerConsistencyStats(driverPasses, classTurns, counted);
    if (!placement || !points) return stats;
    return placeStatsOnLap(stats, { points, dists: placement.dists }, passes.startStationM, passes.trackLengthM, placement.corners);
  }, [passes, resolvedSlot, shownLap, excludedLaps, placement, points]);

  return {
    cornerStats,
    isLoading: !cachedIndex && loading,
    unavailableReason: cachedIndex
      ? null
      : error
        ? apiErrorMessage(error, 'Corner times are unavailable.')
        : response && !response.available
          ? response.reason
          : null,
  };
}
