import { describe, expect, it } from 'vitest';
import {
  balanceByPhase, cornerPhase, countDips, quantile, speedBand, treadSpread, treadTemps, type BalanceSample,
} from '../../../../tools/analysis/setupReview/measures.js';

const sample = (overrides: Partial<BalanceSample>): BalanceSample =>
  ({ speedKmh: 100, latG: 1, brakePct: 0, throttlePct: 0, understeerDeg: 1, dtSec: 0.5, ...overrides });

describe('corner phases and speed bands', () => {
  it('reads entry on the brake, exit on the throttle, mid between, and nothing off the corner', () => {
    expect(cornerPhase(sample({ brakePct: 30, throttlePct: 60 }))).toBe('entry');
    expect(cornerPhase(sample({ throttlePct: 60 }))).toBe('exit');
    expect(cornerPhase(sample({ throttlePct: 20 }))).toBe('mid');
    expect(cornerPhase(sample({ latG: -0.4 }))).toBeNull();
    expect(cornerPhase(sample({ speedKmh: 40 }))).toBeNull();
    expect([119, 120, 179, 180].map(speedBand)).toEqual(['slow', 'medium', 'medium', 'fast']);
  });

  it('summarises the estimate per phase and band with the time it covers', () => {
    const cells = balanceByPhase([
      sample({ understeerDeg: 1 }), sample({ understeerDeg: 3 }), sample({ understeerDeg: 2 }),
      sample({ speedKmh: 200, brakePct: 50, understeerDeg: -1 }), sample({ latG: 0.1, understeerDeg: 9 }),
    ]);
    expect(cells.mid.slow).toEqual({ seconds: 1.5, medianDeg: 2, p10Deg: 1.2, p90Deg: 2.8 });
    expect(cells.entry.fast.medianDeg).toBe(-1);
    expect(cells.exit.medium).toEqual({ seconds: 0, medianDeg: null, p10Deg: null, p90Deg: null });
  });

  it('interpolates quantiles', () => {
    expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(quantile([], 0.5)).toBeNull();
  });
});

describe('tread temperatures', () => {
  it('takes the edge nearer the car as the inner one on each side', () => {
    expect(treadTemps('FL', 76, 85, 84)).toEqual({ inner: 84, middle: 85, outer: 76 });
    expect(treadTemps('RR', 74, 74, 66)).toEqual({ inner: 74, middle: 74, outer: 66 });
    expect(treadSpread({ inner: 84, middle: 85, outer: 76 })).toEqual({ innerMinusOuter: 8, middleMinusEdges: 5 });
  });
});

describe('ride height dips', () => {
  it('counts a bounce at the limit once and a later strike again', () => {
    expect(countDips([10, 0, 2, -1, 10, 10, -2, 10], 0, 3)).toBe(1);
    expect(countDips([10, 0, 5, 5, 5, -1], 0, 3)).toBe(2);
    expect(countDips([Number.NaN, 5], 0)).toBe(0);
  });
});
