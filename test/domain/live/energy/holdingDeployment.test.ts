import { describe, expect, it } from 'vitest';
import { holdingMap } from '../../../../shared/domain/live/energy/holdingDeployment.js';

const laps = (motorMap: number, ...changes: number[]) => changes.map(chargeChange => ({ motorMap, chargeChange }));

describe('holdingMap', () => {
  it('takes the map whose median lap moves the battery least, whichever way', () => {
    expect(holdingMap([...laps(2, 15, 16), ...laps(3, -5, 1, 15), ...laps(4, -6, -7)])).toBe(3);
  });

  it('names none without laps, or when every map driven charges or drains (Spa 2026-10-27: +21 a lap)', () => {
    expect(holdingMap([])).toBeNull();
    expect(holdingMap([...laps(2, 21, 22), ...laps(5, -30)])).toBeNull();
  });
});
