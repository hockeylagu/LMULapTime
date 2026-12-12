import { memo, type ReactNode } from 'react';
import type { CornerPaths } from '../telemetryCornerChartPaths.js';
import { WHEEL_CORNER_COLORS } from '../../../../utils/themeColors.js';
import { WHEEL_POSITIONS } from '../../../../../shared/domain/live/wheelSlip.js';
import { cursorPlacement } from './ChannelCursor.js';

const labels = WHEEL_POSITIONS.map((wheel, i) => ({
  label: wheel.toUpperCase(),
  color: ['text-lmu-aqua-soft', 'text-lmu-azure-soft', 'text-lmu-warn-soft', 'text-lmu-loss-soft'][i],
}));

export const wheelLegend = (
  <div className="absolute top-1 right-3 h-5 flex items-center gap-2 text-[10px] font-mono pointer-events-none">
    {labels.map(({ label, color }) => <span key={label} className={color}>{label}</span>)}
  </div>
);

export function WheelCursor({ cursorPct, border, value, children }: {
  cursorPct: number;
  border: string;
  value: (index: number) => ReactNode;
  children?: ReactNode;
}) {
  return (
    <div {...cursorPlacement(cursorPct)}>
      <div className={`px-2 py-0.5 rounded-md bg-lmu-badge border ${border} font-mono font-bold text-[10px] shadow-marker-lift flex items-center gap-1.5 whitespace-nowrap`}>
        {labels.map(({ label, color }, index) => (
          <span key={label} className={color}>{label}:{value(index)}</span>
        ))}
        {children}
      </div>
    </div>
  );
}

/** Shared drawing order and styling for four-wheel telemetry; channel scales stay with their callers. */
export const TelemetryWheelTrace = memo(function TelemetryWheelTrace({ paths, baselinePaths, guides }: {
  paths: CornerPaths;
  baselinePaths?: CornerPaths;
  /** Reference lines drawn beneath the traces, in the same 0–1000 × 10–95 view box. */
  guides?: ReactNode;
}) {
  return (
    <svg viewBox="0 10 1000 85" preserveAspectRatio="none" className="w-full h-full">
      {guides}
      {WHEEL_POSITIONS.map(corner => baselinePaths?.[corner] && (
        <path key={`baseline-${corner}`} d={baselinePaths[corner]} fill="none"
          stroke={WHEEL_CORNER_COLORS[corner]} strokeWidth="1" strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke" opacity="0.6" />
      ))}
      {WHEEL_POSITIONS.map(corner => paths[corner] && (
        <path key={corner} d={paths[corner]} fill="none" stroke={WHEEL_CORNER_COLORS[corner]}
          strokeWidth="1.3" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
      ))}
    </svg>
  );
});
