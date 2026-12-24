import { describe, it, expect } from 'vitest';
import { formatBytes, formatNumber, ordinal, plural, pluralize } from '../../../src/utils/format/countFormat.js';

describe('countFormat', () => {
  it('formats numbers with separators and a dash for unknown values', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Infinity)).toBe('—');
  });

  it('ranks whole counts, the teens included', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(ordinal))
      .toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '111th']);
  });

  it('pluralizes by count, including zero and irregular words', () => {
    expect(pluralize(1, 'replay')).toBe('1 replay');
    expect(pluralize(0, 'replay')).toBe('0 replays');
    expect(pluralize(1200, 'lap')).toBe('1,200 laps');
    expect(pluralize(2, 'category', 'categories')).toBe('2 categories');
    expect(plural(1, 'lap')).toBe('lap');
    expect(plural(3, 'penalty', 'penalties')).toBe('penalties');
  });

  it('formats bytes across units and survives invalid input', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5.00 GB');
    expect(formatBytes(2 * 1024 ** 5)).toBe('2,048.00 TB');
    for (const bad of [0, -5, Number.NaN, Infinity, null, undefined]) expect(formatBytes(bad)).toBe('0 B');
  });

});
