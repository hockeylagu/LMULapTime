import React from 'react';

import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { PaceBadge } from '../../common/PaceBadge.js';
import { PaceCategory } from '../../../../shared/types/index.js';
import { READOUT_LABEL } from '../../common/labelStyles.js';

/** Your best lap in scope and its rating. */
export interface YourBest {
  timeStr: string;
  paceCat?: PaceCategory | null;
  pacePct?: number | null;
}

/** Your best time in each sector, from any clean lap in scope, and their theoretical best (the three added up). */
export interface BestSectorTimes {
  s1: number | null;
  s2: number | null;
  s3: number | null;
  theoretical: number | null;
}

export interface ImprovementStatsBannerProps {
  trackDataCount: number;
  selectedCarModel: string;
  selectedCarClass: string;
  yourBest?: YourBest;
  bestSectors?: BestSectorTimes | null;
  bestLapTimeInTrack: number | null;
  totalImprovement: number | null;
  firstValidSessionBestLap: number | null;
  sessionsWithValidLapsCount: number;
  top3Improvement: number | null;
  bestTop3: number | null;
  latestTheoreticalGap: number | null;
  qualifyingAveragePosition?: number | null;
  finishAveragePosition?: number | null;
}

/** A value the sessions do not give, the same on every tile (a class with no session here shows the row of them). */
const EMPTY = '—';

const SECTORS = [
  { key: 's1', label: 'S1' },
  { key: 's2', label: 'S2' },
  { key: 's3', label: 'S3' },
] as const;

function formatAveragePosition(position: number | null | undefined): string {
  if (position === null || position === undefined) return EMPTY;
  return `P${Number.isInteger(position) ? position : position.toFixed(1)}`;
}

/**
 * A sector time for the narrow 3-column tile: `37.320` under a minute, or hundredths (`1:33.15`)
 * at a minute or longer (e.g. Le Mans S2/S3) so adjacent columns do not collide.
 */
function formatBannerSector(seconds: number | null | undefined): string {
  if (seconds == null || !(seconds > 0)) return EMPTY;
  if (Math.round(seconds * 1000) < 60000) return seconds.toFixed(3);
  const cs = Math.round(seconds * 100);
  const mins = Math.floor(cs / 6000);
  const secs = ((cs % 6000) / 100).toFixed(2).padStart(5, '0');
  return `${mins}:${secs}`;
}

export const ImprovementStatsBanner: React.FC<ImprovementStatsBannerProps> = ({
  trackDataCount,
  selectedCarModel,
  selectedCarClass,
  yourBest,
  bestSectors,
  bestLapTimeInTrack,
  totalImprovement,
  firstValidSessionBestLap,
  sessionsWithValidLapsCount,
  top3Improvement,
  bestTop3,
  latestTheoreticalGap,
  qualifyingAveragePosition,
  finishAveragePosition,
}) => {
  const bestText = yourBest?.timeStr && yourBest.timeStr !== EMPTY ? yourBest.timeStr : bestLapTimeInTrack ? formatTime(bestLapTimeInTrack) : EMPTY;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
      <div className="bg-lmu-card border border-lmu-border p-4 rounded-xl flex items-center justify-between">
        <div>
          <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Total Sessions</p>
          <p className="text-xl font-semibold text-lmu-text font-mono mt-0.5">{trackDataCount}</p>
          <p className="text-[11px] text-lmu-muted mt-0.5">
            {selectedCarModel !== 'All' ? selectedCarModel : (selectedCarClass === 'All' ? 'All Classes' : selectedCarClass)}
          </p>
        </div>
      </div>

      <div className="bg-lmu-card border border-lmu-border p-4 rounded-xl flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Positions</p>
          <div className="grid grid-cols-2 gap-3 mt-1">
            <div>
              <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Quali Avg Pos</p>
              <p className="text-xl font-semibold text-lmu-text font-mono">
                {formatAveragePosition(qualifyingAveragePosition)}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Finish Avg Pos</p>
              <p className="text-xl font-semibold text-lmu-text font-mono">
                {formatAveragePosition(finishAveragePosition)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-lmu-card border border-lmu-border p-4 rounded-xl flex items-center justify-between">
        <div>
          <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">
            Your Best ({selectedCarModel !== 'All' ? selectedCarModel : selectedCarClass === 'All' ? 'Overall' : selectedCarClass})
          </p>
          <div className="flex items-baseline gap-2 mt-0.5">
            {/* The gold marks a best; the dash stays in text ink. */}
            <p className={`text-xl font-semibold font-mono ${bestText === EMPTY ? 'text-lmu-text' : 'text-lmu-personal-best'}`}>
              {bestText}
            </p>
          </div>
          {yourBest?.paceCat && (
            <div className="mt-1">
              <PaceBadge
                category={yourBest.paceCat}
                percentage={yourBest.pacePct}
                showPercentage={true}
                size="xs"
              />
            </div>
          )}
        </div>
      </div>

      <div className="bg-lmu-card border border-lmu-border p-4 rounded-xl flex items-center justify-between">
        <div className="min-w-0 flex-1" title="Your best time in each sector, from any clean lap: not always from your best lap">
          <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Best Sectors</p>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {SECTORS.map(({ key, label }) => {
              const seconds = bestSectors?.[key];
              const isMinutePlus = seconds != null && seconds > 0 && Math.round(seconds * 1000) >= 60000;
              return (
                <div key={key} title={isMinutePlus ? formatTime(seconds) : undefined}>
                  <p className={READOUT_LABEL}>{label}</p>
                  <p className="text-base font-semibold text-lmu-text font-mono">{formatBannerSector(seconds)}</p>
                </div>
              );
            })}
          </div>
          {bestSectors?.theoretical ? (
            <p className="text-[11px] text-lmu-muted mt-0.5">
              Theoretical <span className="font-mono">{formatTime(bestSectors.theoretical)}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="bg-lmu-card border border-lmu-border p-4 rounded-xl flex items-center justify-between">
        <div>
          <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Overall Pace Improvement</p>
          <p
            className={`text-xl font-semibold mt-0.5 font-mono ${
              totalImprovement !== null && totalImprovement > 0 ? 'text-lmu-gain' : 'text-lmu-text'
            }`}
          >
            {totalImprovement !== null
              ? `${totalImprovement > 0 ? '-' : '+'}${Math.abs(totalImprovement).toFixed(3)}s`
              : sessionsWithValidLapsCount === 1
              ? '0.000s'
              : EMPTY}
          </p>
          <p className="text-[11px] text-lmu-muted mt-0.5">
            {sessionsWithValidLapsCount > 1 && totalImprovement !== null && totalImprovement > 0
              ? `Baseline ${formatTime(firstValidSessionBestLap)} → PB ${formatTime(bestLapTimeInTrack)}`
              : sessionsWithValidLapsCount === 1
              ? 'Initial baseline session recorded'
              : 'Session progression tracking'}
          </p>
        </div>
      </div>

      <div className="bg-lmu-card border border-lmu-border p-4 rounded-xl flex items-center justify-between">
        <div>
          <p className="text-[10px] text-lmu-muted uppercase tracking-wider font-semibold">Top 3 Lap True Pace</p>
          <p
            className={`text-xl font-semibold mt-0.5 font-mono ${
              top3Improvement !== null && top3Improvement > 0 ? 'text-lmu-gain' : 'text-lmu-text'
            }`}
          >
            {top3Improvement !== null
              ? `${top3Improvement > 0 ? '-' : '+'}${Math.abs(top3Improvement).toFixed(3)}s`
              : bestTop3
              ? formatTime(bestTop3)
              : EMPTY}
          </p>
          <p className="text-[11px] text-lmu-muted mt-0.5">
            {bestTop3
              ? `Best 3-Lap: ${formatTime(bestTop3)}${
                  latestTheoreticalGap !== null ? ` • Opt: +${latestTheoreticalGap.toFixed(3)}s` : ''
                }`
              : 'Multi-lap pace consistency'}
          </p>
        </div>
      </div>
    </div>
  );
};
