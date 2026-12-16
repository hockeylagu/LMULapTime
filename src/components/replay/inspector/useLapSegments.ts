import { useEffect, useMemo, useState } from 'react';
import { hasCompatibleTrackStations } from '../../../../shared/domain/trackGeometry.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { resolveDriverCarClass } from '../../../../shared/domain/vehicleMapping.js';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { LapSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { loadLayoutCorners } from '../../../api/cornerApi.js';
import { computeLapSegmentComparisons, computeLapSegmentComparisonResult } from '../../../utils/cornerAnalysis/segmentComparisons.js';
import { useSequenceMapGeneration } from '../cornerCard/useCornerInsightIndex.js';

export interface LapSegmentState {
  segments: LapSegmentComparison[];
  totalDeltaSec?: number;
  layoutCorners: LayoutCorners | null;
  /** True while layout corners are still loading for the current layout/class/generation. */
  isLoading: boolean;
  /** True when a baseline trajectory was supplied and has compatible track stations for pair deltas. */
  comparisonCompatible: boolean;
  /** Reason comparison deltas are suppressed when a baseline was supplied but is incompatible. */
  comparisonIncompatibleReason: string | null;
  /** Resolved car class for the primary lap. */
  carClass: string;
  /** Current map generation counter. */
  mapGeneration: number;
}

/**
 * Full lap-segment state: layout corners, primary/pair segments, map-refresh invalidation, and
 * baseline compatibility fallback (computes primary-only segments when baseline stations disagree).
 */
export function useLapSegmentState(
  trajectory: ReplayTrajectoryData | null | undefined,
  baselineTrajectory: ReplayTrajectoryData | null | undefined,
): LapSegmentState {
  const layoutKey = trajectory?.layoutKey;
  const carClass = resolveDriverCarClass(trajectory?.vehicleIdentity);
  const mapGeneration = useSequenceMapGeneration();
  const [loaded, setLoaded] = useState<{ key: string; corners: LayoutCorners | null } | null>(null);
  const key = layoutKey ? `${layoutKey}|${carClass}|${mapGeneration}` : null;

  useEffect(() => {
    if (!layoutKey || !key) return;
    let current = true;
    void loadLayoutCorners(layoutKey, carClass).then(corners => {
      if (current) setLoaded({ key, corners });
    });
    return () => { current = false; };
  }, [layoutKey, carClass, key]);

  const isLoading = Boolean(key) && loaded?.key !== key;
  const layoutCorners = loaded && loaded.key === key ? loaded.corners : null;

  const { segments, comparisonCompatible, comparisonIncompatibleReason, totalDeltaSec } =
    useMemo<Pick<LapSegmentState, 'segments' | 'comparisonCompatible' | 'comparisonIncompatibleReason' | 'totalDeltaSec'>>(() => {
    if (!trajectory || !layoutCorners) {
      return { segments: [] as LapSegmentComparison[], comparisonCompatible: false, comparisonIncompatibleReason: null };
    }
    const spec = trajectory.layoutKey ? getCircuitSpecification(trajectory.layoutKey) : undefined;
    if (baselineTrajectory) {
      if (hasCompatibleTrackStations(trajectory, baselineTrajectory)) {
        return {
          ...computeLapSegmentComparisonResult(trajectory.points, baselineTrajectory.points, layoutCorners, trajectory.trackLengthM, spec?.nominalWidthM),
          comparisonCompatible: true,
          comparisonIncompatibleReason: null,
        };
      }
      // Incompatible baseline: keep primary-only segments for navigation, suppress pair comparison.
      return {
        segments: computeLapSegmentComparisons(trajectory.points, trajectory.points, layoutCorners, trajectory.trackLengthM, spec?.nominalWidthM),
        comparisonCompatible: false,
        comparisonIncompatibleReason: 'Baseline track boundaries or stations do not match this lap.',
      };
    }
    return {
      segments: computeLapSegmentComparisons(trajectory.points, trajectory.points, layoutCorners, trajectory.trackLengthM, spec?.nominalWidthM),
      comparisonCompatible: false,
      comparisonIncompatibleReason: null,
    };
  }, [trajectory, baselineTrajectory, layoutCorners]);

  return {
    segments, totalDeltaSec,
    layoutCorners,
    isLoading,
    comparisonCompatible,
    comparisonIncompatibleReason,
    carClass,
    mapGeneration,
  };
}

/**
 * The lap view's segments (corners and straights) of the shown lap against its comparison lap (itself when none): the
 * corners are the class's sequences from its map, else the layout's official turns, each placed on the lap.
 */
export function useLapSegments(trajectory: ReplayTrajectoryData | null | undefined, baselineTrajectory: ReplayTrajectoryData | null | undefined) {
  return useLapSegmentState(trajectory, baselineTrajectory).segments;
}
