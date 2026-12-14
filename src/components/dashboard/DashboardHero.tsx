import React from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { DashboardPaceSparkline } from './DashboardPaceSparkline.js';
import { TrackCircuitLayout } from '../track-detail/TrackCircuitLayout.js';
import type { TrackBoundaryGeometry } from '../../../shared/types/trackGeometry.js';
import { PaceBadge } from '../common/PaceBadge.js';
import { CarIdentity } from '../vehicle/CarIdentity.js';
import { ReplayLaunchButton } from '../common/replay/ReplayLaunchButton.js';
import { SessionReplayButton } from '../common/replay/SessionReplayButton.js';
import { VEHICLE_CLASS_OPTIONS } from '../../../shared/domain/vehicleMapping.js';
import { getSessionTypeStyle } from '../common/sessionTypeStyles.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { linkClickHandler } from '../../utils/linkClick.js';
import type { DashboardTrends } from '../../../shared/types/dashboard.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { DashboardHighlights } from '../common/wins/SessionHighlights.js';
import { NotableFinish, PbCelebration, WinPanel } from '../common/wins/WinPanels.js';

export interface DashboardHeroProps {
  trends?: DashboardTrends;
  onSelectSession: (id: string) => void;
  onOpenReplay?: (id: string, targetLap?: number) => void;
  trackGeometry?: TrackBoundaryGeometry | null;
  className?: string;
}

export const DashboardHero: React.FC<DashboardHeroProps> = ({
  trends,
  onSelectSession,
  onOpenReplay,
  trackGeometry,
  className = '',
}) => {
  if (!trends) return null;
  const {
    hasData,
    driverName,
    latestOuting,
    todayActivity,
    recentPaceTrend,
    paceDelta,
    paceTrendDirection,
    paceTrendClass,
    recentCleanRate,
    recentConsistency,
    recentNetPositions,
  } = trends;

  if (!hasData || !latestOuting) {
    return null;
  }

  const wins = latestOuting.sessionWins ?? null;
  const winResult = wins?.result ?? null;
  const isVictory = Boolean(winResult && (winResult.kind === 'race_win' || winResult.kind === 'first_race_win' || winResult.kind === 'pole'));
  const isNotableFinish = Boolean(winResult && (winResult.kind === 'podium' || winResult.kind === 'top5'));
  const lapPb = wins?.lapPb ?? null;
  const combinedVictoryPb = Boolean(isVictory && lapPb);


  return (
    <div
      data-testid="dashboard-hero-command-center"
      className={`relative rounded-2xl bg-lmu-card border border-lmu-border p-5 ${className}`}
    >
      {/* Greeting, and the last day driven on the same line */}
      <div className="flex items-baseline justify-between gap-6 pb-4 mb-4 border-b border-lmu-border">
        <h2 className="text-lg font-semibold text-lmu-muted tracking-tight">
          Welcome back, <span className="font-extrabold text-white">{driverName}</span>
        </h2>
        {todayActivity && (
          <p className="text-xs text-lmu-muted shrink-0">
            Last on track <span className="font-mono text-lmu-text-soft">{todayActivity.sessionDay}</span>
            {' · '}
            <span className="font-mono font-bold text-white">{todayActivity.sessionsCount}</span>{' '}
            {todayActivity.sessionsCount === 1 ? 'session' : 'sessions'}
            {' · '}
            <span className="font-mono font-bold text-white">{todayActivity.lapsCount}</span>{' '}
            {todayActivity.lapsCount === 1 ? 'lap' : 'laps'}
            {' · '}
            <span className="font-mono font-bold text-white">{todayActivity.distanceKm}</span> km
          </p>
        )}
      </div>

      {/* Grid: latest session + recent form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-lmu-border">
        {/* Left column: latest session (7 cols) */}
        <div className="lg:col-span-7 flex flex-col justify-between lg:pr-6">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-mono font-bold tracking-wider uppercase text-lmu-text-soft">Latest session</span>
              <span className="text-[11px] font-mono text-lmu-muted">{latestOuting.timeString}</span>
            </div>

            <div className="flex items-start justify-between gap-3 mt-1">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <TrackCircuitLayout
                  trackName={latestOuting.trackVenue || latestOuting.trackName}
                  trackCourse={latestOuting.trackCourse}
                  trackGeometry={trackGeometry}
                  size="session"
                  onClick={() => onSelectSession(latestOuting.id)}
                  className="shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/session/${encodeURIComponent(latestOuting.id)}`}
                      onClick={linkClickHandler(() => onSelectSession(latestOuting.id))}
                      className="text-xl font-bold text-white tracking-tight truncate hover:text-lmu-accent-text transition-colors"
                      title={`View ${latestOuting.trackName} session`}
                    >
                      {latestOuting.trackVenue ? getCircuitSpecification(latestOuting.trackVenue, latestOuting.trackCourse).shortName : latestOuting.trackName}
                    </Link>
                    <span
                      data-testid="hero-session-type-badge"
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold shrink-0 ${
                        getSessionTypeStyle(latestOuting.sessionType)?.chip ?? 'bg-lmu-raised text-lmu-text-soft border-lmu-rule'
                      }`}
                    >
                      {latestOuting.sessionType}
                    </span>
                  </div>
                  <CarIdentity carType={latestOuting.carType} carClass={latestOuting.carClass} className="text-sm text-lmu-muted mt-1.5" linked />
                </div>
              </div>
              {wins && <DashboardHighlights highlights={wins.highlights} truePacePb={wins.truePacePb} />}
            </div>

            {/* The best lap is the figure; finish, pace and laps support it */}
            <div className={`wins-figures flex flex-wrap gap-8 mt-4 border-t border-lmu-border/60 font-mono ${lapPb || isVictory || isNotableFinish ? 'items-start pt-5' : 'items-end pt-3'}`}>
              {lapPb ? (
                <div className="font-sans">
                  <PbCelebration
                    dashboard
                    winResult={combinedVictoryPb ? winResult : null}
                    lapTime={formatTime(lapPb.lapTime)}
                    gainSec={lapPb.gainSec}
                    wasLapTime={formatTime(lapPb.previousBest)}
                    timeClass="text-[28px] leading-8"
                  />
                </div>
              ) : (
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wider text-lmu-muted">Best Lap</span>
                  <span className="text-[28px] leading-8 font-extrabold text-white tabular-nums mt-0.5">
                    {formatTime(latestOuting.bestLapTime)}
                  </span>
                </div>
              )}

              {combinedVictoryPb ? null : isVictory && winResult ? (
                <div className="order-first font-sans" data-testid="hero-finish">
                  <WinPanel result={winResult} />
                </div>
              ) : isNotableFinish && winResult ? (
                <div className="font-sans" data-testid="hero-finish">
                  <NotableFinish result={winResult} showGridChange showPreviousBest={false} />
                </div>
              ) : wins?.qualifyingPosition ? (
                <div className="flex flex-col" data-testid="hero-finish">
                  <span className="text-[10px] uppercase tracking-wider text-lmu-muted">Qualifying</span>
                  <span className="mt-0.5 text-xl font-extrabold text-white">P{wins.qualifyingPosition}</span>
                </div>
              ) : latestOuting.sessionType === 'Race' && latestOuting.position && (
                <div className="flex flex-col" data-testid="hero-finish">
                  <span className="text-[10px] uppercase tracking-wider text-lmu-muted">Finish</span>
                  <span className="flex items-baseline gap-1.5 mt-0.5">
                    <span className={`text-xl font-extrabold ${latestOuting.position === 1 ? 'text-lmu-gold' : 'text-white'}`}>
                      P{latestOuting.position}
                    </span>
                    {latestOuting.positionGain !== null && latestOuting.positionGain !== undefined && latestOuting.positionGain !== 0 && (
                      <span
                        data-testid="hero-finish-gain"
                        className={`text-xs font-bold ${
                          latestOuting.positionGain > 0
                            ? 'text-lmu-gain'
                            : latestOuting.positionGain < 0
                            ? 'text-lmu-loss'
                            : 'text-lmu-muted'
                        }`}
                      >
                        {latestOuting.positionGain > 0 ? `+${latestOuting.positionGain}` : latestOuting.positionGain}
                      </span>
                    )}
                    {latestOuting.gridPosition && latestOuting.gridPosition !== latestOuting.position && (
                      <span className="text-xs text-lmu-muted">from P{latestOuting.gridPosition}</span>
                    )}
                  </span>
                </div>
              )}

              {(latestOuting.bestLapWet || (latestOuting.paceCategory && latestOuting.pacePercentage)) && (
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wider text-lmu-muted">Benchmark Pace</span>
                  <div className="h-7 flex items-center mt-0.5">
                    <PaceBadge category={latestOuting.paceCategory} percentage={latestOuting.pacePercentage} wet={latestOuting.bestLapWet} showPercentage />
                  </div>
                </div>
              )}

              <div className="flex flex-col ml-auto text-right">
                <span className="text-[10px] uppercase tracking-wider text-lmu-muted">Laps</span>
                <span className="text-xl font-extrabold text-lmu-text mt-0.5">{latestOuting.lapsCount}</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 mt-5">
            {latestOuting.hasReplay && onOpenReplay && Number.isInteger(latestOuting.driverOrdinal) && Number.isInteger(latestOuting.bestLapOrdinal) && (
              <ReplayLaunchButton
                sessionId={latestOuting.id}
                hasDuckDb={Boolean(latestOuting.hasDuckDbTelemetry)}
                to={`/telemetry?sessionId=${encodeURIComponent(latestOuting.id)}&driverOrdinal=${latestOuting.driverOrdinal}&lapOrdinal=${latestOuting.bestLapOrdinal}&view=2d`}
                onClick={() => onOpenReplay(latestOuting.id, latestOuting.bestLapNumber ?? undefined)}
                data-testid="hero-launch-replay-btn"
                title={latestOuting.bestLapNumber ? `Open telemetry for Best Lap (Lap ${latestOuting.bestLapNumber})` : 'Open telemetry'}
              />
            )}
            {latestOuting.hasReplay && (
              <SessionReplayButton
                sessionId={latestOuting.id}
                to={Number.isInteger(latestOuting.driverOrdinal) && Number.isInteger(latestOuting.bestLapOrdinal)
                  ? `/telemetry?sessionId=${encodeURIComponent(latestOuting.id)}&driverOrdinal=${latestOuting.driverOrdinal}&lapOrdinal=${latestOuting.bestLapOrdinal}&view=2d&mode=race`
                  : `/telemetry?sessionId=${encodeURIComponent(latestOuting.id)}&mode=race&view=2d`}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-lmu-card hover:bg-lmu-raised text-lmu-text-soft hover:text-white border border-lmu-border hover:border-lmu-rule font-semibold text-xs transition-colors cursor-pointer"
                data-testid="hero-session-replay-btn"
              />
            )}
            <Link
              to={`/session/${encodeURIComponent(latestOuting.id)}`}
              onClick={linkClickHandler(() => onSelectSession(latestOuting.id))}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-lmu-raised hover:bg-lmu-rule text-lmu-text border border-lmu-rule font-medium text-xs transition-colors cursor-pointer ${FOCUS_RING}`}
              data-testid="hero-inspect-session-btn"
            >
              Session Details
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Right column: recent form (5 cols) */}
        <div className="lg:col-span-5 flex flex-col justify-between lg:pl-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-mono font-bold tracking-wider uppercase text-lmu-text-soft">Recent form</span>
              <span className="text-[11px] font-mono text-lmu-muted">
                Last {recentPaceTrend.length} {recentPaceTrend.length === 1 ? 'session' : 'sessions'}{paceTrendClass ? ` · ${VEHICLE_CLASS_OPTIONS.find(o => o.id === paceTrendClass)?.label ?? paceTrendClass}` : ''}
              </span>
            </div>

            <DashboardPaceSparkline
              points={recentPaceTrend}
              paceDelta={paceDelta}
              paceTrendDirection={paceTrendDirection}
              onSelectSession={onSelectSession}
              className="my-1"
            />
          </div>

          {/* Quick Momentum Metrics */}
          <div className="grid grid-cols-3 gap-4 mt-4 pt-3 border-t border-lmu-border/60 font-mono text-xs">
            <div>
              <div className="text-[10px] text-lmu-muted uppercase tracking-wider">Clean Lap Rate</div>
              <div className="text-white font-bold mt-0.5">
                {recentCleanRate !== null ? `${recentCleanRate}%` : 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-lmu-muted uppercase tracking-wider">Lap Consistency</div>
              <div className="text-white font-bold mt-0.5">
                {recentConsistency !== null ? `${recentConsistency}%` : 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-lmu-muted uppercase tracking-wider">Race Net Positions</div>
              <div
                className={`font-bold mt-0.5 ${
                  recentNetPositions > 0
                    ? 'text-lmu-gain'
                    : recentNetPositions < 0
                    ? 'text-lmu-loss'
                    : 'text-lmu-text-soft'
                }`}
              >
                {recentNetPositions > 0 ? `+${recentNetPositions}` : recentNetPositions}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
