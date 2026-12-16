import { describe, expect, it } from 'vitest';
import { median, roundTo } from '../../shared/domain/numbers.js';

describe('numbers', () => {
  it('takes the middle value, the mean of the two middle ones for an even count, and null for none', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('rounds to a number of decimals', () => {
    expect(roundTo(1.2345, 2)).toBe(1.23);
    expect(roundTo(1.25, 1)).toBe(1.3);
    expect(roundTo(-0.04, 1)).toBe(-0);
  });
});
