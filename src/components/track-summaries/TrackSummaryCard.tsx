import React from 'react';
import { Link } from 'react-router';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { PaceBadge } from '../common/PaceBadge.js';
import { SectorSplitsRow } from '../common/SectorSplitsRow.js';
import { CarIdentity } from '../vehicle/CarIdentity.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { PaceCategory, TrackSummary } from '../../../shared/types/index.js';
import { TrackCircuitLayout } from '../track-detail/TrackCircuitLayout.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { pluralize } from '../../utils/format/countFormat.js';
import { formatDay } from '../../utils/format/dateFormat.js';

interface TrackSummaryCardProps {
  track: TrackSummary;
  paceInfo: { category: PaceCategory; pct: number } | null;
  onSelectTrack: (track: TrackSummary) => void;
  selectedCarClass: string;
  benchmarkState: 'loading' | 'error' | 'ready';
}

export const TrackSummaryCard: React.FC<TrackSummaryCardProps> = ({
  track: t,
  paceInfo,
  onSelectTrack,
  selectedCarClass,
  benchmarkState,
}) => {
  const hasLap = t.bestLapTime !== null && Number.isFinite(t.bestLapTime) && t.bestLapTime > 0;
  const hasTheoretical = t.theoreticalBest !== null && Number.isFinite(t.theoreticalBest) && t.theoreticalBest > 0;
  const lastDriven = t.lastSessionTimestamp && Number.isFinite(t.lastSessionTimestamp) && t.lastSessionTimestamp > 0
    ? new Date(t.lastSessionTimestamp) : null;
  const validLastDriven = lastDriven && Number.isFinite(lastDriven.getTime()) ? lastDriven : null;
  const { shortName } = getCircuitSpecification(t.identityVenue, t.trackCourse, null, null, t.layoutKey);
  const params = new URLSearchParams({ track: t.trackVenue });
  if (selectedCarClass !== 'All') params.set('carClass', selectedCarClass);
  return (
    <Link
      to={`/track/${encodeURIComponent(t.trackVenue)}?${params}`}
      aria-label={`View ${shortName} records`}
      onClick={event => {
        if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          onSelectTrack(t);
        }
      }}
      className={`min-w-0 bg-lmu-card border border-lmu-border transition-colors duration-200 hover:bg-lmu-cardHover hover:border-lmu-rule p-5 rounded-2xl cursor-pointer space-y-3 flex flex-col justify-between ${FOCUS_RING}`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-[128px_minmax(0,1fr)] items-center gap-5">
            <TrackCircuitLayout
              trackName={t.trackVenue}
              size="card"
            />
          <div className="min-w-0 space-y-3">
            <h3 className="min-w-0 text-base font-semibold text-lmu-text break-words" dir="auto" title={t.trackVenue}>
              {shortName}
            </h3>

        {/* Best Lap vs Theoretical */}
        {hasLap ? <>
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-4">
          <div className="min-w-0 flex flex-col justify-between">
            <div>
              <p className="text-[10px] text-lmu-muted font-semibold uppercase tracking-wider">Personal Best</p>
              <div className="mt-0.5 flex items-center gap-3">
                <h4 className="shrink-0 text-xl font-bold text-lmu-personal-best font-mono">
                  {formatTime(t.bestLapTime)}
                </h4>
                {paceInfo && <PaceBadge category={paceInfo.category} percentage={paceInfo.pct} showPercentage size="xs" />}
              </div>
              {!paceInfo && <p className="text-[11px] text-lmu-muted mt-1.5">
                {benchmarkState === 'loading' ? 'Loading benchmark…' : benchmarkState === 'error' ? 'Benchmark unavailable' : 'No matching benchmark'}
              </p>}
              <CarIdentity carType={t.bestLapCar} carClass={t.bestLapClass} nameClassName="text-[11px] text-lmu-text-soft"
                className="mt-1 flex-wrap" emptyLabel="Car not recorded" wrap />
            </div>
          </div>

          <div className="min-w-0">
            <p className="text-[10px] text-lmu-muted font-semibold uppercase tracking-wider">Theoretical Best</p>
            <h4 className="text-xl font-semibold text-lmu-text font-mono mt-0.5">
              {hasTheoretical ? formatTime(t.theoreticalBest) : 'Unavailable'}
            </h4>
            {!hasTheoretical && <p className="text-[11px] text-lmu-muted mt-1">Complete sector timings needed</p>}
            {hasTheoretical && t.theoreticalBest !== null && t.bestLapTime !== null && t.theoreticalBest > t.bestLapTime + 0.001 && (
              <p className="text-[11px] text-lmu-warn mt-1">Sector timing differs from the recorded best.</p>
            )}
          </div>
        </div>

        </> : <p className="text-xs text-lmu-muted py-4">
          {t.sessionsCount === 0 ? 'No sessions recorded for this class.' : 'No completed lap time recorded.'}
        </p>}
            {hasLap && <SectorSplitsRow s1={t.bestS1} s2={t.bestS2} s3={t.bestS3} className="grid! grid-cols-3 gap-4 text-left" />}
          </div>
        </div>
      </div>

      {/* Cars driven, then how much and when */}
      {t.sessionsCount > 0 && (
        <div className="pt-2.5 flex items-center justify-between gap-4 border-t border-lmu-border/60">
          <div className="min-w-0 flex items-center gap-x-3 overflow-hidden whitespace-nowrap">
            {t.carsUsed.slice(0, 2).map(car => (
              <span
                key={car}
                className="text-[11px] text-lmu-muted min-w-0 inline-flex items-center gap-1"
                dir="auto"
              >
                <CarLogo carType={car} size="xs" decorative />
                <span className="truncate" title={car}>{car}</span>
              </span>
            ))}
            {t.carsUsed.length > 2 && (
              <span className="shrink-0 text-[11px] text-lmu-muted" title={t.carsUsed.slice(2).join(', ')}>
                +{t.carsUsed.length - 2} more
              </span>
            )}
          </div>
          <p className="shrink-0 whitespace-nowrap text-[11px] text-lmu-muted">
            <span>{`${pluralize(t.sessionsCount, 'session')} · ${pluralize(t.totalLaps, 'lap')}`}</span>
            {validLastDriven && <span> · Last driven <time dateTime={validLastDriven.toISOString()}>{formatDay(validLastDriven)}</time></span>}
          </p>
        </div>
      )}
    </Link>
  );
};
