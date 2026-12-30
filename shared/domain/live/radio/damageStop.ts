import type { LiveDamage, LiveStrategy } from '../../../types/liveStrategy.js';
import { racePlanMode } from './racePlanMode.js';

/**
 * What repairing costs the race. A stop the plan has anyway adds only the repair; an extra one is the whole stop: the
 * pit lane and the time standing (Road Atlanta race 2026-12-30: "Damage. Stop 35 seconds." cost 67 s in the lane, and a
 * verdict on the 30 s repair alone would not say to stay out for a loss of 45 s). Null without a repair estimate.
 */
export function damageStop(strategy: LiveStrategy | null): { seconds: number; extraStop: boolean } | null {
  const repair = strategy?.damage?.repairSeconds ?? null;
  if (!strategy || repair === null) return null;
  const pit = strategy.pit;
  const lane = pit?.laneLossSeconds ?? null;
  const planned = strategy.resource?.race?.finishReachable === false && racePlanMode(strategy) !== 'saving' && !strategy.damage?.wheel;
  if (planned || lane === null) return { seconds: repair, extraStop: false };
  // A pending penalty hides the service: then the repair is all that is known of it.
  return { seconds: Math.round(lane + Math.max(repair, pit?.serviceSeconds ?? 0)), extraStop: true };
}

/**
 * How bad the damage is, in the game's own share: the worst suspension corner, else the body. A yellow suspension on
 * the game's display can be 7 % or 28 % (Road Atlanta race 2026-12-30); the repair takes about 180 s times that share, 30 s at
 * least (16 races, 2026-10 to 12). A body share above 1, after big hits, has no known full scale: no percent. Null while the
 * reply after an impact is still to come (all zero) or was never read.
 */
export function damagePercent(damage: LiveDamage): { part: 'suspension' | 'body'; percent: number } | null {
  const suspension = Math.round((damage.suspension ?? 0) * 100);
  if (suspension > 0) return { part: 'suspension', percent: Math.min(100, suspension) };
  const body = Math.round((damage.body ?? 0) * 100);
  return body > 0 && body <= 100 ? { part: 'body', percent: body } : null;
}
