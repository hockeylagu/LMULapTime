import React from 'react';
import { Zap } from 'lucide-react';
import { SectionCard } from '../common/layout/SectionCard.js';
import { ShowAllToggle, RankedList, SUMMARY_COLLAPSED_COUNT } from './DashboardSummaryParts.js';
import { getPaceCategoryStyle } from '../../utils/paceCategoryStyles.js';
import { PaceCategory } from '../../../shared/types/index.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';

export interface BestRefLapInfo {
  sessionId?: string;
  percentage: number;
  category: PaceCategory;
  lapTime: number;
  track: string;
  trackVenue?: string;
  trackCourse?: string;
  car: string;
}

export interface BenchmarkLapsSummaryCardProps {
  rankedRefLaps: BestRefLapInfo[];
  visibleRefLaps: BestRefLapInfo[];
  showMoreBenchmarks: boolean;
  setShowMoreBenchmarks: (val: boolean | ((prev: boolean) => boolean)) => void;
  onSelectSession: (id: string) => void;
}

export const BenchmarkLapsSummaryCard: React.FC<BenchmarkLapsSummaryCardProps> = ({
  rankedRefLaps,
  visibleRefLaps,
  showMoreBenchmarks,
  setShowMoreBenchmarks,
  onSelectSession,
}) => (
  <SectionCard compact icon={Zap} title="Best pace" className="h-full flex flex-col">
    <RankedList
      expanded={showMoreBenchmarks}
      empty="No laps to compare with a benchmark yet"
      items={visibleRefLaps.map(item => {
        const pace = getPaceCategoryStyle(item.category);
        const sessionId = item.sessionId;
        return {
          key: item.sessionId || item.track,
          name: item.trackVenue ? getCircuitSpecification(item.trackVenue, item.trackCourse).shortName : item.track,
          fullName: item.track,
          detail: `${item.car} · ${formatTime(item.lapTime)}`,
          value: `${item.percentage.toFixed(1)}%`,
          marker: { className: pace.textClass, label: pace.label },
          title: `Open session details for ${item.track}`,
          onSelect: sessionId ? () => onSelectSession(sessionId) : undefined,
        };
      })}
    />
    {rankedRefLaps.length > SUMMARY_COLLAPSED_COUNT && (
      <ShowAllToggle expanded={showMoreBenchmarks} showAllLabel={`Show All ${rankedRefLaps.length} Benchmark Laps`} onToggle={() => setShowMoreBenchmarks(!showMoreBenchmarks)} />
    )}
  </SectionCard>
);
