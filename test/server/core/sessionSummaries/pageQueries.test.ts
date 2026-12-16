import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { upsertSession } from '../../../../server/core/dbSessionStore.js';
import { queryProgression, querySessionPage, sessionWhere } from '../../../../server/core/sessionSummaries/pageQueries.js';
import { queryLivePersonalBest, querySessionContext, querySessionPersonalBest, querySessionPersonalBestById } from '../../../../server/core/sessionSummaries/contextQueries.js';
import { computeProgression } from '../../../helpers/legacySessionAnalytics.js';
import { markGuestSession } from '../../../../server/core/sessionSummaries/store.js';
import { normalizeCarClass } from '../../../../shared/domain/vehicleMapping.js';
import { DRIVER_WITH_DICTIONARIES } from '../../../../server/core/sessionRows/reader.js';
import type { DetailedSession, DriverData, LapData } from '../../../../shared/types/index.js';

function fixture(id: string, timestamp: number): DetailedSession {
  const laps: LapData[] = [90, 91, 92].map((lapTime, ordinal) => ({ lapNumber: ordinal + 2, position: 1,
    lapTime, s1: 30, s2: 30, s3: lapTime - 60, topSpeed: 250,
    fCompound: 'Dry', rCompound: 'Dry', isPitStop: false, isValid: true }));
  const driver: DriverData = { name: 'Player', carType: 'Ferrari 499P', carClass: 'Hyper', carNumber: '1', teamName: '',
    isPlayer: true, position: 1, classPosition: 1, bestLapTime: 90, bestLapNumber: 2,
    bestS1: 30, bestS2: 30, bestS3: 30, theoreticalBest: 90, declaredLapsCount: 3, avgLapTime: 91, laps };
  return { id, filename: `${id}.xml`, filePath: `${id}.xml`, trackVenue: 'Monza', trackCourse: 'GP', trackEvent: '',
    trackLengthMeters: 5793, timeString: '2026/10/10 12:00', timestamp, sessionType: 'Race', sessionName: 'R1',
    driversCount: 1, playerDriver: driver, drivers: [driver], weather: { condition: 'Dry', timeOfDay: 'Daytime', weatherString: 'Sunny' } };
}

/** The fixture driver's best sectors. */
const FIXTURE_SECTORS = { bestS1: 30, bestS2: 30, bestS3: 30 };

describe('paged session queries', () => {
  it('scopes an unknown populated course by its exact venue and course fields', () => {
    const exact = sessionWhere({ trackVenue: 'Mod Ring', trackCourse: 'Short Course' });
    expect(exact.sql).toContain("s.layout_key='unknown' AND s.track_venue = ? AND s.track_course = ?");
    expect(exact.values).toEqual(['Mod Ring', 'Short Course']);
  });
  it('finds a circuit by its short name too, accents or not, beside the stored names', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const sarthe = { ...fixture('sarthe', 1), trackVenue: 'Circuit de la Sarthe', trackCourse: '', trackLengthMeters: 13626 };
      const algarve = { ...fixture('algarve', 2), trackVenue: 'Algarve International Circuit', trackCourse: '', trackLengthMeters: 4653 };
      for (const session of [sarthe, algarve, fixture('monza', 3)]) upsertSession(db, session, session.filePath, 1, 1);
      const found = (search: string) => querySessionPage(db, { search }).sessions.map(session => session.id).sort();
      expect(found('Le Mans')).toEqual(['sarthe']);
      expect(found('portimão')).toEqual(['algarve']);
      expect(found('Portimao')).toEqual(['algarve']);
      expect(found('Monza')).toEqual(['monza']);
      expect(found('Sarthe')).toEqual(['sarthe']);
      expect(sessionWhere({ search: 'Bahrain Outer' }).values.slice(-1)).toEqual(['bahrain_outer']);
    } finally { db.close(); }
  });

  it('preserves progression metrics and includes empty sessions', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const full = fixture('full', 1);
      full.drivers[0].laps.push({ ...full.drivers[0].laps[0], lapNumber: 5, lapTime: null, isValid: false });
      full.drivers[0].declaredLapsCount = 4;
      const empty: DetailedSession = { ...fixture('empty', 2), playerDriver: undefined, drivers: [], driversCount: 0 };
      const fallback = fixture('fallback', 3);
      fallback.drivers[0].laps = [];
      fallback.drivers[0].declaredLapsCount = 7;
      fallback.drivers[0].avgLapTime = 92;
      for (const session of [full, empty, fallback]) upsertSession(db, session, session.filePath, 1, 1);
      const legacy = computeProgression([full, empty, fallback]).map(point => ({
        ...point, carClass: point.carClass === 'General' ? 'General' : normalizeCarClass(point.carClass),
      }));
      expect(queryProgression(db, {})).toEqual(legacy);
    } finally { db.close(); }
  });

  it('returns every progression point of the scope, oldest first, past 200 sessions', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const sessions = Array.from({ length: 230 }, (_, index) => fixture(`s${index}`, 1000 + index));
      db.transaction(() => { for (const session of sessions) upsertSession(db, session, session.filePath, 1, 1); })();
      const points = queryProgression(db, { carClass: 'Hyper' });
      expect(points).toHaveLength(230);
      expect(points[0].sessionId).toBe('s0');
      expect(points[229].sessionId).toBe('s229');
      expect(points.map(point => point.timestamp)).toEqual(points.map(point => point.timestamp).sort((a, b) => a - b));
    } finally { db.close(); }
  });

  it('normalizes class filters and tolerates absent pace targets', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const session = fixture('one', 1);
      upsertSession(db, session, session.filePath, 1, 1);
      const page = querySessionPage(db, { carClass: 'Hyper', sort: 'pace-asc' });
      expect(page.total).toBe(1);
      expect(page.sessions[0].playerDriver).not.toHaveProperty('laps');
      expect(page.sessions[0].playerDriver).toMatchObject({ driverOrdinal: 0, bestLapOrdinal: 0 });
    } finally { db.close(); }
  });

  it('marks history context unavailable during a projection rebuild', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const session = fixture('one', 1);
      upsertSession(db, session, session.filePath, 1, 1);
      expect(querySessionContext(db, session)).toMatchObject({ ready: true, personalBests: [{ driverOrdinal: 0, bestLapTime: 90 }] });
      db.prepare('UPDATE sessions SET projection_revision=projection_revision-1').run();
      expect(querySessionContext(db, session)).toMatchObject({
        ready: false,
        relatedSessions: [],
        personalBests: [],
        sessionWins: { historyReady: false },
      });
    } finally { db.close(); }
  });

  it('loads only the initial driver PB and resolves another driver on demand within the layout', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const session = fixture('current', 1);
      session.drivers.unshift({ ...session.drivers[0], name: 'Opponent', isPlayer: false });
      const otherLayout = fixture('other-layout', 2);
      otherLayout.trackCourse = 'Curva Grande';
      otherLayout.trackLengthMeters = 5700;
      otherLayout.drivers[0].bestLapTime = 80;
      for (const value of [session, otherLayout]) upsertSession(db, value, value.filePath, 1, 1);
      expect(querySessionContext(db, session).personalBests).toEqual([{ driverOrdinal: 1, bestLapTime: 90, ...FIXTURE_SECTORS }]);
      expect(querySessionPersonalBest(db, session, 0)).toEqual({ driverOrdinal: 0, bestLapTime: 90, ...FIXTURE_SECTORS, ready: true });
      expect(querySessionPersonalBestById(db, session.id, 0)).toEqual(querySessionPersonalBest(db, session, 0));
      session.playerDriver = undefined;
      expect(querySessionContext(db, session).personalBests).toEqual([{ driverOrdinal: 1, bestLapTime: 90, ...FIXTURE_SECTORS }]);
    } finally { db.close(); }
  });

  it('gives each sector its fastest from every session of the layout and class, not only from the best lap', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const current = fixture('sectors-a', 1);
      const fastS1 = fixture('sectors-b', 2);
      fastS1.drivers[0].bestLapTime = 91;
      fastS1.drivers[0].bestS1 = 29.5;
      fastS1.drivers[0].laps = fastS1.drivers[0].laps?.map(lap => ({ ...lap, lapTime: (lap.lapTime ?? 0) + 1, s1: 29.5, s3: (lap.lapTime ?? 0) - 58.5 }));
      const otherLayout = fixture('sectors-c', 3);
      otherLayout.trackCourse = 'Curva Grande';
      otherLayout.trackLengthMeters = 5700;
      otherLayout.drivers[0].bestS2 = 20;
      otherLayout.drivers[0].laps = otherLayout.drivers[0].laps?.map(lap => ({ ...lap, s2: 20 }));
      for (const value of [current, fastS1, otherLayout]) upsertSession(db, value, value.filePath, 1, 1);
      expect(querySessionPersonalBestById(db, current.id, 0)).toEqual({ driverOrdinal: 0, bestLapTime: 90, bestS1: 29.5, bestS2: 30, bestS3: 30, ready: true });
    } finally { db.close(); }
  });

  it('keeps unknown-layout PBs scoped to the exact venue and course', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const session = fixture('unknown-a', 1);
      session.trackVenue = 'Unmapped Venue';
      session.trackCourse = 'Layout A';
      const otherCourse = fixture('unknown-b', 2);
      otherCourse.trackVenue = session.trackVenue;
      otherCourse.trackCourse = 'Layout B';
      otherCourse.drivers[0].bestLapTime = 80;
      for (const value of [session, otherCourse]) upsertSession(db, value, value.filePath, 1, 1);
      expect(querySessionPersonalBestById(db, session.id, 0)).toEqual({ driverOrdinal: 0, bestLapTime: 90, ...FIXTURE_SECTORS, ready: true });
      expect(querySessionPersonalBestById(db, session.id, 1)).toBeNull();
    } finally { db.close(); }
  });

  it('gives the live dashboard the player best on a layout and class, never another layout, class or driver', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const current = fixture('live-a', 1);
      current.drivers.push({ ...current.drivers[0], name: 'Rival', isPlayer: false, bestLapTime: 70 });
      const otherLayout = fixture('live-b', 2);
      otherLayout.trackCourse = 'Curva Grande';
      otherLayout.trackLengthMeters = 5700;
      otherLayout.drivers[0].bestLapTime = 80;
      for (const value of [current, otherLayout]) upsertSession(db, value, value.filePath, 1, 1);
      expect(queryLivePersonalBest(db, 'Player', 'monza_gp', 'Hyper')).toBe(90);
      expect(queryLivePersonalBest(db, 'Player', 'monza_gp', 'GT3')).toBeNull();
      expect(queryLivePersonalBest(db, 'Nobody', 'monza_gp', 'Hyper')).toBeNull();
      expect(queryLivePersonalBest(db, '', 'monza_gp', 'Hyper')).toBeNull();
      expect(queryLivePersonalBest(db, 'Player', 'unknown', 'Hyper')).toBeNull();
      db.prepare('UPDATE sessions SET projection_revision=projection_revision-1').run();
      expect(queryLivePersonalBest(db, 'Player', 'monza_gp', 'Hyper')).toBeNull();
    } finally { db.close(); }
  });

  it("leaves a guest's laps out of the player's personal best, live and on a session page", () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const own = fixture('own', 1);
      const guest = fixture('guest', 2);
      guest.drivers[0].bestLapTime = 85;
      for (const value of [own, guest]) upsertSession(db, value, value.filePath, 1, 1);
      expect(queryLivePersonalBest(db, 'Player', 'monza_gp', 'Hyper')).toBe(85);
      markGuestSession(db, 'guest', true, 1);
      expect(queryLivePersonalBest(db, 'Player', 'monza_gp', 'Hyper')).toBe(90);
      expect(querySessionPersonalBestById(db, 'guest', 0)).toEqual({ driverOrdinal: 0, bestLapTime: 90, ...FIXTURE_SECTORS, ready: true });
      expect(querySessionPage(db, {}).sessions.map(session => session.id)).toEqual(['guest', 'own']);
    } finally { db.close(); }
  });

  it('uses idx_sessions_layout_timestamp and primary key for paged queries without table scans', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const session = fixture('one', 1);
      upsertSession(db, session, session.filePath, 1, 1);
      const pagePlan = db.prepare(`EXPLAIN QUERY PLAN SELECT id FROM sessions
        WHERE layout_key=? ORDER BY timestamp DESC,id DESC LIMIT 25`).all('monza_gp') as Array<{ detail: string }>;
      expect(pagePlan.some(row => row.detail.includes('idx_sessions_layout_timestamp'))).toBe(true);
      const cardDriversPlan = (db.prepare(`EXPLAIN QUERY PLAN ${DRIVER_WITH_DICTIONARIES} WHERE d.session_id IN (?) AND (d.is_player = 1
        OR d.driver_ordinal = (SELECT player_driver_ordinal FROM sessions WHERE id = d.session_id))`).all('one') as Array<{ detail: string }>).map(r => r.detail);
      expect(cardDriversPlan.some(detail => detail.includes('PRIMARY KEY'))).toBe(true);
    } finally { db.close(); }
  });
});
