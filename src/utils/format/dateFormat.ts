/** Dates and times, in the reader's locale: four shapes, so one moment reads the same on every page. */

const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const DAY_MONTH = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const CLOCK = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

/** "Sep 28, 2026": a day. */
export const formatDay = (time: number | Date): string => DAY.format(time);

/** "Sep 28": a day of a short span (a chart's axis, a recent drive). */
export const formatDayMonth = (time: number | Date): string => DAY_MONTH.format(time);

/** "14:05": a time of day. */
export const formatClock = (time: number | Date): string => CLOCK.format(time);

/** Timestamps before 2000 are a zero or default value, never a real session, replay or sync. */
const EARLIEST_REAL_MS = Date.UTC(2000, 0, 1);

/** A moment: "Sep 28, 2026, 14:05". A missing, invalid or epoch-zero value is `fallback`. */
export function formatDateTime(value: string | number | Date | null | undefined, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() < EARLIEST_REAL_MS) return fallback;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
