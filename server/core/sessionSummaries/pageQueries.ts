import type { Database } from 'better-sqlite3';
import type { SessionProgressionPoint } from '../../../shared/types/index.js';
import { CIRCUIT_SPECIFICATIONS } from '../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { computeTheoreticalBest, computeTheoreticalGap } from '../../../shared/domain/timing/lapTimes.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { rateSessionCard } from './readTimePace.js';
import { createPaceCalculator } from '../../benchmarks/referenceLaptimes.js';
import { readSessionCards } from './cards.js';
import { SETTINGS_FIELDS, WEATHER_FIELDS } from '../sessionRows/specs.js';
import { group } from '../sessionRows/reader.js';

export interface SessionQuery {
  track?: string; car?: string; carClass?: string; sessionType?: string;
  trackVenue?: string; trackCourse?: string;
  hideEmpty?: boolean; hasReplay?: boolean; search?: string; sort?: string;
  page?: number; pageSize?: number;
  playerCar?: string;
}

export interface SqlFragment { sql: string; values: (string | number)[]; }

export function carClassMatch(targetClass?: string): SqlFragment {
  if (!targetClass || targetClass === 'All') return { sql: '1=1', values: [] };
  return { sql: 'f.driver_class = ?', values: [targetClass] };
}

/** The session's own driver: the player, or the primary driver of a session without one. */
const PLAYER_DRIVER = '(f.is_player=1 OR (s.player_driver_name IS NULL AND f.driver_ordinal=coalesce(s.primary_driver_ordinal,0)))';

/** Lower case without accents, so "Portimao" finds "Portimão". */
const foldAccents = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** All values are parameters; only fixed SQL fragments enter the query. */
export function sessionWhere(options: SessionQuery): { sql: string; values: (string | number)[] } {
  const parts: string[] = []; const values: (string | number)[] = [];
  if ((options.trackVenue && options.trackVenue !== 'All') || (options.track && options.track !== 'All')) {
    const venue = options.trackVenue && options.trackVenue !== 'All' ? options.trackVenue : options.track!;
    const course = options.trackVenue && options.trackVenue !== 'All' ? (options.trackCourse ?? '') : '';
    const layout = getCircuitSpecification(venue, course).layoutKey;
    if (Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, layout)) { parts.push('s.layout_key = ?'); values.push(layout); }
    else { parts.push("s.layout_key='unknown' AND s.track_venue = ? AND s.track_course = ?"); values.push(venue, course); }
  }
  if (options.sessionType && options.sessionType !== 'All') {
    parts.push('s.session_type = ?');
    values.push(options.sessionType);
  }
  if (options.hideEmpty) parts.push('s.is_empty = 0');
  if (options.hasReplay) parts.push('s.recording_name IS NOT NULL');
  if (options.carClass && options.carClass !== 'All') {
    const classMatch = carClassMatch(options.carClass);
    if (classMatch.sql !== '1=1') {
      parts.push(`EXISTS (SELECT 1 FROM session_drivers f WHERE f.session_id=s.id AND ${PLAYER_DRIVER} AND ${classMatch.sql})`);
      values.push(...classMatch.values);
    }
  }
  if (options.car && options.car !== 'All') {
    parts.push(`EXISTS (SELECT 1 FROM session_drivers f WHERE f.session_id=s.id AND ${PLAYER_DRIVER} AND f.vehicle_id IN (SELECT vehicle_id FROM vehicles WHERE instr(car_model,lower(?))>0))`);
    values.push(options.car);
  }
  if (options.playerCar && options.playerCar !== 'All') { parts.push('s.player_car_type=?'); values.push(options.playerCar); }
  if (options.search?.trim()) {
    // The layouts whose short name (the name the app shows) holds the query: "Le Mans" finds Circuit de la Sarthe sessions.
    const query = foldAccents(options.search.trim());
    const layouts = Object.values(CIRCUIT_SPECIFICATIONS).filter(spec => foldAccents(spec.shortName).includes(query)).map(spec => spec.layoutKey);
    parts.push(`(instr(lower(s.track_venue),lower(?))>0 OR instr(lower(s.track_course),lower(?))>0 OR instr(lower(s.filename),lower(?))>0
      OR instr(lower(coalesce(s.player_car_type,'')),lower(?))>0 OR instr(lower(coalesce(s.player_driver_name,'')),lower(?))>0
      OR instr(lower(s.session_type),lower(?))>0 OR instr(lower(s.session_name),lower(?))>0
      OR instr(lower(coalesce(s.weather_string,'')),lower(?))>0${layouts.length ? ` OR s.layout_key IN (${layouts.map(() => '?').join(',')})` : ''})`);
    values.push(...Array<string>(8).fill(options.search.trim()), ...layouts);
  }
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', values };
}

export function querySessionPage(db: Database, options: SessionQuery) {
  const page = Math.max(1, options.page ?? 1); const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 25));
  const where = sessionWhere(options);
  const targets: Array<{ layout_key: string; car_class: string; alien_sec: number }> = [];
  if (options.sort === 'pace-asc' || options.sort === 'pace-desc') {
    const refs = db.prepare('SELECT track_name,car_class,data_json FROM reference_laptimes ORDER BY track_name,car_class').all() as Array<{ track_name: string; car_class: string; data_json: string }>;
    for (const ref of refs) {
      const layoutKey = getCircuitSpecification(ref.track_name).layoutKey;
      const entry = JSON.parse(ref.data_json) as { targets?: { alienSec?: number } };
      if (layoutKey !== 'unknown' && entry.targets?.alienSec && entry.targets.alienSec > 0) {
        targets.push({ layout_key: layoutKey, car_class: ref.car_class, alien_sec: entry.targets.alienSec });
      }
    }
  }
  const paceSort = options.sort === 'pace-asc' || options.sort === 'pace-desc';
  const targetCte = targets.length ? `WITH benchmark_targets(layout_key,car_class,alien_sec) AS (VALUES ${targets.map(() => '(?,?,?)').join(',')})` : paceSort ? 'WITH benchmark_targets(layout_key,car_class,alien_sec) AS (SELECT NULL,NULL,NULL WHERE 0)' : '';
  const targetValues = targets.flatMap(target => [target.layout_key, target.car_class, target.alien_sec]);
  const paceJoin = paceSort ? `LEFT JOIN session_drivers pace_driver ON pace_driver.session_id=s.id AND pace_driver.is_player=1
    LEFT JOIN benchmark_targets bt ON bt.layout_key=s.layout_key AND bt.car_class=pace_driver.driver_class` : '';
  const positionJoin = options.sort === 'pos-asc' ? 'LEFT JOIN session_drivers player_row ON player_row.session_id=s.id AND player_row.driver_ordinal=s.player_driver_ordinal' : '';
  const paceExpr = "CASE WHEN coalesce(pace_driver.best_lap_wet,0)=0 AND pace_driver.best_lap_time>0 AND bt.alien_sec>0 THEN pace_driver.best_lap_time*100.0/bt.alien_sec END";
  const order = options.sort === 'date-asc' ? 's.timestamp ASC,s.id ASC' : options.sort === 'pos-asc'
    ? "coalesce(nullif(player_row.class_position,0),player_row.position,9999) ASC,s.timestamp DESC,s.id DESC"
    : options.sort === 'lap-asc' ? "coalesce(s.player_best_lap_time,999999999) ASC,s.timestamp DESC,s.id DESC" : 's.timestamp DESC,s.id DESC';
  const finalOrder = paceSort ? `${paceExpr} IS NULL ASC,${paceExpr} ${options.sort === 'pace-asc' ? 'ASC' : 'DESC'},s.timestamp DESC,s.id DESC` : order;
  return db.transaction(() => {
    const total = (db.prepare(`SELECT count(*) n FROM sessions s ${where.sql}`).get(...where.values) as { n: number }).n;
    const rows = db.prepare(`${targetCte} SELECT s.id FROM sessions s ${paceJoin} ${positionJoin} ${where.sql} ORDER BY ${finalOrder} LIMIT ? OFFSET ?`)
      .all(...targetValues,...where.values,pageSize,(page-1)*pageSize) as Array<{id: string}>;
    const calculatePace = createPaceCalculator();
    return { sessions: readSessionCards(db, rows.map(row => row.id)).map(card => rateSessionCard(card, calculatePace)), total, page, pageSize };
  })();
}

interface ProgressionRow {
  id: string; timestamp: number; track_venue: string; track_course: string; session_type: string; session_name: string;
  time_string: string; driver_name: string; car_type: string; car_class: string; declared_laps_count:number; clean_laps_count: number;
  best_lap_time: number|null; best_s1: number|null; best_s2: number|null; best_s3: number|null;
  avg_lap_time: number|null; top3_average: number|null; consistency_score: number|null;
  has_lap_rows:number; guest:number;
}

/** Every progression point of the scope, oldest first: the chart's personal-best line, ranges and totals need the whole history. */
export function queryProgression(db: Database, options: SessionQuery): SessionProgressionPoint[] {
  const where = sessionWhere(options);
  const join = `LEFT JOIN session_drivers d ON d.session_id=s.id AND d.driver_ordinal=s.primary_driver_ordinal
    LEFT JOIN drivers dn ON dn.driver_id=d.driver_id LEFT JOIN vehicles v ON v.vehicle_id=d.vehicle_id`;
  const rows = db.prepare(`SELECT s.id,s.timestamp,s.track_venue,s.track_course,s.session_type,s.session_name,
    a.time_string,${[...WEATHER_FIELDS, ...SETTINGS_FIELDS].map(field => `s.${field.col}`).join(',')},
    dn.name driver_name,v.car_type,d.driver_class car_class,coalesce(d.declared_laps_count,0) declared_laps_count,d.clean_laps_count,
    d.best_lap_time,d.best_s1,d.best_s2,d.best_s3,d.avg_lap_time,d.top3_average,d.consistency_score,
    EXISTS(SELECT 1 FROM session_laps l WHERE l.session_id=s.id AND l.driver_ordinal=d.driver_ordinal) has_lap_rows,
    EXISTS(SELECT 1 FROM guest_sessions g WHERE g.session_id=s.id) guest
    FROM sessions s ${join} JOIN session_summary_facts a ON a.session_id=s.id ${where.sql}
    ORDER BY s.timestamp ASC,s.id ASC`).all(...where.values) as Array<ProgressionRow & Record<string, unknown>>;
  return rows.map((r): SessionProgressionPoint => {
    const theoreticalBest=computeTheoreticalBest(r.best_s1,r.best_s2,r.best_s3);
    return {sessionId:r.id,timestamp:r.timestamp,timeString:r.time_string,sessionType:r.session_type,sessionName:r.session_name,
      trackVenue:r.track_venue,trackCourse:r.track_course,displayTrack:getDisplayTrackName(r.track_venue,r.track_course),
      weather:group(r,WEATHER_FIELDS) as SessionProgressionPoint['weather'] | undefined, settings:group(r,SETTINGS_FIELDS),
      carType:r.car_type || 'Unknown Car',carClass:r.car_class || 'General',driverName:r.driver_name || 'Unknown',bestLapTime:r.best_lap_time ?? null,bestS1:r.best_s1 ?? null,bestS2:r.best_s2 ?? null,bestS3:r.best_s3 ?? null,
      theoreticalBest,theoreticalGap:computeTheoreticalGap(r.best_lap_time,theoreticalBest),cleanLapsCount:r.clean_laps_count ?? 0,
      declaredLapsCount:r.declared_laps_count ?? 0,avgLapTime:r.has_lap_rows ? r.avg_lap_time : null,top3Average:r.top3_average ?? null,consistencyScore:r.consistency_score ?? null,
      ...(r.guest ? {guest:true} : {})};
  });
}
