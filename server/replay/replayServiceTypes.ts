import { DetailedSession, DriverData, LapData } from '../../shared/types/index.js';

/** Official timing fields used by replay metadata and lap validation, without events or passes. */
export type ReplayTimingLap = Pick<LapData, 'lapNumber' | 'lapTime' | 's1' | 's2' | 's3' |
  'isValid' | 'isPitStop' | 'isOutLap' | 'nonRepresentativeReason' | 'conditions' | 'lapOrdinal' | 'elapsedSeconds'>;
export type ReplayContextDriver = Pick<DriverData, 'name' | 'carType' | 'carClass' |
  'bestLapTime' | 'isPlayer' | 'driverOrdinal' | 'finishStatus'> & { laps: ReplayTimingLap[] };
export type ReplaySessionContext = Pick<DetailedSession, 'id' | 'trackVenue' | 'trackCourse' |
  'trackLengthMeters' | 'sessionType' | 'totalLapsCount' | 'matchingReplayFile'> & {
  drivers: ReplayContextDriver[];
  playerDriver?: ReplayContextDriver;
};

export interface ReplayTrajectoryRequest {
  session: ReplaySessionContext;
  driverOrdinal: number;
  lapOrdinal: number;
  maxPoints: number;
  /** When set, the lap is served at one point per this many metres instead of `maxPoints`. */
  pointSpacingM?: number;
  allowDuckDb: boolean;
}

/** Thrown when a session lap cannot be served from its replay: no linked replay, no file or cache, a replay that cannot be decoded. */
export class ReplayUnavailableError extends Error {
  /** HTTP status the API answers with (server/errorHandler.ts). */
  public readonly status = 404;
  public constructor(message: string) {
    super(message);
    this.name = 'ReplayUnavailableError';
  }
}

/** Thrown when a trajectory is requested for a named driver who is not in the replay. */
export class ReplayDriverNotFoundError extends Error {
  /** HTTP status the API answers with (server/errorHandler.ts). */
  public readonly status = 404;
  public constructor(driverName: string, replayName: string) {
    super(`Driver "${driverName}" is not in replay "${replayName}"`);
    this.name = 'ReplayDriverNotFoundError';
  }
}

/** Thrown when a session lap has no segment in the replay (for example an inferred lap the recording missed). */
export class ReplayLapNotRecordedError extends Error {
  /** HTTP status the API answers with (server/errorHandler.ts). */
  public readonly status = 404;
  public constructor(lapNumber: number, replayName: string) {
    super(`Lap ${lapNumber} is not in replay "${replayName}"`);
    this.name = 'ReplayLapNotRecordedError';
  }
}

/** Thrown when LMU has deleted the replay and the cache holds no laps for the requested driver. */
export class ReplayDriverNotRecordedError extends ReplayDriverNotFoundError {
  public constructor(driverSlot: number, replayName: string) {
    super(`slot ${driverSlot}`, replayName);
    this.message = `Driver slot ${driverSlot} has no recorded laps in replay "${replayName}", and the replay file has been deleted`;
    this.name = 'ReplayDriverNotRecordedError';
  }
}
