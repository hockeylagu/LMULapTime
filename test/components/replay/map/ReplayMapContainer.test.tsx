import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SessionDataContext } from '../../../../src/api/sessionDataContext.js';
import { ReplayMapContainer } from '../../../../src/components/replay/map/ReplayMapContainer.js';
import { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { CornerSegmentComparison } from '../../../../src/utils/cornerAnalysis/types.js';

vi.mock('../../../../src/components/replay/view3d/laps/Replay3DView.js', () => ({
  default: ({ onReturnTo2D, isExpanded, onToggleExpanded }: { onReturnTo2D: () => void; isExpanded?: boolean; onToggleExpanded?: (e: boolean) => void }) => (
    <div data-testid="mock-3d-view" data-map-expanded={isExpanded ? '' : undefined}>
      <button type="button" aria-label="Switch to 2D view" onClick={onReturnTo2D}>2D</button>
      <button type="button" aria-label={isExpanded ? 'Exit full screen (Esc)' : 'Full screen map'}
        onClick={() => onToggleExpanded?.(!isExpanded)}>FS</button>
    </div>
  ),
}));

describe('ReplayMapContainer', () => {
  const trajectory: ReplayTrajectoryData = {
    replayName: 'Test_Replay.vcr',
    pointsCount: 3,
    points: [
      { x: 0, y: 0, z: 0, rotY: 0, speedKmh: 180, throttle: 100, brake: 0, timeSec: 0 },
      { x: 10, y: 0, z: 0, rotY: 0, speedKmh: 90, throttle: 0, brake: 80, timeSec: 0.5 },
      { x: 20, y: 0, z: 0, rotY: 0, speedKmh: 160, throttle: 100, brake: 0, timeSec: 1 },
    ],
    bounds: { minX: 0, maxX: 20, minZ: 0, maxZ: 0, spanX: 20, spanZ: 0 },
  };

  const corners: CornerSegmentComparison[] = [
    {
      type: 'corner',
      segmentIndex: 0,
      cornerNumber: 1,
      entryDistM: 0,
      minDistM: 10,
      exitDistM: 20,
      lengthM: 20,
      primaryTimeSec: 1,
      primaryEntrySpeedKmh: 180,
      baselineEntrySpeedKmh: 180,
      entrySpeedDeltaKmh: 0,
      primaryMinSpeedKmh: 90,
      baselineMinSpeedKmh: 90,
      minSpeedDeltaKmh: 0,
      primaryExitSpeedKmh: 160,
      baselineExitSpeedKmh: 160,
      exitSpeedDeltaKmh: 0,
      primaryBrakingDistM: null,
      baselineBrakingDistM: null,
      brakingPointDeltaM: null,
      primaryThrottleOnDistM: null,
      baselineThrottleOnDistM: null,
      throttleOnDeltaM: null,
      timeDeltaSec: 0,
    },
  ];

  const mockTrackGeometry = {
    layoutKey: 'monza_gp',
    circuitId: 'monza',
    layoutId: 'gp',
    trackVenue: 'Autodromo Nazionale Monza',
    trackCourse: 'Autodromo Nazionale Monza',
    lengthM: 5787,
    bounds: { minX: 80, maxX: 220, minZ: 180, maxZ: 260, spanX: 140, spanZ: 80 },
    leftBoundary: [
      [90, 190],
      [140, 210],
    ] as Array<[number, number]>,
    rightBoundary: [
      [110, 210],
      [160, 230],
    ] as Array<[number, number]>,
    centerline: [
      [100, 200],
      [150, 220],
      [200, 240],
    ] as Array<[number, number]>,
  };

  const baseProps = {
    trajectory,
    currentIndex: 0,
    onSelectIndex: vi.fn(),
    colorBy: 'speed' as const,
    isCompareMode: false,
    trackGeometry: mockTrackGeometry,
  };

  it('offers Gain / Loss on the regular map and in fullscreen when comparing', () => {
    const onChangeColorBy = vi.fn();
    const { rerender } = render(<ReplayMapContainer {...baseProps} onChangeColorBy={onChangeColorBy} />);
    expect(screen.queryByRole('button', { name: 'Gain / Loss' })).not.toBeInTheDocument();
    rerender(<ReplayMapContainer {...baseProps} colorBy="gainLoss" onChangeColorBy={onChangeColorBy}
      isCompareMode baselineTrajectory={trajectory} />);
    const regular = screen.getByRole('button', { name: 'Gain / Loss' });
    expect(regular).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(regular);
    expect(onChangeColorBy).toHaveBeenCalledWith('default');
    fireEvent.click(screen.getByRole('button', { name: 'Full screen map' }));
    const fullscreen = screen.getByTestId('gps-map-mode-bar');
    expect(fullscreen.textContent).toContain('Gain / Loss');
  });

  it('renders the map with corner flags when corners exist', () => {
    render(<ReplayMapContainer {...baseProps} corners={corners} selectedCornerNumber={null} />);
    expect(screen.getByTestId('gps-circuit-minimap')).toBeInTheDocument();
  });

  it('deselects the active heat map on the regular map and hides its legend', () => {
    const onChangeColorBy = vi.fn();
    const { rerender } = render(<ReplayMapContainer {...baseProps} onChangeColorBy={onChangeColorBy} />);
    fireEvent.click(screen.getByRole('button', { name: 'Speed' }));
    expect(onChangeColorBy).toHaveBeenCalledWith('default');
    rerender(<ReplayMapContainer {...baseProps} colorBy="default" onChangeColorBy={onChangeColorBy} />);
    expect(screen.getByRole('button', { name: 'Speed' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Speed:')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Speed' }));
    expect(onChangeColorBy).toHaveBeenLastCalledWith('speed');
  });

  it('highlights the selected corner and renders the apex marker on the map', () => {
    const { container } = render(<ReplayMapContainer {...baseProps} corners={corners} selectedCornerNumber={1} />);
    expect(container.querySelector('[data-testid="apex-marker-1"]')).toBeInTheDocument();
    expect(screen.getByTestId('gps-circuit-minimap')).toBeInTheDocument();
  });

  it('offers pedal points only in Layers and disables them without detected pedal points', () => {
    render(<ReplayMapContainer {...baseProps} corners={[]} />);
    expect(screen.queryByRole('button', { name: /Pedal Points/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(screen.getByRole('checkbox', { name: 'Pedal Points' })).toBeDisabled();
  });

  it('renders minimum speed points alongside brake and throttle points in single and compare modes', () => {
    const compareCorners: CornerSegmentComparison[] = [{
      ...corners[0],
      primaryBrakingDistM: 4,
      baselineBrakingDistM: 2,
      minDistM: 10,
      baselineMinDistM: 12,
      primaryThrottleOnDistM: 16,
      baselineThrottleOnDistM: 18,
    }];
    const { container } = render(
      <ReplayMapContainer {...baseProps} corners={compareCorners} isCompareMode={true} baselineTrajectory={trajectory} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pedal Points' }));
    expect(container.querySelector('[data-testid="pedal-marker-minSpeed-1"]')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="pedal-marker-baseline-minSpeed-1"]')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="pedal-marker-brake-1"]')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="pedal-marker-throttle-1"]')).toBeInTheDocument();
  });

  it('toggles pedal points state when clicked', () => {
    render(<ReplayMapContainer {...baseProps} corners={[{ ...corners[0], primaryBrakingDistM: 5 }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const pedalBtn = screen.getByRole('checkbox', { name: 'Pedal Points' });
    expect(pedalBtn).not.toBeChecked();
    fireEvent.click(pedalBtn);
    expect(pedalBtn).toBeChecked();
    fireEvent.keyDown(pedalBtn, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Full screen map' }));
    expect(screen.queryByRole('button', { name: 'Pedal Points' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(screen.getByRole('checkbox', { name: 'Pedal Points' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pedal Points' }));
    expect(screen.getByRole('checkbox', { name: 'Pedal Points' })).not.toBeChecked();
  });

  it('renders Pedal as the first color mode button before Speed', () => {
    const onChangeColorBy = vi.fn();
    render(<ReplayMapContainer {...baseProps} onChangeColorBy={onChangeColorBy} />);
    const buttons = screen.getAllByRole('button');
    const colorModeButtons = buttons.filter(b => b.textContent === 'Pedal' || b.textContent === 'Speed');
    expect(colorModeButtons.map(b => b.textContent)).toEqual(['Pedal', 'Speed']);
  });

  it('shows synchronized estimated grip utilization below the map', () => {
    const points = trajectory.points.map((point, index) => ({
      ...point,
      accelLatG: index === 1 ? 2.8 : 0,
      accelLonG: 0,
      tireSlipPct: index === 1 ? 20 : 0,
    }));

    render(
      <ReplayMapContainer
        {...baseProps}
        trajectory={{ ...trajectory, points }}
        currentIndex={1}
        currentPoint={points[1]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show friction circle' }));
    expect(screen.getByLabelText('Estimated friction circle')).toHaveTextContent('100%');
    expect(screen.getByLabelText('Estimated friction circle')).toHaveTextContent('AT LIMIT');
  });

  it('toggles the friction circle from the map toolbar', () => {
    render(<ReplayMapContainer {...baseProps} />);

    const toggle = screen.getByRole('button', { name: 'Show friction circle' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByLabelText('Estimated friction circle')).not.toBeInTheDocument();
    expect(screen.queryByText('Circuit Map & Racing Line')).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(screen.getByRole('button', { name: 'Hide friction circle' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Estimated friction circle')).toBeInTheDocument();
  });

  it('renders Primary and Baseline toggle buttons without eye icons and toggles line fading', () => {
    render(<ReplayMapContainer {...baseProps} isCompareMode={true} baselineTrajectory={trajectory} />);

    const mineBtn = screen.getByRole('button', { name: 'Fade primary line' });
    const baselineBtn = screen.getByRole('button', { name: 'Fade baseline line' });

    expect(mineBtn).toBeInTheDocument();
    expect(baselineBtn).toBeInTheDocument();
    expect(mineBtn).toHaveAttribute('title', 'Fade primary line');
    expect(baselineBtn).toHaveAttribute('title', 'Fade baseline line');

    // Click Primary button to fade
    fireEvent.click(mineBtn);
    expect(mineBtn).toHaveAttribute('title', 'Restore primary line');

    // Click again to restore
    fireEvent.click(mineBtn);
    expect(mineBtn).toHaveAttribute('title', 'Fade primary line');

    // Click Baseline button to fade
    fireEvent.click(baselineBtn);
    expect(baselineBtn).toHaveAttribute('title', 'Restore baseline line');
  });

  it('switches between 2D and 3D in fullscreen via the button HUD while maintaining fullscreen', async () => {
    render(<ReplayMapContainer {...baseProps} />);
    // Expand to fullscreen
    fireEvent.click(screen.getByRole('button', { name: 'Full screen map' }));
    expect(screen.getByRole('button', { name: /Exit full screen/i })).toBeInTheDocument();

    // Click 3D in the button HUD
    const to3DBtn = screen.getByRole('button', { name: 'Switch to 3D view' });
    expect(to3DBtn).toHaveTextContent('3D');
    fireEvent.click(to3DBtn);

    // Now 3D view should be loading or active, still in fullscreen
    expect(await screen.findByRole('button', { name: 'Switch to 2D view' })).toBeInTheDocument();
    const to2DBtn = screen.getByRole('button', { name: 'Switch to 2D view' });
    expect(to2DBtn).toHaveTextContent('2D');
    expect(screen.getByRole('button', { name: /Exit full screen/i })).toBeInTheDocument();

    // Click 2D in the button HUD to switch back to 2D
    fireEvent.click(to2DBtn);
    expect(screen.getByRole('button', { name: 'Switch to 3D view' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exit full screen/i })).toBeInTheDocument();
  });

  it('keeps the 3D view loaded and hidden while back in 2D', async () => {
    render(<ReplayMapContainer {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to 3D view' }));
    const view = await screen.findByTestId('mock-3d-view');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to 2D view' }));
    expect(view).toBeInTheDocument();
    expect(view.closest('[hidden]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to 3D view' }));
    expect(screen.getByTestId('mock-3d-view')).toBe(view); // The same view, not built again.
    expect(view.closest('[hidden], [inert]')).toBeNull();
  });

  it('notifies onChangeView and respects controlled view prop', async () => {
    const onChangeView = vi.fn();
    const { rerender } = render(<ReplayMapContainer {...baseProps} view="2d" onChangeView={onChangeView} />);

    const to3DBtn = screen.getByRole('button', { name: 'Switch to 3D view' });
    fireEvent.click(to3DBtn);
    expect(onChangeView).toHaveBeenCalledWith('3d');

    rerender(<ReplayMapContainer {...baseProps} view="3d" onChangeView={onChangeView} />);
    expect(await screen.findByRole('button', { name: 'Switch to 2D view' })).toBeInTheDocument();
    const to2DBtn = screen.getByRole('button', { name: 'Switch to 2D view' });
    fireEvent.click(to2DBtn);
    expect(onChangeView).toHaveBeenCalledWith('2d');
  });

  it('offers no 3D view without the track data package and says what is missing', () => {
    render(
      <SessionDataContext.Provider value={{ revision: 0, scan: null, packageState: 'absent' }}>
        <ReplayMapContainer trajectory={{ ...trajectory, stationSource: 'odometer' }} colorBy="speed" isCompareMode={false} currentIndex={0} onSelectIndex={vi.fn()} />
      </SessionDataContext.Provider>
    );
    expect(screen.queryByRole('button', { name: /3D view/ })).toBeNull();
    expect(screen.getByText(/need the optional track data package, which is not installed/)).toBeInTheDocument();
  });
});
