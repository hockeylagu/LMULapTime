import type { ReferenceBenchmarkDiff, ReferenceBenchmarkDiffItem } from '../../../../shared/types/index.js';
import type { CircuitSpecification } from '../../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { classRank } from '../../../../shared/domain/vehicleMapping.js';
import { storedSetting } from '../../../utils/storedSetting.js';
import type { TableSort } from '../../common/table/SortHeaderCell.js';

/** Show only the targets on a layout and class you have driven (on by default). */
export const benchmarkChangesMineOnly = storedSetting('lmu-benchmark-changes-mine-v1', saved => saved !== 'false');
/** The car class the list shows, or 'All'. */
export const benchmarkChangesClass = storedSetting('lmu-benchmark-changes-class-v1', saved => saved ?? 'All', value => value);

/** One changed target with its layout resolved once. */
export interface BenchmarkChangeRow {
  item: ReferenceBenchmarkDiffItem;
  spec: CircuitSpecification;
}

export type ChangeSortKey = 'layout' | 'class' | 'change' | 'sessions';

/** Each column's first direction: layouts A to Z, the fastest class first, the biggest drop first, the most driven first. */
export const CHANGE_SORT_FIRST: Record<ChangeSortKey, TableSort<ChangeSortKey>['dir']> = { layout: 'asc', class: 'desc', change: 'asc', sessions: 'desc' };

export const DEFAULT_CHANGE_SORT: TableSort<ChangeSortKey> = { key: 'sessions', dir: 'desc' };

/** Every target an update added, changed or removed. */
export function benchmarkChangeRows(diff: ReferenceBenchmarkDiff): BenchmarkChangeRow[] {
  return [...diff.added, ...diff.updated, ...diff.removed].map(item => ({ item, spec: getCircuitSpecification(item.trackName) }));
}

export const drivenSessions = (item: ReferenceBenchmarkDiffItem): number => item.impact?.affectedSessionsCount ?? 0;

/** How far the target moved, in seconds; null for a new or removed target. */
export function targetChange(item: ReferenceBenchmarkDiffItem): number | null {
  return item.oldAlienSec !== undefined && item.newAlienSec !== undefined ? item.newAlienSec - item.oldAlienSec : null;
}

function sortValue(row: BenchmarkChangeRow, key: ChangeSortKey): string | number | null {
  switch (key) {
    case 'layout': return row.spec.shortName;
    case 'class': return classRank(row.item.carClass);
    case 'change': return targetChange(row.item);
    case 'sessions': return drivenSessions(row.item);
  }
}

/** The rows in the table's order; a row with nothing to sort on (a new target has no change) goes last either way. */
export function sortChangeRows(rows: readonly BenchmarkChangeRow[], sort: TableSort<ChangeSortKey>): BenchmarkChangeRow[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    const order = typeof va === 'string' ? va.localeCompare(String(vb)) : va - Number(vb);
    return order * sign || a.spec.shortName.localeCompare(b.spec.shortName);
  });
}
