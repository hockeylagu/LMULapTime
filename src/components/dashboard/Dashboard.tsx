import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { SessionList } from '../session-list/SessionList.js';
import { SessionViewModeToggle } from '../session-list/SessionListHeader.js';
import { updateSearchParams } from '../../utils/urlParams.js';
import { CircuitsSummaryCard } from './CircuitsSummaryCard.js';
import { CarsSummaryCard } from './CarsSummaryCard.js';
import { BenchmarkLapsSummaryCard } from './BenchmarkLapsSummaryCard.js';
import { DrivingOverviewCard } from './DrivingOverviewCard.js';
import { SUMMARY_COLLAPSED_COUNT } from './DashboardSummaryParts.js';
import { DashboardHero } from './DashboardHero.js';
import { DashboardFilterBar } from './DashboardFilterBar.js';
import { DashboardSortOption } from './dashboardSortOptions.js';
import { useSessionViewMode } from '../session-list/useSessionViewMode.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { useDashboardData } from './useDashboardData.js';

export interface DashboardProps {
  onSelectSession: (id: string) => void;
  selectedCarClass: string;
  setSelectedCarClass: (carClass: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  onSelectSession,
  selectedCarClass: initialSelectedCarClass,
  setSelectedCarClass,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { viewMode: sessionViewMode, setViewMode: setSessionListViewMode } = useSessionViewMode();
  const dashboardState = useDashboardData();
  const dashboardData = dashboardState.data;
  const selectedCarClass = searchParams.get('carClass') || initialSelectedCarClass;
  const handleOpenReplay = (id: string) => {
    const session = dashboardData?.sessions.find(item => item.id === id);
    const outing = dashboardData?.trends.latestOuting?.id === id ? dashboardData.trends.latestOuting : null;
    const driverOrdinal = session?.playerDriver?.driverOrdinal ?? outing?.driverOrdinal;
    const lapOrdinal = session?.playerDriver?.bestLapOrdinal ?? outing?.bestLapOrdinal;
    if (!(session?.matchingReplayFile || outing?.hasReplay) || !Number.isInteger(driverOrdinal) || !Number.isInteger(lapOrdinal)) return;
    const replayParams = new URLSearchParams(searchParams);
    replayParams.set('sessionId', id);
    replayParams.set('driverOrdinal', String(driverOrdinal));
    replayParams.set('lapOrdinal', String(lapOrdinal));
    if (!replayParams.has('view')) replayParams.set('view', '2d');
    void navigate(`/telemetry?${replayParams.toString()}`);
  };
  const selectedTrack = searchParams.get('track') || 'All';
  const filterType = searchParams.get('type') || 'All';
  const searchQuery = searchParams.get('q') || '';

  const setSelectedTrack = (track: string) => {
    updateSearchParams(searchParams, setSearchParams, { track });
  };

  const setFilterType = (type: string) => {
    updateSearchParams(searchParams, setSearchParams, { type });
  };

  const setSearchQuery = (query: string) => {
    updateSearchParams(searchParams, setSearchParams, { q: query });
  };

  const toggleExpanded = (val?: boolean | ((prev: boolean) => boolean)) => {
    if (typeof val === 'boolean') {
      setIsExpanded(val);
    } else if (typeof val === 'function') {
      setIsExpanded(val);
    } else {
      setIsExpanded((prev) => !prev);
    }
  };

  const hideEmpty = searchParams.get('hideEmpty') !== 'false';
  const hasReplay = searchParams.get('hasReplay') === 'true';
  const sortBy = (searchParams.get('sort') as DashboardSortOption) || 'date-desc';

  const setSortBy = (sort: DashboardSortOption) => {
    updateSearchParams(searchParams, setSearchParams, { sort });
  };

  const setHideEmpty = (hide: boolean) => {
    updateSearchParams(searchParams, setSearchParams, { hideEmpty: hide });
  };

  const setHasReplay = (replayOnly: boolean) => {
    updateSearchParams(searchParams, setSearchParams, { hasReplay: replayOnly ? 'true' : null });
  };

  const isFiltered = selectedTrack !== 'All' || selectedCarClass !== 'All' || filterType !== 'All' || searchQuery !== '' || hasReplay;
  // One URL update: separate setters would each start from the same params and undo one another.
  const resetFilters = isFiltered
    ? () => {
        setSelectedCarClass('All');
        updateSearchParams(searchParams, setSearchParams, { track: null, carClass: null, type: null, q: null, hasReplay: null });
      }
    : undefined;

  const emptyCount = dashboardData?.emptyCount ?? 0;
  const metrics = dashboardData?.metrics;

  return (
    <div className="space-y-6">
      {dashboardState.error && <div role="alert" className="rounded-xl border border-lmu-loss/40 bg-lmu-loss/10 p-3 text-sm text-lmu-loss">{dashboardState.error}</div>}
      {/* Driver Command Center: Welcome & Latest Outing Spotlight */}
      <DashboardHero
        trends={dashboardData?.trends}
        onSelectSession={onSelectSession}
        onOpenReplay={handleOpenReplay}
      />

      {/* Top Aggregations & Overview Section (4 cards in the same row) */}
      {metrics && metrics.sessionsCount > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <CircuitsSummaryCard
            rankedTracks={metrics.rankedTracks} visibleTracks={isExpanded ? metrics.rankedTracks : metrics.rankedTracks.slice(0, SUMMARY_COLLAPSED_COUNT)}
            showMoreTracks={isExpanded} setShowMoreTracks={toggleExpanded}
            selectedCarClass={selectedCarClass}
          />
          <CarsSummaryCard
            rankedCars={metrics.rankedCars} visibleCars={isExpanded ? metrics.rankedCars : metrics.rankedCars.slice(0, SUMMARY_COLLAPSED_COUNT)}
            showMoreCars={isExpanded} setShowMoreCars={toggleExpanded}
            onSelectCar={(car) => setSearchQuery(car)}
          />
          <BenchmarkLapsSummaryCard
            rankedRefLaps={metrics.bestTrackRefLaps} visibleRefLaps={isExpanded ? metrics.bestTrackRefLaps : metrics.bestTrackRefLaps.slice(0, SUMMARY_COLLAPSED_COUNT)}
            showMoreBenchmarks={isExpanded} setShowMoreBenchmarks={toggleExpanded}
            onSelectSession={onSelectSession}
          />
          <DrivingOverviewCard
            sessionsCount={metrics.sessionsCount} totalLaps={metrics.totalLaps}
            cleanLaps={metrics.cleanLaps} cleanLapsPercentage={metrics.cleanLapsPercentage}
            totalDistanceKm={metrics.totalDistanceKm} totalDrivingSeconds={metrics.totalDrivingSeconds}
            maxTopSpeed={metrics.maxTopSpeed} maxTopSpeedTrack={metrics.maxTopSpeedTrack}
            maxTopSpeedTrackVenue={metrics.maxTopSpeedTrackVenue} maxTopSpeedTrackCourse={metrics.maxTopSpeedTrackCourse}
            maxTopSpeedCar={metrics.maxTopSpeedCar}
            averageBenchmarkPacePercentage={metrics.averageBenchmarkPacePercentage}
            averageBenchmarkPaceCategory={metrics.averageBenchmarkPaceCategory}
            practiceSessionsCount={metrics.practiceSessionsCount} qualifyingSessionsCount={metrics.qualifyingSessionsCount}
            raceSessionsCount={metrics.raceSessionsCount} raceWinsCount={metrics.raceWinsCount}
            racePodiumsCount={metrics.racePodiumsCount} totalPitStops={metrics.totalPitStops}
            collection={metrics.collection}
            globalFacts={metrics.globalFacts}
            showMore={isExpanded} setShowMore={toggleExpanded}
          />
        </div>
      )}

      {/* Sessions View */}
      <div className="space-y-4">
        <div className="bg-lmu-card border border-lmu-border rounded-2xl overflow-hidden">
          <DashboardFilterBar
            tracks={dashboardData?.tracks ?? []}
            selectedTrack={selectedTrack}
            setSelectedTrack={setSelectedTrack}
            selectedCarClass={selectedCarClass}
            setSelectedCarClass={setSelectedCarClass}
            filterType={filterType}
            setFilterType={setFilterType}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            hideEmpty={hideEmpty}
            setHideEmpty={setHideEmpty}
            emptyCount={emptyCount}
            hasReplay={hasReplay}
            setHasReplay={setHasReplay}
            replayCount={dashboardData?.replayCount ?? 0}
            sortBy={sortBy}
            setSortBy={setSortBy}
            embedded
            viewToggle={<SessionViewModeToggle viewMode={sessionViewMode} onViewModeChange={setSessionListViewMode} />}
            onClearFilters={resetFilters}
          />
          <SessionList
            sessions={dashboardData?.sessions ?? []}
            onSelectSession={onSelectSession}
            onOpenReplay={handleOpenReplay}
            showTrackColumn={true}
            viewMode={sessionViewMode}
            onViewModeChange={setSessionListViewMode}
            hideHeader
            serverPaginated={Boolean(dashboardData)}
            totalCount={dashboardData?.total}
            className="p-5"
            onResetFilters={resetFilters}
            hideEmptyNotice={hideEmpty && emptyCount > 0 ? (
              <span>
                Note: {emptyCount} empty session{emptyCount > 1 ? 's are' : ' is'} hidden. <button onClick={() => setHideEmpty(false)} className={`text-lmu-accent-text underline hover:text-white ${FOCUS_RING}`}>Click here to show empty results</button>.
              </span>
            ) : undefined}
          />
        </div>
      </div>
    </div>
  );
};
