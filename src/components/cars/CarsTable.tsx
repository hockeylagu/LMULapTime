import React from 'react';
import type { CarClassGroup, CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { raceClassTone } from '../replay/race/raceClassTone.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { CarPace, formatKm, LastDriven } from './CarCard.js';
import { classLabel } from './CarClassSection.js';
import { sortDrivenCars, type CarsSortOption } from './carsSortOptions.js';

/** The longest laps bar, in pixels: the car with the most laps on the page. */
const BAR_MAX_PX = 240;
const COLUMNS = 8;
const CELL = 'px-3 py-2.5 text-right font-mono tabular-nums text-lmu-text-soft';

const groupTotals = (group: CarClassGroup): string => {
  const cars = `${group.cars.length} ${group.cars.length === 1 ? 'car' : 'cars'}`;
  return group.laps > 0
    ? `${cars} · ${group.laps.toLocaleString()} laps · ${formatKm(group.km)} km · ${group.sessions.toLocaleString()} sessions`
    : cars;
};

const DrivenRow: React.FC<{ car: CarSummary; maxLaps: number }> = ({ car, maxLaps }) => (
  <tr>
    <th scope="row" className="px-3 py-2.5 text-sm font-semibold text-white">
      <span className="flex items-center gap-2"><CarLogo carType={car.model} size="sm" decorative />{car.model}</span>
    </th>
    <td className="px-3 py-2.5">
      <span className="flex items-center gap-2.5">
        <span aria-hidden="true" data-testid="laps-bar" className={`h-2 rounded-[2px] shrink-0 ${raceClassTone(car.carClass).bar}`}
          style={{ width: `${Math.max(2, Math.round((car.laps / maxLaps) * BAR_MAX_PX))}px` }} />
        <span className="font-mono font-bold tabular-nums text-white">{car.laps.toLocaleString()}</span>
      </span>
    </td>
    <td className={CELL}>{formatKm(car.km)} km</td>
    <td className={CELL}>{car.sessions.toLocaleString()}</td>
    <td className={CELL}>{car.layouts.toLocaleString()}</td>
    <td className={CELL}>{car.records > 0 ? car.records.toLocaleString() : '—'}</td>
    <td className="px-3 py-2.5 text-right"><CarPace car={car} /></td>
    <td className={CELL}><LastDriven timestamp={car.lastDrivenTimestamp} /></td>
  </tr>
);

export interface CarsTableProps {
  groups: CarClassGroup[];
  sortBy: CarsSortOption;
  /** Off when the page shows one class: its totals are the page's own, already under the title. */
  showTotals: boolean;
}

/**
 * Every class in one table: a row per class with its totals, its driven cars sorted, then the cars not driven yet.
 * The laps bars share one scale, the car with the most laps on the page.
 */
export const CarsTable: React.FC<CarsTableProps> = ({ groups, sortBy, showTotals }) => {
  const maxLaps = Math.max(1, ...groups.flatMap(group => group.cars.map(car => car.laps)));
  return (
    <div className="bg-lmu-card border border-lmu-border rounded-2xl overflow-hidden">
      <table className="w-full text-left text-xs text-lmu-muted">
        <caption className="sr-only">Cars</caption>
        <thead className="bg-lmu-bg/80 uppercase tracking-wider text-[11px] font-bold text-lmu-muted border-b border-lmu-border">
          <tr>
            <th scope="col" className="px-3 py-3">Car</th>
            <th scope="col" className="px-3 py-3 w-[340px]">Laps</th>
            <th scope="col" className="px-3 py-3 text-right w-[110px]">Distance</th>
            <th scope="col" className="px-3 py-3 text-right w-[90px]">Sessions</th>
            <th scope="col" className="px-3 py-3 text-right w-[90px]">Circuits</th>
            <th scope="col" className="px-3 py-3 text-right w-[90px]">Records</th>
            <th scope="col" className="px-3 py-3 text-right w-[170px]">Pace</th>
            <th scope="col" className="px-3 py-3 text-right w-[130px]">Last driven</th>
          </tr>
        </thead>
        {groups.map(group => (
          <tbody key={group.carClass} className="divide-y divide-lmu-border/60 border-b border-lmu-border/60 last:border-b-0">
            <tr className="bg-lmu-bg/50" data-testid="cars-class-row">
              <th scope="colgroup" colSpan={COLUMNS} className="px-3 py-2 font-normal">
                <span className="flex items-center gap-3">
                  <CarClassBadge carClass={group.carClass} isElms={group.carClass === 'LMP2_ELMS'} hasOrangeCorner={group.carClass === 'LMP2_ELMS'}
                    size="sm" ariaHidden />
                  <span className="sr-only">{classLabel(group.carClass)}</span>
                  {showTotals && <span className="text-xs text-lmu-muted tabular-nums">{groupTotals(group)}</span>}
                </span>
              </th>
            </tr>
            {sortDrivenCars(group.cars, sortBy).map(car => <DrivenRow key={car.model} car={car} maxLaps={maxLaps} />)}
            {group.cars.filter(car => car.laps === 0).map(car => (
              <tr key={car.model}>
                <th scope="row" className="px-3 py-2.5 font-medium text-lmu-muted">
                  <span className="flex items-center gap-2"><CarLogo carType={car.model} size="sm" decorative className="opacity-60" />{car.model}</span>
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
