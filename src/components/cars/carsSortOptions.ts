import type { CarSummary } from '../../../shared/types/cars/carsOverview.js';
import type { SortOption } from '../common/dropdown/SortDropdown.js';

export type CarsSortOption = 'laps-desc' | 'km-desc' | 'last-desc' | 'name-asc';

export const CARS_SORT_OPTIONS: readonly SortOption<CarsSortOption>[] = [
  { value: 'laps-desc', label: 'Most Driven (Laps)' },
  { value: 'km-desc', label: 'Distance (Longest First)' },
  { value: 'last-desc', label: 'Last Driven (Newest First)' },
  { value: 'name-asc', label: 'Name (A-Z)' },
];

const byName = (a: CarSummary, b: CarSummary): number => a.model.localeCompare(b.model);

/** A class's driven cars in the chosen order; ties fall back to the name. */
export function sortDrivenCars(cars: readonly CarSummary[], sortBy: CarsSortOption): CarSummary[] {
  return cars.filter(car => car.laps > 0).sort((a, b) => {
    switch (sortBy) {
      case 'laps-desc': return b.laps - a.laps || byName(a, b);
      case 'km-desc': return b.km - a.km || byName(a, b);
      case 'last-desc': return (b.lastDrivenTimestamp ?? 0) - (a.lastDrivenTimestamp ?? 0) || byName(a, b);
      case 'name-asc': return byName(a, b);
    }
  });
}
