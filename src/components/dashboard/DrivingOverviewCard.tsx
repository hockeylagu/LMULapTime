import React, { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { getPaceCategoryStyle } from '../../utils/paceCategoryStyles.js';
import { DashboardCollectionProgress, DashboardGlobalFact, PaceCategory } from '../../../shared/types/index.js';
import { MIN_BENCHMARK_PACE_SESSIONS } from '../../../shared/domain/paceCategory.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { ShowAllToggle, LEADER_VALUE } from './DashboardSummaryParts.js';
import { formatNumber } from '../../utils/format/countFormat.js';

export interface DrivingOverviewCardProps {
  sessionsCount: number;
  totalLaps: number;
  totalDistanceKm: number;
  totalDrivingSeconds: number;
  uniqueCircuitsCount?: number;
  cleanLaps?: number;
  cleanLapsPercentage?: number;
  maxTopSpeed?: number;
  maxTopSpeedTrack?: string;
  /** The top speed's layout, for its short name; the full `maxTopSpeedTrack` stays on hover. */
  maxTopSpeedTrackVenue?: string;
  maxTopSpeedTrackCourse?: string;
  maxTopSpeedCar?: string;
  averageBenchmarkPacePercentage?: number | null;
  averageBenchmarkPaceCategory?: PaceCategory | null;
  practiceSessionsCount?: number;
  qualifyingSessionsCount?: number;
  raceSessionsCount?: number;
  raceWinsCount?: number;
  racePodiumsCount?: number;
  totalPitStops?: number;
  collection?: DashboardCollectionProgress;
  globalFacts?: DashboardGlobalFact[];
  showMore?: boolean;
  setShowMore?: (val: boolean | ((prev: boolean) => boolean)) => void;
}

/** Equator length, for the distance fun fact. */
const EARTH_CIRCUMFERENCE_KM = 40075;

const formatDrivingHours = (totalSec: number): string => {
  if (!totalSec || totalSec <= 0) return '0h';
  const hours = Math.floor(totalSec / 3600);
  return hours > 0 ? `${formatNumber(hours)}h` : `${Math.floor(totalSec / 60)}m`;
};

/** Distance against a lap of the Earth: a share below one lap, a multiple above. */
export const earthFact = (km: number): string | null => {
  if (km < 100) return null;
  const laps = km / EARTH_CIRCUMFERENCE_KM;
  return laps < 1 ? `${Math.round(laps * 100)}%` : `${laps.toFixed(1)}×`;
};

const Figure: React.FC<{ value: string; label: string }> = ({ value, label }) => (
  <div className="min-w-0">
    <div className={`${LEADER_VALUE} truncate`}>{value}</div>
    <div className="text-[10px] leading-5 uppercase tracking-wider text-lmu-text-soft font-semibold">{label}</div>
  </div>
);

const FACTS_STORAGE_KEY = 'lmu_totals_fact_offset';
const FEATURED_FACTS_COUNT = 3;

function readFactRotationOffset(): number {
  try {
    const raw = window.sessionStorage.getItem(FACTS_STORAGE_KEY);
    const current = raw !== null ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(current) && current >= 0 ? current : 0;
  } catch {
    return 0;
  }
}

// Writes an absolute value, so StrictMode's repeated effect advances the rotation once.
function storeNextFactRotationOffset(offset: number): void {
  try {
    window.sessionStorage.setItem(FACTS_STORAGE_KEY, String(offset + FEATURED_FACTS_COUNT));
  } catch {
    // Storage unavailable: the rotation stays put.
  }
}

function selectRotatingFacts(facts: readonly DashboardGlobalFact[], offset: number): {
  featured: DashboardGlobalFact[];
  remaining: DashboardGlobalFact[];
} {
  if (facts.length <= FEATURED_FACTS_COUNT) {
    return { featured: [...facts], remaining: [] };
  }
  const start = offset % facts.length;
  const featured: DashboardGlobalFact[] = [];
  const featuredIds = new Set<string>();
  for (let i = 0; i < FEATURED_FACTS_COUNT; i++) {
    const fact = facts[(start + i) % facts.length];
    featured.push(fact);
    featuredIds.add(fact.id);
  }
  const remaining = facts.filter(fact => !featuredIds.has(fact.id));
  return { featured, remaining };
}

/** One line of the card, laid out like the runner-up rows of the ranked cards so the four lists line up. */
const Row: React.FC<{ label: React.ReactNode; title?: string; children: React.ReactNode }> = ({ label, title, children }) => (
  <div className="flex items-center justify-between gap-2 text-xs py-1" title={title}>
    <span className="text-lmu-text-soft truncate min-w-0">{label}</span>
    <span className="font-mono text-[11px] text-lmu-text-soft tabular-nums shrink-0">{children}</span>
  </div>
);

const renderFactRow = (fact: DashboardGlobalFact) => (
  <Row
    key={fact.id}
    label={<>{fact.label}{fact.sublabel && <span className="text-lmu-muted"> · {fact.sublabel}</span>}</>}
    title={fact.title}
  >
    <span className="font-semibold text-lmu-text">{fact.value}</span>
    {fact.unit && <span className="font-normal text-lmu-muted"> {fact.unit}</span>}
  </Row>
);

export const DrivingOverviewCard: React.FC<DrivingOverviewCardProps> = ({
  sessionsCount,
  totalLaps,
  totalDistanceKm,
  totalDrivingSeconds,
  cleanLaps,
  cleanLapsPercentage,
  maxTopSpeed,
  maxTopSpeedTrack,
  maxTopSpeedTrackVenue,
  maxTopSpeedTrackCourse,
  maxTopSpeedCar,
  averageBenchmarkPacePercentage,
  averageBenchmarkPaceCategory,
  practiceSessionsCount,
  qualifyingSessionsCount,
  raceSessionsCount,
  raceWinsCount,
  racePodiumsCount,
  totalPitStops,
  collection,
  globalFacts,
  showMore = false,
  setShowMore,
}) => {
  const [rotationOffset] = useState(readFactRotationOffset);
  useEffect(() => { storeNextFactRotationOffset(rotationOffset); }, [rotationOffset]);
  const earth = earthFact(totalDistanceKm);
  const pace = getPaceCategoryStyle(averageBenchmarkPaceCategory);
  const topSpeedTrack = maxTopSpeedTrackVenue ? getCircuitSpecification(maxTopSpeedTrackVenue, maxTopSpeedTrackCourse).shortName : maxTopSpeedTrack;
  const topSpeedTitle = [maxTopSpeedTrack, maxTopSpeedCar].filter(Boolean).join(' · ') || undefined;
  const rotated = globalFacts && globalFacts.length > 0 ? selectRotatingFacts(globalFacts, rotationOffset) : null;

  return (
    <SectionCard compact icon={Calendar} title="Totals" className="h-full flex flex-col">
      <div>
        <div className="py-1">
          <div className="grid grid-cols-3 gap-3">
            <Figure value={formatNumber(totalLaps)} label="Laps" />
            <Figure value={formatNumber(totalDistanceKm)} label="Km" />
            <Figure value={formatDrivingHours(totalDrivingSeconds)} label="Driving" />
          </div>
          <div className="text-[11px] leading-4 text-lmu-muted">{formatNumber(sessionsCount)} sessions</div>
        </div>

        <div
          className={`mt-2 border-t border-lmu-border/60 pt-1.5 ${showMore ? 'max-h-48 overflow-y-auto overflow-x-hidden custom-scrollbar pr-0.5' : ''}`}
          data-testid="overview-fun-facts"
        >
          {rotated ? (
            rotated.featured.map(renderFactRow)
          ) : (
            <>
              {earth && <Row label="Around the Earth" title={`${formatNumber(totalDistanceKm)} km against a 40,075 km equator`}>{earth}</Row>}
              {maxTopSpeed && maxTopSpeed > 0 ? (
                <Row label={<>Top speed{topSpeedTrack && <span className="text-lmu-muted"> · {topSpeedTrack}</span>}</>} title={topSpeedTitle}>
                  {maxTopSpeed.toFixed(1)} <span className="text-lmu-muted">km/h</span>
                </Row>
              ) : null}
              {collection && (
                <Row
                  label="Layouts driven"
                  title={
                    collection.untriedLayouts.length > 0
                      ? `Not driven yet: ${collection.untriedLayouts.slice(0, 6).join(', ')}${collection.untriedLayouts.length > 6 ? `, +${collection.untriedLayouts.length - 6} more` : ''}`
                      : 'All supported layouts driven'
                  }
                >
                  <span className="font-semibold text-lmu-text">
                    {collection.layoutsDriven} / {collection.layoutsTotal}{' '}
                    <span className="font-normal text-lmu-muted">
                      · {collection.classesDriven} / {collection.classesTotal} classes
                    </span>
                  </span>
                </Row>
              )}
            </>
          )}
          {showMore && (
            <>
              {rotated?.remaining.map(renderFactRow)}
              <Row label="Clean flying laps" title={`${formatNumber(cleanLaps ?? 0)} valid laps out of ${formatNumber(totalLaps)} total laps`}>
                {formatNumber(cleanLaps ?? 0)} ({cleanLapsPercentage ?? 0}%)
              </Row>
              <Row label="Avg benchmark pace" title={`Average of your best benchmark pace for each circuit layout and car class with at least ${MIN_BENCHMARK_PACE_SESSIONS} dry, benchmark-rated sessions. Each combination has equal weight; lower is better.`}>
                {averageBenchmarkPacePercentage ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className={pace.textClass} title={pace.label}>
                      <span className="block w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                    </span>
                    {averageBenchmarkPacePercentage.toFixed(1)}%
                  </span>
                ) : <span className="font-sans text-lmu-muted">Not enough sessions</span>}
              </Row>
              <Row label="Race wins · podiums" title={`${raceWinsCount ?? 0} Wins, ${racePodiumsCount ?? 0} Podiums across ${raceSessionsCount ?? 0} Races`}>
                {raceWinsCount ?? 0}W · {racePodiumsCount ?? 0}P
              </Row>
              <Row label="Sessions" title={`${practiceSessionsCount ?? 0} Practice, ${qualifyingSessionsCount ?? 0} Qualifying, ${raceSessionsCount ?? 0} Race`}>
                {practiceSessionsCount ?? 0}P · {qualifyingSessionsCount ?? 0}Q · {raceSessionsCount ?? 0}R
              </Row>
              <Row label="Pit stops" title="Total in-laps and pit stops serviced">
                {formatNumber(totalPitStops ?? 0)}
              </Row>
            </>
          )}
        </div>
      </div>
      {setShowMore && <ShowAllToggle expanded={showMore} showAllLabel="Show All Driving Stats" onToggle={() => setShowMore(!showMore)} />}
    </SectionCard>
  );
};
