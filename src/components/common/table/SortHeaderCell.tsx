import React from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { FOCUS_RING } from '../buttonStyles.js';
import { HEADER_CELL, TEXT_ALIGN, type ColumnAlign } from './tableStyles.js';

/** A table's sort: the column and its direction, `asc` from the smallest value up. */
export interface TableSort<K extends string> { key: K; dir: 'asc' | 'desc'; }

/** The next sort after a click on a column: the other direction on the active one, else the column's own first direction. */
export function nextTableSort<K extends string>(current: TableSort<K>, key: K, firstDirection: Record<K, TableSort<K>['dir']>): TableSort<K> {
  return current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDirection[key] };
}

const JUSTIFY: Record<ColumnAlign, string> = { left: '', center: 'justify-center', right: 'flex-row-reverse' };

export interface SortHeaderCellProps<K extends string> {
  label: React.ReactNode;
  align?: ColumnAlign;
  /** Absent on a column that does not sort: a plain header. */
  sortKey?: K;
  sort?: TableSort<K>;
  onSort?: (key: K) => void;
  /** What the column measures, when its label does not say it. */
  hint?: string;
  /** Replaces the standard padding (`HEADER_CELL`) and adds a width or a sticky surface. */
  className?: string;
}

/**
 * A column header of the data table grammar. A sortable one is a button inside the th: the sorted column's label turns
 * white with its direction arrow; the others show the sortable mark only on hover or keyboard focus. The mark's room is
 * kept, so nothing moves, and it sits on the inner side of a right-aligned label, which keeps its edge with the figures.
 */
export function SortHeaderCell<K extends string>({ label, align = 'left', sortKey, sort, onSort, hint, className = HEADER_CELL }: SortHeaderCellProps<K>): React.ReactElement {
  const sortable = sortKey !== undefined && sort !== undefined && onSort !== undefined;
  const active = sortable && sort.key === sortKey;
  const Mark = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th scope="col" title={sortable ? undefined : hint} className={`${className} ${TEXT_ALIGN[align]}`}
      aria-sort={!sortable ? undefined : active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      {!sortable ? label : (
        <button type="button" onClick={() => onSort(sortKey)} title={hint}
          className={`group inline-flex items-center gap-1 -mx-1 px-1 py-0.5 rounded uppercase tracking-wider whitespace-nowrap cursor-pointer ${JUSTIFY[align]} ${FOCUS_RING} ${active ? 'text-lmu-text' : 'hover:text-lmu-text'}`}>
          {label}
          <Mark aria-hidden="true" data-testid="sort-mark"
            className={`w-3 h-3 shrink-0 ${active ? '' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-lmu-muted'}`} />
        </button>
      )}
    </th>
  );
}
