import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplayInspectorPage } from '../../../../src/components/replay/ReplayInspectorPage.js';
import { clearLayoutCornersCache } from '../../../../src/api/cornerApi.js';
import { telemetryResponse } from '../../../helpers/telemetryWireResponse.js';
import { forgetCornerInsightIndex } from '../../../../src/components/replay/cornerCard/useCornerInsightIndex.js';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import type { ReplayMetadata, ReplayTrajectoryData, ReplayTrajectoryPoint } from '../../../../shared/types/replay.js';

/**
 * Phase 0 integration contract tests for CORNER_PANEL.md navigation, seeking and Escape rules.
 * Expected to fail before Phase 2 wires the unified selection owner and navigation contract.
 */

function makeLapPoints(startTimeSec: number, apexOffsetM = 0): ReplayTrajectoryPoint[] {
  const points: ReplayTrajectoryPoint[] = [];
  // 0..1000 m at 20 m steps (51 samples). Two corners: SQ1 around 200 m (min at 200), SQ2 around 600 m (min at 600).
  for (let i = 0; i <= 50; i++) {
    const dist = i * 20;
    let speed = 220;
    let throttle = 100;
    let brake = 0;
    if (dist >= 120 && dist <= 280) {
      const d = Math.abs(dist - (200 + apexOffsetM));
      speed = 90 + d * 1.5;
      brake = dist < 200 ? 80 : 0;
      throttle = dist > 200 ? 80 : 0;
    } else if (dist >= 520 && dist <= 680) {
      const d = Math.abs(dist - (600 + apexOffsetM));
      speed = 110 + d * 1.2;
      brake = dist < 600 ? 70 : 0;
      throttle = dist > 600 ? 85 : 0;
    }
    points.push({
      x: dist,
      y: 0,
      z: 0,
      rotY: 0,
      speedKmh: speed,
      throttle,
      brake,
      timeSec: startTimeSec + i * 0.4,
      stationM: dist,
    });
  }
  return points;
}

const META: ReplayMetadata = {
  filename: 'NavContract.Vcr',
  filePath: 'NavContract.Vcr',
  fileSizeBytes: 1024,
  mtimeMs: 1,
  eventInfo: { eventTitle: 'GT3 Sprint', splitNo: 1, session: 'RACE' },
  trackName: 'Monza',
  trackVenue: 'Monza',
  trackCourse: 'Monza GP',
  timeSliceCount: 100,
  totalEvents: 10,
  durationSec: 400,
  drivers: [
    {
      slot: 1,
      name: 'Driver One',
      carType: 'Ferrari 296 LMGT3',
      carClass: 'LMGT3',
      team: 'AF Corse',
      carNumber: '51',
      isPlayer: true,
      sessionDriverOrdinal: 0,
      sessionLapOrdinals: { '2': 1, '3': 2 },
    },
  ],
};

function makeTrajectory(lapOrdinal: number, lapNumber: number): ReplayTrajectoryData {
  const start = lapNumber * 100;
  return {
    replayName: 'NavContract.Vcr',
    sessionId: 's-nav',
    driverOrdinal: 0,
    lapOrdinal,
    driverSlot: 1,
    currentLap: lapNumber,
    layoutKey: 'monza-gp',
    trackLengthM: 1000,
    pointsCount: 51,
    stationSource: 'track',
    geometryRevision: 'synthetic-nav-v1',
    bounds: { minX: 0, maxX: 1000, minZ: -10, maxZ: 10, spanX: 1000, spanZ: 20 },
    points: makeLapPoints(start),
    laps: [
      { lapNumber: 2, lapTimeSec: 20, s1Sec: 6, s2Sec: 7, s3Sec: 7, isValid: true, isPitStop: false, isOutLap: false },
      { lapNumber: 3, lapTimeSec: 20, s1Sec: 6, s2Sec: 7, s3Sec: 7, isValid: true, isPitStop: false, isOutLap: false },
    ],
  };
}

const DEFAULT_LAYOUT_CORNERS: LayoutCorners = {
  kind: 'sequences',
  startStationM: 0,
  lengthM: 1000,
  turns: [
    { id: 0, label: 'T1', apexM: 200 },
    { id: 2, label: 'T2', apexM: 600 },
  ],
  corners: [
    { id: 1, label: 'SQ1', title: 'T1', apexM: 200, startM: 100, endM: 300, sequence: { carClass: 'LMGT3', turnIds: [0] } },
    { id: 2, label: 'SQ2', title: 'T2', apexM: 600, startM: 500, endM: 700, sequence: { carClass: 'LMGT3', turnIds: [2] } },
  ],
};

function mockFetch(options: {
  layoutCorners?: LayoutCorners;
  failBaseline?: boolean;
} = {}) {
  const layoutCorners = options.layoutCorners ?? DEFAULT_LAYOUT_CORNERS;
  global.fetch = vi.fn().mockImplementation((input: string | URL) => {
    const url = String(input);
    if (url.includes('/replay/corner-passes')) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ available: false, reason: 'No passes in fixture' }),
      });
    }
    if (url.includes('/corner-analysis')) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ available: false, reason: 'No analysis in fixture' }),
      });
    }
    if (url.includes('/layouts/') && url.includes('/corners')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(layoutCorners) });
    }
    if (url.includes('/sessions/s-bad-base/') && options.failBaseline) {
      return Promise.resolve({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: () => Promise.resolve({ error: 'Baseline telemetry failed to load' }),
      });
    }
    if (url.endsWith('/replay')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(META) });
    }
    if (url.includes('/telemetry')) {
      const lapOrd = url.includes('/laps/2/') ? 2 : 1;
      return Promise.resolve(telemetryResponse(makeTrajectory(lapOrd, lapOrd + 1)));
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ laps: [] }) });
  });
}

describe('Corner navigation contract (Phase 0)', () => {
  beforeEach(() => {
    clearLayoutCornersCache();
    forgetCornerInsightIndex();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('resolves turnId=0 to its containing sequence and retains the official turn label', async () => {
    mockFetch();
    window.history.replaceState(null, '', '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&turnId=0');
    render(<ReplayInspectorPage />);
    expect(await screen.findByRole('button', { name: /Back to all sequences/i })).toBeInTheDocument();
    expect(screen.getAllByText('T1').length).toBeGreaterThan(0);
  });

  it('prefers a valid turnId over a stale corner index after regrouping', async () => {
    mockFetch();
    window.history.replaceState(null, '', '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&corner=99&turnId=2');
    render(<ReplayInspectorPage />);
    expect(await screen.findByRole('button', { name: /Back to all sequences/i })).toBeInTheDocument();
    expect(screen.getAllByText('T2').length).toBeGreaterThan(0);
  });

  it('leaves the overview with a reason when turnId membership is ambiguous', async () => {
    mockFetch({
      layoutCorners: {
        ...DEFAULT_LAYOUT_CORNERS,
        corners: [
          { id: 1, label: 'SQ1', title: 'T1', apexM: 200, startM: 100, endM: 300, sequence: { carClass: 'LMGT3', turnIds: [0] } },
          { id: 2, label: 'SQ2', title: 'T1', apexM: 600, startM: 500, endM: 700, sequence: { carClass: 'LMGT3', turnIds: [0] } },
        ],
      },
    });
    window.history.replaceState(null, '', '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&turnId=0');
    render(<ReplayInspectorPage />);
    expect(await screen.findByText(/ambiguous/i)).toBeInTheDocument();
  });

  it('rejects malformed, duplicate and out-of-range corner parameters with a reason on the overview', async () => {
    mockFetch();
    window.history.replaceState(null, '', '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&corner=1&corner=2');
    render(<ReplayInspectorPage />);
    expect(await screen.findByText(/duplicate/i)).toBeInTheDocument();
  });

  it('reports missing primary placement when a corner link cannot resolve', async () => {
    mockFetch({
      layoutCorners: { ...DEFAULT_LAYOUT_CORNERS, corners: [], turns: [] },
    });
    window.history.replaceState(null, '', '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&corner=1');
    render(<ReplayInspectorPage />);
    expect(await screen.findByText(/placement is unavailable/i)).toBeInTheDocument();
  });

  it('releases a pending corner link when the baseline fails to load and shows Retry', async () => {
    mockFetch({ failBaseline: true });
    window.history.replaceState(
      null,
      '',
      '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&baselineSessionId=s-bad-base&baselineDriverOrdinal=0&baselineLapOrdinal=1&corner=1'
    );
    render(<ReplayInspectorPage />);
    expect(await screen.findByRole('button', { name: /Back to all sequences/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /retry/i }).length).toBeGreaterThan(0);
  });

  it('handles Escape once per keypress: clears marker A first, then clears manual corner selection', async () => {
    mockFetch();
    window.history.replaceState(null, '', '/telemetry?sessionId=s-nav&driverOrdinal=0&lapOrdinal=1&corner=1');
    render(<ReplayInspectorPage />);
    expect(await screen.findByRole('button', { name: /Back to all sequences/i })).toBeInTheDocument();
    const chart = screen.getByLabelText('Telemetry charts');
    // Set marker A with X
    fireEvent.keyDown(chart, { key: 'x' });
    // First Escape clears marker A only; corner selection remains active.
    act(() => { fireEvent.keyDown(chart, { key: 'Escape' }); });
    expect(screen.getByRole('button', { name: /Back to all sequences/i })).toBeInTheDocument();
    // Second Escape clears corner selection and returns to overview.
    act(() => { fireEvent.keyDown(chart, { key: 'Escape' }); });
    await waitFor(() => expect(screen.queryByRole('button', { name: /Back to all sequences/i })).not.toBeInTheDocument());
  });
});
