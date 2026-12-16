import { describe, it, expect } from 'vitest';
import { formatClock, formatDateTime, formatDay, formatDayMonth } from '../../../src/utils/format/dateFormat.js';

describe('dateFormat', () => {
  it('formats dates and falls back for missing, invalid or epoch values', () => {
    expect(formatDateTime(Date.UTC(2026, 8, 28, 12, 0))).toMatch(/2026/);
    for (const bad of [null, undefined, '', 'nope', 0, 1000, Number.NaN]) expect(formatDateTime(bad)).toBe('—');
    expect(formatDateTime('x', 'Unknown date')).toBe('Unknown date');
  });

  it('formats a day, a short day and a time of day', () => {
    const time = new Date(2026, 8, 28, 14, 5).getTime();
    expect(formatDay(time)).toMatch(/2026/);
    expect(formatDayMonth(time)).toMatch(/28/);
    expect(formatDayMonth(time)).not.toMatch(/2026/);
    expect(formatClock(time)).toMatch(/05/);
  });
});
