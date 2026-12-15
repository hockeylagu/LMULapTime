import type { PaceCategory } from '../../types/reference.js';
import type { LapConditionGroup } from '../lapConditions.js';

export interface SessionConditionFacts {
  conditionGroup: LapConditionGroup;
  cleanCount: number;
  bestLapTime: number | null;
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  top3Average: number | null;
  consistencyScore: number | null;
  longestCleanRun: number;
  bestTenLapAvg: number | null;
}

export interface SessionOpponentFact {
  carClass: string;
  position: number;
  bestLapTime: number | null;
  finishStatus?: string | null;
}

export interface SessionRivalFact {
  kind: 'driver' | 'ghost';
  driverName: string | null;
  targetTime: number;
  beatenTime?: number | null;
  beatenSessionId?: string | null;
  setAt: number;
}

export interface SessionWinsSessionFact {
  sessionId: string;
  timestamp: number;
  timeString?: string;
  sessionType: 'Practice' | 'Qualifying' | 'Race' | 'Unknown';
  sessionName?: string;
  layoutKey: string;
  layoutName: string;
  carClass: string;
  carType: string;
  isPlayer: boolean;
  isGuest: boolean;
  isMultiClass: boolean;
  position: number | null;
  byClass: boolean;
  overallPosition: number | null;
  gridPosition: number | null;
  positionGain: number | null;
  finishStatus?: string | null;
  lapsCount: number;
  cleanLapsCount: number;
  bestLapTime: number | null;
  bestLapNumber: number | null;
  bestLapWet: boolean;
  paceCategory?: PaceCategory | null;
  pacePercentage?: number | null;
  incidentsCount: number | null;
  trackLimitWarningsCount: number | null;
  penaltiesCount: number | null;
  lapsLedCount?: number | null;
  maxTopSpeed?: number | null;
  drivingTimeSeconds?: number | null;
  distanceKm?: number | null;
  conditions: readonly SessionConditionFacts[];
  opponents?: readonly SessionOpponentFact[];
  rival?: SessionRivalFact | null;
}

export interface HistoricalSessionFact {
  sessionId: string;
  timestamp: number;
  timeString?: string;
  sessionType: 'Practice' | 'Qualifying' | 'Race' | 'Unknown';
  sessionName?: string;
  layoutKey: string;
  carClass: string;
  carType: string;
  position: number | null;
  finishStatus?: string | null;
  lapsCount: number;
  bestLapTime: number | null;
  bestLapWet: boolean;
  /** Clean wet laps in any condition group; `conditions` only covers the current layout and class. */
  hasWetLaps: boolean;
  paceCategory?: PaceCategory | null;
  positionGain?: number | null;
  lapsLedCount?: number | null;
  maxTopSpeed?: number | null;
  drivingTimeSeconds?: number | null;
  isCleanRace?: boolean;
  conditions: readonly SessionConditionFacts[];
}

export interface EvaluateSessionWinsInput {
  current: SessionWinsSessionFact;
  earlier: readonly HistoricalSessionFact[];
  historyReady: boolean;
}

/** Positive improvement in seconds at stored millisecond precision, or null on tie/slower. */
export function msImprove(currentSec: number | null | undefined, previousSec: number | null | undefined): number | null {
  if (currentSec == null || previousSec == null || currentSec <= 0 || previousSec <= 0) return null;
  const curMs = Math.round(currentSec * 1000);
  const prevMs = Math.round(previousSec * 1000);
  if (curMs >= prevMs) return null;
  return Number(((prevMs - curMs) / 1000).toFixed(3));
}
