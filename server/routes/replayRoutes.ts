import { SAFETY_CAR_CLASS } from '../../shared/domain/vehicleMapping.js';
import { dataPlugin } from '../plugins/dataPlugin.js';
import { resolveVehicleHandling } from '../../shared/domain/vehicles/handling.js';
import path from 'path';
import { Router } from 'express';
import { ServerContext } from '../core/serverContext.js';
import { composeReplayMetadata } from '../replay/replayMetadataService.js';
import { ReplayTelemetryService } from '../replay/replayTelemetryService.js';
import { ReplayTrajectoryService } from '../replay/replayTrajectoryService.js';
import { LapTelemetryCache } from '../replay/lapTelemetryCache.js';
import { compactTrajectoryForTransport } from '../replay/compactTelemetryPayload.js';
import { ReplayDriverNotFoundError } from '../replay/replayServiceTypes.js';
import { TelemetryLinks } from '../telemetry/telemetryLinks.js';
import { RaceReplayService } from '../traffic/raceReplayService.js';
import { getReplayLapBlobs, getReplayLapSignature } from '../core/replay/dbReplayLapRows.js';
import { cornerPassLaps, readSessionCornerPasses } from '../corners/sessionCornerPasses.js';
import { replayClassesBySlot } from '../corners/cornerPassService.js';
import type { PassKind } from '../core/replay/dbCornerPassStore.js';
import { raceDistancesFromPasses } from '../traffic/raceDistances.js';
import { getReplayStoredSignature } from '../core/replay/dbReplayIngestStore.js';
import { getDriverEvents, getReplayLaps, getReplayRunningOrder } from '../core/replay/dbReplayLapStore.js';
import { readRoadWaterAround } from '../core/replay/dbRoadWaterStore.js';
import { parseBoundedInteger, queryString } from './queryParams.js';
import { readReplaySessionContext } from '../core/sessionRows/replayContext.js';
import { getVerifiedLiveCaptureVersion } from '../core/live/dbLiveCaptureStore.js';
import { readSteeringForceFit } from '../core/dbSteeringForceFitStore.js';
import { carModel } from '../corners/cornerAnalysisService.js';
import { replayDaylightClock } from '../../shared/domain/scenery/replayDaylightClock.js';
import type { ReplayDaylightClock, ReplayMetadata, ReplayTrajectoryData, SessionReplay } from '../../shared/types/index.js';
import { raceCars } from '../../shared/domain/raceReplay/raceCars.js';
import type { ReplaySessionContext } from '../replay/replayServiceTypes.js';
import { resolveDriverCarClass } from '../../shared/domain/vehicleMapping.js';
import { nonFinishStatus } from '../../shared/domain/raceReplay/nonFinishStatus.js';
import { getLiveLapEvidence } from '../live/capture/evidenceService.js';
import { fuseLiveTelemetry } from '../../shared/domain/live/liveTelemetryFusion.js';
import { withReplayWheelSlip } from '../../shared/domain/live/replayWheelSlip.js';
import type { LiveEvidenceReadRequest, LiveLapEvidence } from '../../shared/types/liveEvidence.js';

/** Where a lap's live capture is read: the capture folder and its reader (a worker, queued). */
export interface LiveEvidenceSource { directory: string; read: (request: LiveEvidenceReadRequest) => Promise<LiveLapEvidence> }

/** The session replay's routes; without `liveEvidence` a lap is served without its live capture. */
export function createReplayRouter(context: ServerContext, liveEvidence?: LiveEvidenceSource): Router {
  const router = Router();
  const telemetryService = new ReplayTelemetryService(context.sessionDb);
  const trajectoryService = new ReplayTrajectoryService(
    context.replaysDir,
    context.replayRecordings,
    context.currentParser,
    telemetryService
  );
  const lapTelemetryCache = new LapTelemetryCache();
  const db = () => context.sessionDb.getDb();
  const raceService = new RaceReplayService({
    getReplaySignature: filename => getReplayStoredSignature(db(), filename),
    getReplayLaps: filename => {
      const drivers = context.sessionDb.getStoredReplayFileInfo(filename)?.metadata.drivers ?? [];
      const pace = new Set(drivers.filter(driver => driver.carClass === SAFETY_CAR_CLASS).map(driver => driver.slot));
      return getReplayLaps(db(), filename).filter(lap => !pace.has(lap.driverSlot));
    },
    getReplayLapBlobs: (filename, laps) => getReplayLapBlobs(db(), filename, laps, 'poseRuns'),
    getReplayRunningOrder: filename => getReplayRunningOrder(db(), filename),
    getReplayDriverEvents: filename => getDriverEvents(db(), filename),
  });

  router.get('/replays/cache', (_req, res) => {
    try {
      res.json(context.sessionDb.getReplayCacheList(context.replaysDir));
    } catch (error: unknown) {
      console.error('Failed to list cached replays:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to list cached replays' });
    }
  });

  /** The session replay's metadata, its drivers matched to the session's drivers by name; null without a replay. */
  const sessionReplayMetadata = (sessionId: string) => {
    const session = readReplaySessionContext(context.sessionDb.getDb(), sessionId, 'all');
    const replayName = session?.matchingReplayFile?.name;
    if (!session || !replayName) return null;
    const filePath = path.join(context.replaysDir, replayName);
    const metadata = context.replayRecordings.getMetadata(filePath, replayName, context.currentParser.configuredPlayerName);
    const composed = composeReplayMetadata({
      metadata,
      replayName,
      matchedSession: session,
      duckdbFilename: TelemetryLinks.load(context.sessionDb, session.id).forSession(session),
    });
    const replayNameCounts = new Map<string, number>();
    for (const driver of composed.drivers) {
      const key = driver.name.trim().toLowerCase();
      if (key) replayNameCounts.set(key, (replayNameCounts.get(key) ?? 0) + 1);
    }
    for (const driver of composed.drivers) {
      const key = driver.name.trim().toLowerCase();
      const matches = key && replayNameCounts.get(key) === 1
        ? session.drivers.flatMap((item, ordinal) => item.name.trim().toLowerCase() === key ? [ordinal] : [])
        : [];
      if (matches.length !== 1) continue;
      const ordinal = matches[0];
      driver.sessionDriverOrdinal = session.drivers[ordinal].driverOrdinal ?? ordinal;
      const sessionLapOrdinals: Record<string, number> = {};
      session.drivers[ordinal].laps.forEach((lap, lapOrdinal) => {
        sessionLapOrdinals[String(lap.lapNumber)] = lap.lapOrdinal ?? lapOrdinal;
      });
      driver.sessionLapOrdinals = sessionLapOrdinals;
    }
    return { replayName, metadata, composed, session };
  };

  // The session replay for both modes: its header, drivers (each with its session laps, steering and result) and weather, and the
  // race on the replay clock (laps, running order, events; the pose windows come apart).
  router.get('/sessions/:sessionId/replay', (req, res) => {
    try {
      const replay = sessionReplayMetadata(req.params.sessionId);
      if (!replay) return res.status(404).json({ error: 'Session replay is unavailable' });
      const { composed, metadata, replayName, session } = replay;
      const finishStatus = (ordinal?: number) => session.drivers.find(driver => driver.driverOrdinal === ordinal)?.finishStatus;
      const drivers = composed.drivers.map(driver => ({ ...driver,
        handling: resolveVehicleHandling(dataPlugin.vehicle({vehicleId: driver.vehicleId, carType: driver.carType, carClass: driver.carClass}) ?? undefined),
        retired: nonFinishStatus(finishStatus(driver.sessionDriverOrdinal)) }));
      const body: SessionReplay = { ...composed, drivers, race: raceService.getTimeline({ replayName, trackVenue: metadata.trackName,
        trackCourse: metadata.trackCourse, sceneDesc: metadata.sceneDesc, slots: raceCars(drivers).map(car => car.slot) }) };
      res.json(body);
    } catch (error: unknown) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Session telemetry metadata unavailable' });
    }
  });

  /** The lap start's in-game clock, from the session replay's race start and the lap's session start; none without a session replay. */
  const lapDaylightClock = (session: ReplaySessionContext, driverOrdinal: number, lapOrdinal: number, trajectory: ReplayTrajectoryData): ReplayDaylightClock | undefined => {
    const replayName = session.matchingReplayFile?.name;
    if (!replayName) return undefined;
    let metadata: ReplayMetadata;
    try {
      metadata = context.replayRecordings.getMetadata(path.join(context.replaysDir, replayName), replayName, context.currentParser.configuredPlayerName);
    } catch { return undefined; }
    const lap = session.drivers.find(driver => driver.driverOrdinal === driverOrdinal)?.laps.find(entry => entry.lapOrdinal === lapOrdinal);
    const sessionTimeSec = lap?.elapsedSeconds ?? (trajectory.timeReference === 'session' ? trajectory.lapStartTimeSec : undefined) ?? 0;
    return replayDaylightClock(session.sessionType, metadata.sessionStartMinute, sessionTimeSec, metadata.cloudCover, metadata.cloudField, metadata.cloudVariants, metadata.sceneDesc);
  };

  router.get('/sessions/:sessionId/drivers/:driverOrdinal/laps/:lapOrdinal/telemetry', async (req, res) => {
    const sessionId = req.params.sessionId;
    if (!context.sessionDb.getDb().prepare('SELECT 1 FROM sessions WHERE id = ?').get(sessionId)) {
      return res.status(404).json({ error: 'Session not found' });
    }
    let driverOrdinal: number;
    let lapOrdinal: number;
    try {
      const parsedDriverOrdinal = parseBoundedInteger(req.params.driverOrdinal, 'driverOrdinal', 0, 128);
      const parsedLapOrdinal = parseBoundedInteger(req.params.lapOrdinal, 'lapOrdinal', 0, 100000);
      if (parsedDriverOrdinal === undefined || parsedLapOrdinal === undefined) {
        return res.status(400).json({ error: 'driverOrdinal and lapOrdinal are required' });
      }
      driverOrdinal = parsedDriverOrdinal;
      lapOrdinal = parsedLapOrdinal;
    } catch (error: unknown) {
      return res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid telemetry locator' });
    }
    // A lap is served in full unless a point spacing is asked for.
    let pointSpacingM: number | undefined;
    const spacing = queryString(req.query.pointSpacingM);
    if (spacing !== undefined) {
      pointSpacingM = /^\d+(\.\d+)?$/.test(spacing) ? Number(spacing) : NaN;
      if (!(pointSpacingM >= 0.25 && pointSpacingM <= 100)) return res.status(400).json({ error: 'Invalid pointSpacingM' });
    }
    try {
      const trajectorySession = readReplaySessionContext(context.sessionDb.getDb(), sessionId, driverOrdinal);
      if (!trajectorySession) return res.status(404).json({ error: 'Session not found' });
      const allowDuckDb = queryString(req.query.source)?.toLowerCase() !== 'vcr';
      const replayName = trajectorySession.matchingReplayFile?.name ?? '';
      const heldForLiveSession = Boolean(context.getScanStatus().heldForLiveSession);
      const liveCaptureVersion = liveEvidence ? getVerifiedLiveCaptureVersion(db(), sessionId, driverOrdinal) : null;
      const cacheKey = JSON.stringify([
        sessionId, driverOrdinal, lapOrdinal, pointSpacingM ?? 0, allowDuckDb ? 1 : 0,
        context.sessionDb.getSessionRevision(),
        context.sessionDb.getTelemetryMetadataRevision(),
        dataPlugin.status.revision,
        replayName ? getReplayStoredSignature(db(), replayName) : null,
        replayName ? getReplayLapSignature(db(), replayName) : null,
        heldForLiveSession ? 1 : 0,
        liveCaptureVersion,
      ]);
      const cachedPayload = lapTelemetryCache.get(cacheKey);
      if (cachedPayload) {
        return res.type('application/json').send(cachedPayload);
      }
      const trajectoryRequest = trajectoryService.getTrajectory({
        session: trajectorySession,
        driverOrdinal,
        lapOrdinal,
        maxPoints: 0,
        pointSpacingM,
        allowDuckDb,
      });
      // Start the capture worker alongside replay processing. Keep the final ownership check
      // inside getLiveLapEvidence after both reads, even when the capture finishes first.
      const evidenceRequest = liveEvidence && liveCaptureVersion !== null
        ? getLiveLapEvidence(db(), liveEvidence.directory, { sessionId, driverOrdinal, lapOrdinal },
          () => Boolean(context.getScanStatus().heldForLiveSession), async request => {
            const [samples] = await Promise.all([liveEvidence.read({ ...request, samplesOnly: true }), trajectoryRequest]);
            return samples;
          })
        : null;
      const [trajectory, evidence] = await Promise.all([trajectoryRequest, evidenceRequest]);
      // A lap without measured FFB gets its car's fit, from which the client estimates the steering force.
      const steeringForceFit = trajectory.source === 'duckdb' ? undefined
        : readSteeringForceFit(context.sessionDb.getDb(), carModel(trajectory.vehicleIdentity?.carType ?? null));
      if (steeringForceFit) trajectory.steeringForceFit = steeringForceFit;
      const daylightClock = lapDaylightClock(trajectorySession, driverOrdinal, lapOrdinal, trajectory);
      let lap: ReplayTrajectoryData = { ...trajectory, ...(daylightClock ? { daylightClock } : {}) };
      // The player's lap with a verified live capture takes its measured yaw, slip and wheel slip; others estimate wheel slip.
      if (evidence) lap = fuseLiveTelemetry(lap, evidence);
      const payload = Buffer.from(JSON.stringify(compactTrajectoryForTransport({ ...lap, points: withReplayWheelSlip(lap.points) })), 'utf8');
      if (lap.liveCaptureOverlay?.state !== 'unavailable') {
        lapTelemetryCache.set(cacheKey, payload);
      }
      res.type('application/json').send(payload);
    } catch (error: unknown) {
      if (error instanceof ReplayDriverNotFoundError) return res.status(404).json({ error: error.message });
      res.status(404).json({ error: error instanceof Error ? error.message : 'Session telemetry unavailable' });
    }
  });

  /** The replay's cars as the corner passes name them. */
  const replayPassCars = (replay: NonNullable<ReturnType<typeof sessionReplayMetadata>>) => replay.composed.drivers.flatMap(driver =>
    typeof driver.slot === 'number' ? [{
      slot: driver.slot, name: driver.name, carClass: resolveDriverCarClass(driver) || undefined, carNumber: driver.carNumber, sessionDriverOrdinal: driver.sessionDriverOrdinal,
    }] : []);
  /** The session replay's corner passes (every car's, or one driver's; turns or sequences), as the corner-passes route serves them. */
  const sessionCornerPasses = (replay: NonNullable<ReturnType<typeof sessionReplayMetadata>>, slot?: number, kind?: PassKind) => {
    const cars = replayPassCars(replay);
    const sessionLaps = new Map(replay.session.drivers.map(driver => [driver.driverOrdinal, driver.laps]));
    return readSessionCornerPasses({
      getReplayLapSignature: filename => getReplayLapSignature(db(), filename),
      getCornerPassBuild: (filename, passKind) => context.sessionDb.getCornerPassBuild(filename, passKind),
      listCornerPasses: (filename, passKind) => context.sessionDb.listCornerPasses(filename, passKind),
      listCornerPassLaps: filename => cornerPassLaps(getReplayLaps(db(), filename), cars, ordinal => sessionLaps.get(ordinal)),
      listContacts: filename => getDriverEvents(db(), filename).flatMap(event => event.kind === 'contact' ? [{ slot: event.driverSlot, timeSec: event.timeSec }] : []),
      classesBySlot: () => replayClassesBySlot(replay.metadata),
      getSequenceMap: (layoutKey, carClass) => context.sessionDb.getSequenceMap(layoutKey, carClass),
    }, replay.replayName, cars, { slot, kind });
  };

  // Every car's distance along the track once a second (the race view's live gaps), from the corner passes.
  router.get('/sessions/:sessionId/replay/distances', (req, res) => {
    try {
      const replay = sessionReplayMetadata(req.params.sessionId);
      if (!replay) return res.status(404).json({ error: 'Session replay is unavailable' });
      const passes = sessionCornerPasses(replay);
      if (!passes.available) return res.status(404).json({ error: passes.reason });
      res.json(raceDistancesFromPasses(passes));
    } catch (error: unknown) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Race progress unavailable' });
    }
  });

  router.get('/sessions/:sessionId/replay/poses', async (req, res) => {
    let index: number;
    try {
      const parsed = parseBoundedInteger(req.query.window, 'window', 0, 100000);
      if (parsed === undefined) return res.status(400).json({ error: 'window is required' });
      index = parsed;
    } catch (error: unknown) {
      return res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid window' });
    }
    try {
      const session = readReplaySessionContext(context.sessionDb.getDb(), req.params.sessionId, 'none');
      const replayName = session?.matchingReplayFile?.name;
      if (!replayName) return res.status(404).json({ error: 'Session replay is unavailable' });
      const body = await raceService.getPoseWindow(replayName, index);
      res.type('application/octet-stream').send(Buffer.from(body.buffer, body.byteOffset, body.byteLength));
    } catch (error: unknown) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Race poses unavailable' });
    }
  });

  // The replay's road water around session time t: u32 LE elements, f32 LE t0, f32 LE t1, then the 4-bit packed water at t0 and at t1
  // (ceil(elements / 2) bytes each, low nibble = even element, byte = level x 17); t0 <= t < t1, both the last at or past it.
  router.get('/sessions/:sessionId/replay/road-water', (req, res) => {
    const t = Number(queryString(req.query.t));
    if (!Number.isFinite(t) || t < 0) return res.status(400).json({ error: 't is the session time in seconds' });
    try {
      const replayName = readReplaySessionContext(db(), req.params.sessionId, 'none')?.matchingReplayFile?.name;
      const water = replayName ? readRoadWaterAround(db(), replayName, t) : null;
      if (!water) return res.status(404).json({ error: 'The session replay has no road water' });
      const half = Math.ceil(water.elements / 2), body = Buffer.alloc(12 + 2 * half);
      body.writeUInt32LE(water.elements, 0);
      body.writeFloatLE(water.t0, 4);
      body.writeFloatLE(water.t1, 8);
      body.set(water.at0, 12);
      body.set(water.at1, 12 + half);
      res.type('application/octet-stream').send(body);
    } catch (error: unknown) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Road water unavailable' });
    }
  });

  router.get('/sessions/:sessionId/replay/corner-passes', (req, res) => {
    let driverOrdinal: number | undefined;
    try {
      driverOrdinal = parseBoundedInteger(req.query.driverOrdinal, 'driverOrdinal', 0, 128);
    } catch (error: unknown) {
      return res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid driverOrdinal' });
    }
    const segments = queryString(req.query.segments) ?? 'turns';
    if (segments !== 'turns' && segments !== 'sequences') return res.status(400).json({ error: 'segments is turns or sequences' });
    try {
      const replay = sessionReplayMetadata(req.params.sessionId);
      if (!replay) return res.status(404).json({ error: 'Session replay is unavailable' });
      const slot = driverOrdinal === undefined ? undefined : replayPassCars(replay).find(car => car.sessionDriverOrdinal === driverOrdinal)?.slot;
      if (driverOrdinal !== undefined && slot === undefined) return res.status(404).json({ error: 'The driver is not in this session replay' });
      res.json(sessionCornerPasses(replay, slot, segments));
    } catch (error: unknown) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Corner passes unavailable' });
    }
  });

  return router;
}
