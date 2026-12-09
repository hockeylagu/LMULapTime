import type { LiveCorner, LivePerLapSource } from './liveStrategy.js';
import type { LiveSessionKind } from './live.js';

export interface LiveSavingPlan {
  /** Consumption ceiling including reserve at this reduced rate. */
  targetPerLap: number;
  savePerLap: number;
  savePercent: number;
  shortfall: number;
  source: LivePerLapSource;
}
export interface LiveFuelRatio {
  /** Litres per 1% VE, rounded up to an available setting; null if range is unknown. */
  recommended: number | null;
  source: LivePerLapSource;
  pairedLaps: number;
  garageSetting: number | null;
  mfdSetting: number | null;
  excessLitres: number | null;
  /** Fuel range minus VE range in laps; negative means fuel runs out first. */
  fuelBiasLaps: number | null;
  /** The ratio the car ran this session: its paired laps' fuel over their VE; absent before a paired lap. */
  session?: LiveSessionFuelRatio;
}
/** What the car really burned: litres per 1% VE over the session's paired laps, not a setting. */
export interface LiveSessionFuelRatio {
  ratio: number;
  laps: number;
}
export interface LiveTyreCoverage {
  /** Linear estimate to the pit/finish; inventory planning preserves the driver's 40% tread floor. */
  target: 'pit' | 'finish';
  projectedTread: number;
  setsNeeded: number;
  availableSetsCover: boolean | null;
  /** The wheel that limits the stint, when each wheel was projected. */
  corner?: LiveCorner;
}
export interface LiveSessionResult {
  /** Qualifying only: timer expired and the complete field reported finished/retired/disqualified. */
  settled?: boolean;
  kind: LiveSessionKind;
  trackName: string;
  vehicleName: string;
  classPlace: number | null;
  overallPlace: number | null;
  finishStatus: number;
  bestLap: number | null;
  cleanAverage: number | null;
  cleanLaps: number;
  completeHistory: boolean;
  pitStops: number | null;
  resourceKind: 've' | 'fuel' | null;
  resourceRemaining: number | null;
  actualPerLap: number | null;
  plannedPerLap: number | null;
  tyreTread: number | null;
  /** VE cars: the ratio measured over the session, with the setting it ran (MFD, else garage). */
  fuelRatio?: LiveSessionFuelRatio & { setting: number | null };
}
