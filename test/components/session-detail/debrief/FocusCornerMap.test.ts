import { describe, expect, it } from 'vitest';
import { focusCornerShapes } from '../../../../src/components/session-detail/debrief/FocusCornerMap.js';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { TrackBoundaryGeometry } from '../../../../shared/types/trackGeometry.js';

// A 100 m square driven anticlockwise, one point a metre: 400 m a lap.
const side = (from: [number, number], step: [number, number]) =>
  Array.from({ length: 100 }, (_, i): [number, number] => [from[0] + step[0] * i, from[1] + step[1] * i]);
const centerline = [...side([0, 0], [1, 0]), ...side([100, 0], [0, 1]), ...side([100, 100], [-1, 0]), ...side([0, 100], [0, -1])];
const geometry = {
  layoutKey: 'square', centerline, leftBoundary: [], rightBoundary: [],
  bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100, spanX: 100, spanZ: 100 },
} as unknown as TrackBoundaryGeometry;
// The corner's stretch runs on to the next braking at 300 m; its slowest point is the square's corner at 100 m.
const layout: LayoutCorners = {
  kind: 'sequences', startStationM: 0, lengthM: 400,
  // T3 is the slowest bend; T4, at the square's next corner, is taken flat after it.
  turns: [{ id: 3, label: 'T3', apexM: 100 }, { id: 4, label: 'T4', apexM: 200 }],
  corners: [{ id: 3, label: 'SQ1', title: 'T3', name: 'T3', startM: 50, apexM: 100, endM: 300 }],
};

// The same corner holding both turns, T4 taken flat after T3.
const sequence: LayoutCorners = { ...layout, corners: [{ ...layout.corners[0], sequence: { carClass: 'GT3', turnIds: [3, 4] } }] };
const at = (turnId: number | null) => focusCornerShapes(geometry, sequence, [{ cornerId: 3, name: 'T3–T4', turnId }])!.corners[0];

describe('focusCornerShapes', () => {
  it('draws a focus corner from its braking through a short exit, never down the straight after it', () => {
    const shapes = focusCornerShapes(geometry, layout, [{ cornerId: 3, name: 'T3–T4', turnId: 3 }, { cornerId: 99, name: 'Unknown', turnId: null }]);
    expect(shapes?.outlineD).toBeTruthy();
    // The unknown corner is left off; the known one is marked with its turn, as its row names it.
    expect(shapes?.corners.map(corner => [corner.cornerId, corner.label])).toEqual([[3, 'T3']]);
    const points = shapes?.corners[0].spanD.split(/[ML]/).filter(Boolean).map(point => point.trim().split(' ').map(Number)) ?? [];
    const span = (axis: number) => Math.max(...points.map(point => point[axis])) - Math.min(...points.map(point => point[axis]));
    // 50 m to 160 m: 50 m along the first side, then the apex plus the larger of 60 m and half the 50 m braking zone up the
    // second, well short of 300 m. The map keeps the square's proportions, so the two spans read 60 to 50.
    expect(span(1) / span(0)).toBeCloseTo(60 / 50, 1);
    // The label sits whole inside the fixed frame, every circuit's at one size, even where the bend is the outline's edge.
    const { badge } = shapes!.corners[0];
    expect(Math.min(badge.sx, badge.sy)).toBeGreaterThanOrEqual(43);
    expect(Math.max(badge.sx, badge.sy)).toBeLessThanOrEqual(800 - 43);
  });

  it('pins the turn the advice is at, and draws every turn of the corner, the flat bend after the slowest point too', () => {
    const [t3, t4] = [at(3), at(4)];
    // The pins sit a side of the square apart, at its two corners.
    expect(Math.hypot(t4.pin.sx - t3.pin.sx, t4.pin.sy - t3.pin.sy)).toBeGreaterThan(300);
    const points = t4.spanD.split(/[ML]/).filter(Boolean).map(point => point.trim().split(' ').map(Number));
    const span = (axis: number) => Math.max(...points.map(point => point[axis])) - Math.min(...points.map(point => point[axis]));
    // 50 m to 260 m: the first side from 50 m, the whole second side, then 60 m past T4 back along the third.
    expect(span(1) / span(0)).toBeCloseTo(100 / 60, 1);
    expect(t3.spanD).toBe(t4.spanD);
    // Labelled by its turn as the advice names it; with no advice, by the corner's first turn.
    expect([t3.label, t4.label, at(null).label]).toEqual(['T3', 'T4', 'T3']);
  });

  it('separates overlapping badges when two focus corners sit close together, keeping both inside the frame', () => {
    const closeLayout: LayoutCorners = {
      kind: 'sequences', startStationM: 0, lengthM: 400,
      turns: [{ id: 1, label: 'T1', apexM: 98 }, { id: 2, label: 'T2', apexM: 102 }],
      corners: [
        { id: 1, label: 'SQ1', title: 'T1', name: 'T1', startM: 50, apexM: 98, endM: 101 },
        { id: 2, label: 'SQ2', title: 'T2', name: 'T2', startM: 101, apexM: 102, endM: 200 },
      ],
    };
    const shapes = focusCornerShapes(geometry, closeLayout, [
      { cornerId: 1, name: 'T1', turnId: 1 },
      { cornerId: 2, name: 'T2', turnId: 2 },
    ])!;
    const [a, b] = shapes.corners;
    const separatedX = Math.abs(b.badge.sx - a.badge.sx) >= 112 + 12 - 0.1;
    const separatedY = Math.abs(b.badge.sy - a.badge.sy) >= 86 + 12 - 0.1;
    expect(separatedX || separatedY).toBe(true);
    for (const corner of [a, b]) {
      expect(corner.badge.sx).toBeGreaterThanOrEqual(56);
      expect(corner.badge.sx).toBeLessThanOrEqual(800 - 56);
      expect(corner.badge.sy).toBeGreaterThanOrEqual(43);
      expect(corner.badge.sy).toBeLessThanOrEqual(800 - 43);
    }
  });
});
