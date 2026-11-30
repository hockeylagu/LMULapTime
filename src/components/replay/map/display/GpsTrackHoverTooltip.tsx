import React from 'react';
import { CHART_COLORS, LMU_COLORS, MAP_COLORS, TELEMETRY_COLORS } from '../../../../utils/themeColors.js';
import type { ProjectedPoint } from '../replayMapUtils.js';
import { trackHoverRows } from '../../../../utils/trackHoverRows.js';

/** Shared visual & spacing tokens for SVG hover pills on the 2D track map (racing line and pedal markers). */
export const MAP_TOOLTIP_STYLE = {
  rx: 5,
  fill: MAP_COLORS.markerBg,
  fillOpacity: '0.94',
  stroke: MAP_COLORS.trackBoundary,
  strokeWidth: '1.2',
  fontFamily: 'Consolas, monospace',
  primaryFontSize: 11,
  secondaryFontSize: 10,
  padX: 10,
  padY: 7,
  rowHeight: 12,
  rowGap: 6,
} as const;

/** Computes symmetric box geometry and vertically centred row Y coordinates for an SVG map tooltip pill. */
export function mapTooltipLayout(rowCount: number, width: number) {
  const { padX, padY, rowHeight, rowGap } = MAP_TOOLTIP_STYLE;
  const height = padY * 2 + rowCount * rowHeight + Math.max(0, rowCount - 1) * rowGap;
  const topY = -height / 2;
  const rowY = (index: number) => topY + padY + rowHeight / 2 + index * (rowHeight + rowGap);
  return {
    width,
    height,
    leftX: -width / 2 + padX,
    rightX: width / 2 - padX,
    rowY,
  };
}

export interface GpsTrackHoverTooltipProps {
  point: ProjectedPoint;
  markerScale: number;
  deltaTimeSec?: number | null;
  distM?: number;
}

export const GpsTrackHoverTooltip: React.FC<GpsTrackHoverTooltipProps> = ({
  point,
  markerScale,
  deltaTimeSec,
  distM,
}) => {
  const rows = trackHoverRows(point, deltaTimeSec, distM);
  const layout = mapTooltipLayout(2, 132);
  const badgeY = point.sy - (14 + layout.height / 2) * markerScale;

  return (
    <g data-testid="gps-track-hover-tooltip" className="pointer-events-none select-none">
      {/* Target ring on the apex/braking track vertex */}
      <circle
        cx={point.sx}
        cy={point.sy}
        r={5.5 * markerScale}
        fill={TELEMETRY_COLORS.primary}
        fillOpacity="0.4"
        stroke={CHART_COLORS.white}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
      {/* Micro-telemetry pill */}
      <g transform={`translate(${point.sx}, ${badgeY}) scale(${markerScale})`}>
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
        {/* Row 1: Speed + Delta */}
        <text
          x={layout.leftX}
          y={layout.rowY(0)}
          dominantBaseline="central"
          fill={LMU_COLORS.text}
          fontSize={MAP_TOOLTIP_STYLE.primaryFontSize}
          fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
          fontWeight="bold"
        >
          {rows.speed}
        </text>
        {rows.delta && (
          <text
            x={layout.rightX}
            y={layout.rowY(0)}
            textAnchor="end"
            dominantBaseline="central"
            fill={rows.delta.colour}
            fontSize={MAP_TOOLTIP_STYLE.primaryFontSize}
            fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
            fontWeight="bold"
          >
            {rows.delta.text}
          </text>
        )}
        {/* Row 2: Pedals (THR / BRK) & optional Distance */}
        <text
          x={layout.leftX}
          y={layout.rowY(1)}
          dominantBaseline="central"
          fill={MAP_COLORS.markerMuted}
          fontSize={MAP_TOOLTIP_STYLE.primaryFontSize}
          fontFamily={MAP_TOOLTIP_STYLE.fontFamily}
        >
          <tspan fill={rows.pedal.colour} fontWeight={rows.pedal.bold ? 'bold' : undefined}>{rows.pedal.text}</tspan>
          {rows.distance ? ` · ${rows.distance}` : ''}
        </text>
      </g>
    </g>
  );
};
