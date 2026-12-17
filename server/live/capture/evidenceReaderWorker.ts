import { parentPort } from 'node:worker_threads';
import { isWorkerMessage } from '../../core/workerThreads.js';
import type { LiveEvidenceWorkerRequest, LiveEvidenceWorkerResult, LiveLapEvidence } from '../../../shared/types/liveEvidence.js';
import { readLiveRecording } from './readRecording.js';
import { LiveEvidenceReadError } from './readError.js';

if (!parentPort) throw new Error('Live evidence reader requires a worker port');
const port = parentPort;

function packEvidence(evidence: LiveLapEvidence): { header: Omit<LiveLapEvidence, 'points'>; packedPoints: Float64Array<ArrayBuffer> } {
  const { points, ...header } = evidence;
  const channelCount = header.channels.length;
  const stride = 3 + channelCount;
  const packedPoints = new Float64Array(points.length * stride);
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const base = i * stride;
    packedPoints[base] = pt.sampleIndex;
    packedPoints[base + 1] = pt.elapsedSeconds;
    packedPoints[base + 2] = pt.lapSeconds;
    const vals = pt.values;
    for (let c = 0; c < channelCount; c++) {
      const v = vals[c];
      packedPoints[base + 3 + c] = v === null ? Number.NaN : v;
    }
  }
  return { header, packedPoints };
}

port.on('message', (message: unknown) => {
  if (!isWorkerMessage<LiveEvidenceWorkerRequest>(message, ['read'])) return;
  const { id, request } = message;
  void readLiveRecording(request).then(
    evidence => {
      const { header, packedPoints } = packEvidence(evidence);
      port.postMessage(
        { type: 'evidence-packed', id, payload: { evidence: header, packedPoints } } satisfies LiveEvidenceWorkerResult,
        [packedPoints.buffer],
      );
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
