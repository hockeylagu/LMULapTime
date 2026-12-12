import type { DuckDbLapTelemetry } from '../telemetry/duckdbTypes.js';
import { ReplayMetadata, ReplayTrajectoryData } from '../../shared/types/index.js';
import type { ReplaySessionContext } from './replayServiceTypes.js';
import { SessionDatabase, TelemetryMetadataRecord } from '../core/db.js';
import { DuckDbReader } from '../telemetry/duckdbReader.js';
import { TelemetryLinks } from '../telemetry/telemetryLinks.js';
import { fuseDuckDbWithVcrTrajectory } from '../telemetry/telemetryFusion.js';
import fs from 'node:fs';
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

interface FoundLap {
  file: TelemetryMetadataRecord;
  lap: DuckDbLapTelemetry;
}

export class ReplayTelemetryService {
  private readonly pendingLaps = new Map<string, Promise<FoundLap | null>>();

  private activeReads = 0;
  private readonly waiting: Array<() => void> = [];

  public constructor(private readonly sessionDb: SessionDatabase) {}

  /** Admit one comparison pair at a time, before fetching blobs or opening source files. */
  private async loadLap(files: TelemetryMetadataRecord[], onDisk: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<FoundLap | null> {
    if (this.activeReads < 2) this.activeReads++;
    else await new Promise<void>(resolve => this.waiting.push(resolve));
    try {
      for (const file of files) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Stop at the first cached lap in recording order.
        const lap = await this.sessionDb.getTelemetryLapCache(file.filename, lapNumber);
        if (lap) return { file, lap };
      }
      return onDisk.length ? await this.readLapFromFiles(onDisk, lapNumber, lapTimeSec) : null;
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.activeReads--;
    }
  }

  /**
   * Reads the lap from the session's files. LMU numbers laps across all of a session's files, so the
   * file holding a lap with this number and lap time wins; failing that, the first file with a lap of
   * this time (the single-file rule of DuckDbReader.getLapTelemetry). DuckDB counts the out-lap as
   * lap 0, one below the replay's numbering, so either number is accepted.
   */
  private readLap(sessionId: string, files: TelemetryMetadataRecord[], onDisk: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<FoundLap | null> {
    let key: string;
    try {
      key = JSON.stringify([sessionId, lapNumber, lapTimeSec, DUCKDB_TELEMETRY_CACHE_VERSION,
        files.map(file => file.filename), onDisk.map(file => {
          const stat = fs.statSync(file.filePath);
          return [file.filename, file.filePath, stat.mtimeMs, stat.size];
        })]);
    } catch {
      // Let the ordinary read path report disappearing/unreadable files and try the next file.
      return this.loadLap(files, onDisk, lapNumber, lapTimeSec);
    }
    const pending = this.pendingLaps.get(key);
    if (pending) return pending;
    const read = this.loadLap(files, onDisk, lapNumber, lapTimeSec)
      .finally(() => this.pendingLaps.delete(key));
    this.pendingLaps.set(key, read);
    return read;
  }

  private async readLapFromFiles(files: TelemetryMetadataRecord[], lapNumber: number, lapTimeSec?: number): Promise<FoundLap | null> {
    // A file that fails to open is reported once, not once per pass.
    const failed = new Set<string>();
    const readers = new Map<string, DuckDbReader>();
    const gap = (lap: { lapTimeSec: number }) => (lapTimeSec ? Math.abs(lap.lapTimeSec - lapTimeSec) : 0);
    try {
      const exact = await this.firstLap(files, failed, readers, async reader => {
        const laps = await reader.getLapList();
        // The closer lap time wins when both numbers qualify (two laps within 0.5 s of each other).
        const numbered = laps
          .filter(lap => (lap.lapNumber === lapNumber || lap.lapNumber === lapNumber - 1) && gap(lap) <= 0.5)
          .sort((left, right) => gap(left) - gap(right) || right.lapNumber - left.lapNumber)[0];
        return numbered ? reader.getLapTelemetry(numbered.lapNumber) : null;
      });
      const found = exact ?? await this.firstLap(files, failed, readers, reader => reader.getLapTelemetry(lapNumber, lapTimeSec));
      if (found) await this.sessionDb.upsertTelemetryLapCache(found.file.filename, lapNumber, found.lap);
      return found;
    } finally {
      await Promise.all([...readers].map(([filename, reader]) => reader.close()
        .catch((error: unknown) => { console.warn(`[DuckDB] Failed to close ${filename}:`, error); })));
    }
  }

  private async firstLap(
    files: TelemetryMetadataRecord[],
    failed: Set<string>,
    readers: Map<string, DuckDbReader>,
    read: (reader: DuckDbReader) => Promise<DuckDbLapTelemetry | null>
  ): Promise<FoundLap | null> {
    for (const file of files) {
      if (failed.has(file.filename)) continue;
      let reader = readers.get(file.filename);
      try {
        if (!reader) {
          reader = new DuckDbReader(file.filePath);
          readers.set(file.filename, reader);
          // oxlint-disable-next-line eslint/no-await-in-loop -- Stops at the first file that has the lap; later files are never opened.
          await reader.open();
        }
        // oxlint-disable-next-line eslint/no-await-in-loop -- Stops at the first file that has the lap; later files are never opened.
        const lap = await read(reader);
        if (lap) return { file, lap };
      } catch (error) {
        failed.add(file.filename);
        console.warn(`[DuckDB] Failed to read ${file.filename}:`, error);
      }
    }
    return null;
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
        const targetLapTimeSec = trajectory.laps?.find(lap => lap.lapNumber === chosenLapNumber)?.lapTimeSec;

        const onDisk = files.filter(file => links.isOnDisk(file.filename));
        const found = await this.readLap(session.id, files, onDisk, chosenLapNumber, targetLapTimeSec);
        if (!found && onDisk.length === 0) {
          duckdbUnavailableReason = 'The DuckDB file of this session was deleted before this lap was read; using Native VCR data.';
        }
        const duckLap = found?.lap ?? null;
        const matchedDuck = found?.file;
        if (matchedDuck) trajectory.duckdbFilename = matchedDuck.filename;

        if (duckLap && matchedDuck) {
          trajectory.duckdbRawPointsCount = duckLap.pointsCount;
          trajectory.duckdbRawSampleRateHz = duckLap.sampleRateHz;

          const expectedLapTimeSec =
            targetLapTimeSec ||
            input.fullTrajectory.laps?.find(lap => lap.lapNumber === chosenLapNumber)?.lapTimeSec;

          if (!expectedLapTimeSec || expectedLapTimeSec <= 0 || duckLap.lapTimeSec >= expectedLapTimeSec - 0.5) {
            const fusedTrajectory = fuseDuckDbWithVcrTrajectory(duckLap, input.fullTrajectory, matchedDuck.filename);
            // Full resolution: the caller projects and cuts the lap before downsampling it.
            trajectory = fusedTrajectory;
            trajectory.duckdbRawPointsCount = duckLap.pointsCount;
            trajectory.duckdbRawSampleRateHz = duckLap.sampleRateHz;
            fused = true;
          } else {
            duckdbUnavailableReason = 'DuckDB telemetry is incomplete for this lap; using Native VCR data.';
          }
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
