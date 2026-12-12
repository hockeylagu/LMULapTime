import { parentPort, workerData } from 'node:worker_threads';
import type { JobReply } from '../core/workerThreads.js';
import { buildReplayCornerPasses, readSequenceLaps, type CornerPassInput, type SequenceLapInput } from './cornerPassBuild.js';

const port = parentPort;
if (!port) throw new Error('Corner pass worker requires a parent port');

const job = workerData as { kind: 'passes'; input: CornerPassInput } | { kind: 'sequenceLaps'; input: SequenceLapInput };
try {
  const result = job.kind === 'passes' ? buildReplayCornerPasses(job.input) : readSequenceLaps(job.input);
  port.postMessage({ type: 'result', result } satisfies JobReply<typeof result>);
} catch (error) {
  port.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) } satisfies JobReply<never>);
}
