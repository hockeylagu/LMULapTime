import type { Database } from 'better-sqlite3';
import type { DetailedSession, ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import type { PersonalBest, SessionCard } from '../../../shared/types/sessionSummaries.js';
import { findWeekendSessions } from '../../../shared/domain/sessions/weekendSessions.js';
import { isSessionSummaryReady } from './store.js';
import { readSessionCards } from './cards.js';
import { notGuestPlayer } from './guestSessions.js';
import { querySessionWinsForDetail } from './winsQueries.js';

type PersonalBestScope = { where: string; args: string[] };

function personalBestScope(layoutKey: string, trackVenue: string, trackCourse: string): PersonalBestScope {
  return layoutKey === 'unknown'
    ? { where: 's.layout_key=? AND s.track_venue=? AND s.track_course=?', args: [layoutKey,trackVenue,trackCourse] }
    : { where: 's.layout_key=?', args: [layoutKey] };
}

function sessionScope(db: Database, session: DetailedSession): PersonalBestScope {
  const source=db.prepare('SELECT layout_key FROM sessions WHERE id=?').get(session.id) as {layout_key:string};
  return personalBestScope(source.layout_key,session.trackVenue,session.trackCourse);
}

const NO_PERSONAL_BEST: PersonalBest = { bestLapTime: null, bestS1: null, bestS2: null, bestS3: null };

/** The fastest lap and each sector's fastest of the driver on the layout and class, guest sessions left out. */
function queryPersonalBest(db: Database, scope: PersonalBestScope, carClass: string, driverId: number): PersonalBest {
  const best = db.prepare(`SELECT min(CASE WHEN d.best_lap_time>0 THEN d.best_lap_time END) bestLapTime,
      min(CASE WHEN d.best_s1>0 THEN d.best_s1 END) bestS1, min(CASE WHEN d.best_s2>0 THEN d.best_s2 END) bestS2,
      min(CASE WHEN d.best_s3>0 THEN d.best_s3 END) bestS3
    FROM sessions s CROSS JOIN session_drivers d ON d.session_id=s.id
    WHERE ${scope.where} AND d.driver_class=? AND d.driver_id=? AND ${notGuestPlayer('d')}`);
  return best.get(...scope.args,carClass,driverId) as PersonalBest;
}

export function querySessionPersonalBest(db: Database, session: DetailedSession, driverOrdinal: number) {
  if (!isSessionSummaryReady(db)) return { driverOrdinal, ...NO_PERSONAL_BEST, ready: false };
  const driverId = (db.prepare('SELECT driver_id FROM session_drivers WHERE session_id=? AND driver_ordinal=?')
    .get(session.id, driverOrdinal) as { driver_id: number } | undefined)?.driver_id;
  if (driverId === undefined) return { driverOrdinal, ...NO_PERSONAL_BEST, ready: true };
  const driver = session.drivers[driverOrdinal];
  if (!driver) return { driverOrdinal, ...NO_PERSONAL_BEST, ready: true };
  return { driverOrdinal, ...queryPersonalBest(db, sessionScope(db, session), driver.carClass, driverId), ready: true };
}

/** Reads only the selected driver's identity and session layout for the on-demand PB endpoint. */
export function querySessionPersonalBestById(db: Database, sessionId: string, driverOrdinal: number) {
  const target = db.prepare(`SELECT s.layout_key,s.track_venue,s.track_course,d.driver_id,d.driver_class
    FROM sessions s JOIN session_drivers d ON d.session_id=s.id AND d.driver_ordinal=?
    WHERE s.id=?`).get(driverOrdinal, sessionId) as {
      layout_key: string; track_venue: string; track_course: string; driver_id: number;
      driver_class: string;
    } | undefined;
  if (!target) return null;
  if (!isSessionSummaryReady(db)) return { driverOrdinal, ...NO_PERSONAL_BEST, ready: false };

  const scope = personalBestScope(target.layout_key,target.track_venue,target.track_course);
  const carClass = target.driver_class;
  return {
    driverOrdinal,
    ...queryPersonalBest(db,scope,carClass,target.driver_id),
    ready: true,
  };
}

/**
 * The configured player's personal record on a resolved layout and canonical class, for the live dashboard:
 * the fastest valid lap of the layout and class, any car or condition. Null when the summaries are not ready,
 * the player is not in the history, or no lap exists.
 */
export function queryLivePersonalBest(db: Database, playerName: string, layoutKey: string, carClass: string): number | null {
  if (!playerName || layoutKey === 'unknown' || !isSessionSummaryReady(db)) return null;
  const driver = db.prepare('SELECT driver_id FROM drivers WHERE name=?').get(playerName) as { driver_id: number } | undefined;
  return driver ? queryPersonalBest(db, personalBestScope(layoutKey, '', ''), carClass, driver.driver_id).bestLapTime : null;
}

/** True when the given player lap is their fastest valid lap on this layout and canonical class (guest sessions excluded). */
export function isPlayerLapPersonalBest(db: Database, sessionId: string, driverOrdinal: number, lapOrdinal: number): boolean {
  if (!isSessionSummaryReady(db)) return false;
  const target = db.prepare(`SELECT s.layout_key, s.track_venue, s.track_course, d.driver_id, d.driver_class, d.is_player,
      l.lap_time, l.is_valid, l.is_pit_stop, l.is_out_lap
    FROM sessions s
    JOIN session_drivers d ON d.session_id=s.id AND d.driver_ordinal=?
    JOIN session_laps l ON l.session_id=s.id AND l.driver_ordinal=d.driver_ordinal AND l.lap_ordinal=?
    WHERE s.id=? AND ${notGuestPlayer('d')}`).get(driverOrdinal, lapOrdinal, sessionId) as {
      layout_key: string; track_venue: string; track_course: string; driver_id: number; driver_class: string;
      is_player: number; lap_time: number | null; is_valid: number; is_pit_stop: number; is_out_lap: number;
    } | undefined;
  if (!target || !target.is_player || !target.is_valid || target.is_pit_stop || target.is_out_lap) return false;
  if (target.lap_time === null || !(target.lap_time > 0)) return false;
  const best = queryPersonalBest(db, personalBestScope(target.layout_key, target.track_venue, target.track_course), target.driver_class, target.driver_id);
  return best.bestLapTime !== null && Math.abs(target.lap_time - best.bestLapTime) < 0.0005;
}

export function querySessionContext(
  db: Database,
  session: DetailedSession,
  referenceEntries: Record<string, ReferenceLaptimeEntry> = {}
) {
  const sessionWins = querySessionWinsForDetail(db, session, referenceEntries);
  if (!isSessionSummaryReady(db)) return { relatedSessions: [], personalBests: [], sessionWins, ready: false };
  const scope = sessionScope(db, session);
  const bounds=3.5*60*60*1000;
  const ids=(db.prepare(`SELECT s.id FROM sessions s WHERE ${scope.where} AND s.timestamp BETWEEN ? AND ? ORDER BY s.timestamp DESC,s.id DESC`)
    .all(...scope.args,session.timestamp-bounds,session.timestamp+bounds) as Array<{id:string}>).map(row=>row.id);
  const candidates:Iterable<SessionCard>=readSessionCards(db,ids);
  const relatedSessions=findWeekendSessions(session,candidates);
  const markedPlayers = session.drivers.filter(driver => driver.isPlayer);
  const playerOrdinal = typeof session.playerDriver?.driverOrdinal === 'number'
    ? session.playerDriver.driverOrdinal
    : markedPlayers.length === 1 ? session.drivers.indexOf(markedPlayers[0]) : undefined;
  const driverOrdinal = playerOrdinal;
  const result = typeof driverOrdinal === 'number' ? querySessionPersonalBest(db, session, driverOrdinal) : null;
  const personalBests = result ? [{ driverOrdinal, bestLapTime: result.bestLapTime, bestS1: result.bestS1, bestS2: result.bestS2, bestS3: result.bestS3 }] : [];
  return {relatedSessions,personalBests,sessionWins,ready:true};
}

