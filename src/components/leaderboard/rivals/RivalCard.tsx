import React from 'react';
import { Link, useSearchParams } from 'react-router';
import { Activity, ArrowLeftRight, Ghost, Target } from 'lucide-react';
import type { LeaderboardEntry } from '../../../../shared/types/leaderboard.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { boardLapTelemetryRef } from '../board/leaderboardLaps.js';
import { buildTelemetryComparePath } from '../../../utils/telemetryCompareLink.js';
import type { RivalState } from './useRival.js';
import { RivalInsights } from './RivalInsights.js';
import { RivalLadder } from './RivalLadder.js';
import { SectorGapSummary } from '../debrief/SectorGapSummary.js';
import { LoadError } from '../../common/LoadError.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { CarLogo } from '../../vehicle/CarLogo.js';
import { CarPageLink } from '../../vehicle/CarPageLink.js';
import { linkClickHandler } from '../../../utils/linkClick.js';

export interface RivalCardProps {
  rival: RivalState;
  player: LeaderboardEntry | null;
  /** The rival driver's line on the board; null for a ghost. */
  rivalEntry: LeaderboardEntry | null;
  /** The board's class, which names the rival's car page. */
  carClass: string | null;
  /** Puts the player's best and the rival's in the comparison below, and works out where the time is. */
  onCompare?: (entry: LeaderboardEntry) => void;
  /** Opens the telemetry of the two laps. */
  onTelemetry?: (entry: LeaderboardEntry) => void;
}

const action = 'px-2.5 py-1 rounded-lg border border-lmu-border text-xs font-bold text-lmu-muted hover:text-lmu-text hover:border-lmu-accent/50 transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:text-lmu-faint disabled:hover:text-lmu-faint disabled:hover:border-lmu-border disabled:cursor-not-allowed';

/**
 * The next small step: a rival about 0.3 s ahead (or a ghost time), the time still to find, how
 * much of it is closed and the sectors it is in. The corners it is in are the comparison's job.
 */
export const RivalCard: React.FC<RivalCardProps> = ({ rival, player, rivalEntry, carClass, onCompare, onTelemetry }) => {
  const { status, error } = rival;
  const [searchParams] = useSearchParams();
  if (error) return <LoadError message={error} onRetry={rival.retry} />;
  if (!status?.rival || !player || status.gap === null) return null;

  const { rival: target, gap, progress } = status;
  const percent = (gap / target.targetTime) * 100;
  const telemetryReady = Boolean(rivalEntry?.bestLap.telemetryAvailable && player.bestLap.telemetryAvailable);
  const closed = progress !== null ? Math.round(progress * 100) : null;
  const telemetryPath = (() => {
    if (!telemetryReady || !player || !rivalEntry) return null;
    const yours = boardLapTelemetryRef(player);
    const theirs = boardLapTelemetryRef(rivalEntry);
    return yours && theirs ? buildTelemetryComparePath(searchParams, yours, theirs) : null;
  })();

  return (
    <section aria-label="Your rival" className="bg-lmu-card border border-lmu-warn-strong/30 p-6 rounded-2xl space-y-4">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-lmu-warn-soft flex items-center gap-1.5">
            {target.kind === 'ghost' ? <Ghost className="w-3.5 h-3.5" /> : <Target className="w-3.5 h-3.5" />}
            {target.kind === 'ghost' ? 'Ghost target' : target.pinned ? 'Your chosen rival' : 'Your rival'}
          </div>
          {target.kind === 'driver' && rivalEntry ? (
            <h3 className="text-xl font-extrabold text-lmu-text truncate" title={rivalEntry.driverName}>
              <span className="font-mono text-lmu-muted mr-2">P{rivalEntry.rank}</span>
              {rivalEntry.driverName}
            </h3>
          ) : (
            <h3 className="text-xl font-extrabold text-lmu-text">Your best, 0.2 s faster</h3>
          )}
          <div className="text-xs text-lmu-muted flex items-center gap-1.5 mt-0.5">
            {target.kind === 'ghost' ? (
              <span>Nobody within 0.6 s ahead: beat this time and the next driver comes into reach.</span>
            ) : (
              <>
                <CarPageLink carType={rivalEntry?.bestLap.carType} carClass={carClass}>
                  <CarLogo carType={rivalEntry?.bestLap.carType} size="xs" decorative />
                  <span>{rivalEntry?.bestLap.carType ?? ''}</span>
                </CarPageLink>
                <span>· {formatTime(target.targetTime)}</span>
              </>
            )}
          </div>
        </div>
        <div className="text-left md:text-right shrink-0">
          <div className="text-3xl font-extrabold font-mono text-lmu-warn-soft leading-none">
            {gap > 0 ? gap.toFixed(3) : 'Beaten'}
            {gap > 0 && <span className="text-sm text-lmu-muted ml-1">s</span>}
          </div>
          <div className="text-xs text-lmu-muted mt-1">
            {gap > 0 ? `to find · ${percent.toFixed(2)}% · you ${formatTime(player.bestLap.lapTime)}` : 'a new rival is on the way'}
          </div>
        </div>
      </div>

      {closed !== null && (
        <div>
          <div className="h-2 rounded-full bg-lmu-bg border border-lmu-border overflow-hidden" role="progressbar"
            aria-label="Gap closed since this rival was set" aria-valuemin={0} aria-valuemax={100} aria-valuenow={closed}>
            <div className="h-full bg-lmu-warn" style={{ width: `${Math.max(2, closed)}%` }} />
          </div>
          <div className="flex justify-between text-[10px] text-lmu-muted mt-1 font-mono">
            <span>you {formatTime(target.startTime)} when set</span>
            <span>{closed > 0 ? `${closed}% closed` : 'not closed yet'}</span>
            <span>target {formatTime(target.targetTime)}</span>
          </div>
        </div>
      )}

      <SectorGapSummary
        gap={gap}
        theoreticalBest={player.theoreticalBest}
        theoreticalGap={status.theoreticalGap}
        yours={player.bestLap}
        theirs={rivalEntry?.bestLap ?? null}
        theirLabel="your rival"
        showSectors
        aside={status.trend.length >= 2 ? <RivalInsights status={status} /> : undefined}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {rivalEntry && onCompare && (
            <button type="button" className={`${action} ${FOCUS_RING}`} onClick={() => onCompare(rivalEntry)}
              title="Your best lap and your rival's side by side in Compare laps, with where the time is">
              <ArrowLeftRight className="w-3.5 h-3.5" /> Analyse in Compare laps
            </button>
          )}
          {rivalEntry && onTelemetry && (
            telemetryPath ? (
              <Link
                to={telemetryPath}
                className={`${action} ${FOCUS_RING}`}
                onClick={linkClickHandler(() => onTelemetry(rivalEntry))}
                title="Speed, pedals, delta and line of the two laps, overlaid"
              >
                <Activity className="w-3.5 h-3.5" /> Compare Telemetry
              </Link>
            ) : (
              <button type="button" className={`${action} ${FOCUS_RING}`} disabled={!telemetryReady} onClick={() => onTelemetry(rivalEntry)}
                title={telemetryReady ? 'Speed, pedals, delta and line of the two laps, overlaid' : 'Telemetry needs the replay of both laps'}>
                <Activity className="w-3.5 h-3.5" /> Compare Telemetry
              </button>
            )
          )}
        </div>
        <RivalLadder beaten={status.beaten} nextUp={status.nextUp} onPin={rival.pin} pending={rival.pending} />
      </div>
      {rival.actionError && <p role="alert" className="text-xs text-lmu-loss-soft">{rival.actionError}</p>}
    </section>
  );
};
