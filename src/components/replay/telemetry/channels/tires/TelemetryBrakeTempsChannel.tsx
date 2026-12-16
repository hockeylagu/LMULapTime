import React, { useMemo } from 'react';
import { TelemetryStaticTrace } from '../../TelemetryStaticTrace.js';
import { Thermometer } from 'lucide-react';
import { ReplayTrajectoryPoint } from '../../../../../../shared/types/index.js';
import { PointComparison } from '../../../../../utils/replayComparison.js';
import { CornerPaths } from '../../telemetryCornerChartPaths.js';
import { TelemetryWheelTrace, WheelCursor, wheelLegend } from '../TelemetryWheelTrace.js';
import { ChannelTitle } from '../ChannelTitle.js';

export interface TelemetryBrakeTempsChannelProps {
  brakeTempsPaths: CornerPaths;
  baselineBrakeTempsPaths?: CornerPaths;
  maxBrakeTemp: number;
  currentPoint?: ReplayTrajectoryPoint;
  currentComparison?: PointComparison | null;
  isCursorInView: boolean;
  cursorPct: number;
}

export const TelemetryBrakeTempsChannel: React.FC<TelemetryBrakeTempsChannelProps> = React.memo(({
  brakeTempsPaths,
  baselineBrakeTempsPaths,
  maxBrakeTemp,
  currentPoint,
  isCursorInView,
  cursorPct,
}) => {
  const chartSvg = useMemo(() => (
    <TelemetryWheelTrace paths={brakeTempsPaths} baselinePaths={baselineBrakeTempsPaths} />
  ), [brakeTempsPaths, baselineBrakeTempsPaths]);

  const temps = currentPoint?.brakeTemps;

  return (
    <div className="relative flex-1 basis-0 min-h-[72px] border-b border-lmu-border/40 group bg-lmu-brake-temp-deep/20">
      <div className="absolute top-1 left-3 h-5 z-20 flex items-center gap-2 flex-wrap pointer-events-none">
        <ChannelTitle className="text-lmu-brake-temp">
          <Thermometer className="w-3 h-3" />
          BRAKE ROTOR TEMPS
        </ChannelTitle>
        {!temps && (<span className="text-[10px] font-mono text-lmu-muted italic">
            No brake rotor thermal stream recorded
          </span>)}
      </div>

      {wheelLegend}

      <TelemetryStaticTrace chart={chartSvg} gridClassName="absolute inset-0 pointer-events-none opacity-20" gridLines={[
        { label: `${maxBrakeTemp}°C`, borderClassName: 'border-b border-lmu-brake-temp/40', labelClassName: 'text-[10px] text-lmu-brake-temp font-mono' },
        { label: `${Math.round(maxBrakeTemp / 2)}°C`, borderClassName: 'border-b border-lmu-brake-temp/40', labelClassName: 'text-[10px] text-lmu-brake-temp font-mono' },
        { label: '0°C', borderClassName: 'border-b border-lmu-brake-temp/40', labelClassName: 'text-[10px] text-lmu-brake-temp font-mono' },
      ]} />

      {isCursorInView && temps && (
        <WheelCursor cursorPct={cursorPct} border="border-lmu-brake-temp-strong/80" value={i => `${temps[i]}°`} />
      )}
    </div>
  );
});
