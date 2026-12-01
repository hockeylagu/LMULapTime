import type { WeatherCondition } from '../../shared/types/session.js';

export interface RawLapXmlNode {
  '@_num'?: string | number;
  '@_p'?: string | number;
  '@_s1'?: string | number;
  '@_s2'?: string | number;
  '@_s3'?: string | number;
  '@_topspeed'?: string | number;
  '@_fcompound'?: string | number;
  '@_rcompound'?: string | number;
  '@_FL'?: string;
  '@_fl'?: string;
  '@_FR'?: string;
  '@_fr'?: string;
  '@_RL'?: string;
  '@_rl'?: string;
  '@_RR'?: string;
  '@_rr'?: string;
  '@_pit'?: string | number;
  '@_et'?: string | number;
  '@_twfl'?: string | number;
  '@_twfr'?: string | number;
  '@_twrl'?: string | number;
  '@_twrr'?: string | number;
  '@_fuel'?: string | number;
  '@_fuelUsed'?: string | number;
  '@_fuelused'?: string | number;
  '@_fused'?: string | number;
  '@_ve'?: string | number;
  '@_veUsed'?: string | number;
  '@_veused'?: string | number;
  '@_nrg'?: string | number;
  '@_nrgused'?: string | number;
  '#text'?: string | number;
  [key: string]: unknown;
}

export interface RawDriverXmlNode {
  Name?: string | number;
  CarType?: string | number;
  VehFile?: string | number;
  VehName?: string | number;
  CarClass?: string | number;
  CarNumber?: string | number;
  TeamName?: string | number;
  isPlayer?: string | number | boolean;
  Position?: string | number;
  ClassPosition?: string | number;
  Lap?: RawLapXmlNode | RawLapXmlNode[];
  GridPos?: string | number;
  GridPosition?: string | number;
  QualPosition?: string | number;
  Grid?: string | number;
  ClassGridPos?: string | number;
  ClassGridPosition?: string | number;
  ClassGrid?: string | number;
  FinishStatus?: string | number;
  FinishTime?: string | number;
  Reason?: string | number;
  Pitstops?: string | number;
  PitStops?: string | number;
  NumPitstops?: string | number;
  [key: string]: unknown;
}

export interface RawStreamIncidentNode {
  '@_et'?: string | number;
  '#text'?: string | number;
  [key: string]: unknown;
}

export interface RawStreamSectorNode {
  '@_et'?: string | number;
  '#text'?: string | number;
  [key: string]: unknown;
}

export interface RawStreamTrackLimitNode {
  '@_Driver'?: string | number;
  '@_driver'?: string | number;
  '@_et'?: string | number;
  '@_Lap'?: string | number;
  '@_WarningPoints'?: string | number;
  '@_warningpoints'?: string | number;
  '@_CurrentPoints'?: string | number;
  '@_currentpoints'?: string | number;
  '#text'?: string | number;
  [key: string]: unknown;
}

export interface RawStreamPenaltyNode {
  '@_Driver'?: string | number;
  '@_driver'?: string | number;
  '@_et'?: string | number;
  '@_Penalty'?: string | number;
  '@_penalty'?: string | number;
  '@_Reason'?: string | number;
  '@_reason'?: string | number;
  '#text'?: string | number;
  [key: string]: unknown;
}

export interface RawStreamXmlNode {
  Incident?: RawStreamIncidentNode | RawStreamIncidentNode[];
  Sector?: RawStreamSectorNode | RawStreamSectorNode[];
  TrackLimits?: RawStreamTrackLimitNode | RawStreamTrackLimitNode[];
  Penalty?: RawStreamPenaltyNode | RawStreamPenaltyNode[];
  [key: string]: unknown;
}

export interface RawSessionXmlNode {
  Driver?: RawDriverXmlNode | RawDriverXmlNode[];
  Stream?: RawStreamXmlNode;
  Setting?: string | number | boolean;
  ServerName?: string | number;
  Weather?: string | number;
  DamageMult?: unknown;
  FuelMult?: unknown;
  TireMult?: unknown;
  TireWarmers?: unknown;
  FixedSetups?: unknown;
  FreeSettings?: unknown;
  FixedUpgrades?: unknown;
  ParcFerme?: unknown;
  MechFailRate?: unknown;
  Minutes?: unknown;
  RaceTime?: unknown;
  RaceLaps?: unknown;
  VehiclesAllowed?: string | number;
  [key: string]: unknown;
}

/** fast-xml-parser output for the LMU results document consumed by LmuParser. */
export interface RawRaceResultsXmlNode extends RawSessionXmlNode {
  TrackVenue?: string;
  TrackCourse?: string;
  TrackEvent?: string;
  TrackLength?: string | number;
  TrackData?: string;
  TimeString?: string;
  DateTime?: string | number;
  GameVersion?: string;
  Qualify?: RawSessionXmlNode;
  Race?: RawSessionXmlNode;
  Practice1?: RawSessionXmlNode;
  Practice?: RawSessionXmlNode;
}

export interface ReplayFileEntry {
  name: string;
  path: string;
  fileSizeBytes: number;
  trackName: string;
  trackVenue?: string;
  trackCourse?: string;
  sessionCode: string; // e.g. P1, Q1, R1
  mtimeMs: number;
  eventTitle?: string;
  splitNo?: number;
  eventType?: string;
  durationSec?: number;
  /** LMU engine scene of the recording (from its metadata): names the exact layout. */
  sceneDesc?: string;
  hasRain?: boolean;
  maxRainIntensity?: number;
  weatherCondition?: WeatherCondition;
  ambientTemp?: number;
  trackTemp?: number;
}
