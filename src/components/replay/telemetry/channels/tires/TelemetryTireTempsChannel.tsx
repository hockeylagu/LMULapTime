import React, { useMemo } from 'react';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { Flame } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { CornerPaths } from '../../telemetryCornerChartPaths.js';
import { TelemetryWheelTrace, WheelCursor, wheelLegend } from '../TelemetryWheelTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';

export interface TelemetryTireTempsChannelProps {
  tireTempsPaths: CornerPaths;
  baselineTireTempsPaths?: CornerPaths;
  minTireTemp: number;
  maxTireTemp: number;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetryTireTempsChannel: React.FC<TelemetryTireTempsChannelProps> = React.memo(({
  tireTempsPaths,
  baselineTireTempsPaths,
  minTireTemp,
  maxTireTemp,
  currentPoint,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <TelemetryWheelTrace paths={tireTempsPaths} baselinePaths={baselineTireTempsPaths} />
  ), [tireTempsPaths, baselineTireTempsPaths]);

  const tt = currentPoint?.tireTemps;
  const midTemp = Math.round((minTireTemp + maxTireTemp) / 2);

  return (
    <div className="relative flex-1 basis-0 min-h-[72px] border-b border-lmu-border/40 group bg-lmu-loss-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 flex-wrap pointer-events-none">
        <ChannelTitle className="text-lmu-loss">
          <Flame className="w-3 h-3" />
          TIRE CARCASS TEMPS
        </ChannelTitle>
        {!tt && (<span className="text-[10px] font-mono text-lmu-muted italic">
            No tire thermal stream recorded
          </span>)}
      </div>

      {wheelLegend}

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: `${maxTireTemp}°C`, borderClassName: 'border-b border-lmu-loss/40', labelClassName: 'text-[10px] text-lmu-loss font-mono' },
        { label: `${midTemp}°C`, borderClassName: 'border-b border-lmu-loss/40', labelClassName: 'text-[10px] text-lmu-loss font-mono' },
        { label: `${minTireTemp}°C`, borderClassName: 'border-b border-lmu-loss/40', labelClassName: 'text-[10px] text-lmu-loss font-mono' },
      ]} />

      {isCursorInView && tt && (
        <WheelCursor cursorPct={cursorPct} border="border-lmu-loss-strong/80" value={i => `${tt[i]}°`} />
      )}
    </div>
  );
});
