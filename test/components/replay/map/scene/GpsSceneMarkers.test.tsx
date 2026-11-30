import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GpsSceneMarkers } from '../../../../../src/components/replay/map/scene/GpsSceneMarkers.js';
import type { CornerMarkerPoint } from '../../../../../src/components/replay/map/scene/GpsSceneMarkers.js';
import type { PedalMarkerPoint } from '../../../../../src/components/replay/map/gpsTrackMapTypes.js';

function cornerPosition(element: HTMLElement) {
  const transform = element.lastElementChild?.getAttribute('transform') ?? '';
  const values = transform.match(/translate\(([-\d.]+),\s*([-\d.]+)\)/);
  return { x: Number(values?.[1]), y: Number(values?.[2]) };
}

describe('GpsSceneMarkers', () => {
  it.each([0.6, 1, 4.5])('clears circuit lines and DIGI badges at %sx zoom', zoom => {
    const scale = 1 / zoom;
    render(<svg><GpsSceneMarkers
      cornerMarkers={[{ cornerNumber: 7, sx: 140, sy: 100, actualSx: 100, actualSy: 100, idx: 0 }]}
      pedalMarkers={[]} zoomLevel={zoom} markerScale={scale}
      trajectories={[[{ sx: 130, sy: 0 }, { sx: 130, sy: 200 }]]}
      markerObstacles={[{ x: 175, y: 100, hw: 17 * scale, hh: 9 * scale }]}
    /></svg>);
    const { x } = cornerPosition(screen.getByTestId('corner-flag-7'));
    const radius = 13.5 * scale;
    expect(Math.abs(x - 130) - radius).toBeGreaterThanOrEqual(14 * scale);
    expect(Math.abs(x - 175) - 17 * scale - radius).toBeGreaterThanOrEqual(14 * scale);
  });

  it('separates overview labels while keeping the selected corner visible', () => {
    const corners: CornerMarkerPoint[] = [
      { cornerNumber: 1, sx: 100, sy: 100, idx: 0, actualSx: 100, actualSy: 100 },
      { cornerNumber: 2, sx: 120, sy: 100, idx: 1, actualSx: 120, actualSy: 100 },
    ];
    const { rerender } = render(<svg><GpsSceneMarkers cornerMarkers={corners} selectedCornerNumber={2}
      pedalMarkers={[]} markerScale={1} /></svg>);
    const first = cornerPosition(screen.getByTestId('corner-flag-1'));
    const second = cornerPosition(screen.getByTestId('corner-flag-2'));
    expect(Math.hypot(first.x - second.x, first.y - second.y)).toBeGreaterThan(44);
    expect(screen.getByTestId('corner-flag-2')).toBeInTheDocument();
    rerender(<svg><GpsSceneMarkers cornerMarkers={corners} selectedCornerNumber={2}
      pedalMarkers={[]} markerScale={.25} /></svg>);
    expect(screen.getByTestId('corner-flag-1')).toBeInTheDocument();
    expect(screen.getByTestId('corner-flag-2')).toBeInTheDocument();
  });

  const mockCorner: CornerMarkerPoint = {
    cornerNumber: 1,
    sx: 140,
    sy: 140,
    idx: 10,
    actualSx: 100,
    actualSy: 100,
  };

  const mockPedals: PedalMarkerPoint[] = [
    { cornerNumber: 1, kind: 'brake', sx: 80, sy: 80, nx: 0, ny: 1 },
    { cornerNumber: 1, kind: 'throttle', sx: 110, sy: 110, nx: 0, ny: 1 },
  ];

  it('renders corner marker with world-coordinate tether line and invokes callbacks on click', () => {
    const onSelectCornerNumber = vi.fn();
    const onSelectIndex = vi.fn();

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={[mockCorner]}
          pedalMarkers={[]}
          onSelectCornerNumber={onSelectCornerNumber}
          onSelectIndex={onSelectIndex}
        />
      </svg>
    );

    const cornerGroup = container.querySelector('[data-testid="corner-flag-1"]');
    expect(cornerGroup).toBeInTheDocument();

    // The shortened tether retains the apex anchor and original direction.
    const tether = cornerGroup?.querySelector('line');
    const x = Number(tether?.getAttribute('x1'));
    const y = Number(tether?.getAttribute('y1'));
    expect(x).toBe(y);
    expect(Math.hypot(x - 100, y - 100)).toBeCloseTo(32);
    expect(tether).toHaveAttribute('x2', '100');
    expect(tether).toHaveAttribute('y2', '100');
    expect(tether).toHaveAttribute('vector-effect', 'non-scaling-stroke');

    // Clicking fires selection callbacks
    fireEvent.click(cornerGroup!);
    expect(onSelectCornerNumber).toHaveBeenCalledWith(1);
    expect(onSelectIndex).toHaveBeenCalledWith(10);
  });

  it('renders primary brake in vibrant rose (#f43f5e) and throttle in emerald (#10b981)', () => {
    const { container } = render(
      <svg>
        <GpsSceneMarkers
          pedalMarkers={mockPedals}
        />
      </svg>
    );

    const brakeGroup = container.querySelector('[data-testid="pedal-marker-brake-1"]');
    const throttleGroup = container.querySelector('[data-testid="pedal-marker-throttle-1"]');

    const brakeLine = brakeGroup?.querySelector('line[stroke="#EF4444"]');
    const throttleLine = throttleGroup?.querySelector('line[stroke="#10B981"]');

    expect(brakeLine).toBeInTheDocument();
    expect(throttleLine).toBeInTheDocument();

    expect(brakeGroup?.querySelector('text')?.textContent).toBe('B');
    expect(throttleGroup?.querySelector('text')?.textContent).toBe('T');
  });

  it('renders baseline pedal markers with red tint (#F87171) for brake and green tint (#4ADE80) for throttle with enlarged r=9.5 badge', () => {
    const baselinePedals: PedalMarkerPoint[] = [
      { cornerNumber: 1, kind: 'brake', sx: 80, sy: 80, nx: 0, ny: 1, isBaseline: true },
      { cornerNumber: 1, kind: 'throttle', sx: 110, sy: 110, nx: 0, ny: 1, isBaseline: true },
    ];

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          pedalMarkers={baselinePedals}
        />
      </svg>
    );

    const baseBrake = container.querySelector('[data-testid="pedal-marker-baseline-brake-1"]');
    const baseThrottle = container.querySelector('[data-testid="pedal-marker-baseline-throttle-1"]');

    // Baseline Brake uses soft coral-red tint #F87171 with dashed styling
    const brakeLine = baseBrake?.querySelector('line[stroke="#F87171"][stroke-dasharray="4 3"]');
    expect(brakeLine).toBeInTheDocument();

    // Baseline Throttle uses spring-green tint #4ADE80 with dashed styling
    const throttleLine = baseThrottle?.querySelector('line[stroke="#4ADE80"][stroke-dasharray="4 3"]');
    expect(throttleLine).toBeInTheDocument();

    // Badges use enlarged r=9.5 and font-size 10.5
    const badgeCircle = baseThrottle?.querySelector('circle[r="9.5"]');
    expect(badgeCircle).toBeInTheDocument();
    expect(badgeCircle).toHaveAttribute('stroke-dasharray', '3.5 2.5');

    const badgeText = baseThrottle?.querySelector('text');
    expect(badgeText).toHaveAttribute('font-size', '10.5');
  });

  it('moves a turn label clear of the pedal badge instead of overlapping it', () => {
    // Corner marker placed at (100, 126)
    const collidingCorner: CornerMarkerPoint = {
      cornerNumber: 2,
      sx: 100,
      sy: 126,
      idx: 5,
      actualSx: 100,
      actualSy: 100,
    };

    // Pedal marker at (100, 100) with normal nx=0, ny=1.
    // Default tag placement (+ny) puts tag at (100, 100 + 26 = 126), directly on the corner marker (distance 0px)!
    const pedal: PedalMarkerPoint = {
      cornerNumber: 2,
      kind: 'throttle',
      sx: 100,
      sy: 100,
      nx: 0,
      ny: 1,
    };

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={[collidingCorner]}
          pedalMarkers={[pedal]}
        />
      </svg>
    );

    const pedalGroup = container.querySelector('[data-testid="pedal-marker-throttle-2"]');
    const badgeGroup = pedalGroup?.querySelector('circle[r="9.5"]')?.parentElement;
    const transform = badgeGroup!.getAttribute('transform')!;
    const match = transform.match(/translate\(([-0-9.]+),\s*([-0-9.]+)\)/);
    const tagY = Number(match![2]);

    const cornerY = Number(container.querySelector('[data-testid="corner-flag-2"] line')?.getAttribute('y1'));
    expect(Math.abs(tagY - cornerY)).toBeGreaterThan(37);
  });

  it('adapts corner marker proximity when zoomed so it stays close to the corner without drifting far away', () => {
    // Corner with natural world offset at distance 50 from apex (100, 100) -> (150, 100)
    const corner: CornerMarkerPoint = {
      cornerNumber: 3,
      sx: 150,
      sy: 100,
      idx: 8,
      actualSx: 100,
      actualSy: 100,
    };

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={[corner]}
          pedalMarkers={[]}
          zoomLevel={4.5}
          markerScale={1 / 4.5}
        />
      </svg>
    );

    const cornerGroup = container.querySelector('[data-testid="corner-flag-3"]');
    const tether = cornerGroup?.querySelector('line');
    const x1 = Number(tether?.getAttribute('x1'));

    // Without adaptive proximity, x1 would be 150 (dist = 50 world units = 225 screen px at 4.5x).
    // The badge stays 32 screen units from the apex even at 4.5x zoom.
    expect((x1 - 100) * 4.5).toBeCloseTo(32, 0);
  });

  it('dims non-selected corners instead of removing them when a corner is selected', () => {
    const onSelectCornerNumber = vi.fn();
    const onSelectIndex = vi.fn();
    const corners: CornerMarkerPoint[] = [
      { cornerNumber: 1, sx: 50, sy: 50, idx: 5, actualSx: 50, actualSy: 50 },
      { cornerNumber: 2, sx: 100, sy: 100, idx: 10, actualSx: 100, actualSy: 100 },
    ];
    const pedals: PedalMarkerPoint[] = [
      { cornerNumber: 1, kind: 'brake', sx: 45, sy: 45 },
      { cornerNumber: 2, kind: 'brake', sx: 95, sy: 95 },
    ];

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={corners}
          pedalMarkers={pedals}
          selectedCornerNumber={2}
          dimNonSelectedTrack={true}
          onSelectCornerNumber={onSelectCornerNumber}
          onSelectIndex={onSelectIndex}
        />
      </svg>
    );

    // Selected corner 2 has full opacity 1, non-selected corner 1 is dimmed (opacity 0.6) but not removed
    const corner1 = container.querySelector('[data-testid="corner-flag-1"]');
    const corner2 = container.querySelector('[data-testid="corner-flag-2"]');
    expect(corner1).toBeInTheDocument();
    expect(corner2).toBeInTheDocument();
    expect(corner1).toHaveAttribute('opacity', '0.6');
    expect(corner2).toHaveAttribute('opacity', '1');
    expect(screen.getByText('T1')).toBeInTheDocument();
    expect(screen.getByText('T2')).toBeInTheDocument();

    // Dimmed corner is still clickable
    fireEvent.click(corner1!);
    expect(onSelectCornerNumber).toHaveBeenCalledWith(1);
    expect(onSelectIndex).toHaveBeenCalledWith(5);

    // Pedal markers for non-selected corners remain filtered to keep corner analysis uncluttered
    expect(container.querySelector('[data-testid="pedal-marker-brake-2"]')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="pedal-marker-brake-1"]')).not.toBeInTheDocument();
  });

  it('dims non-selected apex markers when showCornerFlags is false and a corner is selected', () => {
    const corners: CornerMarkerPoint[] = [
      { cornerNumber: 1, sx: 50, sy: 50, idx: 5, actualSx: 50, actualSy: 50 },
      { cornerNumber: 2, sx: 100, sy: 100, idx: 10, actualSx: 100, actualSy: 100 },
    ];

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={corners}
          pedalMarkers={[]}
          showCornerFlags={false}
          selectedCornerNumber={2}
        />
      </svg>
    );

    const apex1 = container.querySelector('[data-testid="apex-marker-1"]');
    const apex2 = container.querySelector('[data-testid="apex-marker-2"]');
    expect(apex1).toBeInTheDocument();
    expect(apex2).toBeInTheDocument();
    expect(apex1).toHaveAttribute('opacity', '0.6');
    expect(apex2).toHaveAttribute('opacity', '1');
  });

  it('renders dedicated APEX identification badge and guide line when showCornerFlags is false', () => {
    const corner: CornerMarkerPoint = {
      cornerNumber: 4,
      sx: 120,
      sy: 80,
      idx: 12,
      actualSx: 100,
      actualSy: 100,
    };

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={[corner]}
          pedalMarkers={[]}
          showCornerFlags={false}
        />
      </svg>
    );

    // Should NOT render balloon flag with T4
    expect(container.querySelector('[data-testid="corner-flag-4"]')).not.toBeInTheDocument();
    expect(screen.queryByText('T4')).not.toBeInTheDocument();

    // Should render APEX identification marker
    const apexGroup = container.querySelector('[data-testid="apex-marker-4"]');
    expect(apexGroup).toBeInTheDocument();
    expect(screen.getByText('APEX')).toBeInTheDocument();

    // Should have apex circle on track scaled to constant screen size (zoom agnostic)
    const apexCircle = apexGroup?.querySelector('circle[fill="#F43F5E"]');
    expect(apexCircle).toBeInTheDocument();
    expect(apexCircle?.parentElement).toHaveAttribute('transform', expect.stringContaining('scale(1)'));
    const tether = apexGroup?.querySelector('line[stroke-dasharray="2.5 2"]');
    expect(tether).toBeInTheDocument();
  });

  it('renders zoom-agnostic apex red dot scaled by markerScale', () => {
    const corner: CornerMarkerPoint = {
      cornerNumber: 3,
      sx: 100,
      sy: 100,
      idx: 5,
      actualSx: 100,
      actualSy: 100,
    };

    const { container } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={[corner]}
          pedalMarkers={[]}
          showCornerFlags={false}
          markerScale={0.25}
        />
      </svg>
    );

    const apexGroup = container.querySelector('[data-testid="apex-marker-3"]');
    const apexCircle = apexGroup?.querySelector('circle[fill="#F43F5E"]');
    expect(apexCircle?.parentElement).toHaveAttribute('transform', 'translate(100, 100) scale(0.25)');
  });

  it('culls corner flags and pedal markers that are outside the viewBox', () => {
    const corners: CornerMarkerPoint[] = [
      { cornerNumber: 1, sx: 100, sy: 100, idx: 0, actualSx: 100, actualSy: 100 },
      { cornerNumber: 2, sx: 800, sy: 800, idx: 1, actualSx: 800, actualSy: 800 },
    ];
    const pedals: PedalMarkerPoint[] = [
      { cornerNumber: 1, kind: 'brake', sx: 100, sy: 100, nx: 0, ny: 1 },
      { cornerNumber: 2, kind: 'brake', sx: 800, sy: 800, nx: 0, ny: 1 },
    ];

    const { rerender } = render(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={corners}
          pedalMarkers={pedals}
          viewBox="50 50 100 100"
          markerScale={0.5}
        />
      </svg>
    );

    // Corner 1 is inside viewBox, Corner 2 is far outside
    expect(screen.getByTestId('corner-flag-1')).toBeInTheDocument();
    expect(screen.queryByTestId('corner-flag-2')).toBeNull();

    // Rerender with viewBox covering corner 2
    rerender(
      <svg>
        <GpsSceneMarkers
          cornerMarkers={corners}
          pedalMarkers={pedals}
          viewBox="750 750 100 100"
          markerScale={0.5}
        />
      </svg>
    );

    expect(screen.queryByTestId('corner-flag-1')).toBeNull();
    expect(screen.getByTestId('corner-flag-2')).toBeInTheDocument();
  });

  it('renders primary and baseline minimum speed markers with sky styling and M badge', () => {
    const minSpeedPedals: PedalMarkerPoint[] = [
      { cornerNumber: 1, kind: 'minSpeed', distM: 120, apexDistM: 120, speedKmh: 88, sx: 100, sy: 100, nx: 0, ny: 1, isBaseline: false },
      { cornerNumber: 1, kind: 'minSpeed', distM: 126, apexDistM: 126, speedKmh: 84, sx: 130, sy: 100, nx: 0, ny: 1, isBaseline: true },
    ];

    const { container } = render(
      <svg>
        <GpsSceneMarkers pedalMarkers={minSpeedPedals} />
      </svg>
    );

    const primaryMin = container.querySelector('[data-testid="pedal-marker-minSpeed-1"]');
    const baselineMin = container.querySelector('[data-testid="pedal-marker-baseline-minSpeed-1"]');
    expect(primaryMin?.querySelector('line[stroke="#38BDF8"]')).toBeInTheDocument();
    expect(baselineMin?.querySelector('line[stroke="#7DD3FC"][stroke-dasharray="4 3"]')).toBeInTheDocument();
    expect(primaryMin?.querySelector('text')?.textContent).toBe('M');
    expect(baselineMin?.querySelector('text')?.textContent).toBe('M');
  });

  it('shows hover tooltip with speed, distance from apex, and compare differences on pointer hover', () => {
    const comparePedals: PedalMarkerPoint[] = [
      {
        cornerNumber: 1,
        cornerLabel: 'T1',
        kind: 'brake',
        distM: 132,
        apexDistM: 200,
        speedKmh: 214,
        compareDistDeltaM: 12,
        compareSpeedDeltaKmh: 4,
        isBaseline: false,
        isCompareMode: true,
        sx: 100,
        sy: 100,
        nx: 0,
        ny: 1,
      },
      {
        cornerNumber: 1,
        cornerLabel: 'T1',
        kind: 'minSpeed',
        distM: 200,
        apexDistM: 200,
        speedKmh: 86,
        compareDistDeltaM: -6,
        compareSpeedDeltaKmh: 3,
        isBaseline: true,
        isCompareMode: true,
        sx: 180,
        sy: 100,
        nx: 0,
        ny: 1,
      },
    ];

    const { container } = render(
      <svg>
        <GpsSceneMarkers pedalMarkers={comparePedals} viewBox="0 0 800 800" />
      </svg>
    );

    expect(screen.queryByTestId('pedal-marker-tooltip')).toBeNull();

    const brakeBadge = container.querySelector('[data-testid="pedal-marker-brake-1"] g')!;
    fireEvent.pointerEnter(brakeBadge);

    const tooltip = screen.getByTestId('pedal-marker-tooltip');
    expect(tooltip.textContent).toContain('My Brake · T1');
    expect(tooltip.textContent).toContain('214 km/h');
    expect(tooltip.textContent).toContain('+4 km/h');
    expect(tooltip.textContent).toContain('68m before apex');
    expect(tooltip.textContent).toContain('vs Compare');
    expect(tooltip.textContent).toContain('+12m later');

    fireEvent.pointerLeave(brakeBadge);
    expect(screen.queryByTestId('pedal-marker-tooltip')).toBeNull();

    const baselineMinBadge = container.querySelector('[data-testid="pedal-marker-baseline-minSpeed-1"] g')!;
    fireEvent.pointerEnter(baselineMinBadge);

    const baselineTooltip = screen.getByTestId('pedal-marker-tooltip');
    expect(baselineTooltip.textContent).toContain('Compare Min Speed · T1');
    expect(baselineTooltip.textContent).toContain('200m');
    expect(baselineTooltip.textContent).toContain('86 km/h');
    expect(baselineTooltip.textContent).toContain('+3 km/h');
    expect(baselineTooltip.textContent).toContain('At apex');
    expect(baselineTooltip.textContent).toContain('vs My Lap');
    expect(baselineTooltip.textContent).toContain('-6m earlier');
  });
});


