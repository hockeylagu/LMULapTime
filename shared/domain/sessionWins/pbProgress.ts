import type { LapConditionGroup } from '../lapConditions.js';
import { compareSessions } from '../sessions/sessionOrder.js';
import { msImprove, type HistoricalSessionFact } from './winTypes.js';

/** A session's best lap in dry or wet, null without one. */
export function sessionBestLap(item: HistoricalSessionFact, group: LapConditionGroup): number | null {
  const conditionBest = item.conditions.find(c => c.conditionGroup === group)?.bestLapTime ?? null;
  if (conditionBest && conditionBest > 0) return conditionBest;
  const sameGroup = (item.bestLapWet ? 'wet' : 'dry') === group;
  return sameGroup && item.bestLapTime && item.bestLapTime > 0 ? item.bestLapTime : null;
}

/**
 * How far a new lap PB brings the driver here: which PB it is and the time gained since the first session. The first
 * session sets the baseline and is no PB. Null for the first PB, whose own gain already says it all.
 */
export function pbProgress(
  scopePrior: readonly HistoricalSessionFact[], group: LapConditionGroup, lapPbTime: number
): { pbCount: number; gainSinceFirstSec: number } | null {
  let first: number | null = null;
  let best: number | null = null;
  let pbCount = 1;
  for (const item of scopePrior.toSorted((a, b) => compareSessions({ ...a, id: a.sessionId }, { ...b, id: b.sessionId }, 'asc'))) {
    const lap = sessionBestLap(item, group);
    if (lap === null) continue;
    first ??= lap;
    if (msImprove(lap, best) !== null) pbCount++;
    if (best === null || lap < best) best = lap;
  }
  const gainSinceFirstSec = msImprove(lapPbTime, first);
  return pbCount >= 2 && gainSinceFirstSec !== null ? { pbCount, gainSinceFirstSec } : null;
}
