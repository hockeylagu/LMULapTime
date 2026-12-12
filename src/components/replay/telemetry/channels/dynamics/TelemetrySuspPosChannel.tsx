import React, { useMemo } from 'react';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { Activity } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { CornerPaths } from '../../telemetryCornerChartPaths.js';
import { TelemetryWheelTrace, WheelCursor, wheelLegend } from '../TelemetryWheelTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';

export interface TelemetrySuspPosChannelProps {
  suspPosPaths: CornerPaths;
  baselineSuspPosPaths?: CornerPaths;
  minSuspPos: number;
  maxSuspPos: number;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetrySuspPosChannel: React.FC<TelemetrySuspPosChannelProps> = React.memo(({
  suspPosPaths,
  baselineSuspPosPaths,
  minSuspPos,
  maxSuspPos,
  currentPoint,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <TelemetryWheelTrace paths={suspPosPaths} baselinePaths={baselineSuspPosPaths} />
  ), [suspPosPaths, baselineSuspPosPaths]);

  const susp = currentPoint?.rideHeight;
  const midSusp = Math.round((minSuspPos + maxSuspPos) / 2);

  return (
    <div className="relative flex-1 basis-0 min-h-[72px] border-b border-lmu-border/40 group bg-lmu-gain-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 flex-wrap pointer-events-none">
        <ChannelTitle className="text-lmu-gain">
          <Activity className="w-3 h-3" />
          RIDE HEIGHT
        </ChannelTitle>
        {!susp && (<span className="text-[10px] font-mono text-lmu-muted italic">
            No ride-height stream recorded
          </span>)}
      </div>

      {wheelLegend}

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: `${maxSuspPos} mm`, borderClassName: 'border-b border-lmu-gain/40', labelClassName: 'text-[10px] text-lmu-gain font-mono' },
        { label: `${midSusp} mm`, borderClassName: 'border-b border-lmu-gain/40', labelClassName: 'text-[10px] text-lmu-gain font-mono' },
        { label: `${minSuspPos} mm`, borderClassName: 'border-b border-lmu-gain/40', labelClassName: 'text-[10px] text-lmu-gain font-mono' },
      ]} />

      {isCursorInView && susp && (
        <WheelCursor cursorPct={cursorPct} border="border-lmu-gain-strong/80" value={i => susp[i].toFixed(1)}>
          <span className="text-lmu-gain text-[10px]">mm</span>
        </WheelCursor>
      )}
    </div>
  );
});
