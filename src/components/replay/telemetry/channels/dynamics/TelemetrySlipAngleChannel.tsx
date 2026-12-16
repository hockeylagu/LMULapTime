import React, { useMemo } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { TELEMETRY_COLORS } from '../../../../../utils/themeColors.js';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';
import { BaselineValue, cursorPlacement } from '../ChannelCursor.js';

export interface TelemetrySlipAngleChannelProps {
  slipAnglePath: string;
  baselineSlipAnglePath?: string;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetrySlipAngleChannel: React.FC<TelemetrySlipAngleChannelProps> = React.memo(({
  slipAnglePath,
  baselineSlipAnglePath,
  currentPoint,
  currentComparison,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <svg viewBox="0 8 1000 84" preserveAspectRatio="none" className="w-full h-full">
      {/* Zero centerline */}
      <line x1="0" y1="50" x2="1000" y2="50" stroke={TELEMETRY_COLORS.slipAngle} strokeWidth="0.8" strokeDasharray="3 3" opacity="0.35" />
      {baselineSlipAnglePath && (
        <path
          d={baselineSlipAnglePath}
          fill="none"
          stroke={TELEMETRY_COLORS.baseline}
          strokeWidth="1.2"
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
          opacity="0.85"
        />
      )}
      {slipAnglePath && (
        <path
          d={slipAnglePath}
          fill="none"
          stroke={TELEMETRY_COLORS.slipAngle}
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  ), [slipAnglePath, baselineSlipAnglePath]);

  const slipAngle = currentPoint?.slipAngleDeg;
  const hasSlipAngle = slipAngle !== undefined || Boolean(slipAnglePath);
  const baseSlipAngle = currentComparison?.baseline.slipAngleDeg;

  return (
    <div className="relative flex-1 basis-0 min-h-[64px] border-b border-lmu-border/40 group bg-lmu-slip-angle-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 pointer-events-none">
        <ChannelTitle className="text-lmu-slip-angle">
          <Compass className="w-3 h-3" />
          BODY SLIP ANGLE (BETA)
        </ChannelTitle>
        {!currentPoint?.liveDynamics?.slipAngle && (
          <span className="px-1 py-px rounded bg-lmu-computed-strong/20 text-lmu-computed-soft font-bold text-[10px] tracking-wider flex items-center gap-0.5">
            <Sparkles className="w-2.5 h-2.5" /> COMPUTED
          </span>
        )}
        {!(hasSlipAngle) && (<span className="text-[10px] font-mono text-lmu-muted italic">
            Awaiting telemetry
          </span>)}
      </div>

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: '+12° Nose Right', borderClassName: 'border-b border-lmu-slip-angle/30', labelClassName: 'text-[10px] text-lmu-slip-angle font-mono' },
        { label: '0° In-Line', borderClassName: 'border-b border-lmu-slip-angle/50', labelClassName: 'text-[10px] text-lmu-slip-angle-soft font-mono' },
        { label: '-12° Nose Left', borderClassName: 'border-b border-lmu-slip-angle/30', labelClassName: 'text-[10px] text-lmu-slip-angle font-mono' },
      ]} />

      {isCursorInView && hasSlipAngle && (
        <div {...cursorPlacement(cursorPct)}>
          <span className="px-2 py-0.5 rounded-md bg-lmu-badge border border-lmu-slip-angle/80 font-mono font-bold text-[11px] text-lmu-slip-angle-soft shadow-marker-lift whitespace-nowrap">
            {slipAngle !== undefined ? `${slipAngle > 0 ? `+${slipAngle.toFixed(2)}` : slipAngle.toFixed(2)}°` : '0.00°'}
          </span>
          {baseSlipAngle !== undefined && (
            <BaselineValue>{baseSlipAngle.toFixed(2)}°</BaselineValue>
          )}
        </div>
      )}
    </div>
  );
});
