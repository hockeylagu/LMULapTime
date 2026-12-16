import React from 'react';
import { LMU_COLORS, MAP_COLORS, TELEMETRY_COLORS } from '../../../../utils/themeColors.js';
import type { PedalMarkerPoint } from '../gpsTrackMapTypes.js';
import { parseViewBox, type PedalMarkerKind } from '../replayMapUtils.js';
import { cornerName } from '../../../../utils/cornerAnalysis/helpers.js';
import { MAP_TOOLTIP_STYLE, mapTooltipLayout } from './GpsTrackHoverTooltip.js';
import { formatSigned } from '../../../../utils/format/signedFormat.js';

export interface GpsPedalMarkerTooltipProps {
  marker: PedalMarkerPoint;
  badgePosition: { sx: number; sy: number };
  markerScale: number;
  viewBox?: string;
}

function markerAccent(kind: PedalMarkerKind, isBaseline: boolean): { color: string; title: string } {
  switch (kind) {
    case 'brake':
      return { color: isBaseline ? MAP_COLORS.baselineBrake : TELEMETRY_COLORS.brake, title: 'Brake' };
    case 'throttle':
      return { color: isBaseline ? MAP_COLORS.baselineThrottle : TELEMETRY_COLORS.throttle, title: 'Throttle' };
    case 'minSpeed':
      return { color: isBaseline ? MAP_COLORS.baselineMinSpeed : MAP_COLORS.minSpeed, title: 'Min Speed' };
  }
}

function formatApexDistance(marker: PedalMarkerPoint): string | null {
  if (marker.kind === 'minSpeed') return 'At apex';
  if (marker.distM !== undefined && marker.apexDistM !== undefined) {
    const offsetM = Math.round(marker.distM - marker.apexDistM);
    if (offsetM === 0) return 'At apex (0m)';
    return offsetM < 0 ? `${Math.abs(offsetM)}m before apex` : `${offsetM}m past apex`;
  }
  return null;
}

function formatSpeedDelta(deltaKmh: number): { text: string; color: string } {
  const rounded = Math.round(deltaKmh);
  if (rounded === 0) return { text: '±0 km/h', color: MAP_COLORS.markerMuted };
  return {
    text: `${formatSigned(rounded, 0)} km/h`,
    color: rounded > 0 ? TELEMETRY_COLORS.gain : TELEMETRY_COLORS.loss,
  };
}

function formatCompareDistDelta(kind: PedalMarkerKind, deltaM: number): { text: string; color: string } {
  const rounded = Math.round(deltaM);
  if (rounded === 0) return { text: '±0m same', color: MAP_COLORS.markerMuted };
  const text = `${formatSigned(rounded, 0, 'm')} ${rounded > 0 ? 'later' : 'earlier'}`;
  switch (kind) {
    case 'brake':
      return { text, color: rounded > 0 ? TELEMETRY_COLORS.gain : TELEMETRY_COLORS.loss };
    case 'throttle':
      return { text, color: rounded < 0 ? TELEMETRY_COLORS.gain : TELEMETRY_COLORS.loss };
    case 'minSpeed':
      return { text, color: MAP_COLORS.minSpeed };
  }
}

export const GpsPedalMarkerTooltip: React.FC<GpsPedalMarkerTooltipProps> = ({
  marker,
  badgePosition,
  markerScale,
  viewBox,
}) => {
  const isBase = Boolean(marker.isBaseline);
  const { color, title } = markerAccent(marker.kind, isBase);
  const corner = cornerName({ cornerNumber: marker.cornerNumber, label: marker.cornerLabel });
  const isCompare = (marker.isCompareMode ?? false) || isBase || marker.compareDistDeltaM !== undefined;
  const header = isCompare ? `${isBase ? 'Compare' : 'My'} ${title} · ${corner}` : `${title} · ${corner}`;
  const circuitDistText = marker.distM !== undefined && Number.isFinite(marker.distM)
    ? `${Math.round(marker.distM)}m`
    : null;

  const speedText = marker.speedKmh !== undefined && Number.isFinite(marker.speedKmh)
    ? `${Math.round(marker.speedKmh)} km/h`
    : null;
  const speedDelta = marker.compareSpeedDeltaKmh !== undefined && Number.isFinite(marker.compareSpeedDeltaKmh)
    ? formatSpeedDelta(marker.compareSpeedDeltaKmh)
    : null;
  const apexText = formatApexDistance(marker);
  const distDelta = marker.compareDistDeltaM !== undefined && Number.isFinite(marker.compareDistDeltaM)
    ? formatCompareDistDelta(marker.kind, marker.compareDistDeltaM)
    : null;

  const hasRow2 = Boolean(speedText || apexText);
  const hasRow3 = Boolean(speedDelta || distDelta);
  const rowCount = 1 + (hasRow2 ? 1 : 0) + (hasRow3 ? 1 : 0);
  const layout = mapTooltipLayout(rowCount, hasRow3 ? 236 : 196);

  const vb = parseViewBox(viewBox, 0);
  const gap = 14;
  let cx = badgePosition.sx;
  let cy = badgePosition.sy - (gap + layout.height / 2) * markerScale;
  if (vb) {
    const halfW = (layout.width / 2 + 6) * markerScale;
    const halfH = (layout.height / 2 + 6) * markerScale;
    if (cy - halfH < vb.minY) {
      cy = badgePosition.sy + (gap + layout.height / 2) * markerScale;
    }
    cx = Math.max(vb.minX + halfW, Math.min(vb.maxX - halfW, cx));
  }

  const row1Y = layout.rowY(0);
  const row2Y = layout.rowY(1);
  const row3Y = layout.rowY(hasRow2 ? 2 : 1);

  return (
    <g
      data-testid="pedal-marker-tooltip"
      transform={`translate(${cx}, ${cy}) scale(${markerScale})`}
      className="pointer-events-none select-none"
    >
      <rect
        x={-layout.width / 2}
        y={-layout.height / 2}
        width={layout.width}
        height={layout.height}
        rx={MAP_TOOLTIP_STYLE.rx}
        fill={MAP_TOOLTIP_STYLE.fill}
        fillOpacity={MAP_TOOLTIP_STYLE.fillOpacity}
        stroke={MAP_TOOLTIP_STYLE.stroke}
        strokeWidth={MAP_TOOLTIP_STYLE.strokeWidth}
        vectorEffect="non-scaling-stroke"
      />
      {/* Row 1: Marker kind + corner on left, circuit distance in gray on right */}
      <circle
        cx={layout.leftX + 3.5}
        cy={row1Y}
        r="3.2"
        fill={isBase ? MAP_COLORS.markerDotBase : color}
        stroke={color}
        strokeWidth="1.4"
        strokeDasharray={isBase ? '2 1.5' : undefined}
      />
      <text
        x={layout.leftX + 10.5}
        y={row1Y}
        dominantBaseline="central"
        fill={LMU_COLORS.text}
        fontSize={MAP_TOOLTIP_STYLE.primaryFontSize}
        fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
        fontWeight="bold"
      >
        {header}
      </text>
      {circuitDistText && (
        <text
          x={layout.rightX}
          y={row1Y}
          textAnchor="end"
          dominantBaseline="central"
          fill={MAP_COLORS.markerMuted}
          fontSize={MAP_TOOLTIP_STYLE.secondaryFontSize}
          fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
        >
          {circuitDistText}
        </text>
      )}

      {/* Row 2: Speed and distance from apex close together */}
      {hasRow2 && (
        <text
          x={layout.leftX}
          y={row2Y}
          dominantBaseline="central"
          fill={LMU_COLORS.text}
          fontSize={MAP_TOOLTIP_STYLE.primaryFontSize}
          fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
        >
          {speedText && <tspan fontWeight="bold">{speedText}</tspan>}
          {speedText && apexText && <tspan fill={MAP_COLORS.markerMuted}> · </tspan>}
          {apexText && <tspan>{apexText}</tspan>}
        </text>
      )}

      {/* Row 3: Compare speed & position differences */}
      {hasRow3 && (
        <>
          <text
            x={layout.leftX}
            y={row3Y}
            dominantBaseline="central"
            fill={MAP_COLORS.markerMuted}
            fontSize={MAP_TOOLTIP_STYLE.secondaryFontSize}
            fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
          >
            {isBase ? 'vs My Lap' : 'vs Compare'}
          </text>
          <text
            x={layout.rightX}
            y={row3Y}
            textAnchor="end"
            dominantBaseline="central"
            fontSize={MAP_TOOLTIP_STYLE.secondaryFontSize}
            fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
            fontWeight="bold"
          >
            {speedDelta && <tspan fill={speedDelta.color}>{speedDelta.text}</tspan>}
            {speedDelta && distDelta && <tspan fill={MAP_COLORS.markerMuted} fontWeight="normal"> · </tspan>}
            {distDelta && <tspan fill={distDelta.color}>{distDelta.text}</tspan>}
          </text>
        </>
      )}
    </g>
  );
};
