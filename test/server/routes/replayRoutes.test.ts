import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { ReplayRecordingService } from '../../../server/replay/replayRecordingService.js';
import { SessionDatabase } from '../../../server/core/db.js';
import { createReplayRouter } from '../../../server/routes/replayRoutes.js';
import { errorHandler } from '../../../server/errorHandler.js';
import { ServerContext } from '../../../server/core/serverContext.js';
import { TelemetryCatalog } from '../../../server/telemetry/telemetryCatalog.js';
import type { DetailedSession } from '../../../shared/types/index.js';
import { createSliceVcrBuffer } from '../../utils/mockVcr.js';
import { session as sessionFixture, driver, lap } from '../core/sessionRows/builders.js';
import { ReplayTrajectoryService } from '../../../server/replay/replayTrajectoryService.js';
import { ReplayTelemetryService } from '../../../server/replay/replayTelemetryService.js';
import { RaceReplayService } from '../../../server/traffic/raceReplayService.js';
import type { ReplayTrajectoryData, SessionReplay } from '../../../shared/types/index.js';
import { raceCars } from '../../../shared/domain/raceReplay/raceCars.js';
import { setLiveCaptureMatch, upsertLiveCapture } from '../../../server/core/live/dbLiveCaptureStore.js';
import type { LiveCaptureManifest } from '../../../shared/types/liveCapture.js';
import type { LiveLapEvidence } from '../../../shared/types/liveEvidence.js';
import { encodeRoadWater, replaceRoadWater } from '../../../server/core/replay/dbRoadWaterStore.js';
import { decodeTelemetryWire } from '../../../shared/domain/telemetry/telemetryWireCodec.js';

/** Tests run without the optional package. */
const NO_PACKAGE = 'Corner times need the optional track data package, which is not installed.';

describe('session telemetry routes', () => {
  let db: SessionDatabase;
  let tempDir: string;
  let replayPath: string;
  let app: express.Express;
  let session: DetailedSession;
  let getSessionById: MockInstance<SessionDatabase['getSessionById']>;
  let context: ServerContext;

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-session-telemetry-routes-'));
    replayPath = path.join(tempDir, 'Route_Test_P1.Vcr');
    fs.writeFileSync(replayPath, createSliceVcrBuffer({
      drivers: [{ name: 'Route Driver', vehicleId: '21_26_AFCO95641716', team: 'Test Team', carNumber: '21' }],
      slices: [
        { sTime: 0, driverSlot: 1, x: 10, y: 0, z: 20 },
        { sTime: 1, driverSlot: 1, x: 11, y: 0, z: 21 },
      ],
    }));

    session = {
      id: 'session-1',
      matchingReplayFile: { name: 'Route_Test_P1.Vcr' },
      trackVenue: 'Test Venue',
      trackCourse: 'Test Course',
      sessionType: 'Practice',
      drivers: [{
        name: 'Route Driver',
        driverName: 'Route Driver',
        carClass: 'GT3',
        carType: 'Test Car',
        laps: [{ lapNumber: 1, lapTime: 99.123, s1: 30.111, s2: 34.222, s3: 34.79, isValid: true }],
      }],
      playerDriver: {
        name: 'Route Driver', driverName: 'Route Driver', carClass: 'GT3', carType: 'Test Car',
        bestLapTime: 99.123,
        laps: [{ lapNumber: 1, lapTime: 99.123, s1: 30.111, s2: 34.222, s3: 34.79, isValid: true }],
      },
    } as unknown as DetailedSession;
    session = sessionFixture(session.drivers.map(item => driver(item.name,
      item.laps.map(itemLap => lap(itemLap.lapNumber, itemLap)), item)), session);
    db.upsertSession(session, 'session-1.xml', 1, 1);
    getSessionById = vi.spyOn(db, 'getSessionById');

    context = {
      getScanStatus: () => ({ heldForLiveSession: false }),
      replaysDir: tempDir,
      sessionDb: db,
      telemetryCatalog: new TelemetryCatalog(db),
      replayRecordings: new ReplayRecordingService(db),
      currentParser: { configuredPlayerName: 'Route Driver' },
      loadSessions: vi.fn(() => [session]),
    } as unknown as ServerContext;

    app = express();
    app.use(express.json());
    app.use('/api', createReplayRouter(context));
    app.use(errorHandler);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('resolves metadata only through a session ID and exposes source-order locators', async () => {
    const response = await request(app).get('/api/sessions/session-1/replay');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ filename: 'Route_Test_P1.Vcr', trackVenue: 'Test Venue' });
    expect(response.body).toHaveProperty('drivers.0', expect.objectContaining({
      name: 'Route Driver',
      sessionDriverOrdinal: 0,
      sessionLapOrdinals: { '1': 0 },
    }));
    expect(getSessionById).not.toHaveBeenCalled();
  });

  it('serves the road water around a session time as elements, t0, t1 and two packed snapshots', async () => {
    const binary = (url: string) => request(app).get(url).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect((await request(app).get('/api/sessions/session-1/replay/road-water?t=10')).status).toBe(404);
    expect((await request(app).get('/api/sessions/session-1/replay/road-water')).status).toBe(400);
    replaceRoadWater(db.getDb(), 'Route_Test_P1.Vcr', encodeRoadWater({ elements: 5, stepSec: 30, snapshots: [Uint8Array.of(1, 2, 3), Uint8Array.of(0x21, 0x43, 0x05)] }));

    const response = await binary('/api/sessions/session-1/replay/road-water?t=10');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/octet-stream');
    const body = response.body as Buffer;
    expect([body.length, body.readUInt32LE(0), body.readFloatLE(4), body.readFloatLE(8)]).toEqual([18, 5, 0, 30]);
    expect([...body.subarray(12)]).toEqual([1, 2, 3, 0x21, 0x43, 0x05]);
    const last = (await binary('/api/sessions/session-1/replay/road-water?t=900')).body as Buffer;
    expect([last.readFloatLE(4), last.readFloatLE(8), ...last.subarray(12)]).toEqual([30, 30, 0x21, 0x43, 0x05, 0x21, 0x43, 0x05]);
    expect((await request(app).get('/api/sessions/missing/replay/road-water?t=10')).status).toBe(404);
  });

  it('requires whole driver and lap ordinals for telemetry requests', async () => {
    const missingLocator = await request(app).get('/api/sessions/session-1/drivers/x/laps/0/telemetry?source=vcr');
    expect(missingLocator.status).toBe(400);

    const invalidLocator = await request(app)
      .get('/api/sessions/session-1/drivers/129/laps/0/telemetry?source=vcr');
    expect(invalidLocator.status).toBe(400);

    const noSession = await request(app)
      .get('/api/sessions/missing/drivers/0/laps/0/telemetry?source=vcr');
    expect(noSession.status).toBe(404);
  });

  it('loads a lap through compact timing context without lap histories', async () => {
    const getSessionLap = vi.spyOn(ReplayTrajectoryService.prototype, 'getSessionLap')
      .mockResolvedValue({ points: [], pointsCount: 0 } as unknown as ReplayTrajectoryData);
    const trajectory = await request(app).get('/api/sessions/session-1/drivers/0/laps/0/telemetry?source=vcr');
    expect(trajectory.status).toBe(200);
    expect(getSessionLap).toHaveBeenCalledWith({ sessionId: 'session-1', driverOrdinal: 0, lapOrdinal: 0 }, { allowDuckDb: false, pointSpacingM: undefined });
    getSessionLap.mockRestore();
    expect((await request(app).get('/api/sessions/session-1.xml/drivers/0/laps/0/telemetry?source=vcr')).status).toBe(404);

    const lapContext = new ReplayTrajectoryService(context, new ReplayTelemetryService(db)).loadLapContext({ sessionId: 'session-1', driverOrdinal: 0, lapOrdinal: 0 });
    expect(lapContext).toMatchObject({ slot: 1, lapTimeSec: 99.123,
      session: { id: 'session-1', drivers: [{ name: 'Route Driver', laps: [{ lapNumber: 1, lapOrdinal: 0 }] }] } });
    expect(lapContext.lap).not.toHaveProperty('topSpeed');
    expect(getSessionById).not.toHaveBeenCalled();
  });

  it('serves the session corner passes for a driver of the replay, or says why there are none', async () => {
    const unbuilt = await request(app).get('/api/sessions/session-1/replay/corner-passes?driverOrdinal=0');
    expect(unbuilt.status).toBe(200);
    expect(unbuilt.body).toEqual({ available: false, reason: NO_PACKAGE });
    expect((await request(app).get('/api/sessions/session-1/replay/corner-passes')).body).toMatchObject({ available: false });
    expect((await request(app).get('/api/sessions/session-1/replay/corner-passes?driverOrdinal=5')).status).toBe(404);
    expect((await request(app).get('/api/sessions/session-1/replay/corner-passes?driverOrdinal=x')).status).toBe(400);
    expect((await request(app).get('/api/sessions/session-1/replay/corner-passes?segments=sequences')).body).toMatchObject({ available: false });
    expect((await request(app).get('/api/sessions/session-1/replay/corner-passes?segments=corners')).status).toBe(400);
    expect((await request(app).get('/api/sessions/missing/replay/corner-passes')).status).toBe(404);
  });

  it('serves the session replay with its race timeline and drivers, and its pose windows as binary', async () => {
    // The pace car runs in the replay but is no competitor; the results' DNF comes with the car.
    fs.writeFileSync(replayPath, createSliceVcrBuffer({
      drivers: [{ name: 'Route Driver', vehicleId: '21_26_AFCO95641716', team: 'Test Team', carNumber: '21' },
        { name: 'Pace Driver', vehicleId: '992S_PC', team: 'Safety', carNumber: '0' }],
      slices: [{ sTime: 0, driverSlot: 1, x: 10, y: 0, z: 20 }, { sTime: 1, driverSlot: 2, x: 11, y: 0, z: 21 }],
    }));
    db.getDb().prepare("UPDATE session_drivers SET finish_status='DNF' WHERE session_id=?").run('session-1');
    const replay = await request(app).get('/api/sessions/session-1/replay');
    expect(replay.status).toBe(200);
    const body = replay.body as SessionReplay;
    expect(body).toMatchObject({ filename: 'Route_Test_P1.Vcr', race: { windowSec: 60, laps: [], runningOrder: [], events: [] } });
    expect(body.drivers.find(entry => entry.name === 'Route Driver')).toMatchObject({ carNumber: '21', sessionDriverOrdinal: 0,
      sessionLapOrdinals: { '1': 0 }, retired: 'DNF', handling: expect.any(Object) as unknown });
    // The pace car is in the replay's drivers, not among the race's competitors.
    expect(raceCars(body.drivers).map(car => car.name)).toEqual(['Route Driver']);

    const getPoseWindow = vi.spyOn(RaceReplayService.prototype, 'getPoseWindow').mockResolvedValue(new Uint8Array(36).fill(7));
    const poses = await request(app).get('/api/sessions/session-1/replay/poses?window=3').buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(poses.status).toBe(200);
    expect(poses.headers['content-type']).toContain('application/octet-stream');
    expect([...(poses.body as Buffer)]).toEqual(new Array<number>(36).fill(7));
    expect(getPoseWindow).toHaveBeenCalledWith('Route_Test_P1.Vcr', 3);

    expect((await request(app).get('/api/sessions/session-1/replay/poses')).status).toBe(400);
    expect((await request(app).get('/api/sessions/session-1/replay/poses?window=-1')).status).toBe(400);
    expect((await request(app).get('/api/sessions/missing/replay')).status).toBe(404);
    expect((await request(app).get('/api/sessions/missing/replay/poses?window=0')).status).toBe(404);
  });

  it('serves the race progress from the corner passes, or says why there is none', async () => {
    const none = await request(app).get('/api/sessions/session-1/replay/distances');
    expect(none.status).toBe(404);
    expect(none.body).toEqual({ error: NO_PACKAGE });
    expect((await request(app).get('/api/sessions/missing/replay/distances')).status).toBe(404);
  });

  it('does not expose replay-name telemetry routes', async () => {
    const list = await request(app).get('/api/replays');
    const metadata = await request(app).get('/api/replays/Route_Test_P1.Vcr/metadata');
    const trajectory = await request(app).get('/api/replays/Route_Test_P1.Vcr/trajectory?driverSlot=1&lap=1');

    expect(list.status).toBe(404);
    expect(metadata.status).toBe(404);
    expect(trajectory.status).toBe(404);
  });

  it("fuses the player's lap with its live capture, checked only for a current verified available attachment", async () => {
    db.getDb().prepare('UPDATE session_drivers SET is_player=1 WHERE session_id=? AND driver_ordinal=0').run('session-1');
    vi.spyOn(ReplayRecordingService.prototype, 'getFullTrajectory').mockResolvedValue({ points: [], pointsCount: 0 } as unknown as ReplayTrajectoryData);
    const read = vi.fn(async () => ({ recordingId: 'capture' }) as LiveLapEvidence);
    const live = express().use('/api', createReplayRouter(context, { directory: 'unused', read })).use(errorHandler);
    const capture: LiveCaptureManifest = { recordingId: 'capture', filename: 'capture.live.duckdb', source: 'live-capture',
      schemaVersion: 1, normalizationVersion: 3, signConvention: 'iso8855', layoutKey: 'monza_gp', trackName: 'Monza',
      driverName: 'Route Driver', vehicleName: 'Test Car', vehicleModel: null, carClass: 'GT3', sessionCode: 1,
      sessionKind: 'practice', startedAt: 0, updatedAt: 1000, firstElapsedSeconds: 0, lastElapsedSeconds: 100,
      endedAt: 1000, status: 'completed', samples: 1, droppedSamples: 0, anchors: [{ lapNumber: 1, startSeconds: 0, lapSeconds: 99.123 }],
      sessionId: null, gameVersion: null };
    upsertLiveCapture(db.getDb(), capture, 100);
    setLiveCaptureMatch(db.getDb(), 'capture', 'session-1', 'Build-42', 'verified');
    const url = '/api/sessions/session-1/drivers/0/laps/0/telemetry';
    // Checked and fused on the server: this stand-in capture's owner does not match the session's results, and the lap says so.
    expect(decodeTelemetryWire((await request(live).get(url)).body as Uint8Array)).toMatchObject({ liveCaptureOverlay: { state: 'unavailable', message: 'XML identity or lap evidence changed; reconciliation is required' } });
    // Not the player, or the capture file gone: no read, the replay lap alone.
    db.getDb().prepare('UPDATE session_drivers SET is_player=0 WHERE session_id=?').run('session-1');
    expect(decodeTelemetryWire((await request(live).get(url)).body as Uint8Array)).not.toHaveProperty('liveCaptureOverlay');
    db.getDb().prepare('UPDATE session_drivers SET is_player=1 WHERE session_id=?').run('session-1');
    db.getDb().prepare('UPDATE live_capture_index SET available=0').run();
    expect(decodeTelemetryWire((await request(live).get(url)).body as Uint8Array)).not.toHaveProperty('liveCaptureOverlay');
    expect(read).not.toHaveBeenCalled();
  });
  it('keeps the replay cache available for maintenance', async () => {
    const cache = await request(app).get('/api/replays/cache');

    expect(cache.status).toBe(200);
    expect(Array.isArray(cache.body)).toBe(true);
  });
});
