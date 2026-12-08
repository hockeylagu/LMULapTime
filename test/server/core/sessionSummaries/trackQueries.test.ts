import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { DetailedSession, LapData } from '../../../../shared/types/index.js';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { upsertSession } from '../../../../server/core/dbSessionStore.js';
import { markGuestSession } from '../../../../server/core/sessionSummaries/store.js';
import { queryTrackDetailFilters, queryTrackDetailSummary, queryTrackPositionAverages, queryTrackSummaries } from '../../../../server/core/sessionSummaries/trackQueries.js';

function makeSession(id: string, time: number, carType: string, carClass: string, lapTime: number): DetailedSession {
  const lap: LapData = { lapNumber: 1, position: 1, lapTime, s1: 30, s2: 30, s3: lapTime - 60,
    topSpeed: 250, fCompound: 'Dry', rCompound: 'Dry', isPitStop: false, isValid: true };
  const driver = { name: 'Driver', carType, carClass, carNumber: '1', teamName: '', isPlayer: true, position: 1, classPosition: 1,
    bestLapTime: lapTime, bestLapNumber: 1, bestS1: 30, bestS2: 30, bestS3: lapTime - 60,
    theoreticalBest: lapTime, declaredLapsCount: 1, laps: [lap] };
  return { id, filename: `${id}.xml`, filePath: `${id}.xml`, trackVenue: 'Monza', trackCourse: 'GP', trackEvent: '',
    trackLengthMeters: 5793, timeString: `2026/06/01 12:0${time}`, timestamp: time, sessionType: time === 1 ? 'Race' : 'Qualifying',
    sessionName: 'Session', driversCount: 1, playerDriver: driver, drivers: [driver] };
}

const placed = (id: string, time: number, position: number, classPosition: number): DetailedSession => {
  const base = makeSession(id, time, 'Ginetta G61-LT-P325 Evo', 'LMP3', 96);
  const driver = { ...base.drivers[0], position, classPosition };
  return { ...base, sessionType: time % 2 ? 'Race' : 'Qualifying', playerDriver: driver, drivers: [driver] };
};

describe('track detail summary queries', () => {
  it('averages the qualifying and finish positions within the class', () => {
    const db = new Database(':memory:');
    initDbSchema(db);
    upsertSession(db, placed('race-a', 1, 19, 4), 'race-a.xml', 1, 10);
    upsertSession(db, placed('race-b', 3, 22, 6), 'race-b.xml', 3, 10);
    upsertSession(db, placed('quali', 2, 37, 13), 'quali.xml', 2, 10);
    expect(queryTrackPositionAverages(db, 'Monza', 'LMP3'))
      .toEqual({ qualifyingAveragePosition: 13, finishAveragePosition: 5 });
    markGuestSession(db, 'race-b', true, 1);
    markGuestSession(db, 'quali', true, 1);
    expect(queryTrackPositionAverages(db, 'Monza', 'LMP3'))
      .toEqual({ qualifyingAveragePosition: null, finishAveragePosition: 4 });
    db.close();
  });

  it('aggregates the selected class and car across history and returns scoped option counts', () => {
    const db = new Database(':memory:');
    initDbSchema(db);
    upsertSession(db, makeSession('hypercar', 1, 'Ferrari 499P', 'Hyper', 90), 'hypercar.xml', 1, 10);
    upsertSession(db, makeSession('hypercar-later', 3, 'Ferrari 499P', 'Hyper', 91), 'hypercar-later.xml', 3, 10);
    upsertSession(db, makeSession('gt3', 2, 'Porsche 911 GT3', 'GT3', 100), 'gt3.xml', 2, 10);
    db.prepare('UPDATE sessions SET is_empty=1 WHERE id=?').run('gt3');
    const summary = queryTrackDetailSummary(db, 'Monza', 'Hyper', 'Ferrari 499P');
    expect(summary).toMatchObject({ sessionsCount: 2, totalLaps: 2, bestLapTime: 90, bestLapCar: 'Ferrari 499P' });
    const filters = queryTrackDetailFilters(db, 'Monza', 'Hyper');
    expect(filters.carTypes).toEqual(['Ferrari 499P']);
    expect(filters.sessionTypes).toEqual(['qualifying', 'race']);
    expect(filters.emptyCount).toBe(0);
    expect(filters.replayCount).toBe(0);
    db.close();
  });

  it('aggregates each layout within the class and model scopes without reading session cards', () => {
    const db = new Database(':memory:');
    initDbSchema(db);
    const sessions = [
      makeSession('hypercar', 1, 'Ferrari 499P', 'Hyper', 90),
      makeSession('hypercar-later', 3, 'Ferrari 499P', 'Hyper', 91),
      makeSession('gt3', 2, 'Porsche 911 GT3', 'GT3', 100),
      { ...makeSession('other-layout', 4, 'Oreca 07', 'LMP2_ELMS', 99), trackVenue: 'Le Mans', trackCourse: '24 Hours' },
    ];
    for (const session of sessions) upsertSession(db, session, `${session.id}.xml`, session.timestamp ?? 0, 10);

    // The other class's session leaves Monza's figures alone; the other layout stays listed with no sessions.
    expect(queryTrackSummaries(db, 'Hyper')).toEqual([
      { trackVenue: 'Le Mans (24 Hours)', identityVenue: 'Le Mans', trackCourse: '24 Hours', layoutKey: 'sarthe_full', sessionsCount: 0,
        totalLaps: 0, bestLapTime: null, bestLapDriver: '', bestLapCar: '', bestLapClass: '', bestS1: null, bestS2: null, bestS3: null,
        theoreticalBest: null, carsUsed: [], lastSessionTimestamp: 0 },
      { trackVenue: 'Monza', identityVenue: 'Monza', trackCourse: 'GP', layoutKey: 'monza_gp', sessionsCount: 2, totalLaps: 2,
        bestLapTime: 90, bestLapDriver: 'Driver', bestLapCar: 'Ferrari 499P', bestLapClass: 'Hyper', bestS1: 30, bestS2: 30, bestS3: 30,
        theoreticalBest: 90, carsUsed: ['Ferrari 499P'], lastSessionTimestamp: 3 },
    ]);
    expect(queryTrackDetailSummary(db, 'Monza', 'Hyper', 'Porsche 911 GT3')).toBeUndefined();
    expect(queryTrackDetailSummary(db, 'Monza', 'GT3')?.sessionsCount).toBe(1);
    db.close();
  });

  it('keeps unknown layouts isolated by venue and course', () => {
    const db = new Database(':memory:');
    initDbSchema(db);
    const first = { ...makeSession('mod-a', 1, 'Oreca 07', 'LMP2_ELMS', 99), trackVenue: 'Mod Circuit Alpha', trackCourse: '' };
    const second = { ...makeSession('mod-b', 2, 'Oreca 07', 'LMP2_ELMS', 98), trackVenue: 'Mod Circuit Beta', trackCourse: '' };
    upsertSession(db, first, 'mod-a.xml', 1, 10);
    upsertSession(db, second, 'mod-b.xml', 2, 10);

    expect(queryTrackDetailSummary(db, 'Mod Circuit Alpha', 'LMP2_ELMS'))
      .toMatchObject({ trackVenue: 'Mod Circuit Alpha', sessionsCount: 1, bestLapTime: 99 });
    db.close();
  });
});
