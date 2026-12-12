import { Database as DatabaseType } from 'better-sqlite3';
import { recordingState, sameRecordingFile, type TelemetrySource } from '../telemetry/telemetrySource.js';
import { updateTargetedTelemetry } from './sessionRows/targeted.js';
import type { DuckDbLapTelemetry } from '../telemetry/duckdbTypes.js';
import { DuckDbFileInfo } from '../telemetry/telemetryMatcher.js';
import { decodeLapColumnsInBackground, encodeLapColumnsInBackground } from './replay/lapColumnsCodec.js';
import { toColumnarTrajectory, type ColumnarTrajectory } from './replay/replayTrajectoryCodec.js';
import { DUCKDB_TELEMETRY_CACHE_VERSION, decompressJson } from './dbCache.js';

export interface TelemetryMetadataRecord extends TelemetrySource {
  filename: string;
  archivedFrom?: string;
  matchedSessionId: string | null;
  matchedReplayFilename: string | null;
  lapsCount: number;
}

// An empty path marks an archived generation. Its original provenance stays in metadata_json.
// Use a key outside the Windows filename namespace so a new scan cannot reclaim it.
function retireRecording(db: DatabaseType, filename: string, mtimeMs: number): void {
  const cached = db.prepare('SELECT 1 FROM telemetry_lap_cache WHERE filename=? LIMIT 1').get(filename);
  const setup = db.prepare('SELECT 1 FROM telemetry_file_setups WHERE filename=? AND (setup_id IS NOT NULL OR fixed_setup=1)').get(filename);
  let archive: string | undefined;
  if (cached || setup) {
    const exists = db.prepare('SELECT 1 FROM telemetry_metadata WHERE filename=?');
    let version = 0;
    do { archive = `${filename}:archive:${mtimeMs}:${++version}`; } while (exists.get(archive));
    db.prepare("UPDATE telemetry_metadata SET filename=?, file_path='' WHERE filename=?").run(archive, filename);
    db.prepare('UPDATE telemetry_lap_cache SET filename=? WHERE filename=?').run(archive, filename);
    db.prepare('UPDATE telemetry_file_setups SET filename=? WHERE filename=?').run(archive, filename);
    db.prepare('UPDATE telemetry_file_free_settings SET filename=? WHERE filename=?').run(archive, filename);
  } else {
    db.prepare('DELETE FROM telemetry_file_setups WHERE filename=?').run(filename);
    db.prepare('DELETE FROM telemetry_metadata WHERE filename=?').run(filename);
  }
  const sessions = db.prepare<[string], { id: string }>('SELECT id FROM sessions WHERE duckdb_filename=?').all(filename);
  for (const { id } of sessions) updateTargetedTelemetry(db, id, cached ? archive : undefined);
}

export function upsertTelemetryMetadata(
  db: DatabaseType,
  info: DuckDbFileInfo,
  matchedSessionId?: string,
  matchedReplayFilename?: string
): boolean {
  // The catalog upserts every file on each refresh: rewriting an identical row cost ~1 ms each.
  // A session or replay can own several files (see telemetry/telemetryLinks).
  const metadataJson = JSON.stringify(info);
  const existing = db.prepare('SELECT metadata_json, matched_session_id, matched_replay_filename FROM telemetry_metadata WHERE filename = ?')
    .get(info.filename) as { metadata_json: string; matched_session_id: string | null; matched_replay_filename: string | null } | undefined;
  if (existing && existing.metadata_json === metadataJson
    && (!matchedSessionId || existing.matched_session_id === matchedSessionId)
    && (!matchedReplayFilename || existing.matched_replay_filename === matchedReplayFilename)) {
    return false;
  }

  const upsert = db.prepare(`
    INSERT INTO telemetry_metadata (
      filename, file_path, file_mtime_ms, file_size_bytes, track_name, session_type,
      session_timestamp, laps_count, metadata_json, matched_session_id,
      matched_replay_filename, updated_at
    ) VALUES (
      @filename, @filePath, @mtimeMs, @fileSizeBytes, @trackName, @sessionType,
      @sessionTimestamp, @lapsCount, @metadataJson, @matchedSessionId,
      @matchedReplayFilename, @updatedAt
    )
    ON CONFLICT(filename) DO UPDATE SET
      file_path = excluded.file_path,
      file_mtime_ms = excluded.file_mtime_ms,
      file_size_bytes = excluded.file_size_bytes,
      track_name = excluded.track_name,
      session_type = excluded.session_type,
      session_timestamp = excluded.session_timestamp,
      laps_count = excluded.laps_count,
      metadata_json = excluded.metadata_json,
      matched_session_id = COALESCE(excluded.matched_session_id, telemetry_metadata.matched_session_id),
      matched_replay_filename = COALESCE(excluded.matched_replay_filename, telemetry_metadata.matched_replay_filename),
      updated_at = excluded.updated_at
  `);

  const values = {
    filename: info.filename,
    filePath: info.filePath,
    mtimeMs: info.mtimeMs,
    fileSizeBytes: info.fileSizeBytes,
    trackName: info.trackName,
    sessionType: info.sessionType,
    sessionTimestamp: info.timestampStr,
    lapsCount: info.lapsCount || 0,
    metadataJson,
    matchedSessionId: matchedSessionId || null,
    matchedReplayFilename: matchedReplayFilename || null,
    updatedAt: Date.now(),
  };
  const previous = existing && JSON.parse(existing.metadata_json) as DuckDbFileInfo;
  if (previous && !sameRecordingFile(previous, info)) {
    db.transaction(() => {
      retireRecording(db, info.filename, previous.mtimeMs);
      upsert.run(values);
    })();
  } else upsert.run(values);

  return true;
}

export function getTelemetryFiles(db: DatabaseType): DuckDbFileInfo[] {
  const rows = db.prepare("SELECT metadata_json FROM telemetry_metadata WHERE file_path<>''").all() as { metadata_json: string }[];
  return rows.map((r) => JSON.parse(r.metadata_json) as DuckDbFileInfo);
}

export function getTelemetryFilesCount(db: DatabaseType): number {
  return (db.prepare("SELECT count(*) count FROM telemetry_metadata WHERE file_path<>''").get() as { count: number }).count;
}

export function getTelemetryMetadata(db: DatabaseType, sessionId?: string): TelemetryMetadataRecord[] {
  const rows = db.prepare(
    `SELECT filename, file_path, file_mtime_ms, file_size_bytes, matched_session_id, matched_replay_filename, laps_count,
      CASE WHEN file_path='' THEN json_extract(metadata_json, '$.filename') END AS archived_from FROM telemetry_metadata${sessionId === undefined ? '' : ' WHERE matched_session_id=?'}`
  ).all(...(sessionId === undefined ? [] : [sessionId])) as Array<{
    filename: string;
    file_path: string;
    archived_from: string | null;
    file_mtime_ms: number;
    file_size_bytes: number;
    matched_session_id: string | null;
    matched_replay_filename: string | null;
    laps_count: number;
  }>;
  return rows.map((r) => ({
    filename: r.filename,
    filePath: r.file_path,
    archivedFrom: r.archived_from ?? undefined,
    mtimeMs: r.file_mtime_ms,
    fileSizeBytes: r.file_size_bytes,
    matchedSessionId: r.matched_session_id,
    matchedReplayFilename: r.matched_replay_filename,
    lapsCount: r.laps_count,
  }));
}

// Keep current rows columnar until a consumer needs its own writable samples.
export type CachedNativeLap = ColumnarTrajectory<DuckDbLapTelemetry> | DuckDbLapTelemetry;

export async function getTelemetryLapCache(db: DatabaseType, filename: string, lapNumber: number): Promise<CachedNativeLap | null> {
  const row = db.prepare(
    'SELECT telemetry_br, cache_version FROM telemetry_lap_cache WHERE filename = ? AND lap_number = ?'
  ).get(filename, lapNumber) as { telemetry_br: Buffer; cache_version: string } | undefined;
  // Remove this read-only bridge after the offline rewrite, including archived laps.
  if (row?.cache_version === 'v13') return decompressJson(row.telemetry_br) as DuckDbLapTelemetry;
  if (row?.cache_version !== DUCKDB_TELEMETRY_CACHE_VERSION) return null;
  return decodeLapColumnsInBackground<ColumnarTrajectory<DuckDbLapTelemetry>>(row.telemetry_br);
}

export async function upsertTelemetryLapCache(db: DatabaseType, filename: string, lapNumber: number, lapData: DuckDbLapTelemetry, source?: TelemetryMetadataRecord): Promise<void> {
  const packed = await encodeLapColumnsInBackground(toColumnarTrajectory({ ...lapData, signConvention: 'iso8855' }));
  // Compression yielded to scans, source replacement and link resets. Recheck immediately before publication.
  if (source && (recordingState(source) !== 'current' || !db.prepare(`SELECT 1 FROM telemetry_metadata
      WHERE filename=? AND file_path=? AND file_mtime_ms=? AND file_size_bytes=? AND matched_session_id IS ?`)
    .get(filename, source.filePath, source.mtimeMs, source.fileSizeBytes, source.matchedSessionId))) {
    throw new Error('Telemetry recording changed during lap read');
  }
  db.prepare(`
    INSERT INTO telemetry_lap_cache (filename, lap_number, points_count, telemetry_br, cache_version, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(filename, lap_number) DO UPDATE SET
      points_count = excluded.points_count,
      telemetry_br = excluded.telemetry_br,
      cache_version = excluded.cache_version,
      updated_at = excluded.updated_at
  `).run(filename, lapNumber, lapData.pointsCount, packed, DUCKDB_TELEMETRY_CACHE_VERSION, Date.now());
}

/** A match decided for one telemetry file (see telemetry/telemetryLinks). */
export interface TelemetryLink {
  filename: string;
  sessionId: string | null;
  replayName: string | null;
}

/**
 * Stores decided matches. A match already stored is never replaced: each file, session and replay
 * is decided once.
 */
export function linkTelemetryFiles(db: DatabaseType, links: readonly TelemetryLink[], files: readonly DuckDbFileInfo[]): number {
  const sources = new Map(files.map(file => [file.filename, file]));
  const update = db.prepare(`
    UPDATE telemetry_metadata SET
      matched_session_id = COALESCE(matched_session_id, ?),
      matched_replay_filename = COALESCE(matched_replay_filename, ?)
    WHERE filename = ? AND file_path=? AND file_mtime_ms=? AND file_size_bytes=?
  `);
  let changed = 0;
  db.transaction(() => {
    for (const link of links) {
      const file = sources.get(link.filename);
      if (file) changed += update.run(link.sessionId, link.replayName, link.filename, file.filePath, file.mtimeMs, file.fileSizeBytes).changes;
    }
  })();
  return changed;
}

export function clearTelemetryLinks(db: DatabaseType): void {
  // Missing originals with retained evidence cannot be verified against a new rule.
  const retained = new Set(db.prepare<[], { filename: string }>(`SELECT filename FROM telemetry_lap_cache
    UNION SELECT filename FROM telemetry_file_setups WHERE setup_id IS NOT NULL OR fixed_setup=1`).all().map(row => row.filename));
  const clear = db.prepare('UPDATE telemetry_metadata SET matched_session_id=NULL, matched_replay_filename=NULL WHERE filename=?');
  for (const row of getTelemetryMetadata(db)) {
    if (row.archivedFrom || (retained.has(row.filename) && recordingState(row) !== 'current')) continue;
    clear.run(row.filename);
  }
  clearSessionTelemetryAttachments(db);
}

/** Session attachments are derived from ownership and must be invalidated with it. */
function clearSessionTelemetryAttachments(db: DatabaseType): void {
  db.prepare(`UPDATE sessions SET duckdb_filename=NULL WHERE duckdb_filename IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM telemetry_metadata t WHERE t.filename=sessions.duckdb_filename AND t.matched_session_id=sessions.id)`).run();
}

/** The telemetry files with at least one lap cached, at any version. */
export function getTelemetryLapCacheFilenames(db: DatabaseType, sessionId?: string): Set<string> {
  const rows = db.prepare(sessionId === undefined ? 'SELECT DISTINCT filename FROM telemetry_lap_cache' :
    'SELECT DISTINCT l.filename FROM telemetry_metadata t JOIN telemetry_lap_cache l ON l.filename=t.filename WHERE t.matched_session_id=?')
    .all(...(sessionId === undefined ? [] : [sessionId])) as Array<{ filename: string }>;
  return new Set(rows.map(row => row.filename));
}

/**
 * Trims the lap cache by age, then by size, oldest first. Only laps of files still on disk are
 * trimmed, since they can be read again: a lap of a deleted file is the only copy left.
 */
export function pruneTelemetryLapCache(
  db: DatabaseType,
  onDiskFilenames: ReadonlySet<string>,
  maxAgeMs = 30 * 24 * 60 * 60 * 1000,
  maxBytes = 512 * 1024 * 1024
): void {
  const cutoff = Date.now() - maxAgeMs;
  const rows = db.prepare(
    'SELECT filename, lap_number, LENGTH(telemetry_br) AS bytes, updated_at FROM telemetry_lap_cache ORDER BY updated_at ASC'
  ).all() as Array<{ filename: string; lap_number: number; bytes: number; updated_at: number }>;
  let currentBytes = rows.reduce((sum, row) => sum + (onDiskFilenames.has(row.filename) ? row.bytes : 0), 0);
  const deleteLap = db.prepare('DELETE FROM telemetry_lap_cache WHERE filename = ? AND lap_number = ?');
  db.transaction(() => {
    for (const row of rows) {
      if (!onDiskFilenames.has(row.filename)) continue;
      if (row.updated_at >= cutoff && currentBytes <= maxBytes) break;
      deleteLap.run(row.filename, row.lap_number);
      currentBytes -= row.bytes;
    }
  })();
}

export function clearTelemetryCache(db: DatabaseType): void {
  db.transaction(() => {
    db.exec('DELETE FROM telemetry_metadata; DELETE FROM telemetry_lap_cache;');
    clearSessionTelemetryAttachments(db);
  })();
}
