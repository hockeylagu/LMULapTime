import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SessionDatabase } from '../../../../server/core/db.js';
import { getReplayLapBlobs } from '../../../../server/core/replay/dbReplayLapRows.js';
import { MIN_RUN_POINTS } from '../../../../server/traffic/poseRuns.js';
import { getReplayConditions, getReplayLaps } from '../../../../server/core/replay/dbReplayLapStore.js';
import { upsertReplayMetadataCache } from '../../../../server/core/replay/dbReplayMetadataStore.js';
import { replaceReplayDriverLaps, type EncodedReplayLap } from '../../../../server/core/replay/dbReplayDriverStore.js';
import { MAX_DECODE_ATTEMPTS } from '../../../../server/core/replay/dbReplayIngestStore.js';
import { decompressTrajectory } from '../../../../server/core/replay/replayTrajectoryCodec.js';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { createSliceVcrBuffer } from '../../../utils/mockVcr.js';
import * as replayWorker from '../../../../server/replay/worker/replayTrajectoryWorkerClient.js';

const name = 'Ingest_P1.Vcr';

const decodedLap = (currentLap: number) => ({ replayName: name, pointsCount: 1, currentLap, driverSlot: 2, points: [{ x: currentLap, y: 0, z: 0 }] } as ReplayTrajectoryData);

// One decode of a driver: a trajectory whose allLapsData holds each lap.
const decoded = (lapNumbers: number[]): ReplayTrajectoryData => {
  return { ...decodedLap(lapNumbers[0]), allLapsData: lapNumbers.map(decodedLap) };
};

describe('replay ingest', () => {
  let db: SessionDatabase;
  const saveWith = (trajectory: ReplayTrajectoryData, prepared: EncodedReplayLap[]): void =>
    replaceReplayDriverLaps(db.getDb(), { filename: name, filePath: 'C:\\r\\' + name, mtimeMs: 1, fileSizeBytes: 1, driverSlotKey: 2, isPrimary: false }, trajectory, false, prepared);

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  describe('replacing a driver\'s laps', () => {
    it('projects repeated poses only for race reads and invalidates them with the original lap', () => {
      const points = Array.from({length: MIN_RUN_POINTS}, (_, i) => ({timeSec: i / 50, x: 1, y: 0, z: 2}));
      db.replaceReplayDriverLaps(name, name, 1, 1, 2, {...decodedLap(1), points, pointsCount: points.length}, false);
      const laps = [{slot: 2, lapNumber: 1}];
      expect(getReplayLapBlobs(db.getDb(), name, laps, 'poseRuns')[0].compact).toBe(true);
      expect(decompressTrajectory(getReplayLapBlobs(db.getDb(), name, laps)[0].blob).points).toHaveLength(points.length);
      db.getDb().prepare('UPDATE race_pose_runs SET version = 0').run();
      expect(getReplayLapBlobs(db.getDb(), name, laps, 'poseRuns')[0].compact).toBeUndefined();
      db.replaceReplayDriverLaps(name, name, 2, 2, 2, decoded([1]), false);
      expect(db.getDb().prepare('SELECT * FROM race_pose_runs').all()).toEqual([]);
    });

    it('drops laps the new decode no longer has', () => {
      db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 1, 1, 2, decoded([1, 2, 3]), false);
      db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 1, 1, 2, decoded([1, 2]), false);

      expect(db.getStoredReplayTrajectory(name, 2, 2)).not.toBeNull();
      expect(db.getStoredReplayTrajectory(name, 2, 3)).toBeNull();
      expect(getReplayLaps(db.getDb(), name, 2).map(l => l.lapNumber)).toEqual([1, 2]);
    });

    it('keeps the previous set whole when a write fails partway', () => {
      db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 1, 1, 2, decoded([1, 2, 3]), false);
      db.getDb().exec(`CREATE TRIGGER fail_second_lap BEFORE INSERT ON replay_trajectories
        WHEN NEW.lap_key = 5 BEGIN SELECT RAISE(ABORT, 'disk full'); END`);

      expect(() => db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 1, 1, 2, decoded([4, 5]), false)).toThrow('disk full');

      expect([1, 2, 3].map(n => db.getStoredReplayTrajectory(name, 2, n)?.currentLap)).toEqual([1, 2, 3]);
      expect(db.getStoredReplayTrajectory(name, 2, 4)).toBeNull();
      expect(getReplayLaps(db.getDb(), name, 2).map(l => l.lapNumber)).toEqual([1, 2, 3]);
      expect(db.getReplayDriverIngest(name, 2)?.mtimeMs).toBe(1);
    });

    it('never stores the trimmed points of a worker-prepared decode as a lap', () => {
      const trimmed = { ...decoded([1]), points: [{ x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }], allLapsData: undefined };
      const prepared = [{ lapKey: 7, pointsCount: 500, blob: Buffer.from('x') }];
      saveWith(trimmed, prepared);

      expect(db.getDb().prepare('SELECT lap_key FROM replay_trajectories WHERE filename = ? AND driver_slot = 2').all(name))
        .toEqual([{ lap_key: 7 }]);
    });

    it('stores one whole-trajectory row when the prepared rows already hold lap key -1', () => {
      const unnumbered = { ...decoded([1]), currentLap: undefined, allLapsData: undefined };
      const prepared = [{ lapKey: -1, pointsCount: 500, blob: Buffer.from('x') }];
      expect(() => saveWith(unnumbered, prepared)).not.toThrow();

      expect(db.getDb().prepare('SELECT lap_key, points_count FROM replay_trajectories WHERE filename = ? AND driver_slot = 2').all(name))
        .toEqual([{ lap_key: -1, points_count: 500 }]);
    });

    it('records the driver as stored for this file version and parser version', () => {
      db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 10, 20, 2, decoded([1]), true);

      expect(db.getReplayDriverIngest(name, 2)).toMatchObject({ mtimeMs: 10, fileSizeBytes: 20, status: 'stored' });
      // The player's decode also settles the "no driver requested" alias.
      expect(db.getReplayDriverIngest(name, -1)).toMatchObject({ status: 'stored' });
    });

    describe('stored rows', () => {
      const ownPit = { driverSlot: 2, timeSec: 0.5, code: 34, action: 'Pit entry' };
      const lapSummary = { lapNumber: 1, lapTimeSec: 90, s1Sec: 30, s2Sec: 30, s3Sec: 30 };
      const withFacts = (driverSlot: number | undefined): ReplayTrajectoryData => {
        const lap: ReplayTrajectoryData = {
          replayName: name, pointsCount: 1, currentLap: 1, driverSlot,
          bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, spanX: 0, spanZ: 0 },
          points: [{ x: 0, y: 0, z: 0, timeSec: 1 }],
          laps: [lapSummary],
          weatherEvents: [{ timeSec: 0, rainIntensity: 40, ambientTemp: 20 }],
          pitEvents: [ownPit, { ...ownPit, driverSlot: 5 }],
          standingsHistory: [{ timeSec: 0, order: [2, 5] }],
        };
        return { ...lap, allLapsData: [lap] };
      };
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- reads the per-test `db`; the rule misses the reference inside the `as` cast
      const storedBlob = (slot: number) => decompressTrajectory((db.getDb()
        .prepare('SELECT trajectory_br FROM replay_trajectories WHERE driver_slot = ? AND lap_key = 1')
        .get(slot) as { trajectory_br: Buffer }).trajectory_br);

      it('leave out what the tables hold, and reads still serve it', () => {
        db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 1, 1, 2, withFacts(2), false);

        const blob = storedBlob(2);
        expect(blob.weatherEvents).toBeUndefined();
        expect(blob.standingsHistory).toBeUndefined();
        expect(blob.laps).toBeUndefined();
        expect(blob.pitEvents).toEqual([ownPit]);

        expect(db.getStoredReplayTrajectory(name, 2, 1)?.laps).toEqual([expect.objectContaining({ lapNumber: 1, lapTimeSec: 90 })]);
        expect(getReplayConditions(db.getDb(), name)[0]).toMatchObject({ rain: 40 });
      });

      it('keep the lap list of a decode that could not name its driver', () => {
        db.replaceReplayDriverLaps(name, 'C:\\r\\' + name, 1, 1, -1, withFacts(undefined), true);

        expect(storedBlob(-1).laps).toEqual([lapSummary]);
        expect(db.getStoredReplayTrajectory(name, -1, 1)?.laps).toEqual([lapSummary]);
      });
    });
  });

  describe('sync', () => {
    let dir: string;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-replay-ingest-'));
      fs.writeFileSync(path.join(dir, name), createSliceVcrBuffer({
        drivers: [
          { name: 'Player Driver', vehicleId: '21_26_AFCO95641716', team: 'A', carNumber: '21' },
          { name: 'Rival Driver', vehicleId: '21_26_AFCO95641716', team: 'B', carNumber: '22' },
        ],
        slices: [
          { sTime: 0, driverSlot: 1, x: 0, y: 0, z: 0 },
          { sTime: 1, driverSlot: 1, x: 10, y: 0, z: 10 },
          { sTime: 0, driverSlot: 2, x: 5, y: 0, z: 0 },
          { sTime: 1, driverSlot: 2, x: 15, y: 0, z: 10 },
        ],
      }));
    });

    afterEach(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const runSync = async (playerName = 'Player Driver') => {
      const iterator = db.syncReplaysAsyncIterator(dir, { playerName });
      let step = await iterator.next();
      while (!step.done) step = await iterator.next();
      return step.value;
    };

    it('skips the pace car by vehicle class even in a regular slot on repeated scans', async () => {
      fs.writeFileSync(path.join(dir, name), createSliceVcrBuffer({
        drivers: [
          {name: 'Player Driver', vehicleId: '21_26_AFCO95641716', team: 'A', carNumber: '21'},
          {name: 'Safety Driver', vehicleId: '992S_PC', team: 'B', carNumber: '00'},
        ],
        slices: [
          {sTime: 0, driverSlot: 1, x: 0, y: 0, z: 0},
          {sTime: 1, driverSlot: 1, x: 10, y: 0, z: 10},
          {sTime: 0, driverSlot: 2, x: 5, y: 0, z: 0},
          {sTime: 1, driverSlot: 2, x: 15, y: 0, z: 10},
        ],
      }));
      for (let i = 0; i < 2; i++) await runSync();
      expect(db.getStoredReplayTrajectory(name, 1, -1)).not.toBeNull();
      expect(db.getReplayDriverIngest(name, 2)).toBeNull();
    });

    const fileVersion = () => {
      const stat = fs.statSync(path.join(dir, name));
      return { mtimeMs: Math.floor(stat.mtimeMs), fileSizeBytes: stat.size };
    };

    it('does not decode again a driver that failed MAX_DECODE_ATTEMPTS times for this file and parser version', async () => {
      const { mtimeMs, fileSizeBytes } = fileVersion();
      for (let i = 0; i < MAX_DECODE_ATTEMPTS; i++) db.recordReplayDriverIngest(name, 2, mtimeMs, fileSizeBytes, 'failed', 'bad stream');

      await runSync();

      expect(db.getStoredReplayTrajectory(name, 2, -1)).toBeNull();
      expect(db.getReplayDriverIngest(name, 2)).toMatchObject({ status: 'failed', error: 'bad stream' });
      expect(db.getStoredReplayTrajectory(name, 1, -1)).not.toBeNull();
    });

    it('decodes an interrupted driver again (a worker that exited with the server)', async () => {
      const { mtimeMs, fileSizeBytes } = fileVersion();
      db.recordReplayDriverIngest(name, 2, mtimeMs, fileSizeBytes, 'interrupted', 'Replay trajectory worker exited with code 1 before returning a result');

      await runSync();

      expect(db.getStoredReplayTrajectory(name, 2, -1)).not.toBeNull();
      expect(db.getReplayDriverIngest(name, 2)).toMatchObject({ status: 'stored', attempts: 1 });
    });

    it('leaves a driver alone once its decode was interrupted MAX_DECODE_ATTEMPTS times', async () => {
      const { mtimeMs, fileSizeBytes } = fileVersion();
      for (let i = 0; i < MAX_DECODE_ATTEMPTS; i++) db.recordReplayDriverIngest(name, 2, mtimeMs, fileSizeBytes, 'interrupted', 'out of memory');
      expect(db.getReplayDriverIngest(name, 2)?.attempts).toBe(MAX_DECODE_ATTEMPTS);

      await runSync();

      expect(db.getStoredReplayTrajectory(name, 2, -1)).toBeNull();
      expect(db.getStoredReplayTrajectory(name, 1, -1)).not.toBeNull();
    });

    it('counts attempts per file version: a changed file starts again at one', () => {
      db.recordReplayDriverIngest(name, 2, 1, 1, 'interrupted', 'x');
      db.recordReplayDriverIngest(name, 2, 1, 1, 'interrupted', 'x');
      db.recordReplayDriverIngest(name, 2, 2, 1, 'interrupted', 'x');
      expect(db.getReplayDriverIngest(name, 2)?.attempts).toBe(1);
      db.recordReplayDriverIngest(name, 2, 2, 1, 'failed', 'x');
      expect(db.getReplayDriverIngest(name, 2)?.attempts).toBe(1);
    });

    it('tries a failed driver again once the parser version changes', async () => {
      const { mtimeMs, fileSizeBytes } = fileVersion();
      db.recordReplayDriverIngest(name, 2, mtimeMs, fileSizeBytes, 'failed', 'bad stream');
      (db as unknown as { db: { prepare(sql: string): { run(): void } } }).db
        .prepare("UPDATE replay_ingest_drivers SET parser_version = 'v4'").run();

      await runSync();

      expect(db.getStoredReplayTrajectory(name, 2, -1)).not.toBeNull();
      expect(db.getReplayDriverIngest(name, 2)?.status).toBe('stored');
    });

    it('keeps a playable replay queued while a secondary driver is retried, then reports it failed', async () => {
      const replace = db.replaceReplayDriverLaps.bind(db);
      vi.spyOn(db, 'replaceReplayDriverLaps').mockImplementation((...args) => {
        if (!args[6]) throw new Error('secondary driver write failed');
        replace(...args);
      });
      const lastJob = async () => {
        const jobs: Array<{ status: string; playable?: boolean; error?: string }> = [];
        const iterator = db.syncReplaysAsyncIterator(dir, { playerName: 'Player Driver', onReplayState: job => jobs.push(job) });
        let step = await iterator.next();
        while (!step.done) step = await iterator.next();
        return jobs[jobs.length - 1];
      };

      // An interrupted decode is retried at the next scan, up to MAX_DECODE_ATTEMPTS times.
      for (let attempt = 1; attempt < MAX_DECODE_ATTEMPTS; attempt++) {
        const job = await lastJob();
        expect(job).toMatchObject({ status: 'queued', playable: true });
        expect(job.error).toBeUndefined();
      }
      expect(db.getStoredReplayTrajectory(name, -1, -1)).not.toBeNull();
      expect(await lastJob()).toMatchObject({ status: 'failed', playable: true, error: 'secondary driver write failed' });
      // Nothing is left to decode, yet the next scan still reports the failure without counting the replay.
      const totals: number[] = [];
      const jobs: Array<{ status: string; playable?: boolean; error?: string }> = [];
      const iterator = db.syncReplaysAsyncIterator(dir, { playerName: 'Player Driver', onReplayState: job => jobs.push(job) });
      let step = await iterator.next();
      while (!step.done) { totals.push(step.value.total); step = await iterator.next(); }
      expect(totals).toEqual([]);
      expect(jobs).toEqual([{ name, status: 'failed', playable: true, error: 'secondary driver write failed' }]);
    });

    it('records a storage error as interrupted, so the next scan decodes the driver again', async () => {
      vi.spyOn(db, 'replaceReplayDriverLaps').mockImplementation(() => { throw new Error('database is locked'); });
      const iterator = db.syncReplaysAsyncIterator(dir, { playerName: 'Player Driver' });
      let step = await iterator.next();
      while (!step.done) step = await iterator.next();

      expect(db.getReplayDriverIngest(name, -1)).toMatchObject({ status: 'interrupted', error: 'database is locked' });
      vi.restoreAllMocks();
      const retry = db.syncReplaysAsyncIterator(dir, { playerName: 'Player Driver' });
      step = await retry.next();
      while (!step.done) step = await retry.next();
      expect(db.getStoredReplayTrajectory(name, -1, -1)).not.toBeNull();
    });

    it('preserves a committed primary when the shared worker crashes on a later driver', async () => {
      const worker = vi.spyOn(replayWorker, 'storeReplayDriversInWorker').mockImplementation(async function* (_host, filePath, _options, save) {
        const primary = { ...decoded([1]), driverSlot: 1 };
        db.replaceReplayDriverLaps(name, filePath, save.mtimeMs, save.fileSizeBytes, 1, primary, true);
        yield { stage: 'caching', stageDescription: 'Saved driver trajectory cache', percent: 100, driverStored: true, driverSlot: 1 };
        throw new Error('worker stopped');
      });
      try {
        const iterator = db.syncReplaysAsyncIterator(dir, { playerName: 'Player Driver' });
        let step = await iterator.next();
        while (!step.done) step = await iterator.next();
        expect(db.getReplayDriverIngest(name, 1)?.status).toBe('stored');
        expect(db.getReplayDriverIngest(name, -1)?.status).toBe('stored');
        expect(db.getReplayDriverIngest(name, 2)).toMatchObject({ status: 'interrupted', error: 'worker stopped' });
      } finally {
        worker.mockRestore();
      }
    });

    it('leaves a replay unplayable and queued for the next scan when its primary trajectory cannot be stored', async () => {
      vi.spyOn(db, 'replaceReplayDriverLaps').mockImplementation(() => {
        throw new Error('trajectory write failed');
      });
      const jobs: Array<{ status: string; playable?: boolean; error?: string }> = [];
      const iterator = db.syncReplaysAsyncIterator(dir, {
        playerName: 'Player Driver',
        onReplayState: job => jobs.push(job),
      });
      let step = await iterator.next();
      while (!step.done) step = await iterator.next();

      expect(db.getStoredReplayTrajectory(name, -1, -1)).toBeNull();
      expect(jobs[jobs.length - 1]).toMatchObject({ status: 'queued', playable: false });
    });

    it('lists the error of a driver only once its decode has failed MAX_DECODE_ATTEMPTS times in a row', () => {
      upsertReplayMetadataCache(db.getDb(), name, path.join(dir, name), 10, 20, { trackName: 'Test', drivers: [] } as never);
      db.recordReplayDriverIngest(name, 3, 10, 20, 'interrupted', 'worker exited');
      db.recordReplayDriverIngest(name, 1, 10, 20, 'failed', 'invalid header');
      expect(db.getReplayCacheList().find(r => r.filename === name)?.error).toBeUndefined();

      for (let i = 1; i < MAX_DECODE_ATTEMPTS; i++) db.recordReplayDriverIngest(name, 1, 10, 20, 'failed', 'invalid header');
      expect(db.getReplayCacheList().find(r => r.filename === name)?.error).toBe('invalid header');
    });

    it('lists a replay on disk whose metadata could not be read, with the reason', () => {
      db.recordIngestError('vcr', path.join(dir, 'Broken R1 1.Vcr'), new Error('not a replay'));
      fs.writeFileSync(path.join(dir, 'Broken R1 1.Vcr'), 'x');

      expect(db.getReplayCacheList(dir).find(r => r.filename === 'Broken R1 1.Vcr')).toMatchObject({ error: 'not a replay', isOnDisk: true });
    });
  });
});

