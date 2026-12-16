import { ReplayTrajectoryPoint, type ReplayLapSummary, type ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { MapColorMode, type PedalMarkerKind } from './replayMapUtils.js';
import { TrackBoundaryGeometry } from '../../../../shared/types/trackGeometry.js';

export interface GpsTrackMapCorner {
  cornerNumber: number;
  label?: string;
  minDistM: number;
  /** Where the corner's window starts on the lap (a sequence: where the speed starts to drop for it). */
  entryDistM?: number;
}

export interface GpsTrackMapPedalMarker {
  cornerNumber: number;
  cornerLabel?: string;
  distM: number;
  /** This lap's corner apex (minimum speed) distance, used to compute distance from apex. */
  apexDistM?: number;
  kind: PedalMarkerKind;
  isBaseline?: boolean;
  isCompareMode?: boolean;
}

export interface GpsTrackMapProps {
  primaryLapSummary?: ReplayLapSummary;
  baselineLapSummary?: ReplayLapSummary;
  points: ReplayTrajectoryPoint[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; spanX: number; spanZ: number };
  currentIndex: number;
  source?: 'vcr' | 'duckdb';
  /** Sector line crossings as primary sample indices, drawn on the map and fullscreen trace. */
  sectors?: ReplayTrajectoryData['sectors'];
  initialZoom?: number;
  initialFollowCar?: boolean;
  onSelectIndex?: (index: number) => void;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  colorBy?: MapColorMode;
  className?: string;
  baselinePoints?: ReplayTrajectoryPoint[];
  primaryVehicleData?: import('../../../../shared/packageContract/index.js').VehicleRecord;
  baselineVehicleData?: import('../../../../shared/packageContract/index.js').VehicleRecord;
  primaryCarClass?: string;
  baselineCarClass?: string;
  corners?: GpsTrackMapCorner[];
  selectedCornerNumber?: number | null;
  onSelectCornerNumber?: (cornerNumber: number) => void;
  primaryOpacity?: number;
  baselineOpacity?: number;
  pedalMarkers?: GpsTrackMapPedalMarker[];
  showPedalMarkers?: boolean;
  onChangeColorBy?: (mode: MapColorMode) => void;
  onTogglePedalMarkers?: () => void;
  fadedLine?: 'none' | 'primary' | 'baseline';
  onToggleFadedLine?: (line: 'primary' | 'baseline') => void;
  showFrictionCircle?: boolean;
  onToggleFrictionCircle?: () => void;
  showGForce?: boolean;
  onToggleGForce?: () => void;
  showMinimap?: boolean;
  showLegend?: boolean;
  showControls?: boolean;
  controlsOrientation?: 'vertical' | 'horizontal';
  highlightDistRange?: { startDistM: number; endDistM: number } | null;
  dimNonSelectedTrack?: boolean;
  showCornerFlags?: boolean;
  trackVenue?: string;
  trackCourse?: string;
  layoutKey?: string;
  dataPluginRevision?: string;
  trackGeometry?: TrackBoundaryGeometry | null;
  // Length of the track the trajectories' stations are measured on (trajectory.trackLengthM):
  // the map aligns laps with it exactly as the telemetry channels and corner analysis do.
  trackLengthM?: number;
  isExpanded?: boolean;
  onToggleExpanded?: (expanded: boolean) => void;
  onToggleView?: () => void;
  /** The shown lap, for the corner card on the fullscreen map; none, no card. */
  cornerCardTrajectory?: ReplayTrajectoryData;
  /** The compare lap, for the corner card's compare mode. */
  cornerCardBaseline?: ReplayTrajectoryData | null;
  /** Shared lap-pair segment comparisons for LapCornerCard Compare mode. */
  cornerCardCorners?: readonly CornerSegmentComparison[];
}

export interface PedalMarkerPoint {
  cornerNumber: number;
  cornerLabel?: string;
  distM?: number;
  apexDistM?: number;
  speedKmh?: number;
  kind: PedalMarkerKind;
  sx: number;
  sy: number;
  nx?: number;
  ny?: number;
  isBaseline?: boolean;
  isCompareMode?: boolean;
  /** Signed distance difference vs the other lap's matching point (+ = later, - = earlier). */
  compareDistDeltaM?: number;
  /** Signed speed difference vs the other lap's matching point in km/h. */
  compareSpeedDeltaKmh?: number;
  isStaggered?: boolean;
}
