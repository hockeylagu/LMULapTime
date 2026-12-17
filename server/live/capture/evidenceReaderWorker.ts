import { parentPort } from 'node:worker_threads';
import { isWorkerMessage } from '../../core/workerThreads.js';
import type { LiveEvidenceWorkerRequest, LiveEvidenceWorkerResult } from '../../../shared/types/liveEvidence.js';
import { readLiveRecording } from './readRecording.js';
import { LiveEvidenceReadError } from './readError.js';

if (!parentPort) throw new Error('Live evidence reader requires a worker port');
const port = parentPort;

port.on('message', (message: unknown) => {
  if (!isWorkerMessage<LiveEvidenceWorkerRequest>(message, ['read'])) return;
  const { id, request } = message;
  void readLiveRecording(request).then(
    evidence => {
      port.postMessage({ type: 'evidence', id, evidence } satisfies LiveEvidenceWorkerResult);
    },
    (error: unknown) => {
      port.postMessage({
        type: 'failed',
        id,
        reason: error instanceof LiveEvidenceReadError ? error.reason : 'failed',
        error: error instanceof Error ? error.message : String(error),
      } satisfies LiveEvidenceWorkerResult);
    },
  );
});
