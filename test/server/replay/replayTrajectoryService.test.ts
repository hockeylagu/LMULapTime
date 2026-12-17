vi.mock('../../../server/plugins/dataPlugin.js', async (importOriginal) => {
  const actual=await importOriginal<typeof import('../../../server/plugins/dataPlugin.js')>();
  const {syntheticTrack}=await import('../../helpers/syntheticTrack.js');
  return {...actual,dataPlugin:{status:actual.dataPlugin.status,
    trackGeometry:(key:string)=>['monza_gp','daytona_road_course'].includes(key)?syntheticTrack(key):null,
    track:(key:string)=>['monza_gp','daytona_road_course'].includes(key)?{geometry:syntheticTrack(key),display:null}:null,
    vehicle:()=>null,vehicles:()=>[]}};
});
vi.mock('../../../server/core/live/dbLiveCaptureStore.js', async (importOriginal) => {
  const actual=await importOriginal<typeof import('../../../server/core/live/dbLiveCaptureStore.js')>();
  return {...actual,hasVerifiedLiveCapture:vi.fn(actual.hasVerifiedLiveCapture)};
});
vi.mock('../../../server/live/capture/evidenceService.js', async (importOriginal) => {
  const actual=await importOriginal<typeof import('../../../server/live/capture/evidenceService.js')>();
  return {...actual,getLiveLapEvidence:vi.fn(actual.getLiveLapEvidence)};
});
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionDatabase } from '../../../server/core/db.js';
import { ReplayRecordingService } from '../../../server/replay/replayRecordingService.js';
import { ReplayTelemetryService } from '../../../server/replay/replayTelemetryService.js';
import { ReplayTrajectoryService, type LapContext, type SessionLapSources } from '../../../server/replay/replayTrajectoryService.js';
import type { TelemetryMetadataRecord } from '../../../server/core/db.js';
import { hasVerifiedLiveCapture } from '../../../server/core/live/dbLiveCaptureStore.js';
import { getLiveLapEvidence } from '../../../server/live/capture/evidenceService.js';
import type { LiveLapEvidence } from '../../../shared/types/liveEvidence.js';
import { lapContextFor } from './lapContextFixture.js';
import { replaceSteeringForceFits } from '../../../server/core/dbSteeringForceFitStore.js';
import type { NativeLapResult } from '../../../server/telemetry/nativeLap.js';
import type { DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';
import { liveEvidenceFixture } from '../../helpers/liveEvidence.js';
import { DuckDbReader } from '../../../server/telemetry/duckdbReader.js';
import type { DuckDbLapSummary } from '../../../server/telemetry/duckdbTypes.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ReplayDriverNotFoundError, ReplayLapNotRecordedError } from '../../../server/replay/replayServiceTypes.js';
import { getTrackDefinition } from '../../../server/tracks/serverTrackSync.js';
import type {
  DetailedSession,
  DriverData,
  ReplayMetadata,
  ReplayTrajectoryData,
} from '../../../shared/types/index.js';

const sessionFor = (recordingFilename = 'Daytona.Vcr', driverName = 'Jordan Taylor'): DetailedSession => {
  const driver = { name: driverName, isPlayer: driverName === 'Jordan Taylor', laps: [{ lapNumber: 1, lapTime: 96, isValid: true }] } as DriverData;
  return { id: 'selected-session', matchingReplayFile: { name: recordingFilename }, drivers: [driver],
    playerDriver: driverName === 'Jordan Taylor' ? driver : undefined } as DetailedSession;
};


/** The lap with one DuckDB file of its session, for a player lap's DuckDB read. */
const withDuckDb = (context: LapContext): LapContext =>
  ({ ...context, duckdb: { files: [{ filename: 'lap.duckdb' } as TelemetryMetadataRecord], filename: 'lap.duckdb' } });

/** A DuckDB lap of the session's file, as read from its cache. */
const nativeLap = (lap: DuckDbLapTelemetry): NativeLapResult => ({ lap, file: { filename: 'lap.duckdb' }, cached: true }) as unknown as NativeLapResult;

describe('ReplayTrajectoryService', () => {
  let db: SessionDatabase;
  let replayRecordings: ReplayRecordingService;
  let telemetryService: ReplayTelemetryService;
  let trajectoryService: ReplayTrajectoryService;
  let sources: SessionLapSources;

  const mockFullTrajectory = {
    replayName: 'Daytona.Vcr',
    bounds: { minX: 0, maxX: 10, minZ: 0, maxZ: 10, spanX: 10, spanZ: 10 },
    source: 'vcr',
    currentLap: 1,
    driverSlot: 0,
    driverName: 'Jordan Taylor',
    points: [
      { x: 0, y: 0, z: 0, timeSec: 0, speedKmh: 100 },
      { x: 10, y: 0, z: 20, timeSec: 1, speedKmh: 150 },
      { x: 20, y: 0, z: 40, timeSec: 2, speedKmh: 200 },
      { x: 30, y: 0, z: 60, timeSec: 3, speedKmh: 220 },
    ],
    pointsCount: 4,
    vcrRawPointsCount: 4,
    vcrRawSampleRateHz: 50,
    laps: [{ lapNumber: 1, lapTimeSec: 96.0, s1Sec: 30, s2Sec: 36, s3Sec: 30 }],
  } as unknown as ReplayTrajectoryData;

  const mockMetadata = {
    filename: 'Daytona.Vcr',
    filePath: '/replays/Daytona.Vcr',
    trackVenue: 'Daytona International Speedway',
    trackCourse: 'Daytona International Speedway Road Course',
    drivers: [
      { slot: 0, name: 'Jordan Taylor', isPlayer: true },
      { slot: 1, name: 'Other Driver', isPlayer: false },
    ],
  } as unknown as ReplayMetadata;

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
    replayRecordings = new ReplayRecordingService(db);
    telemetryService = new ReplayTelemetryService(db);
    sources = { sessionDb: db, replaysDir: '/mock/replays', replayRecordings, currentParser: { configuredPlayerName: 'Jordan Taylor' },
      getScanStatus: () => ({}) };
    trajectoryService = new ReplayTrajectoryService(sources, telemetryService);
  });

  const lapContext = (session: DetailedSession, locator: { driverOrdinal?: number; lapOrdinal?: number } = {}, metadata = mockMetadata) =>
    lapContextFor(db, session, metadata, locator);

  it('rejects a session without a recording before reading a trajectory', async () => {
    const decode = vi.spyOn(replayRecordings, 'getFullTrajectory');
    await expect(trajectoryService.getSessionLap({ sessionId: 'missing', driverOrdinal: 0, lapOrdinal: 0 }, { allowDuckDb: false }))
      .rejects.toThrow('Session replay is unavailable');
    expect(decode).not.toHaveBeenCalled();
  });

  it('rejects a lap outside the selected session driver before reading a trajectory', () => {
    expect(() => lapContext(sessionFor(), { lapOrdinal: 3 })).toThrow('Invalid session driver or lap locator');
  });

  it('retrieves the full trajectory with the context\'s metadata and serves it in full without a point spacing', async () => {
    const readTrajectory = vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);

    const traj = await trajectoryService.buildSessionLap(lapContext(sessionFor()), { allowDuckDb: false });

    expect(traj.source).toBe('vcr');
    expect(traj.points).toHaveLength(4);
    expect(traj.vcrRawPointsCount).toBe(4);
    expect(traj.driverSlot).toBe(0);
    expect(traj.driverName).toBe('Jordan Taylor');
    expect(readTrajectory).toHaveBeenCalledWith(expect.any(String), 'Daytona.Vcr', expect.objectContaining({ metadata: mockMetadata }));
  });

  it('lists the session laps the replay recorded, excluding replay-only segments and retaining invalid laps', async () => {
    const replayOnlyLap = { lapNumber: 2, lapTimeSec: 105.98, s1Sec: 12, s2Sec: 49, s3Sec: 44.98, isValid: false };
    const invalidLap = { lapNumber: 3, lapTimeSec: 101, s1Sec: 30, s2Sec: 40, s3Sec: 31, isValid: false };
    const raw = { ...mockFullTrajectory, laps: [...mockFullTrajectory.laps!, replayOnlyLap, invalidLap] };
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(raw);
    const session = sessionFor();
    // Lap 4 is a session lap the recording missed: nothing to show, so it is not listed.
    session.drivers[0].laps.push({ lapNumber: 3, lapTime: 101, isValid: false } as DriverData['laps'][number],
      { lapNumber: 4, lapTime: 99, isValid: false } as DriverData['laps'][number]);

    const result = await trajectoryService.buildSessionLap(lapContext(session), { allowDuckDb: false });

    expect(result.laps?.map(lap => lap.lapNumber)).toEqual([1, 3]);
    expect(result.laps?.[1]).toMatchObject({ lapNumber: 3, isValid: false });
    expect(raw.laps.map(lap => lap.lapNumber)).toEqual([1, 2, 3]);
  });

  it('refuses a session lap the replay did not record instead of serving another lap', async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);
    const session = sessionFor();
    session.drivers[0].laps.push({ lapNumber: 5, lapTime: 72.3, isValid: false, isInferred: true } as DriverData['laps'][number]);

    await expect(trajectoryService.buildSessionLap(lapContext(session, { lapOrdinal: 1 }), { allowDuckDb: false }))
      .rejects.toBeInstanceOf(ReplayLapNotRecordedError);
  });

  it('serves one point per pointSpacingM metres of the lap when asked', async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);

    // Spaced over the Daytona road course's length (5748 m): 2000 m spacing is 3 points.
    const traj = await trajectoryService.buildSessionLap(lapContext(sessionFor()), { pointSpacingM: 2000, allowDuckDb: false });

    const canonical = getTrackDefinition('daytona_road_course');
    expect(canonical).not.toBeNull();
    // The response rounds measured polyline length to centimetres; catalog length uses millimetres.
    expect(traj.trackLengthM).toBeCloseTo(canonical?.spatialIndex.totalLengthM ?? 0, 2);
    expect(traj.points).toHaveLength(4);
    expect(traj.maxPoints).toBeUndefined();
  });

  it('projects and cuts the lap at the line at full resolution, then downsamples', async () => {
    // Monza centreline vertices 0.1 s apart; the timing loop sliced the lap 3 vertices late.
    const centerline = getTrackDefinition('monza_gp')?.centerline ?? [];
    const at = (i: number) => {
      const [x, z] = centerline[(i + centerline.length) % centerline.length];
      return { x, y: 0, z, timeSec: 100 + i * 0.1, speedKmh: 250 };
    };
    const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => at(from + k));
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue({
      ...mockFullTrajectory,
      replayName: 'Monza.Vcr',
      points: range(3, 60),
      leadInPoints: range(-6, 2),
      leadOutPoints: range(61, 64),
    });
    const monza = { ...mockMetadata, filename: 'Monza.Vcr', trackVenue: 'Autodromo Nazionale Monza', trackCourse: 'Monza GP' } as ReplayMetadata;

    // A spacing of a 9.5th of the lap is 10 points.
    const pointSpacingM = (getTrackDefinition('monza_gp')?.spatialIndex.totalLengthM ?? 0) / 9.5;
    const traj = await trajectoryService.buildSessionLap(lapContext(sessionFor('Monza.Vcr'), {}, monza), { pointSpacingM, allowDuckDb: false });

    expect(traj.layoutKey).toBe('monza_gp');
    expect(traj.points).toHaveLength(10);
    expect(traj.points[0].stationM).toBe(0);
    expect(traj.points[0].timeSec).toBeCloseTo(100, 2);
    expect(traj.leadInPoints).toBeUndefined();
    expect(traj.leadOutPoints).toBeUndefined();
  });

  it('resolves the recording driver slot from the selected session driver', async () => {
    const getFullTrajSpy = vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue({
      ...mockFullTrajectory,
      driverSlot: 1,
      driverName: 'Other Driver',
    });

    const traj = await trajectoryService.buildSessionLap(lapContext(sessionFor('Daytona.Vcr', 'Other Driver')), { allowDuckDb: false });

    expect(getFullTrajSpy).toHaveBeenCalledWith(
      expect.any(String),
      'Daytona.Vcr',
      expect.objectContaining({ driverSlot: 1 })
    );
    expect(traj.driverSlot).toBe(1);
  });

  it('applies official lap validation when matched session exists', async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);

    const player = { name: 'Jordan Taylor', driverName: 'Jordan Taylor', bestLapTime: 95.8,
      laps: [{ lapNumber: 1, lapTime: 95.8, s1: 29.9, s2: 35.9, s3: 30.0, isValid: true }] } as unknown as DriverData;
    const session = {
      id: 'daytona-session-1',
      matchingReplayFile: { name: 'Daytona.Vcr' },
      trackVenue: 'Daytona International Speedway',
      trackCourse: 'Daytona International Speedway Road Course',
      sessionType: 'Race',
      playerDriver: player,
      drivers: [player],
    } as unknown as DetailedSession;

    const traj = await trajectoryService.buildSessionLap(lapContext(session), { allowDuckDb: false });

    expect(traj.laps?.[0].validatedTimeSec).toBe(95.8);
  });

  it('gives the lap the layout key of its session', async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);

    const traj = await trajectoryService.buildSessionLap(lapContext(sessionFor()), { allowDuckDb: false });

    expect(traj.layoutKey).toBe('daytona_road_course');
  });

  it('rejects a named driver who is not in the replay instead of falling back to the player', () => {
    expect(() => lapContext(sessionFor('Daytona.Vcr', 'Andrzej Nycz'))).toThrow(ReplayDriverNotFoundError);
  });

  it('resolves a named non-player driver present in the replay to their slot', async () => {
    const fullTrajectorySpy = vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);

    await trajectoryService.buildSessionLap(lapContext(sessionFor('Daytona.Vcr', 'Other Driver')), { allowDuckDb: false });
    expect(fullTrajectorySpy).toHaveBeenCalledWith(expect.any(String), 'Daytona.Vcr', expect.objectContaining({ driverSlot: 1 }));
  });

  it("reads DuckDB for the results log's player only, whatever the replay marks, and the exact selected driver's timing", async () => {
    const player = { name: 'Ann Smith', isPlayer: true, laps: [{ lapNumber: 1, lapTime: 96, isValid: true }] } as unknown as DriverData;
    const other = { name: 'Ann Smithson', laps: [{ lapNumber: 1, lapTime: 100, isValid: true }] } as unknown as DriverData;
    // The replay marks the other car as its player: the results log decides.
    const metadata = { ...mockMetadata, drivers: [{ slot: 0, name: other.name, isPlayer: true }, { slot: 1, name: player.name, isPlayer: false }] } as ReplayMetadata;
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue({ ...mockFullTrajectory, driverSlot: 1, driverName: player.name });
    const readLap = vi.spyOn(telemetryService, 'readLap').mockResolvedValue(null);
    const session = { id: 'exact', matchingReplayFile: { name: 'Daytona.Vcr' }, trackVenue: 'Daytona', trackCourse: 'Road Course',
      drivers: [other, player], playerDriver: player } as unknown as DetailedSession;
    const playerLap = lapContext(session, { driverOrdinal: 1 }, metadata);
    expect(playerLap).toMatchObject({ slot: 1, isPlayer: true, lapTimeSec: 96 });
    const result = await trajectoryService.buildSessionLap(withDuckDb(playerLap), { allowDuckDb: true });
    expect(result.laps?.[0].validatedTimeSec).toBe(96);
    expect(readLap).toHaveBeenCalledExactlyOnceWith('exact', expect.any(Array), 1, 96);
    await trajectoryService.buildSessionLap(withDuckDb(lapContext(session, { driverOrdinal: 0 }, metadata)), { allowDuckDb: true });
    await trajectoryService.buildSessionLap(withDuckDb(playerLap), { allowDuckDb: false });
    expect(readLap).toHaveBeenCalledOnce();
  });

  it('starts the DuckDB, replay and live reads before any is awaited; the live read waits for the lap', async () => {
    let finishReplay!: (lap: ReplayTrajectoryData) => void;
    const getFullTrajectory = vi.spyOn(replayRecordings, 'getFullTrajectory')
      .mockReturnValue(new Promise(resolve => { finishReplay = resolve; }));
    const readLap = vi.spyOn(telemetryService, 'readLap').mockResolvedValue(null);
    vi.mocked(hasVerifiedLiveCapture).mockReturnValueOnce(true);
    let liveSettled = false;
    vi.mocked(getLiveLapEvidence).mockImplementationOnce(async (_db, _directory, locator, _held, read) => {
      await read({} as never);
      liveSettled = true;
      return { state: 'unavailable', ...locator, reason: 'changed', message: 'Checked after the read' };
    });
    const liveRead = vi.fn(async () => ({ recordingId: 'capture' }) as LiveLapEvidence);
    const service = new ReplayTrajectoryService(sources, telemetryService, { directory: 'captures', read: liveRead });

    const lap = service.buildSessionLap(withDuckDb(lapContext(sessionFor())), { allowDuckDb: true });
    expect([readLap.mock.calls.length, getFullTrajectory.mock.calls.length, liveRead.mock.calls.length]).toEqual([1, 1, 1]);
    await Promise.resolve();
    expect(liveSettled).toBe(false);
    finishReplay(mockFullTrajectory);
    const served = await lap;
    expect(liveSettled).toBe(true);
    expect(served.liveCaptureOverlay).toEqual({ state: 'unavailable', message: 'Checked after the read' });
  });

  it('serves the replay lap when the DuckDB read fails', async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);
    vi.spyOn(telemetryService, 'readLap').mockRejectedValue(new Error('cache unreadable'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const served = await trajectoryService.buildSessionLap(withDuckDb(lapContext(sessionFor())), { allowDuckDb: true });

    expect(served.source).toBe('vcr');
    expect(served.points).toHaveLength(4);
    expect(warn).toHaveBeenCalledWith('[DuckDB] Error reading DuckDB telemetry for session selected-session:', expect.any(Error));
  });

  it('serves the replay lap when the DuckDB samples cannot be fused', async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);
    // No samples to fuse: the fusion throws.
    vi.spyOn(telemetryService, 'readLap').mockResolvedValue(nativeLap({ lapNumber: 1 } as DuckDbLapTelemetry));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const served = await trajectoryService.buildSessionLap(withDuckDb(lapContext(sessionFor())), { allowDuckDb: true });

    expect([served.source, served.points.length]).toEqual(['vcr', 4]);
    expect(warn).toHaveBeenCalledWith('[DuckDB] Error fusing DuckDB telemetry for session selected-session:', expect.any(Error));
  });

  it("gives a replay lap its car's steering-force fit and a lap with measured force feedback none", async () => {
    replaceSteeringForceFits(db.getDb(), [{ carModel: 'Test Car', c1: 1.5, c2: -0.25, heldOutR2: 0.9, lapsCount: 4, newestSession: 's', fittedAt: 1 }]);
    const metadata = { ...mockMetadata, drivers: [{ slot: 0, name: 'Jordan Taylor', isPlayer: true, carType: 'Test Car' }] } as ReplayMetadata;
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);
    const replayLap = await trajectoryService.buildSessionLap(lapContext(sessionFor(), {}, metadata), { allowDuckDb: false });
    expect(replayLap.steeringForceFit).toEqual({ c1: 1.5, c2: -0.25 });

    vi.spyOn(telemetryService, 'readLap').mockResolvedValue(nativeLap({ lapNumber: 1, lapTimeSec: 96, pointsCount: 3, sampleRateHz: 100,
      points: [0, 1, 2].map(index => ({ x: index * 10, y: 0, z: index * 20, timeSec: index, speedKmh: 150 })) }));
    const duckdbLap = await trajectoryService.buildSessionLap(withDuckDb(lapContext(sessionFor(), {}, metadata)), { allowDuckDb: true });
    expect(duckdbLap.source).toBe('duckdb');
    expect(duckdbLap.steeringForceFit).toBeUndefined();
  });

  it("stamps the lap start's in-game clock from the replay's start time", async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue(mockFullTrajectory);
    const metadata = { ...mockMetadata, sessionStartMinute: 600 } as ReplayMetadata;
    const served = await trajectoryService.buildSessionLap(lapContext(sessionFor(), {}, metadata), { allowDuckDb: false });
    expect(served.daylightClock).toMatchObject({ startMinute: 600, sessionTimeSec: 0 });
  });

  it("keeps the live capture's measured wheel slip on the served lap instead of estimating it", async () => {
    vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue({ ...mockFullTrajectory, signConvention: 'iso8855', timeReference: 'lap' });
    const response = liveEvidenceFixture();
    Object.assign(response, { sessionId: 'selected-session', driverOrdinal: 0, lapOrdinal: 0 });
    Object.assign(response.evidence, { lapNumber: 1, startSeconds: 0, durationSeconds: 96 });
    const wheels = ['fl', 'fr', 'rl', 'rr'];
    response.evidence.channels.push(...['patch', 'ground'].flatMap(kind => wheels.map(wheel => ({
      name: `${wheel}_${kind}_longitudinal_mps`, unit: 'm/s', frame: 'iso8855-wheel' as const, sourceField: kind }))));
    // The rear left spins at +25 % through the first 3 s.
    response.evidence.points = Array.from({ length: 301 }, (_, index) => ({ sampleIndex: index, elapsedSeconds: index / 100, lapSeconds: index / 100,
      values: [20, 0, 0, 0, 0, -10, 0, 40, 40, 40, 40] }));
    response.evidence.coverage = { firstLapSeconds: 0, lastLapSeconds: 3, gaps: [], recordingDroppedSamples: 0 };
    vi.mocked(hasVerifiedLiveCapture).mockReturnValueOnce(true);
    vi.mocked(getLiveLapEvidence).mockResolvedValueOnce(response);
    const service = new ReplayTrajectoryService(sources, telemetryService, { directory: 'captures', read: vi.fn() });

    const served = await service.buildSessionLap(lapContext(sessionFor()), { allowDuckDb: false });

    expect(served.liveCaptureOverlay).toMatchObject({ state: 'applied' });
    expect(served.points.map(point => point.wheelSlip?.wheelspin)).toEqual([['rl'], ['rl'], ['rl'], ['rl']]);
  });

  it("matches a lap the results did not time by the replay's duration, not DuckDB's shifted lap number", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-shifted-laps-'));
    try {
      const filePath = path.join(directory, 'Daytona_R.duckdb');
      fs.writeFileSync(filePath, '');
      db.upsertTelemetryMetadata({ filename: 'Daytona_R.duckdb', filePath, mtimeMs: Math.floor(fs.statSync(filePath).mtimeMs), fileSizeBytes: 0,
        trackName: 'Daytona', sessionType: 'R', timestampStr: '2026-09-25T22:42:51Z', timestampEpochMs: 1 }, 'selected-session');
      // LMU numbered this file's laps one below the replay: replay lap 2 (96 s) is DuckDB lap 1; DuckDB lap 2 is another (70 s).
      const durations = new Map([[1, 96], [2, 70]]);
      vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
      vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
      vi.spyOn(DuckDbReader.prototype, 'getLapList').mockResolvedValue([...durations].map(([lapNumber, lapTimeSec], index) =>
        ({ lapNumber, lapTimeSec, startTs: index * 100, endTs: index * 100 + lapTimeSec })));
      const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockImplementation(async ({ lapNumber, lapTimeSec }: DuckDbLapSummary) =>
        ({ lapNumber, lapTimeSec, pointsCount: 3, sampleRateHz: 100,
          points: [0, 1, 2].map(index => ({ x: index * 10, y: 0, z: index * 20, timeSec: index, speedKmh: 150 })) }));
      vi.spyOn(replayRecordings, 'getFullTrajectory').mockResolvedValue({ ...mockFullTrajectory, currentLap: 2,
        laps: [{ lapNumber: 2, lapTimeSec: 96, s1Sec: 30, s2Sec: 36, s3Sec: 30 }] });
      const session = sessionFor();
      session.drivers[0].laps = [{ lapNumber: 2, isValid: false } as DriverData['laps'][number]];

      const served = await trajectoryService.buildSessionLap(lapContext(session), { allowDuckDb: true });

      expect(served.source).toBe('duckdb');
      expect(read).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ lapNumber: 1, lapTimeSec: 96 }));
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
