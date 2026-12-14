import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { Dashboard } from '../../../src/components/dashboard/Dashboard.js';
import { makeSessionCard } from '../../helpers/sessionCardFixture.js';
import { makeDashboardData, makeDashboardMetrics, makeDashboardTrends, makeLatestOuting, mockDashboardApi } from '../../helpers/dashboardDataFixture.js';
import { chooseValue } from '../../helpers/selectControl.js';
import { currentUrl } from '../../helpers/location.js';

vi.mock('../../../src/components/track-detail/TrackCircuitLayout.js', () => ({ TrackCircuitLayout: () => null }));

const urlParams = () => new URLSearchParams(window.location.search);
const lastDashboardQuery = (fetchMock: ReturnType<typeof mockDashboardApi>) =>
  new URLSearchParams(fetchMock.mock.calls.map(([url]) => url).findLast(url => url.startsWith('/api/dashboard'))?.split('?')[1]);

describe('Dashboard component', () => {
  const sessions = [
    { id: 'sess-spa-1', trackVenue: 'Spa', timeString: '2026/05/28 14:00', sessionType: 'Practice', sessionName: 'P1',
      matchingReplayFile: { name: 'spa.vcr', path: 'C:\\spa.vcr' },
      playerDriver: { name: 'Player', carType: 'Ferrari 499P', carClass: 'Hyper', bestLapTime: 122, driverOrdinal: 0, bestLapOrdinal: 3, lapsCount: 5 } },
    { id: 'sess-monza-1', trackVenue: 'Monza', timeString: '2026/05/29 16:00', sessionType: 'Qualifying', sessionName: 'Q1',
      playerDriver: { name: 'Player', carType: 'Porsche 911 GT3', carClass: 'GT3', bestLapTime: 108, lapsCount: 4 } },
  ].map(session => makeSessionCard(session));
  const metrics = makeDashboardMetrics({
    sessionsCount: 5, totalLaps: 22, cleanLaps: 18, cleanLapsPercentage: 82, totalDistanceKm: 120, totalDrivingSeconds: 3600,
    maxTopSpeed: 312.5, maxTopSpeedTrack: 'Fuji', maxTopSpeedCar: 'BMW M4 LMGT3', raceSessionsCount: 1, raceWinsCount: 1, racePodiumsCount: 1,
    rankedTracks: ['Spa', 'Monza', 'Paul Ricard (1A)', 'Imola', 'Le Mans'].map((track, index) => ({ track, laps: 10 - index, km: 50 - index })),
    rankedCars: [{ car: 'Ferrari 499P', laps: 5, km: 35 }],
    bestTrackRefLaps: [{ sessionId: 'sess-spa-1', percentage: 100.1, category: 'Alien', lapTime: 122, track: 'Spa', car: 'Ferrari 499P' }],
  });
  const tracks = ['Spa', 'Monza'].map(track => ({ track, trackVenue: track, trackCourse: '' }));
  const data = makeDashboardData({ sessions, metrics, tracks, replayCount: 1 });

  beforeEach(() => { window.history.replaceState(null, '', '/dashboard'); });

  it('renders the server summaries and sessions and selects a session', async () => {
    mockDashboardApi(data);
    const onSelectSession = vi.fn();
    render(<Dashboard onSelectSession={onSelectSession} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);

    const totals = await screen.findByRole('region', { name: 'Totals' });
    expect(within(totals).getByText('22')).toBeInTheDocument();
    // The four tiles are compact section cards named by their headings, each filling the row's height; a show-all toggle
    // (five circuits here) is the tile's last part, pushed to its foot.
    const tiles = ['Circuits', 'Cars', 'Best pace', 'Totals'].map(name => screen.getByRole('region', { name }));
    for (const tile of tiles) expect(tile).toHaveClass('p-4', 'rounded-2xl', 'h-full', 'flex', 'flex-col');
    const showAll = within(tiles[0]).getByRole('button', { name: 'Show All 5 Circuits' });
    expect(showAll).toBe(tiles[0].lastElementChild);
    expect(showAll).toHaveClass('mt-auto');
    expect(screen.getByText('5 sessions')).toBeInTheDocument();
    expect(screen.getAllByText('Spa').length).toBeGreaterThan(0);

    const sessionCard = screen.getByText('2026/05/28 14:00').closest('div.cursor-pointer');
    fireEvent.click(sessionCard!);
    expect(onSelectSession).toHaveBeenCalledWith('sess-spa-1');
  });

  it('hides the summary cards until the server reports sessions', async () => {
    const fetchMock = mockDashboardApi(makeDashboardData());
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(await screen.findByText('No sessions match these filters.')).toBeInTheDocument();
    expect(screen.queryByText('Totals')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-hero-command-center')).not.toBeInTheDocument();
  });

  it('shows the server error', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: 'Dashboard is offline' }) })) as unknown as typeof fetch;
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard is offline');
  });

  it('writes track, search and session type filters to the URL and the request', async () => {
    const fetchMock = mockDashboardApi(data);
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    await screen.findByText('Totals');

    chooseValue(screen.getByRole('combobox', { name: 'Filter by track' }), 'Spa');
    fireEvent.change(screen.getByPlaceholderText(/search track, car, file/i), { target: { value: 'Porsche' } });
    fireEvent.click(screen.getByRole('button', { name: 'Qualifying' }));

    expect(urlParams().get('track')).toBe('Spa');
    expect(urlParams().get('q')).toBe('Porsche');
    expect(urlParams().get('type')).toBe('Qualifying');
    await waitFor(() => expect(lastDashboardQuery(fetchMock).get('type')).toBe('Qualifying'));
    expect(lastDashboardQuery(fetchMock).get('track')).toBe('Spa');
    expect(lastDashboardQuery(fetchMock).get('q')).toBe('Porsche');
  });

  it('requests the URL-backed filters on mount and shows the table view', async () => {
    window.history.replaceState(null, '', '/dashboard?track=Monza&type=Qualifying&q=Porsche&sort=date-asc&view=table');
    const fetchMock = mockDashboardApi(makeDashboardData({ ...data, sessions: [sessions[1]], total: 1 }));
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Porsche 911 GT3')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filter by track' })).toHaveTextContent('Monza');
    expect(Object.fromEntries(lastDashboardQuery(fetchMock))).toEqual({
      track: 'Monza', type: 'Qualifying', q: 'Porsche', sort: 'date-asc', hideEmpty: 'true', pageSize: '25',
    });
  });

  it('keeps the full layout name as the filter value from the leaderboard, showing short names in short-name order', async () => {
    const venue = 'Bahrain International Circuit', outer = `${venue} (Outer Circuit)`;
    window.history.replaceState(null, '', `/dashboard?${new URLSearchParams({ track: outer, carClass: 'GT3' })}`);
    mockDashboardApi(makeDashboardData({ ...data, tracks: [
      { track: 'Autodromo Nazionale Monza', trackVenue: 'Autodromo Nazionale Monza', trackCourse: '' },
      { track: venue, trackVenue: venue, trackCourse: venue }, { track: outer, trackVenue: venue, trackCourse: 'Outer Circuit' },
      { track: 'Circuit de la Sarthe', trackVenue: 'Circuit de la Sarthe', trackCourse: '' },
    ] }));
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    await screen.findByText('Totals');

    const trackSelect = screen.getByRole('combobox', { name: 'Filter by track' });
    expect(trackSelect).toHaveTextContent('Bahrain Outer');
    expect(trackSelect).toHaveAttribute('title', outer);
    fireEvent.click(trackSelect);
    const options = within(screen.getByRole('listbox', { name: 'Filter by track' })).getAllByRole('option');
    expect(options.map(option => option.textContent)).toEqual(['All Tracks (4)', 'Bahrain', 'Bahrain Outer', 'Le Mans', 'Monza']);
    expect(options[3]).toHaveAttribute('title', 'Circuit de la Sarthe');
    chooseValue(trackSelect, venue);
    expect(trackSelect).toHaveTextContent('Bahrain');
    expect(urlParams().get('track')).toBe(venue);
    expect(urlParams().get('carClass')).toBe('GT3');

    fireEvent.click(screen.getByRole('button', { name: 'Reset track filter' }));
    expect(trackSelect).toHaveTextContent('All Tracks');
    expect(urlParams().has('track')).toBe(false);
  });

  it('resets every filter in one URL update', async () => {
    window.history.replaceState(null, '', '/dashboard?track=Spa&carClass=GT3&type=Race&q=None&hasReplay=true');
    mockDashboardApi(makeDashboardData({ ...data, sessions: [], total: 0 }));
    const setSelectedCarClass = vi.fn();
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={setSelectedCarClass} />);

    await screen.findByText('Totals');
    fireEvent.click(screen.getByRole('button', { name: /Reset All Filters/i }));
    expect(setSelectedCarClass).toHaveBeenCalledWith('All');
    for (const key of ['track', 'carClass', 'type', 'q', 'hasReplay']) expect(urlParams().has(key)).toBe(false);
  });

  it('toggles the empty-session and replay filters in the URL', async () => {
    mockDashboardApi(data);
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    await screen.findByText('Totals');

    fireEvent.click(screen.getByRole('button', { name: /Hide Empty Sessions/i }));
    expect(urlParams().get('hideEmpty')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /Filter sessions with replay/i }));
    expect(urlParams().get('hasReplay')).toBe('true');
  });

  it('opens a benchmark lap session', async () => {
    mockDashboardApi(data);
    const onSelectSession = vi.fn();
    render(<Dashboard onSelectSession={onSelectSession} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    fireEvent.click(await screen.findByTitle('Open session details for Spa'));
    expect(onSelectSession).toHaveBeenCalledWith('sess-spa-1');
  });

  it('expands every summary card together and reveals the extended driving statistics', async () => {
    mockDashboardApi(data);
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    await screen.findByText('Totals');
    expect(screen.queryByText('Clean flying laps')).not.toBeInTheDocument();
    expect(screen.queryByText('Le Mans')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show All Driving Stats/i }));
    expect(screen.getByText('Clean flying laps')).toBeInTheDocument();
    expect(screen.getByText('Race wins · podiums')).toBeInTheDocument();
    expect(screen.getByText('Pit stops')).toBeInTheDocument();
    expect(screen.getByText('Le Mans')).toBeInTheDocument();
    expect(screen.getByTestId('overview-fun-facts')).toHaveTextContent('312.5 km/h');

    fireEvent.click(screen.getAllByRole('button', { name: /Show Top 4 Only/i })[0]);
    expect(screen.queryByText('Clean flying laps')).not.toBeInTheDocument();
  });

  it('switches between cards and table and selects a session from the table', async () => {
    mockDashboardApi(data);
    const onSelectSession = vi.fn();
    render(<Dashboard onSelectSession={onSelectSession} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    await screen.findByText('Totals');

    fireEvent.click(screen.getByRole('button', { name: /Table view/i }));
    const table = screen.getByRole('table');
    fireEvent.click(within(table).getByText('2026/05/28 14:00').closest('tr')!);
    expect(onSelectSession).toHaveBeenCalledWith('sess-spa-1');

    fireEvent.click(screen.getByRole('button', { name: /Cards view/i }));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('opens the latest outing best lap from the hero', async () => {
    const latestOuting = makeLatestOuting({ id: 'sess-hero-replay', trackName: 'Spa', trackVenue: 'Spa', sessionType: 'Race',
      hasReplay: true, driverOrdinal: 0, bestLapOrdinal: 2, bestLapNumber: 3 });
    mockDashboardApi(makeDashboardData({ ...data, trends: makeDashboardTrends({ hasData: true, latestOuting }) }));
    render(<Dashboard onSelectSession={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);

    fireEvent.click(await screen.findByTestId('hero-launch-replay-btn'));
    expect(currentUrl()).toContain('/telemetry?');
    expect(currentUrl()).toContain('sessionId=sess-hero-replay');
    expect(currentUrl()).toContain('driverOrdinal=0');
    expect(currentUrl()).toContain('lapOrdinal=2');
  });
});
