import type { Database as DatabaseType } from 'better-sqlite3';
import type { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import type { SessionCard } from '../../../shared/types/sessionSummaries.js';
import type { DashboardData, DashboardMetrics, DashboardTrends } from '../../../shared/types/dashboard.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import { averageQualifiedBenchmarkPace, calculateBenchmarkPace, createBenchmarkLookup, getPaceCategoryFromPercentage, type BenchmarkPaceGroup } from '../../../shared/domain/paceCategory.js';
import { createPaceCalculator } from '../../benchmarks/referenceLaptimes.js';
import { findLayoutBenchmark } from '../../../shared/domain/leaderboard.js';
import { CIRCUIT_SPECIFICATIONS } from '../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { classResult } from '../../../shared/domain/classResult.js';
import { knownCarClass, VEHICLE_CLASS_OPTIONS } from '../../../shared/domain/vehicleMapping.js';
import { querySessionPage, type SessionQuery } from './pageQueries.js';
import { rateSessionCard, ratedSessionsCte } from './readTimePace.js';
import { readSessionCards } from './cards.js';
import { notGuest } from './guestSessions.js';
import { querySessionWinsById } from './winsQueries.js';
import { queryDashboardGlobalFacts } from './dashboardGlobalFacts.js';

export interface DashboardQueryOptions extends SessionQuery { revision?: string; referenceEntries?: Record<string, ReferenceLaptimeEntry>; }

interface DashboardSummaryRow {
  id: string; track_venue: string; track_course: string; track_length: number | null;
  car_type: string; car_class: string; best_lap_time: number | null; best_lap_wet: number;
  time_string: string;
}

function emptyTrends(): DashboardTrends {
  return { hasData: false, driverName: 'Driver', latestOuting: null, todayActivity: null, recentPaceTrend: [], paceDelta: null,
    paceTrendDirection: 'none', paceTrendClass: null, recentCleanRate: null, recentConsistency: null, recentNetPositions: 0 };
}

function paceFor(row: DashboardSummaryRow, entries: Record<string, ReferenceLaptimeEntry>, findTrackEntries: ReturnType<typeof createBenchmarkLookup>['findTrackEntries']): { percentage: number; category: ReturnType<typeof getPaceCategoryFromPercentage> } | null {
  if (row.best_lap_wet || !row.best_lap_time || row.best_lap_time <= 0) return null;
  const spec = getCircuitSpecification(row.track_venue, row.track_course, null, null, null, row.track_length);
  const target = findLayoutBenchmark(entries, spec.layoutKey, row.car_class, findTrackEntries);
  return calculateBenchmarkPace(row.best_lap_time, target?.targets.alienSec);
}

/** Current targets are small lookup inputs; SQLite rates history and returns only grouped results. */
function benchmarkMetrics(db: DatabaseType, entries: Record<string, ReferenceLaptimeEntry>) {
  const rated = ratedSessionsCte(entries);
  if (!rated) return { average: null, best: [] as DashboardMetrics['bestTrackRefLaps'] };
  const groups = db.prepare(`${rated.sql}
    SELECT count(*) sessionCount,min(percentage) bestPercentage FROM rated GROUP BY layout_key,car_class`)
    .all(...rated.values) as BenchmarkPaceGroup[];
  const rows = db.prepare(`${rated.sql}, ranked AS (
    SELECT *,row_number() OVER(PARTITION BY track_venue,track_course ORDER BY percentage,timestamp,id) rank FROM rated
  ) SELECT * FROM ranked WHERE rank=1`).all(...rated.values) as Array<{
    id:string;track_venue:string;track_course:string;car_type:string;lap_time:number;percentage:number;
  }>;
  const best = new Map<string, DashboardMetrics['bestTrackRefLaps'][number]>();
  for (const row of rows) {
    const track = getDisplayTrackName(row.track_venue,row.track_course);
    const identity = JSON.stringify([row.track_venue,row.track_course]);
    if (!best.has(identity) || row.percentage < best.get(identity)!.percentage) best.set(identity, {
      sessionId:row.id,percentage:row.percentage,category:getPaceCategoryFromPercentage(row.percentage),
      lapTime:row.lap_time,track,trackVenue:row.track_venue,trackCourse:row.track_course,car:row.car_type,
    });
  }
  return {average:averageQualifiedBenchmarkPace(groups),best:[...best.values()].sort((a,b)=>a.percentage-b.percentage)};
}

/** Kilometres driven by the player: track length times laps; a session with no known track length adds none. */
export const DISTANCE_KM = 'coalesce(sum(s.track_length*s.laps_count),0)/1000.0';

function dashboardMetrics(db: DatabaseType, entries: Record<string, ReferenceLaptimeEntry>): DashboardMetrics {
  const totals = db.prepare(`
    SELECT count(*) sessions_count,coalesce(sum(s.laps_count),0) total_laps,coalesce(sum(s.clean_laps_count),0) clean_laps,
      coalesce(sum(s.driving_time_seconds),0) driving_seconds,coalesce(sum(s.pit_stops_count),0) pit_stops,
      ${DISTANCE_KM} distance_km
    FROM session_summary_facts s WHERE ${notGuest('s.session_id')}
  `).get() as { sessions_count: number; total_laps: number; clean_laps: number; driving_seconds: number; pit_stops: number; distance_km: number };
  const trackRows = db.prepare(`SELECT s.track_venue,s.track_course,coalesce(sum(s.laps_count),0) laps,
      ${DISTANCE_KM} km
    FROM session_summary_facts s GROUP BY s.track_venue,s.track_course`)
    .all() as Array<{ track_venue: string; track_course: string; laps: number; km: number }>;
  const trackMap = new Map<string, { track: string; trackVenue: string; trackCourse: string; laps: number; km: number }>();
  for (const row of trackRows) {
    const track = getDisplayTrackName(row.track_venue, row.track_course); if (!track) continue;
    const identity = JSON.stringify([row.track_venue,row.track_course]);
    const item = trackMap.get(identity) ?? { track, trackVenue: row.track_venue, trackCourse: row.track_course, laps: 0, km: 0 };
    item.laps += row.laps; item.km += row.km; trackMap.set(identity, item);
  }
  const carRows = db.prepare(`SELECT s.car_type car,coalesce(sum(s.laps_count),0) laps,
      ${DISTANCE_KM} km
    FROM session_summary_facts s
    WHERE s.car_type<>'' AND s.laps_count>0 GROUP BY s.car_type`).all() as Array<{ car: string; laps: number; km: number }>;
  const fastest = db.prepare(`SELECT s.track_venue,s.track_course,s.car_type,s.max_top_speed FROM session_summary_facts s WHERE s.max_top_speed IS NOT NULL ORDER BY s.max_top_speed DESC,s.timestamp ASC,s.rowid ASC LIMIT 1`)
    .get() as { track_venue: string; track_course: string; car_type: string; max_top_speed: number } | undefined;
  const maxTopSpeed = fastest?.max_top_speed ?? 0;
  const maxTopSpeedTrack = fastest ? getDisplayTrackName(fastest.track_venue, fastest.track_course) : '';
  const maxTopSpeedCar = fastest?.car_type ?? '';
  const typeRows = db.prepare(`SELECT s.session_type,s.session_name,s.position,count(*) n FROM session_summary_facts s WHERE ${notGuest('s.session_id')} GROUP BY s.session_type,s.session_name,s.position`).iterate() as IterableIterator<{ session_type: string; session_name: string; position: number | null; n:number }>;
  let practiceSessionsCount = 0; let qualifyingSessionsCount = 0; let raceSessionsCount = 0; let raceWinsCount = 0; let racePodiumsCount = 0;
  for (const row of typeRows) {
    if (row.session_type === 'Race') { raceSessionsCount+=row.n; if (row.position === 1) raceWinsCount+=row.n; if (row.position !== null && row.position > 0 && row.position <= 3) racePodiumsCount+=row.n; }
    else if (row.session_type === 'Qualifying') qualifyingSessionsCount+=row.n;
    else if (row.session_type === 'Practice') practiceSessionsCount+=row.n;
  }
  const benchmark = benchmarkMetrics(db,entries);
  const collectionRows = db.prepare(`
    SELECT DISTINCT f.layout_key, f.car_class
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.laps_count > 0 AND ${notGuest('f.session_id')}
  `).all() as Array<{ layout_key: string; car_class: string }>;
  const drivenLayouts = new Set<string>();
  const drivenClasses = new Set<string>();
  for (const row of collectionRows) {
    if (Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, row.layout_key)) drivenLayouts.add(row.layout_key);
    const canonicalClass = knownCarClass(row.car_class);
    if (canonicalClass) drivenClasses.add(canonicalClass);
  }
  const allLayoutEntries = Object.values(CIRCUIT_SPECIFICATIONS);
  const untriedLayouts = allLayoutEntries
    .filter(spec => !drivenLayouts.has(spec.layoutKey))
    .map(spec => spec.shortName)
    .sort((a, b) => a.localeCompare(b));
  const supportedClassesTotal = VEHICLE_CLASS_OPTIONS.filter(option => option.id !== 'All').length;
  const cleanPercentage = totals.total_laps > 0 ? Math.round((totals.clean_laps / totals.total_laps) * 1000) / 10 : 0;
  const average = benchmark.average;
  const collection = {
    layoutsDriven: drivenLayouts.size,
    layoutsTotal: allLayoutEntries.length,
    classesDriven: drivenClasses.size,
    classesTotal: supportedClassesTotal,
    untriedLayouts,
  };
  const globalFacts = queryDashboardGlobalFacts(db, {
    totalDistanceKm: totals.distance_km,
    maxTopSpeed,
    maxTopSpeedTrack,
    maxTopSpeedTrackVenue: fastest?.track_venue ?? '',
    maxTopSpeedTrackCourse: fastest?.track_course ?? '',
    maxTopSpeedCar,
    collection,
  });
  return {
    sessionsCount: totals.sessions_count,
    totalLaps: totals.total_laps, cleanLaps: totals.clean_laps, cleanLapsPercentage: cleanPercentage,
    totalDistanceKm: totals.distance_km, totalDrivingSeconds: totals.driving_seconds, maxTopSpeed, maxTopSpeedTrack,
    maxTopSpeedTrackVenue: fastest?.track_venue ?? '', maxTopSpeedTrackCourse: fastest?.track_course ?? '', maxTopSpeedCar,
    averageBenchmarkPacePercentage: average, averageBenchmarkPaceCategory: average === null ? null : getPaceCategoryFromPercentage(average),
    practiceSessionsCount, qualifyingSessionsCount, raceSessionsCount, raceWinsCount, racePodiumsCount, totalPitStops: totals.pit_stops,
    rankedTracks: [...trackMap.values()].sort((a, b) => b.laps - a.laps), rankedCars: carRows.sort((a, b) => b.laps - a.laps),
    bestTrackRefLaps: benchmark.best,
    collection,
    globalFacts,
  };
}

function dashboardTrends(db: DatabaseType, entries: Record<string, ReferenceLaptimeEntry>): DashboardTrends {
  const calculatePace = createPaceCalculator(entries);
  const { findTrackEntries } = createBenchmarkLookup(entries);
  const order = `s.timestamp DESC,CASE s.session_type WHEN 'Race' THEN 3 WHEN 'Qualifying' THEN 2 WHEN 'Practice' THEN 1 ELSE 0 END DESC,s.rowid DESC`;
  const driverName = (db.prepare(`SELECT s.driver_name FROM session_summary_facts s
    WHERE trim(s.driver_name)<>'' ORDER BY ${order} LIMIT 1`).get() as { driver_name: string } | undefined)?.driver_name ?? 'Driver';
  const validWhere = `s.is_empty=0 AND s.laps_count>0 AND s.best_lap_time>0`;
  const hydrate = (id: string): (SessionCard & { isEmpty: boolean }) | null => {
    const card = readSessionCards(db, [id])[0];
    return card ? rateSessionCard(card, calculatePace) : null;
  };
  const validRows = db.prepare(`SELECT s.session_id id,s.timestamp,s.time_string time_string FROM session_summary_facts s WHERE ${validWhere} ORDER BY ${order} LIMIT 5`)
    .all() as Array<{ id: string; timestamp: number; time_string: string }>;
  const newestValid = validRows[0];
  let latestId: string | undefined;
  if (newestValid) {
    const day = newestValid.time_string?.split(' ')[0] ?? '';
    if (day) {
      latestId = (db.prepare(`SELECT s.session_id id FROM session_summary_facts s
        WHERE ${validWhere} AND s.session_type='Race' AND s.session_day=? ORDER BY ${order} LIMIT 1`)
        .get(day) as { id: string } | undefined)?.id;
    }
    if (!latestId) {
      const newestMillis = newestValid.time_string ? new Date(newestValid.time_string.replace(/\//g, '-')).getTime() : 0;
      latestId = validRows.find(row => {
        if (row === newestValid) return false;
        const card = hydrate(row.id);
        if (card?.sessionType !== 'Race') return false;
        if (!row.time_string || !newestValid.time_string || !newestMillis) return true;
        return newestMillis - new Date(row.time_string.replace(/\//g, '-')).getTime() <= 7 * 24 * 60 * 60 * 1000;
      })?.id;
    }
    latestId ??= newestValid.id;
  } else {
    latestId = (db.prepare(`SELECT s.session_id id FROM session_summary_facts s
      WHERE s.session_type='Race' AND (coalesce(s.laps_count,0)>0 OR s.has_player=1)
      ORDER BY ${order} LIMIT 1`).get() as { id: string } | undefined)?.id ??
      (db.prepare(`SELECT s.session_id id FROM session_summary_facts s
        WHERE s.laps_count>0 OR s.has_player=1 ORDER BY ${order} LIMIT 1`)
        .get() as { id: string } | undefined)?.id ??
      (db.prepare(`SELECT s.session_id id FROM session_summary_facts s WHERE s.has_player=1 ORDER BY ${order} LIMIT 1`)
        .get() as { id: string } | undefined)?.id;
  }
  const latest = latestId ? hydrate(latestId) : null;
  if (!latest?.playerDriver) return { ...emptyTrends(), driverName };
  const player = latest.playerDriver;
  const trackName = getDisplayTrackName(latest.trackVenue, latest.trackCourse);
  const latestOuting: DashboardTrends['latestOuting'] = {
    id: latest.id, trackName, trackVenue: latest.trackVenue, trackCourse: latest.trackCourse,
    sessionType: latest.sessionType, timeString: latest.timeString, carType: player.carType, carClass: player.carClass,
    bestLapTime: player.bestLapTime,
    bestLapNumber: player.bestLapNumber, pacePercentage: player.bestLapPacePercentage, paceCategory: player.bestLapPaceCategory,
    bestLapWet: player.bestLapWet, ...classResult(player),
    driverOrdinal: player.driverOrdinal, bestLapOrdinal: player.bestLapOrdinal,
    lapsCount: player.lapsCount, hasReplay: Boolean(latest.matchingReplayFile),
    hasDuckDbTelemetry: Boolean(latest.duckdbFilename),
    finishStatus: player.finishStatus,
    sessionWins: querySessionWinsById(db, latest.id, entries),
  };
  const trendClass = player.carClass;
  const recentPaceTrend: DashboardTrends['recentPaceTrend'] = [];
  const trendRows = db.prepare(`SELECT s.session_id id,s.track_venue,s.track_course,s.track_length,
      s.car_type,s.car_class,s.best_lap_time,s.best_lap_wet,s.time_string
    FROM session_summary_facts s
    WHERE s.has_player=1 AND s.car_class=? AND s.best_lap_wet=0 AND s.best_lap_time>0 ORDER BY ${order}`)
    .iterate(trendClass) as IterableIterator<DashboardSummaryRow>;
  for (const row of trendRows) {
    const pace = paceFor(row, entries, findTrackEntries); if (!pace) continue;
    recentPaceTrend.push({ id: row.id, trackVenue: row.track_venue, trackCourse: row.track_course, carType: row.car_type,
      timeString: row.time_string, bestLapTime: row.best_lap_time, pacePercentage: pace.percentage, paceCategory: pace.category });
    if (recentPaceTrend.length === 6) break;
  }
  recentPaceTrend.reverse();
  const paceDelta = recentPaceTrend.length >= 2 ? Number((recentPaceTrend[0].pacePercentage - recentPaceTrend[recentPaceTrend.length - 1].pacePercentage).toFixed(2)) : null;
  const sessionDay = latest.timeString.split(' ')[0] ?? '';
  const dayRows = sessionDay ? db.prepare(`SELECT count(*) sessions_count,coalesce(sum(s.laps_count),0) laps,
      ${DISTANCE_KM} km
    FROM session_summary_facts s
    WHERE s.session_day=? AND ${notGuest('s.session_id')}`).get(sessionDay) as { sessions_count: number; laps: number; km: number } : null;
  const recentIds = (db.prepare(`SELECT session_id id FROM session_summary_facts s WHERE ${notGuest('s.session_id')} ORDER BY ${order} LIMIT 8`).all() as Array<{ id: string }>).map(value => value.id);
  const recentMetrics = recentIds.length ? (() => {
    const placeholders = recentIds.map(() => '?').join(',');
    const lapCounts = db.prepare(`SELECT sum(primary_lap_count) total,sum(primary_valid_lap_count) valid FROM session_summary_facts
      WHERE session_id IN (${placeholders})`)
      .get(...recentIds) as { total: number; valid: number };
    const sessionStats = db.prepare(`SELECT avg(s.consistency_score) consistency,
        coalesce(sum(s.position_gain),0) net_positions
      FROM session_summary_facts s WHERE s.session_id IN (${placeholders})`)
      .get(...recentIds) as { consistency: number | null; net_positions: number };
    return { ...lapCounts, ...sessionStats };
  })() : null;
  const cleanRate = recentMetrics?.total ? Number(((recentMetrics.valid / recentMetrics.total) * 100).toFixed(1)) : null;
  const direction = paceDelta === null ? 'none' : paceDelta >= 0.3 ? 'improving' : paceDelta <= -0.3 ? 'declining' : 'steady';
  return { hasData: true, driverName, latestOuting, todayActivity: dayRows ? { sessionDay, sessionsCount: dayRows.sessions_count, lapsCount: dayRows.laps, distanceKm: Number(dayRows.km.toFixed(1)) } : null,
    recentPaceTrend, paceDelta, paceTrendDirection: direction, paceTrendClass: trendClass || null,
    recentCleanRate: cleanRate, recentConsistency: recentMetrics?.consistency === null || recentMetrics?.consistency === undefined ? null : Number(recentMetrics.consistency.toFixed(1)),
    recentNetPositions: recentMetrics?.net_positions ?? 0 };
}

export function queryCompactDashboard(db: DatabaseType, options: DashboardQueryOptions): DashboardData {
  const entries = options.referenceEntries ?? {};
  const sessions = querySessionPage(db, options);
  const metrics = dashboardMetrics(db, entries);
  const trends = dashboardTrends(db, entries);
  const tracks = db.prepare('SELECT DISTINCT track_venue,track_course FROM sessions ORDER BY track_venue,track_course')
    .all() as Array<{ track_venue: string; track_course: string }>;
  const trackOptions = tracks.map(row => ({
    track: getDisplayTrackName(row.track_venue, row.track_course),
    trackVenue: row.track_venue,
    trackCourse: row.track_course,
  })).filter(option => option.track).sort((a, b) => a.track.localeCompare(b.track) || a.trackVenue.localeCompare(b.trackVenue) || a.trackCourse.localeCompare(b.trackCourse));
  const emptyCount = (db.prepare('SELECT count(*) count FROM sessions WHERE is_empty=1').get() as { count: number }).count;
  const replayCount = (db.prepare('SELECT count(*) count FROM sessions WHERE recording_name IS NOT NULL').get() as { count: number }).count;
  return { revision: options.revision ?? '', metrics, trends, tracks: trackOptions, emptyCount, replayCount,
    sessions: sessions.sessions, total: sessions.total, page: sessions.page, pageSize: sessions.pageSize };
}

