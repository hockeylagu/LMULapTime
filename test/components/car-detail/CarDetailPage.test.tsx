import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render as renderComponent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import type { CarDetail } from '../../../shared/types/cars/carDetail.js';
import type { CarClassPace, CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { clearCachedVehicleLogos, setCachedVehicleLogos } from '../../../src/api/vehicles/vehicleLogosApi.js';
import { CarDetailPage } from '../../../src/components/car-detail/CarDetailPage.js';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  LineChart: () => <div data-testid="line-chart" />,
  CartesianGrid: () => null, Line: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}));

const render = (ui: ReactNode) => renderComponent(ui, { wrapper: MemoryRouter });

const car: CarSummary = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 120, laps: 1200, km: 7000.4, layouts: 3,
  lastDrivenTimestamp: Date.UTC(2026, 10, 28, 12), paceLevel: 102.2, records: 1,
  bestPace: { sessionId: 's1', percentage: 101.9, lapTime: 137.25, track: 'Spa', layoutKey: 'spa_gp', car: 'BMW M4 LMGT3' } };
const spaLap = { sessionId: 's1', percentage: 101.9, lapTime: 137.25, track: 'Spa', layoutKey: 'spa_gp', car: 'BMW M4 LMGT3' };
const pace: CarClassPace = { carClass: 'GT3', level: 102.2, circuits: [], days: [{ day: '2026/11/28', sessions: 1, level: 102.2, best: spaLap }],
  sessions: [{ timestamp: Date.UTC(2026, 10, 28, 12), level: 102.2, best: spaLap }] };
const lastDriven = Date.UTC(2026, 10, 20, 12);
const DAY = 86_400_000;

const detail: CarDetail = {
  revision: 'r1', id: 'gt3-bmw-m4-lmgt3', car, pace, classCarsDriven: 2,
  facts: [{ label: 'Length', value: '4.89 m' }, { label: 'Steering ratio', value: '12.0:1', hint: 'At the default steering setting' }],
  circuits: [
    { layoutKey: 'spa_gp', trackVenue: 'Spa', trackCourse: '', track: 'Circuit de Spa-Francorchamps', laps: 400, sessions: 40, lastDrivenTimestamp: lastDriven,
      best: { lapTime: 137.25, sessionId: 's1' }, bestPacePercentage: 101.9,
      classBest: { lapTime: 137.25, car: 'BMW M4 LMGT3', sessionId: 's1', isThisCar: true }, gapToClassBest: 0 },
    { layoutKey: 'monza_gp', trackVenue: 'Monza', trackCourse: 'GP', track: 'Monza', laps: 796, sessions: 79, lastDrivenTimestamp: lastDriven + DAY,
      best: { lapTime: 107.512, sessionId: 'm1' }, bestPacePercentage: 102.5,
      classBest: { lapTime: 107.1, car: 'Lexus RCF LMGT3', sessionId: 'l1', isThisCar: false }, gapToClassBest: 0.412 },
    { layoutKey: 'unknown', trackVenue: 'Nowhere Ring', trackCourse: '', track: 'Nowhere Ring', laps: 4, sessions: 1, lastDrivenTimestamp: lastDriven - DAY,
      best: { lapTime: 90, sessionId: 'n1' }, bestPacePercentage: null,
      classBest: { lapTime: 90, car: 'BMW M4 LMGT3', sessionId: 'n1', isThisCar: true }, gapToClassBest: 0 },
  ],
  latestSessions: [
    { id: 's1', timestamp: Date.UTC(2026, 10, 28, 12), sessionType: 'Race', sessionName: 'R1', trackVenue: 'Spa', trackCourse: '', layoutKey: 'spa_gp',
      track: 'Circuit de Spa-Francorchamps', bestLapTime: 137.25 },
    { id: 'm1', timestamp: Date.UTC(2026, 10, 27, 12), sessionType: 'Practice', sessionName: 'P1', trackVenue: 'Monza', trackCourse: 'GP', layoutKey: 'monza_gp',
      track: 'Monza', bestLapTime: null },
    ...Array.from({ length: 10 }, (_, index) => ({ id: `x${index}`, timestamp: Date.UTC(2026, 10, 26 - index, 12), sessionType: 'Practice', sessionName: 'P1',
      trackVenue: 'Monza', trackCourse: 'GP', layoutKey: 'monza_gp', track: 'Monza', bestLapTime: 108 + index })),
  ],
};

/** A car answer the test releases. */
function deferred(): { promise: Promise<CarDetail>; resolve: (body: CarDetail) => void } {
  const gate = {} as { promise: Promise<CarDetail>; resolve: (body: CarDetail) => void };
  gate.promise = new Promise<CarDetail>(done => { gate.resolve = done; });
  return gate;
}

type Answer = CarDetail | { status: number; error: string } | Promise<CarDetail>;

function mockApi(answer: () => Answer) {
  const fetchMock = vi.fn((path: string) => {
    if (!path.startsWith('/api/cars/')) return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    if (path.endsWith('/setups')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'gt3-bmw-m4-lmgt3', setups: [], files: [], saved: [] }) });
    const result = answer();
    if (result instanceof Promise) return result.then(body => ({ ok: true, json: () => Promise.resolve(body) }));
    return 'status' in result
      ? Promise.resolve({ ok: false, status: result.status, json: () => Promise.resolve({ error: result.error }) })
      : Promise.resolve({ ok: true, json: () => Promise.resolve(result) });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const renderPage = (onSelectSession = vi.fn()) => render(<CarDetailPage carId="gt3-bmw-m4-lmgt3" onSelectSession={onSelectSession} />);
const loaded = () => screen.findByRole('heading', { level: 2, name: 'BMW M4 LMGT3' });

describe('CarDetailPage', () => {
  afterEach(() => { vi.restoreAllMocks(); clearCachedVehicleLogos(); });

  it('heads the page with the car, its totals and its facts', async () => {
    const fetchMock = mockApi(() => detail);
    renderPage();
    await loaded();
    expect(fetchMock).toHaveBeenCalledWith('/api/cars/gt3-bmw-m4-lmgt3', expect.anything());
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Back to Cars' })).toHaveAttribute('href', '/cars?carClass=GT3');
    const figures = screen.getByTestId('car-figures');
    expect(within(figures).getByText('Your class best').parentElement).toHaveAttribute('title', 'Circuits where this car holds your best lap of the class');
    expect(figures).not.toHaveTextContent('circuits');
    for (const [label, value] of [['Laps', '1,200'], ['Distance', '7,000 km'], ['Sessions', '120'], ['Circuits', '3'], ['Your class best', '1 of 3']]) {
      expect(within(figures).getByText(label).nextElementSibling).toHaveTextContent(value);
    }
    expect(screen.getByTestId('car-pace')).toHaveTextContent('Good102.2%');
    const facts = screen.getByTestId('car-facts');
    expect(facts).toHaveTextContent('Length4.89 mSteering ratio12.0:1');
    expect(within(facts).getByText('12.0:1').parentElement).toHaveAttribute('title', 'At the default steering setting');
  });

  it('shows no facts row when the package states none', async () => {
    mockApi(() => ({ ...detail, facts: [] }));
    renderPage();
    await loaded();
    expect(screen.queryByTestId('car-facts')).not.toBeInTheDocument();
  });

  it('lists the circuits against the benchmark and the class best', async () => {
    setCachedVehicleLogos({ Lexus: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>' });
    mockApi(() => detail);
    renderPage();
    await loaded();
    const table = screen.getByRole('table', { name: 'Your laps in this car by circuit' });
    expect(screen.getByRole('region', { name: /^Circuits/ })).toHaveTextContent(/^Circuits3/);
    const [header, ...rows] = within(table).getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Circuit', 'Best lap', 'Benchmark pace', 'Class gap', 'Your class best', 'Laps', 'Sessions', 'Last driven']);
    // Sortable columns carry aria-sort; the server's order shows as the active sort on the benchmark pace.
    expect(within(header).getAllByRole('columnheader').map(cell => cell.getAttribute('aria-sort')))
      .toEqual(['none', null, 'ascending', 'none', null, 'none', 'none', 'none']);
    // Strongest first, the unrated circuit last; short names, the full one on hover, each to its track page on the class.
    expect(rows.map(row => within(row).getByRole('rowheader').textContent)).toEqual(['Spa', 'Monza', 'Nowhere Ring']);
    const spa = within(rows[0]).getByRole('link', { name: 'Spa' });
    expect(spa).toHaveAttribute('title', 'Circuit de Spa-Francorchamps');
    expect(spa).toHaveAttribute('href', `/track/${encodeURIComponent('Circuit de Spa-Francorchamps')}?carClass=GT3&track=Circuit+de+Spa-Francorchamps`);

    // The class best is gold and says so in words; another car's best is a gap, then the holder, a link to its page.
    const spaBest = within(rows[0]).getByRole('link', { name: '2:17.250' });
    expect(spaBest).toHaveAttribute('href', '/session/s1');
    expect(spaBest).toHaveClass('text-lmu-personal-best');
    expect(within(rows[0]).getByText('Your best')).toBeInTheDocument();
    const monzaBest = within(rows[1]).getByRole('link', { name: '1:47.512' });
    expect(monzaBest).toHaveAttribute('href', '/session/m1');
    expect(monzaBest).not.toHaveClass('text-lmu-personal-best');
    const holder = within(rows[1]).getByRole('link', { name: 'Lexus RCF LMGT3' });
    expect(holder).toHaveAttribute('href', '/car/gt3-lexus-rcf-lmgt3');
    expect(holder).toHaveAttribute('title', '1:47.100 in the Lexus RCF LMGT3');
    expect(within(holder).getByTestId('car-logo')).toHaveAttribute('aria-hidden', 'true');
    expect(within(rows[1]).getByText('+0.412')).toBeInTheDocument();
    expect(within(rows[1]).getAllByRole('cell').map(cell => cell.textContent).slice(1, 6)).toEqual(['Good102.5%', '+0.412', 'Lexus RCF LMGT3', '796', '79']);
    // A row this car holds: an empty gap cell, "Your best" on the holder's left edge; another holder's row has both.
    const [spaGap, spaHolder] = within(rows[0]).getAllByRole('cell').slice(2, 4);
    expect(spaGap).toBeEmptyDOMElement();
    expect(spaHolder).toHaveTextContent(/^Your best$/);
    const [monzaGap, monzaHolder] = within(rows[1]).getAllByRole('cell').slice(2, 4);
    expect(monzaGap).toHaveTextContent('+0.412');
    expect(within(monzaHolder).getByRole('link', { name: 'Lexus RCF LMGT3' })).toBe(holder);
    // No rating: one dash glyph, the car list's.
    expect(within(rows[2]).getAllByRole('cell')[1]).toHaveTextContent(/^—$/);
    expect(within(table).queryByText('–')).not.toBeInTheDocument();
  });

  it('leaves the class columns out when no other car of the class was driven', async () => {
    mockApi(() => ({ ...detail, classCarsDriven: 1 }));
    renderPage();
    await loaded();
    const table = screen.getByRole('table', { name: 'Your laps in this car by circuit' });
    const [header, ...rows] = within(table).getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Circuit', 'Best lap', 'Benchmark pace', 'Laps', 'Sessions', 'Last driven']);
    expect(table.querySelectorAll('col')).toHaveLength(6);
    expect(within(table).queryByText('Your best')).not.toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: 'Class gap' })).not.toBeInTheDocument();
    expect(within(rows[0]).getAllByRole('cell')).toHaveLength(5);
    // The class best stays gold.
    expect(within(rows[0]).getByRole('link', { name: '2:17.250' })).toHaveClass('text-lmu-personal-best');
  });

  it('sorts the circuits by a column, flips on a second click and keeps the unrated last', async () => {
    mockApi(() => detail);
    renderPage();
    await loaded();
    const table = screen.getByRole('table', { name: 'Your laps in this car by circuit' });
    const names = () => within(table).getAllByTestId('car-circuit-row').map(row => within(row).getByRole('rowheader').textContent);
    const header = (name: string) => within(table).getByRole('columnheader', { name });
    const sortBy = (name: string) => fireEvent.click(within(header(name)).getByRole('button'));

    sortBy('Laps');
    expect(names()).toEqual(['Monza', 'Spa', 'Nowhere Ring']);
    expect(header('Laps')).toHaveAttribute('aria-sort', 'descending');
    expect(header('Benchmark pace')).toHaveAttribute('aria-sort', 'none');
    sortBy('Laps');
    expect(names()).toEqual(['Nowhere Ring', 'Spa', 'Monza']);
    expect(header('Laps')).toHaveAttribute('aria-sort', 'ascending');

    sortBy('Last driven');
    expect(names()).toEqual(['Monza', 'Spa', 'Nowhere Ring']);
    sortBy('Last driven');
    expect(names()).toEqual(['Nowhere Ring', 'Spa', 'Monza']);

    // Unrated stays last whichever way the pace runs.
    sortBy('Benchmark pace');
    expect(names()).toEqual(['Spa', 'Monza', 'Nowhere Ring']);
    sortBy('Benchmark pace');
    expect(names()).toEqual(['Monza', 'Spa', 'Nowhere Ring']);

    sortBy('Circuit');
    expect(names()).toEqual(['Monza', 'Nowhere Ring', 'Spa']);
    // The gap to the class best: "Your best" first (0), then the smallest gap.
    sortBy('Class gap');
    expect(names()).toEqual(['Spa', 'Nowhere Ring', 'Monza']);
    expect(within(table).queryByRole('button', { name: 'Best lap' })).not.toBeInTheDocument();
  });

  it('lists the latest sessions, each a link, and all sessions in the car', async () => {
    mockApi(() => detail);
    renderPage();
    await loaded();
    const latest = screen.getByRole('region', { name: 'Latest sessions' });
    const rows = within(latest).getAllByTestId('car-session-row');
    expect(rows).toHaveLength(12);
    expect(rows.slice(0, 3).map(row => row.getAttribute('href'))).toEqual(['/session/s1', '/session/m1', '/session/x0']);
    expect(rows[0]).toHaveTextContent(/SpaR12:17\.250$/);
    expect(within(rows[0]).getByText('Spa')).toHaveAttribute('title', 'Circuit de Spa-Francorchamps');
    expect(rows[1]).toHaveTextContent(/MonzaP1—$/);
    expect(rows[2]).toHaveTextContent(/MonzaP11:48\.000$/);
    expect(within(latest).getByRole('link', { name: 'All sessions' })).toHaveAttribute('href', '/dashboard?carClass=GT3&q=BMW+M4+LMGT3');
    // The chart and the sessions share a row: two thirds and one third.
    const chart = screen.getByRole('region', { name: 'Benchmark pace over time' });
    expect(chart.parentElement).toHaveClass('col-span-2');
    expect(chart.parentElement?.parentElement).toBe(latest.parentElement);
    // The chart spaces its sessions evenly on request, as on the car list.
    const axis = within(chart).getByRole('group', { name: 'Horizontal axis' });
    fireEvent.click(within(axis).getByRole('button', { name: /^By session/ }));
    expect(within(axis).getByRole('button', { name: /^By session/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(chart).getByText('Sessions', { selector: 'dt' }).parentElement).toHaveTextContent('1');
  });

  it('shows the loading state until the car arrives', async () => {
    const gate = deferred();
    mockApi(() => gate.promise);
    renderPage();
    expect(screen.getByTestId('car-detail-loading')).toBeInTheDocument();
    gate.resolve(detail);
    await loaded();
    expect(screen.queryByTestId('car-detail-loading')).not.toBeInTheDocument();
  });

  it('reports a failed load and loads again on retry', async () => {
    let fail = true;
    const fetchMock = mockApi(() => (fail ? { status: 503, error: 'Session summaries are rebuilding' } : detail));
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unable to load the car');
    expect(alert).toHaveTextContent('Session summaries are rebuilding');
    expect(within(alert).getByRole('link', { name: 'Return to Cars' })).toHaveAttribute('href', '/cars');
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await loaded();
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/cars/gt3-bmw-m4-lmgt3')).toHaveLength(2);
  });

  it('says when the car is not found', async () => {
    mockApi(() => ({ status: 404, error: 'Car not found' }));
    renderPage();
    expect(await screen.findByText('Car not found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return to Cars' })).toHaveAttribute('href', '/cars');
  });

  it('shows the header and one message for a car never driven', async () => {
    mockApi(() => ({ ...detail, car: { ...car, laps: 0, sessions: 0, km: 0, layouts: 0, records: 0, lastDrivenTimestamp: null, paceLevel: null, bestPace: null },
      pace: null, circuits: [], latestSessions: [] }));
    renderPage();
    await loaded();
    expect(screen.getByText('No laps in this car yet')).toBeInTheDocument();
    expect(screen.getByText('Not driven yet')).toBeInTheDocument();
    expect(screen.getByTestId('car-facts')).toBeInTheDocument();
    expect(screen.queryByTestId('car-figures')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Benchmark pace over time')).not.toBeInTheDocument();
  });

  it('says so in the chart card and dashes the pace with laps but no rated lap', async () => {
    mockApi(() => ({ ...detail, car: { ...car, paceLevel: null, bestPace: null }, pace: null,
      circuits: detail.circuits.map(circuit => ({ ...circuit, bestPacePercentage: null })) }));
    renderPage();
    await loaded();
    expect(screen.getByText('No dry lap on a circuit with a benchmark yet.')).toBeInTheDocument();
    expect(screen.getByTestId('car-pace')).toHaveTextContent(/^—$/);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.every(row => within(row).getAllByRole('cell')[1].textContent === '—')).toBe(true);
  });
});
