import type { CarCircuit } from '../../../shared/types/cars/carDetail.js';

export type CircuitSortKey = 'circuit' | 'pace' | 'classBest' | 'laps' | 'sessions' | 'lastDriven';

/** `asc` runs from the smallest value up. */
export interface CircuitSort { key: CircuitSortKey; dir: 'asc' | 'desc'; }

/** A circuit with the short name the table shows, which the Circuit column sorts by. */
export interface CircuitRow { circuit: CarCircuit; name: string; }

/** The server's order: benchmark pace, strongest (lowest percentage) first. */
export const DEFAULT_CIRCUIT_SORT: CircuitSort = { key: 'pace', dir: 'asc' };

/** The direction a column opens in: A to Z, strongest, smallest gap; then the most laps, sessions and the latest first. */
export const FIRST_DIRECTION: Record<CircuitSortKey, CircuitSort['dir']> = {
  circuit: 'asc', pace: 'asc', classBest: 'asc', laps: 'desc', sessions: 'desc', lastDriven: 'desc',
};

/** The value a column sorts by; null where the row has none, which sorts last in both directions. */
function sortValue({ circuit, name }: CircuitRow, key: CircuitSortKey): string | number | null {
  switch (key) {
    case 'circuit': return name;
    case 'pace': return circuit.bestPacePercentage;
    case 'classBest': return circuit.classBest?.isThisCar ? 0 : circuit.classBest ? circuit.gapToClassBest : null;
    case 'laps': return circuit.laps;
    case 'sessions': return circuit.sessions;
    case 'lastDriven': return circuit.lastDrivenTimestamp;
  }
}

/** The rows in the sort's order, a copy; ties and rows without a value keep the server's order. */
export function sortCircuitRows(rows: readonly CircuitRow[], sort: CircuitSort): CircuitRow[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return rows
    .map(row => ({ row, value: sortValue(row, sort.key) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) return a.value === b.value ? 0 : a.value === null ? 1 : -1;
      const order = typeof a.value === 'string' ? a.value.localeCompare(b.value as string) : a.value - (b.value as number);
      return order * sign;
    })
    .map(item => item.row);
}
