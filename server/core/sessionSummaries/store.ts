import type { Database as DatabaseType } from 'better-sqlite3';
import type { DetailedSession } from '../../../shared/types/index.js';
import type { SessionSummaryProjection, SessionProjectionState, SessionCard } from '../../../shared/types/sessionSummaries.js';
import { buildSessionSummaryProjection } from '../../../shared/domain/sessionSummaries/buildSessionSummaryProjection.js';
import { SESSION_SUMMARY_PROJECTION_VERSION } from '../../../shared/types/sessionSummaries.js';
import { persistSessionAggregate } from './aggregateStore.js';
import { writeSessionRows, clearDerivedColumns } from '../sessionRows/writer.js';
import { readSession } from '../sessionRows/reader.js';
import { readSessionCards } from './cards.js';
import { isGuestSession, setGuestSession } from './guestSessions.js';
const insertCondition = `INSERT INTO session_driver_condition_summaries VALUES (
 @sessionId,@driverOrdinal,@conditionGroup,@cleanCount,@cleanTimeSum,@cleanTimeSquareSum,@bestLapOrdinal,@bestLapTime,
 @bestS1,@bestS2,@bestS3,@fastestThreeCount,@fastestThreeTimeSum,@longestCleanRun,@bestTenLapAvg)`;

/**
 * Replaces a session's summary rows and its card in one transaction. A guest's session has no player in the summaries:
 * no player figures in its facts and no condition rows for the player's car, so no history read counts the guest.
 */
export function persistSessionProjection(db: DatabaseType, session: DetailedSession, sourceRevision?: number): SessionSummaryProjection {
  const row = db.prepare('SELECT source_revision FROM sessions WHERE id = ?').get(session.id) as { source_revision: number } | undefined;
  const revision = sourceRevision ?? ((row?.source_revision ?? 0) + 1);
  const projection = buildSessionSummaryProjection(session, revision);
  const run = db.transaction(() => {
    const current = db.prepare('SELECT source_revision, projection_revision FROM sessions WHERE id = ?').get(session.id) as { source_revision: number; projection_revision: number } | undefined;
    if (current && current.source_revision > revision) return false;
    db.prepare('DELETE FROM session_driver_condition_summaries WHERE session_id = ?').run(session.id);
    const conditionStmt = db.prepare(insertCondition);
    const guest = isGuestSession(db, session.id);
    const guestOrdinal = guest ? projection.drivers.find(driver => driver.isPlayer)?.driverOrdinal : undefined;
    for (const value of projection.conditions) if (value.driverOrdinal !== guestOrdinal) conditionStmt.run(value);
    persistSessionAggregate(db, session, projection, guest);
    // The normalized rows carry the per-driver and per-lap derived columns, so they are written with the projection.
    writeSessionRows(db, session, projection);
    db.prepare(`UPDATE sessions SET layout_key=?, session_kind=?, primary_driver_ordinal=?, is_empty=?,
      source_revision=?, projection_revision=?, projection_version=? WHERE id=?`)
      .run(projection.layoutKey, projection.sessionKind, projection.primaryDriverOrdinal, Number(projection.isEmpty), revision, revision, projection.projectionVersion, session.id);
    db.prepare('UPDATE sessions SET recording_name=?, projection_error=NULL WHERE id=?')
      .run(projection.recordingName, session.id);
    db.prepare(`INSERT INTO cache_metadata(key,value) VALUES('session_data_revision','1')
      ON CONFLICT(key) DO UPDATE SET value=CAST(CAST(value AS INTEGER)+1 AS TEXT)`).run();
    return true;
  });
  if (!run()) throw new Error(`Skipped stale session projection for ${session.id}`);
  return projection;
}

/** Marks or clears a session as driven by a guest and rebuilds its summaries, which hold the player's figures, with the mark. */
export function markGuestSession(db: DatabaseType, sessionId: string, guest: boolean, setAt: number): void {
  db.transaction(() => {
    setGuestSession(db, sessionId, guest, setAt);
    const session = readSession(db, sessionId);
    if (session) persistSessionProjection(db, session);
  })();
}

export function projectionState(db: DatabaseType, sessionId: string): SessionProjectionState | null {
  const row = db.prepare('SELECT source_revision, projection_revision, projection_version FROM sessions WHERE id = ?').get(sessionId) as { source_revision: number; projection_revision: number; projection_version: number } | undefined;
  return row ? { sourceRevision: row.source_revision, projectionRevision: row.projection_revision, projectionVersion: row.projection_version } : null;
}

export function readCompactSession(db: DatabaseType, sessionId: string): SessionCard | null {
  return readSessionCards(db, [sessionId])[0] ?? null;
}

/** Sessions whose summaries are missing or stale; failed rows count as done (see markProjectionFailed). */
const STALE_PROJECTION = 'projection_version != ? OR projection_revision != source_revision';

/**
 * True when no session waits for its derived summaries. Stored rows have no conversion gate.
 * Reads only the covering idx_sessions_ready index.
 */
export function isSessionSummaryReady(db: DatabaseType): boolean {
  return !db.prepare(`SELECT 1 FROM sessions WHERE ${STALE_PROJECTION} LIMIT 1`)
    .get(SESSION_SUMMARY_PROJECTION_VERSION);
}

export function countReadySessionSummaries(db: DatabaseType): number {
  return (db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE projection_version = ? AND projection_revision = source_revision')
    .get(SESSION_SUMMARY_PROJECTION_VERSION) as { count: number }).count;
}

/**
 * A session whose summaries cannot be built keeps its detail row but leaves every aggregate: no
 * summary rows, a card without player figures, and the error. The rebuild moves on and history
 * reads stop waiting for it; its next source write (reparse, relink) builds it again.
 */
function markProjectionFailed(db: DatabaseType, id: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  db.transaction(() => {
    const row = db.prepare(`SELECT id, filename, file_path, timestamp, track_venue, track_course, session_type, session_name, time_string
      FROM sessions WHERE id = ?`).get(id) as { id: string; filename: string; file_path: string; timestamp: number;
      track_venue: string; track_course: string; session_type: DetailedSession['sessionType']; session_name: string; time_string: string | null } | undefined;
    if (!row) return;
    for (const table of ['session_driver_condition_summaries', 'session_summary_facts']) {
      db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(id);
    }
    clearDerivedColumns(db, id);
    // Keep the session in counts/date groups, with no driver contribution after a failed rebuild.
    const empty: DetailedSession = { id: row.id, filename: row.filename, filePath: row.file_path,
      timestamp: row.timestamp, trackVenue: row.track_venue, trackCourse: row.track_course, trackEvent: '', trackLengthMeters: null,
      timeString: row.time_string ?? '',
      sessionType: row.session_type, sessionName: row.session_name, driversCount: 0, drivers: [] };
    persistSessionAggregate(db, empty, buildSessionSummaryProjection(empty, 0));
    db.prepare(`UPDATE sessions SET projection_version = ?, projection_revision = source_revision, is_empty = 1,
      projection_error = ? WHERE id = ?`)
      .run(SESSION_SUMMARY_PROJECTION_VERSION, message, id);
  })();
}

export interface SessionSummaryBackfillBatch { processed: number; failed: Array<{ id: string; error: unknown }> }

export function backfillSessionSummaries(db: DatabaseType, batchSize = 10): SessionSummaryBackfillBatch {
  const ids = db.prepare(`SELECT id FROM sessions WHERE ${STALE_PROJECTION} ORDER BY timestamp LIMIT ?`)
    .all(SESSION_SUMMARY_PROJECTION_VERSION, Math.max(1, batchSize)) as Array<{ id: string }>;
  const select = db.prepare('SELECT source_revision FROM sessions WHERE id = ?');
  const result: SessionSummaryBackfillBatch = { processed: 0, failed: [] };
  for (const { id } of ids) {
    try {
      const row = select.get(id) as { source_revision: number } | undefined;
      const session = row ? readSession(db, id) : null;
      if (!row || !session) continue;
      persistSessionProjection(db, session, row.source_revision);
    } catch (error: unknown) {
      markProjectionFailed(db, id, error);
      result.failed.push({ id, error });
    }
    result.processed++;
  }
  return result;
}

export function *iterateStoredSessions(db: DatabaseType, batchSize = 10): Generator<DetailedSession> {
  const limit = Math.max(1, batchSize);
  let lastId = '';
  while (true) {
    const rows = db.prepare('SELECT id FROM sessions WHERE id > ? ORDER BY id LIMIT ?').all(lastId, limit) as Array<{ id: string }>;
    if (!rows.length) return;
    for (const row of rows) {
      lastId = row.id;
      const session = readSession(db, row.id);
      if (session) yield session;
    }
  }
}

