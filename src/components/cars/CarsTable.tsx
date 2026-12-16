import React from 'react';
import { Link } from 'react-router';
import type { CarClassGroup, CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { CarPace, LastDriven } from './CarCard.js';
import { carHref } from '../vehicle/carHref.js';
import { classLabel, classTotals } from './CarClassSection.js';
import { sortDrivenCars, type CarsSort, type CarsSortKey } from './carsSortOptions.js';
import { SortHeaderCell } from '../common/table/SortHeaderCell.js';
import { HEADER_CELL, TABLE, TABLE_BODY, TABLE_HEAD } from '../common/table/tableStyles.js';
import { carClassTone } from '../common/carClassTone.js';
import { formatNumber } from '../../utils/format/countFormat.js';

/** The longest laps bar, in pixels: the car with the most laps on the page. */
const BAR_MAX_PX = 240;
/** The header row, each column sorting the driven cars of every class. */
const HEADERS: readonly { label: string; key: CarsSortKey; align: 'left' | 'right'; width?: string }[] = [
  { label: 'Car', key: 'name', align: 'left' },
  { label: 'Laps', key: 'laps', align: 'left', width: 'w-[340px]' },
  { label: 'Distance', key: 'km', align: 'right', width: 'w-[110px]' },
  { label: 'Sessions', key: 'sessions', align: 'right', width: 'w-[90px]' },
  { label: 'Circuits', key: 'layouts', align: 'right', width: 'w-[90px]' },
  { label: 'Records', key: 'records', align: 'right', width: 'w-[90px]' },
  { label: 'Pace', key: 'pace', align: 'right', width: 'w-[170px]' },
  { label: 'Last driven', key: 'last', align: 'right', width: 'w-[130px]' },
];
const COLUMNS = HEADERS.length;
const CELL = 'px-3 py-2.5 text-right font-mono tabular-nums text-lmu-text-soft';
/** A car's name, the link to its page. */
const CAR_LINK = `inline-flex items-center gap-2 rounded-sm hover:text-lmu-text hover:underline underline-offset-4 ${FOCUS_RING}`;

const DrivenRow: React.FC<{ car: CarSummary; maxLaps: number }> = ({ car, maxLaps }) => (
  <tr>
    <th scope="row" className="px-3 py-2.5 text-sm font-semibold text-lmu-text">
      <Link to={carHref(car)} className={CAR_LINK}><CarLogo carType={car.model} size="sm" decorative />{car.model}</Link>
    </th>
    <td className="px-3 py-2.5">
      <span className="flex items-center gap-2.5">
        <span aria-hidden="true" data-testid="laps-bar" className={`h-2 rounded-[2px] shrink-0 ${carClassTone(car.carClass).bar}`}
          style={{ width: `${Math.max(2, Math.round((car.laps / maxLaps) * BAR_MAX_PX))}px` }} />
        <span className="font-mono font-bold tabular-nums text-lmu-text">{formatNumber(car.laps)}</span>
      </span>
    </td>
    <td className={CELL}>{formatNumber(car.km)} km</td>
    <td className={CELL}>{formatNumber(car.sessions)}</td>
    <td className={CELL}>{formatNumber(car.layouts)}</td>
    <td className={CELL}>{car.records > 0 ? formatNumber(car.records) : '—'}</td>
    <td className="px-3 py-2.5 text-right"><CarPace car={car} /></td>
    <td className={CELL}><LastDriven timestamp={car.lastDrivenTimestamp} /></td>
  </tr>
);

export interface CarsTableProps {
  groups: CarClassGroup[];
  sort: CarsSort;
  onSort: (key: CarsSortKey) => void;
  /** Off when the page shows one class: its totals are the page's own, already under the title. */
  showTotals: boolean;
}

/**
 * Every class in one table: a row per class with its totals, its driven cars sorted (a header click sorts, the page's
 * sort dropdown follows), then the cars not driven yet.
 * The laps bars share one scale, the car with the most laps on the page.
 */
export const CarsTable: React.FC<CarsTableProps> = ({ groups, sort, onSort, showTotals }) => {
  const maxLaps = Math.max(1, ...groups.flatMap(group => group.cars.map(car => car.laps)));
  return (
    <div className="bg-lmu-card border border-lmu-border rounded-2xl overflow-hidden">
      <table className={TABLE}>
        <caption className="sr-only">Cars</caption>
        <thead className={TABLE_HEAD}>
          <tr>
            {HEADERS.map(header => (
              <SortHeaderCell key={header.key} label={header.label} align={header.align} sortKey={header.key} sort={sort} onSort={onSort} className={`${HEADER_CELL} ${header.width ?? ''}`} />
            ))}
          </tr>
        </thead>
        {groups.map(group => (
          <tbody key={group.carClass} className={`${TABLE_BODY} border-b border-lmu-border/60 last:border-b-0`}>
            <tr className="bg-lmu-bg/50" data-testid="cars-class-row">
              <th scope="colgroup" colSpan={COLUMNS} className="px-3 py-2 font-normal">
                <span className="flex items-center gap-3">
                  <CarClassBadge carClass={group.carClass} isElms={group.carClass === 'LMP2_ELMS'} hasOrangeCorner={group.carClass === 'LMP2_ELMS'}
                    size="sm" ariaHidden />
                  <span className="sr-only">{classLabel(group.carClass)}</span>
                  {showTotals && <span className="text-xs text-lmu-muted tabular-nums">{classTotals(group)}</span>}
                </span>
              </th>
            </tr>
            {sortDrivenCars(group.cars, sort).map(car => <DrivenRow key={car.model} car={car} maxLaps={maxLaps} />)}
            {group.cars.filter(car => car.laps === 0).map(car => (
              <tr key={car.model}>
                <th scope="row" className="px-3 py-2.5 font-medium text-lmu-muted">
                  <Link to={carHref(car)} className={CAR_LINK}><CarLogo carType={car.model} size="sm" decorative className="opacity-60" />{car.model}</Link>
                </th>
                <td colSpan={COLUMNS - 1} className="px-3 py-2.5 text-right text-lmu-faint">Not driven yet</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
};
