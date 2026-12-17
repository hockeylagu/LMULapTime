import type { Database as DatabaseType } from 'better-sqlite3';
import type { DetailedSession, ReferenceLaptimeEntry, SessionWins } from '../../../shared/types/index.js';
import type { LapConditionGroup } from '../../../shared/domain/lapConditions.js';
import { CIRCUIT_SPECIFICATIONS } from '../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { classResult } from '../../../shared/domain/classResult.js';
import { lapConditionGroup } from '../../../shared/domain/lapConditions.js';
import { selectCleanLapCandidates } from '../../../shared/domain/lapComparison.js';
import { findLayoutBenchmark } from '../../../shared/domain/leaderboard.js';
import { calculateBenchmarkPace, createBenchmarkLookup } from '../../../shared/domain/paceCategory.js';
import { computeConditionStintMetrics } from '../../../shared/domain/sessionWins/lapStints.js';
import {
  evaluateSessionWins,
  MIN_CLEAN_RACE_LAPS,
  type HistoricalSessionFact,
  type SessionConditionFacts,
  type SessionOpponentFact,
  type SessionRivalFact,
  type SessionWinsSessionFact,
} from '../../../shared/domain/sessionWins/evaluateSessionWins.js';
import { isGuestSession, notGuest } from './guestSessions.js';
import { isSessionSummaryReady } from './store.js';

interface ConditionRow {
  session_id: string;
  condition_group: string;
  clean_count: number;
  clean_time_sum: number;
  clean_time_square_sum: number;
  best_lap_time: number | null;
  best_s1: number | null;
  best_s2: number | null;
  best_s3: number | null;
  fastest_three_count: number;
  fastest_three_time_sum: number;
  longest_clean_run: number;
  best_ten_lap_avg: number | null;
}

interface FactRow {
  session_id: string;
  timestamp: number;
  time_string: string;
  session_type: DetailedSession['sessionType'];
  session_name: string;
  layout_key: string;
  car_class: string;
  car_type: string;
  position: number | null;
  position_gain: number | null;
  finish_status: string;
  laps_count: number;
  max_top_speed: number | null;
  driving_time_seconds: number;
  best_lap_time: number | null;
  best_lap_wet: number;
  has_wet_laps: number;
}

interface RivalRow {
  kind: 'driver' | 'ghost';
  driver_name: string | null;
  target_time: number;
  beaten_time: number | null;
  beaten_session_id: string | null;
  set_at: number;
}

function consistencyFromSums(count: number, sum: number, squareSum: number): number | null {
  if (count <= 0 || sum <= 0) return null;
  if (count === 1) return 100;
  const mean = sum / count;
  const variance = Math.max(0, squareSum / count - mean * mean);
  const stdDev = Math.sqrt(variance);
  const score = Math.max(0, Math.min(100, (1 - stdDev / mean) * 100));
  return parseFloat(score.toFixed(1));
}

function toConditionFact(row: ConditionRow): SessionConditionFacts {
  const group: LapConditionGroup = row.condition_group === 'wet' ? 'wet' : 'dry';
  return {
    conditionGroup: group,
    cleanCount: row.clean_count,
    bestLapTime: row.best_lap_time,
    bestS1: row.best_s1,
    bestS2: row.best_s2,
    bestS3: row.best_s3,
    top3Average: row.fastest_three_count === 3
      ? parseFloat((row.fastest_three_time_sum / 3).toFixed(3))
      : null,
    consistencyScore: consistencyFromSums(row.clean_count, row.clean_time_sum, row.clean_time_square_sum),
    longestCleanRun: row.longest_clean_run ?? 0,
    bestTenLapAvg: row.best_ten_lap_avg ?? null,
  };
}

function conditionFactsFromLaps(laps: DetailedSession['drivers'][number]['laps']): SessionConditionFacts[] {
  const clean = selectCleanLapCandidates(laps ?? []);
  const cleanSet = new Set(clean);
  const stints = computeConditionStintMetrics(laps ?? [], cleanSet);
  const groups: LapConditionGroup[] = ['dry', 'wet'];
  const result: SessionConditionFacts[] = [];
  for (const group of groups) {
    const eligible = clean.filter(l => lapConditionGroup(l) === group);
    if (!eligible.length) continue;
    const times = eligible.map(l => l.lapTime as number).sort((a, b) => a - b);
    const sum = times.reduce((a, b) => a + b, 0);
    const sqSum = times.reduce((a, b) => a + b * b, 0);
    const minSector = (key: 's1' | 's2' | 's3') =>
      eligible.reduce<number | null>((acc, lap) =>
        lap[key] !== null && lap[key] > 0 && (acc === null || lap[key] < acc) ? lap[key] : acc, null);
    result.push({
      conditionGroup: group,
      cleanCount: times.length,
      bestLapTime: times[0] ?? null,
      bestS1: minSector('s1'),
      bestS2: minSector('s2'),
      bestS3: minSector('s3'),
      top3Average: times.length >= 3 ? parseFloat(((times[0] + times[1] + times[2]) / 3).toFixed(3)) : null,
      consistencyScore: consistencyFromSums(times.length, sum, sqSum),
      longestCleanRun: stints[group].longestCleanRun,
      bestTenLapAvg: stints[group].bestTenLapAvg,
    });
  }
  return result;
}

function queryRivalFact(db: DatabaseType, sessionId: string, layoutKey: string, carClass: string, carType: string): SessionRivalFact | null {
  if (!layoutKey || layoutKey === 'unknown' || !carClass) return null;
  const row = db.prepare(`
    SELECT kind, driver_name, target_time, beaten_time, beaten_session_id, set_at
    FROM rival_targets
    WHERE layout_key = ? AND car_class = ? AND (car_type = '' OR lower(trim(car_type)) = lower(trim(?)))
      AND (beaten_session_id = ? OR status = 'active')
    ORDER BY CASE WHEN beaten_session_id = ? THEN 0 ELSE 1 END, id DESC
    LIMIT 1
  `).get(layoutKey, carClass, carType, sessionId, sessionId) as RivalRow | undefined;
  if (!row) return null;
  return {
    kind: row.kind,
    driverName: row.driver_name,
    targetTime: row.target_time,
    beatenTime: row.beaten_time,
    beatenSessionId: row.beaten_session_id,
    setAt: row.set_at,
  };
}

function queryEarlierFacts(
  db: DatabaseType,
  sessionId: string,
  layoutKey: string,
  carClass: string,
  referenceEntries: Record<string, ReferenceLaptimeEntry>
): HistoricalSessionFact[] {
  const factRows = db.prepare(`
    SELECT f.session_id, f.timestamp, f.time_string, f.session_type, f.session_name,
      f.layout_key, f.car_class, f.car_type, f.position, f.position_gain, f.finish_status,
      f.laps_count, f.max_top_speed, f.driving_time_seconds,
      f.best_lap_time, f.best_lap_wet,
      EXISTS (
        SELECT 1 FROM sessions s
        JOIN session_driver_condition_summaries c
          ON c.session_id = s.id AND c.driver_ordinal = s.primary_driver_ordinal
        WHERE s.id = f.session_id AND c.condition_group = 'wet' AND c.clean_count > 0
      ) AS has_wet_laps
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.session_id != ? AND ${notGuest('f.session_id')}
  `).all(sessionId) as FactRow[];

  const raceExtraMap = new Map<string, { lapsLed: number; isClean: boolean }>();
  const raceExtraRows = db.prepare(`
    SELECT d.session_id, COALESCE(d.laps_led_count, 0) AS laps_led, f.laps_count,
      EXISTS (
        SELECT 1 FROM session_events e
        WHERE e.session_id = d.session_id AND e.driver_ordinal = d.driver_ordinal
          AND (e.kind = 'incident' OR e.kind = 'penalty' OR (e.kind = 'trackLimit' AND e.limit_action = 'Warning'))
      ) AS has_dirty
    FROM session_summary_facts f
    JOIN sessions s ON s.id = f.session_id
    JOIN session_drivers d ON d.session_id = f.session_id AND d.driver_ordinal = s.primary_driver_ordinal
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND f.finish_status LIKE 'Finished%'
      AND f.session_id != ? AND ${notGuest('f.session_id')}
  `).all(sessionId) as Array<{ session_id: string; laps_led: number; laps_count: number; has_dirty: number }>;
  for (const row of raceExtraRows) {
    raceExtraMap.set(row.session_id, {
      lapsLed: row.laps_led,
      isClean: row.laps_count >= MIN_CLEAN_RACE_LAPS && row.has_dirty === 0,
    });
  }

  const condBySession = new Map<string, SessionConditionFacts[]>();
  if (layoutKey && layoutKey !== 'unknown' && carClass) {
    const condRows = db.prepare(`
      SELECT c.session_id, c.condition_group, c.clean_count, c.clean_time_sum, c.clean_time_square_sum,
        c.best_lap_time, c.best_s1, c.best_s2, c.best_s3,
        c.fastest_three_count, c.fastest_three_time_sum,
        c.longest_clean_run, c.best_ten_lap_avg
      FROM session_summary_facts f
      JOIN sessions s ON s.id = f.session_id
      JOIN session_driver_condition_summaries c
        ON c.session_id = f.session_id AND c.driver_ordinal = s.primary_driver_ordinal
      WHERE f.has_player = 1 AND f.layout_key = ? AND f.car_class = ? AND f.session_id != ?
        AND ${notGuest('f.session_id')}
    `).all(layoutKey, carClass, sessionId) as ConditionRow[];

    for (const row of condRows) {
      const list = condBySession.get(row.session_id);
      const fact = toConditionFact(row);
      if (list) list.push(fact);
      else condBySession.set(row.session_id, [fact]);
    }
  }

  let alienSec: number | null = null;
  if (layoutKey && layoutKey !== 'unknown' && carClass && Object.keys(referenceEntries).length > 0) {
    const { findTrackEntries } = createBenchmarkLookup(referenceEntries);
    alienSec = findLayoutBenchmark(referenceEntries, layoutKey, carClass, findTrackEntries)?.targets.alienSec ?? null;
  }

  return factRows.map(row => {
    const inScope = row.layout_key === layoutKey && row.car_class === carClass;
    const pace = inScope && !row.best_lap_wet && alienSec
      ? calculateBenchmarkPace(row.best_lap_time, alienSec)
      : null;
    return {
      sessionId: row.session_id,
      timestamp: row.timestamp,
      timeString: row.time_string,
      sessionType: row.session_type,
      sessionName: row.session_name,
      layoutKey: row.layout_key,
      carClass: row.car_class,
      carType: row.car_type,
      position: row.position,
      positionGain: row.position_gain,
      finishStatus: row.finish_status || null,
      lapsCount: row.laps_count,
      lapsLedCount: raceExtraMap.get(row.session_id)?.lapsLed ?? 0,
      isCleanRace: raceExtraMap.get(row.session_id)?.isClean ?? false,
      maxTopSpeed: row.max_top_speed,
      drivingTimeSeconds: row.driving_time_seconds,
      bestLapTime: row.best_lap_time,
      bestLapWet: Boolean(row.best_lap_wet),
      hasWetLaps: row.has_wet_laps === 1,
      paceCategory: pace?.category ?? null,
      conditions: condBySession.get(row.session_id) ?? [],
    };
  });
}

/**
 * Computes SessionWins for a loaded DetailedSession (Session Detail page).
 */
export function querySessionWinsForDetail(
  db: DatabaseType,
  session: DetailedSession,
  referenceEntries: Record<string, ReferenceLaptimeEntry> = {}
): SessionWins | null {
  const markedPlayers = session.drivers.filter(d => d.isPlayer);
  const player = session.playerDriver ?? (markedPlayers.length === 1 ? markedPlayers[0] : undefined);
  if (!player) return null;

  const historyReady = isSessionSummaryReady(db);
  const guest = isGuestSession(db, session.id);
  const recordingName = typeof session.matchingReplayFile === 'string'
    ? session.matchingReplayFile
    : session.matchingReplayFile?.name ?? null;
  const spec = getCircuitSpecification(session.trackVenue, session.trackCourse, null, recordingName, null, session.trackLengthMeters);
  const layoutKey = Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, spec.layoutKey) ? spec.layoutKey : 'unknown';

  const uniqueClasses = new Set(session.drivers.map(d => d.carClass).filter(Boolean));
  const isMultiClass = uniqueClasses.size > 1;
  const byClass = isMultiClass && Boolean(player.classPosition && player.classPosition > 0);
  const res = classResult(player);

  const playerLaps = player.laps ?? [];
  const completedLaps = playerLaps.length > 0
    ? playerLaps.filter(l => l.lapTime !== null && l.lapTime > 0).length
    : (player.declaredLapsCount ?? 0);
  const cleanLaps = selectCleanLapCandidates(playerLaps).length;
  const conditions = conditionFactsFromLaps(playerLaps);

  const opponents: SessionOpponentFact[] = session.sessionType === 'Qualifying' || session.sessionType === 'Race'
    ? session.drivers
        .filter(d => d !== player)
        .map(d => ({
          carClass: d.carClass,
          position: classResult(d).position,
          bestLapTime: d.bestLapTime,
          finishStatus: d.finishStatus,
        }))
    : [];

  let paceCategory = player.bestLapPaceCategory ?? null;
  let pacePercentage = player.bestLapPacePercentage ?? null;
  if (!paceCategory && !player.bestLapWet && player.bestLapTime && layoutKey !== 'unknown' && player.carClass && Object.keys(referenceEntries).length > 0) {
    const { findTrackEntries } = createBenchmarkLookup(referenceEntries);
    const alienSec = findLayoutBenchmark(referenceEntries, layoutKey, player.carClass, findTrackEntries)?.targets.alienSec ?? null;
    const pace = calculateBenchmarkPace(player.bestLapTime, alienSec);
    if (pace) {
      paceCategory = pace.category;
      pacePercentage = pace.percentage;
    }
  }

  const current: SessionWinsSessionFact = {
    sessionId: session.id,
    timestamp: session.timestamp,
    timeString: session.timeString,
    sessionType: session.sessionType,
    sessionName: session.sessionName,
    layoutKey,
    layoutName: spec.shortName,
    carClass: player.carClass,
    carType: player.carType,
    isPlayer: true,
    isGuest: guest,
    isMultiClass,
    position: res.position > 0 ? res.position : null,
    byClass,
    overallPosition: byClass && player.position > 0 ? player.position : null,
    gridPosition: res.gridPosition,
    positionGain: res.positionGain,
    finishStatus: player.finishStatus ?? null,
    lapsCount: completedLaps,
    cleanLapsCount: cleanLaps,
    bestLapTime: player.bestLapTime,
    bestLapNumber: player.bestLapNumber ?? null,
    bestLapWet: Boolean(player.bestLapWet),
    paceCategory,
    pacePercentage,
    incidentsCount: player.incidents?.length ?? 0,
    trackLimitWarningsCount: player.trackLimits?.filter(l => l.action === 'Warning').length ?? 0,
    penaltiesCount: player.penalties?.length ?? 0,
    lapsLedCount: player.lapsLedCount ?? 0,
    maxTopSpeed: playerLaps.reduce<number | null>((acc, l) => l.topSpeed && (acc === null || l.topSpeed > acc) ? l.topSpeed : acc, null),
    drivingTimeSeconds: playerLaps.reduce((sum, l) => sum + (l.lapTime && l.lapTime > 0 ? l.lapTime : 0), 0),
    distanceKm: session.trackLengthMeters ? (session.trackLengthMeters * completedLaps) / 1000 : null,
    conditions,
    opponents,
    rival: historyReady && !guest ? queryRivalFact(db, session.id, layoutKey, player.carClass, player.carType) : null,
  };

  const earlier = historyReady && !guest
    ? queryEarlierFacts(db, session.id, layoutKey, player.carClass, referenceEntries)
    : [];

  return evaluateSessionWins({ current, earlier, historyReady });
}

interface DashboardDriverRow {
  driver_ordinal: number;
  position: number;
  class_position: number | null;
  grid_position: number | null;
  class_grid_position: number | null;
  position_gain: number | null;
  class_position_gain: number | null;
  finish_status: string | null;
  best_lap_time: number | null;
  best_lap_number: number | null;
  best_lap_wet: number | null;
  laps_count: number | null;
  clean_laps_count: number | null;
  laps_led_count: number | null;
  max_top_speed: number | null;
  driving_time_seconds: number | null;
  driver_class: string | null;
  car_type: string | null;
}

/**
 * Computes SessionWins for a session ID using compact indexed tables (Dashboard latest outing).
 */
export function querySessionWinsById(
  db: DatabaseType,
  sessionId: string,
  referenceEntries: Record<string, ReferenceLaptimeEntry> = {}
): SessionWins | null {
  const sessionRow = db.prepare(`
    SELECT id, timestamp, time_string, session_type, session_name, layout_key,
      track_venue, track_course, track_length_meters, recording_name, primary_driver_ordinal
    FROM sessions WHERE id = ?
  `).get(sessionId) as {
    id: string; timestamp: number; time_string: string | null;
    session_type: DetailedSession['sessionType']; session_name: string;
    layout_key: string; track_venue: string; track_course: string;
    track_length_meters: number | null; recording_name: string | null;
    primary_driver_ordinal: number | null;
  } | undefined;
  if (!sessionRow || sessionRow.primary_driver_ordinal === null) return null;

  const driver = db.prepare(`
    SELECT d.driver_ordinal, d.position, d.class_position, d.grid_position, d.class_grid_position,
      d.position_gain, d.class_position_gain, d.finish_status, d.best_lap_time, d.best_lap_number,
      d.best_lap_wet, d.laps_count, d.clean_laps_count, d.laps_led_count, d.max_top_speed,
      d.driving_time_seconds, d.driver_class, v.car_type
    FROM session_drivers d
    LEFT JOIN vehicles v ON v.vehicle_id = d.vehicle_id
    WHERE d.session_id = ? AND d.driver_ordinal = ? AND d.is_player = 1
  `).get(sessionId, sessionRow.primary_driver_ordinal) as DashboardDriverRow | undefined;
  if (!driver) return null;

  const historyReady = isSessionSummaryReady(db);
  const guest = isGuestSession(db, sessionId);
  const spec = getCircuitSpecification(sessionRow.track_venue, sessionRow.track_course, null, sessionRow.recording_name, null, sessionRow.track_length_meters);
  const layoutKey = Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, sessionRow.layout_key)
    ? sessionRow.layout_key
    : (Object.prototype.hasOwnProperty.call(CIRCUIT_SPECIFICATIONS, spec.layoutKey) ? spec.layoutKey : 'unknown');

  const classCount = (db.prepare(`
    SELECT COUNT(DISTINCT driver_class) AS n FROM session_drivers WHERE session_id = ? AND driver_class IS NOT NULL AND driver_class != ''
  `).get(sessionId) as { n: number }).n;
  const isMultiClass = classCount > 1;
  const byClass = isMultiClass && Boolean(driver.class_position && driver.class_position > 0);
  const res = classResult({
    position: driver.position,
    classPosition: driver.class_position ?? undefined,
    gridPosition: driver.grid_position,
    classGridPosition: driver.class_grid_position,
    positionGain: driver.position_gain,
    classPositionGain: driver.class_position_gain,
  });

  const condRows = db.prepare(`
    SELECT session_id, condition_group, clean_count, clean_time_sum, clean_time_square_sum,
      best_lap_time, best_s1, best_s2, best_s3, fastest_three_count, fastest_three_time_sum,
      longest_clean_run, best_ten_lap_avg
    FROM session_driver_condition_summaries
    WHERE session_id = ? AND driver_ordinal = ?
  `).all(sessionId, driver.driver_ordinal) as ConditionRow[];
  const conditions = condRows.map(toConditionFact);

  const eventCounts = db.prepare(`
    SELECT
      SUM(CASE WHEN kind = 'incident' THEN 1 ELSE 0 END) AS incidents,
      SUM(CASE WHEN kind = 'trackLimit' AND limit_action = 'Warning' THEN 1 ELSE 0 END) AS warnings,
      SUM(CASE WHEN kind = 'penalty' THEN 1 ELSE 0 END) AS penalties
    FROM session_events
    WHERE session_id = ? AND driver_ordinal = ?
  `).get(sessionId, driver.driver_ordinal) as { incidents: number | null; warnings: number | null; penalties: number | null };

  const opponents: SessionOpponentFact[] = (sessionRow.session_type === 'Qualifying' && res.position === 1) || sessionRow.session_type === 'Race'
    ? (db.prepare(`
        SELECT driver_class, position, class_position, best_lap_time, finish_status
        FROM session_drivers
        WHERE session_id = ? AND driver_ordinal != ?
      `).all(sessionId, driver.driver_ordinal) as Array<{
        driver_class: string | null; position: number; class_position: number | null;
        best_lap_time: number | null; finish_status: string | null;
      }>).map(opp => ({
        carClass: opp.driver_class ?? '',
        position: classResult({ position: opp.position, classPosition: opp.class_position ?? undefined }).position,
        bestLapTime: opp.best_lap_time,
        finishStatus: opp.finish_status,
      }))
    : [];

  const carClass = driver.driver_class ?? '';
  const carType = driver.car_type ?? '';
  let paceCategory = null;
  let pacePercentage = null;
  if (!driver.best_lap_wet && driver.best_lap_time && layoutKey !== 'unknown' && carClass && Object.keys(referenceEntries).length > 0) {
    const { findTrackEntries } = createBenchmarkLookup(referenceEntries);
    const alienSec = findLayoutBenchmark(referenceEntries, layoutKey, carClass, findTrackEntries)?.targets.alienSec ?? null;
    const pace = calculateBenchmarkPace(driver.best_lap_time, alienSec);
    if (pace) {
      paceCategory = pace.category;
      pacePercentage = pace.percentage;
    }
  }

  const current: SessionWinsSessionFact = {
    sessionId,
    timestamp: sessionRow.timestamp,
    timeString: sessionRow.time_string ?? '',
    sessionType: sessionRow.session_type,
    sessionName: sessionRow.session_name,
    layoutKey,
    layoutName: spec.shortName,
    carClass,
    carType,
    isPlayer: true,
    isGuest: guest,
    isMultiClass,
    position: res.position > 0 ? res.position : null,
    byClass,
    overallPosition: byClass && driver.position > 0 ? driver.position : null,
    gridPosition: res.gridPosition,
    positionGain: res.positionGain,
    finishStatus: driver.finish_status ?? null,
    lapsCount: driver.laps_count ?? 0,
    cleanLapsCount: driver.clean_laps_count ?? 0,
    bestLapTime: driver.best_lap_time,
    bestLapNumber: driver.best_lap_number,
    bestLapWet: Boolean(driver.best_lap_wet),
    paceCategory,
    pacePercentage,
    incidentsCount: eventCounts.incidents ?? 0,
    trackLimitWarningsCount: eventCounts.warnings ?? 0,
    penaltiesCount: eventCounts.penalties ?? 0,
    lapsLedCount: driver.laps_led_count ?? 0,
    maxTopSpeed: driver.max_top_speed ?? null,
    drivingTimeSeconds: driver.driving_time_seconds ?? 0,
    distanceKm: sessionRow.track_length_meters && driver.laps_count ? (sessionRow.track_length_meters * driver.laps_count) / 1000 : null,
    conditions,
    opponents,
    rival: historyReady && !guest ? queryRivalFact(db, sessionId, layoutKey, carClass, carType) : null,
  };

  const earlier = historyReady && !guest
    ? queryEarlierFacts(db, sessionId, layoutKey, carClass, referenceEntries)
    : [];

  return evaluateSessionWins({ current, earlier, historyReady });
}
