import React, { useMemo } from 'react';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { Layers } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { CornerPaths } from '../../telemetryCornerChartPaths.js';
import { TelemetryWheelTrace, WheelCursor, wheelLegend } from '../TelemetryWheelTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';

export interface TelemetryTireWearChannelProps {
  tireWearPaths: CornerPaths;
  baselineTireWearPaths?: CornerPaths;
  minTireWear: number;
  maxTireWear: number;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetryTireWearChannel: React.FC<TelemetryTireWearChannelProps> = React.memo(({
  tireWearPaths,
  baselineTireWearPaths,
  minTireWear,
  maxTireWear,
  currentPoint,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <TelemetryWheelTrace paths={tireWearPaths} baselinePaths={baselineTireWearPaths} />
  ), [tireWearPaths, baselineTireWearPaths]);

  const tw = currentPoint?.tireWear;
  const midWear = Math.round((minTireWear + maxTireWear) / 2);

  return (
    <div className="relative flex-1 basis-0 min-h-[72px] border-b border-lmu-border/40 group bg-lmu-warn-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 flex-wrap pointer-events-none">
        <ChannelTitle className="text-lmu-warn">
          <Layers className="w-3 h-3" />
          TIRE WEAR
        </ChannelTitle>
        {!tw && (<span className="text-[10px] font-mono text-lmu-muted italic">
            No tire degradation stream recorded
          </span>)}
      </div>

      {wheelLegend}

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: `${maxTireWear}%`, borderClassName: 'border-b border-lmu-warn/40', labelClassName: 'text-[10px] text-lmu-warn font-mono' },
        { label: `${midWear}%`, borderClassName: 'border-b border-lmu-warn/40', labelClassName: 'text-[10px] text-lmu-warn font-mono' },
        { label: `${minTireWear}%`, borderClassName: 'border-b border-lmu-warn/40', labelClassName: 'text-[10px] text-lmu-warn font-mono' },
      ]} />

      {isCursorInView && tw && (
        <WheelCursor cursorPct={cursorPct} border="border-lmu-warn-strong/80" value={i => `${tw[i].toFixed(1)}%`} />
      )}
    </div>
  );
});
