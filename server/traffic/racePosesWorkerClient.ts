import { findWorkerBootstrap, runWorkerJob } from '../core/workerThreads.js';
import type { LapPoses } from './racePoses.js';

export type KeyedLapPoses = LapPoses & { key: string };

export interface RacePosesWorkerData {
  laps: Array<{ key: string; blob: Uint8Array; compact?: boolean }>;
  hz: number;
}

const bootstrapPath = (): string => findWorkerBootstrap(import.meta.url, ['traffic', 'racePosesWorkerBootstrap.mjs']);

/**
 * Resamples stored laps for the race replay on a worker thread: decoding a window's laps (about 70
 * at Le Mans) takes around a second of CPU, which must not block the server.
 */
export function resampleLapsInWorker(
  laps: RacePosesWorkerData['laps'],
  hz: number,
  workerPath: string | URL = bootstrapPath()
): Promise<KeyedLapPoses[]> {
  return runWorkerJob(workerPath, { laps, hz }, 'Race poses');
}
