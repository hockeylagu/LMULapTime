import type { TrackBoundaryGeometry } from '../../../shared/types/trackGeometry.js';
import React from 'react';
import { Link } from 'react-router';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import { ImprovementChart } from './improvement-chart/ImprovementChart.js';
import { CornerTrendsSection } from './corner-trends/CornerTrendsSection.js';
import { TrackDetailHeader } from './TrackDetailHeader.js';
import { TrackSessionsCard } from './TrackSessionsCard.js';
import { getPaceCategoryForLap } from './trackDetailHelpers.js';
import { useTrackDetailState } from './useTrackDetailState.js';
import { useSessionViewMode } from '../session-list/useSessionViewMode.js';
import { LoadingState } from '../common/LoadingState.js';
import { MessageCard } from '../common/layout/MessageCard.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { linkClickHandler } from '../../utils/linkClick.js';

export interface TrackDetailProps {
  trackName: string;
  onBack: () => void;
  onSelectSession: (sessionId: string) => void;
  onOpenReplay?: (sessionId: string) => void;
  selectedCarClass: string;
  setSelectedCarClass: (carClass: string) => void;
  trackGeometry?: TrackBoundaryGeometry | null;
}

export const TrackDetail: React.FC<TrackDetailProps> = ({
  trackName,
  onBack,
  onSelectSession,
  onOpenReplay,
  selectedCarClass,
  setSelectedCarClass,
  trackGeometry,
}) => {
  const { viewMode: sessionViewMode, setViewMode: setSessionListViewMode } = useSessionViewMode();
  const {
    loading,
    data,
    error,
    retry,
    hideEmpty,
    setHideEmpty,
    hasReplay,
    setHasReplay,
    resetSessionFilters,
    selectedCarModel,
    setSelectedCarModel,
    filterType,
    setFilterType,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    handleOpenReplay,
  } = useTrackDetailState(trackName, selectedCarClass);

  const selectedClass = selectedCarClass;
  const setSelectedClass = setSelectedCarClass;

  if (loading) {
    return (
      <LoadingState
        title="Loading Circuit Intelligence"
        subtitle="Loading circuit telemetry and benchmark targets..."
        dataTestId="track-detail-loading"
      />
    );
  }

  if (!data) {
    return (
      <MessageCard role={error ? 'alert' : 'status'}>
        <p className="text-lg font-bold text-white mb-3">{error ? 'Unable to load track details' : 'Track Not Found'}</p>
        {error && <p className="mb-4 break-words">{error}</p>}
        {error && <button type="button" onClick={retry} className="px-4 py-2 mr-3 bg-lmu-raised text-lmu-text rounded-xl text-xs focus-visible:outline-2 focus-visible:outline-lmu-accent-text focus-visible:outline-offset-2">Try again</button>}
        <Link
          to="/tracks"
          onClick={linkClickHandler(() => onBack())}
          className="inline-block px-4 py-2 bg-lmu-accent text-white rounded-xl font-medium text-xs uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-lmu-accent-text focus-visible:outline-offset-2"
        >
          Return to Tracks
        </Link>
      </MessageCard>
    );
  }

  // The server filters, sorts and pages the sessions and counts the controls' options.
  const { emptyCount } = data.filters;
  const findBenchmarkForClass = (carClass?: string): ReferenceLaptimeEntry | null => {
    if (!carClass) return null;
    return data.benchmarks.find(benchmark => benchmark.carClass === carClass) ?? null;
  };
  const currentBenchmark = selectedClass && selectedClass !== 'All'
    ? data.benchmarks.find((benchmark) => (benchmark.carClass === selectedClass)) || null
    : findBenchmarkForClass(data.latestSession.carClass ?? data.summary?.bestLapClass);
  const trackProgression = data.progression.map((point) => {
    const paceInfo = point.bestLapWet ? null : getPaceCategoryForLap(
      point.bestLapTime,
      findBenchmarkForClass(point.carClass)
    );

    return {
      ...point,
      paceCategory: paceInfo?.category ?? null,
      pacePercentage: paceInfo?.percentage ?? null,
    };
  });

  const bestLapSec = data.summary?.bestLapTime ?? null;
  const paceInfo = data.summary?.bestLapWet
    ? null : getPaceCategoryForLap(bestLapSec, findBenchmarkForClass(data.summary?.bestLapClass));
  const currentClassDriverStats = {
    bestTimeStr: bestLapSec ? formatTime(bestLapSec) : '—',
    bestPaceCat: paceInfo?.category || null,
    bestPacePct: paceInfo?.percentage || null,
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-lmu-warn-strong/40 bg-lmu-warn-strong/10 text-sm">
          <p className="text-lmu-warn-soft">Track data could not be refreshed: {error}</p>
          <button type="button" onClick={retry} className={`text-xs font-bold text-lmu-info hover:text-lmu-info-soft whitespace-nowrap ${FOCUS_RING}`}>Try again</button>
        </div>
      )}
      <TrackDetailHeader
        trackName={trackName}
        trackCourse={data.latestSession.trackCourse ?? data.sessions[0]?.trackCourse}
        onBack={onBack}
        selectedClass={selectedClass}
        setSelectedClass={setSelectedClass}
        selectedCarModel={selectedCarModel}
        setSelectedCarModel={setSelectedCarModel}
        availableCarTypes={data.filters.carTypes}
        currentBenchmark={currentBenchmark}
        bestLapCar={data.summary?.bestLapCar}
        xmlTrackLengthMeters={data.latestSession.trackLengthMeters ?? data.sessions[0]?.trackLengthMeters}
        trackGeometry={trackGeometry}
      />

      <ImprovementChart
        progression={trackProgression}
        selectedTrack={trackName}
        trackVenue={data.summary?.identityVenue ?? data.latestSession.trackVenue}
        trackCourse={data.summary?.trackCourse ?? data.latestSession.trackCourse}
        setSelectedTrack={() => {}}
        selectedCarClass={selectedCarClass}
        setSelectedCarClass={setSelectedCarClass}
        selectedCarModel={selectedCarModel}
        filterType={filterType}
        searchQuery={searchQuery}
        tracks={[trackName]}
        hideEmpty={hideEmpty}
        embedded={true}
        onSelectSession={onSelectSession}
        yourBest={{
          timeStr: currentClassDriverStats.bestTimeStr,
          paceCat: currentClassDriverStats.bestPaceCat,
          pacePct: currentClassDriverStats.bestPacePct,
        }}
        bestSectors={data.summary ? {
          s1: data.summary.bestS1,
          s2: data.summary.bestS2,
          s3: data.summary.bestS3,
          theoretical: data.summary.theoreticalBest,
        } : null}
        qualifyingAveragePosition={data.positions.qualifyingAveragePosition}
        finishAveragePosition={data.positions.finishAveragePosition}
      />

      <CornerTrendsSection
        layoutKey={data.summary?.layoutKey && data.summary.layoutKey !== 'unknown' ? data.summary.layoutKey : null}
        carClass={selectedClass !== 'All' ? selectedClass : null}
        carModel={selectedCarModel}
      />

      <TrackSessionsCard
        trackName={trackName}
        sortedSessions={data.sessions}
        totalSessionsCount={data.total}
        emptyCount={emptyCount}
        hideEmpty={hideEmpty}
        setHideEmpty={setHideEmpty}
        hasReplay={hasReplay}
        setHasReplay={setHasReplay}
        replayCount={data.filters.replayCount}
        onSelectSession={onSelectSession}
        onOpenReplay={onOpenReplay || handleOpenReplay}
        filterType={filterType}
        setFilterType={setFilterType}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        sortBy={sortBy}
        setSortBy={setSortBy}
        getPaceBadge={(s) =>
          s.playerDriver?.bestLapWet
            ? { wet: true }
            : getPaceCategoryForLap(s.playerDriver?.bestLapTime || null, findBenchmarkForClass(s.playerDriver?.carClass))
        }
        viewMode={sessionViewMode}
        onViewModeChange={setSessionListViewMode}
        serverPaginated
        totalCount={data.total}
        onClearFilters={selectedCarModel !== 'All' || filterType !== 'All' || searchQuery !== '' || hasReplay ? () => resetSessionFilters() : undefined}
        onResetFilters={
          selectedCarModel !== 'All' || filterType !== 'All' || searchQuery !== '' || hasReplay || (hideEmpty && emptyCount > 0)
            ? () => resetSessionFilters(true)
            : undefined
        }
      />
    </div>
  );
};
