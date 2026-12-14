import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { SessionDatabase } from '../../../../server/core/db.js';
import { getReplayConditions, getReplayLaps } from '../../../../server/core/replay/dbReplayLapStore.js';
import { MAX_DECODE_ATTEMPTS } from '../../../../server/core/replay/dbReplayIngestStore.js';
import {
  storeReplayTrajectoryInWorker,
  storeReplayDriversInWorker,
} from '../../../../server/replay/worker/replayTrajectoryWorkerClient.js';
import { extractReplayTrajectory } from '../../../../server/replay/decode/replayTrajectory.js';
import { parseReplayMetadata } from '../../../../server/replay/decode/replayParser.js';
import { ReplayRecordingService } from '../../../../server/replay/replayRecordingService.js';
import { createSliceVcrBuffer } from '../../../utils/mockVcr.js';
import {
  createReplaySaveContext,
  drain,
  storePrimaryInWorker,
  type ReplaySaveContext,
} from './replaySaveHarness.js';

describe('worker SQLite persistence', () => {
  let ctx: ReplaySaveContext;

  beforeEach(() => { ctx = createReplaySaveContext(); });
  afterEach(() => { ctx.dispose(); });

  it('acknowledges only after all rows commit and sends only the compact summary', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    const reference = new SessionDatabase(':memory:');
    try {
      const decoded = extractReplayTrajectory(filePath, { driverSlot: 1, allLaps: true, maxPoints: 0, silent: true });
      reference.replaceReplayDriverLaps(filename, filePath, mtimeMs, fileSizeBytes, 1, decoded, true);
      const mainSave = vi.spyOn(db, 'replaceReplayDriverLaps');
      const summary = await storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes);
      expect(Object.keys(summary).sort()).toEqual(['currentLap', 'driverSlot']);
      expect(mainSave).not.toHaveBeenCalled();
      expect(db.getReplayDriverIngest(filename, 1)?.status).toBe('stored');
      expect(db.getReplayDriverIngest(filename, -1)?.status).toBe('stored');
      expect(db.getStoredReplayTrajectory(filename, -1, -1)).toEqual(reference.getStoredReplayTrajectory(filename, -1, -1));
      expect(getReplayLaps(db.getDb(), filename, 1)).toEqual(getReplayLaps(reference.getDb(), filename, 1));
      expect(getReplayConditions(db.getDb(), filename)).toEqual(getReplayConditions(reference.getDb(), filename));
      expect(db.getDb().pragma('integrity_check', { simple: true })).toBe('ok');
    } finally {
      reference.close();
    }
  });

  it('promotes an explicit request result to primary without another decode or blob write', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    const owner = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const ownerFirst = await owner.next();
    const batch = storeReplayDriversInWorker(db, filePath, { playerName: 'Jordan Taylor' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [1], includePrimary: true,
    });
    const batchFirst = await batch.next();
    await drain(owner, ownerFirst, []);
    const rows = () => db.getDb().prepare('SELECT * FROM replay_trajectories WHERE filename = ? ORDER BY driver_slot, lap_key').all(filename);
    const before = rows();
    const progress: string[] = [];
    const result = await drain(batch, batchFirst, progress);
    expect(result.drivers).toEqual([expect.objectContaining({ driverSlotKey: 1, isPrimary: true })]);
    expect(progress).not.toContain('Initializing binary frame stream');
    expect(rows()).toEqual(before);
    expect(db.getStoredReplayTrajectory(filename, -1, -1)?.driverSlot).toBe(1);
    expect(db.getReplayDriverIngest(filename, -1)?.status).toBe('stored');
  });

  it('reuses an already cached primary before starting a worker', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    await storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes);
    db.getDb().exec('DELETE FROM replay_trajectory_defaults WHERE driver_slot = -1; DELETE FROM replay_ingest_drivers WHERE driver_slot = -1');
    const batch = storeReplayDriversInWorker(db, filePath, { playerName: 'Jordan Taylor' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [1], includePrimary: true,
    });
    const progress: string[] = [];
    const result = await drain(batch, await batch.next(), progress);
    expect(progress).not.toContain('Initializing binary frame stream');
    expect(result.drivers).toEqual([expect.objectContaining({ driverSlotKey: 1, isPrimary: true })]);
    expect(db.getStoredReplayTrajectory(filename, -1, -1)?.driverSlot).toBe(1);
  });

  it.each(['stored', 'failed'] as const)('switches a settled %s primary alias to the configured cached driver without decoding', async (status) => {
    const { db, directory, filename, mtimeMs, fileSizeBytes } = ctx;
    const first = db.syncReplaysAsyncIterator(directory, { playerName: 'Jordan Taylor' });
    let step = await first.next();
    while (!step.done) step = await first.next();
    expect(db.getStoredReplayTrajectory(filename, -1, -1)?.driverSlot).toBe(1);
    const playerName = db.getStoredReplayMetadata(filename)?.drivers.find(driver => driver.slot === 2)?.name;
    expect(playerName).toBeDefined();
    if (status === 'failed') {
      for (let attempt = 0; attempt < MAX_DECODE_ATTEMPTS; attempt++) db.recordReplayDriverIngest(filename, -1, mtimeMs, fileSizeBytes, 'failed', 'Old player failure');
    }
    const rows = () => db.getDb().prepare('SELECT * FROM replay_trajectories WHERE filename = ? ORDER BY driver_slot, lap_key').all(filename);
    const before = rows();
    const next = db.syncReplaysAsyncIterator(directory, { playerName });
    let switched = await next.next();
    while (!switched.done) switched = await next.next();
    expect(switched.value.updated).toBe(1);
    expect(rows()).toEqual(before);
    expect(db.getStoredReplayTrajectory(filename, -1, -1)?.driverSlot).toBe(2);
    expect(db.getReplayDriverIngest(filename, -1)?.status).toBe('stored');
  });

  it('ingests explicit drivers with no guessed primary and does not queue them again', async () => {
    const { db, directory, filePath, filename } = ctx;
    const sync = db.syncReplaysAsyncIterator(directory, { playerName: 'Missing Player' });
    let synced = await sync.next();
    while (!synced.done) synced = await sync.next();
    expect(db.getStoredReplayTrajectory(filename, 1, -1)).not.toBeNull();
    expect(db.getStoredReplayTrajectory(filename, -1, -1)).toBeNull();
    expect(db.getReplayDriverIngest(filename, -1)).toBeNull();
    const repeat = db.syncReplaysAsyncIterator(directory, { playerName: 'Missing Player' });
    let step = await repeat.next();
    const stages: string[] = [];
    while (!step.done) { stages.push(step.value.stage ?? ''); step = await repeat.next(); }
    expect(stages).not.toContain('Verifying trajectory cache');
    expect(step.value).toMatchObject({ added: 0, updated: 0 });
    await expect(new ReplayRecordingService(db).getFullTrajectory(filePath, filename, { playerName: 'Missing Player' }))
      .rejects.toThrow('no recorded laps');
  });

  it('serves an on-demand lap from the committed cache with no main-thread save', async () => {
    const { db, filePath, filename } = ctx;
    const service = new ReplayRecordingService(db);
    const mainSave = vi.spyOn(db, 'replaceReplayDriverLaps');
    const result = await service.getFullTrajectory(filePath, filename, { driverSlot: 1 });
    expect(mainSave).not.toHaveBeenCalled();
    expect(result.points).toEqual(db.getStoredReplayTrajectory(filename, 1, -1)?.points);
    fs.unlinkSync(filePath);
    expect((await service.getFullTrajectory(filePath, filename, { driverSlot: 1 })).points).toEqual(result.points);
  });

  it('uses worker saves during background ingestion', async () => {
    const { db, directory, filePath, filename } = ctx;
    fs.writeFileSync(filePath, createSliceVcrBuffer({
      drivers: [{ name: 'Test Driver', vehicleId: '21_26_AFCO95641716', team: 'A', carNumber: '21' }],
      slices: [
        { sTime: 0, driverSlot: 1, x: 0, y: 0, z: 0 },
        { sTime: 1, driverSlot: 1, x: 10, y: 0, z: 10 },
      ],
    }));
    const stat = fs.statSync(filePath);
    db.upsertReplayMetadataCache(filename, filePath, Math.floor(stat.mtimeMs), stat.size, parseReplayMetadata(filePath, { playerName: 'Test Driver' }));

    const mainSave = vi.spyOn(db, 'replaceReplayDriverLaps');
    const sync = db.syncReplaysAsyncIterator(directory, { playerName: 'Test Driver' });
    let synced = await sync.next();
    while (!synced.done) synced = await sync.next();
    expect(db.getReplayDriverIngest(filename, -1)?.status).toBe('stored');
    expect(mainSave).not.toHaveBeenCalled();
  });
});
