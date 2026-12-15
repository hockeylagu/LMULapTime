import { SAFETY_CAR_CLASS } from '../../../shared/domain/vehicleMapping.js';
import fs from 'fs';
import { FileIngestWorker } from '../ingest/fileIngestWorkerClient.js';
import type { ReplayIngestJob } from '../../../shared/types/index.js';
import path from 'path';
import { ReplayMetadata, ReplayTrajectoryData } from '../../../shared/types/index.js';
import { ReplaySyncProgress, ReplaySyncResult } from '../dbSchema.js';
import { effectiveReplayPlayerName, resolveReplayPrimarySlot } from '../../replay/decode/replayParser.js';
import { storeReplayDriversInWorker } from '../../replay/worker/replayTrajectoryWorkerClient.js';
import { isReplayDriverSettled, ReplayDriverIngest, ReplayDriverIngestStatus, replayErrorMessage, replayFailureStatus, settledReplayFailure } from './dbReplayIngestStore.js';
import type { CachedReplayFileStat } from './dbReplayMetadataStore.js';
import { REPLAY_CACHE_VERSION } from '../dbCache.js';
import { ReplayDecodeError } from '../../replay/decode/replayDecodeError.js';
import { setImmediate as yieldToEventLoop } from 'node:timers/promises';
import { startYieldSlice } from '../yieldSlice.js';

export interface ReplayAsyncSyncOptions {
  playerName?: string;
  shouldStop?: () => boolean;
  /** Decode again the drivers that failed MAX_DECODE_ATTEMPTS times (a manual refresh). */
  retryFailed?: boolean;
  /** Called after all metadata is discovered, before any trajectory decode. */
  onMetadataReady?: () => Set<string> | Promise<Set<string>>;
  onReplayState?: (job: ReplayIngestJob) => void;
  /** Called once a replay's decoded laps are stored, to build what derives from it (corner passes, road water). */
  onReplayStored?: (filename: string, metadata: ReplayMetadata, filePath: string) => Promise<void>;
}

export interface ReplaySyncHost {
  getDbPath(): string;
  getMetadata(key: string): string | null;
  setMetadata(key: string, value: string): void;
  getReplaysCount(): number;
  getReplayMetadataCache(filename: string, mtimeMs: number, fileSizeBytes: number, filePath?: string): ReplayMetadata | null;
  upsertReplayMetadataCache(filename: string, filePath: string, mtimeMs: number, fileSizeBytes: number, metadata: ReplayMetadata): void;
  hasValidReplayTrajectoryCache(filename: string, driverSlot: number, lapKey: number, mtimeMs: number, fileSizeBytes: number, filePath?: string, expectedDriverSlot?: number): boolean;
  recordIngestError(sourceType: string, sourcePath: string, error: unknown): void;
  clearIngestError(sourceType: string, sourcePath: string): void;
  /** Replaces a driver's whole lap set in one transaction and records it as stored. */
  replaceReplayDriverLaps(filename: string, filePath: string, mtimeMs: number, fileSizeBytes: number, driverSlotKey: number, trajectory: ReplayTrajectoryData, isPrimary: boolean): void;
  getReplayDriverIngest(filename: string, driverSlot: number): ReplayDriverIngest | null;
  promoteReplayPrimary(filename: string, filePath: string, mtimeMs: number, fileSizeBytes: number, driverSlotKey: number): boolean;
  getReplayTrajectoryCache(filename: string, driverSlot: number, lapKey: number, mtimeMs: number, fileSizeBytes: number, filePath?: string): ReplayTrajectoryData | null;
  recordReplayDriverIngest(filename: string, driverSlot: number, mtimeMs: number, fileSizeBytes: number, status: ReplayDriverIngestStatus, error?: string | null): void;
  getCachedReplayFileIndex?(): Map<string, CachedReplayFileStat>;
  markReplaysSettled?(entries: ReadonlyArray<{ filename: string; settledSig: string }>): void;
  getReplayDriverIngestIndex?(): Map<string, Map<number, ReplayDriverIngest>>;
}

function replaySettledSignature(mtimeMs: number, fileSizeBytes: number, filePath: string, playerName?: string): string {
  return `${mtimeMs}:${fileSizeBytes}:${REPLAY_CACHE_VERSION}:${effectiveReplayPlayerName(filePath, playerName) ?? ''}`;
}

type ReplayDecodeCheckHost = Pick<ReplaySyncHost, 'getReplayDriverIngest' | 'hasValidReplayTrajectoryCache'>;

/**
 * Whether a driver still has to be decoded for this file version: not when this build already stored it
 * or it failed too often (see isReplayDriverSettled; retried after a parser version change or an explicit
 * retry), nor when compatible rows are already stored. Slot -1 stands for the primary alias.
 */
function driverNeedsDecode(host: ReplayDecodeCheckHost, filename: string, driverSlot: number, mtimeMs: number, fileSizeBytes: number, filePath: string, retryFailed = false): boolean {
  const previous = host.getReplayDriverIngest(filename, driverSlot);
  if (isReplayDriverSettled(previous, mtimeMs, fileSizeBytes) && !(retryFailed && previous?.status !== 'stored')) return false;
  return !host.hasValidReplayTrajectoryCache(filename, driverSlot, -1, mtimeMs, fileSizeBytes, filePath);
}

/** An alias for another player must not settle this player's work or block cached-driver promotion. */
function primaryNeedsDecode(host: ReplayDecodeCheckHost, filename: string, slot: number, mtimeMs: number, fileSizeBytes: number, filePath: string, retryFailed = false): boolean {
  if (host.hasValidReplayTrajectoryCache(filename, -1, -1, mtimeMs, fileSizeBytes, filePath, slot)) return false;
  const attempt = host.getReplayDriverIngest(filename, slot);
  return retryFailed || !isReplayDriverSettled(attempt, mtimeMs, fileSizeBytes) || attempt?.status === 'stored';
}

/** Whether the player's decode or any driver of this replay still has to be decoded for this file version (see driverNeedsDecode). */
function replayNeedsDecode(
  host: ReplayDecodeCheckHost,
  file: { filename: string; filePath: string; mtimeMs: number; fileSizeBytes: number; metadata: ReplayMetadata },
  retryFailed = false,
  playerName?: string,
): boolean {
  const primarySlot = resolveReplayPrimarySlot(file.metadata, effectiveReplayPlayerName(file.filePath, playerName));
  if (primarySlot !== undefined && primaryNeedsDecode(host, file.filename, primarySlot, file.mtimeMs, file.fileSizeBytes, file.filePath, retryFailed)) {
    return true;
  }
  for (const driver of file.metadata.drivers) {
    if (driver.carClass !== SAFETY_CAR_CLASS && typeof driver.slot === 'number' && driverNeedsDecode(host, file.filename, driver.slot, file.mtimeMs, file.fileSizeBytes, file.filePath, retryFailed)) {
      return true;
    }
  }
  return false;
}

/** The error of the first driver of this replay that failed too often to be tried again, or null. */
function settledReplayError(host: ReplayDecodeCheckHost, filename: string, filePath: string, metadata: ReplayMetadata, mtimeMs: number, fileSizeBytes: number, playerName?: string): string | null {
  return [...(resolveReplayPrimarySlot(metadata, effectiveReplayPlayerName(filePath, playerName)) !== undefined ? [-1] : []), ...metadata.drivers.flatMap(driver => driver.carClass !== SAFETY_CAR_CLASS && typeof driver.slot === 'number' ? [driver.slot] : [])]
    .map(slot => settledReplayFailure(host.getReplayDriverIngest(filename, slot), mtimeMs, fileSizeBytes))
    .find(error => error !== null) ?? null;
}

/** Records a decode that threw, as rejected by the decoder or interrupted; either is tried again (see isReplayDriverSettled). */
export function recordDriverFailure(host: Pick<ReplaySyncHost, 'recordIngestError' | 'recordReplayDriverIngest'>, filename: string, filePath: string, driverSlot: number, mtimeMs: number, fileSizeBytes: number, error: unknown): void {
  const message = replayErrorMessage(error);
  host.recordIngestError('vcr', filePath, message);
  host.recordReplayDriverIngest(filename, driverSlot, mtimeMs, fileSizeBytes, replayFailureStatus(error), message);
}

/**
 * Background replay cache scan that keeps binary decoding off the HTTP event loop.
 * Progress messages are yielded as the worker decodes each replay stream.
 */
export async function* syncReplaysAsyncIterator(
  host: ReplaySyncHost,
  replaysDir: string,
  options: ReplayAsyncSyncOptions = {}
): AsyncGenerator<ReplaySyncProgress, ReplaySyncResult, void> {
  const lastSyncedAt = host.getMetadata('replays_last_synced_at') || new Date().toISOString();
  if (!fs.existsSync(replaysDir)) {
    return { added: 0, updated: 0, skipped: 0, total: host.getReplaysCount(), lastSyncedAt, interrupted: false };
  }

  const files = (await fs.promises.readdir(replaysDir)).filter(f => f.toLowerCase().endsWith('.vcr'));
  let added = 0;
  let updated = 0;
  let skipped = 0;
  let interrupted = false;
  let processedCount = 0;

  // Discover every recording first, so all XML sessions can be linked before a slow decode.
  const discovered: Array<{ filename: string; filePath: string; mtimeMs: number; fileSizeBytes: number; metadata?: ReplayMetadata; settledSig?: string | null; isNewMetadata: boolean }> = [];
  const filesToParse: Array<{ filename: string; filePath: string; mtimeMs: number; fileSizeBytes: number }> = [];

  // Stat calls are cheap and run on the libuv thread pool, which bounds how many are in flight.
  const stats = await Promise.all(files.map(filename =>
    fs.promises.stat(path.join(replaysDir, filename)).then(stat => ({ stat }), (error: unknown) => ({ error }))));
  const cachedFileIndex = host.getCachedReplayFileIndex?.();
  const sliceUsed = startYieldSlice();
  for (const [index, filename] of files.entries()) {
    const filePath = path.join(replaysDir, filename);
    try {
      const result = stats[index];
      if ('error' in result) throw result.error;
      const { stat } = result;
      const mtimeMs = Math.floor(stat.mtimeMs);
      const fileSizeBytes = stat.size;
      if (cachedFileIndex) {
        const cached = cachedFileIndex.get(filename);
        if (cached && cached.mtimeMs === mtimeMs && cached.fileSizeBytes === fileSizeBytes
          && cached.parserVersion === REPLAY_CACHE_VERSION && cached.filePath === filePath) {
          discovered.push({ filename, filePath, mtimeMs, fileSizeBytes, settledSig: cached.settledSig ?? null, isNewMetadata: false });
        } else {
          filesToParse.push({ filename, filePath, mtimeMs, fileSizeBytes });
        }
      } else {
        const metadata = host.getReplayMetadataCache(filename, mtimeMs, fileSizeBytes, filePath);
        if (metadata) {
          discovered.push({ filename, filePath, mtimeMs, fileSizeBytes, metadata, isNewMetadata: false });
        } else {
          filesToParse.push({ filename, filePath, mtimeMs, fileSizeBytes });
        }
      }
    } catch (error: unknown) {
      host.recordIngestError('vcr', filePath, error);
      skipped++;
      options.onReplayState?.({ name: filename, status: 'failed', error: error instanceof Error ? error.message : String(error) });
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- Cached metadata still needs decompression; a warm start must not monopolize the event loop.
    if (sliceUsed()) await yieldToEventLoop();
  }

  if (filesToParse.length > 0) {
    const worker = new FileIngestWorker();
    try {
      for (let i = 0; i < filesToParse.length; i++) {
        const { filename, filePath, mtimeMs, fileSizeBytes } = filesToParse[i];
        yield { processed: i, total: filesToParse.length, currentFile: filename, stage: 'Indexing replay metadata', filePercent: 0 };
        try {
          // oxlint-disable-next-line eslint/no-await-in-loop -- One worker parses one file at a time; parallel calls would only queue inside it.
          const metadata = await worker.parseReplay(filePath, options.playerName);
          host.upsertReplayMetadataCache(filename, filePath, mtimeMs, fileSizeBytes, metadata);
          host.clearIngestError('vcr', filePath);
          added++;
          discovered.push({ filename, filePath, mtimeMs, fileSizeBytes, metadata, isNewMetadata: true });
        } catch (error: unknown) {
          host.recordIngestError('vcr', filePath, error);
          skipped++;
          options.onReplayState?.({ name: filename, status: 'failed', error: error instanceof Error ? error.message : String(error) });
        }
      }
    } finally {
      await worker.close();
    }
  }

  const associated = await options.onMetadataReady?.();
  // Newest first: the replay of the session just driven is ready before older ones are retried.
  const candidates = (associated ? discovered.filter(file => associated.has(file.filename)) : discovered)
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  // Publish newly linked replays as queued immediately — before checking older cached candidates —
  // so the UI transitions directly into the loading/queued state without an intermittent ready flash.
  for (const file of candidates) {
    if (file.isNewMetadata) options.onReplayState?.({ name: file.filename, status: 'queued' });
  }
  const ingestIndex = host.getReplayDriverIngestIndex?.();
  const lookupHost: ReplayDecodeCheckHost = ingestIndex ? {
    getReplayDriverIngest: (filename, driverSlot) => ingestIndex.get(filename)?.get(driverSlot) ?? null,
    hasValidReplayTrajectoryCache: (filename, driverSlot, lapKey, mtimeMs, fileSizeBytes, filePath, expectedDriverSlot) =>
      host.hasValidReplayTrajectoryCache(filename, driverSlot, lapKey, mtimeMs, fileSizeBytes, filePath, expectedDriverSlot),
  } : host;
  const queue: Array<{ filename: string; filePath: string; mtimeMs: number; fileSizeBytes: number; metadata: ReplayMetadata; isNewMetadata: boolean }> = [];
  const newlySettled: Array<{ filename: string; settledSig: string }> = [];
  // A warm library can contain thousands of driver cache checks. The scan pump only yields when
  // this generator publishes progress, and cached replays deliberately stay out of decode totals.
  for (const file of candidates) {
    const expectedSig = replaySettledSignature(file.mtimeMs, file.fileSizeBytes, file.filePath, options.playerName);
    if (!options.retryFailed && !file.isNewMetadata && file.settledSig === expectedSig) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of cache checks is used up.
      if (sliceUsed()) await yieldToEventLoop();
      continue;
    }
    const metadata = file.metadata ?? host.getReplayMetadataCache(file.filename, file.mtimeMs, file.fileSizeBytes, file.filePath);
    if (!metadata) continue;
    const resolved = { ...file, metadata };
    if (replayNeedsDecode(lookupHost, resolved, options.retryFailed, options.playerName)) {
      queue.push(resolved);
      if (!file.isNewMetadata) options.onReplayState?.({ name: file.filename, status: 'queued' });
    } else {
      // Settled failures still report Refresh to retry, without increasing the decode count.
      const error = settledReplayError(lookupHost, file.filename, file.filePath, metadata, file.mtimeMs, file.fileSizeBytes, options.playerName);
      if (error) {
        options.onReplayState?.({ name: file.filename, status: 'failed', error,
          playable: host.hasValidReplayTrajectoryCache(file.filename, -1, -1, file.mtimeMs, file.fileSizeBytes, file.filePath) });
      } else {
        newlySettled.push({ filename: file.filename, settledSig: expectedSig });
        if (file.isNewMetadata) {
          options.onReplayState?.({ name: file.filename, status: 'ready',
            playable: host.hasValidReplayTrajectoryCache(file.filename, -1, -1, file.mtimeMs, file.fileSizeBytes, file.filePath) });
        }
      }
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of cache checks is used up.
    if (sliceUsed()) await yieldToEventLoop();
  }

  for (let index = 0; index < queue.length; index++) {
    if (options.shouldStop?.()) {
      interrupted = true;
      break;
    }
    const { filename, filePath, mtimeMs, fileSizeBytes, metadata, isNewMetadata } = queue[index];
    const playerName = effectiveReplayPlayerName(filePath, options.playerName);
    const primarySlot = resolveReplayPrimarySlot(metadata, playerName);
    const primaryPending = primarySlot !== undefined && primaryNeedsDecode(host, filename, primarySlot, mtimeMs, fileSizeBytes, filePath, options.retryFailed);
    const pendingSlots = new Set(metadata.drivers.flatMap(driver =>
      driver.carClass !== SAFETY_CAR_CLASS && typeof driver.slot === 'number' && driverNeedsDecode(host, filename, driver.slot, mtimeMs, fileSizeBytes, filePath, options.retryFailed)
        ? [driver.slot] : []));
    let retrying = false;
    options.onReplayState?.({ name: filename, status: 'processing' });
    yield { processed: index, total: queue.length, currentFile: filename, stage: 'Verifying trajectory cache', filePercent: 5 };
    try {
      let trajectoryCached = false;
      const extraction = storeReplayDriversInWorker(host, filePath, { playerName }, {
        filename, mtimeMs, fileSizeBytes, driverSlots: [...pendingSlots], includePrimary: primaryPending, primarySlot,
      });
      let filePercent = 5;
      // The generator's return value holds the stored drivers, which `for await` would drop.
      // oxlint-disable-next-line eslint/no-await-in-loop -- Replays decode one at a time: each is a large worker job that writes SQLite.
      let step = await extraction.next();
      try {
        while (!step.done) {
          if (options.shouldStop?.()) {
            interrupted = true;
            break;
          }
          const progress = step.value;
          const percent = progress.stage === 'caching'
            ? 70 + 25 * (progress.driversDone ?? 0) / Math.max(1, progress.driversTotal ?? pendingSlots.size)
            : progress.stage === 'lap_analysis' || progress.stage === 'downsampling' ? 70 : 5 + progress.percent * 0.75;
          filePercent = Math.max(filePercent, Math.min(99, Math.floor(percent)));
          yield { processed: index, total: queue.length, currentFile: filename,
            stage: progress.stageDescription, filePercent };
          // oxlint-disable-next-line eslint/no-await-in-loop -- Progress arrives in order from the one worker decoding this replay.
          step = await extraction.next();
        }
      } finally {
        // oxlint-disable-next-line eslint/no-await-in-loop -- An interrupted decode stops its worker before the next replay starts.
        if (!step.done) await extraction.return({ drivers: [], failures: [] });
      }
      if (step.done) {
        const stored = step.value;
        trajectoryCached = stored.drivers.length > 0;
        for (const failure of stored.failures) {
          retrying = true;
          const error = failure.code ? Object.assign(new Error(failure.message), { code: failure.code }) : new ReplayDecodeError(failure.message);
          recordDriverFailure(host, filename, filePath, failure.driverSlotKey, mtimeMs, fileSizeBytes, error);
          if (failure.isPrimary && failure.driverSlotKey !== -1) recordDriverFailure(host, filename, filePath, -1, mtimeMs, fileSizeBytes, error);
        }
        if (trajectoryCached && options.onReplayStored) {
          yield { processed: index, total: queue.length, currentFile: filename, stage: 'Building corner passes and road water', filePercent: 97 };
          // oxlint-disable-next-line eslint/no-await-in-loop -- Each replay's passes build on one worker after its own laps are stored.
          await options.onReplayStored(filename, metadata, filePath);
        }
        yield { processed: index, total: queue.length, currentFile: filename, stage: 'Finished replay drivers', filePercent: 100 };
      }
      if (!isNewMetadata && trajectoryCached) updated++;
    } catch (error) {
      // A later driver can crash the worker after earlier driver transactions committed.
      for (const slot of [...pendingSlots, ...(primaryPending ? [-1] : [])]) {
        const attempt = host.getReplayDriverIngest(filename, slot);
        if (attempt?.status === 'stored' && isReplayDriverSettled(attempt, mtimeMs, fileSizeBytes)) continue;
        recordDriverFailure(host, filename, filePath, slot, mtimeMs, fileSizeBytes, error);
      }
      retrying = true;
    } finally {
      processedCount = index + 1;
      const jobError = settledReplayError(host, filename, filePath, metadata, mtimeMs, fileSizeBytes, options.playerName) ?? undefined;
      if (!jobError && !interrupted && !retrying) {
        newlySettled.push({ filename, settledSig: replaySettledSignature(mtimeMs, fileSizeBytes, filePath, options.playerName) });
      }
      options.onReplayState?.({
        name: filename,
        status: jobError ? 'failed' : interrupted || retrying ? 'queued' : 'ready',
        playable: host.hasValidReplayTrajectoryCache(filename, -1, -1, mtimeMs, fileSizeBytes, filePath),
        ...(jobError ? { error: jobError } : {}),
      });
    }
    if (interrupted) break;
  }

  if (queue.length > 0) {
    yield { processed: processedCount, total: queue.length, currentFile: '' };
  }
  if (newlySettled.length > 0) host.markReplaysSettled?.(newlySettled);
  const nowIso = new Date().toISOString();
  host.setMetadata('replays_last_synced_at', nowIso);
  host.setMetadata('replays_dir', replaysDir);
  return { added, updated, skipped, total: host.getReplaysCount(), lastSyncedAt: nowIso, interrupted };
}
