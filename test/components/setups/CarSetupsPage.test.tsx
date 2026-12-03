import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CarSetupFile, CarSetups, CarSetupView, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { CarSetupsPage } from '../../../src/components/setups/CarSetupsPage.js';
import { currentUrl } from '../../helpers/location.js';
import { carRow, setupUse, setupView } from './setupViewFixture.js';

const CAR = 'gt3-bmw-m4-lmgt3';
const car = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 1, laps: 10, km: 50, layouts: 1, lastDrivenTimestamp: null, paceLevel: null, records: 0, bestPace: null };
const list: CarSetups = {
  id: CAR,
  files: [],
  saved: [],
  latestCircuit: null,
  setups: [
    setupUse(7),
    setupUse(5, { layoutKey: 'sebring_school', trackVenue: 'Sebring International Raceway', trackCourse: 'Sebring School Circuit',
      track: 'Sebring International Raceway (School Circuit)', fixedSetup: true }),
  ],
};
const views: Record<number, CarSetupView> = {
  7: setupView(7),
  5: setupView(5, { aerodynamics: [carRow('VM_FRONT_WING', 'Splitter', 'Standard', 0, 0), carRow('VM_REAR_WING', 'Rear wing', '9.5 deg', 25, 29)] }),
  9: setupView(9),
};

const FILE = 'GT3_M4_Balanced_Bahrain';
const setupFile = (extra: Partial<CarSetupFile> = {}): CarSetupFile =>
  ({ folder: 'Bahrain', name: FILE, savedTimestamp: Date.UTC(2026, 10, 25, 12), notes: '', carSetupKeys: [], ...extra });
/** A file reads as setup 7 without its id, key and gears; the other file differs on the rear wing. */
const fileViews: Record<string, SetupViewContent> = {
  [`Bahrain/${FILE}`]: { symmetric: true, groups: setupView(7).groups, gears: [] },
  'Lemans/Low drag': { symmetric: true, groups: views[5].groups, gears: [] },
};
const withFiles: CarSetups = { ...list, files: [setupFile({ carSetupKeys: ['key-7'] }), setupFile({ folder: 'Lemans', name: 'Low drag', savedTimestamp: Date.UTC(2026, 9, 1) })] };
const fileSlot = (folder: string, name: string) => encodeURIComponent(`file:${folder}/${name}`);

interface Failure { status: number; error: string; }
const isFailure = (body: unknown): body is Failure => typeof body === 'object' && body !== null && 'status' in body;

const json = (body: unknown) => Promise.resolve(isFailure(body)
  ? { ok: false, status: body.status, json: () => Promise.resolve({ error: body.error }) }
  : { ok: true, json: () => Promise.resolve(body) });

interface Replies { carReply?: unknown; listReply?: unknown; missing?: number[]; }

function mockApi({ carReply = { car }, listReply = list, missing = [] }: Replies = {}) {
  const fetchMock = vi.fn((path: string) => {
    if (path === `/api/car/${CAR}`) return json(carReply);
    if (path === `/api/car/${CAR}/setups`) return json(listReply);
    const filePrefix = `/api/car/${CAR}/setup-files/`;
    if (path.startsWith(filePrefix)) {
      const key = path.slice(filePrefix.length).split('/').map(decodeURIComponent).join('/');
      return json(fileViews[key] ?? { status: 404, error: 'Setup file not found' });
    }
    const id = Number(path.split('/').pop());
    return json(missing.includes(id) || !views[id] ? { status: 404, error: 'Setup not found' } : views[id]);
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const renderPage = (search = '') => {
  window.history.replaceState(null, '', `/car/${CAR}/setups${search}`);
  return render(<CarSetupsPage carId={CAR} />);
};

describe('CarSetupsPage', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("opens the car's latest setup without `a`, and names it in the address", async () => {
    mockApi();
    renderPage();
    expect(screen.getByTestId('car-setups-loading')).toBeInTheDocument();
    const card = await screen.findByRole('region', { name: /^Setup$/ });
    expect(screen.getByRole('heading', { level: 2, name: 'BMW M4 LMGT3' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to BMW M4 LMGT3' })).toHaveAttribute('href', `/car/${CAR}`);
    expect(within(card).getByText('Spa')).toHaveAttribute('title', 'Circuit de Spa-Francorchamps');
    expect(within(card).getByText('Open')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Latest session' })).toHaveAttribute('href', '/session/session-7');
    expect(within(card).queryByRole('button', { name: 'Differences only' })).toBeNull();
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('they show the latest run.');
    await vi.waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=7`));
  });

  it('shows two setups side by side, headed by their circuits, and drops one', async () => {
    const fetchMock = mockApi();
    renderPage('?a=7&b=5');
    const card = await screen.findByRole('region', { name: 'Setups compared' });
    expect(fetchMock).toHaveBeenCalledWith('/api/setups/7', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('/api/setups/5', expect.anything());
    const heads = within(card).getAllByTestId('setup-column-head');
    expect(heads[0]).toHaveTextContent('Spa');
    expect(heads[1]).toHaveTextContent('Sebring School');
    expect(heads[1]).toHaveTextContent('Fixed');
    fireEvent.click(within(card).getByRole('button', { name: 'Differences only' }));
    expect(within(card).getAllByTestId('setup-row').map(row => within(row).getByRole('rowheader').textContent)).toEqual(['Differs: Rear wing']);
    // The heads are drawn again with the rows: find the button anew.
    fireEvent.click(within(within(card).getAllByTestId('setup-column-head')[1]).getByRole('button', { name: 'Remove the Sebring School setup from the comparison' }));
    await vi.waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=7`));
    expect(await screen.findByRole('region', { name: 'Setup' })).toBeInTheDocument();
  });

  it('explains its scale, counts the differences and swaps A and B', async () => {
    mockApi();
    renderPage('?a=7&b=5');
    const card = await screen.findByRole('region', { name: 'Setups compared' });
    expect(within(card).getByTestId('setup-compare-legend')).toHaveTextContent("Each value is A's, B's on hover; the number after it is B's garage clicks from A: +3 higher, −3 lower.");
    expect(within(card).getByTestId('setup-difference-count')).toHaveTextContent('1');
    fireEvent.click(within(card).getByRole('button', { name: 'Swap' }));
    await vi.waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=5&b=7`));
  });

  it('names the setup file that reads the same first among the facts, in the single view and the comparison', async () => {
    mockApi({ listReply: { ...list, setups: [setupUse(7, { fileNames: ['GT3_M4_Balanced_Bahrain'] }), list.setups[1]] } });
    const { unmount } = renderPage('?a=7');
    const card = await screen.findByRole('region', { name: 'Setup' });
    const name = within(card).getByTestId('setup-names');
    expect(name).toHaveTextContent('GT3_M4_Balanced_Bahrain');
    expect(name.parentElement).toHaveTextContent(/^Setup file: GT3_M4_Balanced_Bahrain.*·.*Open·.*Latest session$/);
    expect(name.parentElement?.firstElementChild).toBe(name);
    unmount();
    renderPage('?a=7&b=5');
    const pair = await screen.findByRole('region', { name: 'Setups compared' });
    const heads = within(pair).getAllByTestId('setup-column-head');
    expect(within(heads[0]).getByTestId('setup-names')).toBeInTheDocument();
    expect(within(heads[1]).queryByTestId('setup-names')).toBeNull();
  });

  it('shows one setup and says so when `a` and `b` are the same', async () => {
    mockApi();
    renderPage('?a=5&b=5');
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(within(card).getAllByRole('status')[0]).toHaveTextContent('Both picks are the same setup: it shows once.');
  });

  it('says when a setup is unknown or not one of the car', async () => {
    mockApi({ missing: [42] });
    const { unmount } = renderPage('?a=42');
    expect(await screen.findByText('Setup not found')).toBeInTheDocument();
    unmount();
    // Setup 9 exists but this car never drove it.
    mockApi();
    renderPage('?a=9');
    expect(await screen.findByText('Setup not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return to the car' })).toHaveAttribute('href', `/car/${CAR}`);
  });

  it('opens a setup file alone: its name, "Setup file", its folder and saved date, and its own per-run values', async () => {
    const fetchMock = mockApi({ listReply: withFiles });
    renderPage(`?a=${fileSlot('Bahrain', FILE)}`);
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(fetchMock).toHaveBeenCalledWith(`/api/car/${CAR}/setup-files/Bahrain/${FILE}`, expect.anything());
    expect(within(card).getByText(FILE)).toHaveAttribute('title', FILE);
    const facts = within(card).getByTestId('setup-file-facts');
    expect(facts).toHaveTextContent(/^Setup file·Bahrain·Saved Nov 25, 2026$/);
    expect(within(facts).getByText('Nov 25, 2026').closest('span.font-mono')).toHaveClass('tabular-nums');
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('they show the values the file was saved with.');
  });

  it('puts a file beside a driven setup under the A and B heads, and says when they read the same', async () => {
    mockApi({ listReply: { ...withFiles, setups: [setupUse(7, { fileNames: [FILE] }), list.setups[1]] } });
    const { unmount } = renderPage(`?a=${fileSlot('Bahrain', FILE)}&b=7`);
    const card = await screen.findByRole('region', { name: 'Setups compared' });
    const heads = within(card).getAllByTestId('setup-column-head');
    expect(heads[0]).toHaveTextContent(FILE);
    expect(within(heads[0]).getByTestId('setup-file-facts')).toHaveTextContent('Setup file');
    expect(heads[1]).toHaveTextContent('Spa');
    expect(heads.map(head => within(head).getByTestId('setup-tag').textContent)).toEqual(['A', 'B']);
    expect(within(heads[1]).getByTestId('setup-names')).toBeInTheDocument();
    expect(within(card).getByText('The two setups read the same: no setting differs.')).toBeInTheDocument();
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('the latest run for the driven setup, the saved values for the file.');
    fireEvent.click(within(heads[0]).getByRole('button', { name: `Remove the ${FILE} setup file from the comparison` }));
    await vi.waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=7`));
    unmount();

    renderPage(`?a=5&b=${fileSlot('Bahrain', FILE)}`);
    const pair = await screen.findByRole('region', { name: 'Setups compared' });
    expect(within(pair).getByTestId('setup-difference-mark')).toBeInTheDocument();
    expect(within(pair).queryByText('The two setups read the same: no setting differs.')).toBeNull();
  });

  it("opens a car's latest saved file when it has files but no driven setup, and says when a file is not the car's", async () => {
    mockApi({ listReply: { id: CAR, setups: [], files: withFiles.files.toReversed(), saved: [], latestCircuit: null } });
    const { unmount } = renderPage();
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(within(card).getByText('Low drag')).toBeInTheDocument();
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get('a')).toBe('file:Lemans/Low drag'));
    unmount();
    // Two files of the car, both picked the same: shown once.
    mockApi({ listReply: withFiles });
    const same = renderPage(`?a=${fileSlot('Bahrain', FILE)}&b=${fileSlot('Bahrain', FILE)}`);
    expect(await screen.findByText('Both picks are the same setup: it shows once.')).toBeInTheDocument();
    same.unmount();
    for (const slot of [fileSlot('Bahrain', 'Missing'), fileSlot('Spa', FILE)]) {
      mockApi({ listReply: withFiles });
      const missing = renderPage(`?a=${slot}`);
      expect(await screen.findByText('Setup not found')).toBeInTheDocument();
      missing.unmount();
    }
  });

  it('says when the car is unknown, has no setup, or failed to load, with a retry', async () => {
    mockApi({ carReply: { status: 404, error: 'Car not found' } });
    const first = renderPage();
    expect(await screen.findByText('Car not found')).toBeInTheDocument();
    first.unmount();

    mockApi({ listReply: { id: CAR, setups: [], files: [], saved: [], latestCircuit: null } });
    const second = renderPage();
    expect(await screen.findByText('No setup yet')).toBeInTheDocument();
    // A car with no setup at all still offers a new one.
    expect(screen.getByTestId('new-setup')).toHaveTextContent('New setup');
    second.unmount();

    mockApi({ listReply: { status: 500, error: 'Database busy' } });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Database busy');
    mockApi();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Setup' })).toBeInTheDocument();
  });
  it("trims a driven setup to what its fixed sessions left free, the whole setup with \"All settings\"", async () => {
    const free = ['VM_TRACTIONCONTROLMAP', ...['FL', 'FR', 'RL', 'RR'].flatMap(wheel => [`WM_COMPOUND-W_${wheel}`, `WM_PRESSURE-W_${wheel}`])];
    mockApi({ listReply: { ...list, setups: [setupUse(7, { fixedSetup: true, freeKeys: free }), list.setups[1]] } });
    renderPage('?a=7');
    const card = await screen.findByRole('region', { name: 'Setup' });
    const names = () => within(card).getAllByTestId('setup-row').map(row => within(row).getByRole('rowheader').textContent);
    expect(names()).toEqual(['Compound', 'Pressure', 'TC map']);
    fireEvent.click(within(card).getByRole('button', { name: 'All settings' }));
    expect(names()).toContain('Rear wing');
  });
});
