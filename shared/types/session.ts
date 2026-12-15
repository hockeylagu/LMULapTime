import type { PaceCategory } from './reference.js';
import type { LapTraffic } from './raceTraffic.js';
import type { PitService } from './pitStops.js';
import type { SessionLiveCapture } from './liveCapture.js';

export type WeatherCondition = 'Dry' | 'Wet' | 'Dynamic Weather';

export interface TireWear {
  fl: number; // Front Left tire wear % remaining (0-100)
  fr: number; // Front Right tire wear % remaining (0-100)
  rl: number; // Rear Left tire wear % remaining (0-100)
  rr: number; // Rear Right tire wear % remaining (0-100)
  avg: number; // 4-wheel average wear % remaining (0-100)
}

/** Why a racing lap does not show the driver's pace: contact or damage, overtaking or following, cold-tyre warmup, or far off their median lap. */
export type NonRepresentativeReason = 'contact' | 'traffic' | 'warmup' | 'offPace';

/**
 * What set a lap apart from dry running (shared/domain/lapConditions.ts). Absent on a dry lap: dry
 * is the default. A lap with conditions is judged against the driver's other laps in the same
 * conditions (off pace, consistency), not against their dry laps.
 */
export interface LapConditions {
  wetTyres?: boolean; // On wet tyres (the XML compound)
  rain?: number; // Peak rain during the lap from the linked replay (raw, 0-255); only from RAIN_WET_MIN
}

export interface LapIncident {
  type: 'contact' | 'damage' | 'other';
  description: string;
  details?: string;
  lapNumber?: number;
  elapsedSeconds?: number;
  force?: number;
  otherVehicle?: string;
  isWallImpact?: boolean;
}

export interface LapTrackLimit {
  description: string;
  lapNumber?: number;
  elapsedSeconds?: number;
  warningPoints?: number;
  currentPoints?: number;
  action?: string; // e.g. "Warning", "No Further Action"
}

export interface LapPenalty {
  penalty: string; // e.g. "Drive Thru", "Stop and Go"
  reason: string; // e.g. "Speeding", "Jumped the start"
  lapNumber?: number;
  elapsedSeconds?: number;
  description: string;
}

export interface LapData {
  /** Zero-based position in the source driver's lap list, when hydrated from a compact index. */
  lapOrdinal?: number;
  lapNumber: number;
  position: number;
  lapTime: number | null; // seconds, null if incomplete/invalid
  s1: number | null;
  s2: number | null;
  s3: number | null;
  topSpeed: number | null;
  fCompound: string;
  rCompound: string;
  flCompound?: string;
  frCompound?: string;
  rlCompound?: string;
  rrCompound?: string;
  tireWear?: TireWear;
  fuel?: number | null; // Remaining fuel % (0-100)
  fuelUsed?: number | null; // Fuel consumed in lap %
  virtualEnergy?: number | null; // Remaining Virtual Energy % (0-100) for Hypercar
  virtualEnergyUsed?: number | null; // Virtual Energy consumed in lap %
  elapsedSeconds?: number | null; // Session elapsed seconds when the lap starts (et): the previous lap's line crossing
  pitStopDuration?: number | null; // Estimated pit lane / stop time in seconds
  pitService?: PitService; // The stop on this in-lap, from the linked replay, added when the session is read
  gapToLeader?: number | null; // Gap to session leader at lap finish (seconds)
  isPitStop: boolean;
  isOutLap?: boolean; // Out-lap immediately following a pit stop
  nonRepresentativeReason?: NonRepresentativeReason; // Set by the parser; left out of averages and consistency
  traffic?: LapTraffic; // Set by the parser from every car's line crossings
  conditions?: LapConditions; // Wet tyres or rain on the lap; absent when dry
  isValid: boolean;
  isInferred?: boolean; // Inferred from session elapsed time for incomplete laps
  paceCategory?: PaceCategory | null;
  pacePercentage?: number | null;
  target100Sec?: number | null;
}

export interface DriverData {
  /** Zero-based position in the source session's driver list, when hydrated from a compact index. */
  driverOrdinal?: number;
  name: string;
  carType: string;
  /** Canonical class: Hyper, GT3, LMP2, LMP2_ELMS, LMP3, GTE or Innovative (unknown source labels are preserved). */
  carClass: string;
  carNumber: string;
  teamName: string;
  isPlayer: boolean;
  position: number;
  classPosition: number;
  bestLapTime: number | null;
  bestLapNumber?: number | null;
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  theoreticalBest: number | null;
  bestLapPaceCategory?: PaceCategory | null; // The best lap against the dry benchmark; absent when it was wet
  bestLapPacePercentage?: number | null;
  bestLapWet?: boolean; // The best lap was run in the wet (it carries conditions), so it is not rated against the dry benchmark
  avgLapTime?: number | null;
  avgFuelPerLap?: number | null; // Avg fuel consumed per clean lap (%)
  estFuelStintLaps?: number | null; // Estimated laps on full tank
  avgVePerLap?: number | null; // Avg Virtual Energy consumed per clean lap (%)
  estVeStintLaps?: number | null; // Estimated laps per full VE allocation (Hypercar)
  gridPosition?: number | null;
  classGridPosition?: number | null;
  positionGain?: number | null;
  classPositionGain?: number | null;
  finishStatus?: string; // e.g. "Finished Normally", "DNF", "DQ", "DNS"
  finishTime?: number | null; // XML <FinishTime>: seconds from the race start to the driver's flag; races only
  dnfReason?: string;
  declaredPitStopsCount?: number;
  lapsLedCount?: number;
  highestPosition?: number | null;
  lowestPosition?: number | null;
  top3LapsCount?: number;
  declaredLapsCount: number;
  /** The race log's events of the driver, each with the number of the lap it fell on (see lapEvents). */
  incidents?: LapIncident[];
  trackLimits?: LapTrackLimit[];
  penalties?: LapPenalty[];
  laps: LapData[];
}

export interface SessionWeather {
  condition: string; // 'Dry' or 'Wet'; any other text is the game's own wording
  timeOfDay: 'Morning' | 'Daytime' | 'Evening' | 'Night';
  weatherString: string;
}

export interface SessionSettings {
  modeSetting?: string;       // e.g. "Race Weekend", "Multiplayer", "Single Player"
  serverName?: string;        // Server name for multiplayer
  damageMultiplier?: number;  // e.g. 50 (%) or 100 (%)
  fuelMultiplier?: number;    // e.g. 1 (1x)
  tireMultiplier?: number;    // e.g. 1 (1x)
  tireWarmers?: boolean;      // true if tire warmers / tire blankets are enabled (false if cold tires)
  fixedSetups?: boolean;      // true if fixed setups enforced (via FixedSetups=1 or FreeSettings bitmask)
  freeSettings?: number;      // raw FreeSettings bitmask (e.g. 63, 2147483647, 11, 0)
  fixedUpgrades?: boolean;    // true if FixedUpgrades === 1
  parcFerme?: number;         // e.g. 3
  mechFailRate?: number;      // e.g. 1
  durationMinutes?: number;   // e.g. 60, 120
  raceLaps?: number;
  raceTimeMinutes?: number;
  vehiclesAllowed?: string;   // e.g. "Ferrari_488_GTE_EVO,"
}

export interface SessionMetadata {
  id: string;
  filename: string;
  filePath: string;
  trackVenue: string;
  trackCourse: string;
  trackEvent: string;
  trackLengthMeters: number | null;
  timeString: string;
  timestamp: number; // Unix timestamp in seconds or ms
  sessionType: 'Practice' | 'Qualifying' | 'Race' | 'Unknown';
  sessionName: string; // e.g. "P1", "Q1", "R1"
  weather?: SessionWeather;
  settings?: SessionSettings;
  /** XML `GameVersion` as a number's text (`1.4200` is stored `1.42`); times 10000 it is the game's build (14200). */
  gameVersion?: string;
  /** The track's installed version (`1.27`), from the folder of the XML `TrackData` file. */
  trackVersion?: string;
  driversCount: number;
  playerDriver?: DriverData;
  bestSessionLap?: {
    driverName: string;
    carType: string;
    lapTime: number;
  };
  matchingReplayFile?: {
    name: string;
    path: string;
    fileSizeBytes: number;
    eventTitle?: string;
    splitNo?: number;
    eventType?: string;
    durationSec?: number;
    hasRain?: boolean;
    maxRainIntensity?: number;
    weatherCondition?: WeatherCondition;
    ambientTemp?: number;
    trackTemp?: number;
  };
  /** The session's main DuckDB telemetry file; absent without telemetry. */
  duckdbFilename?: string;
  /** Supplemental app-owned source, independent of native telemetry and replay availability. */
  liveCaptures?: SessionLiveCapture[];
  /** The driver marked the session as driven by a guest: it counts in none of the driver's history. Read from `guest_sessions`. */
  guest?: boolean;
}

/**
 * Why a replay cannot be a session's recording. 'owned-by-other-session': LMU saved one replay for
 * a run of sessions and it records a different one of them.
 */
export type ReplayLinkRejectionReason = 'session-type' | 'time-window' | 'layout' | 'owned-by-other-session';

export interface RejectedReplayLink {
  replayName: string;
  reason: ReplayLinkRejectionReason;
  rejectedAt: number;
}

export interface DetailedSession extends SessionMetadata {
  drivers: DriverData[];
  totalLapsCount?: number;
}

export interface SessionProgressionPoint {
  sessionId: string;
  /** Driven by a guest: the improvement chart leaves it out. */
  guest?: boolean;
  timestamp: number;
  timeString: string;
  sessionType: string;
  sessionName?: string;
  trackVenue: string;
  trackCourse?: string;
  displayTrack?: string;
  weather?: SessionWeather;
  carType: string;
  carClass: string;
  driverName: string;
  bestLapTime: number | null;
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  theoreticalBest: number | null;
  cleanLapsCount: number;
  declaredLapsCount: number;
  avgLapTime: number | null;
  top3Average?: number | null;
  consistencyScore?: number | null;
  theoreticalGap?: number | null;
  settings?: { serverName?: string; modeSetting?: string };
  bestLapWet?: boolean;
  paceCategory?: PaceCategory | null;
  pacePercentage?: number | null;
}

export interface TrackSummary {
  /** Display label; identity is carried by the separate fields below. */
  trackVenue: string;
  identityVenue: string;
  trackCourse: string;
  layoutKey?: string;
  sessionsCount: number;
  totalLaps: number;
  bestLapTime: number | null;
  bestLapDriver: string;
  bestLapCar: string;
  bestLapClass?: string;
  bestLapWet?: boolean; // The track best was run in the wet: no rating against the dry benchmark
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  theoreticalBest: number | null;
  carsUsed: string[];
  lastSessionTimestamp?: number;
}

export interface FuelStrategyData {
  avgFuel: number;
  estFuelLaps: number | null;
  avgVe: number | null;
  estVeLaps: number | null;
  optimalRatio: number | null;
  zeroWasteFuelPct: number | null;
  limiter: 've' | 'fuel' | 'balanced' | null;
  lapDelta: number;
  surplusFuelPct: number;
}

export interface ComparableLap {
  id: string;
  sessionId?: string;
  driverOrdinal?: number;
  lapOrdinal?: number;
  sessionName?: string;
  sessionType?: string;
  timeString?: string;
  timestamp?: number;
  driverName: string;
  carType: string;
  carClass: string;
  lapNumber?: number;
  lapTime: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  topSpeed: number | null;
  fCompound?: string;
  rCompound?: string;
  flCompound?: string;
  frCompound?: string;
  rlCompound?: string;
  rrCompound?: string;
  tireWear?: TireWear;
  fuel?: number | null;
  fuelUsed?: number | null;
  virtualEnergy?: number | null;
  virtualEnergyUsed?: number | null;
  elapsedSeconds?: number | null;
  isPitStop?: boolean;
  pitStopDuration?: number | null;
  isOutLap?: boolean;
  nonRepresentativeReason?: NonRepresentativeReason;
  isValid: boolean;
  isInferred?: boolean;
  paceCategory?: PaceCategory | null;
  pacePercentage?: number | null;
  isTheoreticalBest?: boolean;
  isSessionBest?: boolean;
  isAllTimePB?: boolean;
  isOverallTrackBest?: boolean;
  isBenchmarkTarget?: boolean;
  isPlayer?: boolean;
  tag?: string;
  matchingReplayFile?: string;
  /** The player's lap from a session driven by a guest. */
  guest?: boolean;
  /** Whether this exact driver's lap can be loaded from its linked recording. */
  telemetryAvailable?: boolean;
  hasRain?: boolean;
  weatherCondition?: WeatherCondition;
}

/** The car at the end of a lap, from the native telemetry; lap 0 is the start of the recording (the grid). */
export interface StrategyLapState {
  lap: number;
  /** Litres. */
  fuel: number | null;
  /** Percent of a full tank; null or 0 for a car without virtual energy. */
  ve: number | null;
  /** Tread left per corner FL, FR, RL, RR, 0..1 (0 is a flat). */
  tread: [number, number, number, number] | null;
}

export type StrategyCorner = 'FL' | 'FR' | 'RL' | 'RR';

/** A stop measured from the native telemetry: what went in and which tyres were changed. */
export interface SessionStrategyStop {
  /** The in-lap (the lap the parser marks as the pit stop). */
  lap: number;
  fuelAdded: number | null;
  veAdded: number | null;
  /** The VE (or fuel, in a fuel race) leaving the pit: the in-lap's end plus what was added (VE at most 100). */
  levelAfter: number | null;
  tyres: StrategyCorner[];
}

/**
 * What a race measured for the strategy, from the player's native telemetry and the parsed laps: the use per lap,
 * what was left at the flag, the fuel ratio, the tyre wear and the pace over the race. Every figure is deterministic
 * (`shared/domain/strategy/sessionStrategy.ts`); unknown values are null.
 */
export interface SessionStrategy {
  kind: 've' | 'fuel';
  /** Race laps completed. */
  laps: number;
  start: { fuel: number | null; ve: number | null };
  /** Left at the flag, and how many laps of use that is. */
  flag: { fuel: number | null; ve: number | null; laps: number | null };
  /** Medians over the clean laps, and how many laps they come from. */
  perLap: { fuel: number | null; ve: number | null; laps: number };
  /** Litres per % VE: as set (the start load), and the lowest that covers every clean lap. */
  fuelRatio: { set: number | null; needed: number | null };
  tyres: { compound: string | null; corner: StrategyCorner | null; wearPerLap: number | null; treadAtFlag: number | null };
  stops: SessionStrategyStop[];
  /** Median clean lap, and the median of the first and the last three. */
  pace: { clean: number | null; first: number | null; last: number | null; laps: number };
}
