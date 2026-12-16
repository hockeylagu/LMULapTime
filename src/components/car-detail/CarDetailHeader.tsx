import React from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Car } from 'lucide-react';
import type { CarFact } from '../../../shared/types/cars/carDetail.js';
import type { CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { CarClassBadge } from '../common/CarClassBadge.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { CarPace, LastDriven } from '../cars/CarCard.js';
import { classLabel } from '../cars/CarClassSection.js';
import { SummaryStat } from '../session-detail/overview/SummaryStat.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { CarOutline } from '../vehicle/CarOutline.js';
import { useCarOutline } from '../vehicle/useCarOutline.js';
import { READOUT_LABEL } from '../common/labelStyles.js';
import { formatNumber } from '../../utils/format/countFormat.js';

/** The car list, opened on the car's class. */
export const carsHref = (carClass?: string): string => (carClass ? `/cars?${new URLSearchParams({ carClass }).toString()}` : '/cars');

/** The track page's back button, to the car list. */
export const BackToCars: React.FC<{ carClass?: string }> = ({ carClass }) => (
  <Link to={carsHref(carClass)}
    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lmu-card border border-lmu-border text-xs font-semibold text-lmu-muted hover:text-lmu-text hover:border-lmu-accent transition-colors ${FOCUS_RING}`}>
    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
    Back to Cars
  </Link>
);

/** What the package states for the car: a quiet row of label over value, the hint on hover. */
const CarFacts: React.FC<{ facts: readonly CarFact[] }> = ({ facts }) => (
  <dl data-testid="car-facts" className="flex flex-wrap gap-x-8 gap-y-3 pt-3 border-t border-lmu-border/50">
    {facts.map(fact => (
      <div key={fact.label} className={`min-w-0 ${fact.hint ? 'cursor-help' : ''}`} title={fact.hint}>
        <dt className={READOUT_LABEL}>{fact.label}</dt>
        <dd className="mt-0.5 font-mono text-xs text-lmu-text-soft tabular-nums whitespace-nowrap">{fact.value}</dd>
      </div>
    ))}
  </dl>
);

export interface CarDetailHeaderProps {
  car: CarSummary;
  facts: readonly CarFact[];
  /** Circuit layouts driven in the car: the circuits table's rows. */
  circuits: number;
}

/**
 * The car's header: its outline in the picture slot (muted, faint for a car not driven yet) with the brand logo beside
 * the model, or the brand logo in the slot for a car without an outline; the model with its class, its pace level, then
 * its totals as summary figures and the facts the package states.
 */
export const CarDetailHeader: React.FC<CarDetailHeaderProps> = ({ car, facts, circuits }) => {
  const driven = car.laps > 0;
  const outline = useCarOutline(car);
  return (
    <>
      <div className="flex items-center">
        <BackToCars carClass={car.carClass} />
      </div>

      <div className={`bg-lmu-card border border-lmu-border p-6 rounded-2xl grid ${outline ? 'grid-cols-[320px_minmax(0,1fr)]' : 'grid-cols-[160px_minmax(0,1fr)]'} items-center gap-6`}>
        <div className="h-full min-h-28 grid place-items-center" data-testid="car-picture">
          {outline
            ? <CarOutline drawing={outline} className={`w-80 ${driven ? 'text-lmu-muted' : 'text-lmu-faint'}`} />
            : <CarLogo carType={car.model} className="w-20 h-20" decorative fallback={<Car aria-hidden="true" className="w-12 h-12 text-lmu-faint" />} />}
        </div>
        <div className="min-w-0 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                {outline && <CarLogo carType={car.model} size="lg" decorative />}
                <h2 dir="auto" className="text-3xl font-extrabold text-lmu-text [overflow-wrap:anywhere]">{car.model}</h2>
                <CarClassBadge carClass={car.carClass} isElms={car.carClass === 'LMP2_ELMS'} hasOrangeCorner={car.carClass === 'LMP2_ELMS'} size="md" ariaHidden />
                <span className="sr-only">{classLabel(car.carClass)}</span>
              </div>
              {!driven && <p className="text-xs text-lmu-muted mt-1">Not driven yet</p>}
            </div>
            {driven && (
              <div className="shrink-0 text-right">
                <p className={READOUT_LABEL}>Benchmark pace</p>
                <div className="mt-1 flex justify-end"><CarPace car={car} /></div>
              </div>
            )}
          </div>

          {driven && (
            <div className="grid grid-cols-6 gap-6 pt-3 border-t border-lmu-border/50" data-testid="car-figures">
              <SummaryStat label="Laps" value={formatNumber(car.laps)} />
              <SummaryStat label="Distance" value={`${formatNumber(car.km)} km`} />
              <SummaryStat label="Sessions" value={formatNumber(car.sessions)} />
              <SummaryStat label="Circuits" value={formatNumber(circuits)} />
              <SummaryStat label="Your class best" value={`${formatNumber(car.records)} of ${formatNumber(circuits)}`}
                title="Circuits where this car holds your best lap of the class" />
              <SummaryStat label="Last driven" value={<LastDriven timestamp={car.lastDrivenTimestamp} />} />
            </div>
          )}

          {facts.length > 0 && <CarFacts facts={facts} />}
        </div>
      </div>
    </>
  );
};
