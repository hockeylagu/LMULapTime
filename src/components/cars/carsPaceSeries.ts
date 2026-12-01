import type { CarClassPace, CarPaceDayBest } from '../../../shared/types/cars/carsOverview.js';

/** One driving day of the chart: each class's level that day (held between its drives) and its own best lap of the day. */
export interface PaceChartRow {
  /** Local midnight of the day, in ms: the x value. */
  time: number;
  levels: Record<string, number | null>;
  bests: Record<string, { best: CarPaceDayBest; sessions: number }>;
}

/** Local midnight of a `YYYY/MM/DD` day, in ms. */
export const paceDayTime = (day: string): number => {
  const [year, month, date] = day.split('/').map(Number);
  return new Date(year, month - 1, date).getTime();
};

/**
 * The classes' days on one time axis. A level holds between a class's drives and ends on its last one: a class not
 * driven since August stops there, so its line never reads as a plateau it did not drive.
 */
export function buildPaceRows(pace: readonly CarClassPace[]): PaceChartRow[] {
  const days = [...new Set(pace.flatMap(series => series.days.map(day => day.day)))].sort();
  const rows = days.map<PaceChartRow>(day => ({ time: paceDayTime(day), levels: {}, bests: {} }));
  const rowOf = new Map(days.map((day, index) => [day, rows[index]]));
  for (const series of pace) {
    for (const day of series.days) rowOf.get(day.day)!.bests[series.carClass] = { best: day.best, sessions: day.sessions };
    const levelOf = new Map(series.days.map(day => [day.day, day.level]));
    const lastDay = series.days.at(-1)?.day ?? '';
    let level: number | null = null;
    days.forEach((day, index) => {
      if (levelOf.has(day)) level = levelOf.get(day) ?? null;
      rows[index].levels[series.carClass] = day <= lastDay ? level : null;
    });
  }
  return rows;
}

export interface PaceScale {
  /** Whole percentages bounding the plotted values. */
  domain: [number, number];
  /** At most six evenly spaced whole percentages from the bottom of the domain to its top. */
  ticks: number[];
  /** Day bests above the scale: a few slow days would otherwise flatten the level lines. */
  offScale: number;
}

/** The y scale: every level, and with `bestsOf` that class's day bests up to their 90th percentile. */
export function paceScale(rows: readonly PaceChartRow[], bestsOf?: string): PaceScale | null {
  const levels = rows.flatMap(row => Object.values(row.levels)).filter((level): level is number => level !== null);
  const bests = bestsOf ? rows.flatMap(row => row.bests[bestsOf]?.best.percentage ?? []).sort((a, b) => a - b) : [];
  if (!levels.length && !bests.length) return null;
  const shownBests = bests.slice(0, Math.max(1, Math.ceil(bests.length * 0.9)));
  const values = [...levels, ...(bests.length ? shownBests : [])];
  const low = Math.floor(Math.min(...values, ...bests.slice(0, 1)));
  const span = Math.max(Math.ceil(Math.max(...values)) - low, 1);
  const step = Math.ceil(span / 5);
  const ticks = Array.from({ length: Math.ceil(span / step) + 1 }, (_, index) => low + index * step);
  const high = ticks[ticks.length - 1];
  return { domain: [low, high], ticks, offScale: bests.filter(value => value > high).length };
}

const DAY_MS = 86_400_000;

/** Local midnight `days` days before the day of `time`. */
export const daysBefore = (time: number, days: number): number => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date.getTime();
};

export type PacePeriod = 'all' | 'year' | 'quarter' | 'month' | 'week';
/** The same day counts as the track page's history ranges. */
export const PACE_PERIOD_DAYS: Record<Exclude<PacePeriod, 'all'>, number> = { year: 365, quarter: 90, month: 30, week: 7 };

/** The rows from `start` on. A class driven in the period opens on the level it brings into it. */
export function windowPaceRows(rows: readonly PaceChartRow[], start: number): PaceChartRow[] {
  const inside = rows.filter(row => row.time >= start);
  const before = rows.findLast(row => row.time < start);
  if (!inside.length || !before || inside[0].time === start) return inside;
  const levels = Object.fromEntries(Object.entries(before.levels)
    .map(([carClass, level]) => [carClass, inside[0].levels[carClass] != null ? level : null]));
  return Object.values(levels).some(level => level !== null) ? [{ time: start, levels, bests: {} }, ...inside] : inside;
}

export interface PaceTimeTicks {
  ticks: number[];
  /** The ticks are days (a span of some weeks), not month starts. */
  byDay: boolean;
}

/** The time axis from `first` to `last`: the first of each month, thinned to at most `max`; over a few weeks, days counted back from `last`. */
export function paceTimeTicks(first: number, last: number, max = 12): PaceTimeTicks {
  const days = Math.round((last - first) / DAY_MS);
  if (days <= 45) {
    const step = days <= 10 ? 1 : 7;
    const ticks: number[] = [];
    for (let back = 0; back <= days; back += step) ticks.unshift(daysBefore(last, back));
    return { ticks, byDay: true };
  }
  const ticks: number[] = [];
  const cursor = new Date(first);
  cursor.setDate(1);
  cursor.setHours(0, 0, 0, 0);
  for (; cursor.getTime() <= last; cursor.setMonth(cursor.getMonth() + 1)) if (cursor.getTime() >= first) ticks.push(cursor.getTime());
  const step = Math.ceil(ticks.length / max);
  return { ticks: ticks.filter((_, index) => index % step === 0), byDay: false };
}

/** How far a class's level moved over the rows, in percentage points (negative = closer to the target), and between which days. */
export function levelMove(rows: readonly PaceChartRow[], carClass: string): { change: number; since: number; until: number } | null {
  const first = rows.find(row => row.levels[carClass] != null);
  const last = rows.findLast(row => row.levels[carClass] != null);
  const from = first?.levels[carClass], to = last?.levels[carClass];
  if (!first || !last || first === last || from == null || to == null) return null;
  return { change: Number((to - from).toFixed(1)), since: first.time, until: last.time };
}
