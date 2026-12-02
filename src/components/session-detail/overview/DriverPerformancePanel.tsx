import React, { useMemo } from 'react';
import { Timer } from 'lucide-react';
import { DetailedSession, DriverData } from '../../../../shared/types/index.js';
import { computeTopNLapAverage, computeConsistencyRating, selectCleanLapCandidates } from '../../../../shared/domain/lapComparison.js';
import { computeTheoreticalGap } from '../../../../shared/domain/timing/lapTimes.js';
import { CarIdentity } from '../../vehicle/CarIdentity.js';
import { DriverRaceStandingsRow } from '../standings/DriverRaceStandingsRow.js';
import { DriverTimingMetricsRow } from './DriverTimingMetricsRow.js';
import { BestLapBlock } from './BestLapBlock.js';
import { SectorsMetricBox } from './SectorsMetricBox.js';
import { SectionCard } from '../../common/layout/SectionCard.js';

export interface DriverPerformancePanelProps {
  session: DetailedSession;
  selectedDriver?: DriverData;
  isMultiClass: boolean;
  isCurrentSessionAllTimePB: boolean;
  allTimeCategoryTrackPB: number | null;
}

export const DriverPerformancePanel: React.FC<DriverPerformancePanelProps> = ({ selectedDriver, ...rest }) =>
  selectedDriver ? <DriverPerformanceContent selectedDriver={selectedDriver} {...rest} /> : null;

const DriverPerformanceContent: React.FC<DriverPerformancePanelProps & { selectedDriver: DriverData }> = ({
  session,
  selectedDriver,
  isMultiClass,
  isCurrentSessionAllTimePB,
  allTimeCategoryTrackPB,
}) => {
  const isRaceSession =
    session.sessionType === 'Race' ||
    (selectedDriver.gridPosition != null && selectedDriver.gridPosition > 0) ||
    selectedDriver.positionGain != null;

  const cleanLaps = useMemo(() => selectCleanLapCandidates(selectedDriver.laps || []), [selectedDriver.laps]);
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

  const s1Laps = useMemo(() => {
    return (selectedDriver.laps || []).filter(
      (l) => l.s1 !== null && l.s1 > 0 && cleanLaps.includes(l)
    );
  }, [selectedDriver.laps, cleanLaps]);

  const avgS1 = useMemo(() => {
    return s1Laps.length > 0 ? s1Laps.reduce((sum, l) => sum + (l.s1 || 0), 0) / s1Laps.length : null;
  }, [s1Laps]);

  const s2Laps = useMemo(() => {
    return (selectedDriver.laps || []).filter(
      (l) => l.s2 !== null && l.s2 > 0 && cleanLaps.includes(l)
    );
  }, [selectedDriver.laps, cleanLaps]);

  const avgS2 = useMemo(() => {
    return s2Laps.length > 0 ? s2Laps.reduce((sum, l) => sum + (l.s2 || 0), 0) / s2Laps.length : null;
  }, [s2Laps]);

  const s3Laps = useMemo(() => {
    return (selectedDriver.laps || []).filter(
      (l) => l.s3 !== null && l.s3 > 0 && cleanLaps.includes(l)
    );
  }, [selectedDriver.laps, cleanLaps]);

  const avgS3 = useMemo(() => {
    return s3Laps.length > 0 ? s3Laps.reduce((sum, l) => sum + (l.s3 || 0), 0) / s3Laps.length : null;
  }, [s3Laps]);

  const finishStatus = selectedDriver.finishStatus;
  const abnormalFinish = isRaceSession && finishStatus && !/^finished/i.test(finishStatus) ? finishStatus : null;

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
      actions={abnormalFinish && (
        <span className="px-2 py-0.5 rounded text-xs font-bold border bg-lmu-loss-deep/60 text-lmu-loss-soft border-lmu-loss-strong/40">
          {abnormalFinish}
        </span>
      )}
    >
      <div className="grid grid-cols-[240px_minmax(0,1fr)_400px] gap-x-6 gap-y-4 items-start">
        <BestLapBlock
          session={session}
          selectedDriver={selectedDriver}
          isCurrentSessionAllTimePB={isCurrentSessionAllTimePB}
          allTimeCategoryTrackPB={allTimeCategoryTrackPB}
        />
        <div className="min-w-0">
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
          />
        </div>
        <SectorsMetricBox
          className={isRaceSession ? 'row-span-2 self-center' : 'self-center'}
          selectedDriver={selectedDriver}
          drivers={session.drivers ?? []}
          averages={{ s1: avgS1, s2: avgS2, s3: avgS3, lap: avgLapTime }}
        />
        {isRaceSession && <DriverRaceStandingsRow session={session} selectedDriver={selectedDriver} isMultiClass={isMultiClass} />}
      </div>
    </SectionCard>
  );
};
