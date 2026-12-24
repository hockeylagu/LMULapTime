/** Counts and sizes, so one figure reads the same on every page. */

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** 1,234,567: whole, with the reader's thousands separators; a missing or non-finite value is "—". */
export function formatNumber(value?: number | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString();
}

/** The word for `count`: "replay" for one, "replays" otherwise; pass the plural for irregular words ("category", "categories"). */
export function plural(count: number, singular: string, many = `${singular}s`): string {
  return count === 1 ? singular : many;
}

/** "1 replay", "2 replays", "0 replays": the count and its word. */
export function pluralize(count: number, singular: string, many = `${singular}s`): string {
  return `${formatNumber(count)} ${plural(count, singular, many)}`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st: a whole count as a rank. */
export function ordinal(count: number): string {
  const teen = count % 100 >= 11 && count % 100 <= 13;
  const suffix = teen ? 'th' : ['th', 'st', 'nd', 'rd'][count % 10] ?? 'th';
  return `${count}${suffix}`;
}

/** 512 B, 1.5 KB, 12.3 MB, 4.89 GB, 1,200.00 TB: the unit steps up every 1024. Missing or invalid is 0 B. */
export function formatBytes(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 B';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${Math.round(value)} B`;
  const digits = unit >= 3 ? 2 : 1;
  return `${value >= 1000 ? value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : value.toFixed(digits)} ${UNITS[unit]}`;
}
