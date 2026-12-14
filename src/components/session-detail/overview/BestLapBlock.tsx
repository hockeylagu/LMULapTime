import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { DetailedSession, DriverData, SessionWins } from '../../../../shared/types/index.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { PaceBadge } from '../../common/PaceBadge.js';
import { PbCelebration, WinPanel } from '../../common/wins/WinPanels.js';
import { sessionLapComparePath, sessionTelemetryPath } from '../sessionDetailHelpers.js';

export interface BestLapBlockProps {
  session: DetailedSession;
  selectedDriver: DriverData;
  isCurrentSessionAllTimePB: boolean;
  allTimeCategoryTrackPB: number | null;
  sessionWins?: SessionWins | null;
}

/**
 * The anchor of the session summary: the best lap, large and white (gold when it is the driver's
 * personal best here) and its pace band. The time opens the lap's telemetry (the leaderboard when the
 * session has no replay).
 */
export const BestLapBlock: React.FC<BestLapBlockProps> = ({
  selectedDriver,
  isCurrentSessionAllTimePB: isPB,
  allTimeCategoryTrackPB,
  session,
  sessionWins,
}) => {
  const [searchParams] = useSearchParams();
  const bestLapNumber =
    selectedDriver.bestLapNumber ||
    (selectedDriver.bestLapTime
      ? selectedDriver.laps?.find(
          (l) => l.lapTime && Math.abs(l.lapTime - selectedDriver.bestLapTime!) < 0.001
        )?.lapNumber
      : undefined) ||
    (selectedDriver.laps && selectedDriver.laps.length > 0 ? selectedDriver.laps[0].lapNumber : 1);

  const hasReplay = Boolean(session.matchingReplayFile);

  const targetUrl = session.matchingReplayFile
    ? sessionTelemetryPath(searchParams, session, selectedDriver, bestLapNumber) ?? sessionLapComparePath(session, selectedDriver, bestLapNumber)
    : sessionLapComparePath(session, selectedDriver, bestLapNumber);

  const lapPb = sessionWins?.lapPb ?? null;
  const winResult = sessionWins?.result ?? null;
  const isVictory = Boolean(winResult && (winResult.kind === 'race_win' || winResult.kind === 'first_race_win' || winResult.kind === 'pole'));
  const isPole = winResult?.kind === 'pole';

  const lapLink = (
    <Link
      to={targetUrl}
      title={hasReplay ? `Open telemetry for Lap ${bestLapNumber}` : `Open Lap ${bestLapNumber} on the leaderboard`}
      className={`group inline-flex items-center gap-1 font-mono ${lapPb ? 'text-[28px]' : 'mt-0.5 text-3xl'} font-extrabold leading-tight cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lmu-accent ${
        isPB || lapPb ? 'text-lmu-personal-best' : 'text-white'
      }`}
    >
      {formatTime(selectedDriver.bestLapTime)}
      <ChevronRight
        className="w-5 h-5 text-lmu-muted group-hover:text-white transition-colors"
        aria-hidden="true"
      />
    </Link>
  );

  if (lapPb) {
    return (
      <PbCelebration
        lapTime={lapLink}
        gainSec={lapPb.gainSec}
        wasLapTime={formatTime(lapPb.previousBest)}
        winResult={isVictory ? winResult : null}
        lap={lapPb.lapNumber ?? bestLapNumber}
        timeClass="text-3xl leading-tight"
        badge={
          <PaceBadge
            category={selectedDriver.bestLapPaceCategory}
            percentage={selectedDriver.bestLapPacePercentage}
            wet={selectedDriver.bestLapWet}
            guest={session.guest}
            showPercentage={true}
            size="xs"
          />
        }
      />
    );
  }

  return (
    <div className={isPole ? 'grid grid-cols-[180px_1fr] gap-x-5 [&>.wins-panel]:row-span-3' : 'min-w-0'}>
      {isPole && winResult && <WinPanel result={winResult} narrow />}
      <p className={`text-[10px] uppercase tracking-wider font-semibold ${isPB ? 'text-lmu-personal-best' : 'text-lmu-muted'}`}>
        {isPB ? 'Personal best' : 'Best lap'}
        {bestLapNumber ? ` · L${bestLapNumber}` : ''}
      </p>
      {lapLink}
      <div className="mt-1.5 flex items-center gap-2 flex-wrap">
        <PaceBadge
          category={selectedDriver.bestLapPaceCategory}
          percentage={selectedDriver.bestLapPacePercentage}
          wet={selectedDriver.bestLapWet}
          guest={session.guest}
          showPercentage={true}
          size="xs"
        />
        {!isPB && allTimeCategoryTrackPB && (
          <span className="text-[11px] text-lmu-muted" title="Your personal best on this layout in this class">
            PB <span className="font-mono text-lmu-personal-best">{formatTime(allTimeCategoryTrackPB)}</span>
          </span>
        )}
      </div>
    </div>
  );
};
