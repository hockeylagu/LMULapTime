import React, { useMemo } from 'react';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { CircleGauge } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { CornerPaths } from '../../telemetryCornerChartPaths.js';
import { TelemetryWheelTrace, WheelCursor, wheelLegend } from '../TelemetryWheelTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';

export interface TelemetryTirePressuresChannelProps {
  tirePressuresPaths: CornerPaths;
  baselineTirePressuresPaths?: CornerPaths;
  minTirePressure: number;
  maxTirePressure: number;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetryTirePressuresChannel: React.FC<TelemetryTirePressuresChannelProps> = React.memo(({
  tirePressuresPaths,
  baselineTirePressuresPaths,
  minTirePressure,
  maxTirePressure,
  currentPoint,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <TelemetryWheelTrace paths={tirePressuresPaths} baselinePaths={baselineTirePressuresPaths} />
  ), [tirePressuresPaths, baselineTirePressuresPaths]);

  const tp = currentPoint?.tirePressures;
  const midPres = Math.round((minTirePressure + maxTirePressure) / 2);

  return (
    <div className="relative flex-1 basis-0 min-h-[72px] border-b border-lmu-border/40 group bg-lmu-info-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 flex-wrap pointer-events-none">
        <ChannelTitle className="text-lmu-info">
          <CircleGauge className="w-3 h-3" />
          TIRE PRESSURES
        </ChannelTitle>
        {!tp && (<span className="text-[10px] font-mono text-lmu-muted italic">
            No tire pressure stream recorded
          </span>)}
      </div>

      {wheelLegend}

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: `${maxTirePressure} kPa`, borderClassName: 'border-b border-lmu-info/40', labelClassName: 'text-[10px] text-lmu-info font-mono' },
        { label: `${midPres} kPa`, borderClassName: 'border-b border-lmu-info/40', labelClassName: 'text-[10px] text-lmu-info font-mono' },
        { label: `${minTirePressure} kPa`, borderClassName: 'border-b border-lmu-info/40', labelClassName: 'text-[10px] text-lmu-info font-mono' },
      ]} />

      {isCursorInView && tp && (
        <WheelCursor cursorPct={cursorPct} border="border-lmu-info-strong/80" value={i => tp[i].toFixed(1)}>
          <span className="text-lmu-info text-[10px]">kPa</span>
        </WheelCursor>
      )}
    </div>
  );
});
