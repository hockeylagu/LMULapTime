import { ReadQueue } from '../../core/readQueue.js';
import { findWorkerBootstrap, runWorkerOnce } from '../../core/workerThreads.js';
import type { LiveEvidenceReadRequest, LiveEvidenceWorkerResult, LiveLapEvidence } from '../../../shared/types/liveEvidence.js';
import { LiveEvidenceReadError } from './readError.js';

/** Independent readers cannot backlog the recorder. Exiting releases native DuckDB handles on Windows. */
export class LiveEvidenceReader {
  private readonly reads = new ReadQueue(2, {
    maxWaiting: 2,
    busy: () => new LiveEvidenceReadError('busy', 'Several live evidence reads are already waiting; retry shortly'),
  });

  public read(request: LiveEvidenceReadRequest): Promise<LiveLapEvidence> {
    return this.reads.run(async () => {
      const answer = await runWorkerOnce<LiveEvidenceWorkerResult>(
        findWorkerBootstrap(import.meta.url, ['live', 'capture', 'evidenceReaderWorkerBootstrap.mjs']), request, ['evidence', 'failed'], {
          timeoutMs: 10_000,
          timeoutError: () => new LiveEvidenceReadError('busy', 'Live evidence read timed out'),
          missingError: code => new LiveEvidenceReadError('failed', `Live evidence worker exited without a result (${code})`),
        });
      if (answer.type === 'failed') throw new LiveEvidenceReadError(answer.reason, answer.error);
      return answer.evidence;
    });
  }
}
