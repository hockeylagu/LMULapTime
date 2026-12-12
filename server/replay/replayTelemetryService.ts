import { ReplayMetadata, ReplayTrajectoryData } from '../../shared/types/index.js';
import type { ReplaySessionContext } from './replayServiceTypes.js';
import { SessionDatabase, TelemetryMetadataRecord } from '../core/db.js';
import { readNativeLap, type NativeLapResult } from '../telemetry/nativeLap.js';
import { TelemetryLinks } from '../telemetry/telemetryLinks.js';
import { fuseDuckDbWithVcrTrajectory } from '../telemetry/telemetryFusion.js';
import { sameRecordingFile } from '../telemetry/telemetrySource.js';
import { DUCKDB_TELEMETRY_CACHE_VERSION } from '../core/dbCache.js';

export interface TelemetryEnrichmentInput {
  sessionId?: string;
  isPlayer: boolean;
  allowDuckDb: boolean;
  metadata?: ReplayMetadata;
  matchedSession?: Pick<ReplaySessionContext, 'id'>;
  fullTrajectory: ReplayTrajectoryData;
  currentTrajectory: ReplayTrajectoryData;
  lapNumber?: number;
}

export interface TelemetryEnrichmentResult {
  trajectory: ReplayTrajectoryData;
  duckdbUnavailableReason?: string;
  fused: boolean;
}

export class ReplayTelemetryService {
  private readonly pendingLaps = new Map<string, Promise<NativeLapResult>>();

  private activeReads = 0;
  private readonly waiting: Array<() => void> = [];

  public constructor(private readonly sessionDb: SessionDatabase) {}

  /** Admit one comparison pair at a time, before fetching blobs or opening source files. */
  private async loadLap(files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<NativeLapResult> {
    if (this.activeReads < 2) this.activeReads++;
    else await new Promise<void>(resolve => this.waiting.push(resolve));
    try {
      const found = await readNativeLap(files, lapNumber, lapTimeSec, (name, number) => this.sessionDb.getTelemetryLapCache(name, number));
      if (found && found !== 'incomplete' && !found.cached) await this.sessionDb.upsertTelemetryLapCache(found.file.filename, lapNumber, found.lap, found.file);
      return found;
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.activeReads--;
    }
  }

  private readLap(sessionId: string, files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<NativeLapResult> {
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

  public async enrichWithTelemetry(input: TelemetryEnrichmentInput): Promise<TelemetryEnrichmentResult> {
    let trajectory = input.currentTrajectory;
    let duckdbUnavailableReason: string | undefined;
    let fused = false;

    if (!input.isPlayer || !input.allowDuckDb || !input.metadata || !input.matchedSession ||
      (input.sessionId !== undefined && input.matchedSession?.id !== input.sessionId)) {
      return { trajectory, fused };
    }

    try {
      // DuckDB ownership is session scoped; replay-owned/unmatched files never serve a session request.
      const links = TelemetryLinks.load(this.sessionDb, input.matchedSession?.id);
      const session = input.matchedSession;
      const files = session
        ? links.filesForSession(session).map(filename => links.row(filename))
          .filter((row): row is TelemetryMetadataRecord => Boolean(row))
        : [];

      if (files.length > 0) {
        trajectory.duckdbFilename = links.forSession(session);

        const chosenLapNumber = trajectory.currentLap || input.lapNumber || 1;
        const targetLapTimeSec = trajectory.laps?.find(lap => lap.lapNumber === chosenLapNumber)?.lapTimeSec
          ?? input.fullTrajectory.laps?.find(lap => lap.lapNumber === chosenLapNumber)?.lapTimeSec;

        const found = await this.readLap(session.id, files, chosenLapNumber, targetLapTimeSec);
        if (found === 'incomplete') {
          duckdbUnavailableReason = 'DuckDB telemetry is incomplete for this lap; using Native VCR data.';
        } else if (found) {
          // Project and cut the full-resolution lap before downsampling.
          trajectory = fuseDuckDbWithVcrTrajectory(found.lap, input.fullTrajectory, found.file.filename);
          trajectory.duckdbRawPointsCount = found.lap.pointsCount;
          trajectory.duckdbRawSampleRateHz = found.lap.sampleRateHz;
          fused = true;
        } else if (!files.some(file => links.isOnDisk(file.filename))) {
          duckdbUnavailableReason = 'The DuckDB file of this session was deleted before this lap was read; using Native VCR data.';
        }
      }
    } catch (error) {
      console.warn(`[DuckDB] Error fusing DuckDB telemetry for session ${input.matchedSession?.id}:`, error);
    }

    if (duckdbUnavailableReason) {
      trajectory.duckdbAvailable = false;
      trajectory.duckdbUnavailableReason = duckdbUnavailableReason;
    }

    return { trajectory, duckdbUnavailableReason, fused };
  }
}
