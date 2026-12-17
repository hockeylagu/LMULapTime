import path from 'path';
import { dataPlugin } from '../plugins/dataPlugin.js';
import type { ReplayMetadata, ReplayTrajectoryData } from '../../shared/types/index.js';
import type { LiveEvidenceReadRequest, LiveEvidenceResponse, LiveLapEvidence } from '../../shared/types/liveEvidence.js';
import type { ReplayRecordingService } from './replayRecordingService.js';
import type { NativeLapResult } from '../telemetry/nativeLap.js';
import { fuseNativeLap, type ReplayTelemetryService, type SessionDuckDbFiles } from './replayTelemetryService.js';
import {
  ReplayDriverNotFoundError, ReplayLapNotRecordedError, ReplayUnavailableError,
  type ReplayContextDriver, type ReplaySessionContext, type ReplayTimingLap,
} from './replayServiceTypes.js';
import { loadSessionReplay, type LoadedSessionReplay, type SessionReplaySources } from './sessionReplay.js';
import { applyPureOfficialLapValidation, downsampleTrajectoryResponse } from './decode/replayTransforms.js';
import { enrichTrajectoryWithTrackGeometry, stripLapEdgeSamples } from '../tracks/serverTrackSync.js';
import { pointBudgetForSpacing } from './decode/trajectoryDownsampler.js';
import { hasVerifiedLiveCapture } from '../core/live/dbLiveCaptureStore.js';
import { isPlayerLapPersonalBest } from '../core/sessionSummaries/contextQueries.js';
import { readSteeringForceFit } from '../core/dbSteeringForceFitStore.js';
import { getLiveLapEvidence } from '../live/capture/evidenceService.js';
import { carModel } from '../../shared/domain/vehicleMapping.js';
import { replayDaylightClock } from '../../shared/domain/scenery/replayDaylightClock.js';
import { fuseLiveTelemetry } from '../../shared/domain/live/liveTelemetryFusion.js';
import { withReplayWheelSlip } from '../../shared/domain/live/replayWheelSlip.js';

/** Where a lap's live capture is read: the capture folder and its reader (a worker, queued). */
export interface LiveEvidenceSource { directory: string; read: (request: LiveEvidenceReadRequest) => Promise<LiveLapEvidence> }

/** What serving a session lap reads besides the session replay: its replay lap, and whether a game session holds the scans. */
export interface SessionLapSources extends SessionReplaySources {
  replayRecordings: Pick<ReplayRecordingService, 'getMetadata' | 'getFullTrajectory'>;
  getScanStatus(): { heldForLiveSession?: boolean };
}

export interface SessionLapLocator { sessionId: string; driverOrdinal: number; lapOrdinal: number }

export interface SessionLapOptions {
  /** One point per this many metres; the full lap when unset. */
  pointSpacingM?: number;
  allowDuckDb: boolean;
}

/** A session lap and everything its build reads from the session and its replay, looked up once. */
export interface LapContext {
  locator: SessionLapLocator;
  session: ReplaySessionContext;
  replayName: string;
  /** The replay's metadata as stored, and composed with the session (track, cars, layout). */
  metadata: ReplayMetadata;
  composed: ReplayMetadata;
  driver: ReplayContextDriver;
  lap: ReplayTimingLap;
  slot: number;
  /** The results log's player (`session_drivers.is_player`): only the player's lap has DuckDB and live telemetry. */
  isPlayer: boolean;
  /** The official lap time; DuckDB laps are matched against it, or against the replay's when the results have none. */
  lapTimeSec?: number;
  duckdb: SessionDuckDbFiles;
}

/** The lap of a loaded session replay at a locator; throws a 404 error when the replay does not have it. */
export function lapContextOf(replay: LoadedSessionReplay, locator: SessionLapLocator): LapContext {
  const { session, replayName, metadata, composed } = replay;
  const driver = session.drivers[locator.driverOrdinal];
  const lap = driver?.laps[locator.lapOrdinal];
  if (!driver || !lap) throw new ReplayUnavailableError('Invalid session driver or lap locator');
  const replayDriver = [...replay.drivers].find(([, sessionDriver]) => sessionDriver === driver)?.[0];
  if (typeof replayDriver?.slot !== 'number') throw new ReplayDriverNotFoundError(driver.name, replayName);
  const lapTimeSec = typeof lap.lapTime === 'number' && lap.lapTime > 0 ? lap.lapTime : undefined;
  return {
    locator, session, replayName, metadata, composed, driver, lap, slot: replayDriver.slot, isPlayer: driver.isPlayer, lapTimeSec,
    duckdb: { files: replay.links.filesForSession(session.id), filename: replay.links.forSession(session) },
  };
}

export class ReplayTrajectoryService {
  public constructor(
    private readonly sources: SessionLapSources,
    private readonly telemetryService: ReplayTelemetryService,
    private readonly liveEvidence?: LiveEvidenceSource,
  ) {}

  /** The session lap, read with only its driver's laps (and the player's); throws a 404 error when it cannot be served. */
  public loadLapContext(locator: SessionLapLocator): LapContext {
    const replay = loadSessionReplay(this.sources, locator.sessionId, locator.driverOrdinal);
    if (!replay) throw new ReplayUnavailableError('Session replay is unavailable');
    return lapContextOf(replay, locator);
  }

  /** The lap the telemetry route serves. */
  public async getSessionLap(locator: SessionLapLocator, options: SessionLapOptions): Promise<ReplayTrajectoryData> {
    return this.buildSessionLap(this.loadLapContext(locator), options);
  }

  /**
   * The lap built from its replay lap and, for the player, its DuckDB lap and live capture. The three reads start
   * together (a lap the results did not time reads DuckDB once the replay lap gives its time); the live read waits for
   * the built lap before its final ownership check.
   */
  public async buildSessionLap(context: LapContext, options: SessionLapOptions): Promise<ReplayTrajectoryData> {
    const { session, locator } = context;
    const live = this.liveEvidence;
    const db = this.sources.sessionDb.getDb();
    // Checked before any read starts, so a failing check leaves no read without a handler.
    const readsLive = Boolean(live && context.isPlayer && hasVerifiedLiveCapture(db, session.id, locator.driverOrdinal));
    const replayRead = this.sources.replayRecordings.getFullTrajectory(path.join(this.sources.replaysDir, context.replayName), context.replayName, {
      driverSlot: context.slot,
      lapNumber: context.lap.lapNumber,
      playerName: this.sources.currentParser.configuredPlayerName,
      metadata: context.metadata,
    });
    // Without a time DuckDB's shifted lap numbers are ambiguous: a lap the results did not time waits for the replay's.
    const readNative = (lapTimeSec: number | undefined) => this.telemetryService.readLap(session.id, context.duckdb.files, context.lap.lapNumber, lapTimeSec)
      .catch((error: unknown) => {
        console.warn(`[DuckDB] Error reading DuckDB telemetry for session ${session.id}:`, error);
        return null;
      });
    const nativeRead = !(context.isPlayer && options.allowDuckDb && context.duckdb.files.length) ? null
      : context.lapTimeSec !== undefined ? readNative(context.lapTimeSec)
        : replayRead.then(full => readNative(full.laps?.find(entry => entry.lapNumber === context.lap.lapNumber)?.lapTimeSec), () => null);
    const built = this.build(context, replayRead, nativeRead, options);
    const evidenceRead = live && readsLive
      ? getLiveLapEvidence(db, live.directory, locator, () => Boolean(this.sources.getScanStatus().heldForLiveSession), async request => {
        const [samples] = await Promise.all([live.read({ ...request, samplesOnly: true }), built]);
        return samples;
      })
      : null;
    const [trajectory, evidence] = await Promise.all([built, evidenceRead]);
    return this.annotate(context, trajectory, evidence);
  }

  /** Fusion, official timing, the session lap list, track projection and line cut, downsampling, then the car. */
  private async build(context: LapContext, replayRead: Promise<ReplayTrajectoryData>, nativeRead: Promise<NativeLapResult> | null,
    options: SessionLapOptions): Promise<ReplayTrajectoryData> {
    const { session, driver, lap, composed, replayName } = context;
    const fullTrajectory = await replayRead;
    // A session lap the recording missed has no segment: never serve the replay's default lap in its place.
    if (fullTrajectory.laps?.length && !fullTrajectory.laps.some(entry => entry.lapNumber === lap.lapNumber)) {
      throw new ReplayLapNotRecordedError(lap.lapNumber, replayName);
    }
    // Kept at full resolution until the lap has been projected on the track and cut at the line.
    const replayOnly = () => ({ trajectory: { ...fullTrajectory, source: 'vcr' as const }, fused: false });
    const found = nativeRead ? await nativeRead : null;
    let telemetry: { trajectory: ReplayTrajectoryData; fused: boolean };
    try {
      telemetry = nativeRead ? fuseNativeLap(fullTrajectory, found, context.duckdb) : replayOnly();
    } catch (error) {
      // A lap whose DuckDB samples cannot be fused is served from the replay alone.
      console.warn(`[DuckDB] Error fusing DuckDB telemetry for session ${session.id}:`, error);
      telemetry = replayOnly();
    }
    let trajectory = applyPureOfficialLapValidation(telemetry.trajectory, session, driver);
    // Inspector navigation, consistency and comparison all consume this list: the session laps that
    // have a replay segment, invalid ones included. Replay-only segments have no session locator, and a
    // session lap the recording missed has nothing to show.
    const replayLaps = new Map(trajectory.laps?.map(entry => [entry.lapNumber, entry]));
    trajectory.laps = driver.laps.flatMap(entry => {
      const replayLap = replayLaps.get(entry.lapNumber);
      return replayLap ? [replayLap] : [];
    });

    try {
      trajectory = enrichTrajectoryWithTrackGeometry(trajectory, session.trackVenue || composed.trackVenue, session.trackCourse || composed.trackCourse,
        replayName, composed.sceneDesc, session.trackLengthMeters, telemetry.fused ? 'owned' : 'shared');
    } catch (error) {
      console.warn(`[serverTrackSync] Failed to enrich trajectory for ${replayName}:`, error);
    }
    stripLapEdgeSamples(trajectory);
    trajectory = downsampleTrajectoryResponse(trajectory, options.pointSpacingM
      ? pointBudgetForSpacing(trajectory.points, trajectory.trackLengthM, options.pointSpacingM)
      : undefined);
    if (!trajectory.layoutKey && composed.layoutKey) trajectory.layoutKey = composed.layoutKey;

    const selectedSlot = trajectory.driverSlot ?? context.slot;
    const selectedDriver = composed.drivers.find(entry => entry.slot === selectedSlot);
    trajectory.vehicleIdentity = selectedDriver ? {
      vehicleId: selectedDriver.vehicleId,
      carType: selectedDriver.carType,
      carClass: selectedDriver.carClass,
      livery: selectedDriver.livery,
    } : undefined;
    trajectory.vehicleData = selectedDriver ? dataPlugin.vehicle(selectedDriver) ?? undefined : undefined;
    trajectory.dataPluginRevision = dataPlugin.status.revision;
    trajectory.sessionId = session.id;
    trajectory.driverOrdinal = context.locator.driverOrdinal;
    trajectory.lapOrdinal = context.locator.lapOrdinal;
    // A lap without measured FFB gets its car's fit, from which the client estimates the steering force.
    const steeringForceFit = trajectory.source === 'duckdb' ? undefined
      : readSteeringForceFit(this.sources.sessionDb.getDb(), carModel(trajectory.vehicleIdentity?.carType ?? null));
    if (steeringForceFit) trajectory.steeringForceFit = steeringForceFit;
    return trajectory;
  }

  /** The lap start's in-game clock, the personal-best flag, the live capture, then the wheel-slip estimate. */
  private annotate(context: LapContext, trajectory: ReplayTrajectoryData, evidence: LiveEvidenceResponse | null): ReplayTrajectoryData {
    const { session, metadata, lap, locator } = context;
    const sessionTimeSec = lap.elapsedSeconds ?? (trajectory.timeReference === 'session' ? trajectory.lapStartTimeSec : undefined) ?? 0;
    const daylightClock = replayDaylightClock(session.sessionType, metadata.sessionStartMinute, sessionTimeSec,
      metadata.cloudCover, metadata.cloudField, metadata.cloudVariants, metadata.sceneDesc);
    const isPersonalBest = context.isPlayer && isPlayerLapPersonalBest(this.sources.sessionDb.getDb(), session.id, locator.driverOrdinal, locator.lapOrdinal);
    let annotated: ReplayTrajectoryData = {
      ...trajectory,
      ...(daylightClock ? { daylightClock } : {}),
      ...(isPersonalBest ? { isPersonalBest: true } : {}),
    };
    // The player's lap with a verified live capture takes its measured yaw, slip and wheel slip; others estimate wheel slip.
    if (evidence) annotated = fuseLiveTelemetry(annotated, evidence);
    return { ...annotated, points: withReplayWheelSlip(annotated.points) };
  }
}
