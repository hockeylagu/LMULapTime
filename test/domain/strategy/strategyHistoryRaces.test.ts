import { describe, expect, it, vi } from 'vitest';
import type { SessionStrategy } from '../../../shared/types/index.js';
import { scaleHistoryVe, selectStrategyHistory } from '../../../shared/domain/strategy/strategyHistoryRaces.js';
import type { StrategyHistoryCandidate } from '../../../shared/domain/strategy/strategyHistoryRaces.js';

const race = (kind: 've' | 'fuel', ve: number | null, laps = 6): SessionStrategy => ({
  kind, laps: 14, start: { fuel: 50, ve: 100 }, flag: { fuel: 5, ve: null, laps: 1 },
  perLap: { fuel: kind === 'fuel' ? 2.3 : 6, ve, laps },
  fuelRatio: { set: null, needed: null }, tyres: { compound: 'Medium', corner: 'FL', wearPerLap: 0.01, treadAtFlag: 0.7 }, stops: [],
  pace: { clean: 100, first: 100, last: 100, laps: 10 },
});
const candidate = (id: string, carId: string | null): StrategyHistoryCandidate => ({ id, carId, timestamp: 0 });
const BMW = 'gt3-bmw-m4-lmgt3';
const day = (text: string) => Date.parse(`${text}T12:00:00Z`);

describe('earlier races for the race plan', () => {
  it('takes the player\'s car when two of its races measured a use, else the class, reading each race once', async () => {
    const strategies: Record<string, SessionStrategy | null> = { a: race('ve', 8), b: race('ve', 7.5), c: race('ve', 7.9), d: null, e: race('ve', 7.7, 1) };
    const read = vi.fn((c: StrategyHistoryCandidate) => Promise.resolve(strategies[c.id] ?? null));
    const all = [candidate('a', 'gt3-ferrari-296-lmgt3'), candidate('b', BMW), candidate('c', BMW), candidate('d', BMW), candidate('e', null)];
    expect((await selectStrategyHistory(all, BMW, read)).map(r => r.candidate.id)).toEqual(['b', 'c']);
    expect(read).toHaveBeenCalledTimes(3);

    // One measured race in the car: the class's newest races, the car's already read.
    read.mockClear();
    const one = [candidate('a', 'gt3-ferrari-296-lmgt3'), candidate('b', BMW), candidate('d', BMW), candidate('e', BMW)];
    expect((await selectStrategyHistory(one, BMW, read)).map(r => r.candidate.id)).toEqual(['a', 'b', 'e']);
    expect(read).toHaveBeenCalledTimes(4);
    // An unknown car takes the class.
    expect((await selectStrategyHistory(all, null, read)).map(r => r.candidate.id)).toEqual(['a', 'b', 'c', 'e']);
  });

  it('stops at five races', async () => {
    const all = Array.from({ length: 8 }, (_, i) => candidate(String(i), BMW));
    const read = vi.fn(() => Promise.resolve(race('ve', 8)));
    expect(await selectStrategyHistory(all, BMW, read)).toHaveLength(5);
    expect(read).toHaveBeenCalledTimes(5);
  });

  it('scales VE per lap to today\'s BoP for the player\'s car, and leaves it when a stint energy is unknown', () => {
    // Road Atlanta GT3 Corvette: 815 MJ in 1.4.2, 826 MJ in 1.4.3.
    const corvette = 'gt3-chevrolet-corvette-z06-lmgt3-r';
    expect(scaleHistoryVe(race('ve', 8.26), day('2026-09-30'), 'road_atlanta', corvette, day('2026-12-01')).perLap.ve).toBeCloseTo(8.26 * 815 / 826, 9);
    // Same book: unchanged.
    const same = race('ve', 8);
    expect(scaleHistoryVe(same, day('2026-10-10'), 'road_atlanta', corvette, day('2026-12-01'))).toBe(same);
    // Before the first book, the Peugeot, an unknown car or layout, and fuel races stay as measured.
    expect(scaleHistoryVe(same, day('2026-07-01'), 'road_atlanta', corvette, day('2026-12-01'))).toBe(same);
    expect(scaleHistoryVe(same, day('2026-09-01'), 'spa_gp', 'hyper-peugeot-9x8', day('2026-12-01'))).toBe(same);
    expect(scaleHistoryVe(same, day('2026-09-01'), 'road_atlanta', null, day('2026-12-01'))).toBe(same);
    expect(scaleHistoryVe(same, day('2026-09-01'), 'nowhere', corvette, day('2026-12-01'))).toBe(same);
    const fuel = race('fuel', null);
    expect(scaleHistoryVe(fuel, day('2026-09-01'), 'spa_gp', 'gte-ferrari-488-gte-evo', day('2026-12-01'))).toBe(fuel);
  });
});
