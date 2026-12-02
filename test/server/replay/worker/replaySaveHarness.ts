import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SessionDatabase } from '../../../../server/core/db.js';
import { storeReplayTrajectoryInWorker } from '../../../../server/replay/worker/replayTrajectoryWorkerClient.js';
import { parseReplayMetadata } from '../../../../server/replay/decode/replayParser.js';
import type { ReplayStreamProgress } from '../../../../server/replay/replayProgress.js';
import { createMockVcrBuffer } from '../../../utils/mockVcr.js';

export const WORKER_SAVE_FILENAME = 'Worker_P1.Vcr';

export interface ReplaySaveContext {
  directory: string;
  db: SessionDatabase;
  filePath: string;
  filename: string;
  mtimeMs: number;
  fileSizeBytes: number;
  dispose: () => void;
}

export function createReplaySaveContext(): ReplaySaveContext {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-worker-save-'));
  const db = new SessionDatabase(path.join(directory, 'cache.db'));
  const filePath = path.join(directory, WORKER_SAVE_FILENAME);
  fs.writeFileSync(filePath, createMockVcrBuffer());
  const stat = fs.statSync(filePath);
  const mtimeMs = Math.floor(stat.mtimeMs);
  const fileSizeBytes = stat.size;
  db.upsertReplayMetadataCache(
    WORKER_SAVE_FILENAME,
    filePath,
    mtimeMs,
    fileSizeBytes,
    parseReplayMetadata(filePath, { playerName: 'Test Driver' }),
  );
  return {
    directory,
    db,
    filePath,
    filename: WORKER_SAVE_FILENAME,
    mtimeMs,
    fileSizeBytes,
    dispose: () => {
      db.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    },
  };
}

export const drain = async <T>(
  iterator: AsyncGenerator<ReplayStreamProgress, T, void>,
  first: IteratorResult<ReplayStreamProgress, T>,
  progress: string[],
): Promise<T> => {
  let step = first;
  while (!step.done) {
    progress.push(step.value.stageDescription);
    step = await iterator.next();
  }
  return step.value;
};

export const errorOf = (
  iterator: AsyncGenerator<ReplayStreamProgress, unknown, void>,
  first: IteratorResult<ReplayStreamProgress, unknown>,
  progress: string[],
) => drain(iterator, first, progress).then(() => null, (error: unknown) => error);

export const outcomeOf = async <T>(
  iterator: AsyncGenerator<ReplayStreamProgress, T, void>,
  first: IteratorResult<ReplayStreamProgress, T>,
  progress: string[],
): Promise<{ value?: T; error?: unknown }> => {
  try {
    return { value: await drain(iterator, first, progress) };
  } catch (error) {
    return { error };
  }
};

export const storePrimaryInWorker = async (
  host: SessionDatabase,
  source: string,
  sourceMtimeMs: number,
  sourceSizeBytes: number,
) => {
  const extraction = storeReplayTrajectoryInWorker(host, source, { driverSlot: 1 }, {
    filename: WORKER_SAVE_FILENAME,
    mtimeMs: sourceMtimeMs,
    fileSizeBytes: sourceSizeBytes,
    driverSlotKey: 1,
    isPrimary: true,
  });
  let step = await extraction.next();
  while (!step.done) step = await extraction.next();
  return step.value;
};
