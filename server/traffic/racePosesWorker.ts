import { parentPort, workerData } from 'node:worker_threads';
import type { JobReply } from '../core/workerThreads.js';
import type { KeyedLapPoses, RacePosesWorkerData } from './racePosesWorkerClient.js';
import { decodePoseRuns } from './poseRuns.js';
import { resampleLapPoses } from './racePoses.js';

const port = parentPort;
if (!port) throw new Error('Race poses worker requires a parent port');

const input = workerData as RacePosesWorkerData;
try {
  const poses = input.laps.map(lap => ({ key: lap.key, ...(lap.compact ? decodePoseRuns(lap.blob) : resampleLapPoses(lap.blob, input.hz)) }));
  port.postMessage({ type: 'result', result: poses } satisfies JobReply<KeyedLapPoses[]>, poses.map(pose => pose.data.buffer as ArrayBuffer));
} catch (error) {
  port.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) } satisfies JobReply<never>);
}
