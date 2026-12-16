import React from 'react';
import { ReplayTrajectoryPoint } from '../../../../shared/types/index.js';
import { getSteerPercent } from '../../../../shared/domain/vehicles/steering.js';
import { formatRain } from '../../../../shared/domain/lapConditions.js';
import { TELEMETRY_COLORS } from '../../../utils/themeColors.js';

export interface ReplayTelemetryHudProps {
  currentPoint?: ReplayTrajectoryPoint | null;
}

export const ReplayTelemetryHud: React.FC<ReplayTelemetryHudProps> = React.memo(({ currentPoint }) => {
  const currentGear = Math.min(7, Math.max(1, currentPoint?.gear ?? 1));

  return (
    <div className="grid grid-cols-3 sm:grid-cols-5 gap-0 shrink-0 border-t border-lmu-border divide-x divide-lmu-border">
      {/* Speed & Gear */}
      <div className="px-2 py-1.5 flex flex-col items-center justify-between">
        <span className="text-[10px] text-lmu-info font-bold">SPEED</span>
        <div className="flex items-baseline gap-1">
          <span className="text-xs font-black text-lmu-text font-mono">{currentPoint?.speedKmh ?? 0}</span>
          <span className="text-[10px] text-lmu-muted">km/h</span>
        </div>
        <span className="text-[10px] text-lmu-gear font-mono font-bold">
          GEAR {currentGear}
        </span>
      </div>

      {/* Throttle */}
      <div className={`px-2 py-1.5 flex flex-col items-center transition-colors ${
        currentPoint?.tcActive ? 'border-lmu-warn-strong/70 bg-lmu-warn-strong/10' : 'border-lmu-border'
      }`}>
        <div className="h-[15px] shrink-0 flex items-center gap-1">
          <span className="text-[10px] font-bold" style={{ color: TELEMETRY_COLORS.throttle }}>THR</span>
          {currentPoint?.tcActive && (
            <span className="inline-flex h-[15px] items-center px-1 rounded text-[10px] leading-none font-black bg-lmu-warn-strong text-lmu-on-signal">
              TC
            </span>
          )}
        </div>
        <span className="text-xs font-black font-mono" style={{ color: TELEMETRY_COLORS.throttle }}>{(currentPoint?.throttle ?? 0).toFixed(0)}%</span>
        <span className="text-[10px] text-lmu-muted">{currentPoint?.tcActive ? 'tc active' : 'pedal'}</span>
      </div>

      {/* Brake */}
      <div className={`px-2 py-1.5 flex flex-col items-center transition-colors ${
        currentPoint?.absActive ? 'border-lmu-abs-strong/70 bg-lmu-abs-strong/10' : 'border-lmu-border'
      }`}>
        <div className="h-[15px] shrink-0 flex items-center gap-1">
          <span className="text-[10px] font-bold" style={{ color: TELEMETRY_COLORS.brake }}>BRK</span>
          {currentPoint?.absActive && (
            <span className="inline-flex h-[15px] items-center px-1 rounded text-[10px] leading-none font-black bg-lmu-abs text-lmu-on-signal">
              ABS
            </span>
          )}
        </div>
        <span className="text-xs font-black font-mono" style={{ color: TELEMETRY_COLORS.brake }}>{(currentPoint?.brake ?? 0).toFixed(0)}%</span>
        <span className="text-[10px] text-lmu-muted">{currentPoint?.absActive ? 'abs active' : 'pedal'}</span>
      </div>

      {/* Steering */}
      <div className="px-2 py-1.5 flex flex-col items-center">
        <span className="text-[10px] text-lmu-steer font-bold">STEER</span>
        <span className="text-xs font-black text-lmu-steer-soft font-mono">
          {Math.abs(getSteerPercent(currentPoint?.steerYaw))}% {(currentPoint?.steerYaw ?? 0) > 5 ? 'L' : (currentPoint?.steerYaw ?? 0) < -5 ? 'R' : 'C'}
        </span>
        <span className="text-[10px] text-lmu-muted">input</span>
      </div>

      {/* Status / Track State */}
      <div className={`px-2 py-1.5 flex flex-col items-center justify-center transition-colors ${
        currentPoint?.pitLimiter
          ? 'border-lmu-pit-limiter-strong/70 bg-lmu-pit-limiter-strong/15'
          : (currentPoint?.rainIntensity ?? 0) > 0
          ? 'border-lmu-wet-strong/70 bg-lmu-wet-strong/15'
          : currentPoint?.inPit
          ? 'border-lmu-in-pit-strong/50 bg-lmu-in-pit-strong/10'
          : 'border-lmu-border'
      }`}>
        <span className="text-[10px] text-lmu-hud-status font-bold">STATUS</span>
        <span className={`text-[11px] font-black font-mono truncate ${
          currentPoint?.pitLimiter
            ? 'text-lmu-pit-limiter-soft'
            : (currentPoint?.rainIntensity ?? 0) > 0
            ? 'text-lmu-wet-soft'
            : currentPoint?.inPit
            ? 'text-lmu-in-pit-soft'
            : 'text-lmu-muted'
        }`}>
          {currentPoint?.pitLimiter
            ? 'LIMITER'
            : (currentPoint?.rainIntensity ?? 0) > 0
            ? `WET (${formatRain(currentPoint?.rainIntensity ?? 0)})`
            : currentPoint?.inPit
            ? 'PIT LANE'
            : 'ON TRACK'}
        </span>
        <span className="text-[10px] text-lmu-muted">
          {currentPoint?.pitLimiter
            ? '60 km/h'
            : (currentPoint?.rainIntensity ?? 0) > 0
            ? `${currentPoint?.ambientTemp ? `${currentPoint.ambientTemp.toFixed(1)}°C` : 'wet'}${currentPoint?.trackTemp ? ` / ${currentPoint.trackTemp.toFixed(1)}°C` : ''}`
            : currentPoint?.inPit
            ? 'in pits'
            : currentPoint?.ambientTemp
            ? `${currentPoint.ambientTemp.toFixed(1)}°C air`
            : 'green'}
        </span>
      </div>
    </div>
  );
});
