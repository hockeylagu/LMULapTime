import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRaceClock } from '../../../../src/components/replay/race/raceClock.js';
import { RaceCornerReviewPanel } from '../../../../src/components/replay/corners/RaceCornerReviewPanel.js';
import { RaceReplayView } from '../../../../src/components/replay/race/RaceReplayView.js';
import { fetchRacePoseWindow, fetchSessionReplay, fetchSessionSequencePasses, raceOverview } from '../../../../src/api/replayApi.js';
import { fetchSessionRadio } from '../../../../src/api/sessionStrategyApi.js';
import { forgetCornerInsightIndex } from '../../../../src/components/replay/cornerCard/useCornerInsightIndex.js';
import { RACE_POSE_CHANNEL_COUNT, type RacePoseWindow } from '../../../../shared/domain/raceReplay/poseWindow.js';
import type { CornerPass, SessionCornerPasses } from '../../../../shared/types/corners/cornerPasses.js';
import type { RaceReplayOverview, SessionReplay } from '../../../../shared/types/index.js';

/**
 * Phase 0 integration contract tests for CORNER_PANEL.md race expand/collapse rules.
 * Expected to fail before Phase 4 adds expanded corner review to RaceReplayView.
 */

vi.mock('../../../../src/api/replayApi.js', () => ({
  fetchSessionReplay: vi.fn(),
  lastSessionReplay: vi.fn(() => null),
  raceOverview: vi.fn(),
  fetchRacePoseWindow: vi.fn(),
  fetchRaceDistances: vi.fn(() => Promise.reject(Error('No centreline'))),
  fetchSessionSequencePasses: vi.fn(),
}));
vi.mock('../../../../src/api/trackGeometryApi.js', () => ({ loadTrackBoundaryGeometry: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../../../src/api/sessionStrategyApi.js', () => ({ fetchSessionRadio: vi.fn(() => Promise.resolve([])) }));

const OVERVIEW: RaceReplayOverview = {
  replayName: 'RaceCorner.Vcr',
  sessionType: 'Race',
  daylight: { sessionStartMinute: null, cloudCover: null, cloudField: null, cloudVariants: null },
  startSec: 0,
  endSec: 400,
  windowSec: 60,
  trackVenue: 'Nowhere',
  cars: [
    { slot: 1, name: 'Ann', carClass: 'GT3', carNumber: '7', isPlayer: true, sessionDriverOrdinal: 0, sessionLapOrdinals: { '2': 1, '3': 2 } },
  ],
  laps: [
    { slot: 1, lapNumber: 2, startSec: 100, endSec: 200, lapTimeSec: 100, isValid: true },
    { slot: 1, lapNumber: 3, startSec: 200, endSec: 300, lapTimeSec: 100, isValid: true },
  ],
  runningOrder: [{ timeSec: 0, order: [1] }],
  events: [],
};

const pass = (lapNumber: number, timeSec: number): CornerPass => ({
  slot: 1, lapNumber, segment: 1, entrySec: lapNumber * 100 + 2, minSpeedSec: lapNumber * 100 + 4, exitSec: lapNumber * 100 + 2 + timeSec,
  entrySpeedKmh: 240, minSpeedKmh: 100, exitSpeedKmh: 175, minSpeedM: 200, brakeM: 150, turnInM: 170, throttleM: 220,
  aheadSlot: null, aheadGapSec: null, minSpeedGear: 3, peakBrake: 0.9, brakeSec: 1.5, partThrottleSec: 0.4, absSec: 0,
  coastSec: 0.1, arcRadiusM: 40, apexLateralM: -2,
});

const PASSES: SessionCornerPasses = {
  available: true,
  layoutKey: 'test-layout',
  startStationM: 0,
  trackLengthM: 1000,
  turns: [{ id: 1, label: 'SQ1', title: 'T1', apexM: 200, startM: 100, endM: 300 }],
  cars: [{ slot: 1, name: 'Ann', carClass: 'GT3', carNumber: '7' }],
  passes: [2, 3, 4].map((n, i) => pass(n, [4.2, 4.0, 4.1][i])),
  laps: [2, 3, 4].map(n => ({ slot: 1, lapNumber: n, startSec: n * 100, endSec: n * 100 + 100, isValid: true, isPitStop: false, isOutLap: false, wet: false })),
  contacts: [],
};

function poseWindow(index: number): RacePoseWindow {
  const count = 601;
  const data = new Float32Array(count * RACE_POSE_CHANNEL_COUNT);
  for (let i = 0; i < count; i++) {
    const t = index * 60 + i / 10;
    data.set([10 * t, 0, 0, 0, Math.PI / 2, 0, 36, 0], i * RACE_POSE_CHANNEL_COUNT);
  }
  return { fromSec: index * 60, hz: 10, count, slots: [1], data };
}

describe('Race corner review contract (Phase 0)', () => {
  beforeEach(() => {
    forgetCornerInsightIndex();
    localStorage.clear();
    vi.mocked(fetchSessionReplay).mockResolvedValue({ filename: 'RaceCorner.Vcr', drivers: [] } as unknown as SessionReplay);
    vi.mocked(raceOverview).mockReturnValue(OVERVIEW);
    vi.mocked(fetchRacePoseWindow).mockImplementation((_s, idx) => Promise.resolve(poseWindow(idx)));
    vi.mocked(fetchSessionRadio).mockResolvedValue([]);
    vi.mocked(fetchSessionSequencePasses).mockResolvedValue(PASSES);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('opens detail and seeks once, then drops a hold across driver changes', async () => {
    const clock = createRaceClock(0, 500, 205);
    const seek = vi.spyOn(clock, 'seek');
    const overview = { ...OVERVIEW, laps: PASSES.available ? PASSES.laps.map(l => ({ ...l, lapTimeSec: 100 })) : [] };
    const panel = (slot: number) => <RaceCornerReviewPanel sessionId="race" overview={overview}
      clock={clock} followSlot={slot} onCollapse={vi.fn()} />;
    const { rerender } = render(panel(1));
    fireEvent.click(screen.getByRole('tab', { name: 'Consistency' }));
    fireEvent.click(await screen.findByRole('button', { name: /SQ1/ }));
    expect(seek).toHaveBeenCalledExactlyOnceWith(202);
    expect(screen.getByText('Median')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Follow car' })).toBeVisible();
    rerender(panel(2));
    rerender(panel(1));
    expect(screen.queryByRole('button', { name: 'Follow car' })).toBeNull();
    expect(seek).toHaveBeenCalledTimes(1);
  });

  it('expands in place of the standings tower and collapses back while preserving the exact race clock', async () => {
    render(
      <RaceReplayView
        sessionId="s-race"
        initialTimeSec={205}
        initialSlot={1}
        view="2d"
        onViewChange={vi.fn()}
        onClose={vi.fn()}
        onOpenLap={vi.fn()}
        onStateChange={vi.fn()}
      />
    );

    const slider = await screen.findByRole('slider', { name: 'Session time' });
    expect(Number((slider as HTMLInputElement).value)).toBe(205);

    // Compact corner card appears with an explicit expand action.
    const expandBtn = await screen.findByRole('button', { name: /expand/i });
    fireEvent.click(expandBtn);

    // Expanded review replaces the compact card and standings tower, keeping clock at 205.
    expect(screen.queryByTestId('corner-insight-card')).toBeNull();
    expect(screen.getByRole('tab', { name: /insight/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /consistency/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /technique/i })).toBeInTheDocument();
    expect(Number(screen.getByRole<HTMLInputElement>('slider', { name: 'Session time' }).value)).toBe(205);

    // Collapse restores standings and keeps clock at 205.
    fireEvent.click(screen.getByRole('button', { name: /collapse|standings/i }));
    expect(Number(screen.getByRole<HTMLInputElement>('slider', { name: 'Session time' }).value)).toBe(205);
    expect(await screen.findByTestId('corner-insight-card')).toBeInTheDocument();
  });
});
