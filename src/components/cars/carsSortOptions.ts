import type { CarSummary } from '../../../shared/types/cars/carsOverview.js';
import type { SortOption } from '../common/dropdown/SortDropdown.js';
import type { TableSort } from '../common/table/SortHeaderCell.js';

/** The columns of the cars table; the sort dropdown picks one, a click on its header turns its direction. */
export type CarsSortKey = 'name' | 'laps' | 'km' | 'sessions' | 'layouts' | 'records' | 'pace' | 'last';

export type CarsSort = TableSort<CarsSortKey>;

export const DEFAULT_CARS_SORT: CarsSort = { key: 'laps', dir: 'desc' };

/** The direction a column opens in: A to Z, the strongest pace (lowest percentage), else the most and the latest first. */
export const CARS_FIRST_DIRECTION: Record<CarsSortKey, CarsSort['dir']> = {
  name: 'asc', laps: 'desc', km: 'desc', sessions: 'desc', layouts: 'desc', records: 'desc', pace: 'asc', last: 'desc',
};

const LABELS: Record<CarsSortKey, Record<CarsSort['dir'], string>> = {
  name: { asc: 'Name (A-Z)', desc: 'Name (Z-A)' },
  laps: { desc: 'Laps (Most First)', asc: 'Laps (Fewest First)' },
  km: { desc: 'Distance (Longest First)', asc: 'Distance (Shortest First)' },
  sessions: { desc: 'Sessions (Most First)', asc: 'Sessions (Fewest First)' },
  layouts: { desc: 'Circuits (Most First)', asc: 'Circuits (Fewest First)' },
  records: { desc: 'Records (Most First)', asc: 'Records (Fewest First)' },
  pace: { asc: 'Pace (Strongest First)', desc: 'Pace (Weakest First)' },
  last: { desc: 'Last Driven (Newest First)', asc: 'Last Driven (Oldest First)' },
};

const DROPDOWN_ORDER: readonly CarsSortKey[] = ['laps', 'km', 'sessions', 'layouts', 'records', 'pace', 'last', 'name'];

/** The dropdown's options, one per column: the active one labelled in its current direction, the others in their first. */
export function carsSortOptions(sort: CarsSort): SortOption<CarsSortKey>[] {
  return DROPDOWN_ORDER.map(key => ({ value: key, label: LABELS[key][key === sort.key ? sort.dir : CARS_FIRST_DIRECTION[key]] }));
}

/** The value a column sorts by; null where the car has none, which sorts last in both directions. */
function sortValue(car: CarSummary, key: CarsSortKey): string | number | null {
  switch (key) {
    case 'name': return car.model;
    case 'laps': return car.laps;
    case 'km': return car.km;
    case 'sessions': return car.sessions;
    case 'layouts': return car.layouts;
    case 'records': return car.records;
    case 'pace': return car.paceLevel;
    case 'last': return car.lastDrivenTimestamp;
  }
}

const byName = (a: CarSummary, b: CarSummary): number => a.model.localeCompare(b.model);

/** A class's driven cars in the chosen order; ties, and the cars with no value, fall back to the name. */
export function sortDrivenCars(cars: readonly CarSummary[], sort: CarsSort): CarSummary[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return cars.filter(car => car.laps > 0).sort((a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    if (va === null || vb === null) return va === vb ? byName(a, b) : va === null ? 1 : -1;
    const order = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
    return order * sign || byName(a, b);
  });
}
