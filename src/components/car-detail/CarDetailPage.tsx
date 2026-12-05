import React from 'react';
import { Link } from 'react-router';
import type { CarDetail } from '../../../shared/types/cars/carDetail.js';
import { ApiError, apiErrorMessage, fetchJson } from '../../api/apiClient.js';
import { useSessionDataContext } from '../../api/sessionDataContext.js';
import { useRequest } from '../../api/useRequest.js';
import { FOCUS_RING, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { LoadingState } from '../common/LoadingState.js';
import { MessageCard } from '../common/layout/MessageCard.js';
import { CarsPaceChart } from '../cars/CarsPaceChart.js';
import { BackToCars, CarDetailHeader, carsHref } from './CarDetailHeader.js';
import { CarCircuitsTable } from './CarCircuitsTable.js';
import { CarLatestSessions } from './CarLatestSessions.js';
import { CarSetupsCard } from './CarSetupsCard.js';

export interface CarDetailPageProps {
  /** `carModelId` of the car. */
  carId: string;
  onSelectSession: (sessionId: string) => void;
}

const loadCar = (id: string, signal: AbortSignal): Promise<CarDetail> => fetchJson<CarDetail>(`/api/cars/${encodeURIComponent(id)}`, { signal });

/** A page that could not be shown: the car is unknown, or it failed to load. */
const CarMessage: React.FC<{ error: unknown; onRetry: () => void }> = ({ error, onRetry }) => {
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <div className="space-y-6">
      <div className="flex items-center"><BackToCars /></div>
      <MessageCard role={notFound ? 'status' : 'alert'}>
        <p className="text-lg font-bold text-white mb-3">{notFound ? 'Car not found' : 'Unable to load the car'}</p>
        <p className="mb-4 break-words">{notFound ? 'No car of the game or of your sessions has this address.' : apiErrorMessage(error, 'The car could not be loaded.')}</p>
        <span className="inline-flex gap-3">
          {!notFound && <button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>Try again</button>}
          <Link to={carsHref()} className={PRIMARY_BUTTON}>Return to Cars</Link>
        </span>
      </MessageCard>
    </div>
  );
};

/**
 * One car with the driver's numbers in it, circuit by circuit: the header with its totals and facts, its benchmark
 * pace over time beside the latest sessions, then every circuit driven in it against the benchmark and the class best.
 */
export const CarDetailPage: React.FC<CarDetailPageProps> = ({ carId, onSelectSession }) => {
  const { revision } = useSessionDataContext();
  const { data, error, loading, reload } = useRequest(carId, loadCar, { refresh: revision });

  if (!data) {
    if (loading) return <LoadingState size="compact" showQuote={false} title="Loading car" dataTestId="car-detail-loading" />;
    return <CarMessage error={error} onRetry={reload} />;
  }

  const { car } = data;
  return (
    <div className="space-y-6">
      {error !== null && (
        <div role="alert" className="flex items-center justify-between gap-2 p-3 rounded-xl border border-lmu-warn-strong/40 bg-lmu-warn-strong/10 text-sm">
          <p className="text-lmu-warn-soft">The car could not be refreshed: {apiErrorMessage(error, 'request failed')}</p>
          <button type="button" onClick={reload} className={`text-xs font-bold text-lmu-info hover:text-lmu-info-soft whitespace-nowrap ${FOCUS_RING}`}>Try again</button>
        </div>
      )}
      <CarDetailHeader car={car} facts={data.facts} circuits={data.circuits.length} />

      {car.laps === 0 ? (
        <MessageCard role="status">
          <p className="text-lmu-text font-semibold">No laps in this car yet</p>
          <p className="mt-2">Drive it in LMU and its circuits, pace and sessions show here.</p>
        </MessageCard>
      ) : (
        <>
          {/* The two cards end flush: the chart's plot absorbs the difference in height. */}
          <div className="grid grid-cols-3 gap-5">
            <div className="col-span-2">
              <CarsPaceChart pace={data.pace ? [data.pace] : []} selectedCarClass={car.carClass} plotMinHeight={200} onSelectSession={onSelectSession} />
            </div>
            <CarLatestSessions sessions={data.latestSessions} carClass={car.carClass} model={car.model} />
          </div>
          <CarCircuitsTable circuits={data.circuits} carClass={car.carClass} compareClass={data.classCarsDriven > 1} />
          <CarSetupsCard carId={data.id} />
        </>
      )}
    </div>
  );
};
