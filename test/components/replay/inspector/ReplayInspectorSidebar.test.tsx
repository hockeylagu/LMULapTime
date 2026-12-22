import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SessionDataContext } from '../../../../src/api/sessionDataContext.js';
import { ReplayInspectorSidebar } from '../../../../src/components/replay/inspector/ReplayInspectorSidebar.js';
import { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { CornerSegmentComparison } from '../../../../src/utils/cornerAnalysis/types.js';

const trajectory: ReplayTrajectoryData = {
  replayName: 'test_replay',
  trackLengthM: 1000,
  currentLap: 1,
  pointsCount: 3,
  bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100, spanX: 100, spanZ: 100 },
  points: [
    { x: 0, y: 0, z: 0, rotY: 0, speedKmh: 100, throttle: 100, brake: 0, timeSec: 0 },
    { x: 10, y: 0, z: 10, rotY: 0, speedKmh: 80, throttle: 0, brake: 100, timeSec: 0.5 },
    { x: 20, y: 0, z: 20, rotY: 0, speedKmh: 120, throttle: 100, brake: 0, timeSec: 1.0 },
  ],
};

describe('ReplayInspectorSidebar', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ configured: false }),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const corner: CornerSegmentComparison = {
    type: 'corner',
    segmentIndex: 0,
    cornerNumber: 1,
    entryDistM: 0,
    minDistM: 10,
    exitDistM: 20,
    lengthM: 20,
    primaryTimeSec: 1.0,
    primaryEntrySpeedKmh: 100,
    baselineEntrySpeedKmh: 100,
    entrySpeedDeltaKmh: 0,
    primaryMinSpeedKmh: 80,
    baselineMinSpeedKmh: 80,
    minSpeedDeltaKmh: 0,
    primaryExitSpeedKmh: 120,
    baselineExitSpeedKmh: 120,
    exitSpeedDeltaKmh: 0,
    primaryBrakingDistM: 5,
    baselineBrakingDistM: 5,
    brakingPointDeltaM: 0,
    primaryThrottleOnDistM: 15,
    baselineThrottleOnDistM: 15,
    throttleOnDeltaM: 0,
    timeDeltaSec: 0,
  };

  const baseProps = {
    activeTab: 'corners' as const,
    setActiveTab: vi.fn(),
    cornerCount: 1,
    colorBy: 'pedal' as const,
    setColorBy: vi.fn(),
    isCompareMode: false,
    cornerSubView: 'insight' as const,
    setCornerSubView: vi.fn(),
    trajectory,
    currentIndex: 0,
    setCurrentIndex: vi.fn(),
    cornerSegments: [corner],
    selectedCornerNumber: null,
    handleSelectCorner: vi.fn(),
    baselineLapNumber: null,
    lapSegments: [corner],
    drivers: [],
    selectedDriverSlot: null,
    isSelfAnalysis: true,
    consistencyStats: { lapCount: 0, stats: [], leastConsistent: null },
    cornerConsistencyStats: [],
    cornerConsistencyUnavailableReason: null,
    isCornerConsistencyLoading: false,
    handleSelectBaselineLap: vi.fn(),
    formatLapTime: (s?: number | null) => `${s ?? 0}s`,
    availableConsistencyLaps: [],
    excludedConsistencyLaps: new Set<number>(),
    toggleConsistencyLap: vi.fn(),
  };

  it('renders double panel with GPS map on left and corners table on right when activeTab is corners', () => {
    const { rerender } = render(<ReplayInspectorSidebar {...baseProps} />);

    // Header toggle buttons
    const cornersToggle = screen.getByRole('button', { name: /Corners \(1\)/i });
    expect(cornersToggle).toBeInTheDocument();
    expect(cornersToggle).toHaveAttribute('aria-pressed', 'true');

    // Close button on the same row as the tabs
    expect(screen.getByRole('button', { name: /Close side panel/i })).toBeInTheDocument();

    // Map elements present on the left
    expect(screen.getByTitle('Zoom In (+)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(screen.getByRole('checkbox', { name: 'Pedal Points' })).toBeEnabled();

    // Insight overview present on the right with 3 tabs (Insight, Consistency, Technique)
    expect(screen.getByRole('tab', { name: /Insight/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Consistency/i })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: /Technique/i })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getAllByText('SQ1').length).toBeGreaterThanOrEqual(1);
    rerender(<ReplayInspectorSidebar {...baseProps} isSelfAnalysis={false} isCompareMode baselineTrajectory={trajectory} />);
    expect(screen.getByText(/Biggest losses/i)).toBeInTheDocument();
  });

  it('renders selected sequence Insight and Technique views when a corner is selected', () => {
    const { rerender } = render(<ReplayInspectorSidebar {...baseProps} selectedCornerNumber={1} />);
    expect(screen.getByRole('button', { name: /Back to all sequences/i })).toBeInTheDocument();
    expect(screen.getByText(/Sequence time/i)).toBeInTheDocument();

    rerender(<ReplayInspectorSidebar {...baseProps} cornerSubView="technique" selectedCornerNumber={1} />);
    expect(screen.getByText('Entry · before minimum speed')).toBeInTheDocument();
    expect(screen.getByText('Rotation')).toBeInTheDocument();
    expect(screen.getByText('Exit · after minimum speed')).toBeInTheDocument();
  });

  it('toggles corners panel closed (back to map) when active corners toggle is clicked', () => {
    const setActiveTab = vi.fn();
    render(<ReplayInspectorSidebar {...baseProps} setActiveTab={setActiveTab} />);

    fireEvent.click(screen.getByRole('button', { name: /Corners \(1\)/i }));
    expect(setActiveTab).toHaveBeenCalledWith('map');
  });

  it('closes side panel without clearing corner selection when close (X) button on tabs row is clicked', () => {
    const setActiveTab = vi.fn();
    const handleSelectCorner = vi.fn();
    render(
      <ReplayInspectorSidebar
        {...baseProps}
        selectedCornerNumber={1}
        setActiveTab={setActiveTab}
        handleSelectCorner={handleSelectCorner}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Close side panel/i }));
    expect(setActiveTab).toHaveBeenCalledWith('map');
    expect(handleSelectCorner).not.toHaveBeenCalled();
  });

  it('renders single panel with GPS map only when activeTab is map', () => {
    render(<ReplayInspectorSidebar {...baseProps} activeTab="map" />);

    expect(screen.getByTitle('Zoom In (+)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Close side panel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: /Corner panel views/i })).not.toBeInTheDocument();
  });

  it('keeps the same map (and its 3D view) through the Corners tab', () => {
    const { rerender } = render(<ReplayInspectorSidebar {...baseProps} activeTab="map" />);
    const map = screen.getByTitle('Zoom In (+)');
    rerender(<ReplayInspectorSidebar {...baseProps} activeTab="corners" />);
    expect(screen.getByTitle('Zoom In (+)')).toBe(map);
    rerender(<ReplayInspectorSidebar {...baseProps} activeTab="map" />);
    expect(screen.getByTitle('Zoom In (+)')).toBe(map);
  });

  it('switches between Insight, Consistency, and Technique tabs in corners panel', () => {
    const setCornerSubView = vi.fn();
    render(<ReplayInspectorSidebar {...baseProps} setCornerSubView={setCornerSubView} />);

    fireEvent.click(screen.getByRole('tab', { name: /Consistency/i }));
    expect(setCornerSubView).toHaveBeenCalledWith('consistency');

    fireEvent.click(screen.getByRole('tab', { name: /Technique/i }));
    expect(setCornerSubView).toHaveBeenCalledWith('technique');

    fireEvent.click(screen.getByRole('tab', { name: /Insight/i }));
    expect(setCornerSubView).toHaveBeenCalledWith('insight');
  });

  it('renders short sequence picker on Technique tab when no corner is selected', () => {
    render(<ReplayInspectorSidebar {...baseProps} cornerSubView="technique" />);
    expect(screen.getByText(/Select a sequence to inspect its technique/i)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /Sequence picker/i })).toBeInTheDocument();
  });

  it('renders ConsistencyPanel when cornerSubView is consistency', () => {
    render(
      <ReplayInspectorSidebar
        {...baseProps}
        cornerSubView="consistency"
        consistencyStats={{ lapCount: 3, stats: [], leastConsistent: null }}
        cornerConsistencyStats={[]}
        cornerConsistencyUnavailableReason={null}
      />
    );

    expect(screen.getByText(/Time spread/i)).toBeInTheDocument();
  });

  it('shows the sector consistency alone without the track data package', () => {
    render(
      <SessionDataContext.Provider value={{ revision: 0, scan: null, packageState: 'absent' }}>
        <ReplayInspectorSidebar {...baseProps} cornerSubView="consistency" cornerCount={0} cornerSegments={[]}
          consistencyStats={{ lapCount: 3, stats: [{ key: 's1', label: 'Sector 1', count: 3, avgSec: 30, stdDevSec: 0.123 }] } as never} />
      </SessionDataContext.Provider>
    );
    expect(screen.getByRole('button', { name: 'Consistency' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/Corners \(/)).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Corners as' })).toBeNull();
    expect(screen.getByText('±0.123 s')).toBeVisible();
  });
});
