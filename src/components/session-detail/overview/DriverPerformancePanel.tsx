import React, { useMemo } from 'react';
import { Timer } from 'lucide-react';
import { DetailedSession, DriverData, SessionWins } from '../../../../shared/types/index.js';
import { computeTopNLapAverage, computeConsistencyRating } from '../../../../shared/domain/lapComparison.js';
import { computeTheoreticalGap } from '../../../../shared/domain/timing/lapTimes.js';
import { CarIdentity } from '../../vehicle/CarIdentity.js';
import { BestSectors, SessionWinsPanel } from '../../common/wins/SessionHighlights.js';
import { DriverRaceStandingsRow } from '../standings/DriverRaceStandingsRow.js';
import { DriverTimingMetricsRow } from './DriverTimingMetricsRow.js';
import { BestLapBlock } from './BestLapBlock.js';
import { SectionCard } from '../../common/layout/SectionCard.js';
import type { PersonalBest } from '../../../../shared/types/sessionSummaries.js';

export interface DriverPerformancePanelProps {
  session: DetailedSession;
  selectedDriver?: DriverData;
  isMultiClass: boolean;
  isCurrentSessionAllTimePB: boolean;
  allTimeCategoryTrackPB: number | null;
  /** The driver's records on this layout and class, from every session there; null until known. */
  personalBest?: PersonalBest | null;
  sessionWins?: SessionWins | null;
}

export const DriverPerformancePanel: React.FC<DriverPerformancePanelProps> = ({ selectedDriver, ...rest }) =>
  selectedDriver ? <DriverPerformanceContent selectedDriver={selectedDriver} {...rest} /> : null;

const DriverPerformanceContent: React.FC<DriverPerformancePanelProps & { selectedDriver: DriverData }> = ({
  session,
  selectedDriver,
  isMultiClass,
  isCurrentSessionAllTimePB,
  allTimeCategoryTrackPB,
  personalBest,
  sessionWins,
}) => {
  const isRaceSession =
    session.sessionType === 'Race' ||
    (selectedDriver.gridPosition != null && selectedDriver.gridPosition > 0) ||
    selectedDriver.positionGain != null;

  const hasMultipleLaps = (selectedDriver.laps || []).filter((l) => l.lapTime !== null && l.lapTime > 0).length > 1;

  const consistency = useMemo(() => {
    return computeConsistencyRating(selectedDriver.laps || []);
  }, [selectedDriver.laps]);

  const avgLapTime = consistency.avgLapTime;
  const lapStdDev = consistency.stdDev;
  const consistencyScore = consistency.consistencyScore;

  const deltaToBest = useMemo(() => {
    return avgLapTime !== null && selectedDriver.bestLapTime
      ? parseFloat((avgLapTime - selectedDriver.bestLapTime).toFixed(3))
      : null;
  }, [avgLapTime, selectedDriver.bestLapTime]);

  const top3Avg = useMemo(() => {
    return computeTopNLapAverage(selectedDriver.laps || [], 3);
  }, [selectedDriver.laps]);

  const top3DeltaToBest = useMemo(() => {
    return top3Avg !== null && selectedDriver.bestLapTime
      ? parseFloat((top3Avg - selectedDriver.bestLapTime).toFixed(3))
      : null;
  }, [top3Avg, selectedDriver.bestLapTime]);

  const theoGap = useMemo(() => {
    return computeTheoreticalGap(selectedDriver.bestLapTime, selectedDriver.theoreticalBest);
  }, [selectedDriver.bestLapTime, selectedDriver.theoreticalBest]);

  const finishStatus = selectedDriver.finishStatus;
  const abnormalFinish = isRaceSession && finishStatus && !/^finished/i.test(finishStatus) ? finishStatus : null;
  const highlights = sessionWins?.highlights ?? [];
  const hasHighlights = highlights.length > 0;
  const isPole = sessionWins?.result?.kind === 'pole';

  return (
    <SectionCard
      icon={Timer}
      title="Session summary"
      aria-label="Session summary"
      subtitle={
        <span className="text-lmu-text-soft font-semibold truncate flex items-center gap-1.5" title={selectedDriver.carType}>
          <CarIdentity carType={selectedDriver.carType} carClass={selectedDriver.carClass} linked />
          <span className="text-lmu-muted font-normal">#{selectedDriver.carNumber}</span>
        </span>
      }
      actions={
        <div className="flex flex-wrap items-center gap-4">
          <BestSectors driver={selectedDriver} personalBest={personalBest ?? null} />
          {abnormalFinish && (
            <span className="px-2 py-0.5 rounded text-xs font-bold border bg-lmu-loss-deep/60 text-lmu-loss-soft border-lmu-loss-strong/40">
              {abnormalFinish}
            </span>
          )}
        </div>
      }
    >
      <div
        className={`wins-timing grid gap-x-6 gap-y-4 items-start ${
          isPole
            ? hasHighlights
              ? 'grid-cols-[420px_minmax(0,1fr)_300px]'
              : 'grid-cols-[420px_minmax(0,1fr)]'
            : hasHighlights
              ? 'grid-cols-[240px_minmax(0,1fr)_400px]'
              : 'grid-cols-[240px_minmax(0,1fr)]'
        }`}
      >
        <BestLapBlock
          session={session}
          selectedDriver={selectedDriver}
          isCurrentSessionAllTimePB={isCurrentSessionAllTimePB}
          allTimeCategoryTrackPB={allTimeCategoryTrackPB}
          sessionWins={sessionWins}
        />
        <div className="wins-metrics min-w-0">
          <DriverTimingMetricsRow
            selectedDriver={selectedDriver}
            top3Avg={top3Avg}
            top3DeltaToBest={top3DeltaToBest}
            avgLapTime={avgLapTime}
            deltaToBest={deltaToBest}
            lapStdDev={lapStdDev}
            consistencyScore={consistencyScore}
            cleanLapsCount={consistency.sampleCount}
            consistencyGroups={consistency.conditionGroups}
            totalLapsCount={selectedDriver.laps?.length || 0}
            hasMultipleLaps={hasMultipleLaps}
            theoGap={theoGap}
            sessionWins={sessionWins}
          />
        </div>
        {hasHighlights && <SessionWinsPanel highlights={highlights} race={isRaceSession} />}
        {isRaceSession && (
          <DriverRaceStandingsRow
            session={session}
            selectedDriver={selectedDriver}
            isMultiClass={isMultiClass}
            sessionWins={sessionWins}
          />
        )}
      </div>
    </SectionCard>
  );
};
