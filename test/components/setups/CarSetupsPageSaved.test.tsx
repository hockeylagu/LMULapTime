import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CarSetups, SavedSetup, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { CarSetupsPage } from '../../../src/components/setups/CarSetupsPage.js';
import { currentUrl } from '../../helpers/location.js';
import { savedSetup, setupUse, setupView } from './setupViewFixture.js';

const CAR = 'gt3-bmw-m4-lmgt3';
const car = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 1, laps: 10, km: 50, layouts: 1, lastDrivenTimestamp: null, paceLevel: null, records: 0, bestPace: null };
const SAVED_VIEW: SetupViewContent = { symmetric: true, groups: setupView(7).groups, gears: [] };

const reply = (body: unknown, status = 200) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) });

interface Call { method: string; path: string; body: unknown; }

/** The API as the page uses it: the list changes with each save, edit and delete. */
function mockApi(start: Partial<CarSetups> = {}, failPost?: { status: number; error: string }) {
  let list: CarSetups = { id: CAR, setups: [setupUse(7, { savedNames: [] })], files: [], saved: [], ...start };
  const calls: Call[] = [];
  global.fetch = vi.fn((path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === `/api/car/${CAR}`) return reply({ car });
    if (path === `/api/car/${CAR}/setups`) return reply(list);
    if (path === `/api/setups/7`) return reply(setupView(7));
    if (path === `/api/car/${CAR}/saved-setups` && method === 'POST') {
      if (failPost) return reply({ error: failPost.error }, failPost.status);
      const { circuit, source: _source, ...fields } = body as Partial<SavedSetup> & { circuit: object; source: object };
      const created = savedSetup({ id: 12, ...fields, ...circuit, track: 'Circuit de Spa-Francorchamps' });
      list = { ...list, saved: [created, ...list.saved] };
      return reply(created, 201);
    }
    const match = /\/saved-setups\/(\d+)$/.exec(path);
    const saved = match && list.saved.find(entry => entry.id === Number(match[1]));
    if (!saved) return reply({ error: 'Saved setup not found' }, 404);
    if (method === 'PATCH') {
      const changed = { ...saved, ...(body as Partial<SavedSetup>) };
      list = { ...list, saved: list.saved.map(entry => (entry.id === saved.id ? changed : entry)) };
      return reply(changed);
    }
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

  it('saves a driven setup: the form between the heading and the sheet, the POST, then the saved setup opens', async () => {
    const calls = mockApi();
    renderPage('?a=7');
    const card = await screen.findByRole('region', { name: 'Setup' });
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }));
    const form = within(card).getByRole('form', { name: 'Save the setup' });
    expect(form.nextElementSibling).toBe(within(card).getByTestId('setup-sheet'));
    // While the form is open, its Save is the only one: the heading's gives way.
    expect(within(card).getAllByRole('button', { name: 'Save' })).toEqual([within(form).getByRole('button', { name: 'Save' })]);
    fireEvent.change(within(form).getByRole('textbox', { name: 'Name' }), { target: { value: ' Spa race ' } });
    fireEvent.change(within(form).getByRole('textbox', { name: /Note/ }), { target: { value: 'Long run' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=saved%3A12`));
    expect(calls.find(call => call.method === 'POST')).toEqual({ method: 'POST', path: `/api/car/${CAR}/saved-setups`, body: {
      source: { setupId: 7 }, name: 'Spa race', note: 'Long run', circuit: { layoutKey: 'spa_gp', trackVenue: 'Spa', trackCourse: '' }, session: 'race', conditions: 'dry',
    } });
    const saved = await screen.findByTestId('saved-setup-facts');
    expect(screen.getByText('Spa race', { selector: 'span' })).toBeInTheDocument();
    expect(saved).toHaveTextContent(/^Saved setup·Spa·Race·Dry·Saved Dec 1, 2026$/);
  });

  it('keeps the form filled with the server message on a name clash, and offers no Save in a comparison', async () => {
    mockApi({}, { status: 409, error: 'A saved setup named "Spa" already exists for this car on Spa.' });
    const { unmount } = renderPage('?a=7');
    const card = await screen.findByRole('region', { name: 'Setup' });
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }));
    fireEvent.change(within(card).getByRole('textbox', { name: 'Name' }), { target: { value: 'Spa' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('already exists for this car on Spa.');
    expect(within(card).getByRole('textbox', { name: 'Name' })).toHaveValue('Spa');
    expect(currentUrl()).toBe(`/car/${CAR}/setups?a=7`);
    unmount();
    mockApi({ saved: [savedSetup()] });
    renderPage('?a=7&b=saved%3A4');
    const pair = await screen.findByRole('region', { name: 'Setups compared' });
    expect(within(pair).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(pair).queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('shows a saved setup: its name, facts and note; Edit sends the change and stays', async () => {
    const calls = mockApi({ saved: [savedSetup()] });
    renderPage('?a=saved%3A4');
    const card = await screen.findByRole('region', { name: 'Setup' });
    expect(within(card).getByText('Bahrain race', { selector: 'span' })).toHaveAttribute('title', 'Bahrain race');
    expect(within(card).getByTestId('saved-setup-facts')).toHaveTextContent(/^Saved setup·Bahrain·Race·Dry·Saved Dec 1, 2026$/);
    const note = within(card).getByTestId('saved-setup-note');
    expect(note).toHaveTextContent('Softer rear for the long run');
    expect(note).toHaveClass('whitespace-pre-line');
    expect(note).not.toHaveClass('truncate');
    expect(within(card).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('they show the values it was saved with.');
    fireEvent.click(within(card).getByRole('button', { name: 'Edit' }));
    const form = within(card).getByRole('form', { name: 'Edit the saved setup' });
    expect(within(card).queryByTestId('saved-setup-note')).toBeNull();
    fireEvent.click(within(within(form).getByRole('group', { name: 'Conditions' })).getByRole('button', { name: 'Wet' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(card).getByTestId('saved-setup-facts')).toHaveTextContent('Wet'));
    expect(calls.find(call => call.method === 'PATCH')).toEqual({ method: 'PATCH', path: `/api/car/${CAR}/saved-setups/4`, body: { conditions: 'wet' } });
    expect(within(card).queryByRole('form')).toBeNull();
    expect(within(card).getByRole('button', { name: 'Edit' })).toHaveFocus();
    expect(currentUrl()).toBe(`/car/${CAR}/setups?a=saved%3A4`);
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
    expect(within(heads[1]).getByTestId('saved-setup-facts')).toHaveTextContent(/^Saved setup·Bahrain·Race·Dry·Saved Dec 1, 2026$/);
    expect(heads.map(head => within(head).getByTestId('setup-tag').textContent)).toEqual(['A', 'B']);
    expect(within(card).queryByTestId('saved-setup-note')).toBeNull();
    expect(within(card).getByTestId('setup-per-run-note')).toHaveTextContent('the latest run for the driven setup, the saved values for the saved setup.');
    expect(within(heads[1]).getByRole('button', { name: 'Remove the Bahrain race saved setup from the comparison' })).toBeInTheDocument();
    unmount();
    mockApi();
    renderPage('?a=saved%3A99');
    expect(await screen.findByText('Setup not found')).toBeInTheDocument();
  });
});
