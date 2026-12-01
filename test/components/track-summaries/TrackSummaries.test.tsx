import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render as renderComponent, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import userEvent from '@testing-library/user-event';
import { invalidateReferenceLaptimes } from '../../../src/api/referenceApi.js';
import { TrackSummaries } from '../../../src/components/track-summaries/TrackSummaries.js';
import type { TrackSummary } from '../../../shared/types/index.js';
import { makeTrackSummary } from '../../helpers/trackSummaryFixture.js';
import { chooseValue, openSelect } from '../../helpers/selectControl.js';

const render = (ui: ReactNode) => renderComponent(ui, { wrapper: MemoryRouter });

type FetchReply = { ok: boolean; status?: number; json: () => Promise<unknown> };
const reply = (body: unknown): Promise<FetchReply> => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

/** Answers `/api/tracks` with `tracks` (by requested class when a function), the benchmarks with `reference`, else `{}`. */
function mockApi(tracks: TrackSummary[] | ((carClass: string) => TrackSummary[]), reference: () => Promise<FetchReply> = () => reply({})) {
  const fetchMock = vi.fn((path: string) => {
    if (path.startsWith('/api/tracks?')) {
      const carClass = new URLSearchParams(path.split('?')[1]).get('carClass') ?? '';
      return reply({ tracks: typeof tracks === 'function' ? tracks(carClass) : tracks });
    }
    return path === '/api/reference-laptimes' ? reference() : reply({});
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

/** The circuit names of the cards, in page order. */
const cardNames = () => screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent);

const noSessions = (track: TrackSummary): TrackSummary => ({ ...track, sessionsCount: 0, totalLaps: 0, bestLapTime: null, bestLapDriver: '',
  bestLapCar: '', bestLapClass: '', bestS1: null, bestS2: null, bestS3: null, theoreticalBest: null, carsUsed: [] });

describe('TrackSummaries component', () => {
  beforeEach(() => {
    invalidateReferenceLaptimes();
  });

  const spa = makeTrackSummary({ trackVenue: 'Spa', totalLaps: 15, bestLapTime: 122, bestLapDriver: 'Player', bestLapCar: 'Ferrari 499P',
    bestLapClass: 'Hyper', bestS1: 34, bestS2: 42, bestS3: 46, theoreticalBest: 122, carsUsed: ['Ferrari 499P'] });
  const monza = makeTrackSummary({ trackVenue: 'Monza', totalLaps: 5, bestLapTime: 108, bestLapDriver: 'Player', bestLapCar: 'Porsche 911 GT3',
    bestLapClass: 'GT3', bestS1: 28, bestS2: 38, bestS3: 42, theoreticalBest: 108, carsUsed: ['Porsche 911 GT3'] });

  it('renders track cards and allows selecting a track', async () => {
    mockApi([spa, monza]);
    const onSelectTrack = vi.fn();
    render(<TrackSummaries onSelectTrack={onSelectTrack} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Tracks' })).toBeInTheDocument();
    expect(screen.getByText('Spa')).toBeInTheDocument();
    expect(screen.getByText('Monza')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'View Spa records' }));
    expect(onSelectTrack).toHaveBeenCalledWith(expect.objectContaining({ trackVenue: 'Spa', identityVenue: 'Spa', trackCourse: '' }));
  });

  it('filters by car class and sorts tracks', async () => {
    mockApi([spa, monza]);
    const setSelectedCarClass = vi.fn();
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={setSelectedCarClass} />);
    await screen.findByText('Spa');

    fireEvent.click(screen.getByRole('button', { name: 'GT3' }));
    expect(setSelectedCarClass).toHaveBeenCalledWith('GT3');

    const sortSelect = screen.getByRole('combobox');
    chooseValue(sortSelect, 'name-desc');
    chooseValue(sortSelect, 'pace-asc');
    chooseValue(sortSelect, 'last-session-desc');
  });

  const circuit = (trackVenue: string, layoutKey: string) => ({ ...spa, trackVenue, identityVenue: trackVenue, layoutKey });

  it('names each circuit by its short name, the full one on hover, and sorts by the short name', async () => {
    mockApi([circuit('Autodromo Nazionale Monza', 'monza_gp'), circuit('Algarve International Circuit', 'portimao_wec'),
      circuit('Circuit de la Sarthe', 'sarthe_full')]);
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByRole('heading', { level: 3, name: 'Le Mans' })).toHaveAttribute('title', 'Circuit de la Sarthe');
    expect(screen.getByRole('link', { name: 'View Portimão records' })).toBeInTheDocument();
    expect(cardNames()).toEqual(['Le Mans', 'Monza', 'Portimão']);
    chooseValue(screen.getByRole('combobox'), 'name-desc');
    expect(cardNames()).toEqual(['Portimão', 'Monza', 'Le Mans']);
  });

  it('loads the summaries of the selected class', async () => {
    const fetchMock = mockApi(carClass => carClass === 'GT3'
      ? [{ ...spa, totalLaps: 4, bestLapTime: 140, theoreticalBest: 140, bestS1: 43, bestS2: 48, bestS3: 49 }]
      : [{ ...spa, sessionsCount: 2, totalLaps: 12, bestLapTime: 130, theoreticalBest: 130, bestS1: 40, bestS2: 45, bestS3: 45 }]);
    const { rerender } = render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);

    expect(await screen.findByText('2 Sessions • 12 Total Laps')).toBeInTheDocument();
    expect(screen.getAllByText('2:10.000')).toHaveLength(2);

    rerender(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="GT3" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByText('1 Session • 4 Total Laps')).toBeInTheDocument();
    expect(screen.getAllByText('2:20.000')).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledWith('/api/tracks?carClass=GT3', expect.anything());
  });

  it('shows why the circuits could not load', async () => {
    global.fetch = vi.fn((path: string) => path.startsWith('/api/tracks')
      ? Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: 'Circuits are offline' }) })
      : reply({})) as unknown as typeof fetch;
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByText('Circuits are offline')).toBeInTheDocument();
  });

  it('handles empty track summaries list', async () => {
    mockApi([]);
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);

    await waitFor(() => expect(screen.queryByText('Loading benchmark targets…')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 2, name: 'Tracks' })).toBeInTheDocument();
    expect(screen.getByText('No track records yet')).toBeInTheDocument();
    expect(screen.getByText('No track records yet').parentElement).toHaveClass('py-12', 'rounded-2xl');
    expect(screen.getByRole('link', { name: 'Check the results folder in Settings' })).toHaveAttribute('href', '/settings');
  });

  it('opens a track with Enter and retains class context in native links', async () => {
    const user = userEvent.setup();
    const onSelectTrack = vi.fn();
    mockApi([noSessions(spa), monza]);
    render(<TrackSummaries onSelectTrack={onSelectTrack} selectedCarClass="GT3" setSelectedCarClass={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText('Loading benchmark targets…')).not.toBeInTheDocument());
    await screen.findByText('Monza');
    const link = screen.getByRole('link', { name: 'View Monza records' });
    expect(link).toHaveAttribute('href', '/track/Monza?track=Monza&carClass=GT3');
    link.focus();
    await user.keyboard('{Enter}');
    expect(onSelectTrack).toHaveBeenCalledWith(expect.objectContaining({ identityVenue: 'Monza', trackCourse: '' }));
    onSelectTrack.mockClear();
    // The test DOM cannot open another tab; cancel only the simulated browser default.
    document.addEventListener('click', event => event.preventDefault(), { once: true });
    fireEvent.click(link, { ctrlKey: true });
    expect(onSelectTrack).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'GT3' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Hypercar' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('No sessions recorded for this class.')).toBeInTheDocument();
  });

  it('shows the API error and retries without discarding track records', async () => {
    const user = userEvent.setup();
    let referenceRequests = 0;
    mockApi([spa, monza], () => {
      referenceRequests += 1;
      return referenceRequests === 1
        ? Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ error: 'Benchmark service is offline' }) })
        : reply({ entries: {} });
    });
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Benchmark service is offline');
    expect(await screen.findByRole('link', { name: 'View Monza records' })).toBeInTheDocument();
    openSelect(screen.getByRole('combobox'));
    expect(screen.getByRole('option', { name: 'Pace / Benchmark (Best First)' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    await screen.findByRole('link', { name: 'Review benchmarks in Settings' });
    expect(referenceRequests).toBe(2);
  });

  it('announces benchmark loading and disables pace sorting until valid targets arrive', async () => {
    let finish: ((value: FetchReply) => void) | undefined;
    mockApi([spa, monza], () => new Promise(resolve => { finish = resolve; }));
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading benchmark targets');
    openSelect(screen.getByRole('combobox'));
    expect(screen.getByRole('option', { name: 'Pace / Benchmark (Best First)' })).toHaveAttribute('aria-disabled', 'true');
    finish?.({ ok: true, json: () => Promise.resolve({ entries: { monza: { trackName: 'Monza', carClass: 'GT3', targets: { alienSec: 100 } } } }) });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Pace / Benchmark (Best First)' })).not.toHaveAttribute('aria-disabled'));
  });

  it('explains absent lap and sector data instead of presenting placeholders as records', async () => {
    mockApi([{ ...spa, bestLapTime: null, bestS1: null, bestS2: null, bestS3: null, theoreticalBest: null }]);
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByText('No completed lap time recorded.')).toBeInTheDocument();
    expect(screen.queryByText('--:--.---')).not.toBeInTheDocument();
  });

  it('keeps long Unicode names and encoded navigation intact', async () => {
    const name = `Circuit Étoile & 東京 🏎️ ${'LongLayout'.repeat(15)}`;
    mockApi([{ ...spa, trackVenue: name, identityVenue: name }]);
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByRole('heading', { name })).toHaveAttribute('dir', 'auto');
    expect(screen.getByRole('link', { name: `View ${name} records` })).toHaveAttribute('href', `/track/${encodeURIComponent(name)}?${new URLSearchParams({ track: name })}`);
  });

  it('keeps custom courses separate in both ordinary and native navigation', async () => {
    const onSelectTrack = vi.fn();
    mockApi(['Short', 'Long'].map(trackCourse => ({ ...spa, trackVenue: `Custom Ring (${trackCourse})`, identityVenue: 'Custom Ring', trackCourse })));
    render(<TrackSummaries onSelectTrack={onSelectTrack} selectedCarClass="Hyper" setSelectedCarClass={vi.fn()} />);
    const short = await screen.findByRole('link', { name: 'View Custom Ring (Short) records' });
    expect(short).toHaveAttribute('href', '/track/Custom%20Ring%20(Short)?track=Custom+Ring+%28Short%29&carClass=Hyper');
    expect(screen.getByRole('link', { name: 'View Custom Ring (Long) records' })).toHaveAttribute('href',
      '/track/Custom%20Ring%20(Long)?track=Custom+Ring+%28Long%29&carClass=Hyper');
    fireEvent.click(short);
    expect(onSelectTrack).toHaveBeenCalledWith(expect.objectContaining({ identityVenue: 'Custom Ring', trackCourse: 'Short' }));
  });

  it('qualifies a sector sum slower than the recorded best', async () => {
    mockApi([{ ...spa, bestLapTime: 120 }]);
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByText('Sector timing differs from the recorded best.')).toBeInTheDocument();
    expect(screen.getByText('2:00.000')).toBeInTheDocument();
    expect(screen.getByText('2:02.000')).toBeInTheDocument();
  });

  it('keeps a recorded best visible when sector timings are incomplete', async () => {
    mockApi([{ ...spa, bestS2: null, theoreticalBest: null }]);
    render(<TrackSummaries onSelectTrack={vi.fn()} selectedCarClass="All" setSelectedCarClass={vi.fn()} />);
    expect(await screen.findByText('2:02.000')).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('Complete sector timings needed')).toBeInTheDocument();
  });
});
