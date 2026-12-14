import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  storeReplayTrajectoryInWorker,
  storeReplayDriversInWorker,
} from '../../../../server/replay/worker/replayTrajectoryWorkerClient.js';
import {
  createReplaySaveContext,
  drain,
  errorOf,
  outcomeOf,
  type ReplaySaveContext,
} from './replaySaveHarness.js';

describe('worker SQLite persistence — coalescing & waiters', () => {
  let ctx: ReplaySaveContext;

  beforeEach(() => { ctx = createReplaySaveContext(); });
  afterEach(() => { ctx.dispose(); });

  it('shares one file-backed decode when a batch waits for a single-driver request', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    const single = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const singleStep = await single.next();
    const singleProgress: string[] = [];
    const batch = storeReplayDriversInWorker(db, filePath, { playerName: 'Test Driver' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [1], includePrimary: false,
    });
    const batchStep = await batch.next();
    const batchProgress: string[] = [];
    const [, batchResult] = await Promise.all([
      drain(single, singleStep, singleProgress),
      drain(batch, batchStep, batchProgress),
    ]);

    expect(singleProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(1);
    expect(batchProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(0);
    expect(batchResult.drivers).toEqual([expect.objectContaining({ driverSlotKey: 1, isPrimary: false })]);
  });

  it('shares one file-backed decode when a single-driver request waits for a batch', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    const batch = storeReplayDriversInWorker(db, filePath, { playerName: 'Test Driver' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [1], includePrimary: false,
    });
    const batchFirst = await batch.next();
    const single = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const singleFirst = await single.next();
    const batchProgress: string[] = [];
    const singleProgress: string[] = [];
    const [, singleResult] = await Promise.all([
      drain(batch, batchFirst, batchProgress),
      drain(single, singleFirst, singleProgress),
    ]);

    expect(batchProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(1);
    expect(singleProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(0);
    expect(singleResult.driverSlot).toBe(1);
  });

  it('releases a waiter canceled just after its owner grants the file lease', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    const owner = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const ownerFirst = await owner.next();
    const waiter = storeReplayDriversInWorker(db, filePath, { playerName: 'Test Driver' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [1], includePrimary: false,
    });
    const waiterFirst = await waiter.next();
    expect(waiterFirst.done).toBe(false);
    if (!waiterFirst.done) expect(waiterFirst.value.stageDescription).toBe('Waiting for another decode of this replay');

    await drain(owner, ownerFirst, []);
    await waiter.return({ drivers: [], failures: [] });

    const nextCaller = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const nextFirst = await nextCaller.next();
    expect(nextFirst.done).toBe(false);
    if (!nextFirst.done) expect(nextFirst.value.stageDescription).not.toBe('Waiting for another decode of this replay');
    await drain(nextCaller, nextFirst, []);
  });

  it('returns the owning decode failure to a waiter without starting another worker', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    db.getDb().exec(`CREATE TRIGGER reject_concurrent_save BEFORE INSERT ON replay_trajectories
      BEGIN SELECT RAISE(ABORT, 'injected write failure'); END`);
    const owner = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const ownerFirst = await owner.next();
    const waiter = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const waiterFirst = await waiter.next();
    const ownerProgress: string[] = [];
    const waiterProgress: string[] = [];
    const [ownerError, waiterError] = await Promise.all([
      errorOf(owner, ownerFirst, ownerProgress),
      errorOf(waiter, waiterFirst, waiterProgress),
    ]);

    expect(ownerError).toBeInstanceOf(Error);
    expect(waiterError).toBeInstanceOf(Error);
    expect(ownerProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(1);
    expect(waiterProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(0);
    db.getDb().exec('DROP TRIGGER reject_concurrent_save');
  });

  it('shares a failed explicit driver with a primary-only waiter', async () => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    db.getDb().exec(`CREATE TRIGGER reject_primary_slot BEFORE INSERT ON replay_trajectories
      WHEN NEW.driver_slot = 1 BEGIN SELECT RAISE(ABORT, 'injected primary failure'); END`);
    const owner = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const ownerFirst = await owner.next();
    const batch = storeReplayDriversInWorker(db, filePath, { playerName: 'Jordan Taylor' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [], includePrimary: true,
    });
    const batchFirst = await batch.next();
    await expect(drain(owner, ownerFirst, [])).rejects.toThrow('injected primary failure');
    const progress: string[] = [];
    const result = await drain(batch, batchFirst, progress);
    expect(progress).not.toContain('Initializing binary frame stream');
    expect(result).toMatchObject({ drivers: [], failures: [{ driverSlotKey: 1, isPrimary: true, message: 'injected primary failure' }] });
  });

  it.each([false, true])('preserves a failed slot across an unrelated waiter (canceled: %s)', async (cancelUnrelated) => {
    const { db, filePath, filename, mtimeMs, fileSizeBytes } = ctx;
    db.getDb().exec(`CREATE TRIGGER reject_slot_one BEFORE INSERT ON replay_trajectories
      WHEN NEW.driver_slot = 1 BEGIN SELECT RAISE(ABORT, 'injected slot one failure'); END`);
    const owner = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const ownerFirst = await owner.next();
    const unrelated = storeReplayDriversInWorker(db, filePath, { playerName: 'Test Driver' }, {
      filename, mtimeMs, fileSizeBytes, driverSlots: [2], includePrimary: false,
    });
    const unrelatedFirst = await unrelated.next();
    const later = storeReplayTrajectoryInWorker(db, filePath, { driverSlot: 1 }, {
      filename, mtimeMs, fileSizeBytes, driverSlotKey: 1, isPrimary: false,
    });
    const laterFirst = await later.next();

    const ownerProgress: string[] = [];
    const unrelatedProgress: string[] = [];
    const laterProgress: string[] = [];
    const ownerResult = await outcomeOf(owner, ownerFirst, ownerProgress);
    expect(ownerResult.error).toBeInstanceOf(Error);
    if (cancelUnrelated) {
      await unrelated.return({ drivers: [], failures: [] });
    } else {
      const unrelatedResult = await outcomeOf(unrelated, unrelatedFirst, unrelatedProgress);
      expect(unrelatedResult.value?.drivers).toEqual([expect.objectContaining({ driverSlotKey: 2, isPrimary: false })]);
    }
    const laterResult = await outcomeOf(later, laterFirst, laterProgress);
    expect(laterResult.error).toBeInstanceOf(Error);
    expect(ownerProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(1);
    expect(unrelatedProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(cancelUnrelated ? 0 : 1);
    expect(laterProgress.filter(stage => stage === 'Initializing binary frame stream')).toHaveLength(0);
    db.getDb().exec('DROP TRIGGER reject_slot_one');
  });
});
