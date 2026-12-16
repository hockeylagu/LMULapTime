import React, { useMemo } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardRecentPacePoint } from '../../../shared/types/dashboard.js';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import {
  CHART_HOVER_CURSOR,
  CHART_TOOLTIP_SURFACE,
  CHART_TOOLTIP_WRAPPER_STYLE,
  LMU_COLORS,
} from '../../utils/themeColors.js';
import { PaceBadge } from '../common/PaceBadge.js';

export interface DashboardPaceSparklineProps {
  points: DashboardRecentPacePoint[];
  paceDelta: number | null;
  paceTrendDirection: 'improving' | 'declining' | 'steady' | 'none';
  onSelectSession?: (sessionId: string) => void;
  className?: string;
}

/** Smallest pace span the chart shows, so a few tenths of noise never fill its whole height. */
const MIN_RANGE = 1.5;

/** Pace-% domain of the chart: the sessions' own span, never narrower than MIN_RANGE. */
export const paceDomain = (values: number[]): { lo: number; hi: number } => {
  const lo = Math.min(...values);
  const maxVal = Math.max(...values);
  if (maxVal - lo >= MIN_RANGE) return { lo, hi: maxVal };
  const mid = (lo + maxVal) / 2;
  return { lo: mid - MIN_RANGE / 2, hi: mid + MIN_RANGE / 2 };
};

const TREND_STYLES = {
  improving: 'bg-lmu-gain-deep/60 text-lmu-gain border-lmu-gain-strong/30',
  declining: 'bg-lmu-raised/60 text-lmu-text-soft border-lmu-rule',
  steady: 'bg-lmu-raised/60 text-lmu-text-soft border-lmu-rule',
  none: '',
} as const;

interface SparklinePoint extends DashboardRecentPacePoint {
  index: number;
}

export interface RecentFormTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: SparklinePoint }[];
  clickable?: boolean;
}

export const RecentFormTooltip: React.FC<RecentFormTooltipProps> = ({ active, payload, clickable = false }) => {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className={`${CHART_TOOLTIP_SURFACE} p-3 space-y-1.5 min-w-[200px]`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-lmu-text text-sm truncate max-w-[160px]" title={point.trackVenue}>
          {getCircuitSpecification(point.trackVenue, point.trackCourse).shortName}
        </span>
        {point.paceCategory ? (
          <PaceBadge category={point.paceCategory} percentage={point.pacePercentage} showPercentage />
        ) : (
          <span className="font-mono font-bold text-lmu-text tabular-nums">{point.pacePercentage.toFixed(1)}%</span>
        )}
      </div>
      <div className="space-y-0.5">
        <p className="text-lmu-text-soft font-medium truncate max-w-[220px]" title={point.carType}>
          {point.carType}
        </p>
        <p className="text-[11px] text-lmu-muted font-mono">{point.timeString}</p>
      </div>
      {point.bestLapTime !== null && (
        <div className="border-t border-lmu-border/60 pt-1.5 flex items-center justify-between gap-3 font-mono">
          <span className="text-[10px] font-sans uppercase tracking-wider text-lmu-muted">Best Lap</span>
          <span className="font-bold text-lmu-text tabular-nums">{formatTime(point.bestLapTime)}</span>
        </div>
      )}
      {clickable && (
        <p className="text-[11px] text-lmu-muted pt-1 border-t border-lmu-border/40">
          Click to open session.
        </p>
      )}
    </div>
  );
};

interface SparklineDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  lastIndex: number;
}

const SparklineDot: React.FC<SparklineDotProps> = ({ cx, cy, index, lastIndex }) => {
  if (cx === undefined || cy === undefined) return null;
  const isLatest = index === lastIndex;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={isLatest ? 4.5 : 3.5}
      fill={isLatest ? 'currentColor' : LMU_COLORS.surface}
      stroke="currentColor"
      strokeWidth={isLatest ? 2 : 1.5}
    />
  );
};

export const DashboardPaceSparkline: React.FC<DashboardPaceSparklineProps> = ({
  points,
  paceDelta,
  paceTrendDirection,
  onSelectSession,
  className = '',
}) => {
  const chartData = useMemo<SparklinePoint[]>(
    () => points.map((point, index) => ({ ...point, index })),
    [points],
  );
  const domain = useMemo(
    () => (points.length >= 2 ? paceDomain(points.map(p => p.pacePercentage)) : null),
    [points],
  );

  if (points.length < 2 || !domain) {
    return (
      <div className={`flex items-center text-xs text-lmu-muted italic py-2 ${className}`}>
        Complete more timed sessions to track pace progression.
      </div>
    );
  }

  const trend = TREND_STYLES[paceTrendDirection];
  const latest = points[points.length - 1];
  const lastIndex = points.length - 1;

  return (
    <div className={`flex flex-col gap-2 ${className}`} data-testid="dashboard-pace-sparkline">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col">
          <span className="flex items-baseline gap-1.5">
            <span className="text-[28px] leading-8 font-mono font-extrabold text-lmu-text tabular-nums">
              {latest.pacePercentage.toFixed(1)}%
            </span>
            <span className="text-xs text-lmu-muted">of benchmark</span>
          </span>
        </div>
        {paceTrendDirection !== 'none' && (
          <span className={`mb-1 font-mono font-bold px-1.5 py-0.5 rounded text-[11px] border ${trend}`}>
            {/* paceDelta is the drop in benchmark %, so positive is faster. */}
            {paceTrendDirection === 'improving' && paceDelta !== null && `${paceDelta.toFixed(2)}% faster ↗`}
            {paceTrendDirection === 'declining' && paceDelta !== null && `${Math.abs(paceDelta).toFixed(2)}% slower ↘`}
            {paceTrendDirection === 'steady' && 'Steady Pace →'}
          </span>
        )}
      </div>

      {/* The trace is pace history; its color does not grade the driver's overall pace. */}
      <div
        className={`relative w-full h-[96px] bg-lmu-deep/60 rounded-md border border-lmu-border/80 text-lmu-info ${
          onSelectSession ? 'cursor-pointer' : ''
        }`}
      >
        <ResponsiveContainer width="100%" height="100%" minHeight={96}>
          <AreaChart
            data={chartData}
            margin={{ top: 10, right: 12, left: 12, bottom: 10 }}
            onClick={state => {
              if (!onSelectSession) return;
              const index = Number(state?.activeTooltipIndex ?? NaN);
              const point = Number.isInteger(index) ? chartData[index] : undefined;
              if (point?.id) onSelectSession(point.id);
            }}
          >
            <XAxis dataKey="index" hide />
            {/* Pace %: lower is faster (100% is the alien benchmark), so reversed places faster sessions higher. */}
            <YAxis hide reversed domain={[domain.lo, domain.hi]} />
            <Tooltip
              isAnimationActive={false}
              cursor={CHART_HOVER_CURSOR}
              wrapperStyle={CHART_TOOLTIP_WRAPPER_STYLE}
              content={<RecentFormTooltip clickable={Boolean(onSelectSession)} />}
            />
            <Area
              type="linear"
              dataKey="pacePercentage"
              stroke="currentColor"
              strokeWidth={2}
              fill="currentColor"
              fillOpacity={0.05}
              isAnimationActive={false}
              dot={<SparklineDot lastIndex={lastIndex} />}
              activeDot={{ r: 5.5, fill: 'currentColor', stroke: LMU_COLORS.card, strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
