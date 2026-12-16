import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render as renderComponent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import type { CarClassCircuit, CarClassGroup, CarClassPace, CarsOverview, CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { CarsPage } from '../../../src/components/cars/CarsPage.js';
import { CarsPaceChart } from '../../../src/components/cars/CarsPaceChart.js';
import { CarsPaceTooltip } from '../../../src/components/cars/CarsPaceTooltip.js';
import { buildPaceRows, buildSessionPaceRows, windowPaceRows } from '../../../src/components/cars/carsPaceSeries.js';
import { chooseValue } from '../../helpers/selectControl.js';

// The page's chart, with a button standing for a click on the second driving day.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  LineChart: ({ onClick }: { onClick?: (state: { activeTooltipIndex: string }) => void }) => (
    <button type="button" onClick={() => onClick?.({ activeTooltipIndex: '1' })}>Second day</button>
  ),
  CartesianGrid: () => null, Line: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}));

const render = (ui: ReactNode) => renderComponent(ui, { wrapper: MemoryRouter });

const car = (model: string, carClass: string, laps = 0, km = 0, pace: Partial<CarSummary> = {}): CarSummary => ({ model, carClass, sessions: laps ? Math.ceil(laps / 10) : 0, laps, km,
  layouts: laps ? 2 : 0, lastDrivenTimestamp: laps ? Date.UTC(2026, 10, 28, 12) : null, bestPace: null, paceLevel: null, records: 0, ...pace });
const best = (percentage: number, model: string) => ({ sessionId: 'pb', percentage, lapTime: 137.25, track: 'Spa', layoutKey: 'spa_gp', car: model });
const group = (carClass: string, cars: CarSummary[]): CarClassGroup => ({ carClass, cars, carsDriven: cars.filter(item => item.laps > 0).length,
  sessions: cars.reduce((sum, item) => sum + item.sessions, 0), laps: cars.reduce((sum, item) => sum + item.laps, 0), km: cars.reduce((sum, item) => sum + item.km, 0) });

/** The fixtures' circuits by their layout keys. */
const LAYOUT_KEYS: Record<string, string> = { Spa: 'spa_gp', Monza: 'monza_gp', Imola: 'imola_gp', Portimao: 'portimao_wec' };
const circuit = (track: string, percentage: number): CarClassCircuit => ({ sessions: 3, trackVenue: track, trackCourse: '',
  best: { sessionId: track, percentage, lapTime: 120, track, layoutKey: LAYOUT_KEYS[track], car: 'BMW M4 LMGT3' } });
const gt3Pace: CarClassPace = { carClass: 'GT3', level: 102.2,
  circuits: [circuit('Spa', 101.9), circuit('Monza', 102), circuit('Imola', 102.4), circuit('Portimao', 102.5)], days: [
  { day: '2026/05/04', sessions: 1, level: 105.2, best: { sessionId: 'first', percentage: 105.2, lapTime: 110.4, track: 'Monza', layoutKey: 'monza_gp', car: 'BMW M4 LMGT3' } },
  { day: '2026/11/28', sessions: 2, level: 102.2, best: { sessionId: 'latest', percentage: 101.9, lapTime: 137.25, track: 'Circuit de Spa-Francorchamps', layoutKey: 'spa_gp', car: 'Lexus RCF LMGT3' } },
], sessions: [] };
// The rated sessions behind the days: one in May, two on the 28th of November.
gt3Pace.sessions = [
  { timestamp: new Date(2026, 4, 4, 18).getTime(), level: 105.2, best: gt3Pace.days[0].best },
  { timestamp: new Date(2026, 10, 28, 10).getTime(), level: 102.6, best: { sessionId: 'mid', percentage: 103, lapTime: 112.3, track: 'Monza', layoutKey: 'monza_gp', car: 'BMW M4 LMGT3' } },
  { timestamp: new Date(2026, 10, 28, 14).getTime(), level: 102.2, best: gt3Pace.days[1].best },
];
const hyperPace: CarClassPace = { carClass: 'Hyper', level: null, circuits: [], days: [
  { day: '2026/06/01', sessions: 1, level: null, best: { sessionId: 'hy', percentage: 104, lapTime: 100, track: 'Monza', layoutKey: 'monza_gp', car: 'Ferrari 499P' } },
], sessions: [] };
hyperPace.sessions = [{ timestamp: new Date(2026, 5, 1, 12).getTime(), level: null, best: hyperPace.days[0].best }];

function overviewOf(classes: CarClassGroup[], pace: CarClassPace[]): CarsOverview {
  const totals = { cars: 0, carsDriven: 0, sessions: 0, laps: 0, km: 0 };
  for (const item of classes) { totals.cars += item.cars.length; totals.carsDriven += item.carsDriven; totals.sessions += item.sessions; totals.laps += item.laps; totals.km += item.km; }
  const classSplit = [gt3, hyper, lmp3].map(item => ({ carClass: item.carClass, cars: item.cars.length, carsDriven: item.carsDriven,
    sessions: item.sessions, laps: item.laps, km: item.km }));
  return { revision: 'r1', totals, classes, pace, classSplit };
}

const gt3 = group('GT3', [car('BMW M4 LMGT3', 'GT3', 1200, 7000.4, { bestPace: best(101.4, 'BMW M4 LMGT3'), paceLevel: 102.2, records: 3 }),
  car('Lexus RCF LMGT3', 'GT3', 320, 9400, { bestPace: best(103, 'Lexus RCF LMGT3') }), car('Aston Martin Vantage AMR LMGT3', 'GT3'), car('Ford Mustang LMGT3', 'GT3')]);
const hyper = group('Hyper', [car('Ferrari 499P', 'Hyper', 40, 250), car('Toyota GR010', 'Hyper')]);
const lmp3 = group('LMP3', [car('Ligier JS P325', 'LMP3')]);
const all = overviewOf([gt3, hyper, lmp3], [hyperPace, gt3Pace]);

function mockApi(answer: (carClass: string) => CarsOverview | Error) {
  const fetchMock = vi.fn((path: string) => {
    if (!path.startsWith('/api/cars?')) return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    const result = answer(new URLSearchParams(path.split('?')[1]).get('carClass') ?? '');
    return result instanceof Error
      ? Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ error: result.message }) })
      : Promise.resolve({ ok: true, json: () => Promise.resolve(result) });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

function deferred(): { promise: Promise<CarsOverview>; resolve: (overview: CarsOverview) => void } {
  const gate = {} as { promise: Promise<CarsOverview>; resolve: (overview: CarsOverview) => void };
  gate.promise = new Promise<CarsOverview>(done => { gate.resolve = done; });
  return gate;
}

const page = (selectedCarClass: string) => <CarsPage selectedCarClass={selectedCarClass} setSelectedCarClass={vi.fn()} onSelectSession={vi.fn()} />;

const renderPage = (selectedCarClass = 'All', handlers: { setSelectedCarClass?: (carClass: string) => void; onSelectSession?: (id: string) => void } = {}) =>
  render(<CarsPage selectedCarClass={selectedCarClass} setSelectedCarClass={handlers.setSelectedCarClass ?? vi.fn()} onSelectSession={handlers.onSelectSession ?? vi.fn()} />);

/** The page has loaded once the totals stand under its title. */
const loaded = async () => (await screen.findAllByText(/ driven · /))[0];

describe('CarsPage', () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.removeItem('lmu_dashboard_view'); });

  it('lists the cars by class, the driven ones as cards and the others after them', async () => {
    const fetchMock = mockApi(() => all);
    renderPage();

    expect(await screen.findByText('3 of 7 driven · 1,560 laps · 16,650 km · 156 sessions')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^Cars$/);
    expect(fetchMock).toHaveBeenCalledWith('/api/cars?carClass=All', expect.anything());

    const section = screen.getByRole('region', { name: 'GT3' });
    // The heading is the class badge alone.
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent(/^GT3GT3$/);
    expect(within(section).getByText(/2 of 4 driven · 1,520 laps · 16,400 km · 152 sessions/)).toBeInTheDocument();
    const cards = within(section).getAllByTestId('car-card');
    expect(cards.map(card => within(card).getByRole('heading', { level: 4 }).textContent)).toEqual(['BMW M4 LMGT3', 'Lexus RCF LMGT3']);
    expect(within(cards[0]).getByText('1,200')).toBeInTheDocument();
    expect(within(cards[0]).getByText('7,000 km')).toBeInTheDocument();
    // The car's pace level, with the best lap behind it on hover; with no level yet its best rated lap, muted.
    expect(within(cards[0]).getByTestId('car-pace')).toHaveTextContent('Good102.2%');
    expect(within(cards[0]).getByTestId('car-pace').firstElementChild).toHaveAttribute('title', 'Benchmark Pace: Good (102.2%). Best benchmark pace: 2:17.250 at Spa');
    expect(within(cards[1]).getByTestId('car-pace')).toHaveTextContent(/^Best103\.0%$/);
    expect(within(cards[1]).getByTestId('car-pace').getAttribute('title')).toMatch(/needs 3 sessions on one circuit/);
    expect(within(cards[0]).getByText('Records').parentElement).toHaveTextContent('Records3');
    expect(within(cards[1]).getByText('Records').parentElement).toHaveTextContent('Records—');
    expect(within(cards[0]).queryByText('Best pace')).not.toBeInTheDocument();
    expect(within(section).getByText('Not driven yet (2)')).toBeInTheDocument();
    expect(within(section).getByText('Ford Mustang LMGT3')).toBeInTheDocument();
    // Every car opens its page: the cards, and the cars not driven yet.
    expect(cards.map(card => card.getAttribute('href'))).toEqual(['/car/gt3-bmw-m4-lmgt3', '/car/gt3-lexus-rcf-lmgt3']);
    expect(within(section).getByRole('link', { name: 'Ford Mustang LMGT3' })).toHaveAttribute('href', '/car/gt3-ford-mustang-lmgt3');

    // A class never driven lists its cars without cards or totals.
    const untouched = screen.getByRole('region', { name: 'LMP3' });
    expect(within(untouched).getByText('0 of 1 driven')).toBeInTheDocument();
    expect(within(untouched).queryByTestId('car-card')).not.toBeInTheDocument();

    chooseValue(screen.getByRole('combobox', { name: 'Sort:' }), 'km');
    expect(within(section).getAllByTestId('car-card').map(card => within(card).getByRole('heading', { level: 4 }).textContent))
      .toEqual(['Lexus RCF LMGT3', 'BMW M4 LMGT3']);
  });

  it('shows the class split, the circuit strengths and each class level', async () => {
    mockApi(() => all);
    const setSelectedCarClass = vi.fn();
    renderPage('All', { setSelectedCarClass });
    await loaded();

    // The top row: the chart card fills the row and its plot absorbs the height; the two right cards split their column equally.
    const chart = screen.getByRole('region', { name: 'Benchmark pace over time' });
    expect(chart).toHaveClass('p-4', 'rounded-2xl', 'h-full', 'flex', 'flex-col');
    expect(within(chart).getByTestId('cars-pace-chart')).toHaveClass('flex-1', 'min-h-[280px]');
    expect(within(chart).getByRole('group', { name: 'Period' }).closest('.border-b')).toContainElement(within(chart).getByRole('heading', { level: 3 }));
    const split = screen.getByRole('region', { name: 'Laps by class' });
    const strengths = screen.getByRole('region', { name: 'Strongest and weakest circuits' });
    for (const card of [split, strengths]) {
      expect(card).toHaveClass('p-4', 'rounded-2xl', 'h-full');
      expect(card.parentElement).toHaveClass('flex-1', 'min-h-0');
    }
    expect(split.parentElement?.parentElement).toBe(strengths.parentElement?.parentElement);

    expect(screen.getAllByTestId('class-split-row')).toHaveLength(2);
    // A row is the panel's own class selector: it reaches the page's shared setter.
    fireEvent.click(within(screen.getAllByTestId('class-split-row')[0]).getByRole('button'));
    expect(setSelectedCarClass).toHaveBeenCalledTimes(1);
    expect(screen.getByText('1 class not driven yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Spa' })).toHaveAttribute('href', '/track/Spa?carClass=GT3&track=Spa');

    const level = screen.getByTestId('pace-level-GT3');
    expect(level).toHaveTextContent('102.2%');
    expect(level).toHaveTextContent('Good');
    // The pace badge sits under the figure, not on its line.
    const figure = within(level).getByText('102.2%');
    expect(figure).not.toHaveTextContent('Good');
    expect(figure.nextElementSibling).toHaveTextContent('Good');
    expect(level).toHaveTextContent('3.0% closer, May to Nov');
    expect(screen.getByTestId('pace-level-Hyper')).toHaveTextContent('Needs 3 sessions on one circuit');
  });

  it('narrows the chart to a period', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 1, 10).getTime());
    mockApi(carClass => (carClass === 'GT3' ? overviewOf([gt3], [gt3Pace]) : overviewOf([hyper], [hyperPace])));
    const onSelectSession = vi.fn();
    const view = renderPage('GT3', { onSelectSession });
    await loaded();
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Driving days').parentElement).toHaveTextContent('2');

    // The week opens on May's level and holds the drive of the 28th.
    fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
    expect(screen.getByTestId('pace-level-GT3')).toHaveTextContent('3.0% closer in a week');
    expect(screen.getByText('Driving days').parentElement).toHaveTextContent('1');
    // The best day opens its session from the keyboard too.
    const bestDay = within(screen.getByText('Best day').parentElement!).getByRole('button', { name: 'Spa' });
    expect(bestDay).toHaveAttribute('title', 'Open the session at Circuit de Spa-Francorchamps');
    fireEvent.click(bestDay);
    expect(onSelectSession).toHaveBeenCalledWith('latest');
    view.unmount();

    // A class with no rated lap in the period says when its last one was.
    renderPage('Hyper');
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    expect(screen.getByText('No benchmark pace to show for this period.')).toBeInTheDocument();
    expect(screen.getByText('Driving days').parentElement).toHaveTextContent('0');
    expect(screen.getByText('Best day').parentElement).toHaveTextContent('—');
  });

  it('switches to the list view and the class', async () => {
    mockApi(() => all);
    const setSelectedCarClass = vi.fn();
    renderPage('All', { setSelectedCarClass });
    await loaded();

    fireEvent.click(screen.getByRole('button', { name: 'Table view' }));
    // One cars table for the whole page (beside the circuit strengths), with a row per class.
    expect(screen.getAllByRole('table')).toHaveLength(2);
    const table = screen.getByRole('table', { name: 'Cars' });
    expect(screen.queryByTestId('car-card')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'GT3' })).not.toBeInTheDocument();
    const [header, ...body] = within(table).getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Car', 'Laps', 'Distance', 'Sessions', 'Circuits', 'Records', 'Pace', 'Last driven']);
    const classRows = within(table).getAllByTestId('cars-class-row');
    expect(classRows).toHaveLength(3);
    expect(classRows[0]).toHaveTextContent('GT3GT32 of 4 driven · 1,520 laps · 16,400 km · 152 sessions');
    expect(classRows[2]).toHaveTextContent(/0 of 1 driven$/);

    const rows = body.filter(row => !classRows.includes(row));
    expect(rows.map(row => within(row).getByRole('rowheader').textContent)).toEqual(['BMW M4 LMGT3', 'Lexus RCF LMGT3',
      'Aston Martin Vantage AMR LMGT3', 'Ford Mustang LMGT3', 'Ferrari 499P', 'Toyota GR010', 'Ligier JS P325']);
    expect(within(rows[0]).getAllByRole('cell').slice(0, 5).map(cell => cell.textContent)).toEqual(['1,200', '7,000 km', '120', '2', '3']);
    expect(within(rows[0]).getAllByRole('cell')[5]).toHaveTextContent('Good102.2%');
    expect(within(rows[1]).getAllByRole('cell')[4]).toHaveTextContent(/^—$/);
    expect(within(rows[1]).getAllByRole('cell')[5]).toHaveTextContent(/^Best103\.0%$/);
    expect(within(rows[4]).getAllByRole('cell')[5]).toHaveTextContent(/^—$/);
    expect(within(rows[2]).getByRole('cell')).toHaveTextContent('Not driven yet');
    // Each car's name opens its page, driven or not.
    expect(rows.map(row => within(row).getByRole('link').getAttribute('href'))).toEqual(['/car/gt3-bmw-m4-lmgt3', '/car/gt3-lexus-rcf-lmgt3',
      '/car/gt3-aston-martin-vantage-amr-lmgt3', '/car/gt3-ford-mustang-lmgt3', '/car/hyper-ferrari-499p', '/car/hyper-toyota-gr010', '/car/lmp3-ligier-js-p325']);
    // The laps bars share one scale: the most driven car on the page is the longest.
    expect(within(rows[0]).getByTestId('laps-bar')).toHaveStyle({ width: '240px' });
    expect(within(rows[1]).getByTestId('laps-bar')).toHaveStyle({ width: '64px' });
    expect(within(rows[4]).getByTestId('laps-bar')).toHaveStyle({ width: '8px' });

    // A header click sorts every class's driven cars and the page's sort dropdown follows; a second click turns the direction.
    const sortBy = screen.getByRole('combobox', { name: 'Sort:' });
    expect(within(header).getByRole('columnheader', { name: /Laps/ })).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(within(header).getByRole('button', { name: 'Car' }));
    expect(within(header).getByRole('columnheader', { name: /Car/ })).toHaveAttribute('aria-sort', 'ascending');
    expect(within(header).getByRole('columnheader', { name: /Laps/ })).toHaveAttribute('aria-sort', 'none');
    expect(sortBy).toHaveTextContent('Name (A-Z)');
    const names = () => within(table).getAllByRole('rowheader').map(cell => cell.textContent);
    expect(names().slice(0, 2)).toEqual(['BMW M4 LMGT3', 'Lexus RCF LMGT3']);
    fireEvent.click(within(header).getByRole('button', { name: 'Car' }));
    expect(sortBy).toHaveTextContent('Name (Z-A)');
    expect(names().slice(0, 2)).toEqual(['Lexus RCF LMGT3', 'BMW M4 LMGT3']);
    // The dropdown picks a column in its first direction, and the header shows it.
    chooseValue(sortBy, 'km');
    expect(within(header).getByRole('columnheader', { name: /Distance/ })).toHaveAttribute('aria-sort', 'descending');

    fireEvent.click(screen.getByRole('button', { name: 'Hypercar' }));
    expect(setSelectedCarClass).toHaveBeenCalledWith('Hyper');
  });

  it('keeps the panels on the loaded class until the answer for the new one lands', async () => {
    const { promise: pending, resolve: answerGt3 } = deferred();
    global.fetch = vi.fn((path: string) => ({ ok: true, json: () => (path.includes('carClass=GT3') ? pending : Promise.resolve(all)) } as unknown as Promise<Response>)) as unknown as typeof fetch;
    const view = render(page('All'));
    await loaded();
    expect(screen.getByTestId('pace-level-Hyper')).toBeInTheDocument();
    expect(screen.queryByText(/100% is the target/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Dots are the best lap of each driving day/)).not.toBeInTheDocument();

    view.rerender(page('GT3'));
    // The laps card answers the click at once; the data panels still show the class they were loaded for.
    expect(within(screen.getAllByTestId('class-split-row')[0]).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('table', { name: 'Strongest and weakest circuit by class' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Strongest' })).not.toBeInTheDocument();
    expect(screen.getByTestId('pace-level-Hyper')).toBeInTheDocument();

    answerGt3(overviewOf([gt3], [gt3Pace]));
    expect(await screen.findByRole('list', { name: 'Strongest' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('pace-level-Hyper')).not.toBeInTheDocument());
    expect(screen.queryByRole('table', { name: 'Strongest and weakest circuit by class' })).not.toBeInTheDocument();
  });

  it('keeps the class badge but not its totals in the list of one class', async () => {
    mockApi(() => overviewOf([gt3], [gt3Pace]));
    renderPage('GT3');
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Table view' }));
    const [classRow] = screen.getAllByTestId('cars-class-row');
    expect(classRow).toHaveTextContent(/^GT3GT3$/);
  });

  it('opens the best session of a driving day when one class is selected', async () => {
    mockApi(carClass => (carClass === 'GT3' ? overviewOf([gt3], [gt3Pace]) : all));
    const onSelectSession = vi.fn();
    const view = renderPage('GT3', { onSelectSession });
    expect(await loaded()).toBeInTheDocument();
    expect(screen.getByText(/Dots are the best lap of each driving day/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Second day' }));
    expect(onSelectSession).toHaveBeenCalledWith('latest');
    // One class has room for what stands behind its level; its totals stand under the title only.
    expect(screen.getByText('2 of 4 driven · 1,520 laps · 16,400 km · 152 sessions')).toBeInTheDocument();
    expect(screen.getByText('Circuits counted').parentElement).toHaveTextContent('4');
    expect(screen.getByText('Driving days').parentElement).toHaveTextContent('2');
    expect(screen.getByText('Best day').parentElement).toHaveTextContent('101.9%Spa');
    expect(screen.getByRole('list', { name: 'Strongest' })).toHaveTextContent('1Spa101.9%2Monza102.0%');
    view.unmount();

    // With every class drawn a day belongs to no single session.
    renderPage('All', { onSelectSession });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Second day' }));
    expect(onSelectSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Driving days')).not.toBeInTheDocument();
  });

  it('spaces the rated sessions evenly on request, and opens the session of a dot', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 1, 10).getTime());
    mockApi(() => overviewOf([gt3], [gt3Pace]));
    const onSelectSession = vi.fn();
    renderPage('GT3', { onSelectSession });
    await loaded();
    const chart = screen.getByRole('region', { name: 'Benchmark pace over time' });
    const axis = within(chart).getByRole('group', { name: 'Horizontal axis' });
    const [byDate, bySession] = within(axis).getAllByRole('button');
    expect(byDate).toHaveAccessibleName('By date: each driving day at its place in time');
    expect(byDate).toHaveTextContent('Date');
    expect(byDate).toHaveAttribute('aria-pressed', 'true');
    expect(bySession).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(bySession);
    expect(bySession).toHaveAttribute('aria-pressed', 'true');
    expect(byDate).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Dots are the best lap of each session')).toBeInTheDocument();
    expect(screen.queryByText('Driving days')).not.toBeInTheDocument();
    expect(within(chart).getByText('Sessions', { selector: 'dt' }).parentElement).toHaveTextContent('3');
    expect(within(chart).getByText('Best session', { selector: 'dt' }).parentElement).toHaveTextContent('101.9%Spa');
    // The second row is the second session: Monza on the morning of the 28th, not the day's best.
    fireEvent.click(screen.getByRole('button', { name: 'Second day' }));
    expect(onSelectSession).toHaveBeenCalledWith('mid');

    // The period still counts in days: the week opens on May's level and holds the two sessions of the 28th. The
    // opening row is no session: the count leaves it out, and the second row is the first session.
    fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
    expect(within(chart).getByText('Sessions', { selector: 'dt' }).parentElement).toHaveTextContent('2');
    expect(bySession).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('pace-level-GT3')).toHaveTextContent('3.0% closer in a week');
    fireEvent.click(screen.getByRole('button', { name: 'Second day' }));
    expect(onSelectSession).toHaveBeenLastCalledWith('mid');

    // The level moved by as much by date.
    fireEvent.click(byDate);
    expect(screen.getByText('Driving days').parentElement).toHaveTextContent('1');
    expect(screen.getByTestId('pace-level-GT3')).toHaveTextContent('3.0% closer in a week');
  });

  it('says so when there is no lap or no rated lap', async () => {
    mockApi(carClass => (carClass === 'LMP3' ? overviewOf([lmp3], []) : overviewOf([hyper], [])));
    const view = renderPage('LMP3');
    expect(await screen.findByText('No laps in this class yet')).toBeInTheDocument();
    expect(screen.getByText('No laps in this class yet').parentElement).toHaveAttribute('role', 'status');
    expect(screen.getByText('No laps in this class yet').parentElement).toHaveClass('py-12', 'rounded-2xl');
    expect(screen.queryByText('Benchmark pace over time')).not.toBeInTheDocument();
    expect(screen.getByText('Ligier JS P325')).toBeInTheDocument();
    view.unmount();

    renderPage('Hyper');
    expect(await screen.findByText('No laps to compare with a benchmark yet.')).toBeInTheDocument();
  });

  it('reports a failed load and loads again on retry', async () => {
    let fail = true;
    const fetchMock = mockApi(() => (fail ? new Error('Session summaries are rebuilding') : all));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Session summaries are rebuilding');
    expect(screen.getByRole('alert')).toHaveClass('py-12', 'rounded-2xl');
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await loaded()).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith('/api/cars?'))).toHaveLength(2);
  });
});

describe('CarsPaceTooltip', () => {
  const rows = buildPaceRows([hyperPace, gt3Pace]);

  it('gives each class its level and its best of the day', () => {
    render(<CarsPaceTooltip active payload={[{ payload: rows[1] }]} classes={['Hyper', 'GT3']} />);
    const [, hyperRow, gt3Row] = screen.getAllByRole('row');
    expect(within(hyperRow).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['—', '104.0%']);
    // GT3 did not drive that day: its level holds from the last drive.
    expect(within(gt3Row).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['105.2%', '—']);
    expect(screen.queryByText(/Click to open/)).not.toBeInTheDocument();
  });

  it('names the lap behind the day of the selected class', () => {
    render(<CarsPaceTooltip active payload={[{ payload: rows[2] }]} classes={['GT3']} detailClass="GT3" />);
    expect(screen.getByText('Spa')).toHaveAttribute('title', 'Circuit de Spa-Francorchamps');
    expect(screen.getByText('Lexus RCF LMGT3')).toBeInTheDocument();
    expect(screen.getByText('2:17.250')).toBeInTheDocument();
    expect(screen.getByText('Best of 2 sessions that day. Click to open the session.')).toBeInTheDocument();
    // By date the heading is the day alone.
    expect(screen.getByText(new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(2026, 10, 28)))).toBeInTheDocument();
  });

  it('reads a period\'s opening row by session as a day with no lap', () => {
    const [opening] = windowPaceRows(buildSessionPaceRows([gt3Pace]), new Date(2026, 10, 24).getTime(), 'session');
    render(<CarsPaceTooltip active payload={[{ payload: opening }]} classes={['GT3']} detailClass="GT3" bySession />);
    expect(screen.getByText(new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(2026, 10, 24)))).toBeInTheDocument();
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['105.2%', '—']);
    expect(screen.queryByText(/Click to open/)).not.toBeInTheDocument();
  });

  it('names the session and its own lap by session', () => {
    const sessionRows = buildSessionPaceRows([gt3Pace]);
    render(<CarsPaceTooltip active payload={[{ payload: sessionRows[1] }]} classes={['GT3']} detailClass="GT3" bySession />);
    expect(screen.getByRole('columnheader', { name: 'Session best' })).toBeInTheDocument();
    // The heading tells the two sessions of the 28th apart by their time of day.
    expect(screen.getByText(new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(2026, 10, 28, 10)))).toBeInTheDocument();
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['102.6%', '103.0%']);
    expect(screen.getByText('Click to open the session.')).toBeInTheDocument();
  });

  it('counts the slow sessions above the scale by session', () => {
    // Ten days of one session each; the last is far off the pace.
    const laps = Array.from({ length: 10 }, (_, index) => ({ ...gt3Pace.days[0].best, sessionId: `s${index}`, percentage: index === 9 ? 118 : 102 + index * 0.1 }));
    const slow: CarClassPace = { ...gt3Pace,
      days: laps.map((lap, index) => ({ day: `2026/11/${String(index + 1).padStart(2, '0')}`, sessions: 1, level: 102, best: lap })),
      sessions: laps.map((lap, index) => ({ timestamp: new Date(2026, 10, index + 1, 12).getTime(), level: 102, best: lap })) };
    render(<CarsPaceChart pace={[slow]} selectedCarClass="GT3" onSelectSession={vi.fn()} />);
    expect(screen.getByText('1 slower day is above the scale')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^By session/ }));
    expect(screen.getByText('1 slower session is above the scale')).toBeInTheDocument();
  });

  it('stays hidden off a day and before any class has a figure', () => {
    const { container } = render(<CarsPaceTooltip active={false} payload={[{ payload: rows[1] }]} classes={['GT3']} />);
    expect(container).toBeEmptyDOMElement();
    render(<CarsPaceTooltip active payload={[{ payload: rows[0] }]} classes={['LMP3']} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('gives the plot 280px at least, and 200px where the page asks for it', () => {
    const { unmount } = render(<CarsPaceChart pace={[gt3Pace]} selectedCarClass="GT3" onSelectSession={vi.fn()} />);
    expect(screen.getByTestId('cars-pace-chart')).toHaveClass('flex-1', 'min-h-[280px]');
    unmount();
    render(<CarsPaceChart pace={[gt3Pace]} selectedCarClass="GT3" plotMinHeight={200} onSelectSession={vi.fn()} />);
    expect(screen.getByTestId('cars-pace-chart')).toHaveClass('flex-1', 'min-h-[200px]');
    expect(screen.getByTestId('cars-pace-chart')).not.toHaveClass('min-h-[280px]');
  });
});
