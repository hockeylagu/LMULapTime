import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { replayFailureStatus } from '../../../../server/core/replay/dbReplayIngestStore.js';
import { storeReplayDriversInWorker } from '../../../../server/replay/worker/replayTrajectoryWorkerClient.js';
import { REPLAY_CACHE_VERSION } from '../../../../server/core/dbCache.js';
import {
  createReplaySaveContext,
  storePrimaryInWorker,
  type ReplaySaveContext,
} from './replaySaveHarness.js';

describe('worker SQLite persistence — failures & rollbacks', () => {
  let ctx: ReplaySaveContext;

  beforeEach(() => { ctx = createReplaySaveContext(); });
  afterEach(() => { ctx.dispose(); });

  it.each(['source', 'metadata'])('rejects primary promotion after the %s version changes', async (changed) => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    await storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes);
    db.getDb().exec('DELETE FROM replay_trajectory_defaults WHERE driver_slot = -1; DELETE FROM replay_ingest_drivers WHERE driver_slot = -1');
    if (changed === 'source') fs.appendFileSync(filePath, Buffer.alloc(1));
    else db.getDb().prepare('UPDATE replay_metadata SET file_size_bytes = file_size_bytes + 1 WHERE filename = ?').run(filename);
    expect(() => db.promoteReplayPrimary(filename, filePath, mtimeMs, fileSizeBytes, 1)).toThrow('Replay source changed');
    expect(db.getStoredReplayTrajectory(filename, -1, -1)).toBeNull();
    expect(db.getStoredReplayTrajectory(filename, 1, -1)).not.toBeNull();
  });

  it('requires the current decoder version and rolls back failed alias publication', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    await storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes);
    db.getDb().exec(`DELETE FROM replay_trajectory_defaults WHERE driver_slot = -1;
      DELETE FROM replay_ingest_drivers WHERE driver_slot = -1;
      UPDATE replay_trajectories SET parser_version = 'v4'`);
    expect(db.promoteReplayPrimary(filename, filePath, mtimeMs, fileSizeBytes, 1)).toBe(false);
    db.getDb().prepare('UPDATE replay_trajectories SET parser_version = ?').run(REPLAY_CACHE_VERSION);
    db.getDb().exec(`CREATE TRIGGER reject_primary BEFORE INSERT ON replay_ingest_drivers
      WHEN NEW.driver_slot = -1 BEGIN SELECT RAISE(ABORT, 'injected alias failure'); END`);
    expect(() => db.promoteReplayPrimary(filename, filePath, mtimeMs, fileSizeBytes, 1)).toThrow('injected alias failure');
    expect(db.getStoredReplayTrajectory(filename, -1, -1)).toBeNull();
    expect(db.getReplayDriverIngest(filename, -1)).toBeNull();
    expect(db.getStoredReplayTrajectory(filename, 1, -1)).not.toBeNull();
  });

  it('rolls back a failed save and reports a storage interruption', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    await storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes);
    const before = db.getStoredReplayTrajectory(filename, 1, -1);
    db.getDb().exec(`CREATE TRIGGER reject_save BEFORE INSERT ON replay_trajectories
      BEGIN SELECT RAISE(ABORT, 'injected write failure'); END`);
    const error: unknown = await storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(replayFailureStatus(error)).toBe('interrupted');
    expect(db.getStoredReplayTrajectory(filename, 1, -1)).toEqual(before);
    expect(db.getReplayDriverIngest(filename, 1)?.status).toBe('stored');
  });

  it('rejects changed files without committing any trajectory', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    fs.appendFileSync(filePath, Buffer.alloc(1));
    await expect(storePrimaryInWorker(db, filePath, mtimeMs, fileSizeBytes)).rejects.toThrow('Replay source changed');
    expect(db.getStoredReplayTrajectory(filename, 1, -1)).toBeNull();
  });

  it('rejects reused metadata names without committing any trajectory', async () => {
    const { db, filePath, filename, fileSizeBytes } = ctx;
    const stat = fs.statSync(filePath);
    const currentMtime = Math.floor(stat.mtimeMs);
    db.getDb().prepare('UPDATE replay_metadata SET file_mtime_ms = ?, file_path = ? WHERE filename = ?')
      .run(currentMtime, 'another recording', filename);
    await expect(storePrimaryInWorker(db, filePath, currentMtime, fileSizeBytes)).rejects.toThrow('Replay source changed');
    expect(db.getReplayDriverIngest(filename, 1)).toBeNull();
  });

  it('isolates a driver write failure during one replay-wide worker scan', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    db.getDb().exec(`CREATE TRIGGER reject_rival BEFORE INSERT ON replay_trajectories
      WHEN NEW.driver_slot = 2 BEGIN SELECT RAISE(ABORT, 'rival storage failure'); END`);
    const extraction = storeReplayDriversInWorker(db, filePath, { playerName: 'Jordan Taylor' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [1, 2], includePrimary: true,
    });
    let traversals = 0;
    let step = await extraction.next();
    while (!step.done) {
      if (step.value.stage === 'stream_init') traversals++;
      step = await extraction.next();
    }
    expect(traversals).toBe(1);
    expect(step.value.drivers.map(driver => driver.driverSlotKey)).toEqual([1]);
    expect(step.value.failures).toEqual([expect.objectContaining({ driverSlotKey: 2, code: 'SQLITE_CONSTRAINT_TRIGGER' })]);
    expect(db.getStoredReplayTrajectory(filename, 1, -1)).not.toBeNull();
    expect(db.getStoredReplayTrajectory(filename, 2, -1)).toBeNull();
    expect(db.getReplayDriverIngest(filename, -1)?.status).toBe('stored');
  });
});
