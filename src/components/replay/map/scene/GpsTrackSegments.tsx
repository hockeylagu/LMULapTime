import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTrackLineRuns,
  getHeatmapColor,
  computeGainLossByIdx,
  computeBaselineDeltaByIdx,
  isRunInViewBox,
  MapColorMode,
  nearestRunVertex,
  parseViewBox,
  ProjectedPoint,
  TrackLineRun,
} from '../replayMapUtils.js';
import { GpsTrackHoverTooltip } from '../display/GpsTrackHoverTooltip.js';
import { TELEMETRY_COLORS } from '../../../../utils/themeColors.js';
import { EMPTY_ARRAY } from '../../../../utils/emptyDefaults.js';
import { setTrackHover } from '../telemetry/trackHover.js';

export interface GpsTrackSegmentsProps {
  svgPoints: ProjectedPoint[];
  baselineSvgPoints?: ProjectedPoint[];
  colorBy: MapColorMode;
  deltaByIdx?: number[] | null;
  baselineDeltaByIdx?: number[] | null;
  primaryOpacity?: number;
  baselineOpacity?: number;
  onSelectIndex?: (index: number) => void;
  highlightDistRange?: { startDistM: number; endDistM: number } | null;
  primaryDists?: number[];
  baselineDists?: number[];
  dimNonSelectedTrack?: boolean;
  markerScale?: number;
  viewBox?: string;
  /** When provided, lifts the hover tooltip out of this layer so the scene can render it above all markers. */
  onHoverPointChange?: (point: ProjectedPoint | null) => void;
}

function isInDistRange(distM: number | undefined, range: { startDistM: number; endDistM: number } | null | undefined, dim: boolean): boolean {
  if (!dim || !range || distM === undefined) return true;
  return range.startDistM <= range.endDistM
    ? distM >= range.startDistM && distM <= range.endDistM
    : distM >= range.startDistM || distM <= range.endDistM;
}

/** The click position in the SVG's user space (null without layout, e.g. in a test DOM). */
function toSvgCoords(e: React.MouseEvent<SVGPathElement>): { sx: number; sy: number } | null {
  const ctm = e.currentTarget.getScreenCTM?.();
  if (!ctm) return null;
  const inv = ctm.inverse();
  return { sx: inv.a * e.clientX + inv.c * e.clientY + inv.e, sy: inv.b * e.clientX + inv.d * e.clientY + inv.f };
}

export const GpsTrackSegments: React.FC<GpsTrackSegmentsProps> = React.memo(({
  svgPoints,
  baselineSvgPoints = EMPTY_ARRAY,
  colorBy,
  deltaByIdx,
  baselineDeltaByIdx,
  primaryOpacity = 1,
  baselineOpacity = 1,
  onSelectIndex,
  highlightDistRange,
  primaryDists,
  baselineDists,
  dimNonSelectedTrack = false,
  markerScale = 1,
  viewBox,
  onHoverPointChange,
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<ProjectedPoint | null>(null);

  const viewBoxRect = useMemo(() => parseViewBox(viewBox), [viewBox]);
  const gainLossByIdx = useMemo(() => colorBy === 'gainLoss'
    ? computeGainLossByIdx(svgPoints, deltaByIdx ?? null) : null, [colorBy, svgPoints, deltaByIdx]);
  const baselineGainLossByIdx = useMemo(() => colorBy === 'gainLoss'
    ? computeBaselineDeltaByIdx(gainLossByIdx, primaryDists ?? [], baselineDists ?? []) : null,
  [colorBy, gainLossByIdx, primaryDists, baselineDists]);

  const primaryRuns = useMemo(() => buildTrackLineRuns(
    svgPoints,
    p => getHeatmapColor(p, colorBy, (colorBy === 'gainLoss' ? gainLossByIdx : deltaByIdx)?.[p.idx]),
    p => isInDistRange(primaryDists?.[p.idx], highlightDistRange, dimNonSelectedTrack)
  ), [svgPoints, colorBy, deltaByIdx, gainLossByIdx, primaryDists, highlightDistRange, dimNonSelectedTrack]);

  const baselineRuns = useMemo(() => buildTrackLineRuns(
    baselineSvgPoints,
    p => colorBy === 'default' ? TELEMETRY_COLORS.baseline
      : getHeatmapColor(p, colorBy, (colorBy === 'gainLoss' ? baselineGainLossByIdx : baselineDeltaByIdx)?.[p.idx]),
    p => isInDistRange(baselineDists?.[p.idx], highlightDistRange, dimNonSelectedTrack)
  ), [baselineSvgPoints, colorBy, baselineDeltaByIdx, baselineGainLossByIdx, baselineDists, highlightDistRange, dimNonSelectedTrack]);

  // Hit testing needs geometry, not a duplicate of every heatmap colour run.
  // Keep gaps separate while sharing one wide target along each continuous section.
  const hitRuns = useMemo(() => buildTrackLineRuns(svgPoints, () => '', () => true), [svgPoints]);

  const visiblePrimaryRuns = useMemo(
    () => (viewBoxRect ? primaryRuns.filter(r => isRunInViewBox(r, viewBoxRect)) : primaryRuns),
    [primaryRuns, viewBoxRect]
  );
  const visibleBaselineRuns = useMemo(
    () => (viewBoxRect ? baselineRuns.filter(r => isRunInViewBox(r, viewBoxRect)) : baselineRuns),
    [baselineRuns, viewBoxRect]
  );
  const visibleHitRuns = useMemo(
    () => (viewBoxRect ? hitRuns.filter(r => isRunInViewBox(r, viewBoxRect)) : hitRuns),
    [hitRuns, viewBoxRect]
  );

  const svgPointsRef = useRef(svgPoints);
  svgPointsRef.current = svgPoints;
  const onSelectIndexRef = useRef(onSelectIndex);
  onSelectIndexRef.current = onSelectIndex;
  const onHoverPointChangeRef = useRef(onHoverPointChange);
  onHoverPointChangeRef.current = onHoverPointChange;

  // Stable callbacks: the path layer below is memoised, so hovering (which re-renders only this
  // component for the tooltip) never re-renders the run paths.
  const selectNearest = useCallback((run: TrackLineRun, e: React.MouseEvent<SVGPathElement>) => {
    const at = toSvgCoords(e);
    const pts = svgPointsRef.current;
    if (!at || !onSelectIndexRef.current) return;
    onSelectIndexRef.current(pts[nearestRunVertex(pts, run.from, run.to, at.sx, at.sy)].idx);
  }, []);

  // setState with the same point object bails out, so a move within one vertex's reach costs nothing.
  const handlePointerHover = useCallback((run: TrackLineRun, e: React.PointerEvent<SVGPathElement>) => {
    const at = toSvgCoords(e);
    if (!at) return;
    const pts = svgPointsRef.current;
    const next = pts[nearestRunVertex(pts, run.from, run.to, at.sx, at.sy)];
    setHoveredPoint(next);
    onHoverPointChangeRef.current?.(next);
  }, []);
  const handlePointerLeave = useCallback(() => {
    setHoveredPoint(null);
    onHoverPointChangeRef.current?.(null);
  }, []);
  // The strip charts draw a hover line where the pointer is on the line (`trackHover.ts`); the car stays.
  const hoveredDistM = hoveredPoint && primaryDists ? primaryDists[hoveredPoint.idx] ?? null : null;
  useEffect(() => { setTrackHover(hoveredDistM); }, [hoveredDistM]);
  useEffect(() => () => { setTrackHover(null); onHoverPointChangeRef.current?.(null); }, []);

  return (
    <>
      <TrackPathLayers
        primaryRuns={visiblePrimaryRuns} baselineRuns={visibleBaselineRuns} hitRuns={visibleHitRuns}
        interactive={Boolean(onSelectIndex)} primaryOpacity={primaryOpacity} baselineOpacity={baselineOpacity}
        dimNonSelectedTrack={dimNonSelectedTrack} onSelect={selectNearest} onHover={handlePointerHover}
        onLeave={handlePointerLeave}
      />
      {!onHoverPointChange && hoveredPoint && (
        <GpsTrackHoverTooltip
          point={hoveredPoint}
          markerScale={markerScale}
          deltaTimeSec={deltaByIdx ? deltaByIdx[hoveredPoint.idx] : null}
          distM={primaryDists ? primaryDists[hoveredPoint.idx] : undefined}
        />
      )}
    </>
  );
});

interface TrackPathLayersProps {
  primaryRuns: TrackLineRun[];
  baselineRuns: TrackLineRun[];
  hitRuns: TrackLineRun[];
  interactive: boolean;
  primaryOpacity: number;
  baselineOpacity: number;
  dimNonSelectedTrack: boolean;
  onSelect: (run: TrackLineRun, e: React.MouseEvent<SVGPathElement>) => void;
  onHover: (run: TrackLineRun, e: React.PointerEvent<SVGPathElement>) => void;
  onLeave: () => void;
}

const TrackPathLayers = React.memo(({
  primaryRuns, baselineRuns, hitRuns, interactive, primaryOpacity, baselineOpacity, dimNonSelectedTrack,
  onSelect, onHover, onLeave,
}: TrackPathLayersProps) => (
  <>
    {primaryRuns.map(run => (
      <path
        key={`primary-${run.from}`}
        d={run.d}
        fill="none"
        stroke={run.color}
        strokeWidth={run.isHighlighted ? (dimNonSelectedTrack ? '3.2' : '2.5') : '1.8'}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={run.isHighlighted ? primaryOpacity : 0.45 * primaryOpacity}
        vectorEffect="non-scaling-stroke"
        className="cursor-pointer"
        onClick={e => onSelect(run, e)}
        data-track-line="primary"
      />
    ))}
    {baselineRuns.map(run => (
      <path
        key={`baseline-${run.from}`}
        d={run.d}
        fill="none"
        stroke={run.color}
        strokeWidth={run.isHighlighted ? (dimNonSelectedTrack ? '2.5' : '1.8') : '1.3'}
        strokeDasharray={run.isHighlighted ? '8 6' : '6 4'}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={run.isHighlighted ? 0.9 * baselineOpacity : 0.4 * baselineOpacity}
        vectorEffect="non-scaling-stroke"
        data-track-line="baseline"
        pointerEvents="none"
      />
    ))}
    {interactive && hitRuns.map(run => (
      <path
        key={`hit-${run.from}`}
        d={run.d}
        fill="none"
        stroke="transparent"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pointerEvents="stroke"
        className="cursor-pointer stroke-[28px] pointer-coarse:stroke-[44px]"
        onClick={e => onSelect(run, e)}
        onPointerMove={e => onHover(run, e)}
        onPointerLeave={onLeave}
        data-track-line="hit-target"
        aria-hidden="true"
      />
    ))}
  </>
));
