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
  setups: [
    setupUse(7),
    setupUse(5, { layoutKey: 'sebring_school', trackVenue: 'Sebring International Raceway', trackCourse: 'Sebring School Circuit',
      track: 'Sebring International Raceway (School Circuit)', fixedSetup: true }),
    setupUse(3, { layoutKey: 'monza_gp', trackVenue: 'Monza', trackCourse: 'GP', track: 'Monza' }),
  ],
};

function mockFetch(body: CarSetups | { status: number; error: string }) {
  global.fetch = vi.fn(() => Promise.resolve('status' in body
    ? { ok: false, status: body.status, json: () => Promise.resolve({ error: body.error }) }
    : { ok: true, json: () => Promise.resolve(body) })) as unknown as typeof fetch;
}

const renderCard = () => {
  window.history.replaceState(null, '', '/car/gt3-bmw-m4-lmgt3');
  return render(<CarSetupsCard carId="gt3-bmw-m4-lmgt3" />);
};

const file = (extra: Partial<CarSetupFile> = {}): CarSetupFile =>
  ({ folder: 'Bahrain', name: 'GT3_M4_Balanced_Bahrain', savedTimestamp: Date.UTC(2026, 10, 25, 12), notes: '', carSetupKeys: ['key-7', 'key-3'], ...extra });

const withFiles = (files: CarSetupFile[]): CarSetups => ({
  ...list, files,
  setups: [setupUse(7, { runs: 20, fileNames: ['GT3_M4_Balanced_Bahrain'] }), list.setups[1], setupUse(3, { runs: 5, fileNames: ['GT3_M4_Balanced_Bahrain', 'Other'] })],
});

describe('CarSetupsCard', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('lists every setup by circuit, latest first, each opening its setup', async () => {
    mockFetch(list);
    renderCard();
    const table = await screen.findByRole('table', { name: 'Setups driven in this car, latest first' });
    expect(global.fetch).toHaveBeenCalledWith('/api/car/gt3-bmw-m4-lmgt3/setups', expect.anything());
    const [header, ...rows] = within(table).getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Compare', 'Circuit', 'Setup rule', 'Sessions', 'Runs', 'First driven', 'Last driven']);
    expect(rows.map(row => within(row).getByRole('rowheader').textContent)).toEqual(['Spa', 'Sebring School', 'Monza']);
    const sebring = within(rows[1]).getByRole('link', { name: 'Sebring School' });
    expect(sebring).toHaveAttribute('title', 'Sebring International Raceway (School Circuit)');
    expect(sebring).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups?a=5');
    expect(within(rows[1]).getByText('Fixed')).toHaveAttribute('title', 'The event fixed the setup: fuel, tyres and cockpit adjustments stay free.');
    expect(within(rows[0]).getByText('Open')).toBeInTheDocument();
    // The last driven date is the link to the latest session.
    const latest = within(rows[1]).getByRole('link', { name: 'Open the latest session with the Sebring School setup' });
    expect(latest).toHaveAttribute('href', '/session/session-5');
    expect(latest).toHaveTextContent('Nov 22, 2026');
    fireEvent.click(within(rows[2]).getAllByRole('cell')[3]);
    await vi.waitFor(() => expect(currentUrl()).toBe('/car/gt3-bmw-m4-lmgt3/setups?a=3'));
  });

  it('compares two ticked setups and blocks a third tick, saying why', async () => {
    mockFetch(list);
    renderCard();
    await screen.findByRole('table');
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Spa setup' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Monza setup' }));
    expect(screen.getByRole('link', { name: 'Compare' })).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups?a=7&b=3');
    const third = screen.getByRole('checkbox', { name: 'Compare the Sebring School setup: two setups are ticked, untick one first' });
    expect(third).toBeDisabled();
    expect(third).toHaveClass('disabled:opacity-40');
    // Ticking does not open the row.
    expect(currentUrl()).toBe('/car/gt3-bmw-m4-lmgt3');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Spa setup' }));
    expect(screen.getByRole('checkbox', { name: 'Compare the Sebring School setup' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
  });

  it('says where setups come from when the car has none, and shows an error with a retry', async () => {
    mockFetch({ id: 'gt3-bmw-m4-lmgt3', setups: [], files: [], saved: [] });
    const { unmount } = renderCard();
    expect(await screen.findByText("No setup recorded in this car yet: setups come from the game's telemetry recordings.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Compare' })).toBeNull();
    unmount();

    mockFetch({ status: 500, error: 'Database busy' });
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Database busy');
    mockFetch(list);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('has no Setup file column and says so when the car has no file', async () => {
    mockFetch(list);
    renderCard();
    const table = await screen.findByRole('table', { name: 'Setups driven in this car, latest first' });
    expect(within(table).queryByRole('columnheader', { name: 'Name' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Setup files' })).toBeInTheDocument();
    expect(screen.getByText("No setup file for this car in the game's settings folder.")).toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(1);
  });

  it('adds the Name column after Circuit and names the files each setup reads the same as', async () => {
    mockFetch(withFiles([file()]));
    renderCard();
    const table = await screen.findByRole('table', { name: 'Setups driven in this car, latest first' });
    const [header, ...rows] = within(table).getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Compare', 'Circuit', 'Name', 'Setup rule', 'Sessions', 'Runs', 'First driven', 'Last driven']);
    expect(within(rows[0]).getByTestId('setup-names')).toHaveTextContent('Setup file: GT3_M4_Balanced_Bahrain');
    expect(within(rows[2]).getByTestId('setup-names')).toHaveTextContent('+1');
    expect(within(rows[1]).queryByTestId('setup-names')).toBeNull();
    expect(within(rows[1]).getAllByRole('cell')[1]).toHaveTextContent('—');
    const widths = Array.from(table.querySelectorAll('col')).map(col => Number(/w-\[(\d+)%\]/.exec(col.className)?.[1]));
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(100);
  });

  it('lists the files with the runs of the setups that read the same, and "Not driven" when none', async () => {
    // A setup with one run, matched by the last file.
    const body = withFiles([]);
    body.setups.push(setupUse(9, { runs: 1 }));
    body.files = [
      file({ notes: 'Qualifying trim' }),
      file({ folder: 'Lemans', name: 'Le_Mans_Low_Drag', savedTimestamp: Date.UTC(2026, 9, 1, 12), carSetupKeys: ['key-5'] }),
      file({ folder: 'Spa', name: 'Spa_Unused', savedTimestamp: Date.UTC(2026, 8, 1, 12), carSetupKeys: [] }),
      file({ folder: 'Imola', name: 'Imola_One', carSetupKeys: ['key-9'] }),
    ];
    mockFetch(body);
    renderCard();
    const table = await screen.findByRole('table', { name: "Setup files of this car in the game's settings folder, latest saved first" });
    expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent)).toEqual(['Compare', 'File', 'Folder', 'Saved', 'Driven']);
    const rows = within(table).getAllByTestId('car-setup-file-row');
    expect(rows.map(row => within(row).getAllByRole('cell').slice(1).map(cell => cell.textContent))).toEqual([
      ['Bahrain', 'Nov 25, 2026', '25 runs'],
      ['Lemans', 'Oct 1, 2026', '4 runs'],
      ['Spa', 'Sep 1, 2026', 'Not driven'],
      ['Imola', 'Nov 25, 2026', '1 run'],
    ]);
    expect(within(rows[2]).getByText('Not driven')).toHaveClass('text-lmu-muted');
    // The notes are on a small icon after the name; a file without notes has none.
    expect(within(rows[0]).getByRole('img', { name: 'Notes: Qualifying trim' })).toHaveAttribute('title', 'Qualifying trim');
    expect(within(rows[1]).queryByRole('img')).toBeNull();
    const widths = Array.from(table.querySelectorAll('col')).map(col => Number(/w-\[(\d+)%\]/.exec(col.className)?.[1]));
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(100);
    // The card's count stays the driven setups.
    expect(screen.getByTestId('car-setups')).toHaveTextContent('Setups4');
  });

  it('keeps the "No setup recorded" line above the files of a car with files but no driven setup, whose rows open', async () => {
    mockFetch({ id: 'gt3-bmw-m4-lmgt3', setups: [], files: [file({ carSetupKeys: [] })], saved: [] });
    renderCard();
    expect(await screen.findByText("No setup recorded in this car yet: setups come from the game's telemetry recordings.")).toBeInTheDocument();
    const rows = screen.getAllByTestId('car-setup-file-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Not driven');
    expect(screen.queryByText("No setup file for this car in the game's settings folder.")).toBeNull();
    expect(screen.getByTestId('car-setups')).not.toHaveTextContent('Setups0');
    // One file alone has nothing to compare with.
    expect(screen.queryByRole('button', { name: 'Compare' })).toBeNull();
    fireEvent.click(within(rows[0]).getAllByRole('cell')[2]);
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get('a')).toBe('file:Bahrain/GT3_M4_Balanced_Bahrain'));
  });

  it('opens a file from its row like a setup, its name being the link', async () => {
    mockFetch(withFiles([file(), file({ folder: 'Le Mans', name: 'Low drag' })]));
    renderCard();
    const table = await screen.findByRole('table', { name: "Setup files of this car in the game's settings folder, latest saved first" });
    const rows = within(table).getAllByTestId('car-setup-file-row');
    expect(rows[0]).toHaveClass('cursor-pointer', 'hover:bg-lmu-cardHover');
    const link = within(rows[1]).getByRole('link', { name: 'Low drag' });
    expect(new URLSearchParams(link.getAttribute('href')?.split('?')[1]).get('a')).toBe('file:Le Mans/Low drag');
    expect(link).toHaveAttribute('title', 'Low drag');
    // Ticking does not open the row.
    fireEvent.click(within(rows[1]).getByRole('checkbox', { name: 'Compare the Low drag setup file' }));
    expect(currentUrl()).toBe('/car/gt3-bmw-m4-lmgt3');
    fireEvent.click(within(rows[0]).getAllByRole('cell')[3]);
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get('a')).toBe('file:Bahrain/GT3_M4_Balanced_Bahrain'));
  });

  it('shares the two ticks between driven setups and files', async () => {
    mockFetch(withFiles([file(), file({ folder: 'Lemans', name: 'Low drag' })]));
    renderCard();
    await screen.findAllByRole('table');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the GT3_M4_Balanced_Bahrain setup file' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Sebring School setup' }));
    const compare = screen.getByRole('link', { name: 'Compare' });
    const params = new URLSearchParams(compare.getAttribute('href')?.split('?')[1]);
    expect([params.get('a'), params.get('b')]).toEqual(['file:Bahrain/GT3_M4_Balanced_Bahrain', '5']);
    // A third box anywhere is disabled, saying why.
    for (const box of screen.getAllByRole('checkbox', { name: 'Compare the Spa setup: two setups are ticked, untick one first' })) expect(box).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Compare the Low drag setup file: two setups are ticked, untick one first' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Sebring School setup' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Low drag setup file' }));
    const files = new URLSearchParams(screen.getByRole('link', { name: 'Compare' }).getAttribute('href')?.split('?')[1]);
    expect([files.get('a'), files.get('b')]).toEqual(['file:Bahrain/GT3_M4_Balanced_Bahrain', 'file:Lemans/Low drag']);
  });

  it('lists the saved setups between the driven setups and the files, each opening its saved setup; none without one', async () => {
    mockFetch(withFiles([file()]));
    const { unmount } = renderCard();
    await screen.findAllByRole('table');
    expect(screen.queryByTestId('car-saved-setups')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Saved setups' })).toBeNull();
    unmount();

    const body: CarSetups = { ...withFiles([file()]), setups: [setupUse(7, { runs: 20, savedNames: ['Bahrain race'] }), list.setups[1]], saved: [
      savedSetup({ carSetupKeys: ['key-7'] }),
      savedSetup({ id: 5, name: 'Spa from file', note: '', layoutKey: 'spa_gp', trackVenue: 'Spa', trackCourse: '', track: 'Circuit de Spa-Francorchamps',
        session: 'qualifying', conditions: 'wet', sourceKind: 'file', sourceLabel: 'Spa/GT3_Spa_Q', carSetupKeys: [] }),
    ] };
    mockFetch(body);
    renderCard();
    const table = await screen.findByRole('table', { name: 'Saved setups of this car, latest saved first' });
    const block = screen.getByTestId('car-saved-setups');
    const tables = screen.getAllByRole('table');
    expect(tables.indexOf(table)).toBe(1);
    expect(within(block).getByRole('heading', { name: 'Saved setups' })).toHaveClass('text-[10px]', 'uppercase');
    const [header, ...rows] = within(table).getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Compare', 'Name', 'Circuit', 'Session', 'Conditions', 'Source', 'Saved', 'Driven']);
    expect(Array.from(rows[0].children).map(cell => cell.textContent)).toEqual(['', 'Bahrain race', 'Bahrain', 'Race', 'Dry', 'Driven setup', 'Dec 1, 2026', '20 runs']);
    expect(Array.from(rows[1].children).map(cell => cell.textContent)).toEqual(['', 'Spa from file', 'Spa', 'Qualifying', 'Wet', 'Setup file GT3_Spa_Q', 'Dec 1, 2026', 'Not driven']);
    expect(within(rows[0]).getByRole('img', { name: /^Note: Softer rear\s+for the long run$/ })).toHaveAttribute('title', 'Softer rear\nfor the long run');
    expect(within(rows[1]).queryByRole('img')).toBeNull();
    expect(within(rows[0]).getByText('Bahrain', { selector: 'span' })).toHaveAttribute('title', 'Bahrain International Circuit (WEC)');
    const link = within(rows[1]).getByRole('link', { name: 'Spa from file' });
    expect(link).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3/setups?a=saved%3A5');
    // The driven row goes by the saved name first.
    const driven = within(tables[0]).getAllByRole('row')[1];
    expect(within(driven).getByTestId('setup-names')).toHaveTextContent('Saved setup: Bahrain race');
    fireEvent.click(within(rows[0]).getAllByRole('cell')[3]);
    await vi.waitFor(() => expect(currentUrl()).toBe('/car/gt3-bmw-m4-lmgt3/setups?a=saved%3A4'));
  });

  it('shares the two ticks over driven setups, saved setups and files', async () => {
    mockFetch({ ...withFiles([file()]), saved: [savedSetup()] });
    renderCard();
    await screen.findByRole('table', { name: 'Saved setups of this car, latest saved first' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the Bahrain race saved setup' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the GT3_M4_Balanced_Bahrain setup file' }));
    const params = new URLSearchParams(screen.getByRole('link', { name: 'Compare' }).getAttribute('href')?.split('?')[1]);
    expect([params.get('a'), params.get('b')]).toEqual(['saved:4', 'file:Bahrain/GT3_M4_Balanced_Bahrain']);
    expect(screen.getByRole('checkbox', { name: 'Compare the Sebring School setup: two setups are ticked, untick one first' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Compare the GT3_M4_Balanced_Bahrain setup file' }));
    expect(screen.getByRole('checkbox', { name: 'Compare the Sebring School setup' })).toBeEnabled();
  });
});
