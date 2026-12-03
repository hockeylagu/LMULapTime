import type { SessionStrategy } from '../../types/index.js';
import { bopBookAt, bopStintEnergyMJ } from '../bop/bopBooks.js';
import { hasHistoryUse, STRATEGY_HISTORY_RACES } from './strategyHistory.js';

/** An earlier race of the player on the layout in the class, before its telemetry is read. */
export interface StrategyHistoryCandidate {
  id: string;
  /** The app's car id (`listedCarId`); null for a car the list does not name. */
  carId: string | null;
  /** When the session ran, epoch ms. */
  timestamp: number;
}

/**
 * The races the race plan learns from, newest first, each read once: the newest races in the player's car when at
 * least two of them measured a use per lap (`hasHistoryUse`), else the newest races of the class as they come (the
 * class's cars get similar stint lengths from the BoP, so they stand in). Up to `STRATEGY_HISTORY_RACES` races that
 * read; a race whose telemetry no longer reads gives way to an older one. `candidates` are newest first.
 */
export async function selectStrategyHistory<T extends StrategyHistoryCandidate>(
  candidates: readonly T[],
  carId: string | null,
  read: (candidate: T) => Promise<SessionStrategy | null>,
): Promise<Array<{ candidate: T; strategy: SessionStrategy }>> {
  const done = new Map<string, SessionStrategy | null>();
  const newest = async (pool: readonly T[]) => {
    const races: Array<{ candidate: T; strategy: SessionStrategy }> = [];
    for (const candidate of pool) {
      if (races.length === STRATEGY_HISTORY_RACES) break;
      // oxlint-disable-next-line eslint/no-await-in-loop -- One race at a time, newest first: the reads share the telemetry files' I/O and stop once enough read.
      if (!done.has(candidate.id)) done.set(candidate.id, await read(candidate));
      const strategy = done.get(candidate.id);
      if (strategy) races.push({ candidate, strategy });
    }
    return races;
  };
  if (carId !== null) {
    const sameCar = await newest(candidates.filter(candidate => candidate.carId === carId));
    if (sameCar.filter(race => hasHistoryUse(race.strategy)).length >= 2) return sameCar;
  }
  return newest(candidates);
}

/**
 * An earlier race's VE per lap in today's Balance of Performance for the player's car: VE × S(race) / S(now), S being
 * the stint energy (MJ per 100 % VE) of the player's current car on the layout in the book of that day. The same car
 * converts exactly (the energy a lap took is unchanged); another car of the class stands in for the current car's VE %
 * under that race's BoP, since the BoP sets each car's allocation for similar stint lengths. Left as measured when
 * either S is unknown (`bopStintEnergyMJ`); a fuel race (litres) is never scaled.
 */
export function scaleHistoryVe(strategy: SessionStrategy, raceTime: number, layoutKey: string, carId: string | null, now: number): SessionStrategy {
  if (strategy.kind !== 've' || strategy.perLap.ve === null || carId === null) return strategy;
  const then = bopBookAt(raceTime);
  const today = bopBookAt(now);
  const before = then && bopStintEnergyMJ(then, layoutKey, carId);
  const after = today && bopStintEnergyMJ(today, layoutKey, carId);
  if (!before || !after || before === after) return strategy;
  return { ...strategy, perLap: { ...strategy.perLap, ve: strategy.perLap.ve * before / after } };
}
