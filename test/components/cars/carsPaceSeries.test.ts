import { describe, expect, it } from 'vitest';
import type { CarClassPace, CarPaceDay } from '../../../shared/types/cars/carsOverview.js';
import { buildPaceRows, daysBefore, levelMove, paceScale, paceTimeTicks, windowPaceRows } from '../../../src/components/cars/carsPaceSeries.js';
import { sortDrivenCars } from '../../../src/components/cars/carsSortOptions.js';

const day = (date: string, percentage: number, level: number | null, sessions = 1): CarPaceDay => ({
  day: date, sessions, level, best: { sessionId: `${date}-${percentage}`, percentage, lapTime: percentage, track: 'Monza', layoutKey: 'monza_gp', car: 'BMW M4 LMGT3' },
});
const series = (carClass: string, days: CarPaceDay[]): CarClassPace => ({ carClass, level: days.at(-1)?.level ?? null, circuits: [], days });
const at = (year: number, month: number, date: number): number => new Date(year, month - 1, date).getTime();
const dates = (times: readonly number[]): number[] => times.map(time => new Date(time).getDate());

const gt3 = series('GT3', [day('2026/05/30', 106, null), day('2026/06/02', 105, 105), day('2026/07/10', 103.4, 103.4)]);
const hyper = series('Hyper', [day('2026/06/02', 104, null), day('2026/06/20', 112, 104), day('2026/06/25', 104.5, 104)]);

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
    const month = windowPaceRows(rows, at(2026, 6, 12));
    expect(dates(month.map(row => row.time))).toEqual([12, 20, 25, 10]);
    expect(month.map(row => row.levels.GT3)).toEqual([105, 105, 105, 103.4]);
    expect(month.map(row => row.levels.Hyper)).toEqual([null, 104, 104, null]);
    // The opening row is no driving day.
    expect(month.map(row => Object.keys(row.bests))).toEqual([[], ['Hyper'], ['Hyper'], ['GT3']]);
    // A class not driven in the period brings nothing in: only GT3 opens the last two weeks.
    expect(windowPaceRows(rows, at(2026, 6, 28)).map(row => row.levels)).toEqual([{ GT3: 105, Hyper: null }, { GT3: 103.4, Hyper: null }]);
    // A drive on the period's first day needs no opening row; a period after the last drive is empty.
    expect(dates(windowPaceRows(rows, at(2026, 6, 20)).map(row => row.time))).toEqual([20, 25, 10]);
    expect(windowPaceRows(rows, at(2026, 7, 11))).toEqual([]);
    expect(windowPaceRows(rows, at(2026, 1, 1))).toEqual(rows);
  });

  it('measures the move of a level between its first and last days', () => {
    const rows = buildPaceRows([hyper, gt3]);
    expect(levelMove(rows, 'GT3')).toEqual({ change: -1.6, since: at(2026, 6, 2), until: at(2026, 7, 10) });
    expect(levelMove(rows, 'Hyper')).toEqual({ change: 0, since: at(2026, 6, 20), until: at(2026, 6, 25) });
    expect(levelMove(windowPaceRows(rows, at(2026, 6, 28)), 'GT3')).toMatchObject({ change: -1.6, since: at(2026, 6, 28) });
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
    expect(order('laps-desc')).toEqual(['Charlie', 'Alpha', 'Bravo']);
    expect(order('km-desc')).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(order('last-desc')).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(order('name-asc')).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });
});
