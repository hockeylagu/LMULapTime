import type { SessionCard } from '../../../shared/types/sessionSummaries.js';
import type { DetailedSession, ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { createPaceCalculator, type PaceCalculator } from '../../benchmarks/referenceLaptimes.js';
import { rateDriversPace } from '../../sessions/sessionPaceRating.js';

/**
 * The player's dry session bests rated against the current targets, as the CTE `rated` (id, timestamp, session_day,
 * track_venue, track_course, car_type, layout_key, car_class, lap_time, percentage). The targets go in as values and
 * SQLite rates the history, so no rating is stored. A guest's session has no player there. Null when there is no target.
 */
export function ratedSessionsCte(entries: Record<string, ReferenceLaptimeEntry>): { sql: string; values: (string | number)[] } | null {
  const targets = new Map<string, [string, string, number]>();
  for (const entry of Object.values(entries)) {
    const layout = getCircuitSpecification(entry.trackName).layoutKey;
    const key = `${layout}:${entry.carClass}`;
    if (!targets.has(key) && entry.targets.alienSec > 0) targets.set(key, [layout, entry.carClass, entry.targets.alienSec]);
  }
  if (!targets.size) return null;
  const values = [...targets.values()];
  return { sql: `WITH targets(layout,car_class,target) AS (VALUES ${values.map(() => '(?,?,?)').join(',')}), rated AS (
    SELECT s.session_id id,s.timestamp,s.session_day,s.track_venue,s.track_course,s.car_type,s.layout_key,s.car_class,
      s.best_lap_time lap_time,
      round(s.best_lap_time*100.0/t.target,2) percentage
    FROM session_summary_facts s
    JOIN targets t ON t.layout=s.layout_key AND t.car_class=s.car_class
    WHERE s.has_player=1 AND s.best_lap_wet=0 AND s.best_lap_time>0
  )`, values: values.flat() };
}

/** Benchmark-dependent values belong to the requested DTO, never a history-wide JSON rewrite. */
export function rateSessionCard(card: SessionCard, calculatePaceCategory: PaceCalculator = createPaceCalculator()): SessionCard {
  const player = card.playerDriver;
  if (!player) return card;
  const pace = player.bestLapWet ? null : calculatePaceCategory(player.bestLapTime, card.trackVenue,
    card.trackCourse, player.carClass, player.carType, card.trackLengthMeters);
  player.bestLapPaceCategory = pace?.category;
  player.bestLapPacePercentage = pace?.percentage;
  return card;
}

export function rateSessionDetail(session: DetailedSession): DetailedSession {
  rateDriversPace(session.drivers, {venue:session.trackVenue,course:session.trackCourse,trackLengthMeters:session.trackLengthMeters});
  for (const driver of session.drivers) {
    if (driver.bestLapWet) { delete driver.bestLapPaceCategory; delete driver.bestLapPacePercentage; }
  }
  if (session.playerDriver) {
    const player=session.drivers.find(driver=>driver.isPlayer) ?? session.drivers.find(driver=>driver.name===session.playerDriver?.name);
    if(player)session.playerDriver=player;
  }
  return session;
}
