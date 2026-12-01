import { vi } from 'vitest';
import type { DashboardData, DashboardLatestOuting, DashboardMetrics, DashboardTrends } from '../../shared/types/dashboard.js';

export function makeDashboardMetrics(overrides: Partial<DashboardMetrics> = {}): DashboardMetrics {
  return {
    sessionsCount: 0, totalLaps: 0, cleanLaps: 0, cleanLapsPercentage: 0, totalDistanceKm: 0, totalDrivingSeconds: 0,
    maxTopSpeed: 0, maxTopSpeedTrack: '', maxTopSpeedCar: '', averageBenchmarkPacePercentage: null, averageBenchmarkPaceCategory: null,
    practiceSessionsCount: 0, qualifyingSessionsCount: 0, raceSessionsCount: 0, raceWinsCount: 0, racePodiumsCount: 0, totalPitStops: 0,
    rankedTracks: [], rankedCars: [], bestTrackRefLaps: [], ...overrides,
  };
}

export function makeLatestOuting(overrides: Partial<DashboardLatestOuting> = {}): DashboardLatestOuting {
  return {
    id: 'session-1', trackName: 'Track', trackVenue: 'Track', sessionType: 'Practice', timeString: '2026/01/01 12:00:00',
    carType: 'Car', carClass: 'GT3', bestLapTime: 100, lapsCount: 1, hasReplay: false, ...overrides,
  };
}

export function makeDashboardTrends(overrides: Partial<DashboardTrends> = {}): DashboardTrends {
  return {
    hasData: false, driverName: 'Driver', latestOuting: null, todayActivity: null, recentPaceTrend: [], paceDelta: null,
    paceTrendDirection: 'none', paceTrendClass: null, recentCleanRate: null, recentConsistency: null, recentNetPositions: 0, ...overrides,
  };
}

export function makeDashboardData(overrides: Partial<DashboardData> = {}): DashboardData {
  const sessions = overrides.sessions ?? [];
  return {
    revision: 'test:1', metrics: makeDashboardMetrics(), trends: makeDashboardTrends(), tracks: [], emptyCount: 0, replayCount: 0,
    sessions, total: sessions.length, page: 1, pageSize: 25, ...overrides,
  };
}

/** Answers `/api/dashboard` with `data` and every other request with an empty object; returns the fetch mock. */
export function mockDashboardApi(data: DashboardData) {
  const fetchMock = vi.fn((url: string) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.startsWith('/api/dashboard') ? data : {}),
  }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}
