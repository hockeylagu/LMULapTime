import { useMemo } from 'react';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { TrackBoundaryGeometry } from '../../../../shared/types/trackGeometry.js';
import { useTrackBoundaryGeometry } from '../../replay/map/useTrackBoundaryGeometry.js';
import { computeTrackBoundaryPathD, projectBoundaryPoints } from '../../replay/map/replayMapUtils.js';
import { centerlineStation, projectLineCorners, type Point } from '../../replay/map/scene/GpsCornerLayer.js';
import { getActiveBounds } from '../../track-detail/TrackCircuitLayout.js';

const VIEWBOX = 800;
/**
 * Room around the outline for the labels outside the bends: the frame is fixed, so every circuit draws its labels and
 * strokes at one size (a frame fitted to the labels shrank a tall circuit's).
 */
const PADDING = 130;
/** How far outside the apex a corner's label sits, and the label's size (viewBox units). */
const BADGE_OFFSET = 90;
const BADGE_HEIGHT = 86;
const BADGE_GAP = 12;
const CHAR_WIDTH = 38;
/** The shortest exit drawn past the slowest point (m): a corner's stretch runs on to the next braking, the straight included. */
const MIN_EXIT_M = 60;

/** A focus corner on the map, pinned at the turn its advice points at (`turnId`), else at its first turn. */
export interface FocusMapCorner { cornerId: number; name: string; turnId: number | null }

interface DrawnCorner { cornerId: number; label: string; spanD: string; pin: Point; badge: Point }

/**
 * The outline and each focus corner as its name says it: from where its speed drops, through every one of its turns
 * (the bends taken flat after the slowest point too), to MIN_EXIT_M past the last one's apex or half the braking zone
 * past the slowest point, whichever is further, never into the next corner. The pin and its label sit at the advice's
 * turn, which in a sequence is often not the first nor the slowest.
 */
export function focusCornerShapes(geometry: TrackBoundaryGeometry, layout: LayoutCorners, focus: readonly FocusMapCorner[]):
  { outlineD: string; corners: DrawnCorner[] } | null {
  const centerSvg = projectBoundaryPoints(geometry.centerline, getActiveBounds(geometry), VIEWBOX, PADDING);
  const at = centerlineStation(geometry.centerline, centerSvg, layout.startStationM, layout.lengthM);
  const outlineD = computeTrackBoundaryPathD(centerSvg, [], []);
  if (!at || !outlineD) return null;
  const placed = focus.flatMap(item => {
    const corner = layout.corners.find(candidate => candidate.id === item.cornerId);
    if (!corner) return [];
    // The advice's turn, else the corner's first: its label is the turn's, as the advice names it ("T8", "km 0.9").
    const turnIds = corner.sequence?.turnIds ?? [corner.id];
    const turn = layout.turns.find(candidate => candidate.id === (item.turnId ?? turnIds[0]));
    return [{ item, corner, turnIds, label: turn?.label || corner.label, apexM: turn?.apexM ?? corner.apexM }];
  });
  const { marks } = projectLineCorners(geometry.centerline, centerSvg, layout.startStationM, layout.lengthM,
    placed.map(({ corner, item, label, apexM }) => ({ id: corner.id, label, title: item.name, apexM, startM: corner.startM })));
  const corners = placed.flatMap(({ item, corner, turnIds, label }, index): DrawnCorner[] => {
    const mark = marks[index];
    // Distances from the corner's start, round the lap: a corner can run across the start line.
    const fromStart = (m: number) => (((m - corner.startM) % layout.lengthM) + layout.lengthM) % layout.lengthM;
    const turnApexes = turnIds.flatMap(id => layout.turns.find(turn => turn.id === id)?.apexM ?? []);
    const lastApexM = Math.max(fromStart(corner.apexM), ...turnApexes.map(fromStart));
    const spanM = Math.min(corner.endM - corner.startM,
      Math.max(lastApexM + MIN_EXIT_M, fromStart(corner.apexM) * 1.5, fromStart(corner.apexM) + MIN_EXIT_M));
    const steps = Math.max(12, Math.ceil(spanM / 10));
    const points = Array.from({ length: steps + 1 }, (_, step) => at(corner.startM + (spanM * step) / steps).point);
    const spanD = points.map((point, step) => `${step ? 'L' : 'M'}${point.sx.toFixed(1)} ${point.sy.toFixed(1)}`).join(' ');
    // Reach past the label's own half size along the outside direction, so the label clears the track.
    const half = badgeWidth(label) / 2;
    const reach = BADGE_OFFSET + half * Math.abs(mark.outside.sx) + (BADGE_HEIGHT / 2) * Math.abs(mark.outside.sy);
    // Kept whole inside the frame, where a bend at the outline's edge would push it past.
    const badge = { sx: clamp(mark.apex.sx + mark.outside.sx * reach, half, VIEWBOX - half),
      sy: clamp(mark.apex.sy + mark.outside.sy * reach, BADGE_HEIGHT / 2, VIEWBOX - BADGE_HEIGHT / 2) };
    return [{ cornerId: item.cornerId, label, spanD, pin: mark.apex, badge }];
  });
  return { outlineD, corners: separateBadges(corners) };
}

const badgeWidth = (label: string) => label.length * CHAR_WIDTH + 36;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Push overlapping badge boxes apart along their smaller overlap axis, keeping each whole inside the frame. */
function separateBadges(corners: DrawnCorner[]): DrawnCorner[] {
  const placed = corners.map(corner => ({ ...corner, badge: { ...corner.badge } }));
  const halfH = BADGE_HEIGHT / 2;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j];
      const halfA = badgeWidth(a.label) / 2, halfB = badgeWidth(b.label) / 2;
      const minDx = halfA + halfB + BADGE_GAP, minDy = BADGE_HEIGHT + BADGE_GAP;
      const dx = b.badge.sx - a.badge.sx, dy = b.badge.sy - a.badge.sy;
      if (Math.abs(dx) >= minDx || Math.abs(dy) >= minDy) continue;
      const overlapX = minDx - Math.abs(dx), overlapY = minDy - Math.abs(dy);
      if (overlapX < overlapY) {
        const dir = dx !== 0 ? Math.sign(dx) : Math.sign(b.pin.sx - a.pin.sx) || 1;
        const nextA = clamp(a.badge.sx - dir * (overlapX / 2), halfA, VIEWBOX - halfA);
        const movedA = Math.abs(nextA - a.badge.sx);
        const nextB = clamp(b.badge.sx + dir * (overlapX - movedA), halfB, VIEWBOX - halfB);
        const movedB = Math.abs(nextB - b.badge.sx);
        a.badge.sx = clamp(nextA - dir * Math.max(0, overlapX - movedA - movedB), halfA, VIEWBOX - halfA);
        b.badge.sx = nextB;
      } else {
        const dir = dy !== 0 ? Math.sign(dy) : Math.sign(b.pin.sy - a.pin.sy) || 1;
        const nextA = clamp(a.badge.sy - dir * (overlapY / 2), halfH, VIEWBOX - halfH);
        const movedA = Math.abs(nextA - a.badge.sy);
        const nextB = clamp(b.badge.sy + dir * (overlapY - movedA), halfH, VIEWBOX - halfH);
        const movedB = Math.abs(nextB - b.badge.sy);
        a.badge.sy = clamp(nextA - dir * Math.max(0, overlapY - movedA - movedB), halfH, VIEWBOX - halfH);
        b.badge.sy = nextB;
      }
    }
  }
  return placed;
}

/**
 * The circuit with the focus corners drawn and marked with their turns; nothing without the layout's geometry. The
 * corners are a light slate; the one whose row is pointed at (`active`) turns white, the other fades. The turn labels
 * are dark outlined tags, so the slate stays the corners' own.
 */
export function FocusCornerMap({ layoutKey, layout, focus, active }: {
  layoutKey: string; layout: LayoutCorners; focus: readonly FocusMapCorner[]; active: number | null;
}) {
  const { trackGeometry } = useTrackBoundaryGeometry({ layoutKey, trackVenue: null, trackCourse: null });
  const shapes = useMemo(() => (trackGeometry ? focusCornerShapes(trackGeometry, layout, focus) : null), [trackGeometry, layout, focus]);
  if (!shapes?.corners.length) return null;
  const label = `Focus corners on the circuit: ${focus.map(item => item.name).join(', ')}`;
  // Paint the active corner last so its stretch and tag stay on top when the two sit close.
  const ordered = active === null
    ? shapes.corners
    : [...shapes.corners.filter(corner => corner.cornerId !== active), ...shapes.corners.filter(corner => corner.cornerId === active)];
  return (
    <svg viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} role="img" aria-label={label} data-testid="debrief-focus-map"
      className="size-36 shrink-0" preserveAspectRatio="xMidYMid meet">
      <path d={shapes.outlineD} fill="none" className="stroke-lmu-faint" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      {ordered.map(corner => (
        <g key={corner.cornerId} data-testid="focus-map-corner" data-active={corner.cornerId === active || undefined}
          className={`transition-opacity ${active !== null && corner.cornerId !== active ? 'opacity-30' : ''}`}>
          <path d={corner.spanD} fill="none" className={corner.cornerId === active ? 'stroke-lmu-text' : 'stroke-lmu-text-soft'} strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={corner.pin.sx} cy={corner.pin.sy} r="11" className="fill-lmu-bg" data-testid="focus-map-pin" />
          <rect x={corner.badge.sx - badgeWidth(corner.label) / 2} y={corner.badge.sy - BADGE_HEIGHT / 2} width={badgeWidth(corner.label)}
            height={BADGE_HEIGHT} rx="18" strokeWidth="6" className={`fill-lmu-badge ${corner.cornerId === active ? 'stroke-lmu-text-soft' : 'stroke-lmu-rule-strong'}`} />
          <text x={corner.badge.sx} y={corner.badge.sy} textAnchor="middle" dominantBaseline="central" fontSize="62"
            fontWeight="700" fontFamily="Consolas, monospace" className="fill-lmu-text-soft">{corner.label}</text>
        </g>
      ))}
    </svg>
  );
}
