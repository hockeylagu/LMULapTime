import React from 'react';
import { classResult } from '../../../../shared/domain/classResult.js';
import { DriverSafetySummary } from './DriverSafetySummary.js';
import { DetailedSession, DriverData } from '../../../../shared/types/index.js';
import { CarIdentity } from '../../vehicle/CarIdentity.js';
import { formatElapsedSeconds, formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { raceFinishSeconds } from './raceFinish.js';
import { ROW_FOCUS_RING } from '../../common/buttonStyles.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { pluralize } from '../../../utils/format/countFormat.js';

export interface SessionRaceStandingsRowProps {
  driver: DriverData;
  session: DetailedSession;
  selectedDriverOrdinal: number | null;
  setSelectedDriverOrdinal: (ordinal: number | null) => void;
  isMultiClass: boolean;
  sessionBestSectors: { s1: number | null; s2: number | null; s3: number | null };
  leaderFinishTime?: number | null;
  /** The finish is the game's `<FinishTime>` (the leader has one), else the end of the last lap; see raceFinish.ts. */
  finishFromXml: boolean;
  leaderLaps: number;
  /** A race shows the grid gain and the finish; practice and qualifying the gap of the best lap. */
  isRace: boolean;
  /** The fastest best lap of the driver's class (of the session when single-class), for the gap. */
  fastestInClass: number | null;
}

function getBestLap(driver: DriverData) {
  return driver.laps.find((lap) => lap.lapNumber === driver.bestLapNumber) || driver.laps.find((lap) => lap.lapTime === driver.bestLapTime);
}

export const SessionRaceStandingsRow: React.FC<SessionRaceStandingsRowProps> = ({
  driver: d,
  session,
  selectedDriverOrdinal,
  setSelectedDriverOrdinal,
  isMultiClass,
  sessionBestSectors,
  leaderFinishTime,
  finishFromXml,
  leaderLaps,
  isRace,
  fastestInClass,
}) => {
  const isPlayer = Boolean(d.isPlayer || (session.playerDriver && d.driverOrdinal === session.playerDriver.driverOrdinal));
  const isSelected = d.driverOrdinal === selectedDriverOrdinal;
  const bestLap = getBestLap(d);
  const isBestS1 = bestLap?.s1 === sessionBestSectors.s1;
  const isBestS2 = bestLap?.s2 === sessionBestSectors.s2;
  const isBestS3 = bestLap?.s3 === sessionBestSectors.s3;
  const overallPosition = d.position > 0 ? `P${d.position}` : '-';
  const hasClassPosition = isMultiClass && d.classPosition > 0;
  const result = isMultiClass ? (hasClassPosition ? classResult(d) : null) : d;
  const primaryPosition = result && result.position > 0 ? `P${result.position}` : '-';
  const gain = result?.positionGain ?? null;
  const finish = raceFinishSeconds(d, finishFromXml);
  const raceTime = finish !== null ? formatElapsedSeconds(finish) : '-';
  const finishStatus = d.finishStatus || (d.position > 0 ? 'Finished' : 'Unknown');
  const isNonFinisher = /dnf|dns|dq|retired|disqual/i.test(finishStatus);
  const finishGap = !isNonFinisher && d.position !== 1 && typeof leaderFinishTime === 'number' && finish !== null
    ? d.declaredLapsCount < leaderLaps
      ? `+${pluralize(leaderLaps - d.declaredLapsCount, 'Lap')}`
      : `+${Math.max(0, finish - leaderFinishTime).toFixed(3)}s`
    : '-';
  const raceTimeOrGap = d.position === 1 && !isNonFinisher ? raceTime : isNonFinisher ? finishStatus : finishGap;
  const lapGap = d.bestLapTime !== null && d.bestLapTime > 0 && fastestInClass !== null
    ? d.bestLapTime - fastestInClass < 0.0005 ? 'Fastest' : `+${(d.bestLapTime - fastestInClass).toFixed(3)}s`
    : 'No time';
  const timeOrGap = isRace ? raceTimeOrGap : lapGap;
  const select = () => setSelectedDriverOrdinal(d.driverOrdinal ?? null);

  return (
    <tr
      onClick={select}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        select();
      }}
      tabIndex={0}
      aria-current={isSelected ? 'true' : undefined}
      aria-label={`${primaryPosition}${isMultiClass ? ` in ${d.carClass}, ${overallPosition} overall` : ''} ${d.name}${isPlayer ? ' (you)' : ''}: show their laps`}
      className={`hover:bg-lmu-card/60 transition-colors cursor-pointer ${ROW_FOCUS_RING} ${
        isSelected ? 'bg-lmu-accent/15 border-l-lmu-accent' : ''
      }`}
    >
      <td className="px-3 py-2.5 text-center font-mono whitespace-nowrap"
        title={isMultiClass ? `${d.carClass}: ${primaryPosition} · Overall: ${overallPosition}` : undefined}>
        <div className="inline-flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-lmu-text">{primaryPosition}</span>
          {isMultiClass && d.position > 0 && d.position !== d.classPosition && <span className="text-[11px] font-normal text-lmu-muted" aria-label={`${overallPosition} overall`}>({overallPosition})</span>}
        </div>
      </td>
      {isRace && (
        <td className="px-3 py-2.5 text-center font-mono font-bold">
          <span className={gain !== null && gain > 0 ? 'text-lmu-gain' : gain !== null && gain < 0 ? 'text-lmu-loss' : 'text-lmu-text-soft'}>
            {gain === null ? '-' : formatSigned(gain, 0)}
          </span>
        </td>
      )}
      <td className="px-3 py-2.5 text-center font-mono text-lmu-text">
        {d.carNumber || '-'}
      </td>
      <td className="px-3 py-2.5 font-medium text-lmu-text">
        <div className="flex items-center gap-1.5">
          <span className={isPlayer || isSelected ? 'font-bold text-lmu-text' : 'text-lmu-text'}>{d.name}</span>
          {isPlayer && <span className="text-[11px] font-bold px-1.5 rounded bg-lmu-accent/20 text-lmu-accent-soft shrink-0">You</span>}
        </div>
      </td>
      <td className="px-3 py-2.5">
        <CarIdentity carType={d.carType} carClass={d.carClass} nameClassName="text-lmu-muted font-medium" linked />
      </td>
      <td className="px-3 py-2.5 text-center font-mono text-lmu-text">{d.declaredLapsCount}</td>
      <td className="px-3 py-2.5 font-mono">
        <div className="font-bold text-lmu-text">{formatTime(d.bestLapTime)}</div>
      </td>
      <td className={`px-3 py-2.5 text-right font-mono ${isBestS1 ? 'text-lmu-sector-1 font-bold' : 'text-lmu-muted'}`} title={isBestS1 ? 'Session best S1' : undefined}>
        {bestLap?.s1 !== null && bestLap?.s1 !== undefined ? formatTime(bestLap.s1) : '-'}
        {isBestS1 && <span className="sr-only"> (session best)</span>}
      </td>
      <td className={`px-3 py-2.5 text-right font-mono ${isBestS2 ? 'text-lmu-sector-2 font-bold' : 'text-lmu-muted'}`} title={isBestS2 ? 'Session best S2' : undefined}>
        {bestLap?.s2 !== null && bestLap?.s2 !== undefined ? formatTime(bestLap.s2) : '-'}
        {isBestS2 && <span className="sr-only"> (session best)</span>}
      </td>
      <td className={`px-3 py-2.5 text-right font-mono ${isBestS3 ? 'text-lmu-sector-3 font-bold' : 'text-lmu-muted'}`} title={isBestS3 ? 'Session best S3' : undefined}>
        {bestLap?.s3 !== null && bestLap?.s3 !== undefined ? formatTime(bestLap.s3) : '-'}
        {isBestS3 && <span className="sr-only"> (session best)</span>}
      </td>
      <td className={`px-3 py-2.5 text-right font-mono font-semibold ${
        isRace && isNonFinisher ? 'text-lmu-loss-soft' : !isRace && lapGap === 'Fastest' ? 'text-lmu-text-soft' : 'text-lmu-text'
      }`}>
        {timeOrGap}
      </td>
      <td className="px-3 py-2.5 text-left">
        <DriverSafetySummary driver={d} />
      </td>
    </tr>
  );
};
