import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Car } from 'lucide-react';
import type { CarsOverview } from '../../../shared/types/cars/carsOverview.js';
import { apiErrorMessage, fetchJson, isAbortError } from '../../api/apiClient.js';
import { useSessionDataContext } from '../../api/sessionDataContext.js';
import { LoadingState } from '../common/LoadingState.js';
import { VehicleClassPills } from '../common/VehicleClassPills.js';
import { SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { SortDropdown } from '../common/dropdown/SortDropdown.js';
import { SessionViewModeToggle } from '../session-list/SessionListHeader.js';
import { useSessionViewMode } from '../session-list/useSessionViewMode.js';
import { CarClassSection } from './CarClassSection.js';
import { formatKm } from './CarCard.js';
import { CarsCircuitStrengths } from './CarsCircuitStrengths.js';
import { CarsClassSplit } from './CarsClassSplit.js';
import { CarsPaceChart } from './CarsPaceChart.js';
import { CarsTable } from './CarsTable.js';
import { CARS_SORT_OPTIONS, type CarsSortOption } from './carsSortOptions.js';

export interface CarsPageProps {
  selectedCarClass: string;
  setSelectedCarClass: (carClass: string) => void;
  onSelectSession: (sessionId: string) => void;
}

/** Every car of the game by class with the driver's use of it, under the pace of the selected class, its share of the laps and its strongest and weakest circuits. */
export const CarsPage: React.FC<CarsPageProps> = ({ selectedCarClass, setSelectedCarClass, onSelectSession }) => {
  const { revision } = useSessionDataContext();
  // The overview with the class it was requested for: the panels render that class until the next answer lands, so a click swaps the content once.
  const [loaded, setLoaded] = useState<{ overview: CarsOverview; carClass: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [sortBy, setSortBy] = useState<CarsSortOption>('laps-desc');
  const { viewMode, setViewMode } = useSessionViewMode();

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<CarsOverview>(`/api/cars?carClass=${encodeURIComponent(selectedCarClass)}`, { signal: controller.signal })
      .then(data => { setLoaded({ overview: data, carClass: selectedCarClass }); setError(null); })
      .catch((err: unknown) => { if (!isAbortError(err)) setError(apiErrorMessage(err, 'Unable to load the cars.')); });
    return () => controller.abort();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- a data revision or a retry loads the cars again
  }, [selectedCarClass, revision, retryCount]);

  const overview = loaded?.overview ?? null;
  const loadedCarClass = loaded?.carClass ?? selectedCarClass;
  const totals = overview?.totals;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-lmu-text flex items-center gap-2">
            <Car className="w-4 h-4 text-lmu-muted" />
            Cars
          </h2>
          <p className="text-xs text-lmu-muted mt-1 tabular-nums">
            {totals && totals.laps > 0
              ? `${totals.carsDriven} of ${totals.cars} driven · ${totals.laps.toLocaleString()} laps · ${formatKm(totals.km)} km · ${totals.sessions.toLocaleString()} sessions`
              : 'Your driving by car and class'}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap shrink-0">
          <SortDropdown value={sortBy} onChange={setSortBy} options={CARS_SORT_OPTIONS} />
          <SessionViewModeToggle viewMode={viewMode} onViewModeChange={setViewMode} />
          <VehicleClassPills selectedClass={selectedCarClass} onSelectClass={setSelectedCarClass} className="shrink-0 text-xs" />
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-4 border border-lmu-border rounded-xl p-4 text-xs">
          <p className="text-lmu-text-soft break-words">{error}</p>
          <button type="button" onClick={() => { setError(null); setRetryCount(count => count + 1); }} className={`shrink-0 ${SECONDARY_BUTTON}`}>Try again</button>
        </div>
      )}

      {!overview && !error && <LoadingState size="compact" showQuote={false} title="Loading cars" dataTestId="cars-loading-state" />}

      {overview && (
        <>
          {overview.totals.laps === 0 && (
            <div role="status" className="bg-lmu-card border border-lmu-border rounded-2xl p-8 text-center text-xs text-lmu-muted">
              <p className="text-lmu-text font-semibold">{loadedCarClass === 'All' ? 'No laps yet' : 'No laps in this class yet'}</p>
              <p className="mt-2">Complete a session in LMU, then refresh the directory scan. <Link to="/settings" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-lmu-accent-text">Check the results folder in Settings</Link>.</p>
            </div>
          )}
          {overview.totals.laps > 0 && (
            <div className="grid grid-cols-3 gap-5">
              <div className="col-span-2">
                <CarsPaceChart pace={overview.pace} selectedCarClass={loadedCarClass} onSelectSession={onSelectSession} />
              </div>
              {/* The row is as tall as its taller side: the two cards share the column's height equally. */}
              <div className="flex flex-col gap-5">
                <div className="flex-1 min-h-0">
                  <CarsClassSplit classSplit={overview.classSplit} selectedCarClass={selectedCarClass} onSelectClass={setSelectedCarClass} />
                </div>
                <div className="flex-1 min-h-0">
                  <CarsCircuitStrengths pace={overview.pace} selectedCarClass={loadedCarClass} classOrder={overview.classSplit.map(share => share.carClass)} />
                </div>
              </div>
            </div>
          )}
          {viewMode === 'table' ? (
            <CarsTable groups={overview.classes} sortBy={sortBy} showTotals={overview.classes.length > 1} />
          ) : (
            <div className="space-y-8">
              {overview.classes.map(group => (
                <CarClassSection key={group.carClass} group={group} sortBy={sortBy} showTotals={overview.classes.length > 1} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
