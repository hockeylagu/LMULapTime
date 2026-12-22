import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../src/App.js';
import { prefetchRoutePages } from '../src/routePages.js';
import { makeTrackSummary } from './helpers/trackSummaryFixture.js';
import { currentUrl } from './helpers/location.js';

const reply = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

describe('App component', () => {
  // Pages load lazily; resolve their modules once so the first render of each is not a cold transform.
  beforeAll(() => prefetchRoutePages(), 30000);

  let startupScanStatus: Record<string, unknown>;

  const mockStatus = {
    resultsDir: 'C:\\LMU\\Results',
    resultsExist: true,
    replaysDir: 'C:\\LMU\\Replays',
    replaysExist: true,
    playerName: 'Player',
    sessionsCount: 2,
    referenceLaptimes: { lastUpdated: '2026-05-28', entriesCount: 10 },
  };

  const mockSessions = [
    {
      id: 'sess1',
      filename: 'sess1.xml',
      trackVenue: 'Spa',
      trackCourse: 'GP',
      timeString: '2026/05/28 14:00',
      sessionType: 'Practice',
      sessionName: 'P1',
      driversCount: 1,
      playerDriver: {
        name: 'Player',
        carType: 'Ferrari 499P',
        carClass: 'LMH',
        bestLapTime: 122.0,
        bestS1: 34.0,
        bestS2: 42.0,
        bestS3: 46.0,
        theoreticalBest: 122.0,
        bestLapPaceCategory: 'Alien',
        bestLapPacePercentage: 100.1,
        lapsCount: 5,
        laps: [],
      },
    },
  ];

  beforeEach(() => {
    window.history.replaceState(null, '', '/dashboard');
    startupScanStatus = {
      running: false,
      sessionScan: { running: false },
      referenceLaptimes: { started: true, running: false, checked: true },
    };
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/status')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockStatus) });
      }
      if (url.startsWith('/api/dashboard')) return Promise.resolve({ok:true,json:()=>Promise.resolve({
        revision:'test:1',sessions:mockSessions,total:1,page:1,pageSize:25,tracks:['Spa'],emptyCount:0,replayCount:0,
        metrics:{sessionsCount:1,totalLaps:5,cleanLaps:5,cleanLapsPercentage:100,totalDistanceKm:35,totalDrivingSeconds:600,
          maxTopSpeed:0,maxTopSpeedTrack:'',maxTopSpeedCar:'',averageBenchmarkPacePercentage:100.1,averageBenchmarkPaceCategory:'Alien',
          practiceSessionsCount:1,qualifyingSessionsCount:0,raceSessionsCount:0,raceWinsCount:0,racePodiumsCount:0,totalPitStops:0,
          rankedTracks:[{track:'Spa',laps:5,km:35}],rankedCars:[{car:'Ferrari 499P',laps:5,km:35}],bestTrackRefLaps:[]},
        trends:{hasData:false,driverName:'Player',latestOuting:null,todayActivity:null,recentPaceTrend:[],paceDelta:null,
          paceTrendDirection:'none',paceTrendClass:null,recentCleanRate:null,recentConsistency:null,recentNetPositions:0}
      })});
      if (/^\/api\/tracks(\?|$)/.test(url)) return Promise.resolve({ok:true,json:()=>Promise.resolve({tracks:[makeTrackSummary({trackVenue:'Spa',totalLaps:0,bestLapTime:122,bestLapDriver:'Player',bestLapCar:'Ferrari 499P',bestLapClass:'Hyper',bestS1:34,bestS2:42,bestS3:46,theoreticalBest:122,carsUsed:['Ferrari 499P']})]})});
      if (url.includes('/api/tracks/')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              trackName: 'Spa',
              sessions: mockSessions,
              benchmarks: [],
              filters: { carTypes: ['Ferrari 499P'], sessionTypes: [], emptyCount: 0, replayCount: 0 },
              progression: [],
              positions: { qualifyingAveragePosition: null, finishAveragePosition: null },
              latestSession: {},
              page: 1, pageSize: 25, total: mockSessions.length,
            }),
        });
      }
      if (url.includes('/api/scan/status')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(startupScanStatus) });
      }
      if (url.includes('/api/sessions/')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              ...mockSessions[0],
              filePath: 'C:\\test.xml',
              drivers: [mockSessions[0].playerDriver],
            }),
        });
      }
      if (url.includes('/data-plugin/tracks/')) {
        const layoutKey = url.split('/data-plugin/tracks/')[1]?.replace('.json', '') || 'spa_gp';
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              layoutKey,
              circuitId: layoutKey.split('_')[0] || 'spa',
              layoutId: layoutKey.split('_')[1] || 'gp',
              bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100, spanX: 100, spanZ: 100 },
              centerline: [[0, 0], [100, 100]],
              leftBoundary: [[-5, 0], [-5, 100]],
              rightBoundary: [[5, 0], [5, 100]],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
  });

  it('renders loading state initially and switches to Dashboard view', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Totals')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: /LMU Lap Time Analyzer/i })).toBeInTheDocument();
    });
  });

  it('mounts telemetry directly from a cold URL without waiting for /api/status', async () => {
    const answer = global.fetch as ReturnType<typeof vi.fn>;
    const defaultAnswer = answer.getMockImplementation() as (url: string) => unknown;
    // Hold /api/status and /api/sessions/sess1/replay open to verify /telemetry starts loading immediately.
    answer.mockImplementation((url: string) => {
      if (url.includes('/api/status') || url.includes('/api/sessions/sess1/replay')) return new Promise(() => {});
      return defaultAnswer(url);
    });
    window.history.replaceState(null, '', '/telemetry?sessionId=sess1&mode=race&view=3d');
    render(<App />);
    const loading = await screen.findByTestId('race-replay-loading');
    expect(loading).toHaveTextContent('Loading 3D replay');
    expect(loading).toHaveClass('top-1/2', '-translate-y-6');
    expect(loading.parentElement).toHaveClass('fixed', 'inset-0');
    expect(loading.parentElement?.parentElement).toBe(document.body);
    expect(answer).toHaveBeenCalledWith('/api/sessions/sess1/replay', expect.anything());
  });

  it('keeps the loading screen and retries while the server does not answer yet', async () => {
    const answer = global.fetch as ReturnType<typeof vi.fn>;
    const defaultAnswer = answer.getMockImplementation() as ((url: string) => unknown) | undefined;
    let sessionAttempts = 0;
    answer.mockImplementation((url: string) => {
      if (url.includes('/api/status') && ++sessionAttempts === 1) return Promise.reject(new TypeError('Failed to fetch'));
      return defaultAnswer?.(url);
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();
    try {
      render(<App />);
      await act(async () => { await Promise.resolve(); });
      expect(screen.getByTestId('app-loading-state')).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(sessionAttempts).toBe(2);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
    await waitFor(() => expect(screen.getByText('Totals')).toBeInTheDocument());
  });

  it('navigates to Tracks and Settings via Navbar tabs', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Totals')).toBeInTheDocument();
    });

    const tracksTab = screen.getByRole('link', { name: /tracks/i });
    fireEvent.click(tracksTab);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Tracks' })).toBeInTheDocument();
    });

    const settingsTab = screen.getByRole('link', { name: /^Settings$/ });
    fireEvent.click(settingsTab);

    await waitFor(() => {
      expect(screen.getByText('Application Settings')).toBeInTheDocument();
    });

    const dashboardTab = screen.getByRole('link', { name: /dashboard/i });
    fireEvent.click(dashboardTab);

    await waitFor(() => {
      expect(screen.getByText('Totals')).toBeInTheDocument();
    });
  });

  it('opens the Leaderboard on the track and laps of its link', async () => {
    const answer = global.fetch as ReturnType<typeof vi.fn>;
    const defaultAnswer = answer.getMockImplementation() as (url: string) => unknown;
    answer.mockImplementation((url: string) => {
      if (url.startsWith('/api/leaderboard/layouts')) return reply([]);
      if (url.startsWith('/api/leaderboard?')) {
        return reply({ layoutKey: 'spa_gp', layoutName: '', carClass: 'LMGT3', scope: 'class', carType: null, entries: [], player: null, benchmark: null });
      }
      if (url.startsWith('/api/rivals')) return reply({ rival: null, rivalEntry: null, gap: null, progress: null, theoreticalGap: null, beaten: [], nextUp: [], trend: [] });
      if (url.startsWith('/api/laps')) return reply({ laps: [], benchmarks: [] });
      return defaultAnswer(url);
    });
    window.history.replaceState(null, '', '/leaderboard?track=Spa&carClass=LMGT3&sessionId=sess1');
    render(<App />);

    await waitFor(() => expect(currentUrl()).toBe('/leaderboard?track=Spa&carClass=LMGT3&sessionId=sess1'));
    expect(await screen.findByRole('heading', { level: 2, name: 'Leaderboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Leaderboard/ })).toHaveAttribute('href', expect.stringMatching(/^\/leaderboard\?/));
  });

  it('navigates to session detail when hash is set to session/:id and handles back navigation', async () => {
    window.history.replaceState(null, '', '/session/sess1');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Back to Sessions/i)).toBeInTheDocument();
    });

    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.some(([url])=>String(url).includes('/session-snapshot') || String(url)==='/api/sessions' || String(url)==='/api/progression')).toBe(false);
    const backBtn = screen.getByRole('link', { name: /Back to Sessions/i });
    fireEvent.click(backBtn);

    await waitFor(() => {
      expect(screen.getByText('Totals')).toBeInTheDocument();
    });
  });

  it('navigates to track detail when hash is set to track/:trackName', async () => {
    window.history.replaceState(null, '', '/track/Spa');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Spa' })).toBeInTheDocument();
      expect(screen.getByText(/Back to Tracks/i)).toBeInTheDocument();
    });

    await screen.findByTestId(/track-circuit-layout/);
    const backBtn = screen.getByRole('link', { name: /Back to Tracks/i });
    fireEvent.click(backBtn);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Tracks' })).toBeInTheDocument();
    });
  });

  it('opens a car page at /car/:id and goes back to Cars on its class', async () => {
    const answer = global.fetch as ReturnType<typeof vi.fn>;
    const defaultAnswer = answer.getMockImplementation() as (url: string) => unknown;
    const car = { model: 'Ferrari 499P', carClass: 'Hyper', sessions: 0, laps: 0, km: 0, layouts: 0, lastDrivenTimestamp: null, bestPace: null, paceLevel: null, records: 0 };
    answer.mockImplementation((url: string) => {
      if (url.startsWith('/api/cars/')) return reply({ revision: 'r', id: 'hyper-ferrari-499p', car, facts: [], classCarsDriven: 1, pace: null, circuits: [], latestSessions: [] });
      if (url.startsWith('/api/cars')) return reply({ revision: 'r', totals: { cars: 0, carsDriven: 0, sessions: 0, laps: 0, km: 0 }, classes: [], classSplit: [], pace: [] });
      return defaultAnswer(url);
    });
    window.history.replaceState(null, '', '/car/hyper-ferrari-499p');
    render(<App />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Ferrari 499P' })).toBeInTheDocument();
    expect(answer).toHaveBeenCalledWith('/api/cars/hyper-ferrari-499p', expect.anything());
    fireEvent.click(screen.getByRole('link', { name: 'Back to Cars' }));
    await waitFor(() => expect(currentUrl()).toBe('/cars?carClass=Hyper'));
    expect(await screen.findByRole('heading', { level: 2, name: 'Cars' })).toBeInTheDocument();
  });

  it("opens a car's setups page at /car/:id/setups", async () => {
    const answer = global.fetch as ReturnType<typeof vi.fn>;
    const defaultAnswer = answer.getMockImplementation() as (url: string) => unknown;
    const car = { model: 'Ferrari 499P', carClass: 'Hyper', sessions: 0, laps: 0, km: 0, layouts: 0, lastDrivenTimestamp: null, bestPace: null, paceLevel: null, records: 0 };
    answer.mockImplementation((url: string) => {
      if (url === '/api/cars/hyper-ferrari-499p/setups') return reply({ id: 'hyper-ferrari-499p', setups: [], files: [], saved: [] });
      if (url === '/api/cars/hyper-ferrari-499p') return reply({ revision: 'r', id: 'hyper-ferrari-499p', car, facts: [], classCarsDriven: 1, pace: null, circuits: [], latestSessions: [] });
      return defaultAnswer(url);
    });
    window.history.replaceState(null, '', '/car/hyper-ferrari-499p/setups');
    render(<App />);

    expect(await screen.findByText('No setup yet')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Ferrari 499P' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Ferrari 499P' })).toHaveAttribute('href', '/car/hyper-ferrari-499p');
  });

  it('handles track and filter interactions on Dashboard view', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Totals')).toBeInTheDocument();
    });

    // Select track filter
    const comboboxes = screen.getAllByRole('combobox');
    await act(async () => { fireEvent.change(comboboxes[0], { target: { value: 'Spa' } }); });

    // Select car class filter
    const hypercarBtn = screen.getByRole('button', { name: /Hypercar/i });
    await act(async () => { fireEvent.click(hypercarBtn); });

    // Search query
    const searchInput = screen.getByPlaceholderText(/search track, car, file/i);
    await act(async () => { fireEvent.change(searchInput, { target: { value: 'Ferrari' } }); });

    // Select session card
    const dateMatches = screen.getAllByText('2026/05/28 14:00');
    const sessionCard = dateMatches[dateMatches.length - 1].closest('div.backdrop-blur-md') || dateMatches[0].closest('div.backdrop-blur-md');
    if (sessionCard) {
      fireEvent.click(sessionCard);
      await waitFor(() => {
        expect(screen.getByText(/Back to Sessions/i)).toBeInTheDocument();
      });
    }
  });

  it('refreshes telemetry data when clicking Refresh in Navbar', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Totals')).toBeInTheDocument();
    });

    const refreshBtn = screen.getByTitle(/Refresh LMU Directory Scan/i);
    fireEvent.click(refreshBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/scan', expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) as unknown }) as unknown);
      expect(screen.getByText('Totals')).toBeInTheDocument();
    });
  });

  it('shows and dismisses the startup benchmark update toast', async () => {
    localStorage.removeItem('lmu.referenceUpdateSeen');
    startupScanStatus = {
      running: false,
      sessionScan: { running: false },
      referenceLaptimes: {
        started: true,
        running: false,
        checked: true,
        completedAt: '2026-09-18T12:00:00.000Z',
        refreshed: true,
        diff: {
          timestamp: '2026-09-18T12:00:00.000Z',
          totalEntries: 3,
          added: [],
          removed: [],
          updated: [1, 2, 3].map((n) => ({ key: `k${n}`, trackName: 'Spa', carClass: 'Hyper', patch: '1.4', type: 'updated' as const, oldAlienSec: 120, newAlienSec: 119 })),
        },
      },
    };

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('3 existing benchmarks changed.');
    });

    expect(screen.getByRole('link', { name: /Review in Settings/i })).toHaveAttribute('href', '/settings?section=reference-benchmarks');
    fireEvent.click(screen.getByRole('button', { name: /Dismiss reference lap time update notification/i }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await screen.findByText('Totals');
  });

  it('opens on the first-run page until a session is stored', async () => {
    const answer = global.fetch as ReturnType<typeof vi.fn>;
    const defaultAnswer = answer.getMockImplementation() as (url: string) => unknown;
    answer.mockImplementation((url: string) => url.includes('/api/status')
      ? Promise.resolve({ ok: true, json: () => Promise.resolve({ ...mockStatus, sessionsCount: 0 }) }) : defaultAnswer(url));
    window.history.replaceState(null, '', '/dashboard');
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Connect to Le Mans Ultimate/ })).toBeInTheDocument();
    expect(screen.queryByText('Totals')).not.toBeInTheDocument();
  });
});
