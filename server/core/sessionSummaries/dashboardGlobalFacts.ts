import type { Database as DatabaseType } from 'better-sqlite3';
import type { DashboardCollectionProgress, DashboardGlobalFact } from '../../../shared/types/index.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { carModelId, resolveVehicle, SAFETY_CAR_CLASS, VEHICLE_MODELS } from '../../../shared/domain/vehicleMapping.js';
import { MIN_CLEAN_RACE_LAPS } from '../../../shared/domain/sessionWins/evaluateSessionWins.js';
import { notGuest } from './guestSessions.js';

const EARTH_CIRCUMFERENCE_KM = 40075;
const LEMANS_24H_KM = 5200;
const MOON_DISTANCE_KM = 384400;

const TOTAL_LISTED_CARS = new Set(
  VEHICLE_MODELS.filter(m => m.carClass !== SAFETY_CAR_CLASS).map(m => carModelId(m.carClass, m.model))
).size;

function formatDurationHm(seconds: number): string {
  const totalMin = Math.round(seconds / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return hours > 0 ? `${hours}h ${String(mins).padStart(2, '0')}m` : `${mins}m`;
}

function earthText(km: number): string | null {
  if (km < 100) return null;
  const laps = km / EARTH_CIRCUMFERENCE_KM;
  return laps < 1 ? `${Math.round(laps * 100)}%` : `${laps.toFixed(1)}×`;
}

/**
 * Builds the pool of career-wide global facts for the Dashboard Totals card.
 * The first three entries are the classic trio (Around the Earth, Top speed, Layouts driven),
 * followed by additional rotating facts computed from existing summary tables.
 */
export function queryDashboardGlobalFacts(
  db: DatabaseType,
  base: {
    totalDistanceKm: number;
    maxTopSpeed: number;
    maxTopSpeedTrack: string;
    maxTopSpeedTrackVenue: string;
    maxTopSpeedTrackCourse: string;
    maxTopSpeedCar: string;
    collection: DashboardCollectionProgress;
  }
): DashboardGlobalFact[] {
  const facts: DashboardGlobalFact[] = [];

  // 1. Around the Earth
  const earth = earthText(base.totalDistanceKm);
  if (earth) {
    facts.push({
      id: 'earth',
      label: 'Around the Earth',
      value: earth,
      title: `${Math.round(base.totalDistanceKm).toLocaleString()} km against a 40,075 km equator`,
    });
  }

  // 2. Top speed
  if (base.maxTopSpeed > 0) {
    const shortTrack = base.maxTopSpeedTrackVenue
      ? getCircuitSpecification(base.maxTopSpeedTrackVenue, base.maxTopSpeedTrackCourse).shortName
      : base.maxTopSpeedTrack;
    facts.push({
      id: 'top_speed',
      label: 'Top speed',
      sublabel: shortTrack || undefined,
      value: base.maxTopSpeed.toFixed(1),
      unit: 'km/h',
      title: [base.maxTopSpeedTrack, base.maxTopSpeedCar].filter(Boolean).join(' · ') || undefined,
    });
  }

  // 3. Layouts driven
  const { collection } = base;
  facts.push({
    id: 'layouts_driven',
    label: 'Layouts driven',
    value: `${collection.layoutsDriven} / ${collection.layoutsTotal}`,
    unit: `· ${collection.classesDriven} / ${collection.classesTotal} classes`,
    title: collection.untriedLayouts.length > 0
      ? `Not driven yet: ${collection.untriedLayouts.slice(0, 6).join(', ')}${collection.untriedLayouts.length > 6 ? `, +${collection.untriedLayouts.length - 6} more` : ''}`
      : 'All supported layouts driven',
  });

  // 4. Le Mans 24h distance equivalent
  if (base.totalDistanceKm >= 1000) {
    const multiples = base.totalDistanceKm / LEMANS_24H_KM;
    facts.push({
      id: 'lemans_24h',
      label: 'Le Mans 24h distance',
      value: multiples < 1 ? `${Math.round(multiples * 100)}%` : `${multiples.toFixed(1)}×`,
      title: `${Math.round(base.totalDistanceKm).toLocaleString()} km against a ~5,200 km Le Mans 24h winning distance`,
    });
  }

  // 5. Distinct cars driven
  const carRows = db.prepare(`
    SELECT DISTINCT f.car_class, f.car_type
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.laps_count > 0 AND f.car_type != '' AND ${notGuest('f.session_id')}
  `).all() as Array<{ car_class: string; car_type: string }>;
  const drivenCarIds = new Set<string>();
  for (const row of carRows) {
    const resolved = resolveVehicle(row.car_type);
    const model = resolved?.model ?? row.car_type;
    drivenCarIds.add(carModelId(row.car_class, model));
  }
  if (drivenCarIds.size > 0) {
    facts.push({
      id: 'cars_driven',
      label: 'Cars driven',
      value: `${drivenCarIds.size} / ${TOTAL_LISTED_CARS}`,
      unit: 'models',
      title: `${drivenCarIds.size} distinct car models driven across ${TOTAL_LISTED_CARS} catalog entries`,
    });
  }

  // 6. Longest finished race
  const longestRace = db.prepare(`
    SELECT f.track_venue, f.track_course, f.car_type, f.laps_count, f.driving_time_seconds
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND f.finish_status LIKE 'Finished%'
      AND f.driving_time_seconds > 0 AND ${notGuest('f.session_id')}
    ORDER BY f.driving_time_seconds DESC, f.laps_count DESC LIMIT 1
  `).get() as { track_venue: string; track_course: string; car_type: string; laps_count: number; driving_time_seconds: number } | undefined;
  if (longestRace) {
    const shortTrack = getCircuitSpecification(longestRace.track_venue, longestRace.track_course).shortName;
    facts.push({
      id: 'longest_race',
      label: 'Longest race',
      sublabel: shortTrack,
      value: formatDurationHm(longestRace.driving_time_seconds),
      unit: `· ${longestRace.laps_count} laps`,
      title: `${shortTrack} · ${longestRace.car_type} · ${longestRace.laps_count} laps`,
    });
  }

  // 7. Biggest recovery in a finished race
  const recovery = db.prepare(`
    SELECT f.track_venue, f.track_course, f.car_type, f.position, f.position_gain
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND f.finish_status LIKE 'Finished%'
      AND f.position_gain > 0 AND ${notGuest('f.session_id')}
    ORDER BY f.position_gain DESC, f.timestamp ASC LIMIT 1
  `).get() as { track_venue: string; track_course: string; car_type: string; position: number | null; position_gain: number } | undefined;
  if (recovery) {
    const shortTrack = getCircuitSpecification(recovery.track_venue, recovery.track_course).shortName;
    facts.push({
      id: 'biggest_recovery',
      label: 'Biggest recovery',
      sublabel: shortTrack,
      value: `+${recovery.position_gain}`,
      unit: recovery.position ? `to P${recovery.position}` : 'places',
      title: `${shortTrack} · ${recovery.car_type}${recovery.position ? ` · finished P${recovery.position}` : ''}`,
    });
  }

  // 8. Clean races & laps led
  const raceCraft = db.prepare(`
    SELECT
      SUM(CASE WHEN f.laps_count >= ? AND NOT EXISTS (
        SELECT 1 FROM session_events e
        WHERE e.session_id = d.session_id AND e.driver_ordinal = d.driver_ordinal
          AND (e.kind = 'incident' OR e.kind = 'penalty' OR (e.kind = 'trackLimit' AND e.limit_action = 'Warning'))
      ) THEN 1 ELSE 0 END) AS clean_races,
      COALESCE(SUM(d.laps_led_count), 0) AS laps_led
    FROM session_summary_facts f
    JOIN sessions s ON s.id = f.session_id
    JOIN session_drivers d ON d.session_id = f.session_id AND d.driver_ordinal = s.primary_driver_ordinal
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND f.finish_status LIKE 'Finished%' AND ${notGuest('f.session_id')}
  `).get(MIN_CLEAN_RACE_LAPS) as { clean_races: number | null; laps_led: number | null };

  if ((raceCraft.clean_races ?? 0) > 0) {
    facts.push({
      id: 'clean_races',
      label: 'Clean races',
      value: `${raceCraft.clean_races}`,
      unit: raceCraft.clean_races === 1 ? 'race' : 'races',
      title: `Finished races (>= ${MIN_CLEAN_RACE_LAPS} laps) with 0 contacts, 0 track-limit warnings, and 0 penalties`,
    });
  }
  if ((raceCraft.laps_led ?? 0) > 0) {
    facts.push({
      id: 'laps_led',
      label: 'Race laps led',
      value: (raceCraft.laps_led ?? 0).toLocaleString(),
      unit: raceCraft.laps_led === 1 ? 'lap' : 'laps',
      title: 'Total race laps led across finished races',
    });
  }

  // 9. Career longest clean run
  const bestRun = db.prepare(`
    SELECT f.track_venue, f.track_course, f.car_type, c.longest_clean_run
    FROM session_summary_facts f
    JOIN sessions s ON s.id = f.session_id
    JOIN session_driver_condition_summaries c
      ON c.session_id = f.session_id AND c.driver_ordinal = s.primary_driver_ordinal
    WHERE f.has_player = 1 AND c.longest_clean_run >= 5 AND ${notGuest('f.session_id')}
    ORDER BY c.longest_clean_run DESC, f.timestamp ASC LIMIT 1
  `).get() as { track_venue: string; track_course: string; car_type: string; longest_clean_run: number } | undefined;
  if (bestRun) {
    const shortTrack = getCircuitSpecification(bestRun.track_venue, bestRun.track_course).shortName;
    facts.push({
      id: 'best_clean_run',
      label: 'Best clean run',
      sublabel: shortTrack,
      value: `${bestRun.longest_clean_run}`,
      unit: 'laps',
      title: `Longest uninterrupted clean flying lap streak · ${shortTrack} (${bestRun.car_type})`,
    });
  }

  // 10. Wet laps driven
  const wetLaps = db.prepare(`
    SELECT COALESCE(SUM(c.clean_count), 0) AS n
    FROM session_summary_facts f
    JOIN sessions s ON s.id = f.session_id
    JOIN session_driver_condition_summaries c
      ON c.session_id = f.session_id AND c.driver_ordinal = s.primary_driver_ordinal
    WHERE f.has_player = 1 AND c.condition_group = 'wet' AND ${notGuest('f.session_id')}
  `).get() as { n: number };
  if (wetLaps.n > 0) {
    facts.push({
      id: 'wet_laps',
      label: 'Wet clean laps',
      value: wetLaps.n.toLocaleString(),
      unit: wetLaps.n === 1 ? 'lap' : 'laps',
      title: 'Clean flying laps completed on wet tyres or in rain',
    });
  }

  // 11. Way to the Moon (fun distance companion to Earth / Le Mans 24h)
  if (base.totalDistanceKm >= 4000) {
    const moonPct = (base.totalDistanceKm / MOON_DISTANCE_KM) * 100;
    facts.push({
      id: 'to_the_moon',
      label: 'Way to the Moon',
      value: `${moonPct.toFixed(1)}%`,
      title: `${Math.round(base.totalDistanceKm).toLocaleString()} km against 384,400 km to the Moon`,
    });
  }

  // 12. Pole positions
  const poles = (db.prepare(`
    SELECT COUNT(*) AS n
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.session_type = 'Qualifying' AND f.position = 1
      AND f.best_lap_time > 0 AND ${notGuest('f.session_id')}
  `).get() as { n: number }).n;
  if (poles > 0) {
    facts.push({
      id: 'poles',
      label: 'Pole positions',
      value: poles.toLocaleString(),
      unit: poles === 1 ? 'pole' : 'poles',
      title: 'Classified P1 qualifying results (in class)',
    });
  }

  // 13. Rivals beaten
  const rivalsBeaten = (db.prepare(`SELECT COUNT(*) AS n FROM rival_targets WHERE status = 'beaten'`).get() as { n: number }).n;
  if (rivalsBeaten > 0) {
    facts.push({
      id: 'rivals_beaten',
      label: 'Rivals beaten',
      value: rivalsBeaten.toLocaleString(),
      unit: rivalsBeaten === 1 ? 'target' : 'targets',
      title: 'Leaderboard rival and ghost targets beaten',
    });
  }

  // 14. Best consistency (>= 5 clean laps in a single condition)
  const bestConsistency = db.prepare(`
    SELECT f.track_venue, f.track_course, f.car_type, f.consistency_score, f.clean_laps_count
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.consistency_score IS NOT NULL AND f.clean_laps_count >= 5
      AND ${notGuest('f.session_id')}
    ORDER BY f.consistency_score DESC, f.clean_laps_count DESC LIMIT 1
  `).get() as { track_venue: string; track_course: string; car_type: string; consistency_score: number; clean_laps_count: number } | undefined;
  if (bestConsistency) {
    const shortTrack = getCircuitSpecification(bestConsistency.track_venue, bestConsistency.track_course).shortName;
    facts.push({
      id: 'best_consistency',
      label: 'Best consistency',
      sublabel: shortTrack,
      value: `${bestConsistency.consistency_score.toFixed(1)}%`,
      title: `${shortTrack} · ${bestConsistency.car_type} · ${bestConsistency.clean_laps_count} clean laps`,
    });
  }

  // 15. Race finish rate, podium rate, net places gained, avg race length
  const raceStats = db.prepare(`
    SELECT
      COUNT(*) AS total_races,
      SUM(CASE WHEN f.finish_status LIKE 'Finished%' THEN 1 ELSE 0 END) AS finished_races,
      SUM(CASE WHEN f.finish_status LIKE 'Finished%' AND f.position BETWEEN 1 AND 3 THEN 1 ELSE 0 END) AS finished_podiums,
      COALESCE(SUM(CASE WHEN f.finish_status LIKE 'Finished%' THEN f.position_gain ELSE 0 END), 0) AS net_places,
      AVG(CASE WHEN f.finish_status LIKE 'Finished%' AND f.laps_count > 0 THEN f.laps_count END) AS avg_laps,
      AVG(CASE WHEN f.finish_status LIKE 'Finished%' AND f.driving_time_seconds > 0 THEN f.driving_time_seconds END) AS avg_sec
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND ${notGuest('f.session_id')}
  `).get() as {
    total_races: number;
    finished_races: number | null;
    finished_podiums: number | null;
    net_places: number;
    avg_laps: number | null;
    avg_sec: number | null;
  };
  const finishedRaces = raceStats.finished_races ?? 0;
  if (raceStats.total_races >= 5) {
    const pct = Math.round((finishedRaces / raceStats.total_races) * 100);
    facts.push({
      id: 'finish_rate',
      label: 'Race finish rate',
      value: `${pct}%`,
      title: `${finishedRaces} finished out of ${raceStats.total_races} races`,
    });
  }
  const finishedPodiums = raceStats.finished_podiums ?? 0;
  if (finishedRaces >= 5 && finishedPodiums > 0) {
    const pct = Math.round((finishedPodiums / finishedRaces) * 100);
    facts.push({
      id: 'podium_rate',
      label: 'Podium rate',
      value: `${pct}%`,
      title: `${finishedPodiums} podiums in ${finishedRaces} finished races`,
    });
  }
  if (raceStats.net_places > 0) {
    facts.push({
      id: 'net_race_places',
      label: 'Career places gained',
      value: `+${Math.round(raceStats.net_places).toLocaleString()}`,
      unit: 'places',
      title: 'Net grid-to-finish positions gained across finished races',
    });
  }
  if (finishedRaces >= 3 && raceStats.avg_laps && raceStats.avg_sec) {
    facts.push({
      id: 'avg_race_length',
      label: 'Avg race length',
      value: `${Math.round(raceStats.avg_laps)} laps`,
      unit: `· ${formatDurationHm(raceStats.avg_sec)}`,
      title: `Average across ${finishedRaces} finished races`,
    });
  }

  // 16. Best clean race streak
  const raceCleanRows = db.prepare(`
    SELECT f.laps_count,
      EXISTS (
        SELECT 1 FROM session_events e
        WHERE e.session_id = d.session_id AND e.driver_ordinal = d.driver_ordinal
          AND (e.kind = 'incident' OR e.kind = 'penalty' OR (e.kind = 'trackLimit' AND e.limit_action = 'Warning'))
      ) AS has_dirty
    FROM session_summary_facts f
    JOIN sessions s ON s.id = f.session_id
    JOIN session_drivers d ON d.session_id = f.session_id AND d.driver_ordinal = s.primary_driver_ordinal
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND f.finish_status LIKE 'Finished%' AND ${notGuest('f.session_id')}
    ORDER BY f.timestamp ASC, f.session_id ASC
  `).all() as Array<{ laps_count: number; has_dirty: number }>;
  let maxCleanStreak = 0;
  let curCleanStreak = 0;
  for (const row of raceCleanRows) {
    if (row.laps_count >= MIN_CLEAN_RACE_LAPS && row.has_dirty === 0) {
      curCleanStreak++;
      if (curCleanStreak > maxCleanStreak) maxCleanStreak = curCleanStreak;
    } else {
      curCleanStreak = 0;
    }
  }
  if (maxCleanStreak >= 2) {
    facts.push({
      id: 'best_clean_streak',
      label: 'Best clean streak',
      value: `${maxCleanStreak}`,
      unit: 'in a row',
      title: `Longest streak of consecutive clean finished races (>= ${MIN_CLEAN_RACE_LAPS} laps, 0 contacts/warnings/penalties)`,
    });
  }

  // 17. Wet races finished
  const wetRaces = (db.prepare(`
    SELECT COUNT(DISTINCT f.session_id) AS n
    FROM session_summary_facts f
    LEFT JOIN sessions s ON s.id = f.session_id
    LEFT JOIN session_driver_condition_summaries c
      ON c.session_id = f.session_id AND c.driver_ordinal = s.primary_driver_ordinal AND c.condition_group = 'wet'
    WHERE f.has_player = 1 AND f.session_type = 'Race' AND f.finish_status LIKE 'Finished%'
      AND (f.best_lap_wet = 1 OR c.clean_count > 0) AND ${notGuest('f.session_id')}
  `).get() as { n: number }).n;
  if (wetRaces > 0) {
    facts.push({
      id: 'wet_races',
      label: 'Wet races finished',
      value: wetRaces.toLocaleString(),
      unit: wetRaces === 1 ? 'race' : 'races',
      title: 'Finished races with wet tyres or rain laps',
    });
  }

  // 18. Days on track & busiest day
  const trackDays = (db.prepare(`
    SELECT COUNT(DISTINCT f.session_day) AS n
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.laps_count > 0 AND f.session_day != '' AND ${notGuest('f.session_id')}
  `).get() as { n: number }).n;
  if (trackDays > 0) {
    facts.push({
      id: 'track_days',
      label: 'Days on track',
      value: trackDays.toLocaleString(),
      unit: trackDays === 1 ? 'day' : 'days',
      title: 'Distinct calendar days with timed laps',
    });
  }

  const busiestDay = db.prepare(`
    SELECT f.session_day, COUNT(*) AS sessions_n, SUM(f.laps_count) AS laps_n,
      COALESCE(SUM(f.track_length * f.laps_count), 0) / 1000.0 AS km
    FROM session_summary_facts f
    WHERE f.has_player = 1 AND f.laps_count > 0 AND f.session_day != '' AND ${notGuest('f.session_id')}
    GROUP BY f.session_day
    ORDER BY laps_n DESC, km DESC LIMIT 1
  `).get() as { session_day: string; sessions_n: number; laps_n: number; km: number } | undefined;
  if (busiestDay && busiestDay.laps_n >= 10) {
    facts.push({
      id: 'busiest_day',
      label: 'Busiest track day',
      sublabel: busiestDay.session_day,
      value: `${busiestDay.laps_n}`,
      unit: 'laps',
      title: `${busiestDay.session_day} · ${busiestDay.sessions_n} sessions · ${Math.round(busiestDay.km).toLocaleString()} km`,
    });
  }

  return facts;
}
