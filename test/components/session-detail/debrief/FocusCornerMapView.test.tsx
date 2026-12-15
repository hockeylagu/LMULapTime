import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FocusCornerMap } from '../../../../src/components/session-detail/debrief/FocusCornerMap.js';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';

// A 100 m square, one point a metre: 400 m a lap.
const side = (from: [number, number], step: [number, number]) =>
  Array.from({ length: 100 }, (_, i): [number, number] => [from[0] + step[0] * i, from[1] + step[1] * i]);
const centerline = [...side([0, 0], [1, 0]), ...side([100, 0], [0, 1]), ...side([100, 100], [-1, 0]), ...side([0, 100], [0, -1])];
vi.mock('../../../../src/components/replay/map/useTrackBoundaryGeometry.js', () => ({
  useTrackBoundaryGeometry: () => ({ trackGeometry: {
    layoutKey: 'square', centerline, leftBoundary: [], rightBoundary: [],
    bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100, spanX: 100, spanZ: 100 },
  } }),
}));

const layout: LayoutCorners = {
  kind: 'sequences', startStationM: 0, lengthM: 400,
  turns: [{ id: 1, label: 'T1', apexM: 100 }, { id: 3, label: 'T3', apexM: 300 }],
  corners: [{ id: 1, label: 'SQ1', title: 'T1', startM: 50, apexM: 100, endM: 250 }, { id: 3, label: 'SQ2', title: 'T3', startM: 250, apexM: 300, endM: 450 }],
};
const focus = [{ cornerId: 1, name: 'T1', turnId: 1 }, { cornerId: 3, name: 'T3', turnId: 3 }];

const corners = () => screen.getAllByTestId('focus-map-corner');

describe('FocusCornerMap', () => {
  it('brings out the corner whose row title is pointed at, paints it on top, and fades the other', () => {
    const { rerender } = render(<FocusCornerMap layoutKey="square" layout={layout} focus={focus} active={null} />);
    expect(corners().map(corner => corner.getAttribute('class'))).toEqual(['transition-opacity ', 'transition-opacity ']);
    rerender(<FocusCornerMap layoutKey="square" layout={layout} focus={focus} active={3} />);
    expect(corners().map(corner => [corner.dataset.active ?? null, corner.classList.contains('opacity-30')])).toEqual([[null, true], ['true', false]]);
    // Highlighting the first corner paints it last so its stretch and tag stay on top.
    rerender(<FocusCornerMap layoutKey="square" layout={layout} focus={focus} active={1} />);
    expect(corners().map(corner => [corner.textContent, corner.dataset.active ?? null, corner.classList.contains('opacity-30')])).toEqual([
      ['T3', null, true],
      ['T1', 'true', false],
    ]);
  });
});
