import type { CarClassPace, CarPaceLap } from '../../../shared/types/cars/carsOverview.js';

/**
 * One step of the chart, a driving day or a rated session: each class's level then (held between its drives) and the
 * best lap of the classes that drove in it.
 */
export interface PaceChartRow {
  /** By date: local midnight of the day; by session: the session's start. In ms. */
  time: number;
  /** The row's place on the horizontal axis: `time` by date, the row's index by session. */
  x: number;
  levels: Record<string, number | null>;
  bests: Record<string, { best: CarPaceLap; sessions: number }>;
}

/** The chart's horizontal axis: calendar time, or the rated sessions evenly spaced. */
export type PaceAxis = 'date' | 'session';

/** Local midnight of a `YYYY/MM/DD` day, in ms. */
export const paceDayTime = (day: string): number => {
  const [year, month, date] = day.split('/').map(Number);
  return new Date(year, month - 1, date).getTime();
};

/** Each class's level on the rows: held from the row of its own drive on, ended after its last one. */
function holdLevels(rows: readonly PaceChartRow[], carClass: string, levelOf: ReadonlyMap<PaceChartRow, number | null>): void {
  const last = rows.findLastIndex(row => levelOf.has(row));
  let level: number | null = null;
  rows.forEach((row, index) => {
    if (levelOf.has(row)) level = levelOf.get(row) ?? null;
    row.levels[carClass] = index <= last ? level : null;
  });
}

/**
 * The classes' days on one time axis. A level holds between a class's drives and ends on its last one: a class not
 * driven since August stops there, so its line never reads as a plateau it did not drive.
 */
export function buildPaceRows(pace: readonly CarClassPace[]): PaceChartRow[] {
  const days = [...new Set(pace.flatMap(series => series.days.map(day => day.day)))].sort();
  const rows = days.map<PaceChartRow>(day => ({ time: paceDayTime(day), x: paceDayTime(day), levels: {}, bests: {} }));
  const rowOf = new Map(days.map((day, index) => [day, rows[index]]));
  for (const series of pace) {
    const levelOf = new Map<PaceChartRow, number | null>();
    for (const day of series.days) {
      const row = rowOf.get(day.day)!;
      row.bests[series.carClass] = { best: day.best, sessions: day.sessions };
      levelOf.set(row, day.level);
    }
    holdLevels(rows, series.carClass, levelOf);
  }
  return rows;
}

/**
 * The classes' rated sessions in time order (ties by session id), evenly spaced: x is the row's index. Each row holds
 * the lap of the one class that drove it; the levels hold and end as the days' do.
 */
export function buildSessionPaceRows(pace: readonly CarClassPace[]): PaceChartRow[] {
  const sessions = pace.flatMap(series => series.sessions.map(session => ({ carClass: series.carClass, session })))
    .sort((a, b) => a.session.timestamp - b.session.timestamp || a.session.best.sessionId.localeCompare(b.session.best.sessionId));
  const rows = sessions.map<PaceChartRow>(({ carClass, session }, index) => ({ time: session.timestamp, x: index, levels: {},
    bests: { [carClass]: { best: session.best, sessions: 1 } } }));
  for (const series of pace) {
    const levelOf = new Map<PaceChartRow, number | null>();
    sessions.forEach((item, index) => { if (item.carClass === series.carClass) levelOf.set(rows[index], item.session.level); });
    holdLevels(rows, series.carClass, levelOf);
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

/** The opening row of a period from `start`: the levels the classes driven in it bring in; null when none brings one, or a drive falls on its first day. */
function openingRow(rows: readonly PaceChartRow[], inside: readonly PaceChartRow[], start: number): PaceChartRow | null {
  const before = rows.findLast(row => row.time < start);
  if (!inside.length || !before || daysBefore(inside[0].time, 0) === start) return null;
  const levels = Object.fromEntries(Object.entries(before.levels)
    .map(([carClass, level]) => [carClass, inside[0].levels[carClass] != null ? level : null]));
  return Object.values(levels).some(level => level !== null) ? { time: start, x: start, levels, bests: {} } : null;
}

/**
 * The rows from `start` on. A class driven in the period opens on the level it brings into it, on a row with no lap at
 * the period's first day; by session that row takes x 0 and the sessions are spaced again after it.
 */
export function windowPaceRows(rows: readonly PaceChartRow[], start: number, axis: PaceAxis): PaceChartRow[] {
  const inside = rows.filter(row => row.time >= start);
  const opening = openingRow(rows, inside, start);
  const shown = opening ? [opening, ...inside] : inside;
  return axis === 'date' ? shown : shown.map((row, index) => ({ ...row, x: index }));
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

/**
 * The session axis: a tick on the first session of each month, or of each day when the sessions span a few weeks (as
 * `paceTimeTicks`); a period's opening row, with no session, gets none. A tick closer than a `max`-th of the rows to
 * the one before it is dropped, so the labels never crowd one another and number `max` at most.
 */
export function paceSessionTicks(rows: readonly PaceChartRow[], max = 12): PaceTimeTicks {
  const sessions = rows.filter(row => Object.keys(row.bests).length > 0);
  if (!sessions.length) return { ticks: [], byDay: true };
  const byDay = Math.round((sessions[sessions.length - 1].time - sessions[0].time) / DAY_MS) <= 45;
  const key = (time: number) => { const date = new Date(time); return byDay ? date.toDateString() : `${date.getFullYear()}-${date.getMonth()}`; };
  const gap = rows.length / max;
  const ticks: number[] = [];
  sessions.forEach((row, index) => {
    const opens = index === 0 || key(sessions[index - 1].time) !== key(row.time);
    if (opens && (!ticks.length || row.x - ticks[ticks.length - 1] >= gap)) ticks.push(row.x);
  });
  return { ticks, byDay };
}

/** How far a class's level moved over the rows, in percentage points (negative = closer to the target), and between which days. */
export function levelMove(rows: readonly PaceChartRow[], carClass: string): { change: number; since: number; until: number } | null {
  const first = rows.find(row => row.levels[carClass] != null);
  const last = rows.findLast(row => row.levels[carClass] != null);
  const from = first?.levels[carClass], to = last?.levels[carClass];
  if (!first || !last || first === last || from == null || to == null) return null;
  return { change: Number((to - from).toFixed(1)), since: first.time, until: last.time };
}
