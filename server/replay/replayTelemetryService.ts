import { ReadQueue } from '../core/readQueue.js';
import type { ReplayTrajectoryData } from '../../shared/types/index.js';
import { SessionDatabase, TelemetryMetadataRecord } from '../core/db.js';
import { readNativeLap, type NativeLapResult } from '../telemetry/nativeLap.js';
import { fuseDuckDbWithVcrTrajectory } from '../telemetry/telemetryFusion.js';
import { recordingState, sameRecordingFile } from '../telemetry/telemetrySource.js';
import { DUCKDB_TELEMETRY_CACHE_VERSION } from '../core/dbCache.js';

export interface TelemetryEnrichmentResult {
  trajectory: ReplayTrajectoryData;
  duckdbUnavailableReason?: string;
  fused: boolean;
}

/** The session's DuckDB files and which of them the session is shown with (TelemetryLinks). */
export interface SessionDuckDbFiles {
  files: TelemetryMetadataRecord[];
  filename?: string;
}

/**
 * The replay lap with its DuckDB lap fused in when one was read, else the replay lap with the reason it has none. The
 * lap is projected and cut at full resolution afterwards, so it is fused before any downsampling.
 */
export function fuseNativeLap(fullTrajectory: ReplayTrajectoryData, found: NativeLapResult, duckdb: SessionDuckDbFiles): TelemetryEnrichmentResult {
  let trajectory: ReplayTrajectoryData = { ...fullTrajectory, source: 'vcr' };
  if (!duckdb.files.length) return { trajectory, fused: false };
  trajectory.duckdbFilename = duckdb.filename;
  let duckdbUnavailableReason: string | undefined;
  if (found === 'incomplete') {
    duckdbUnavailableReason = 'DuckDB telemetry is incomplete for this lap; using Native VCR data.';
  } else if (found) {
    trajectory = fuseDuckDbWithVcrTrajectory(found.lap, fullTrajectory, found.file.filename);
    trajectory.duckdbRawPointsCount = found.lap.pointsCount;
    trajectory.duckdbRawSampleRateHz = found.lap.sampleRateHz;
    return { trajectory, fused: true };
  } else if (!duckdb.files.some(file => recordingState(file) === 'current')) {
    duckdbUnavailableReason = 'The DuckDB file of this session was deleted before this lap was read; using Native VCR data.';
  }
  if (duckdbUnavailableReason) {
    trajectory.duckdbAvailable = false;
    trajectory.duckdbUnavailableReason = duckdbUnavailableReason;
  }
  return { trajectory, duckdbUnavailableReason, fused: false };
}

export class ReplayTelemetryService {
  private readonly pendingLaps = new Map<string, Promise<NativeLapResult>>();

  // Admit one comparison pair at a time, before fetching blobs or opening source files.
  private readonly reads = new ReadQueue(2);

  public constructor(private readonly sessionDb: SessionDatabase) {}

  private loadLap(files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<NativeLapResult> {
    return this.reads.run(async () => {
      const found = await readNativeLap(files, lapNumber, lapTimeSec, (name, number) => this.sessionDb.getTelemetryLapCache(name, number));
      if (found && found !== 'incomplete' && !found.cached) await this.sessionDb.upsertTelemetryLapCache(found.file.filename, lapNumber, found.lap, found.file);
      return found;
    });
  }

  /**
   * A session lap from its DuckDB files (only the session's own: replay-owned and unmatched files never serve a session
   * lap), shared with an identical read in flight. Null when the files no longer hold it.
   */
  public readLap(sessionId: string, files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<NativeLapResult> {
    const revision = this.sessionDb.getTelemetryMetadataRevision();
    const key = JSON.stringify([sessionId, lapNumber, lapTimeSec, DUCKDB_TELEMETRY_CACHE_VERSION, revision,
      files.map(file => file.filename)]);
    const pending = this.pendingLaps.get(key);
    if (pending) return pending;
    const read = this.loadLap(files, lapNumber, lapTimeSec)
      .then(found => {
        if (!found || found === 'incomplete' || revision === this.sessionDb.getTelemetryMetadataRevision()) return found;
        const current = this.sessionDb.getTelemetryMetadata(sessionId).find(row => row.filename === found.file.filename);
        return current && sameRecordingFile(current, found.file) ? found : null;
      })
      .finally(() => this.pendingLaps.delete(key));
    this.pendingLaps.set(key, read);
    return read;
  }
}
