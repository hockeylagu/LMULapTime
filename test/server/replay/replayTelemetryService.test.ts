import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SessionDatabase } from '../../../server/core/db.js';
import { ReplayTelemetryService } from '../../../server/replay/replayTelemetryService.js';
import { DuckDbReader } from '../../../server/telemetry/duckdbReader.js';
import type { DuckDbFileInfo } from '../../../server/telemetry/telemetryMatcher.js';
import type {
  DetailedSession,
  ReplayMetadata,
  ReplayTrajectoryData,
} from '../../../shared/types/index.js';
import type { DuckDbLapSummary, DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';

const pathOf = (reader: DuckDbReader) => (reader as unknown as { filePath: string }).filePath;

describe('ReplayTelemetryService', () => {
  let db: SessionDatabase;
  let tempDir: string;
  let service: ReplayTelemetryService;

  const mockDuckFile: DuckDbFileInfo = {
    filename: 'Daytona_R_2026.duckdb',
    filePath: '/telemetry/Daytona_R_2026.duckdb',
    mtimeMs: 100000,
    fileSizeBytes: 2048,
    trackName: 'Daytona International Speedway',
    sessionType: 'R',
    timestampStr: '2026-09-25T22:42:51Z',
    timestampEpochMs: 100000,
  };

  const mockDuckLap: DuckDbLapTelemetry = {
    lapNumber: 1,
    lapTimeSec: 96.0,
    pointsCount: 3,
    sampleRateHz: 100,
    points: [
      { x: 0, y: 0, z: 0, timeSec: 0, speedKmh: 100, throttle: 20 },
      { x: 10, y: 0, z: 20, timeSec: 1, speedKmh: 150, throttle: 100 },
      { x: 20, y: 0, z: 40, timeSec: 2, speedKmh: 200, throttle: 100 },
    ],
  };

  const mockVcrTraj = {
    replayName: 'Daytona.Vcr',
    bounds: { minX: 0, maxX: 10, minZ: 0, maxZ: 10, spanX: 10, spanZ: 10 },
    source: 'vcr',
    currentLap: 1,
    points: [
      { x: 0, y: 0, z: 0, timeSec: 0, speedKmh: 100 },
      { x: 10, y: 0, z: 20, timeSec: 1, speedKmh: 150 },
      { x: 20, y: 0, z: 40, timeSec: 2, speedKmh: 200 },
    ],
    pointsCount: 3,
    vcrRawPointsCount: 3,
    vcrRawSampleRateHz: 50,
    laps: [{ lapNumber: 1, lapTimeSec: 96.0, s1Sec: 30, s2Sec: 36, s3Sec: 30 }],
  } as unknown as ReplayTrajectoryData;

  const mockMetadata = {
    filename: 'Daytona.Vcr',
    filePath: '/replays/Daytona.Vcr',
    trackName: 'Daytona International Speedway',
    drivers: [{ slot: 0, name: 'Jordan Taylor', isPlayer: true }],
  } as unknown as ReplayMetadata;

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
    service = new ReplayTelemetryService(db);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-replay-telemetry-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const onDisk = (file: DuckDbFileInfo): DuckDbFileInfo => {
    const filePath = path.join(tempDir, file.filename);
    fs.writeFileSync(filePath, '');
    return { ...file, filePath, fileSizeBytes: 0, mtimeMs: Math.floor(fs.statSync(filePath).mtimeMs) };
  };

  const session = { id: 'session-456', trackVenue: 'Daytona International Speedway', trackCourse: 'Road Course' } as DetailedSession;

  const request = (overrides: Partial<Parameters<ReplayTelemetryService['enrichWithTelemetry']>[0]> = {}) => service.enrichWithTelemetry({
    sessionId: session.id,
    isPlayer: true,
    allowDuckDb: true,
    metadata: mockMetadata,
    fullTrajectory: mockVcrTraj,
    // The service writes into the trajectory it is given.
    currentTrajectory: { ...mockVcrTraj },
    matchedSession: session,
    lapNumber: 1,
    ...overrides,
  });

  it('skips DuckDB telemetry fusion when not player or allowDuckDb is false', async () => {
    const notPlayer = await service.enrichWithTelemetry({
      isPlayer: false,
      allowDuckDb: true,
      metadata: mockMetadata,
      fullTrajectory: mockVcrTraj,
      currentTrajectory: mockVcrTraj,
    });
    expect(notPlayer.fused).toBe(false);
    expect(notPlayer.trajectory.source).toBe('vcr');

    const disallowed = await service.enrichWithTelemetry({
      isPlayer: true,
      allowDuckDb: false,
      metadata: mockMetadata,
      fullTrajectory: mockVcrTraj,
      currentTrajectory: mockVcrTraj,
    });
    expect(disallowed.fused).toBe(false);
    expect(disallowed.trajectory.source).toBe('vcr');
  });

  it('fuses the lap of the file stored for the session of the replay', async () => {
    db.upsertTelemetryMetadata(mockDuckFile, 'session-456', undefined);
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 1, mockDuckLap);

    const result = await request({ matchedSession: session });

    expect(result.fused).toBe(true);
    expect(result.trajectory.source).toBe('duckdb');
    expect(result.trajectory.duckdbFilename).toBe(mockDuckFile.filename);
  });

  it('does not read replay-owned files when the session has no attached file', async () => {
    db.upsertTelemetryMetadata(mockDuckFile, undefined, 'Daytona.Vcr');
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 1, mockDuckLap);

    const result = await request();

    expect(result.fused).toBe(false);
    expect(result.trajectory.duckdbFilename).toBeUndefined();
  });

  it('reads the file of the session before the file of the replay', async () => {
    const replayFile = { ...mockDuckFile, filename: 'Daytona_R_other.duckdb' };
    db.upsertTelemetryMetadata(mockDuckFile, 'session-456', undefined);
    db.upsertTelemetryMetadata(replayFile, undefined, 'Daytona.Vcr');
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 1, mockDuckLap);
    await db.upsertTelemetryLapCache(replayFile.filename, 1, mockDuckLap);

    const result = await request({ matchedSession: session });

    expect(result.trajectory.duckdbFilename).toBe(mockDuckFile.filename);
  });

  it('never matches a file on its own, and writes nothing, when no match is stored', async () => {
    // Catalogued, on the same track and session type, but matched to nothing.
    db.upsertTelemetryMetadata(onDisk(mockDuckFile));
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 1, mockDuckLap);
    const revision = db.getTelemetryMetadataRevision();

    const result = await request({ matchedSession: session, metadata: { ...mockMetadata, duckdbFilename: mockDuckFile.filename } });

    expect(result.fused).toBe(false);
    expect(result.trajectory.source).toBe('vcr');
    expect(result.trajectory.duckdbFilename).toBeUndefined();
    expect(db.getTelemetryMetadataRevision()).toBe(revision);
    expect(db.getTelemetryMetadata()[0]).toMatchObject({ matchedSessionId: null, matchedReplayFilename: null });
  });

  it('reads a lap from the file of the session that holds it, not a lap of the same time in another file', async () => {
    // LMU numbers laps across a session's files (from 0, one below the replay): the car went out again,
    // and replay lap 6 is DuckDB lap 5, in the second file.
    const first = onDisk({ ...mockDuckFile, filename: 'Algarve_Q_2026-09-23T19_19_18Z.duckdb', lapsCount: 3 });
    const second = onDisk({ ...mockDuckFile, filename: 'Algarve_Q_2026-09-23T19_25_40Z.duckdb', lapsCount: 2 });
    db.upsertTelemetryMetadata(first, 'session-456');
    db.upsertTelemetryMetadata(second, 'session-456');
    const lapsByFile: Record<string, Array<{ lapNumber: number; lapTimeSec: number }>> = {
      [first.filePath]: [{ lapNumber: 0, lapTimeSec: 125 }, { lapNumber: 1, lapTimeSec: 96.2 }, { lapNumber: 2, lapTimeSec: 96.1 }],
      [second.filePath]: [{ lapNumber: 4, lapTimeSec: 120 }, { lapNumber: 5, lapTimeSec: 96.0 }],
    };
    vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'getLapList').mockImplementation(async function (this: DuckDbReader) {
      return lapsByFile[pathOf(this)].map(lap => ({ ...lap, startTs: 0, endTs: lap.lapTimeSec }));
    });
    const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockImplementation(async function (this: DuckDbReader, { lapNumber }: DuckDbLapSummary) {
      const lap = lapsByFile[pathOf(this)].find(item => item.lapNumber === lapNumber);
      return lap ? { ...mockDuckLap, lapNumber, lapTimeSec: lap.lapTimeSec } : null;
    });
    const lap6 = { ...mockVcrTraj, currentLap: 6, laps: [{ lapNumber: 6, lapTimeSec: 96.0, s1Sec: 30, s2Sec: 36, s3Sec: 30 }] } as ReplayTrajectoryData;

    const result = await request({ matchedSession: session, lapNumber: 6, currentTrajectory: lap6, fullTrajectory: lap6 });

    expect(result.fused).toBe(true);
    expect(result.trajectory.duckdbFilename).toBe(second.filename);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await db.getTelemetryLapCache(second.filename, 6)).not.toBeNull();
    expect(await db.getTelemetryLapCache(first.filename, 6)).toBeNull();
  });

  it('selects the closest interval across split files and refuses identical evidence', async () => {
    const first = onDisk({ ...mockDuckFile, filename: 'a.duckdb' });
    const second = onDisk({ ...mockDuckFile, filename: 'b.duckdb' });
    for (const file of [first, second]) db.upsertTelemetryMetadata(file, session.id);
    vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    const close = vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
    const target = { lapNumber: 1, startTs: 300, endTs: 396, lapTimeSec: 96 };
    let ambiguous = true;
    vi.spyOn(DuckDbReader.prototype, 'getLapList').mockImplementation(async function (this: DuckDbReader) {
      if (pathOf(this) === first.filePath) return [{ ...target, startTs: 0, endTs: ambiguous ? 96 : 96.3, lapTimeSec: ambiguous ? 96 : 96.3 }];
      return [{ ...target, startTs: 50, endTs: 146.1, lapTimeSec: 96.1 }, target];
    });
    const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockResolvedValue(mockDuckLap);
    expect((await request()).fused).toBe(false);
    expect(read).not.toHaveBeenCalled();
    ambiguous = false;
    expect((await request()).trajectory.duckdbFilename).toBe(second.filename);
    expect(read).toHaveBeenCalledExactlyOnceWith(target);
    expect(close).toHaveBeenCalledTimes(4);
  });

  it('serves a cached lap after the DuckDB file is deleted', async () => {
    // mockDuckFile.filePath is not on disk.
    db.upsertTelemetryMetadata(mockDuckFile, 'session-456', undefined);
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 1, mockDuckLap);
    const open = vi.spyOn(DuckDbReader.prototype, 'open');

    const result = await request({ matchedSession: session });

    expect(result.fused).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });

  it('reuses and closes the same reader for duration fallback after numbered selection misses', async () => {
    const file = onDisk(mockDuckFile);
    db.upsertTelemetryMetadata(file, session.id);
    const open = vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    const close = vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'getLapList').mockResolvedValue([{ lapNumber: 9, lapTimeSec: 96, startTs: 0, endTs: 96 }]);
    const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockResolvedValue(mockDuckLap);

    expect((await request()).fused).toBe(true);
    expect(read).toHaveBeenCalledExactlyOnceWith({ lapNumber: 9, lapTimeSec: 96, startTs: 0, endTs: 96 });
    expect(open).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('shares simultaneous cold reads and permits retry after a missing lap', async () => {
    const file = onDisk(mockDuckFile);
    db.upsertTelemetryMetadata(file, session.id);
    const open = vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    const close = vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'getLapList').mockResolvedValue([{ lapNumber: 9, lapTimeSec: 96, startTs: 0, endTs: 96 }]);
    let finish: ((lap: DuckDbLapTelemetry | null) => void) | undefined;
    const pending = new Promise<DuckDbLapTelemetry | null>(resolve => { finish = resolve; });
    const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockReturnValueOnce(pending).mockResolvedValue(mockDuckLap);
    const cacheWrite = vi.spyOn(db, 'upsertTelemetryLapCache');
    const first = request();
    const second = request();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    finish?.(null);
    expect((await Promise.all([first, second])).map(result => result.fused)).toEqual([false, false]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    const successful = await Promise.all([request(), request()]);
    expect(successful.map(result => result.fused)).toEqual([true, true]);
    expect(successful[0].trajectory.points).not.toBe(successful[1].trajectory.points);
    expect(cacheWrite).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('admits two distinct cache reads, shares duplicates and releases a slot on a miss', async () => {
    db.upsertTelemetryMetadata(mockDuckFile, session.id);
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 3, { ...mockDuckLap, lapNumber: 3 });
    let finish!: () => void;
    const pending = new Promise<null>(resolve => { finish = () => resolve(null); });
    const read = vi.spyOn(db, 'getTelemetryLapCache').mockReturnValueOnce(pending).mockReturnValueOnce(pending);
    const requests = [1, 1, 2, 3].map(currentLap => request({ currentTrajectory: { ...mockVcrTraj, currentLap } }));
    expect(read.mock.calls.map(call => call[1])).toEqual([1, 2]);
    finish();
    expect((await Promise.all(requests)).map(result => result.fused)).toEqual([false, false, false, true]);
    expect(read.mock.calls.map(call => call[1])).toEqual([1, 2, 3]);
  });

  it('does not share an in-flight read after the source file version changes', async () => {
    const file = onDisk(mockDuckFile);
    db.upsertTelemetryMetadata(file, session.id);
    vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    const close = vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'getLapList').mockResolvedValue([{ lapNumber: 1, lapTimeSec: 96, startTs: 0, endTs: 96 }]);
    let finish: ((lap: DuckDbLapTelemetry | null) => void) | undefined;
    const pending = new Promise<DuckDbLapTelemetry | null>(resolve => { finish = resolve; });
    const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockReturnValueOnce(pending).mockResolvedValue(mockDuckLap);
    const first = request();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    fs.writeFileSync(file.filePath, 'replaced source');
    expect((await request()).fused).toBe(false);
    const stat = fs.statSync(file.filePath);
    db.upsertTelemetryMetadata({ ...file, mtimeMs: Math.floor(stat.mtimeMs), fileSizeBytes: stat.size }, session.id);
    expect((await request()).fused).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
    finish?.({ ...mockDuckLap, sampleRateHz: 50 });
    expect((await first).fused).toBe(false);
    expect((await db.getTelemetryLapCache(file.filename, 1))?.sampleRateHz).toBe(100);
    expect(close).toHaveBeenCalledTimes(2);
  });

  describe('a lap cached by an older reader', () => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- reads the per-test `db`; the rule misses the reference inside the `as` cast
    const ageCachedLaps = () => (db as unknown as { db: { exec(sql: string): void } }).db.exec("UPDATE telemetry_lap_cache SET cache_version = 'v9'");

    it('is read again from the file while it is on disk', async () => {
      const file = onDisk(mockDuckFile);
      db.upsertTelemetryMetadata(file, 'session-456');
      await db.upsertTelemetryLapCache(file.filename, 1, { ...mockDuckLap, lapTimeSec: 1 });
      ageCachedLaps();
      vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
      vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
      vi.spyOn(DuckDbReader.prototype, 'getLapList').mockResolvedValue([{ lapNumber: 1, lapTimeSec: 96, startTs: 0, endTs: 96 }]);
      const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval').mockResolvedValue(mockDuckLap);

      const result = await request({ matchedSession: session });

      expect(read).toHaveBeenCalled();
      expect(result.fused).toBe(true);
      expect((await db.getTelemetryLapCache(file.filename, 1))?.lapTimeSec).toBe(96);
    });
  });

  it('reports a lap that was never read before the DuckDB file was deleted', async () => {
    db.upsertTelemetryMetadata(mockDuckFile, 'session-456', undefined);
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 2, { ...mockDuckLap, lapNumber: 2 });
    const open = vi.spyOn(DuckDbReader.prototype, 'open');

    const result = await request({ matchedSession: session });

    expect(result.fused).toBe(false);
    expect(result.trajectory.source).toBe('vcr');
    expect(result.duckdbUnavailableReason).toContain('was deleted');
    expect(open).not.toHaveBeenCalled();
  });

  it('marks duckdbAvailable as false when lap telemetry is incomplete', async () => {
    const incompleteLap: DuckDbLapTelemetry = {
      ...mockDuckLap,
      lapTimeSec: 10.0, // Expected is 96.0s
    };
    db.upsertTelemetryMetadata(mockDuckFile, 'session-456');
    await db.upsertTelemetryLapCache(mockDuckFile.filename, 1, incompleteLap);

    const result = await service.enrichWithTelemetry({
      sessionId: session.id,
      matchedSession: session,
      isPlayer: true,
      allowDuckDb: true,
      metadata: mockMetadata,
      fullTrajectory: mockVcrTraj,
      currentTrajectory: mockVcrTraj,
      lapNumber: 1,
    });

    expect(result.fused).toBe(false);
    expect(result.trajectory.source).toBe('vcr');
    expect(result.duckdbUnavailableReason).toContain('DuckDB telemetry is incomplete for this lap');
    expect(result.trajectory.duckdbAvailable).toBe(false);
  });

  it('reports a lap cut short in the DuckDB file on disk as incomplete', async () => {
    db.upsertTelemetryMetadata(onDisk(mockDuckFile), session.id);
    vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'close').mockResolvedValue();
    vi.spyOn(DuckDbReader.prototype, 'getLapList').mockResolvedValue([{ lapNumber: 1, lapTimeSec: 40, startTs: 0, endTs: 40 }]);
    const read = vi.spyOn(DuckDbReader.prototype, 'readLapInterval');

    const result = await request();

    expect(result.fused).toBe(false);
    expect(result.duckdbUnavailableReason).toContain('DuckDB telemetry is incomplete for this lap');
    expect(read).not.toHaveBeenCalled();
  });

  it('warns and leaves source as vcr when DuckDbReader throws', async () => {
    const file = onDisk(mockDuckFile);
    db.upsertTelemetryMetadata(file, 'session-456');
    vi.spyOn(DuckDbReader.prototype, 'open').mockRejectedValueOnce(new Error('DuckDB parse error'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await request();

    expect(result.fused).toBe(false);
    expect(result.trajectory.source).toBe('vcr');
    expect(warn).toHaveBeenCalledWith(`[DuckDB] Failed to read ${file.filename}:`, expect.any(Error));
  });
});
