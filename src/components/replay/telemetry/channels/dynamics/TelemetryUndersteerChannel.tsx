import React, { useMemo } from 'react';
import { Scale, Sparkles } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { TELEMETRY_COLORS } from '../../../../../utils/themeColors.js';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';
import { cursorPlacement } from '../ChannelCursor.js';

export interface TelemetryUndersteerChannelProps {
  understeerPath: string;
  baselineUndersteerPath?: string;
  /** The lap's balance filled by sign (understeer above the centre, oversteer below), as the 3D curtain colours it. */
  understeerArea?: string;
  oversteerArea?: string;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

const formatBalance = (deg: number | undefined): { text: string; colorClass: string } => {
  if (deg === undefined || Math.abs(deg) < 0.2) {
    return { text: '0.00° Neutral', colorClass: 'text-lmu-balance-soft' };
  }
  if (deg > 0) {
    return { text: `+${deg.toFixed(2)}° Understeer (Push)`, colorClass: 'text-lmu-info' };
  }
  return { text: `${deg.toFixed(2)}° Oversteer (Loose)`, colorClass: 'text-lmu-warn' };
};

export const TelemetryUndersteerChannel: React.FC<TelemetryUndersteerChannelProps> = React.memo(({
  understeerPath,
  baselineUndersteerPath,
  understeerArea,
  oversteerArea,
  currentPoint,
  currentComparison,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <svg viewBox="0 8 1000 84" preserveAspectRatio="none" className="w-full h-full">
      {understeerArea && <path d={understeerArea} fill={TELEMETRY_COLORS.understeer} fillOpacity={0.3} />}
      {oversteerArea && <path d={oversteerArea} fill={TELEMETRY_COLORS.oversteer} fillOpacity={0.3} />}
      {/* Neutral zero centerline */}
      <line x1="0" y1="50" x2="1000" y2="50" stroke={TELEMETRY_COLORS.understeer} strokeWidth="0.8" strokeDasharray="3 3" opacity="0.35" />
      {baselineUndersteerPath && (
        <path
          d={baselineUndersteerPath}
          fill="none"
          stroke={TELEMETRY_COLORS.understeer}
          strokeWidth="1.2"
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
          opacity="0.85"
        />
      )}
      {understeerPath && (
        <path
          d={understeerPath}
          fill="none"
          stroke={TELEMETRY_COLORS.understeer}
          strokeWidth="1.3"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  ), [understeerPath, baselineUndersteerPath, understeerArea, oversteerArea]);

  const balance = currentPoint?.understeerDeg;
  const hasBalance = balance !== undefined || Boolean(understeerPath);
  const baseBalance = currentComparison?.baseline.understeerDeg;

  const currentFormatted = formatBalance(balance);

  return (
    <div className="relative flex-1 basis-0 min-h-[64px] border-b border-lmu-border/40 group bg-lmu-balance-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 pointer-events-none">
        <ChannelTitle className="text-lmu-balance-soft">
          <Scale className="w-3 h-3" />
          HANDLING BALANCE
        </ChannelTitle>
        <span className="px-1 py-px rounded bg-lmu-computed-strong/20 text-lmu-computed-soft font-bold text-[10px] tracking-wider flex items-center gap-0.5">
          <Sparkles className="w-2.5 h-2.5" /> COMPUTED
        </span>
        {!(hasBalance) && (<span className="text-[10px] font-mono text-lmu-muted italic">
            Awaiting telemetry
          </span>)}
      </div>

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: '+8° Understeer (Front Push)', borderClassName: 'border-b border-lmu-info/30', labelClassName: 'text-[10px] text-lmu-info font-mono' },
        { label: '0° Neutral Balance', borderClassName: 'border-b border-lmu-balance/50', labelClassName: 'text-[10px] text-lmu-balance-soft font-mono' },
        { label: '-8° Oversteer (Rear Loose)', borderClassName: 'border-b border-lmu-warn/30', labelClassName: 'text-[10px] text-lmu-warn font-mono' },
      ]} />

      {isCursorInView && hasBalance && (
        <div {...cursorPlacement(cursorPct)}>
          <span className={`px-2 py-0.5 rounded-md bg-lmu-badge border border-lmu-balance/80 font-mono font-bold text-[11px] shadow-marker-lift whitespace-nowrap ${currentFormatted.colorClass}`}>
            {currentFormatted.text}
          </span>
          {baseBalance !== undefined && (
            <span className="px-1.5 py-0.5 rounded-md bg-lmu-badge border border-lmu-info-strong/80 font-mono font-bold text-[10px] text-lmu-info-soft shadow-marker-lift whitespace-nowrap">
              B: {baseBalance > 0 ? `+${baseBalance.toFixed(2)}°` : `${baseBalance.toFixed(2)}°`}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
