import type { DuckDbLapSummary, DuckDbLapTelemetry } from './duckdbTypes.js';
import type { CachedNativeLap, TelemetryMetadataRecord } from '../core/dbTelemetryStore.js';
import { DuckDbReader } from './duckdbReader.js';
import { recordingState } from './telemetrySource.js';

export type NativeLapResult = FoundLap | 'incomplete' | null;

type FoundLap = { file: TelemetryMetadataRecord } & (
  | { cached: true; lap: CachedNativeLap }
  | { cached: false; lap: DuckDbLapTelemetry }
);

// LMU can count the out-lap as zero. Prefer either valid number over a duration-only
// match. Never break a tie between recording intervals by filename or iteration order.
export function selectNativeLap<T extends { lap: Pick<DuckDbLapSummary, 'lapNumber' | 'lapTimeSec'> }>(
  candidates: T[], requested: number, seconds?: number,
): T | undefined {
  const timed = seconds !== undefined && seconds > 0;
  const gap = (item: T) => timed ? Math.abs(item.lap.lapTimeSec - seconds) : 0;
  const eligible = candidates.filter(item => gap(item) <= 0.5);
  const numbered = eligible.filter(({ lap }) => lap.lapNumber === requested || lap.lapNumber === requested - 1);
  if (!numbered.length) return timed && eligible.length === 1 ? eligible[0] : undefined;
  numbered.sort((a, b) => gap(a) - gap(b) || b.lap.lapNumber - a.lap.lapNumber);
  const [best, next] = numbered;
  if (next && next.lap.lapNumber === best.lap.lapNumber && Math.abs(gap(best) - gap(next)) < 0.0005) return undefined;
  return best;
}

// The lap carrying the requested number ended more than 0.5 s short of the official time.
function hasShortLap(candidates: { lap: Pick<DuckDbLapSummary, 'lapNumber' | 'lapTimeSec'> }[], requested: number, seconds?: number): boolean {
  return seconds !== undefined && seconds > 0
    && candidates.some(({ lap }) => lap.lapNumber === requested && lap.lapTimeSec < seconds - 0.5);
}

export async function readNativeLap(
  files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec: number | undefined,
  getCached: (filename: string, lapNumber: number) => Promise<CachedNativeLap | null>,
): Promise<NativeLapResult> {
  const states = new Map(files.map(file => [file.filename, recordingState(file)]));
  const onDisk = files.filter(file => states.get(file.filename) === 'current');
  const cached: FoundLap[] = [];
  for (const file of files) {
    // A new generation linked to the same session takes precedence over its archive.
    if (states.get(file.filename) === 'changed' || (file.archivedFrom && states.get(file.archivedFrom) === 'current')) continue;
    // oxlint-disable-next-line eslint/no-await-in-loop -- Keep only one decompression active per admitted request.
    const lap = await getCached(file.filename, lapNumber);
    if (lap) cached.push({ file, lap, cached: true });
  }
  const hit = selectNativeLap(cached, lapNumber, lapTimeSec);
  if (hit) return hit;
  if (onDisk.length) return readLapFromFiles(onDisk, lapNumber, lapTimeSec);
  return hasShortLap(cached, lapNumber, lapTimeSec) ? 'incomplete' : null;
}

async function readLapFromFiles(files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<NativeLapResult> {
  const readers = new Map<string, DuckDbReader>();
  const candidates: { file: TelemetryMetadataRecord; lap: DuckDbLapSummary; reader: DuckDbReader }[] = [];
  try {
    for (const file of files) {
      if (recordingState(file) !== 'current') continue;
      const reader = new DuckDbReader(file.filePath);
      readers.set(file.filename, reader);
      try {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Open split recordings sequentially to bound DuckDB work.
        await reader.open();
        // oxlint-disable-next-line eslint/no-await-in-loop -- Compare every interval before reading any full-rate channels.
        for (const lap of await reader.getLapList()) {
          if (lap.endTs > lap.startTs) candidates.push({ file, reader, lap });
        }
      } catch (error) {
        console.warn(`[DuckDB] Failed to read ${file.filename}:`, error);
      }
    }
    const selected = selectNativeLap(candidates, lapNumber, lapTimeSec);
    if (!selected) return hasShortLap(candidates, lapNumber, lapTimeSec) ? 'incomplete' : null;
    const { file, reader } = selected;
    const lap = await reader.readLapInterval(selected.lap);
    if (!lap || recordingState(file) !== 'current') return null;
    return { file, lap, cached: false };
  } finally {
    await Promise.all([...readers].map(([filename, reader]) => reader.close()
      .catch((error: unknown) => { console.warn(`[DuckDB] Failed to close ${filename}:`, error); })));
  }
}
