import path from 'path';
import { dataPlugin } from '../plugins/dataPlugin.js';
import { ReplayMetadata, ReplayTrajectoryData } from '../../shared/types/index.js';
import { ReplayRecordingService } from './replayRecordingService.js';
import { ReplayTelemetryService } from './replayTelemetryService.js';
import { ReplayDriverNotFoundError, ReplayLapNotRecordedError, ReplayTrajectoryRequest, ReplayUnavailableError } from './replayServiceTypes.js';
import { composeReplayMetadata } from './replayMetadataService.js';
import { matchReplayDrivers } from '../../shared/domain/sessions/replayDrivers.js';
import {
  applyPureOfficialLapValidation,
  downsampleTrajectoryResponse,
} from './decode/replayTransforms.js';
import { getCircuitSpecification } from '../../shared/domain/circuitSpecs.js';
import { enrichTrajectoryWithTrackGeometry, stripLapEdgeSamples } from '../tracks/serverTrackSync.js';
import { pointBudgetForSpacing } from './decode/trajectoryDownsampler.js';

export class ReplayTrajectoryService {
  public constructor(
    private readonly replaysDir: string,
    private readonly replayRecordings: ReplayRecordingService,
    private readonly currentParser: { configuredPlayerName: string },
    private readonly telemetryService: ReplayTelemetryService
  ) {}

  public async getTrajectory(request: ReplayTrajectoryRequest): Promise<ReplayTrajectoryData> {
    const matchedSession = request.session;
    const replayName = matchedSession.matchingReplayFile?.name;
    if (!replayName) throw new ReplayUnavailableError(`Session "${matchedSession.id}" has no linked replay`);
    const matchedDriver = matchedSession.drivers[request.driverOrdinal];
    const recordingLap = matchedDriver?.laps[request.lapOrdinal];
    if (!matchedDriver || !recordingLap) throw new ReplayUnavailableError('Invalid session driver or lap locator');
    const filePath = path.join(this.replaysDir, replayName);
    const configuredPlayer = this.currentParser.configuredPlayerName;
    const driverName = matchedDriver.name;
    let rawMetadata: ReplayMetadata;
    try { rawMetadata = this.replayRecordings.getMetadata(filePath, replayName, configuredPlayer); }
    catch { throw new ReplayDriverNotFoundError(driverName, replayName); }
    const replayDriver = [...matchReplayDrivers(matchedSession.drivers, rawMetadata.drivers)]
      .find(([, sessionDriver]) => sessionDriver === matchedDriver)?.[0];
    const driverSlot = typeof replayDriver?.slot === 'number' ? replayDriver.slot : undefined;
    if (driverSlot === undefined) {
      throw new ReplayDriverNotFoundError(driverName, replayName);
    }

    const metadata = composeReplayMetadata({
      metadata: rawMetadata,
      replayName,
      matchedSession,
    });

    const isPlayer = typeof driverSlot === 'number'
      ? Boolean(metadata?.drivers?.find(driver => driver.slot === driverSlot)?.isPlayer)
      : false;

    // Start the DuckDB lap read before the replay lap: its cache blob is decompressed in the background (or the .duckdb
    // file read on a miss) while the replay lap loads. That load is a short read of the SQLite cache, except on a
    // cache miss, when the .Vcr is decoded in a worker and the overlap pays off.
    // Both prefetch and enrichWithTelemetry use the same lap time so cache keys always match. The results XML time comes
    // first: selectNativeLap matches DuckDB laps against the official time; the replay's lap time is the fallback.
    const expectedLapTimeSec = typeof recordingLap.lapTime === 'number' && recordingLap.lapTime > 0
      ? recordingLap.lapTime
      : metadata.laps?.find(lap => lap.lapNumber === recordingLap.lapNumber)?.lapTimeSec;
    const prefetchedLap = isPlayer && request.allowDuckDb
      ? this.telemetryService.prefetchLap(matchedSession.id, recordingLap.lapNumber, expectedLapTimeSec)
      : null;

    const fullTrajectory = await this.replayRecordings.getFullTrajectory(filePath, replayName, {
      driverSlot,
      lapNumber: recordingLap.lapNumber,
      playerName: configuredPlayer,
      metadata: rawMetadata,
    });
    // A session lap the recording missed has no segment: never serve the replay's default lap in its place.
    if (fullTrajectory.laps?.length && !fullTrajectory.laps.some(lap => lap.lapNumber === recordingLap.lapNumber)) {
      throw new ReplayLapNotRecordedError(recordingLap.lapNumber, replayName);
    }

    // Kept at full resolution until the lap has been projected on the track and cut at the line.
    let trajectory: ReplayTrajectoryData = {
      ...fullTrajectory,
      source: 'vcr',
    };

    const telemetryResult = await this.telemetryService.enrichWithTelemetry({
      sessionId: matchedSession.id,
      isPlayer,
      allowDuckDb: request.allowDuckDb,
      metadata,
      matchedSession,
      fullTrajectory,
      currentTrajectory: trajectory,
      lapNumber: recordingLap.lapNumber,
      lapTimeSec: expectedLapTimeSec,
      prefetchedLap,
    });
    trajectory = telemetryResult.trajectory;

    trajectory = applyPureOfficialLapValidation(trajectory, matchedSession, matchedDriver);
    // Inspector navigation, consistency and comparison all consume this list: the session laps that
    // have a replay segment, invalid ones included. Replay-only segments have no session locator, and a
    // session lap the recording missed has nothing to show.
    const replayLaps = new Map(trajectory.laps?.map(lap => [lap.lapNumber, lap]));
    trajectory.laps = matchedDriver.laps.flatMap(lap => {
      const replayLap = replayLaps.get(lap.lapNumber);
      return replayLap ? [replayLap] : [];
    });

    const venue = matchedSession?.trackVenue || metadata?.trackVenue;
    const course = matchedSession?.trackCourse || metadata?.trackCourse;
    const sceneDesc = metadata?.sceneDesc;
    const trackLengthMeters = matchedSession?.trackLengthMeters;

    try {
      trajectory = enrichTrajectoryWithTrackGeometry(
        trajectory,
        venue,
        course,
        replayName,
        sceneDesc,
        trackLengthMeters,
        telemetryResult.fused ? 'owned' : 'shared',
      );
    } catch (error) {
      console.warn(`[serverTrackSync] Failed to enrich trajectory for ${replayName}:`, error);
    }

    stripLapEdgeSamples(trajectory);
    const pointBudget = request.pointSpacingM
      ? pointBudgetForSpacing(trajectory.points, trajectory.trackLengthM, request.pointSpacingM)
      : request.maxPoints;
    trajectory = downsampleTrajectoryResponse(trajectory, pointBudget);

    if (!trajectory.layoutKey) {
      const circuitSpec = getCircuitSpecification(venue, course, sceneDesc, replayName, null, trackLengthMeters);
      if (circuitSpec.layoutKey !== 'unknown') {
        trajectory.layoutKey = circuitSpec.layoutKey;
      }
    }

    const selectedSlot=trajectory.driverSlot ?? driverSlot;
    const selectedDriver=selectedSlot !== undefined ? metadata?.drivers.find(d=>d.slot===selectedSlot) : undefined;
    trajectory.vehicleIdentity = selectedDriver ? {
      vehicleId: selectedDriver.vehicleId,
      carType: selectedDriver.carType,
      carClass: selectedDriver.carClass,
      livery: selectedDriver.livery,
    } : undefined;
    trajectory.vehicleData=selectedDriver ? dataPlugin.vehicle(selectedDriver) ?? undefined : undefined;
    trajectory.dataPluginRevision=dataPlugin.status.revision;
    trajectory.sessionId = matchedSession.id;
    trajectory.driverOrdinal = request.driverOrdinal;
    trajectory.lapOrdinal = request.lapOrdinal;
    return trajectory;
  }
}
