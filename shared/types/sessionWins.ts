import type { PaceCategory } from './reference.js';
import type { LapConditionGroup } from '../domain/lapConditions.js';

export type SessionWinFinishKind = 'race_win' | 'first_race_win' | 'pole' | 'podium' | 'top5';

export interface SessionWinResult {
  kind: SessionWinFinishKind;
  /** True when this is the player's career-first pole or podium (for first_race_win, kind already marks it). */
  isFirst?: boolean;
  /** Classified position (in class for multiclass, overall otherwise). */
  position: number;
  byClass: boolean;
  overallPosition: number | null;
  gridPosition: number | null;
  positionGain: number | null;
  /** Qualifying P1 margin ahead of classified P2 in the same class (seconds), when reliable. */
  poleMarginSec: number | null;
  /** Previous best race finish in this layout and class (when improved on P2-P5). */
  previousBestFinish: number | null;
  previousBestFinishSessionId: string | null;
}

export interface SessionLapPbWin {
  lapTime: number;
  previousBest: number;
  gainSec: number;
  lapNumber: number | null;
  conditionGroup: LapConditionGroup;
  previousSessionId: string | null;
}

export interface SessionTruePacePbWin {
  top3Average: number;
  previousBest: number;
  gainSec: number;
  conditionGroup: LapConditionGroup;
  previousSessionId: string | null;
}

export interface SessionConsistencyBestWin {
  score: number;
  previousBest: number;
  conditionGroup: LapConditionGroup;
  previousSessionId: string | null;
}

export interface SessionCleanRaceWin {
  lapsCount: number;
}

export type SessionHighlightKind =
  | 'first_race_finished'
  | 'first_drive'
  | 'first_wet_race'
  | 'first_pace_band'
  | 'fastest_race_lap'
  | 'rival_beaten'
  | 'biggest_recovery'
  | 'most_laps_led'
  | 'clean_race_streak'
  | 'best_stint'
  | 'longest_clean_run'
  | 'pb_progress'
  | 'theoretical_pb'
  | 'top_speed_pb'
  | 'endurance_milestone'
  | 'career_milestone'
  | 'sector_pb';

export interface SessionWinHighlight {
  kind: SessionHighlightKind;
  layoutKey?: string;
  layoutName?: string;
  carType?: string;
  carClass?: string;
  lapsCount?: number;
  cleanLapsCount?: number;
  paceCategory?: PaceCategory;
  pacePercentage?: number;
  previousPaceCategory?: PaceCategory | null;
  rivalKind?: 'driver' | 'ghost';
  rivalName?: string | null;
  rivalTargetTime?: number;
  rivalBeatenTime?: number;
  rivalGainSec?: number;
  stintAverage?: number;
  stintPreviousBest?: number;
  stintGainPerLapSec?: number;
  cleanRunLaps?: number;
  previousCleanRunLaps?: number;
  sector?: 1 | 2 | 3;
  sectorTime?: number;
  previousSectorTime?: number;
  sectorGainSec?: number;
  /** Fastest race lap in class. */
  fastestLapTime?: number;
  fastestLapMarginSec?: number | null;
  /** Biggest recovery (places gained in a finished race). */
  placesGained?: number;
  gridPosition?: number | null;
  finishPosition?: number | null;
  previousBestGain?: number | null;
  /** Laps led milestone or personal record. */
  lapsLed?: number;
  previousBestLapsLed?: number | null;
  /** Consecutive clean finished races in career. */
  cleanStreakCount?: number;
  /** Lap PB progress on layout + class + condition: which PB it is, and the time gained since the first session. */
  pbCount?: number;
  gainSinceFirstSec?: number;
  conditionGroup?: LapConditionGroup;
  /** Theoretical best lap PB. */
  theoreticalTime?: number;
  previousTheoreticalTime?: number;
  theoreticalGainSec?: number;
  /** Top speed PB on layout + class. */
  topSpeedKmh?: number;
  previousTopSpeedKmh?: number;
  /** Endurance milestone (duration in seconds or distance in km). */
  enduranceDurationSec?: number;
  enduranceDistanceKm?: number;
  enduranceTierHours?: number | null;
  /** Career round-number milestone. */
  milestoneMetric?: 'wins' | 'podiums' | 'races' | 'laps';
  milestoneCount?: number;
  previousSessionId?: string | null;
}

export interface SessionWins {
  /** False when summary history was rebuilding and historical comparisons could not run. */
  historyReady: boolean;
  /** Classified race win, pole, podium (P2-P3), or top 5 (P4-P5). */
  result: SessionWinResult | null;
  /** Classified qualifying position when not pole (e.g. P2, P3) for dashboard display. */
  qualifyingPosition: number | null;
  /** New personal best lap vs strictly earlier eligible sessions on this layout, class and condition. */
  lapPb: SessionLapPbWin | null;
  /** New true pace (top-3 clean flying lap average) PB on this layout, class and condition. */
  truePacePb: SessionTruePacePbWin | null;
  /** Best consistency score (>= 5 clean flying laps in a single condition) on this layout, class and condition. */
  consistencyBest: SessionConsistencyBestWin | null;
  /** Finished race with >= 5 laps, 0 contacts, 0 track-limit warnings, 0 penalties. */
  cleanRace: SessionCleanRaceWin | null;
  /** Ordered, deduplicated earned highlights (up to 3) for Session Summary and Dashboard. */
  highlights: SessionWinHighlight[];
}

export interface DashboardCollectionProgress {
  layoutsDriven: number;
  layoutsTotal: number;
  classesDriven: number;
  classesTotal: number;
  untriedLayouts: string[];
}
