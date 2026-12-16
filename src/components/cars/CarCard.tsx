import React from 'react';
import { Link } from 'react-router';
import { Car } from 'lucide-react';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { formatPacePercentage, getPaceCategoryFromPercentage, MIN_BENCHMARK_PACE_SESSIONS } from '../../../shared/domain/paceCategory.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import type { CarPaceLap, CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { PaceBadge, paceBadgeTitle } from '../common/PaceBadge.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { CarOutline } from '../vehicle/CarOutline.js';
import { carHref } from '../vehicle/carHref.js';
import { useCarOutline } from '../vehicle/useCarOutline.js';
import { formatDay } from '../../utils/format/dateFormat.js';

export const formatKm = (km: number): string => Math.round(km).toLocaleString();

/** Where (`track`: the circuit's name as the hover's element calls for) and in what time a car's best pace was set. */
export const bestPaceTitle = (best: CarPaceLap, track: string): string => `Best benchmark pace: ${formatTime(best.lapTime)} at ${track}`;

export const LastDriven: React.FC<{ timestamp: number | null }> = ({ timestamp }) => {
  if (!timestamp) return <>—</>;
  const date = new Date(timestamp);
  return <time dateTime={date.toISOString()}>{formatDay(date)}</time>;
};

/**
 * A car's pace as the site writes it: its level as a pace badge; with no level yet its best rated lap, muted;
 * with neither a dash. The hover keeps the best lap behind it.
 */
export const CarPace: React.FC<{ car: CarSummary }> = ({ car }) => {
  const best = car.bestPace;
  const track = best ? getCircuitSpecification(null, null, null, null, best.layoutKey).shortName : '';
  if (car.paceLevel !== null) {
    const category = getPaceCategoryFromPercentage(car.paceLevel);
    const badgeTitle = paceBadgeTitle(category, car.paceLevel);
    return (
      <span className="inline-flex" data-testid="car-pace">
        <PaceBadge category={category} percentage={car.paceLevel} showPercentage title={best ? `${badgeTitle}. ${bestPaceTitle(best, track)}` : undefined} />
      </span>
    );
  }
  if (best) {
    return (
      <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap text-lmu-muted" data-testid="car-pace"
        title={`${bestPaceTitle(best, track)}. A pace level needs ${MIN_BENCHMARK_PACE_SESSIONS} sessions on one circuit.`}>
        <span className="text-[11px]">Best</span>
        <span className="font-mono text-xs leading-none tabular-nums">{formatPacePercentage(best.percentage)}</span>
      </span>
    );
  }
  return <span className="text-lmu-muted" data-testid="car-pace" title="No laps to compare with a benchmark yet">—</span>;
};

const Stat: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <dt className="text-[10px] font-bold uppercase tracking-wider text-lmu-muted">{label}</dt>
    <dd className="text-xs font-mono text-lmu-text-soft tabular-nums mt-0.5">{children}</dd>
  </div>
);

/**
 * A car: its picture, then how much it was driven and its pace. The picture is the car's outline, muted (faint for a car
 * not driven yet), every card at one width so the cars keep their proportions, beside the brand logo as one centred pair; a car
 * without an outline keeps the brand logo alone in the picture slot.
 */
export const CarCard: React.FC<{ car: CarSummary }> = ({ car }) => {
  const outline = useCarOutline(car);
  return (
    <Link to={carHref(car)} data-testid="car-card"
      className={`block bg-lmu-card border border-lmu-border rounded-xl overflow-hidden hover:bg-lmu-cardHover hover:border-lmu-rule transition-colors ${FOCUS_RING}`}>
      <article>
        <div className={`h-24 bg-lmu-strip border-b border-lmu-border ${outline ? 'flex items-center justify-center gap-5' : 'grid place-items-center'}`}>
          {outline ? (
            <>
              <div data-testid="car-logo-cell" className="shrink-0">
                <CarLogo carType={car.model} className="w-12 h-12" decorative fallback={<Car aria-hidden="true" className="w-8 h-8 text-lmu-faint" />} />
              </div>
              <div data-testid="car-outline-cell" className="shrink-0">
                <CarOutline drawing={outline} className={`w-56 ${car.laps > 0 ? 'text-lmu-muted' : 'text-lmu-faint'}`} />
              </div>
            </>
          ) : <CarLogo carType={car.model} className="w-12 h-12" decorative fallback={<Car aria-hidden="true" className="w-8 h-8 text-lmu-faint" />} />}
        </div>
        <div className="p-4">
          <h4 className="text-sm font-semibold text-white truncate" title={car.model}>{car.model}</h4>
          <div className="flex items-baseline justify-between gap-3 mt-2">
            <p className="flex items-baseline gap-1.5 font-mono">
              <span className="text-2xl leading-8 font-extrabold text-white tabular-nums">{car.laps.toLocaleString()}</span>
              <span className="text-xs text-lmu-muted">laps</span>
            </p>
            <CarPace car={car} />
          </div>
          <dl className="grid grid-cols-4 gap-2 mt-3 pt-3 border-t border-lmu-border/60">
            <Stat label="Distance">{formatKm(car.km)} km</Stat>
            <Stat label="Sessions">{car.sessions.toLocaleString()}</Stat>
            <Stat label="Circuits">{car.layouts.toLocaleString()}</Stat>
            <Stat label="Records">{car.records > 0 ? car.records.toLocaleString() : '—'}</Stat>
          </dl>
          <p className="text-[11px] text-lmu-muted mt-3">Last driven <LastDriven timestamp={car.lastDrivenTimestamp} /></p>
        </div>
      </article>
    </Link>
  );
};
