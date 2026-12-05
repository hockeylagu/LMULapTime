import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CarSetupFile, CarSetups } from '../../../shared/types/cars/carSetup.js';
import { CarSetupsCard } from '../../../src/components/car-detail/CarSetupsCard.js';
import { currentUrl } from '../../helpers/location.js';
import { savedSetup, setupUse } from '../setups/setupViewFixture.js';

const list: CarSetups = {
  id: 'gt3-bmw-m4-lmgt3',
  files: [],
  saved: [],
  latestCircuit: null,
  setups: [
    setupUse(7),
    setupUse(5, { layoutKey: 'sebring_school', trackVenue: 'Sebring International Raceway', trackCourse: 'Sebring School Circuit',
      track: 'Sebring International Raceway (School Circuit)', fixedSetup: true }),
    setupUse(3, { layoutKey: 'monza_gp', trackVenue: 'Monza', trackCourse: 'GP', track: 'Monza' }),
  ],
};

/** The car's list for every request but its setup definition, which exists unless `definition` is false (404). */
function mockFetch(body: CarSetups | { status: number; error: string }, definition = true) {
  global.fetch = vi.fn((path: string) => {
    if (path.includes('/setup-definition') && !definition) return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'No setup definition for this car' }) });
    if (path.includes('/setup-definition')) return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    return Promise.resolve('status' in body
      ? { ok: false, status: body.status, json: () => Promise.resolve({ error: body.error }) }
      : { ok: true, json: () => Promise.resolve(body) });
  }) as unknown as typeof fetch;
}

const renderCard = () => {
  window.history.replaceState(null, '', '/car/gt3-bmw-m4-lmgt3');
  return render(<CarSetupsCard carId="gt3-bmw-m4-lmgt3" />);
};

const file = (extra: Partial<CarSetupFile> = {}): CarSetupFile =>
  ({ folder: 'Bahrain', name: 'GT3_M4_Balanced_Bahrain', savedTimestamp: Date.UTC(2026, 10, 25, 12), notes: '', carSetupKeys: ['key-7', 'key-3'], ...extra });

/** Every kind: one setup of the driver's (Dec 1), a file (Nov 25), the driven setups (Nov 22). */
const mixed = (): CarSetups => ({
  ...list, files: [file({ notes: 'Qualifying trim' })], saved: [savedSetup({ carSetupKeys: ['key-7'] })],
  setups: [setupUse(7, { runs: 20, fileNames: ['GT3_M4_Balanced_Bahrain'], savedNames: ['Bahrain race'] }), list.setups[1], { ...list.setups[2], runs: 5, fileNames: ['GT3_M4_Balanced_Bahrain', 'Other'] }],
});

const table = () => screen.findByRole('table', { name: "Setups of this car: yours, the driven ones and the game's files, latest first" });
const entries = () => screen.getAllByTestId('car-setup-entry');
const cells = (row: HTMLElement) => Array.from(row.children).map(cell => cell.textContent);
const pill = (name: RegExp) => within(screen.getByRole('group', { name: 'Show setups' })).getByRole('button', { name });

describe('CarSetupsCard', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('lists every kind in one table, latest first, each row saying its kind', async () => {
    mockFetch(mixed());
    renderCard();
    const shown = await table();
    expect(global.fetch).toHaveBeenCalledWith('/api/cars/gt3-bmw-m4-lmgt3/setups', expect.anything());
    expect(within(shown).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Compare', 'Name', 'Kind', 'Circuit', 'Rule', 'Details', 'Date', 'Driven', 'Edit']);
    const widths = Array.from(shown.querySelectorAll('col')).map(col => Number(/w-\[(\d+)%\]/.exec(col.className)?.[1]));
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(100);
    await within(entries()[0]).findByRole('link', { name: 'Edit Bahrain race' });
    expect(entries().map(row => row.dataset.kind)).toEqual(['mine', 'file', 'driven', 'driven', 'driven']);
    const [mine, game, spa, sebring, monza] = entries();
    expect(cells(mine)).toEqual(['', 'Bahrain race', 'Mine', 'Bahrain', 'Open', 'Race · Dry · from Driven setup', 'Dec 1, 2026', '20 runs', 'Edit']);
    expect(cells(game)).toEqual(['', 'GT3_M4_Balanced_Bahrain', 'Game file', '—', '—', 'Folder Bahrain', 'Nov 25, 2026', '25 runs', 'Edit']);
    expect(cells(sebring)).toEqual(['', 'Driven setup', 'Driven', 'Sebring School', 'Fixed', '3 sessions · first Nov 20, 2026', 'Nov 22, 2026', '4 runs', 'Edit']);
    // A driven setup goes by the names it reads as, the driver's first.
    expect(within(spa).getByTestId('setup-names')).toHaveTextContent('Saved setup: Bahrain race');
    expect(within(monza).getByTestId('setup-names')).toHaveTextContent('+1');
    expect(within(sebring).getByText('Fixed')).toHaveAttribute('title', 'The event fixed the setup: fuel, tyres and cockpit adjustments stay free.');
    expect(within(mine).getByText('Open')).toHaveAttribute('title', expect.stringMatching(/^Open: /) as unknown);
    // Notes on a small icon after the name.
    expect(within(mine).getByRole('img', { name: /^Note: Softer rear\s+for the long run$/ })).toHaveAttribute('title', 'Softer rear\nfor the long run');
    expect(within(game).getByRole('img', { name: 'Notes: Qualifying trim' })).toBeInTheDocument();
    // The last driven date is the link to the latest session.
    expect(within(sebring).getByRole('link', { name: 'Open the latest session with the Sebring School setup' })).toHaveAttribute('href', '/session/session-5');
  });

  it('opens each kind from its row and its name, and Edit in the builder (a copy for a driven setup or a file)', async () => {
    mockFetch(mixed());
    renderCard();
    await table();
    const [mine, game, , sebring] = entries();
    expect(await within(mine).findByRole('link', { name: 'Edit Bahrain race' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups/edit?setup=saved%3A4');
    expect(within(game).getByRole('link', { name: 'Edit a copy of the GT3_M4_Balanced_Bahrain setup file' }))
      .toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups/edit?setup=file%3ABahrain%2FGT3_M4_Balanced_Bahrain');
    expect(within(sebring).getByRole('link', { name: 'Edit a copy of the Sebring School setup' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups/edit?setup=5');
    expect(within(mine).getByRole('link', { name: 'Bahrain race' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups?a=saved%3A4');
    expect(within(sebring).getByRole('link', { name: 'Driven setup' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups?a=5');
    expect(game).toHaveClass('cursor-pointer', 'hover:bg-lmu-cardHover');
    // Ticking does not open the row.
    fireEvent.click(within(game).getByRole('checkbox', { name: 'Compare the GT3_M4_Balanced_Bahrain setup file' }));
    expect(currentUrl()).toBe('/car/gt3-bmw-m4-lmgt3');
    fireEvent.click(within(game).getAllByRole('cell')[3]);
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get('a')).toBe('file:Bahrain/GT3_M4_Balanced_Bahrain'));
  });

  it('filters by kind with a count on each segment, red only when it narrows, and keeps the ticks', async () => {
    mockFetch(mixed());
    renderCard();
    await table();
    expect(within(screen.getByRole('group', { name: 'Show setups' })).getAllByRole('button').map(button => button.textContent))
      .toEqual(['All5', 'Mine1', 'Driven3', 'Game files1']);
    expect(pill(/^All/)).toHaveAttribute('aria-pressed', 'true');
    expect(pill(/^All/)).toHaveClass('bg-lmu-raised');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Bahrain race saved setup' }));
    fireEvent.click(pill(/^Driven/));
    expect(pill(/^Driven/)).toHaveClass('bg-lmu-accent');
    expect(entries().map(row => row.dataset.kind)).toEqual(['driven', 'driven', 'driven']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Monza setup' }));
    const params = new URLSearchParams(screen.getByRole('link', { name: 'Compare' }).getAttribute('href')?.split('?')[1]);
    expect([params.get('a'), params.get('b')]).toEqual(['saved:4', '3']);
    fireEvent.click(pill(/^Game files/));
    expect(entries().map(row => row.dataset.kind)).toEqual(['file']);
    expect(within(entries()[0]).getByRole('checkbox', { name: 'Compare the GT3_M4_Balanced_Bahrain setup file: two setups are ticked, untick one first' })).toBeDisabled();
  });

  it('says what a filter lacks, and how to get some', async () => {
    mockFetch(list);
    renderCard();
    await table();
    fireEvent.click(pill(/^Mine/));
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('None yet: start a new setup, or choose Edit on a driven setup or a game file.');
    fireEvent.click(pill(/^Game files/));
    expect(screen.getByRole('status')).toHaveTextContent("No setup file for this car in the game's settings folder.");
  });

  it('numbers the driven setups shown under one circuit name, oldest first, whatever their layout', async () => {
    mockFetch({ ...list, setups: [setupUse(8, { firstDrivenTimestamp: Date.UTC(2026, 10, 18), track: 'Circuit de Spa-Francorchamps (Endurance)' }), setupUse(7), list.setups[1]] });
    renderCard();
    await table();
    expect(entries().map(row => row.children[3].textContent)).toEqual(['Spa#1', 'Spa#2', 'Sebring School']);
    expect(screen.getByRole('checkbox', { name: 'Compare the Spa #2 setup' })).toBeInTheDocument();
  });

  it('compares two ticked setups and blocks a third tick, saying why', async () => {
    mockFetch(list);
    renderCard();
    await table();
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Spa setup' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Monza setup' }));
    expect(screen.getByRole('link', { name: 'Compare' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups?a=7&b=3');
    const third = screen.getByRole('checkbox', { name: 'Compare the Sebring School setup: two setups are ticked, untick one first' });
    expect(third).toBeDisabled();
    expect(third).toHaveClass('disabled:opacity-40');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Spa setup' }));
    expect(screen.getByRole('checkbox', { name: 'Compare the Sebring School setup' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
  });

  it('says where setups come from when the car has none, offers New setup, and shows an error with a retry', async () => {
    mockFetch({ id: 'gt3-bmw-m4-lmgt3', setups: [], files: [], saved: [], latestCircuit: null });
    const { unmount } = renderCard();
    expect(await screen.findByRole('link', { name: 'New setup' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups/new');
    expect(screen.getByRole('status')).toHaveTextContent(/^No setup yet: drive the car, save a setup file in the game, or start a new setup/);
    expect(screen.queryByRole('group', { name: 'Show setups' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compare' })).toBeNull();
    unmount();

    // A car without a setup definition: the button stays, disabled, saying why; no Edit anywhere.
    mockFetch(list, false);
    const second = renderCard();
    await table();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'New setup' })).toHaveAttribute('title', expect.stringMatching(/^No setup definition for this car/) as unknown));
    expect(screen.getByRole('button', { name: 'New setup' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /^Edit/ })).toBeNull();
    fireEvent.click(pill(/^Mine/));
    expect(screen.getByRole('status')).toHaveTextContent(/^None yet: the data package has no setup definition/);
    second.unmount();

    mockFetch({ status: 500, error: 'Database busy' });
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Database busy');
    mockFetch(list);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await table()).toBeInTheDocument();
  });

  it('shows "Not driven" for a file or a setup of the driver\'s no driven setup reads as, and one row alone offers no comparison', async () => {
    mockFetch({ id: 'gt3-bmw-m4-lmgt3', setups: [], files: [file({ carSetupKeys: [] })], saved: [], latestCircuit: null });
    renderCard();
    await table();
    expect(within(entries()[0]).getByText('Not driven')).toHaveClass('text-lmu-muted');
    expect(screen.queryByRole('button', { name: 'Compare' })).toBeNull();
  });
});
