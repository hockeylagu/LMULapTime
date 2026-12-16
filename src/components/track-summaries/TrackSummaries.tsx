import React, { useState, useMemo } from 'react';
import { useRequest } from '../../api/useRequest.js';
import { Link } from 'react-router';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { createBenchmarkLookup, getPaceCategoryFromPercentage } from '../../../shared/domain/paceCategory.js';
import { ReferenceLaptimeEntry, PaceCategory, TrackSummary } from '../../../shared/types/index.js';
import { TrackSummariesHeader } from './TrackSummariesHeader.js';
import { TracksSortOption } from './tracksSortOptions.js';
import { loadReferenceLaptimes, peekReferenceLaptimes } from '../../api/referenceApi.js';
import { apiErrorMessage, fetchJson } from '../../api/apiClient.js';
import { useSessionDataContext } from '../../api/sessionDataContext.js';
import { TrackSummaryCard } from './TrackSummaryCard.js';
import { MessageCard } from '../common/layout/MessageCard.js';
import { TEXT_LINK } from '../common/buttonStyles.js';
import { LoadError } from '../common/LoadError.js';

export interface TrackSummariesProps {
  onSelectTrack: (track: TrackSummary) => void;
  selectedCarClass: string;
  setSelectedCarClass: (carClass: string) => void;
}

const getPaceCategoryForLap = (lapTime: number | null, refEntry: ReferenceLaptimeEntry | null): { category: PaceCategory; pct: number } | null => {
  if (!lapTime || !Number.isFinite(lapTime) || lapTime <= 0 || !refEntry || !Number.isFinite(refEntry.targets.alienSec) || refEntry.targets.alienSec <= 0) return null;
  const pct = (lapTime / refEntry.targets.alienSec) * 100;
  if (!Number.isFinite(pct)) return null;
  return { category: getPaceCategoryFromPercentage(pct), pct };
};

const NO_TRACKS: TrackSummary[] = [];

export const TrackSummaries: React.FC<TrackSummariesProps> = ({
  onSelectTrack,
  selectedCarClass,
  setSelectedCarClass,
}) => {
  const { revision } = useSessionDataContext();
  // Another class keeps the current circuits on screen until its own arrive.
  const tracks = useRequest(selectedCarClass, async (carClass, signal) =>
    (await fetchJson<{ tracks: TrackSummary[] }>(`/api/tracks?carClass=${encodeURIComponent(carClass)}`, { signal })).tracks,
  { keepPrevious: true, refresh: revision });
  const trackList = tracks.data ?? NO_TRACKS;
  // The targets are one shared load: a view that already has them shows them at once.
  const benchmarks = useRequest('benchmarks', () => loadReferenceLaptimes());
  const refCache = benchmarks.data ?? peekReferenceLaptimes();
  const benchmarkState: 'loading' | 'error' | 'ready' = refCache ? 'ready' : benchmarks.error !== null ? 'error' : 'loading';
  const [sortBy, setSortBy] = useState<TracksSortOption>('name-asc');

  const paceByTrack = useMemo(() => {
    const lookup = createBenchmarkLookup(refCache?.entries ?? {});
    return new Map(trackList.map(track => {
      const targetClass = selectedCarClass !== 'All' ? selectedCarClass : track.bestLapClass || '';
      const ref = lookup.findReferenceEntry(track.identityVenue, track.trackCourse, targetClass);
      return [track, getPaceCategoryForLap(track.bestLapWet ? null : track.bestLapTime, ref)] as const;
    }));
  }, [trackList, refCache, selectedCarClass]);
  const benchmarkSortAvailable = benchmarkState === 'ready' && [...paceByTrack.values()].some(pace => pace !== null);

  // Without benchmarks there is no pace to sort by.
  if (!benchmarkSortAvailable && sortBy === 'pace-asc') setSortBy('name-asc');

  const sortedTrackList = useMemo(() => {
    return [...trackList].sort((a, b) => {
      if (sortBy === 'name-asc' || sortBy === 'name-desc') {
        // Ordered by the name each card shows.
        const nameA = getCircuitSpecification(a.identityVenue, a.trackCourse, null, null, a.layoutKey).shortName;
        const nameB = getCircuitSpecification(b.identityVenue, b.trackCourse, null, null, b.layoutKey).shortName;
        return sortBy === 'name-asc' ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA);
      }
      if (sortBy === 'last-session-desc') {
        const lastA = a.lastSessionTimestamp || 0;
        const lastB = b.lastSessionTimestamp || 0;
        return lastB - lastA;
      }
      if (sortBy === 'pace-asc') {
        const paceA = paceByTrack.get(a)?.pct ?? 999;
        const paceB = paceByTrack.get(b)?.pct ?? 999;
        return paceA - paceB;
      }
      return 0;
    });
  }, [trackList, sortBy, paceByTrack]);

  return (
    <div className="space-y-6">
      {tracks.error !== null && <LoadError message={apiErrorMessage(tracks.error, 'Unable to load circuits.')} onRetry={tracks.reload} />}
      <TrackSummariesHeader
        benchmarkSortAvailable={benchmarkSortAvailable}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        selectedCarClass={selectedCarClass}
        onSelectCarClass={setSelectedCarClass}
      />

      {(benchmarkState === 'loading' || (benchmarkState === 'ready' && !benchmarkSortAvailable && trackList.length > 0)) && (
        <div role="status" aria-live="polite" className="text-xs text-lmu-muted">
          {benchmarkState === 'loading' ? 'Loading benchmark targets…' : (
            <p>No benchmark pace to show for these layouts. <Link className={TEXT_LINK} to="/settings">Review benchmarks in Settings</Link>.</p>
          )}
        </div>
      )}
      {benchmarkState === 'error' && (
        <LoadError message={`Benchmarks unavailable: ${apiErrorMessage(benchmarks.error, 'Could not load benchmark targets. Check the connection and try again.')}`} onRetry={benchmarks.reload} />
      )}
      {sortedTrackList.length === 0 && (
        <MessageCard>
          <p className="text-lmu-text font-semibold">No track records yet</p>
          <p className="mt-2">Complete a session in LMU, then refresh the directory scan. <Link to="/settings" className={TEXT_LINK}>Check the results folder in Settings</Link>.</p>
        </MessageCard>
      )}

      {/* Grid of Tracks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {sortedTrackList.map(t => {
          const paceInfo = paceByTrack.get(t) ?? null;

          return (
            <TrackSummaryCard
              key={t.trackVenue}
              track={t}
              paceInfo={paceInfo}
              onSelectTrack={onSelectTrack}
              selectedCarClass={selectedCarClass}
              benchmarkState={benchmarkState}
            />
          );
        })}
      </div>
    </div>
  );
};
