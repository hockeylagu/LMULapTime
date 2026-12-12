import { findWorkerBootstrap, runWorkerJob } from '../core/workerThreads.js';
import type { CornerPassInput, CornerPassResult, SequenceLapInput } from './cornerPassBuild.js';
import type { SequenceLap } from '../../shared/domain/cornerSequences/sequenceMap.js';

const bootstrapPath = (): string => findWorkerBootstrap(import.meta.url, ['corners', 'cornerPassWorkerBootstrap.mjs']);

/**
 * Builds a replay's corner passes and sequence passes on a worker thread: every stored lap of every car is decoded
 * at full rate and placed on the centre line, tens of seconds of CPU on a long race.
 */
export function buildCornerPassesInWorker(input: CornerPassInput, workerPath: string | URL = bootstrapPath()): Promise<CornerPassResult> {
  return runWorkerJob(workerPath, { kind: 'passes', input }, 'Corner pass');
}

/** Reads a sequence map's laps on a worker thread (each lap decoded and placed on the centre line). */
export function readSequenceLapsInWorker(input: SequenceLapInput, workerPath: string | URL = bootstrapPath()): Promise<SequenceLap[]> {
  return runWorkerJob(workerPath, { kind: 'sequenceLaps', input }, 'Corner pass');
}
