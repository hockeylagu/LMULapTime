import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { useMemo, useState, type ReactNode } from 'react';
import { ReplayInspectorContent } from '../../../../src/components/replay/inspector/ReplayInspectorContent.js';
import { GhostSyncContext } from '../../../../src/components/replay/inspector/ghostSyncContext.js';
import type { GhostSyncMode } from '../../../../src/components/replay/map/ghostSync.js';
import { ConsistencyPanel } from '../../../../src/components/replay/analysis/ConsistencyPanel.js';
import { chooseValue, openSelect, selectedValue } from '../../../helpers/selectControl.js';
import { telemetryResponse } from '../../../helpers/telemetryWireResponse.js';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';

vi.mock('recharts', () => {
  return {
    BarChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    Bar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    Cell: (props: Record<string, unknown> & { children?: ReactNode }) => <button type="button" {...props}>{props.children}</button>,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    ReferenceLine: () => null,
    Tooltip: () => null,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  };
});

// Marker A is shared through the page's provider, as in the app.
function Shared({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<GhostSyncMode>('distance');
  const [markerDistM, setMarkerDistM] = useState<number | null>(null);
  const value = useMemo(() => ({ mode, setMode, markerDistM, setMarkerDistM }), [mode, markerDistM]);
  return <GhostSyncContext.Provider value={value}>{children}</GhostSyncContext.Provider>;
}

describe('ReplayInspectorContent', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const mockMeta = {
    filename: 'Test_Replay.vcr',
    filePath: 'C:\\LMU\\UserData\\Replays\\Test_Replay.vcr',
    fileSizeBytes: 5000000,
    mtimeMs: Date.now(),
    eventInfo: {
      eventTitle: 'LMGT3 Fixed',
      splitNo: 3,
      session: 'RACE',
    },
    trackName: 'Spa-Francorchamps',
    timeSliceCount: 25000,
    totalEvents: 70000,
    durationSec: 500,
    drivers: [
      { slot: 1, name: 'Jordan Taylor', carType: 'Ferrari 296 LMGT3', team: 'Vista AF Corsa', carNumber: '21', isPlayer: true, sessionDriverOrdinal: 0, sessionLapOrdinals: { '1': 0, '2': 1, '3': 2 } },
      { slot: 2, name: 'Rival Racer', carType: 'BMW M4 LMGT3', team: 'Team WRT', carNumber: '32', isPlayer: false, sessionDriverOrdinal: 1, sessionLapOrdinals: { '1': 0, '2': 1, '3': 2 } },
    ],
  };

  const mockTraj = {
    replayName: 'Test_Replay.vcr',
    sessionId: 'session-1',
    driverOrdinal: 0,
    lapOrdinal: 0,
    driverSlot: 1,
    pointsCount: 3,
    stationSource: 'track',
    geometryRevision: 'synthetic-canonical-track-v1',
    bounds: { minX: 100, maxX: 200, minZ: 200, maxZ: 240, spanX: 100, spanZ: 40 },
    points: [
      { x: 100, y: 10, z: 200, rotY: 0, speedKmh: 150, throttle: 80, brake: 0, timeSec: 0.0 },
      { x: 150, y: 11, z: 220, rotY: 0.5, speedKmh: 180, throttle: 100, brake: 0, timeSec: 0.5 },
      { x: 200, y: 12, z: 240, rotY: 1.0, speedKmh: 90, throttle: 0, brake: 70, timeSec: 1.0 },
    ],
  };

  it('keeps the lap loader at the viewport anchor across view and fullscreen changes', () => {
    const view = render(<ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" view="3d" isExpanded />);
    const loading = screen.getByTestId('lap-replay-loading');
    expect(loading).toHaveTextContent('Loading 3D replay');
    expect(loading).toHaveClass('top-1/2', '-translate-y-6');
    view.rerender(<ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" view="2d" isExpanded />);
    expect(screen.getByTestId('lap-replay-loading')).toBe(loading);
    expect(loading).toHaveTextContent('Loading telemetry replay');
    view.rerender(<ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" view="3d" />);
    expect(screen.getByTestId('lap-replay-loading')).toBe(loading);
    view.unmount();
  });

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <ReplayInspectorContent isOpen={false} onClose={vi.fn()} sessionId="session-1" />
    );
    expect(container.firstChild).toBeNull();
  });

  it('plays with Space from the chart, pauses on manual seek and leaves native controls alone', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => url.includes('/telemetry')
      ? Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData))
      : Promise.resolve({ ok: true, json: () => Promise.resolve(url.endsWith('/replay') ? mockMeta : { laps: [] }) }));
    render(<ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" />);
    const chart = await screen.findByLabelText('Telemetry charts');
    fireEvent.keyDown(chart, { key: ' ' });
    expect(screen.getByLabelText('Pause')).toHaveRole('button');
    fireEvent.keyDown(chart, { key: 'Home' });
    expect(screen.getByLabelText('Play')).toHaveRole('button');
    fireEvent.keyDown(screen.getByLabelText('Select Driver'), { key: ' ' });
    expect(screen.getByLabelText('Play')).toHaveRole('button');
  });

  it('replays from marker A with Backspace, and does nothing without a marker', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => url.includes('/telemetry')
      ? Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData))
      : Promise.resolve({ ok: true, json: () => Promise.resolve(url.endsWith('/replay') ? mockMeta : { laps: [] }) }));
    render(<Shared><ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" /></Shared>);
    const chart = await screen.findByLabelText('Telemetry charts');
    fireEvent.keyDown(chart, { key: 'Backspace' });
    expect(screen.getByLabelText('Play')).toHaveRole('button');
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    fireEvent.keyDown(chart, { key: 'x' });
    fireEvent.keyDown(chart, { key: 'End' });
    fireEvent.keyDown(chart, { key: 'Backspace' });
    expect(screen.getByLabelText('Pause')).toHaveRole('button');
  });

  it('fetches and displays metadata and telemetry when open', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByText(/LMGT3 Fixed/i)).toBeInTheDocument();
      expect(screen.getByText(/Split 3/i)).toBeInTheDocument();
      expect(screen.getByText(/Spa-Francorchamps/i)).toBeInTheDocument();
    });

    const driverSelect = screen.getByLabelText(/Select Driver/i);
    expect(selectedValue(driverSelect)).toBe('1');
    openSelect(driverSelect);
    expect(screen.getByRole('option', { name: /Jordan Taylor.*You/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Rival Racer/i })).toBeInTheDocument();
    fireEvent.keyDown(driverSelect, { key: 'Escape' });
    expect(screen.queryByText('Test_Replay.vcr')).not.toBeInTheDocument();
    const duration = screen.getByText('8m 20s');
    expect(duration).not.toBeVisible();
    const info = screen.getByText('Info').closest('summary');
    expect(info).not.toBeNull();
    fireEvent.click(info!);
    expect(duration).toBeVisible();
    expect(screen.getByText('8m 20s')).toBeVisible();
    fireEvent.keyDown(info!, { key: 'Escape' });
    expect(duration).not.toBeVisible();
    expect(info).toHaveFocus();
    const playbackSpeed = screen.getByRole('combobox', { name: 'Playback speed' });
    chooseValue(playbackSpeed, '2');
    expect(selectedValue(playbackSpeed)).toBe('2');
  });

  it('shows the Corners tab for self-analysis even without a baseline lap loaded', async () => {
    // The lap's layout has one corner (stations 40-80 m); its class's corners come from the layout route.
    const traj = { ...mockTraj, layoutKey: 'test_layout', points: mockTraj.points.map((point, i) => ({ ...point, stationM: i * 50 })) };
    const corners = { kind: 'turns', startStationM: 0, lengthM: 1000, corners: [{ id: 1, label: 'T1', title: 'Turn 1', apexM: 60, startM: 40, endM: 80 }] };
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(traj as ReplayTrajectoryData));
      }
      if (url.includes('/api/layouts/test_layout/corners')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(corners) });
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByText(/Spa-Francorchamps/i)).toBeInTheDocument();
    });

    const cornersTab = screen.getByRole('button', { name: /Corners/i });
    fireEvent.click(cornersTab);

    // The lap against itself (no compare mode): Insight overview lists the corner without compare-only totals.
    expect(await screen.findByRole('tab', { name: /Insight/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByText('T1').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Whole lap:/i)).not.toBeInTheDocument();
  });

  it('opens a linked corner with the car at its apex, not at the start of the lap', async () => {
    const traj = { ...mockTraj, layoutKey: 'test_layout', points: mockTraj.points.map((point, i) => ({ ...point, stationM: i * 50 })) };
    const corners = { kind: 'turns', startStationM: 0, lengthM: 1000, corners: [{ id: 1, label: 'T1', title: 'Turn 1', apexM: 60, startM: 40, endM: 80 }] };
    global.fetch = vi.fn().mockImplementation((url: string) => url.includes('/telemetry')
      ? Promise.resolve(telemetryResponse(traj as ReplayTrajectoryData))
      : Promise.resolve({ ok: true, json: () => Promise.resolve(url.endsWith('/replay') ? mockMeta : url.includes('/corners?') ? corners : { laps: [] }) }));
    render(<ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" initialCornerNumber={1} />);

    // The slowest sample in the corner is the one at 50 m, half a second into the lap.
    expect(await screen.findByText('0:00.500')).toBeInTheDocument();
  });

  it('allows switching drivers from the selector and reloads trajectory', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/drivers/1/')) {
        return Promise.resolve(telemetryResponse({
          ...mockTraj,
          driverSlot: 2,
          points: [{ x: 50, y: 5, z: 100, rotY: 0, speedKmh: 210, throttle: 95, brake: 0, timeSec: 0.0 }],
        } as ReplayTrajectoryData));
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByText(/LMGT3 Fixed/i)).toBeInTheDocument();
    });

    chooseValue(screen.getByLabelText(/Select Driver/i), '2');

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/drivers/1/'), expect.objectContaining({ signal: expect.any(AbortSignal) as unknown }));
    });
  });

  it('returns through the single Back control', async () => {
    const handleClose = vi.fn();
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={handleClose} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByText(/LMGT3 Fixed/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    const closeBtn = screen.getByRole('button', { name: 'Back' });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalled();
  });

  it('selects the current driver in the header dropdown and reloads telemetry', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/drivers/1/')) {
        return Promise.resolve(telemetryResponse({
          ...mockTraj,
          driverSlot: 2,
          points: [{ x: 50, y: 5, z: 100, rotY: 0, speedKmh: 210, throttle: 95, brake: 0, timeSec: 0.0 }],
        } as ReplayTrajectoryData));
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByText(/LMGT3 Fixed/i)).toBeInTheDocument();
    });

    const driverSelect = screen.getByLabelText(/Select Driver/i);
    expect(selectedValue(driverSelect)).toBe('1');
    chooseValue(driverSelect, '2');

    // Verify it called trajectory fetch with driverOrdinal=1
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/drivers/1/'), expect.objectContaining({ signal: expect.any(AbortSignal) as unknown }));
    });
  });

  it('toggles compare mode and allows comparing with a baseline lap', async () => {
    const mockTrajWithLaps = {
      ...mockTraj,
      currentLap: 1,
      laps: [
        { lapNumber: 1, lapTimeSec: 100.5, isBest: false, isOutLap: false, s1Sec: 30.2, s2Sec: 40.1, s3Sec: 30.2 },
        { lapNumber: 2, lapTimeSec: 99.8, isBest: true, isOutLap: false, s1Sec: 30.0, s2Sec: 39.8, s3Sec: 30.0 },
      ],
    };

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/replays') && !url.includes('/telemetry') && !url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([
          { name: 'Other_Spa_Replay.vcr', trackName: 'Spa-Francorchamps', eventTitle: 'LMGT3 Fixed' }
        ]) });
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(mockTrajWithLaps as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByText(/LMGT3 Fixed/i)).toBeInTheDocument();
    });

    // Find and click the Compare button
    const compareBtn = screen.getByRole('button', { name: /Compare/i });
    fireEvent.click(compareBtn);

    // Available replay-backed lap picker should now be visible
    await waitFor(() => {
      expect(screen.getByText(/Available laps with replay telemetry/i)).toBeInTheDocument();
    });

    // Verify it requested the baseline trajectory
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/laps'), expect.anything());
  });

  it('renders playback speed options 0.5x, 1x, and 2x while omitting 5x', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(mockTraj as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    const speedSelect = await screen.findByRole('combobox', { name: 'Playback speed' });
    openSelect(speedSelect);
    expect(screen.getByRole('option', { name: '0.5×' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '1×' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '2×' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '5×' })).not.toBeInTheDocument();
    expect(selectedValue(speedSelect)).toBe('1');
    chooseValue(speedSelect, '0.5');
    expect(selectedValue(speedSelect)).toBe('0.5');

    // Flush any trailing async state updates (e.g. corner consistency data) that
    // resolve after this test's own assertions so they settle inside act().
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  });

  it('shows session-best time in blue without a fastest-lap badge', async () => {
    const trajWithBestLap = {
      ...mockTraj,
      currentLap: 1,
      laps: [
        { lapNumber: 1, lapTimeSec: 135.5, s1Sec: 40.0, s2Sec: 50.0, s3Sec: 45.5, isBest: true },
      ],
    };

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/telemetry')) {
        return Promise.resolve(telemetryResponse(trajWithBestLap as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />
    );

    await waitFor(() => {
      expect(screen.getByTitle('Session best · Replay GPS lap time')).toHaveClass('text-lmu-session-best');
    });

    expect(screen.queryByText(/Fastest Lap/i)).not.toBeInTheDocument();
  });

  it.each([
    ['personal best lap', true, true, 'Personal best · Replay GPS lap time', 'text-lmu-personal-best'],
    ['session best only', false, true, 'Session best · Replay GPS lap time', 'text-lmu-session-best'],
    ['regular lap', false, false, 'Replay GPS lap time', 'text-lmu-text'],
  ])('colors the lap time for %s without fetching /api/leaderboard', async (_label, isPersonalBest, isBest, title, color) => {
    const traj = { ...mockTraj, layoutKey: 'spa_gp', currentLap: 1, isPersonalBest,
      laps: [{ lapNumber: 1, lapTimeSec: 135.5, s1Sec: 40, s2Sec: 50, s3Sec: 45.5, isBest }],
    };
    const requests: string[] = [];
    global.fetch = vi.fn().mockImplementation((url: string) => {
      requests.push(url);
      if (url.includes('/telemetry')) return Promise.resolve(telemetryResponse(traj as ReplayTrajectoryData));
      const data = url.endsWith('/replay') ? mockMeta : null;
      return data ? Promise.resolve({ ok: true, json: () => Promise.resolve(data) }) : Promise.reject(new Error('Unknown URL'));
    });
    render(<ReplayInspectorContent isOpen={true} onClose={vi.fn()} sessionId="session-1" />);
    await waitFor(() => {
      expect(screen.getByTitle(title)).toHaveClass(color);
    });
    expect(requests.some(url => url.includes('/leaderboard'))).toBe(false);
    expect(screen.queryByText(/Fastest Lap/i)).not.toBeInTheDocument();
  });

  it('opens a double-clicked consistency chart lap as the baseline comparison', () => {
    const onSelectBaselineLap = vi.fn();
    render(
      <ConsistencyPanel
        stats={{
          lapCount: 3,
          stats: [
            { key: 'lapTimeSec', label: 'Full Lap', count: 3, minSec: 80, maxSec: 82, avgSec: 81, stdDevSec: 0.8, consistencyPct: 1.0 },
            { key: 's1Sec', label: 'Sector 1', count: 3, minSec: 27, maxSec: 29, avgSec: 28, stdDevSec: 0.7, consistencyPct: 2.5 },
            { key: 's2Sec', label: 'Sector 2', count: 3, minSec: 25, maxSec: 27, avgSec: 26, stdDevSec: 0.6, consistencyPct: 2.3 },
            { key: 's3Sec', label: 'Sector 3', count: 3, minSec: 28, maxSec: 30, avgSec: 29, stdDevSec: 0.8, consistencyPct: 2.8 },
          ],
          leastConsistent: { key: 's3Sec', label: 'Sector 3', count: 3, minSec: 28, maxSec: 30, avgSec: 29, stdDevSec: 0.8, consistencyPct: 2.8 },
        }}
        cornerStats={[
          {
            turnId: 1,
            label: 'T1',
            title: 'Turn 1',
            apexM: 10,
            cornerNumber: 1,
            lapsSampled: 3,
            turnInDistM: null,
            entrySpeedKmh: { count: 3, consistencyPct: 1, avg: 120, max: 125, min: 110, stdDev: 5, samples: [{ lapNumber: 1, value: 110 }, { lapNumber: 2, value: 120 }, { lapNumber: 3, value: 125 }] },
            apexSpeedKmh: { count: 3, consistencyPct: 1, avg: 100, max: 105, min: 95, stdDev: 4, samples: [{ lapNumber: 1, value: 95 }, { lapNumber: 2, value: 100 }, { lapNumber: 3, value: 105 }] },
            exitSpeedKmh: { count: 3, consistencyPct: 1, avg: 110, max: 112, min: 108, stdDev: 2, samples: [{ lapNumber: 1, value: 108 }, { lapNumber: 2, value: 110 }, { lapNumber: 3, value: 112 }] },
            brakingDistM: { count: 3, consistencyPct: 1, avg: 18, max: 20, min: 16, stdDev: 2, samples: [{ lapNumber: 1, value: 16 }, { lapNumber: 2, value: 18 }, { lapNumber: 3, value: 20 }] },
            throttleOnDistM: { count: 3, consistencyPct: 1, avg: 18, max: 20, min: 16, stdDev: 2, samples: [{ lapNumber: 1, value: 16 }, { lapNumber: 2, value: 18 }, { lapNumber: 3, value: 20 }] },
            time: { count: 3, consistencyPct: 1, avg: 1.5, max: 1.7, min: 1.4, stdDev: 0.12, samples: [{ lapNumber: 1, value: 1.4 }, { lapNumber: 2, value: 1.5 }, { lapNumber: 3, value: 1.7 }] },
          },
        ]}
        availableLaps={[
          { lapNumber: 1, lapTimeSec: 81, isValid: true },
          { lapNumber: 2, lapTimeSec: 80, isValid: true },
          { lapNumber: 3, lapTimeSec: 82, isValid: true },
        ]}
        excludedLaps={new Set()}
        onToggleLapExclusion={vi.fn()}
        formatLapTime={(sec?: number | null) => (typeof sec === 'number' ? `${sec.toFixed(3)}s` : '--')}
        currentLapNumber={1}
        onSelectCorner={onSelectBaselineLap}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /T1/i }));
    expect(onSelectBaselineLap).toHaveBeenCalledWith(1);
  });

  it('allows swapping primary and baseline lap using the Swap button', async () => {
    const mockTrajWith2Laps = {
      ...mockTraj,
      currentLap: 1,
      laps: [
        { lapNumber: 1, lapTimeSec: 135.5, s1Sec: 40.0, s2Sec: 50.0, s3Sec: 45.5, isBest: false },
        { lapNumber: 2, lapTimeSec: 134.0, s1Sec: 39.5, s2Sec: 49.5, s3Sec: 45.0, isBest: true },
      ],
    };

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/replay')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMeta) });
      }
      if (url.includes('/telemetry')) {
        const lapMatch = url.match(/\/laps\/(\d+)\//);
        const requestedLap = lapMatch ? parseInt(lapMatch[1], 10) : 1;
        return Promise.resolve(telemetryResponse({
          ...mockTrajWith2Laps,
          currentLap: requestedLap,
        } as ReplayTrajectoryData));
      }
      return Promise.reject(new Error('Unknown URL'));
    });

    render(
      <ReplayInspectorContent
        isOpen={true}
        onClose={vi.fn()}
        sessionId="session-1"
        initialCompareMode={true}
        initialBaselineLapOrdinal={2}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Swap comparison laps/i })).toBeInTheDocument();
    });

    // Click Swap
    const swapBtn = screen.getByRole('button', { name: /Swap comparison laps/i });
    fireEvent.click(swapBtn);

    // After swap, baseline loading should request the other lap.
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/laps/0/'), expect.objectContaining({ signal: expect.any(AbortSignal) as unknown }));
    });
  });

  it('fires each endpoint once without duplicate calls across Strict Mode and staggered /replay -> /telemetry loads', async () => {
    const requests: string[] = [];
    const meta = { ...mockMeta, layoutKey: 'spa_gp' };
    const lap1 = { ...mockTraj, layoutKey: 'spa_gp', sessionId: 'session-1', driverOrdinal: 0, lapOrdinal: 0, currentLap: 1,
      laps: [
        { lapNumber: 1, lapTimeSec: 135.5, s1Sec: 40, s2Sec: 50, s3Sec: 45.5, isBest: false },
        { lapNumber: 2, lapTimeSec: 134.0, s1Sec: 39.5, s2Sec: 49.5, s3Sec: 45.0, isBest: true },
      ],
    };
    const lap2 = { ...lap1, lapOrdinal: 1, currentLap: 2 };
    let resolveTelemetry: ((res: Response) => void) | null = null;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      requests.push(url);
      if (url.endsWith('/replay')) return Promise.resolve({ ok: true, json: () => Promise.resolve(meta) });
      if (url.includes('/laps/0/telemetry')) return new Promise<Response>(resolve => { resolveTelemetry = resolve; });
      if (url.includes('/laps/1/telemetry')) return Promise.resolve(telemetryResponse(lap2 as ReplayTrajectoryData));
      if (url.includes('/layouts/spa_gp/corners')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ kind: 'turns', startStationM: 0, lengthM: 7004, corners: [] }) });
      if (url.includes('/data-plugin/tracks/spa_gp')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ layoutKey: 'spa_gp', centerline: [[0, 0], [10, 10]], leftBoundary: [], rightBoundary: [] }) });
      if (url.includes('/api/laps')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ laps: [] }) });
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { StrictMode } = await import('react');
    render(<StrictMode><ReplayInspectorContent isOpen onClose={vi.fn()} sessionId="session-1" /></StrictMode>);

    // /replay resolves first; corners preload in parallel while /telemetry is still in flight, and /api/laps does NOT fire yet.
    await waitFor(() => expect(requests.filter(u => u.includes('/layouts/spa_gp/corners'))).toHaveLength(1));
    expect(requests.filter(u => u.includes('/api/laps'))).toHaveLength(0);
    expect(requests.filter(u => u.includes('/telemetry'))).toHaveLength(1);

    // Resolve /telemetry -> suggestion fires once (with excludeLapOrdinal=0), track geometry once, zero /leaderboard or picker /api/laps.
    await act(async () => { resolveTelemetry?.(telemetryResponse(lap1 as ReplayTrajectoryData)); });
    await waitFor(() => expect(requests.filter(u => u.includes('/api/laps'))).toHaveLength(1));

    expect(requests.filter(u => u.endsWith('/replay'))).toHaveLength(1);
    expect(requests.filter(u => u.includes('/telemetry'))).toHaveLength(1);
    expect(requests.filter(u => u.includes('/layouts/spa_gp/corners'))).toHaveLength(1);
    expect(requests.filter(u => u.includes('/data-plugin/tracks/spa_gp'))).toHaveLength(1);
    expect(requests.filter(u => u.includes('/leaderboard'))).toHaveLength(0);
    expect(requests.find(u => u.includes('/api/laps'))).toContain('excludeLapOrdinal=0');

    // Switching to Lap 2 fetches only Lap 2 telemetry + Lap 2 suggestion (never re-fetches /replay, corners, or track geometry).
    const beforeSwitch = requests.length;
    chooseValue(screen.getByLabelText(/Select Lap/i), '2');
    await waitFor(() => expect(requests.slice(beforeSwitch).some(u => u.includes('excludeLapOrdinal=1'))).toBe(true));

    const switchRequests = requests.slice(beforeSwitch);
    expect(switchRequests.filter(u => u.includes('/telemetry'))).toHaveLength(1);
    expect(switchRequests.filter(u => u.includes('/api/laps'))).toHaveLength(1);
    expect(switchRequests.filter(u => u.endsWith('/replay'))).toHaveLength(0);
    expect(switchRequests.filter(u => u.includes('/corners'))).toHaveLength(0);
    expect(switchRequests.filter(u => u.includes('/data-plugin/tracks'))).toHaveLength(0);
  });
});
