import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { DetailedSession, LapData, ReferenceLaptimeEntry } from '../../../../shared/types/index.js';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { upsertSession } from '../../../../server/core/dbSessionStore.js';
import { queryCarsOverview } from '../../../../server/core/sessionSummaries/carQueries.js';
import { VEHICLE_MODELS } from '../../../../shared/domain/vehicleMapping.js';

interface Drive { id: string; day: string; lapTime: number; laps?: number; car?: string; carClass?: string; venue?: string; course?: string; wet?: boolean; }

function insert(db: Database.Database, { id, day, lapTime, laps = 1, car = 'BMW M4 LMGT3', carClass = 'GT3', venue = 'Monza', course = 'GP', wet = false }: Drive): void {
  const lap = (lapNumber: number): LapData => ({ lapNumber, position: 1, lapTime, s1: 30, s2: 30, s3: lapTime - 60,
    topSpeed: 250, fCompound: 'Dry', rCompound: 'Dry', isPitStop: false, isValid: true });
  const driver = { name: 'Player', carType: car, carClass, carNumber: '1', teamName: '', isPlayer: true,
    position: 1, classPosition: 1, bestLapTime: lapTime, bestLapNumber: 1, bestS1: 30, bestS2: 30, bestS3: lapTime - 60,
    theoreticalBest: lapTime, declaredLapsCount: laps, bestLapWet: wet, laps: Array.from({ length: laps }, (_, i) => lap(i + 1)) };
  const session: DetailedSession = { id, filename: `${id}.xml`, filePath: `${id}.xml`, trackVenue: venue, trackCourse: course, trackEvent: '',
    trackLengthMeters: 5793, timeString: `${day} 12:00:00`, timestamp: Date.parse(`${day.replace(/\//g, '-')}T12:00:00Z`) + id.length,
    sessionType: 'Practice', sessionName: 'P1', driversCount: 1, playerDriver: driver, drivers: [driver] };
  upsertSession(db, session, session.filePath, 1, 1);
}

const benchmark = (trackName: string, carClass: string): ReferenceLaptimeEntry => ({
  key: `${trackName}_${carClass}`, trackName, carClass, patch: 'test',
  targets: { alienSec: 100, competitiveSec: 101, goodSec: 102, goodMidpackSec: 103, midpackSec: 104, midpackTailSec: 105, tailEnderSec: 106, offlineSec: 107 },
});

function withDb(run: (db: Database.Database) => void): void {
  const db = new Database(':memory:');
  try { initDbSchema(db); run(db); } finally { db.close(); }
}

describe('car overview queries', () => {
  it('lists every car of a class, the driven ones first with their totals', () => withDb(db => {
    insert(db, { id: 'a', day: '2026/06/01', lapTime: 106, laps: 4 });
    insert(db, { id: 'b', day: '2026/06/02', lapTime: 105, laps: 2, venue: 'Spa', course: '' });
    insert(db, { id: 'c', day: '2026/06/03', lapTime: 104, laps: 9, car: 'Lexus RCF LMGT3' });
    insert(db, { id: 'd', day: '2026/06/04', lapTime: 95, laps: 3, car: 'Ferrari 499P', carClass: 'Hyper' });

    const gt3 = queryCarsOverview(db, { carClass: 'GT3' });
    const models = new Set(VEHICLE_MODELS.filter(vehicle => vehicle.carClass === 'GT3').map(vehicle => vehicle.model));
    expect(gt3.classes).toHaveLength(1);
    expect(gt3.totals).toMatchObject({ cars: models.size, carsDriven: 2, sessions: 3, laps: 15 });
    expect(gt3.totals.km).toBeCloseTo(15 * 5.793, 6);
    const [lexus, bmw, ...undriven] = gt3.classes[0].cars;
    expect(lexus).toMatchObject({ model: 'Lexus RCF LMGT3', laps: 9, sessions: 1, layouts: 1 });
    expect(bmw).toMatchObject({ model: 'BMW M4 LMGT3', laps: 6, sessions: 2, layouts: 2 });
    expect(bmw.lastDrivenTimestamp).toBeGreaterThan(Date.parse('2026-06-02T00:00:00Z'));
    expect(undriven).toHaveLength(models.size - 2);
    expect(undriven.every(car => car.laps === 0 && car.lastDrivenTimestamp === null)).toBe(true);
    expect(undriven.map(car => car.model)).toEqual(undriven.map(car => car.model).toSorted((a, b) => a.localeCompare(b)));
    // The class split stands for every class whatever the filter.
    expect(gt3.classSplit).toEqual(queryCarsOverview(db).classSplit);
    const [gt3Share, hyperShare] = gt3.classSplit;
    expect(gt3Share).toMatchObject({ carClass: 'GT3', cars: models.size, carsDriven: 2, sessions: 3, laps: 15 });
    expect(gt3Share.km).toBeCloseTo(15 * 5.793, 6);
    expect(hyperShare).toMatchObject({ carClass: 'Hyper', cars: VEHICLE_MODELS.filter(vehicle => vehicle.carClass === 'Hyper').length,
      carsDriven: 1, sessions: 1, laps: 3 });
    expect(hyperShare.km).toBeCloseTo(3 * 5.793, 6);
    expect(gt3.classSplit.some(share => share.carClass === 'Safety Car')).toBe(false);
    expect(gt3.classSplit.slice(2).every(share => share.laps === 0)).toBe(true);

    const all = queryCarsOverview(db);
    expect(all.classes.slice(0, 2).map(group => [group.carClass, group.laps])).toEqual([['GT3', 15], ['Hyper', 3]]);
    expect(all.totals).toMatchObject({ carsDriven: 3, sessions: 4, laps: 18 });
    expect(all.classes.some(group => group.carClass === 'Safety Car')).toBe(false);
    // A class with no laps still lists its cars, after the driven classes.
    expect(all.classes.find(group => group.carClass === 'LMP3')).toMatchObject({ carsDriven: 0, laps: 0 });
  }));

  it('keeps a driven car the game list does not name', () => withDb(db => {
    insert(db, { id: 'mod', day: '2026/06/01', lapTime: 106, laps: 2, car: 'Some Mod Car', carClass: 'GT3' });
    const cars = queryCarsOverview(db, { carClass: 'GT3' }).classes[0].cars;
    expect(cars[0]).toMatchObject({ model: 'Some Mod Car', laps: 2 });
  }));

  it('gives each class its pace by driving day against its own layout targets', () => withDb(db => {
    const entries = Object.fromEntries([benchmark('Monza', 'GT3'), benchmark('Spa', 'GT3'), benchmark('Monza', 'Hyper')].map(entry => [entry.key, entry]));
    insert(db, { id: 'm1', day: '2026/06/01', lapTime: 106 });
    insert(db, { id: 'm2', day: '2026/06/01', lapTime: 104, car: 'Lexus RCF LMGT3' });
    insert(db, { id: 'm3', day: '2026/06/03', lapTime: 105 });
    insert(db, { id: 's1', day: '2026/06/04', lapTime: 102, venue: 'Spa', course: '' });
    insert(db, { id: 'm4', day: '2026/06/05', lapTime: 103 });
    insert(db, { id: 'wet', day: '2026/06/06', lapTime: 90, wet: true });
    insert(db, { id: 'h1', day: '2026/06/02', lapTime: 101, car: 'Ferrari 499P', carClass: 'Hyper' });

    const [hyper, gt3] = queryCarsOverview(db, { referenceEntries: entries }).pace;
    expect(hyper).toMatchObject({ carClass: 'Hyper', level: null, circuits: [] });
    expect(hyper.days).toHaveLength(1);
    expect(gt3).toMatchObject({ carClass: 'GT3', level: 103 });
    // The circuits the level counts: Monza with its best lap; Spa has one session only.
    expect(gt3.circuits).toEqual([{ sessions: 4, trackVenue: 'Monza', trackCourse: 'GP',
      best: { sessionId: 'm4', percentage: 103, lapTime: 103, track: 'Monza', layoutKey: 'monza_gp', car: 'BMW M4 LMGT3' } }]);
    // Two sessions on the first day: its best is the quicker one, and Monza has too few sessions for a level.
    expect(gt3.days.map(day => [day.day, day.sessions, day.best.percentage, day.level])).toEqual([
      ['2026/06/01', 2, 104, null],
      ['2026/06/03', 1, 105, 104],
      ['2026/06/04', 1, 102, 104], // one Spa session does not count yet
      ['2026/06/05', 1, 103, 103],
    ]);
    expect(gt3.days[0].best).toMatchObject({ sessionId: 'm2', car: 'Lexus RCF LMGT3', track: 'Monza', lapTime: 104 });
    // Every rated session in time order (m1 and m2 start together: the id settles it), each with the level after it.
    expect(gt3.sessions.map(session => [session.best.sessionId, session.best.percentage, session.level])).toEqual([
      ['m1', 106, null], ['m2', 104, null], ['m3', 105, 104], ['s1', 102, 104], ['m4', 103, 103],
    ]);
    expect(gt3.sessions.map(session => session.timestamp)).toEqual(gt3.sessions.map(session => session.timestamp).toSorted((a, b) => a - b));
    expect(gt3.sessions[3].best).toEqual({ sessionId: 's1', percentage: 102, lapTime: 102, track: 'Spa', layoutKey: 'spa_gp', car: 'BMW M4 LMGT3' });
    // The last session of a day leaves the class on that day's level.
    const lastOfDay = new Map(gt3.sessions.map(session => [new Date(session.timestamp).toISOString().slice(0, 10).replace(/-/g, '/'), session.level]));
    expect(gt3.days.map(day => lastOfDay.get(day.day))).toEqual(gt3.days.map(day => day.level));
    expect(hyper.sessions.map(session => session.best.sessionId)).toEqual(['h1']);

    // Each car keeps its best rated dry lap on any circuit; a wet lap and an unrated car have none.
    const cars = queryCarsOverview(db, { referenceEntries: entries, carClass: 'GT3' }).classes[0].cars;
    expect(cars.find(car => car.model === 'BMW M4 LMGT3')?.bestPace).toEqual({ sessionId: 's1', percentage: 102, lapTime: 102, track: 'Spa', layoutKey: 'spa_gp', car: 'BMW M4 LMGT3' });
    expect(cars.find(car => car.model === 'Lexus RCF LMGT3')?.bestPace).toMatchObject({ sessionId: 'm2', percentage: 104 });
    expect(cars.filter(car => car.laps === 0).every(car => car.bestPace === null)).toBe(true);
    expect(queryCarsOverview(db, { carClass: 'GT3' }).classes[0].cars.every(car => car.bestPace === null)).toBe(true);

    expect(queryCarsOverview(db, { referenceEntries: entries, carClass: 'Hyper' }).pace.map(pace => pace.carClass)).toEqual(['Hyper']);
    expect(queryCarsOverview(db).pace).toEqual([]);
  }));

  it('ranks the counted circuits of a class strongest first', () => withDb(db => {
    const entries = Object.fromEntries([benchmark('Monza', 'GT3'), benchmark('Spa', 'GT3')].map(entry => [entry.key, entry]));
    for (const [index, lapTime] of [106, 104, 103].entries()) insert(db, { id: `m${index}`, day: `2026/06/0${index + 1}`, lapTime });
    for (const [index, lapTime] of [102, 101, 105].entries()) {
      insert(db, { id: `s${index}`, day: `2026/07/0${index + 1}`, lapTime, venue: 'Spa', course: '', car: 'Lexus RCF LMGT3' });
    }
    const overview = queryCarsOverview(db, { referenceEntries: entries, carClass: 'GT3' });
    const [gt3] = overview.pace;
    expect(gt3.circuits.map(circuit => [circuit.best.track, circuit.sessions, circuit.best.percentage, circuit.best.sessionId, circuit.best.car]))
      .toEqual([['Spa', 3, 101, 's1', 'Lexus RCF LMGT3'], ['Monza', 3, 103, 'm2', 'BMW M4 LMGT3']]);
    // The level averages the same circuits.
    expect(gt3.level).toBe(102);
  }));

  it('gives each car its own pace level and the records it holds in its class', () => withDb(db => {
    const entries = Object.fromEntries([benchmark('Monza', 'GT3'), benchmark('Monza', 'Hyper')].map(entry => [entry.key, entry]));
    insert(db, { id: 'b1', day: '2026/06/01', lapTime: 106 });
    insert(db, { id: 'b2', day: '2026/06/02', lapTime: 104 });
    insert(db, { id: 'b3', day: '2026/06/03', lapTime: 105 });
    // Lexus ties the Monza record later: the earlier session keeps it. Two rated sessions give no level.
    insert(db, { id: 'l1', day: '2026/06/04', lapTime: 107, car: 'Lexus RCF LMGT3' });
    insert(db, { id: 'l2', day: '2026/06/05', lapTime: 104, car: 'Lexus RCF LMGT3' });
    // A faster Hypercar lap on the same layout holds the Hypercar record, not the GT3 one.
    insert(db, { id: 'h1', day: '2026/06/06', lapTime: 95, car: 'Ferrari 499P', carClass: 'Hyper' });
    // A wet lap holds a record.
    insert(db, { id: 'w1', day: '2026/06/07', lapTime: 140, venue: 'Spa', course: '', wet: true });
    // Two courses of a venue the app does not know are two layouts.
    insert(db, { id: 'u1', day: '2026/06/08', lapTime: 90, venue: 'Nowhere Ring', course: 'East' });
    insert(db, { id: 'u2', day: '2026/06/09', lapTime: 120, venue: 'Nowhere Ring', course: 'West', car: 'Lexus RCF LMGT3' });

    const cars = queryCarsOverview(db, { referenceEntries: entries }).classes.flatMap(group => group.cars);
    const byModel = (model: string) => cars.find(car => car.model === model);
    expect(byModel('BMW M4 LMGT3')).toMatchObject({ paceLevel: 104, records: 3 });
    expect(byModel('Lexus RCF LMGT3')).toMatchObject({ paceLevel: null, records: 1 });
    expect(byModel('Lexus RCF LMGT3')?.bestPace).toMatchObject({ sessionId: 'l2', percentage: 104 });
    expect(byModel('Ferrari 499P')).toMatchObject({ paceLevel: null, records: 1 });
    expect(cars.filter(car => car.laps === 0).every(car => car.records === 0 && car.paceLevel === null)).toBe(true);

    // The class filter keeps the GT3 records as they are.
    const gt3 = queryCarsOverview(db, { referenceEntries: entries, carClass: 'GT3' }).classes[0].cars;
    expect(gt3.find(car => car.model === 'BMW M4 LMGT3')).toMatchObject({ paceLevel: 104, records: 3 });
  }));
});
