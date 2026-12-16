interface BaseSegmentComparison {
  segmentIndex: number;
  entryDistM: number;
  exitDistM: number;
  lengthM: number;
  primaryTimeSec: number;
  timeDeltaSec: number;
  /** Unrounded time delta from the cumulative trace (seconds). */
  rawTimeDeltaSec?: number;
}

export interface CornerTrackUsage {
  entryOffsetM?: number;
  entrySpaceLeftM?: number;
  apexMarginM?: number;
  apexSpaceLeftM?: number;
  exitWidthM?: number;
  exitTrackOutOffsetM?: number;
  exitSpaceLeftM?: number;
  totalSweepM?: number;
}

export interface CornerPhaseTiming {
  entry?: { startDistM: number; endDistM: number; timeDeltaSec: number };
  rotation: { startDistM: number; endDistM: number; timeDeltaSec: number };
  exit: { startDistM: number; endDistM: number; timeDeltaSec: number };
}

export interface CornerTypeSpecificDetails {
  exitWheelSlipActive?: boolean;
  steeringScrubDeg?: number;
}

export interface CornerCompactSplit {
  /** Unrounded trace delta from entry to primary minimum (seconds). */
  entryToMinSec: number;
  /** Unrounded trace delta from primary minimum to exit (seconds). */
  minToExitSec: number;
}

export interface CornerSegmentComparison extends BaseSegmentComparison {
  type: 'corner';
  cornerNumber: number;
  /** Layout corner / sequence ID (`CornerTurn.id`) when placed from layout corners. */
  cornerId?: number;
  /** Ordered official turn IDs belonging to this sequence or turn. */
  turnIds?: number[];
  /** Official turn labels belonging to this sequence or turn. */
  turnLabels?: string[];
  segmentKind?: 'turns' | 'sequences';
  /** The corner as the layout names it ("T1–T2", from the class's map or the official turns); none when detected. */
  label?: string;
  title?: string;
  /** Reconciled entry-to-minimum and minimum-to-exit split from the unrounded trace; null if unmeasured or irreconcilable. */
  compactSplit?: CornerCompactSplit | null;
  minDistM: number;
  /** Where the comparison lap is slowest in the corner (its own apex), in the primary lap's distance frame. */
  baselineMinDistM?: number;
  primaryEntrySpeedKmh: number;
  baselineEntrySpeedKmh: number;
  entrySpeedDeltaKmh: number;
  primaryMinSpeedKmh: number;
  baselineMinSpeedKmh: number;
  minSpeedDeltaKmh: number;
  primaryExitSpeedKmh: number;
  baselineExitSpeedKmh: number;
  exitSpeedDeltaKmh: number;
  // Distance (m) into the corner window where brake/throttle first crosses its threshold; null
  // if it never crosses (e.g. a flat-out kink, or partial throttle the whole way through).
  primaryBrakingDistM: number | null;
  baselineBrakingDistM: number | null;
  brakingPointDeltaM: number | null;
  primaryThrottleOnDistM: number | null;
  baselineThrottleOnDistM: number | null;
  throttleOnDeltaM: number | null;
  primaryInitialThrottleDistM?: number | null;
  baselineInitialThrottleDistM?: number | null;
  initialThrottleDeltaM?: number | null;

  // --- Enhanced Corner Quality & Technique Metrics ---
  turnDirection?: 'left' | 'right';
  cornerAngleDeg?: number;
  effectiveRadiusM?: number;
  apexRatioPct?: number;

  // Turn-In Point
  primaryTurnInDistM?: number | null;
  baselineTurnInDistM?: number | null;
  turnInDeltaM?: number | null;
  straightBrakingDistM?: number | null;

  // Trail-Braking
  trailBrakeDistM?: number;
  baselineTrailBrakeDistM?: number;
  hasMeasuredMinimum?: boolean;
  trailBrakeDurationSec?: number;

  // Rotation Dynamics
  primaryPeakYawRateDeg?: number;
  baselinePeakYawRateDeg?: number;
  peakYawRateDeltaDeg?: number;

  // Rotation Complete at Throttle
  primaryRotationAtThrottlePct?: number | null;
  baselineRotationAtThrottlePct?: number | null;
  rotationAtThrottleDeltaPct?: number | null;

  // Track Usage
  primaryTrackUsage?: CornerTrackUsage;
  baselineTrackUsage?: CornerTrackUsage;
  entrySpaceDeltaM?: number | null;
  apexSpaceDeltaM?: number | null;
  exitSpaceDeltaM?: number | null;

  // Isolated time deltas for physical corner phases. Entry is unavailable when turn-in
  // cannot be measured; rotation then begins at the detected corner entry.
  phaseTiming?: CornerPhaseTiming;

  typeSpecificDetails?: CornerTypeSpecificDetails;
}

export interface StraightSegmentComparison extends BaseSegmentComparison {
  type: 'straight';
  primaryTopSpeedKmh: number;
  baselineTopSpeedKmh: number;
  topSpeedDeltaKmh: number;
  // Speed at the straight's own end boundary (not just the fastest point anywhere along it) -
  // for the lap's final straight, this boundary IS the start/finish line.
  primaryExitSpeedKmh: number;
  baselineExitSpeedKmh: number;
  exitSpeedDeltaKmh: number;
}

export type LapSegmentComparison = CornerSegmentComparison | StraightSegmentComparison;

/** Full lap segmentation result including hidden (< 5 m) straight reconciliation. */
export interface LapSegmentComparisonResult {
  segments: LapSegmentComparison[];
  /** Sum of unrounded deltas across uncovered intervals shorter than MIN_STRAIGHT_LENGTH_M (5 m). */
  hiddenStraightsDeltaSec: number;
  /** Unrounded cumulative trace endpoint delta across the full lap. */
  totalDeltaSec: number;
}
