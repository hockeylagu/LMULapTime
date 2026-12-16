import React, { useMemo } from 'react';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { Gauge } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { CornerPaths } from '../../telemetryCornerChartPaths.js';
import { TelemetryWheelTrace, WheelCursor, wheelLegend } from '../TelemetryWheelTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';

export interface TelemetryWheelSpeedsChannelProps {
  wheelSpeedsPaths: CornerPaths;
  baselineWheelSpeedsPaths?: CornerPaths;
  maxWheelSpeed: number;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetryWheelSpeedsChannel: React.FC<TelemetryWheelSpeedsChannelProps> = React.memo(({
  wheelSpeedsPaths,
  baselineWheelSpeedsPaths,
  maxWheelSpeed,
  currentPoint,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <TelemetryWheelTrace paths={wheelSpeedsPaths} baselinePaths={baselineWheelSpeedsPaths} />
  ), [wheelSpeedsPaths, baselineWheelSpeedsPaths]);

  const ws = currentPoint?.wheelSpeeds;

  return (
    <div className="relative flex-1 basis-0 min-h-[72px] border-b border-lmu-border/40 group bg-lmu-wheel-speed-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 flex-wrap pointer-events-none">
        <ChannelTitle className="text-lmu-wheel-speed">
          <Gauge className="w-3 h-3" />
          WHEEL SPEEDS
        </ChannelTitle>
        {!ws && (<span className="text-[10px] font-mono text-lmu-muted italic">
            No wheel speed stream recorded
          </span>)}
      </div>

      {wheelLegend}

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: `${maxWheelSpeed} km/h`, borderClassName: 'border-b border-lmu-wheel-speed/40', labelClassName: 'text-[10px] text-lmu-wheel-speed font-mono' },
        { label: `${Math.round(maxWheelSpeed / 2)} km/h`, borderClassName: 'border-b border-lmu-wheel-speed/40', labelClassName: 'text-[10px] text-lmu-wheel-speed font-mono' },
        { label: '0 km/h', borderClassName: 'border-b border-lmu-wheel-speed/40', labelClassName: 'text-[10px] text-lmu-wheel-speed font-mono' },
      ]} />

      {isCursorInView && ws && (
        <WheelCursor cursorPct={cursorPct} border="border-lmu-wheel-speed-strong/80" value={i => ws[i].toFixed(0)}>
          <span className="text-lmu-wheel-speed text-[10px]">km/h</span>
        </WheelCursor>
      )}
    </div>
  );
});
