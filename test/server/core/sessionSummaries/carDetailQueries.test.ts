import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { VehicleRecord } from '../../../../shared/packageContract/index.js';
import type { DetailedSession, LapData, ReferenceLaptimeEntry } from '../../../../shared/types/index.js';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { upsertSession } from '../../../../server/core/dbSessionStore.js';
import { queryCarDetail } from '../../../../server/core/sessionSummaries/carDetailQueries.js';
import { queryCarsOverview } from '../../../../server/core/sessionSummaries/carQueries.js';
import { carModelId, SAFETY_CAR_CLASS, VEHICLE_MODELS } from '../../../../shared/domain/vehicleMapping.js';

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
const entries = Object.fromEntries([benchmark('Monza', 'GT3'), benchmark('Monza (curvagrande)', 'GT3'), benchmark('Spa', 'GT3')]
  .map(entry => [entry.key, entry]));

function withDb(run: (db: Database.Database) => void): void {
  const db = new Database(':memory:');
  try { initDbSchema(db); run(db); } finally { db.close(); }
}

/** BMW and Lexus on two Monza layouts and Spa, a Hypercar at Monza and the Oreca in both of its classes. */
function seed(db: Database.Database): void {
  insert(db, { id: 'b1', day: '2026/06/01', lapTime: 106 });
  insert(db, { id: 'b2', day: '2026/06/02', lapTime: 104, laps: 3 });
  insert(db, { id: 'b3', day: '2026/06/03', lapTime: 105 });
  // The Lexus ties the Monza record later: the earlier session keeps it.
  insert(db, { id: 'l1', day: '2026/06/04', lapTime: 104, car: 'Lexus RCF LMGT3' });
  insert(db, { id: 'l2', day: '2026/06/05', lapTime: 101, car: 'Lexus RCF LMGT3', venue: 'Spa', course: '' });
  insert(db, { id: 'b4', day: '2026/06/06', lapTime: 102.5, venue: 'Spa', course: '' });
  insert(db, { id: 'b5', day: '2026/06/07', lapTime: 103, course: 'Curva Grande Circuit' });
  insert(db, { id: 'b6', day: '2026/06/08', lapTime: 140, venue: 'Spa', course: '', wet: true });
  insert(db, { id: 'b7', day: '2026/06/09', lapTime: 107 });
  // A faster car of another class on the same layout holds its own class's record only.
  insert(db, { id: 'h1', day: '2026/06/10', lapTime: 95, car: 'Ferrari 499P', carClass: 'Hyper' });
  insert(db, { id: 'o1', day: '2026/06/11', lapTime: 110, laps: 2, car: 'Oreca 07', carClass: 'LMP2' });
  insert(db, { id: 'e1', day: '2026/06/12', lapTime: 111, laps: 5, car: 'Oreca 07', carClass: 'LMP2_ELMS', venue: 'Spa', course: '' });
}

const BMW = carModelId('GT3', 'BMW M4 LMGT3');

const record = (id: string, model: string, carClass: string, extra: Partial<VehicleRecord>): VehicleRecord =>
  ({ id, model, carClass, vehicleIds: [`TEST_${id.toUpperCase()}`], ...extra });

describe('car detail queries', () => {
  it('gives every car of the list its own id, the Oreca once per class', () => {
    const cars = VEHICLE_MODELS.filter(row => row.carClass !== SAFETY_CAR_CLASS);
    const ids = new Map(cars.map(row => [carModelId(row.carClass, row.model), `${row.carClass}/${row.model}`]));
    expect(ids.size).toBe(new Set(cars.map(row => `${row.carClass}/${row.model}`)).size);
    expect(carModelId('LMP2', 'Oreca 07')).toBe('lmp2-oreca-07');
    expect(carModelId('LMP2_ELMS', 'Oreca 07')).toBe('lmp2-elms-oreca-07');
    expect(carModelId('GT3', 'Chevrolet Corvette Z06 LMGT3.R')).toBe('gt3-chevrolet-corvette-z06-lmgt3-r');
  });

  it("states the list's own figures for the car", () => withDb(db => {
    seed(db);
    const listed = queryCarsOverview(db, { referenceEntries: entries }).classes.flatMap(group => group.cars);
    for (const [carClass, model] of [['GT3', 'BMW M4 LMGT3'], ['GT3', 'Lexus RCF LMGT3'], ['LMP2', 'Oreca 07'], ['LMP2_ELMS', 'Oreca 07']]) {
      const detail = queryCarDetail(db, carModelId(carClass, model), { referenceEntries: entries });
      expect(detail?.car).toEqual(listed.find(car => car.carClass === carClass && car.model === model));
    }
    const bmw = queryCarDetail(db, BMW, { referenceEntries: entries, revision: 'r1' })!;
    expect(bmw).toMatchObject({ id: BMW, revision: 'r1', car: { laps: 9, sessions: 7, layouts: 3, records: 2, paceLevel: 104 } });
    expect(bmw.circuits.reduce((sum, circuit) => sum + circuit.laps, 0)).toBe(bmw.car.laps);
    expect(bmw.circuits.reduce((sum, circuit) => sum + circuit.sessions, 0)).toBe(bmw.car.sessions);
    // The class best is the car's own on exactly the circuits its records count.
    expect(bmw.circuits.filter(circuit => circuit.classBest?.isThisCar)).toHaveLength(bmw.car.records);
  }));

  it('compares each circuit with the class best, layouts apart, strongest first', () => withDb(db => {
    seed(db);
    const bmw = queryCarDetail(db, BMW, { referenceEntries: entries })!;
    expect(bmw.circuits.map(circuit => [circuit.layoutKey, circuit.laps, circuit.sessions, circuit.best, circuit.bestPacePercentage,
      circuit.classBest, circuit.gapToClassBest])).toEqual([
      // Another car holds the Spa best; the wet session counts as a session but its lap is not rated.
      ['spa_gp', 2, 2, { lapTime: 102.5, sessionId: 'b4' }, 102.5, { lapTime: 101, car: 'Lexus RCF LMGT3', sessionId: 'l2', isThisCar: false }, 1.5],
      // Curva Grande is its own layout, never mixed with the GP circuit.
      ['monza_curvagrande', 1, 1, { lapTime: 103, sessionId: 'b5' }, 103, { lapTime: 103, car: 'BMW M4 LMGT3', sessionId: 'b5', isThisCar: true }, 0],
      // The Hypercar's faster Monza lap is no GT3 record.
      ['monza_gp', 6, 4, { lapTime: 104, sessionId: 'b2' }, 104, { lapTime: 104, car: 'BMW M4 LMGT3', sessionId: 'b2', isThisCar: true }, 0],
    ]);
    expect(bmw.circuits[0]).toMatchObject({ trackVenue: 'Spa', track: 'Spa' });
    expect(bmw.circuits[2].lastDrivenTimestamp).toBe(bmw.car.lastDrivenTimestamp);

    // A tie leaves the record to the earlier session: the Lexus is level with it, and not the holder.
    const lexus = queryCarDetail(db, carModelId('GT3', 'Lexus RCF LMGT3'), { referenceEntries: entries })!;
    expect(lexus.circuits.find(circuit => circuit.layoutKey === 'monza_gp')).toMatchObject({ gapToClassBest: 0,
      classBest: { car: 'BMW M4 LMGT3', sessionId: 'b2', isThisCar: false } });
    expect(lexus.circuits.find(circuit => circuit.layoutKey === 'spa_gp')?.classBest?.isThisCar).toBe(true);
  }));

  it("gives the car's pace by the class rule for this car alone, and its latest sessions", () => withDb(db => {
    seed(db);
    const bmw = queryCarDetail(db, BMW, { referenceEntries: entries })!;
    expect(bmw.pace).toMatchObject({ carClass: 'GT3', level: 104 });
    expect(bmw.pace?.circuits.map(circuit => circuit.best.sessionId)).toEqual(['b2']);
    expect(bmw.pace?.days.every(day => day.best.car === 'BMW M4 LMGT3')).toBe(true);
    expect(bmw.pace?.days.map(day => day.day)).toEqual(['2026/06/01', '2026/06/02', '2026/06/03', '2026/06/06', '2026/06/07', '2026/06/09']);
    // The sessions are this car's own too, and end on the car's level.
    expect(bmw.pace?.sessions.length).toBe(bmw.pace?.days.reduce((sum, day) => sum + day.sessions, 0));
    expect(bmw.pace?.sessions.every(session => session.best.car === 'BMW M4 LMGT3')).toBe(true);
    expect(bmw.pace?.sessions.at(-1)?.level).toBe(104);
    expect(bmw.latestSessions.map(session => session.id)).toEqual(['b7', 'b6', 'b5', 'b4', 'b3', 'b2', 'b1']);
    expect(bmw.latestSessions[0]).toMatchObject({ sessionType: 'Practice', sessionName: 'P1', layoutKey: 'monza_gp', track: 'Monza', bestLapTime: 107 });

    // Without benchmarks nothing is rated.
    const unrated = queryCarDetail(db, BMW)!;
    expect(unrated.pace).toBeNull();
    expect(unrated.circuits.every(circuit => circuit.bestPacePercentage === null)).toBe(true);
    expect(unrated.circuits.map(circuit => circuit.layoutKey)).toEqual(['monza_gp', 'spa_gp', 'monza_curvagrande']);
  }));

  it('returns the twelve latest sessions of a car, newest first', () => withDb(db => {
    seed(db);
    for (let day = 10; day <= 20; day += 1) insert(db, { id: `z${day}`, day: `2026/07/${day}`, lapTime: 108 });
    const ids = queryCarDetail(db, BMW, { referenceEntries: entries })!.latestSessions.map(session => session.id);
    expect(ids).toHaveLength(12);
    expect(ids.slice(0, 3)).toEqual(['z20', 'z19', 'z18']);
    expect(ids.at(-1)).toBe('b7');
  }));

  it('keeps the Oreca of each class apart', () => withDb(db => {
    seed(db);
    const lmp2 = queryCarDetail(db, 'lmp2-oreca-07')!;
    expect(lmp2.car).toMatchObject({ carClass: 'LMP2', model: 'Oreca 07', laps: 2, sessions: 1 });
    expect(lmp2.circuits.map(circuit => circuit.layoutKey)).toEqual(['monza_gp']);
    expect(lmp2.latestSessions.map(session => session.id)).toEqual(['o1']);
    const elms = queryCarDetail(db, 'lmp2-elms-oreca-07')!;
    expect(elms.car).toMatchObject({ carClass: 'LMP2_ELMS', laps: 5 });
    expect(elms.circuits.map(circuit => circuit.layoutKey)).toEqual(['spa_gp']);
  }));

  it('counts the cars of the class the driver has driven', () => withDb(db => {
    seed(db);
    // BMW and Lexus in GT3; the Oreca alone in each of its classes.
    expect(queryCarDetail(db, BMW)!.classCarsDriven).toBe(2);
    expect(queryCarDetail(db, 'lmp2-oreca-07')!.classCarsDriven).toBe(1);
    expect(queryCarDetail(db, carModelId('Hyper', 'Ferrari 499P'))!.classCarsDriven).toBe(1);
  }));

  it('answers for a car never driven and nothing for an unknown id', () => withDb(db => {
    seed(db);
    const ford = queryCarDetail(db, carModelId('GT3', 'Ford Mustang LMGT3'), { referenceEntries: entries });
    expect(ford).toMatchObject({ car: { model: 'Ford Mustang LMGT3', laps: 0, records: 0 }, facts: [], pace: null, circuits: [], latestSessions: [] });
    expect(queryCarDetail(db, 'gt3-no-such-car')).toBeNull();
    expect(queryCarDetail(db, carModelId(SAFETY_CAR_CLASS, 'Porsche 992S Pace Car'))).toBeNull();
    // A driven car the list does not name has its page too.
    insert(db, { id: 'mod', day: '2026/06/13', lapTime: 120, car: 'Some Mod Car' });
    expect(queryCarDetail(db, 'gt3-some-mod-car')?.car).toMatchObject({ model: 'Some Mod Car', laps: 1 });
  }));

  it("states only the facts every catalog record of the car agrees on", () => withDb(db => {
    const handling = { wheelbaseM: 2.92, steeringRatio: 12, defaultSteeringWheelRangeDeg: 480, defaultSteeringLockDeg: 20 };
    const vehicles = [
      record('bmw25', 'BMW M4 LMGT3', 'GT3', { dimensions: { lengthM: 4.89, widthM: 2.04, heightM: 1.2 }, handling }),
      record('bmw26', 'BMW M4 LMGT3', 'GT3', { dimensions: { lengthM: 4.89, widthM: 2.04 }, handling }),
      record('ferrari', 'Ferrari 499P', 'Hyper', { deploymentKw: [0, 20, 40, 200] }),
      record('oreca', 'Oreca 07', 'LMP2_ELMS', { dimensions: { lengthM: 4.75, widthM: 1.9 } }),
    ];
    const facts = (id: string) => queryCarDetail(db, id, { vehicles })!.facts;
    // The 2026 record leaves the height out: no height.
    expect(facts(BMW)).toEqual([
      { label: 'Length', value: '4.89 m' }, { label: 'Width', value: '2.04 m' }, { label: 'Wheelbase', value: '2.92 m' },
      { label: 'Steering ratio', value: '12.0:1', hint: 'At the default steering setting' },
      { label: 'Wheel rotation', value: '480°', hint: 'Steering wheel, lock to lock, at the default steering setting' },
      { label: 'Steering lock', value: '20.0°', hint: 'Road wheel angle to one side, at the default steering setting' },
    ]);
    expect(facts(carModelId('Hyper', 'Ferrari 499P'))).toEqual([
      { label: 'Hybrid deployment', value: '0–200 kW', hint: 'The range of the deployment settings, as the MFD labels them' },
    ]);
    expect(facts('lmp2-elms-oreca-07').map(fact => fact.value)).toEqual(['4.75 m', '1.90 m']);
    expect(facts('lmp2-oreca-07')).toEqual([]);
    expect(queryCarDetail(db, BMW)!.facts).toEqual([]);
  }));
});
