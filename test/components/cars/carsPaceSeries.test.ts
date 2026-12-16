import { describe, expect, it } from 'vitest';
import type { CarClassPace, CarPaceDay, CarPaceLap, CarPaceSession } from '../../../shared/types/cars/carsOverview.js';
import {
  buildPaceRows, buildSessionPaceRows, daysBefore, levelMove, paceScale, paceSessionTicks, paceTimeTicks, windowPaceRows, type PaceChartRow,
} from '../../../src/components/cars/carsPaceSeries.js';
import { sortDrivenCars } from '../../../src/components/cars/carsSortOptions.js';

const lap = (sessionId: string, percentage: number): CarPaceLap => ({ sessionId, percentage, lapTime: percentage, track: 'Monza', layoutKey: 'monza_gp', car: 'BMW M4 LMGT3' });
const day = (date: string, percentage: number, level: number | null, sessions = 1): CarPaceDay => ({ day: date, sessions, level, best: lap(`${date}-${percentage}`, percentage) });
const series = (carClass: string, days: CarPaceDay[], sessions: CarPaceSession[] = []): CarClassPace => ({ carClass, level: days.at(-1)?.level ?? null, circuits: [], days, sessions });
const at = (year: number, month: number, date: number, hour = 0): number => new Date(year, month - 1, date, hour).getTime();
const session = (timestamp: number, id: string, percentage: number, level: number | null): CarPaceSession => ({ timestamp, level, best: lap(id, percentage) });
/** One GT3 session at each time, on one level. */
const rowsOf = (times: readonly number[]) => buildSessionPaceRows([series('GT3', [], times.map((time, index) => session(time, `s${String(index).padStart(3, '0')}`, 104, 104)))]);
const dates = (times: readonly number[]): number[] => times.map(time => new Date(time).getDate());

// One session a day at 10:00; g2 and h1 start together, and the session id settles their order.
const gt3 = series('GT3', [day('2026/05/30', 106, null), day('2026/06/02', 105, 105), day('2026/07/10', 103.4, 103.4)],
  [session(at(2026, 5, 30, 10), 'g1', 106, null), session(at(2026, 6, 2, 10), 'g2', 105, 105), session(at(2026, 7, 10, 10), 'g3', 103.4, 103.4)]);
const hyper = series('Hyper', [day('2026/06/02', 104, null), day('2026/06/20', 112, 104), day('2026/06/25', 104.5, 104)],
  [session(at(2026, 6, 2, 10), 'h1', 104, null), session(at(2026, 6, 20, 10), 'h2', 112, 104), session(at(2026, 6, 25, 10), 'h3', 104.5, 104)]);
const sessionIds = (rows: readonly PaceChartRow[]) => rows.map(row => Object.values(row.bests)[0]?.best.sessionId ?? null);

describe('cars pace series', () => {
  it('puts the classes on one day axis, each level held to its class\'s last drive', () => {
    const rows = buildPaceRows([hyper, gt3]);
    expect(dates(rows.map(row => row.time))).toEqual([30, 2, 20, 25, 10]);
    expect(rows.map(row => row.time)).toEqual(rows.map(row => row.time).toSorted((a, b) => a - b));
    expect(rows.map(row => row.levels.GT3)).toEqual([null, 105, 105, 105, 103.4]);
    // The Hypercar was last driven on the 25th: its line ends there, it does not run flat to July.
    expect(rows.map(row => row.levels.Hyper)).toEqual([null, null, 104, 104, null]);
    // A day's best belongs to the class that drove: the 20th is a Hypercar day only.
    expect(rows[2].bests).toEqual({ Hyper: { best: hyper.days[1].best, sessions: 1 } });
    expect(Object.keys(rows[1].bests).toSorted()).toEqual(['GT3', 'Hyper']);
    expect(buildPaceRows([])).toEqual([]);
  });

  it('scales to the levels, and to a class\'s day bests without its slowest tenth', () => {
    const rows = buildPaceRows([hyper, gt3]);
    expect(paceScale(rows)).toEqual({ domain: [103, 105], ticks: [103, 104, 105], offScale: 0 });
    expect(paceScale(rows, 'GT3')).toEqual({ domain: [103, 106], ticks: [103, 104, 105, 106], offScale: 0 });
    const spread = series('GT3', Array.from({ length: 10 }, (_, index) => day(`2026/06/${String(index + 1).padStart(2, '0')}`, index === 9 ? 118 : 103 + index * 0.1, 103)));
    expect(paceScale(buildPaceRows([spread]), 'GT3')).toEqual({ domain: [103, 104], ticks: [103, 104], offScale: 1 });
    // A wide span keeps six ticks at most, on whole steps.
    const wide = series('GT3', [day('2026/06/01', 113.2, 113.2), day('2026/06/02', 102.4, 102.4)]);
    expect(paceScale(buildPaceRows([wide]))).toMatchObject({ domain: [102, 114], ticks: [102, 105, 108, 111, 114] });
    expect(paceScale(buildPaceRows([series('GT3', [day('2026/06/01', 106, null)])]))).toBeNull();
    expect(paceScale([])).toBeNull();
  });

  it('ticks the months of a long span and the days of a short one', () => {
    const season = paceTimeTicks(at(2026, 5, 30), at(2026, 8, 10));
    expect(season.byDay).toBe(false);
    expect(season.ticks.map(tick => [new Date(tick).getMonth() + 1, new Date(tick).getDate()])).toEqual([[6, 1], [7, 1], [8, 1]]);
    // Six weeks or less: a tick each week counted back from the last day; ten days or less: every day.
    const weeks = paceTimeTicks(at(2026, 6, 10), at(2026, 7, 10));
    expect(weeks.byDay).toBe(true);
    expect(dates(weeks.ticks)).toEqual([12, 19, 26, 3, 10]);
    expect(dates(paceTimeTicks(at(2026, 7, 3), at(2026, 7, 10)).ticks)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(paceTimeTicks(at(2026, 6, 15), at(2026, 6, 15))).toEqual({ ticks: [at(2026, 6, 15)], byDay: true });
    expect(paceTimeTicks(at(2024, 1, 1), at(2026, 12, 31)).ticks.length).toBeLessThanOrEqual(12);
  });

  it('opens a period on the level a class brings into it', () => {
    const rows = buildPaceRows([hyper, gt3]);
    expect(daysBefore(new Date(2026, 6, 12, 15).getTime(), 30)).toBe(at(2026, 6, 12));
    const month = windowPaceRows(rows, at(2026, 6, 12), 'date');
    expect(dates(month.map(row => row.time))).toEqual([12, 20, 25, 10]);
    expect(month.map(row => row.levels.GT3)).toEqual([105, 105, 105, 103.4]);
    expect(month.map(row => row.levels.Hyper)).toEqual([null, 104, 104, null]);
    // The opening row is no driving day.
    expect(month.map(row => Object.keys(row.bests))).toEqual([[], ['Hyper'], ['Hyper'], ['GT3']]);
    // A class not driven in the period brings nothing in: only GT3 opens the last two weeks.
    expect(windowPaceRows(rows, at(2026, 6, 28), 'date').map(row => row.levels)).toEqual([{ GT3: 105, Hyper: null }, { GT3: 103.4, Hyper: null }]);
    // A drive on the period's first day needs no opening row; a period after the last drive is empty.
    expect(dates(windowPaceRows(rows, at(2026, 6, 20), 'date').map(row => row.time))).toEqual([20, 25, 10]);
    expect(windowPaceRows(rows, at(2026, 7, 11), 'date')).toEqual([]);
    expect(windowPaceRows(rows, at(2026, 1, 1), 'date')).toEqual(rows);
  });

  it('spaces the classes\' sessions evenly in time order, each level held to its class\'s last session', () => {
    const rows = buildSessionPaceRows([hyper, gt3]);
    expect(rows.map(row => row.x)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(sessionIds(rows)).toEqual(['g1', 'g2', 'h1', 'h2', 'h3', 'g3']);
    expect(rows[2].time).toBe(at(2026, 6, 2, 10));
    expect(rows.map(row => row.levels.GT3)).toEqual([null, 105, 105, 105, 105, 103.4]);
    // The Hypercar's last session is the 25th: its line ends there.
    expect(rows.map(row => row.levels.Hyper)).toEqual([null, null, null, 104, 104, null]);
    // A session's lap belongs to the one class that drove it.
    expect(rows[2].bests).toEqual({ Hyper: { best: hyper.sessions[0].best, sessions: 1 } });
    expect(buildSessionPaceRows([])).toEqual([]);
  });

  it('opens a period of sessions as a period of days: on the level brought in, at x 0, the sessions after it', () => {
    const rows = buildSessionPaceRows([hyper, gt3]);
    const month = windowPaceRows(rows, at(2026, 6, 12), 'session');
    expect(month.map(row => row.x)).toEqual([0, 1, 2, 3]);
    expect(sessionIds(month)).toEqual([null, 'h2', 'h3', 'g3']);
    expect(month[0]).toEqual({ time: at(2026, 6, 12), x: 0, levels: { GT3: 105, Hyper: null }, bests: {} });
    expect(month.map(row => row.levels.GT3)).toEqual([105, 105, 105, 103.4]);
    expect(month.map(row => row.levels.Hyper)).toEqual([null, 104, 104, null]);
    // The opening row has no tick: the ticks sit on the sessions.
    expect(paceSessionTicks(month)).toEqual({ ticks: [1, 2, 3], byDay: true });
    // The same rules as by date: only GT3 opens the last two weeks; a session on the first day needs no opening row.
    expect(windowPaceRows(rows, at(2026, 6, 28), 'session').map(row => [row.x, row.levels])).toEqual([[0, { GT3: 105, Hyper: null }], [1, { GT3: 103.4, Hyper: null }]]);
    expect(sessionIds(windowPaceRows(rows, at(2026, 6, 20), 'session'))).toEqual(['h2', 'h3', 'g3']);
    expect(windowPaceRows(rows, at(2026, 7, 11), 'session')).toEqual([]);
    // The window spaces copies: the all-time rows keep their places.
    expect(rows[3].x).toBe(3);
  });

  it('moves a level by as much in a period by session as by date', () => {
    expect(levelMove(windowPaceRows(buildSessionPaceRows([hyper, gt3]), at(2026, 6, 28), 'session'), 'GT3')).toMatchObject({ change: -1.6, since: at(2026, 6, 28) });
    for (const start of [at(2026, 6, 12), at(2026, 6, 20), at(2026, 6, 28)]) {
      for (const carClass of ['GT3', 'Hyper']) {
        const byDate = levelMove(windowPaceRows(buildPaceRows([hyper, gt3]), start, 'date'), carClass);
        const bySession = levelMove(windowPaceRows(buildSessionPaceRows([hyper, gt3]), start, 'session'), carClass);
        expect(bySession?.change).toBe(byDate?.change);
      }
    }
  });

  it('ticks the first session of each month, or of each day over a few weeks, never crowded', () => {
    // A year of three sessions a month: a tick on each month's first.
    const year = rowsOf(Array.from({ length: 36 }, (_, index) => at(2026, Math.floor(index / 3) + 1, 5 + (index % 3) * 7)));
    expect(paceSessionTicks(year)).toEqual({ ticks: [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33], byDay: false });
    // A single February session sits right before March's first: March's tick would collide with it and is dropped.
    const crowded = rowsOf([...Array.from({ length: 10 }, (_, index) => at(2026, 1, index + 1)), at(2026, 2, 15),
      ...Array.from({ length: 10 }, (_, index) => at(2026, 3, index + 1))]);
    expect(paceSessionTicks(crowded)).toEqual({ ticks: [0, 10], byDay: false });
    // At most twelve labels over years of sessions.
    const years = rowsOf(Array.from({ length: 300 }, (_, index) => at(2024, 1, 1 + index * 3)));
    expect(paceSessionTicks(years).ticks.length).toBeLessThanOrEqual(12);
    // Over a few weeks the ticks are days: two sessions on the 3rd make one tick.
    const days = rowsOf([at(2026, 7, 1, 9), at(2026, 7, 3, 9), at(2026, 7, 3, 14), at(2026, 7, 8, 9)]);
    expect(paceSessionTicks(days)).toEqual({ ticks: [0, 1, 3], byDay: true });
    expect(paceSessionTicks([])).toEqual({ ticks: [], byDay: true });
  });

  it('measures the move of a level between its first and last days', () => {
    const rows = buildPaceRows([hyper, gt3]);
    expect(levelMove(rows, 'GT3')).toEqual({ change: -1.6, since: at(2026, 6, 2), until: at(2026, 7, 10) });
    expect(levelMove(rows, 'Hyper')).toEqual({ change: 0, since: at(2026, 6, 20), until: at(2026, 6, 25) });
    expect(levelMove(windowPaceRows(rows, at(2026, 6, 28), 'date'), 'GT3')).toMatchObject({ change: -1.6, since: at(2026, 6, 28) });
    expect(levelMove(rows, 'LMP3')).toBeNull();
    // A level first reached on the last row has not moved yet.
    expect(levelMove(rows.slice(0, 2), 'GT3')).toBeNull();
    expect(levelMove([], 'GT3')).toBeNull();
  });
});

const car = (model: string, laps: number, km: number, lastDrivenTimestamp: number | null) => ({ model, carClass: 'GT3', sessions: 1, laps, km, layouts: 1, lastDrivenTimestamp, bestPace: null, paceLevel: null, records: 0 });
const cars = [car('Bravo', 5, 90, 300), car('Alpha', 5, 20, 100), car('Charlie', 9, 50, 200), car('Never', 0, 0, null)];
const order = (sortBy: Parameters<typeof sortDrivenCars>[1]) => sortDrivenCars(cars, sortBy).map(item => item.model);

describe('cars sort', () => {
  it('orders the driven cars and leaves out the others', () => {
    expect(order({ key: 'laps', dir: 'desc' })).toEqual(['Charlie', 'Alpha', 'Bravo']);
    // Ties fall back to the name in both directions.
    expect(order({ key: 'laps', dir: 'asc' })).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(order({ key: 'km', dir: 'desc' })).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(order({ key: 'last', dir: 'desc' })).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(order({ key: 'name', dir: 'asc' })).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(order({ key: 'name', dir: 'desc' })).toEqual(['Charlie', 'Bravo', 'Alpha']);
  });

  it('sorts the cars without a value last in both directions', () => {
    const paced = [{ ...cars[0], paceLevel: 103 }, { ...cars[1], paceLevel: null }, { ...cars[2], paceLevel: 101 }];
    const pace = (dir: 'asc' | 'desc') => sortDrivenCars(paced, { key: 'pace', dir }).map(item => item.model);
    expect(pace('asc')).toEqual(['Charlie', 'Bravo', 'Alpha']);
    expect(pace('desc')).toEqual(['Bravo', 'Charlie', 'Alpha']);
  });
});
