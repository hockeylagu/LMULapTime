import { Worker } from 'node:worker_threads';
import { ReadQueue } from '../../core/readQueue.js';
import { findWorkerBootstrap, isWorkerMessage } from '../../core/workerThreads.js';
import type {
  LiveEvidencePoint,
  LiveEvidenceReadRequest,
  LiveEvidenceWorkerRequest,
  LiveEvidenceWorkerResult,
  LiveLapEvidence,
  PackedLiveEvidencePayload,
} from '../../../shared/types/liveEvidence.js';
import { LiveEvidenceReadError } from './readError.js';

const READ_TIMEOUT_MS = 10_000;
const IDLE_WORKER_TTL_MS = 60_000;

function unpackEvidence(payload: PackedLiveEvidencePayload): LiveLapEvidence {
  const { evidence, packedPoints } = payload;
  const channelCount = evidence.channels.length;
  const stride = 3 + channelCount;
  const count = stride > 0 ? packedPoints.length / stride : 0;
  const points = new Array<LiveEvidencePoint>(count);
  for (let i = 0; i < count; i++) {
    const base = i * stride;
    const values = new Array<number | null>(channelCount);
    for (let c = 0; c < channelCount; c++) {
      const v = packedPoints[base + 3 + c];
      values[c] = Number.isNaN(v) ? null : v;
    }
    points[i] = {
      sampleIndex: packedPoints[base],
      elapsedSeconds: packedPoints[base + 1],
      lapSeconds: packedPoints[base + 2],
      values,
    };
  }
  return { ...evidence, points };
}

interface PooledWorker {
  worker: Worker;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Independent readers cannot backlog the recorder. Workers stay warm to amortize DuckDB native
 * initialization while `readLiveRecording` closes the DuckDB instance/connection after every read
 * (releasing Windows file locks immediately).
 */
export class LiveEvidenceReader {
  private readonly reads = new ReadQueue(2, {
    maxWaiting: 2,
    busy: () => new LiveEvidenceReadError('busy', 'Several live evidence reads are already waiting; retry shortly'),
  });
  private readonly idleWorkers: PooledWorker[] = [];
  private readonly activeWorkers = new Set<PooledWorker>();
  private nextRequestId = 1;
  private bootstrapPath: string | null = null;
  private closed = false;

  public constructor(
    private readonly execute?: (request: LiveEvidenceReadRequest) => Promise<LiveEvidenceWorkerResult>,
  ) {}

  public read(request: LiveEvidenceReadRequest): Promise<LiveLapEvidence> {
    return this.reads.run(async () => {
      const answer = this.execute ? await this.execute(request) : await this.runInPooledWorker(request);
      if (answer.type === 'failed') throw new LiveEvidenceReadError(answer.reason, answer.error);
      return answer.type === 'evidence-packed' ? unpackEvidence(answer.payload) : answer.evidence;
    });
  }

  public async close(): Promise<void> {
    this.closed = true;
    const toTerminate = [...this.idleWorkers.splice(0), ...this.activeWorkers];
    this.activeWorkers.clear();
    await Promise.all(toTerminate.map(entry => {
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
      return entry.worker.terminate();
    }));
  }

  private acquireWorker(): PooledWorker {
    const existing = this.idleWorkers.pop();
    if (existing) {
      if (existing.idleTimer) {
        clearTimeout(existing.idleTimer);
        existing.idleTimer = null;
      }
      existing.worker.ref();
      this.activeWorkers.add(existing);
      return existing;
    }
    this.bootstrapPath ??= findWorkerBootstrap(import.meta.url, ['live', 'capture', 'evidenceReaderWorkerBootstrap.mjs']);
    const entry: PooledWorker = { worker: new Worker(this.bootstrapPath), idleTimer: null };
    this.activeWorkers.add(entry);
    return entry;
  }

  private releaseWorker(entry: PooledWorker, healthy: boolean): void {
    this.activeWorkers.delete(entry);
    if (!healthy || this.closed) {
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
      void entry.worker.terminate();
      return;
    }
    entry.worker.unref();
    entry.idleTimer = setTimeout(() => {
      const idx = this.idleWorkers.indexOf(entry);
      if (idx !== -1) this.idleWorkers.splice(idx, 1);
      entry.idleTimer = null;
      void entry.worker.terminate();
    }, IDLE_WORKER_TTL_MS);
    entry.idleTimer.unref();
    this.idleWorkers.push(entry);
  }

  private runInPooledWorker(request: LiveEvidenceReadRequest): Promise<LiveEvidenceWorkerResult> {
    const entry = this.acquireWorker();
    const { worker } = entry;
    const id = this.nextRequestId++;

    return new Promise<LiveEvidenceWorkerResult>((resolve, reject) => {
      let settled = false;
      const cleanup = (healthy: boolean) => {
        clearTimeout(timer);
        worker.off('message', onMessage);
        worker.off('error', onError);
        worker.off('exit', onExit);
        this.releaseWorker(entry, healthy);
      };
      const finish = (healthy: boolean, outcome: () => void) => {
        if (settled) return;
        settled = true;
        cleanup(healthy);
        outcome();
      };
      const onMessage = (message: unknown) => {
        if (!isWorkerMessage<LiveEvidenceWorkerResult>(message, ['evidence', 'evidence-packed', 'failed'])) return;
        if (message.id !== undefined && message.id !== id) return;
        finish(true, () => resolve(message));
      };
      const onError = (error: Error) => {
        finish(false, () => reject(new LiveEvidenceReadError('failed', error.message)));
      };
      const onExit = (code: number) => {
        finish(false, () => reject(new LiveEvidenceReadError('failed', `Live evidence worker exited without a result (${code})`)));
      };
      const timer = setTimeout(() => {
        finish(false, () => reject(new LiveEvidenceReadError('busy', 'Live evidence read timed out')));
      }, READ_TIMEOUT_MS);
      timer.unref();

      worker.on('message', onMessage);
      worker.on('error', onError);
      worker.on('exit', onExit);
      worker.postMessage({ type: 'read', id, request } satisfies LiveEvidenceWorkerRequest);
    });
  }
}
