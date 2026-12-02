import React from 'react';
import { Link } from 'react-router';
import type { CarClassGroup } from '../../../shared/types/cars/carsOverview.js';
import { VEHICLE_CLASS_OPTIONS } from '../../../shared/domain/vehicleMapping.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { CarCard, formatKm } from './CarCard.js';
import { carHref } from '../vehicle/carHref.js';
import { sortDrivenCars, type CarsSortOption } from './carsSortOptions.js';

export const classLabel = (carClass: string): string => VEHICLE_CLASS_OPTIONS.find(option => option.id === carClass)?.label ?? carClass;

/** A class's totals line: its cars driven, then (once it has laps) its laps, distance and sessions. */
export const classTotals = (group: CarClassGroup): string => {
  const driven = `${group.carsDriven} of ${group.cars.length} driven`;
  return group.laps > 0 ? `${driven} · ${group.laps.toLocaleString()} laps · ${formatKm(group.km)} km · ${group.sessions.toLocaleString()} sessions` : driven;
};

export interface CarClassSectionProps {
  group: CarClassGroup;
  sortBy: CarsSortOption;
  /** Off when the page shows one class: its totals are the page's own, already under the title. */
  showTotals: boolean;
}

/** One class as cards: its totals, the driven cars, then the cars not driven yet, quieter. */
export const CarClassSection: React.FC<CarClassSectionProps> = ({ group, sortBy, showTotals }) => {
  const driven = sortDrivenCars(group.cars, sortBy);
  const undriven = group.cars.filter(car => car.laps === 0);
  const headingId = `cars-class-${group.carClass}`;

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex items-baseline justify-between gap-4 border-b border-lmu-border/60 pb-2.5">
        <h3 id={headingId} className="flex items-center">
          <CarClassBadge carClass={group.carClass} isElms={group.carClass === 'LMP2_ELMS'} hasOrangeCorner={group.carClass === 'LMP2_ELMS'}
            size="md" ariaHidden />
          <span className="sr-only">{classLabel(group.carClass)}</span>
        </h3>
        {showTotals && (
          <p className="text-xs text-lmu-muted tabular-nums">
            {classTotals(group)}
          </p>
        )}
      </div>

      {driven.length > 0 && (
        <div className="grid grid-cols-4 gap-4">
          {driven.map(car => <CarCard key={car.model} car={car} />)}
        </div>
      )}
      {undriven.length > 0 && (
        <div className="flex items-baseline gap-4 text-xs pt-1">
          <p className="shrink-0 text-lmu-muted font-semibold">Not driven yet ({undriven.length})</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-lmu-muted">
            {undriven.map(car => (
              <li key={car.model}>
                <Link to={carHref(car)} className={`inline-flex items-center gap-1.5 rounded-sm hover:text-white hover:underline underline-offset-4 ${FOCUS_RING}`}>
                  <CarLogo carType={car.model} size="xs" decorative className="opacity-60" />
                  {car.model}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
