import type { Database } from 'better-sqlite3';
import type { VehicleRecord } from '../../../shared/packageContract/index.js';
import type { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import type { CarCircuit, CarClassBest, CarDetail, CarFact, CarSession } from '../../../shared/types/cars/carDetail.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { carModelId, resolveVehicle, SAFETY_CAR_CLASS, VEHICLE_MODELS, type ResolvedVehicle } from '../../../shared/domain/vehicleMapping.js';
import { layoutRecordsSql, queryCarsOverview, queryClassPace } from './carQueries.js';
import type { SqlFragment } from './pageQueries.js';

export interface CarDetailOptions {
  revision?: string;
  referenceEntries?: Record<string, ReferenceLaptimeEntry>;
  /** The package's vehicle catalog records; none without a package. */
  vehicles?: readonly VehicleRecord[];
}

interface CarIdentity { carClass: string; model: string; }

/** The car an id names (`carModelId`): a car of the game list, else a driven car the list does not name; null when none. */
export function resolveCarId(db: Database, id: string): CarIdentity | null {
  const listed = VEHICLE_MODELS.find(row => row.carClass !== SAFETY_CAR_CLASS && carModelId(row.carClass, row.model) === id);
  if (listed) return { carClass: listed.carClass, model: listed.model };
  const driven = db.prepare(`SELECT DISTINCT car_class,car_type FROM session_summary_facts WHERE car_type<>'' AND laps_count>0`)
    .all() as Array<{ car_class: string; car_type: string }>;
  const match = driven.find(row => carModelId(row.car_class, row.car_type) === id);
  return match ? { carClass: match.car_class, model: match.car_type } : null;
}

const metres = (value: number): string => `${value.toFixed(2)} m`;

/** The catalog fields the page states, each with its unit. */
const FACTS: ReadonlyArray<{ label: string; hint?: string; read: (record: VehicleRecord) => string | undefined }> = [
  { label: 'Length', read: record => (record.dimensions ? metres(record.dimensions.lengthM) : undefined) },
  { label: 'Width', read: record => (record.dimensions ? metres(record.dimensions.widthM) : undefined) },
  { label: 'Height', read: record => (record.dimensions?.heightM !== undefined ? metres(record.dimensions.heightM) : undefined) },
  { label: 'Wheelbase', read: record => (record.handling?.wheelbaseM !== undefined ? metres(record.handling.wheelbaseM) : undefined) },
  { label: 'Steering ratio', hint: 'At the default steering setting',
    read: record => (record.handling?.steeringRatio !== undefined ? `${record.handling.steeringRatio.toFixed(1)}:1` : undefined) },
  { label: 'Wheel rotation', hint: 'Steering wheel, lock to lock, at the default steering setting',
    read: record => (record.handling?.defaultSteeringWheelRangeDeg !== undefined ? `${Math.round(record.handling.defaultSteeringWheelRangeDeg)}°` : undefined) },
  { label: 'Steering lock', hint: 'Road wheel angle to one side, at the default steering setting',
    read: record => (record.handling?.defaultSteeringLockDeg !== undefined ? `${record.handling.defaultSteeringLockDeg.toFixed(1)}°` : undefined) },
  { label: 'Hybrid deployment', hint: 'The range of the deployment settings, as the MFD labels them',
    read: record => (record.deploymentKw ? `${record.deploymentKw[0]}–${record.deploymentKw.at(-1)} kW` : undefined) },
];

/** A catalog record of the car: its vehicle ids (else its model) resolve to the car's model and class. */
function isRecordOf(record: VehicleRecord, car: CarIdentity): boolean {
  let resolved: ResolvedVehicle | null = null;
  for (const id of record.vehicleIds) {
    resolved = resolveVehicle(id);
    if (resolved) break;
  }
  resolved ??= resolveVehicle(record.model);
  if (!resolved) return record.model === car.model && record.carClass === car.carClass;
  return resolved.model === car.model && (resolved.carClass ?? record.carClass) === car.carClass;
}

/**
 * What the package's catalog states for the car. Its seasons and variants are separate records: a fact counts when
 * every record of the car states it with the same value, so nothing is picked from one season over another.
 */
function carFacts(vehicles: readonly VehicleRecord[], car: CarIdentity): CarFact[] {
  const records = vehicles.filter(record => isRecordOf(record, car));
  if (!records.length) return [];
  return FACTS.flatMap(({ label, hint, read }) => {
    const values = records.map(read);
    const value = values[0];
    return value !== undefined && values.every(other => other === value) ? [{ label, value, ...(hint ? { hint } : {}) }] : [];
  });
}

export interface LayoutRow { layout_key: string; track_venue: string; track_course: string; }
/** A layout as the records group it: its key, or venue and course for a track the definitions do not know. */
export const layoutGroup = (row: LayoutRow): string => (row.layout_key === 'unknown' ? JSON.stringify([row.track_venue, row.track_course]) : row.layout_key);

interface RecordRow extends LayoutRow { session_id: string; car_type: string; best_lap_time: number; }

function queryRecords(db: Database, scope: SqlFragment): Map<string, RecordRow> {
  const records = layoutRecordsSql(scope);
  const rows = db.prepare(records.sql).all(...records.values) as RecordRow[];
  return new Map(rows.map(row => [layoutGroup(row), row]));
}

interface CircuitRow extends LayoutRow { laps: number; sessions: number; last_driven: number; }

/**
 * Each layout driven in the car: its use, the car's best lap there, its best rated dry lap and the driver's class best
 * there. The bests take one rule (`layoutRecordsSql`), for the car and for its class, so a gap is 0 exactly where the
 * car holds the record or ties it.
 */
function queryCircuits(db: Database, car: CarIdentity, carScope: SqlFragment, ratedByLayout: ReadonlyMap<string, number>): CarCircuit[] {
  // The bare venue and course come from the row of the latest drive (SQLite's max() rule).
  const rows = db.prepare(`SELECT s.layout_key,s.track_venue,s.track_course,max(s.event_timestamp) last_driven,count(*) sessions,
      sum(s.laps_count) laps
    FROM session_summary_facts s WHERE s.car_type<>'' AND s.laps_count>0 AND ${carScope.sql}
    GROUP BY s.layout_key,CASE WHEN s.layout_key='unknown' THEN s.track_venue END,CASE WHEN s.layout_key='unknown' THEN s.track_course END`)
    .all(...carScope.values) as CircuitRow[];
  const carBests = queryRecords(db, carScope);
  const classBests = queryRecords(db, { sql: 's.car_class=?', values: [car.carClass] });
  const circuits = rows.map<CarCircuit>(row => {
    const group = layoutGroup(row);
    const best = carBests.get(group);
    const record = classBests.get(group);
    const classBest: CarClassBest | null = record
      ? { lapTime: record.best_lap_time, car: record.car_type, sessionId: record.session_id, isThisCar: record.car_type === car.model }
      : null;
    return {
      layoutKey: row.layout_key, trackVenue: row.track_venue, trackCourse: row.track_course,
      track: getDisplayTrackName(row.track_venue, row.track_course),
      laps: row.laps, sessions: row.sessions, lastDrivenTimestamp: row.last_driven,
      best: best ? { lapTime: best.best_lap_time, sessionId: best.session_id } : null,
      bestPacePercentage: row.layout_key === 'unknown' ? null : ratedByLayout.get(row.layout_key) ?? null,
      classBest,
      gapToClassBest: best && classBest ? Math.round((best.best_lap_time - classBest.lapTime) * 1000) / 1000 : null,
    };
  });
  return circuits.sort((a, b) => {
    if (a.bestPacePercentage !== null && b.bestPacePercentage !== null) return a.bestPacePercentage - b.bestPacePercentage || a.track.localeCompare(b.track);
    if (a.bestPacePercentage !== null || b.bestPacePercentage !== null) return a.bestPacePercentage !== null ? -1 : 1;
    return b.laps - a.laps || a.track.localeCompare(b.track);
  });
}

/** Twelve rows: the sessions card then stands as tall as the pace chart beside it. */
const LATEST_SESSIONS = 12;

function queryLatestSessions(db: Database, carScope: SqlFragment): CarSession[] {
  const rows = db.prepare(`SELECT s.session_id,s.event_timestamp,s.session_type,s.session_name,s.track_venue,s.track_course,s.layout_key,s.best_lap_time
    FROM session_summary_facts s WHERE s.car_type<>'' AND s.laps_count>0 AND ${carScope.sql}
    ORDER BY s.event_timestamp DESC,s.session_id DESC LIMIT ?`).all(...carScope.values, LATEST_SESSIONS) as Array<LayoutRow & {
      session_id: string; event_timestamp: number; session_type: string; session_name: string; best_lap_time: number | null;
    }>;
  return rows.map(row => ({ id: row.session_id, timestamp: row.event_timestamp, sessionType: row.session_type, sessionName: row.session_name,
    trackVenue: row.track_venue, trackCourse: row.track_course, layoutKey: row.layout_key,
    track: getDisplayTrackName(row.track_venue, row.track_course), bestLapTime: row.best_lap_time && row.best_lap_time > 0 ? row.best_lap_time : null }));
}

/**
 * One car's page, built here so the page does no arithmetic; null for an id that names no car. Its figures are the car
 * list's own (`queryCarsOverview`), and its pace is the class level's rule for this car alone (`queryClassPace`), so the
 * list and the page never disagree.
 */
export function queryCarDetail(db: Database, id: string, options: CarDetailOptions = {}): CarDetail | null {
  const identity = resolveCarId(db, id);
  if (!identity) return null;
  const entries = options.referenceEntries ?? {};
  const overview = queryCarsOverview(db, { carClass: identity.carClass, referenceEntries: entries });
  const classGroup = overview.classes.find(item => item.carClass === identity.carClass);
  const car = classGroup?.cars.find(item => item.model === identity.model);
  if (!classGroup || !car) return null;
  const carScope: SqlFragment = { sql: 's.car_class=? AND s.car_type=?', values: [identity.carClass, identity.model] };
  const { pace, layoutsByCar } = queryClassPace(db, entries, carScope);
  const ratedByLayout = new Map<string, number>();
  for (const layouts of layoutsByCar.values()) for (const [layout, group] of layouts) ratedByLayout.set(layout, group.bestPercentage);
  return {
    revision: options.revision ?? '', id, car,
    facts: carFacts(options.vehicles ?? [], identity),
    classCarsDriven: classGroup.carsDriven,
    pace: pace[0] ?? null,
    circuits: queryCircuits(db, identity, carScope, ratedByLayout),
    latestSessions: queryLatestSessions(db, carScope),
  };
}
