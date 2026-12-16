import React, { useState, useMemo } from 'react';
import { MapPin } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { ShowAllToggle, UnitToggle, RankedList, shareOf, SUMMARY_COLLAPSED_COUNT } from './DashboardSummaryParts.js';
import { formatNumber } from '../../utils/format/countFormat.js';

export interface CircuitsSummaryCardProps {
  rankedTracks: { track: string; trackVenue?: string; trackCourse?: string; laps: number; km: number }[];
  visibleTracks?: { track: string; trackVenue?: string; trackCourse?: string; laps: number; km: number }[];
  showMoreTracks: boolean;
  setShowMoreTracks: (val: boolean | ((prev: boolean) => boolean)) => void;
  selectedCarClass?: string;
}

export const CircuitsSummaryCard: React.FC<CircuitsSummaryCardProps> = ({
  rankedTracks,
  visibleTracks,
  showMoreTracks,
  setShowMoreTracks,
  selectedCarClass = 'All',
}) => {
  const [unit, setUnit] = useState<'laps' | 'km'>('laps');

  const sourceTracks = useMemo(
    () => (rankedTracks && rankedTracks.length > 0 ? rankedTracks : (visibleTracks || [])),
    [rankedTracks, visibleTracks],
  );

  const sortedTracks = useMemo(() => {
    return [...sourceTracks].sort((a, b) => (unit === 'km' ? b.km - a.km : b.laps - a.laps));
  }, [sourceTracks, unit]);

  const total = sourceTracks.reduce((sum, item) => sum + (unit === 'km' ? item.km : item.laps), 0);
  const displayTracks = showMoreTracks ? sortedTracks : sortedTracks.slice(0, SUMMARY_COLLAPSED_COUNT);

  return (
    <SectionCard compact icon={MapPin} title="Circuits" actions={<UnitToggle unit={unit} onChange={setUnit} />} className="h-full flex flex-col">
      <RankedList
        expanded={showMoreTracks}
        empty="No driving history by circuit yet"
        items={displayTracks.map((item, i) => ({
          key: item.track,
          name: item.trackVenue ? getCircuitSpecification(item.trackVenue, item.trackCourse).shortName : item.track,
          fullName: item.track,
          value: unit === 'km' ? formatNumber(item.km) : formatNumber(item.laps),
          unit: unit === 'km' ? 'km' : 'laps',
          detail: i === 0 ? shareOf(unit === 'km' ? item.km : item.laps, total, unit === 'km' ? 'distance' : 'laps') : undefined,
          title: `View ${item.track} Track Details`,
          to: `/track/${encodeURIComponent(item.track)}?${new URLSearchParams({
            ...(selectedCarClass !== 'All' ? { carClass: selectedCarClass } : {}),
            track: item.track,
          }).toString()}`,
        }))}
      />
      {sourceTracks.length > SUMMARY_COLLAPSED_COUNT && (
        <ShowAllToggle expanded={showMoreTracks} showAllLabel={`Show All ${sourceTracks.length} Circuits`} onToggle={() => setShowMoreTracks(!showMoreTracks)} />
      )}
    </SectionCard>
  );
};
