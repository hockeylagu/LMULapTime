import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CarSetupFile, CarSetups, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { CarSetupsPage } from '../../../src/components/setups/CarSetupsPage.js';
import { currentUrl } from '../../helpers/location.js';
import { savedSetup, setupUse, setupView } from './setupViewFixture.js';

const FILE: CarSetupFile = { folder: 'Spa', name: 'Race', savedTimestamp: Date.UTC(2026, 10, 1), notes: '', carSetupKeys: [] };

const CAR = 'gt3-bmw-m4-lmgt3';
const car = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 1, laps: 10, km: 50, layouts: 1, lastDrivenTimestamp: null, paceLevel: null, records: 0, bestPace: null };
const SAVED_VIEW: SetupViewContent = { symmetric: true, groups: setupView(7).groups, gears: [] };

/** The definition when `buildable`: a rear wing the game runs at positions 10 to 14 across its tracks. */
const DEFINITION = { carId: CAR, settings: [{ key: 'VM_REAR_WING', count: 30, defaultPosition: 12, labels: Array.from({ length: 30 }, (_, n) => `W${n}`),
  sources: Array.from({ length: 30 }, () => 'package'), gameTracks: { min: 10, max: 14, here: null } }], unmapped: [] };

const reply = (body: unknown, status = 200) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) });

interface Call { method: string; path: string; body: unknown; }

/** The API as the page uses it: the list changes with each delete; the car has a setup definition when `buildable`. */
function mockApi(start: Partial<CarSetups> = {}, buildable = false) {
  let list: CarSetups = { id: CAR, setups: [setupUse(7, { savedNames: [] })], files: [FILE], saved: [], latestCircuit: null, ...start };
  const calls: Call[] = [];
  global.fetch = vi.fn((path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === `/api/car/${CAR}`) return reply({ car });
    if (path === `/api/car/${CAR}/setups`) return reply(list);
    if (path === `/api/car/${CAR}/setup-definition`) return buildable ? reply(DEFINITION) : reply({ error: 'No setup definition for this car' }, 404);
    if (path === `/api/setups/7`) return reply(setupView(7));
    if (path === `/api/car/${CAR}/setup-files/Spa/Race`) return reply(SAVED_VIEW);
    const match = /\/saved-setups\/(\d+)$/.exec(path);
    const saved = match && list.saved.find(entry => entry.id === Number(match[1]));
    if (!saved) return reply({ error: 'Saved setup not found' }, 404);
    if (method === 'DELETE') {
      list = { ...list, saved: list.saved.filter(entry => entry.id !== saved.id) };
      return Promise.resolve({ ok: true, status: 204, json: () => Promise.reject(new Error('no body')) });
    }
    return reply(SAVED_VIEW);
  }) as unknown as typeof fetch;
  return calls;
}

const renderPage = (search: string) => {
  window.history.replaceState(null, '', `/car/${CAR}/setups${search}`);
  return render(<CarSetupsPage carId={CAR} />);
};

describe('CarSetupsPage, saved setups', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("offers Edit on any one setup (the builder), Delete only on one of the driver's, and no other action", async () => {
    mockApi({ saved: [savedSetup({ updatedTimestamp: Date.UTC(2026, 11, 2, 12) })] }, true);
    const { unmount } = renderPage('?a=7');
    let card = await screen.findByRole('region', { name: 'Setup' });
    expect(await within(card).findByRole('link', { name: 'Edit' })).toHaveAttribute('href', `/car/${CAR}/setups/edit?setup=7`);
    const actions = () => within(card).queryAllByRole('button').map(element => element.textContent).filter(text => !['All settings'].includes(text ?? ''));
    expect(actions()).toEqual([]);
    unmount();
    const file = renderPage('?a=file%3ASpa%2FRace');
    card = await screen.findByRole('region', { name: 'Setup' });
    expect(await within(card).findByRole('link', { name: 'Edit' })).toHaveAttribute('href', `/car/${CAR}/setups/edit?setup=file%3ASpa%2FRace`);
    expect(actions()).toEqual([]);
    file.unmount();
    renderPage('?a=saved%3A4');
    card = await screen.findByRole('region', { name: 'Setup' });
    expect(await within(card).findByRole('link', { name: 'Edit' })).toHaveAttribute('href', `/car/${CAR}/setups/edit?setup=saved%3A4`);
    expect(actions()).toEqual(['Delete']);
    expect(within(card).getByTestId('saved-setup-edited')).toHaveTextContent('Edited Dec 2, 2026');
    for (const gone of ['Save a copy', 'Duplicate', 'Edit details']) expect(within(card).queryByRole('button', { name: gone })).toBeNull();
    expect(within(card).queryByRole('form')).toBeNull();
  });

  it('offers no action in a comparison', async () => {
    mockApi({ saved: [savedSetup()] }, true);
    renderPage('?a=7&b=saved%3A4');
    const pair = await screen.findByRole('region', { name: 'Setups compared' });
    expect(within(pair).queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(within(pair).queryByRole('button', { name: 'Delete' })).toBeNull();
    // Both setups read safe or pointy, each under its tag.
    const readings = within(within(pair).getByTestId('setup-readings')).getAllByTestId('setup-reading');
    expect(readings.map(reading => within(reading).getByTestId('setup-tag').textContent)).toEqual(['A', 'B']);
  });

  it("reads the setup shown safe or pointy against the game's own setups of the car", async () => {
    mockApi({}, true);
    renderPage('?a=7');
    const card = await screen.findByRole('region', { name: 'Setup' });
    const reading = await within(card).findByTestId('setup-reading');
    // The driven wing at position 23, far above the game's 10 to 14: much safer in fast corners.
    const fast = within(reading).getAllByTestId('setup-phase').find(phase => phase.getAttribute('data-phase') === 'fast');
    expect(fast).toHaveAttribute('data-level', '-2');
    expect(fast).toHaveTextContent('Much safer');
    expect(fast).toHaveAttribute('title', expect.stringContaining('Rear wing W23 (game: W10 to W14): safer'));
  });

  it('shows a saved setup: its name, facts and note', async () => {
    mockApi({ saved: [savedSetup()] });
    renderPage('?a=saved%3A4');
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(within(card).getByText('Bahrain race', { selector: 'span' })).toHaveAttribute('title', 'Bahrain race');
    expect(within(card).getByTestId('saved-setup-facts')).toHaveTextContent(/^Saved setup·Bahrain·Race·Dry·Open·Saved Dec 1, 2026$/);
    const note = within(card).getByTestId('saved-setup-note');
    expect(note).toHaveTextContent('Softer rear for the long run');
    expect(note).toHaveClass('whitespace-pre-line');
    expect(note).not.toHaveClass('truncate');
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('they show the values it was saved with.');
  });

  it('deletes a saved setup after asking, then goes back to the default setup', async () => {
    const calls = mockApi({ saved: [savedSetup()] });
    renderPage('?a=saved%3A4');
    const card = await screen.findByRole('region', { name: 'Setup' });
    fireEvent.click(within(card).getByRole('button', { name: 'Delete' }));
    const ask = within(card).getByRole('group', { name: 'Delete the saved setup' });
    expect(ask).toHaveTextContent('Remove this saved copy? Driven setups and setup files are untouched.');
    expect(within(ask).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(ask, { key: 'Escape' });
    expect(within(card).getByRole('button', { name: 'Delete' })).toHaveFocus();
    expect(calls.some(call => call.method === 'DELETE')).toBe(false);
    fireEvent.click(within(card).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=7`));
    expect(calls.filter(call => call.method === 'DELETE')).toEqual([{ method: 'DELETE', path: `/api/car/${CAR}/saved-setups/4`, body: undefined }]);
    expect(await screen.findByText('Spa', { selector: 'span' })).toBeInTheDocument();
  });

  it('puts a saved setup beside a driven setup under the A and B heads, and says when a saved id is unknown', async () => {
    mockApi({ setups: [setupUse(7, { savedNames: ['Bahrain race'] })], saved: [savedSetup({ carSetupKeys: ['key-7'] })] });
    const { unmount } = renderPage('?a=7&b=saved%3A4');
    const card = await screen.findByRole('region', { name: 'Setups compared' });
    const heads = within(card).getAllByTestId('setup-column-head');
    expect(within(heads[0]).getByTestId('setup-names')).toHaveTextContent('Saved setup: Bahrain race');
    expect(heads[1]).toHaveTextContent('Bahrain race');
    // The heads sit over the sheet, free of the value columns: the whole facts line.
    expect(within(heads[1]).getByTestId('saved-setup-facts')).toHaveTextContent(/^Saved setup·Bahrain·Race·Dry·Open·Saved Dec 1, 2026$/);
    expect(heads.map(head => within(head).getByTestId('setup-tag').textContent)).toEqual(['A', 'B']);
    expect(within(card).queryByTestId('saved-setup-note')).toBeNull();
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('the latest run for the driven setup, the saved values for the saved setup.');
    expect(within(heads[1]).getByRole('button', { name: 'Remove the Bahrain race saved setup from the comparison' })).toBeInTheDocument();
    unmount();
    mockApi();
    renderPage('?a=saved%3A99');
    expect(await screen.findByText('Setup not found')).toBeInTheDocument();
  });

  it('offers no Edit for a car without a setup definition', async () => {
    mockApi({ saved: [savedSetup()] });
    renderPage('?a=saved%3A4');
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(within(card).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(within(card).queryByTestId('setup-reading')).toBeNull();
  });

  it('trims a fixed saved setup to the values its session left free until "All settings", and says Fixed', async () => {
    mockApi({ saved: [savedSetup({ fixed: true, freeKeys: ['VM_TRACTIONCONTROLMAP'] })] });
    renderPage('?a=saved%3A4');
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(within(card).getByTestId('saved-setup-facts')).toHaveTextContent('Fixed');
    expect(within(card).queryByText('Rear wing')).toBeNull();
    expect(within(card).getByText('TC map')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'All settings' }));
    expect(within(card).getByText('Rear wing')).toHaveAttribute('title', 'Rear wing: locked by the fixed setup session');
  });
});
