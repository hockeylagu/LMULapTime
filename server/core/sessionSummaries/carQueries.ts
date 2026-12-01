import type { Database } from 'better-sqlite3';
import type { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import type { CarClassCircuit, CarClassGroup, CarClassPace, CarPaceLap, CarsOverview, CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { averageQualifiedBenchmarkPace, MIN_BENCHMARK_PACE_SESSIONS, type BenchmarkPaceGroup } from '../../../shared/domain/paceCategory.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { SAFETY_CAR_CLASS, VEHICLE_CLASS_OPTIONS, VEHICLE_MODELS } from '../../../shared/domain/vehicleMapping.js';
import { DISTANCE_KM } from './dashboardQueries.js';
import type { SqlFragment } from './pageQueries.js';
import { ratedSessionsCte } from './readTimePace.js';

export interface CarsQueryOptions { carClass?: string; revision?: string; referenceEntries?: Record<string, ReferenceLaptimeEntry>; }

const CLASS_ORDER = VEHICLE_CLASS_OPTIONS.map(option => option.id);
/** The selector's class order; a class it does not list comes last. */
const classOrder = (carClass: string): number => { const index = CLASS_ORDER.indexOf(carClass); return index < 0 ? CLASS_ORDER.length : index; };

/** One car: the same model name can stand in two classes (the Oreca 07 of LMP2 and LMP2 ELMS). */
const identity = (group: string, model: string): string => JSON.stringify([group, model]);

interface CarRow { car_class: string; car_type: string; sessions: number; laps: number; km: number; layouts: number; last_driven: number | null; }

/**
 * Every car of the game (`VEHICLE_MODELS`) with the player's totals, by class, for every class: the page's class
 * filter picks from these, and the class split reads them all. A driven car the list does not name (a mod) keeps its
 * own entry, so the totals stay those of the sessions.
 */
function queryClassGroups(db: Database): CarClassGroup[] {
  const cars = new Map<string, CarSummary>();
  for (const vehicle of VEHICLE_MODELS) {
    if (vehicle.carClass === SAFETY_CAR_CLASS) continue;
    cars.set(identity(vehicle.carClass, vehicle.model), { model: vehicle.model, carClass: vehicle.carClass, sessions: 0, laps: 0, km: 0, layouts: 0,
      lastDrivenTimestamp: null, bestPace: null, paceLevel: null, records: 0 });
  }
  const rows = db.prepare(`SELECT s.car_class,s.car_type,count(*) sessions,sum(s.laps_count) laps,${DISTANCE_KM} km,
      count(DISTINCT s.layout_key) layouts,max(s.event_timestamp) last_driven
    FROM session_summary_facts s WHERE s.car_type<>'' AND s.laps_count>0
    GROUP BY s.car_class,s.car_type`).all() as CarRow[];
  for (const row of rows) {
    cars.set(identity(row.car_class, row.car_type), { model: row.car_type, carClass: row.car_class, sessions: row.sessions, laps: row.laps,
      km: row.km, layouts: row.layouts, lastDrivenTimestamp: row.last_driven, bestPace: null, paceLevel: null, records: 0 });
  }
  const groups = new Map<string, CarClassGroup>();
  for (const car of cars.values()) {
    let group = groups.get(car.carClass);
    if (!group) groups.set(car.carClass, group = { carClass: car.carClass, carsDriven: 0, sessions: 0, laps: 0, km: 0, cars: [] });
    group.cars.push(car);
    if (car.laps > 0) group.carsDriven++;
    group.sessions += car.sessions; group.laps += car.laps; group.km += car.km;
  }
  for (const group of groups.values()) group.cars.sort((a, b) => b.laps - a.laps || a.model.localeCompare(b.model));
  return [...groups.values()].sort((a, b) => b.laps - a.laps || classOrder(a.carClass) - classOrder(b.carClass));
}

interface RatedRow {
  id: string; timestamp: number; session_day: string; track_venue: string; track_course: string; car_type: string;
  layout_key: string; car_class: string; lap_time: number; percentage: number;
}

const ratedLap = (row: RatedRow): CarPaceLap => ({ sessionId: row.id, percentage: row.percentage, lapTime: row.lap_time,
  track: getDisplayTrackName(row.track_venue, row.track_course), layoutKey: row.layout_key, car: row.car_type });

/** Adds a rated session to its layout's group: one more session, and the best percentage so far. */
function addToLayout(layouts: Map<string, BenchmarkPaceGroup>, row: RatedRow): void {
  const layout = layouts.get(row.layout_key) ?? { sessionCount: 0, bestPercentage: row.percentage };
  layout.sessionCount++;
  layout.bestPercentage = Math.min(layout.bestPercentage, row.percentage);
  layouts.set(row.layout_key, layout);
}

/**
 * The layouts a class's level counts (`MIN_BENCHMARK_PACE_SESSIONS` or more rated sessions) with the class's best
 * rated lap on each, strongest first; ties by track name. `bests` holds that best row by `layout_key`.
 */
function countedCircuits(layouts: Map<string, BenchmarkPaceGroup>, bests: Map<string, RatedRow>): CarClassCircuit[] {
  const circuits: CarClassCircuit[] = [];
  for (const [key, layout] of layouts) {
    const row = bests.get(key);
    if (!row || layout.sessionCount < MIN_BENCHMARK_PACE_SESSIONS) continue;
    circuits.push({ sessions: layout.sessionCount, best: ratedLap(row), trackVenue: row.track_venue, trackCourse: row.track_course });
  }
  return circuits.sort((a, b) => a.best.percentage - b.best.percentage || a.best.track.localeCompare(b.best.track));
}

export interface ClassPaceResult {
  pace: CarClassPace[];
  /** By `identity`: each car's best rated lap. */
  bestByCar: Map<string, CarPaceLap>;
  /** By `identity`: each car's rated sessions grouped by layout, for its own level. */
  layoutsByCar: Map<string, Map<string, BenchmarkPaceGroup>>;
}

/**
 * Each class's benchmark pace by driving day and by rated session: the day's (or session's) best rated lap, and the
 * class level after it. The level is the dashboard's average benchmark pace (`averageQualifiedBenchmarkPace`) over the
 * sessions up to that day or session, so the last one is today's figure. Layouts never mix: every session is rated against its own layout's target. The same rows
 * give each car its best rated lap and its layout groups (by `identity`), for the car's own level. Scoped to one car,
 * the class's pace is that car's own.
 */
export function queryClassPace(db: Database, entries: Record<string, ReferenceLaptimeEntry>, scope: SqlFragment): ClassPaceResult {
  const bestByCar = new Map<string, CarPaceLap>();
  const layoutsByCar = new Map<string, Map<string, BenchmarkPaceGroup>>();
  const rated = ratedSessionsCte(entries);
  if (!rated) return { pace: [], bestByCar, layoutsByCar };
  const rows = db.prepare(`${rated.sql} SELECT s.* FROM rated s WHERE ${scope.sql} ORDER BY s.car_class,s.session_day,s.timestamp,s.id`)
    .iterate(...rated.values, ...scope.values) as IterableIterator<RatedRow>;
  const classes = new Map<string, { layouts: Map<string, BenchmarkPaceGroup>; bests: Map<string, RatedRow>; pace: CarClassPace }>();
  for (const row of rows) {
    let entry = classes.get(row.car_class);
    if (!entry) classes.set(row.car_class, entry = { layouts: new Map(), bests: new Map(), pace: { carClass: row.car_class, level: null, circuits: [], days: [], sessions: [] } });
    addToLayout(entry.layouts, row);
    if (row.percentage < (entry.bests.get(row.layout_key)?.percentage ?? Infinity)) entry.bests.set(row.layout_key, row);
    const session = { timestamp: row.timestamp, best: ratedLap(row), level: averageQualifiedBenchmarkPace(entry.layouts.values()) };
    entry.pace.sessions.push(session);
    let day = entry.pace.days.at(-1);
    if (day?.day !== row.session_day) entry.pace.days.push(day = { day: row.session_day, sessions: 0, best: session.best, level: null });
    day.sessions++;
    if (row.percentage < day.best.percentage) day.best = session.best;
    day.level = session.level;
    const car = identity(row.car_class, row.car_type);
    if (row.percentage < (bestByCar.get(car)?.percentage ?? Infinity)) bestByCar.set(car, ratedLap(row));
    let carLayouts = layoutsByCar.get(car);
    if (!carLayouts) layoutsByCar.set(car, carLayouts = new Map<string, BenchmarkPaceGroup>());
    addToLayout(carLayouts, row);
  }
  const byClass = [...classes.values()].map(({ layouts, bests, pace }) => ({ ...pace, level: pace.days.at(-1)?.level ?? null,
    circuits: countedCircuits(layouts, bests) }))
    .sort((a, b) => classOrder(a.carClass) - classOrder(b.carClass));
  return { pace: byClass, bestByCar, layoutsByCar };
}

/**
 * The player's record of each layout and class within `scope`, as rows (session_id, car_class, car_type, layout_key,
 * track_venue, track_course, best_lap_time). The record is the fastest best lap there in any car of the class and any
 * condition, as the gold personal best (`markPagePersonalBests`); ties go to the earlier session. A known layout is
 * its `layout_key`; an unknown one is its venue and course, as `personalBestScope` and `trackWhere` scope a personal
 * best. Scoped to one car, the rows are that car's own bests by layout.
 */
export function layoutRecordsSql(scope: SqlFragment): SqlFragment {
  return { sql: `SELECT session_id,car_class,car_type,layout_key,track_venue,track_course,best_lap_time FROM (
      SELECT s.session_id,s.car_class,s.car_type,s.layout_key,s.track_venue,s.track_course,s.best_lap_time,
        row_number() OVER (PARTITION BY s.car_class,s.layout_key,
          CASE WHEN s.layout_key='unknown' THEN s.track_venue END,CASE WHEN s.layout_key='unknown' THEN s.track_course END
        ORDER BY s.best_lap_time,s.timestamp,s.session_id) record_rank
      FROM session_summary_facts s WHERE s.has_player=1 AND s.best_lap_time>0 AND s.car_type<>'' AND ${scope.sql}
    ) WHERE record_rank=1`, values: scope.values };
}

/** How many layouts each car holds the player's record on (`layoutRecordsSql`), by `identity`. */
function queryRecordsByCar(db: Database, scope: SqlFragment): Map<string, number> {
  const records = layoutRecordsSql(scope);
  const rows = db.prepare(`SELECT car_class,car_type,count(*) records FROM (${records.sql}) GROUP BY car_class,car_type`)
    .all(...records.values) as Array<{ car_class: string; car_type: string; records: number }>;
  return new Map(rows.map(row => [identity(row.car_class, row.car_type), row.records]));
}

/** The car list and its usage dashboard for one class or all, built here so the page does no arithmetic. */
export function queryCarsOverview(db: Database, options: CarsQueryOptions = {}): CarsOverview {
  const carClass = options.carClass || 'All';
  const scope: SqlFragment = carClass === 'All' ? { sql: '1=1', values: [] } : { sql: 's.car_class=?', values: [carClass] };
  const groups = queryClassGroups(db);
  const classSplit = groups.map(group => ({ carClass: group.carClass, cars: group.cars.length, carsDriven: group.carsDriven,
    sessions: group.sessions, laps: group.laps, km: group.km }));
  const classes = carClass === 'All' ? groups : groups.filter(group => group.carClass === carClass);
  const { pace, bestByCar, layoutsByCar } = queryClassPace(db, options.referenceEntries ?? {}, scope);
  const recordsByCar = queryRecordsByCar(db, scope);
  for (const car of classes.flatMap(group => group.cars)) {
    const key = identity(car.carClass, car.model);
    car.bestPace = bestByCar.get(key) ?? null;
    const layouts = layoutsByCar.get(key);
    car.paceLevel = layouts ? averageQualifiedBenchmarkPace(layouts.values()) : null;
    car.records = recordsByCar.get(key) ?? 0;
  }
  const totals = { cars: 0, carsDriven: 0, sessions: 0, laps: 0, km: 0 };
  for (const group of classes) {
    totals.cars += group.cars.length; totals.carsDriven += group.carsDriven;
    totals.sessions += group.sessions; totals.laps += group.laps; totals.km += group.km;
  }
  return { revision: options.revision ?? '', totals, classes, classSplit, pace };
}
