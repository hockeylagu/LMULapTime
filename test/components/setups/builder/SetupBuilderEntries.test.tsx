import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { currentUrl } from '../../../helpers/location.js';
import { nameNote, savedSetup, setupUse } from '../setupViewFixture.js';
import { BAHRAIN, CAR, DEFINITION_PATH, definitionPaths, footer, locationState, mockApi, renderBuilder, row, sent, SPA } from './builderApi.js';

/** A copy of a fixed setup session's setup: the TC map and the pressures free, the rest locked. */
const FREE = ['VM_TRACTIONCONTROLMAP', 'WM_PRESSURE-W_FL', 'WM_PRESSURE-W_FR', 'WM_PRESSURE-W_RL', 'WM_PRESSURE-W_RR'];
const fixedSetup = () => savedSetup({ fixed: true, freeKeys: FREE });

const identity = (card: HTMLElement) => within(card).getByTestId('builder-identity');
const name = (card: HTMLElement) => within(identity(card)).getByRole('textbox', { name: 'Name' });
const pressed = (card: HTMLElement, group: string) => within(within(identity(card)).getByRole('group', { name: group }))
  .getAllByRole('button').filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent);
const button = (label: string | RegExp) => within(footer()).getByRole('button', { name: label });
const opened = () => waitFor(() => expect(currentUrl()).toMatch(/^\/car\/gt3-bmw-m4-lmgt3\/setups\?a=saved%3A(4|12)$/));

describe('SetupBuilderPage, identity and saving', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("opens one of the driver's setups with its identity in the heading: one track control, Save waits for a change", async () => {
    mockApi();
    const card = await renderBuilder();
    expect(within(card).getByText('Bahrain race', { selector: 'span' })).toBeInTheDocument();
    expect(name(card)).toHaveValue('Bahrain race');
    expect(within(card).getAllByRole('combobox', { name: 'Track' })).toHaveLength(1);
    expect(within(identity(card)).getByRole('combobox', { name: 'Track' })).toHaveTextContent('Bahrain');
    expect(pressed(card, 'Session')).toEqual(['Race']);
    expect(pressed(card, 'Conditions')).toEqual(['Dry']);
    expect(within(identity(card)).getByRole('textbox', { name: 'Note' })).toHaveValue('Softer rear\nfor the long run');
    // An open setup with no fixed setup session behind it has no rule to switch.
    expect(within(identity(card)).queryByRole('group', { name: 'Rule' })).toBeNull();
    expect(screen.queryByRole('form')).toBeNull();
    expect(button('Save changes')).toBeDisabled();
    expect(button('Save changes')).toHaveAttribute('title', 'Nothing changed yet');
    expect(button(/Save as new/)).toBeEnabled();
  });

  it('saves the identity and the values together over the setup, the track moved with its definition', async () => {
    const calls = mockApi();
    const card = await renderBuilder();
    fireEvent.click(within(row(card, 'Rear wing')).getByTestId('builder-step-up'));
    fireEvent.change(name(card), { target: { value: ' Spa race ' } });
    fireEvent.click(within(within(identity(card)).getByRole('group', { name: 'Conditions' })).getByRole('button', { name: 'Wet' }));
    fireEvent.click(within(identity(card)).getByRole('combobox', { name: 'Track' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Spa' }));
    await waitFor(() => expect(within(identity(card)).getByRole('combobox', { name: 'Track' })).toHaveTextContent('Spa'));
    expect(definitionPaths(calls).at(-1)).toBe(`${DEFINITION_PATH}?layout=spa_gp`);
    expect(within(row(card, 'Rear wing')).getByRole('spinbutton')).toHaveAttribute('aria-valuetext', 'W24');
    fireEvent.click(button('Save changes'));
    await opened();
    expect(sent(calls, 'PUT')).toEqual({ method: 'PUT', path: `/api/cars/${CAR}/saved-setups/4`, body: { name: 'Spa race', note: 'Softer rear\nfor the long run',
      circuit: SPA, session: 'race', conditions: 'wet', settings: { VM_REAR_WING: 24 }, symmetric: true, layout: 'spa_gp', fixed: false } });
    expect(sent(calls, 'POST')).toBeUndefined();
    // The setups page offers to write it back as it opened: its identity, its rear wing at the start.
    expect(locationState()).toEqual({ savedNotice: { name: 'Bahrain race', overwrote: true, undo: { kind: 'restore', savedId: 4,
      body: { name: 'Bahrain race', note: 'Softer rear\nfor the long run', circuit: BAHRAIN, session: 'race', conditions: 'dry',
        settings: { VM_REAR_WING: 23 }, symmetric: true, layout: 'spa_gp', fixed: false } } } });
  });

  it('keeps another with "Save as new", and shows the server refusal beside the buttons', async () => {
    const calls = mockApi({ refuse: 'A saved setup named "Bahrain race" already exists for this car on Bahrain.' });
    await renderBuilder();
    fireEvent.click(button(/Save as new/));
    expect(await within(footer()).findByRole('alert')).toHaveTextContent('already exists for this car on Bahrain.');
    expect(sent(calls, 'POST')?.body).toEqual({ source: { savedId: 4 }, name: 'Bahrain race', note: 'Softer rear\nfor the long run', circuit: BAHRAIN,
      session: 'race', conditions: 'dry', settings: {}, symmetric: true, layout: 'bahrain_wec', fixed: false });
    expect(currentUrl()).toBe(`/car/${CAR}/setups/edit?setup=saved%3A4`);
  });

  it('disables both saves with the reason while the name is empty', async () => {
    mockApi();
    const card = await renderBuilder();
    fireEvent.change(name(card), { target: { value: '   ' } });
    expect(button('Save changes')).toBeDisabled();
    expect(button(/Save as new/)).toBeDisabled();
    expect(button('Save changes')).toHaveAttribute('title', 'Name the setup first');
    expect(within(footer()).getByTestId('builder-save-reason')).toHaveTextContent('Name the setup first');
  });

  it('asks once before a link leaves unsaved changes, the identity included', async () => {
    mockApi();
    const card = await renderBuilder();
    fireEvent.change(within(identity(card)).getByRole('textbox', { name: 'Note' }), { target: { value: 'Dry only' } });
    fireEvent.click(screen.getByRole('link', { name: 'Back to the setup' }));
    expect(within(footer()).getByRole('group', { name: 'Leave the setup builder' })).toBeInTheDocument();
    fireEvent.click(within(footer()).getByRole('button', { name: 'Cancel' }));
    expect(currentUrl()).toBe(`/car/${CAR}/setups/edit?setup=saved%3A4`);
    fireEvent.click(screen.getByRole('link', { name: 'Back to the setup' }));
    fireEvent.click(within(footer()).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=saved%3A4`));
  });

  describe('a fixed setup', () => {
    it('changes only the free values: the locked ones are read-only rows hidden until "All settings"', async () => {
      mockApi({ saved: [fixedSetup()] });
      const card = await renderBuilder();
      expect(pressed(card, 'Rule')).toEqual(['Fixed']);
      expect(row(card, 'Rear wing')).toBeUndefined();
      expect(within(row(card, 'TC map')).getByRole('spinbutton')).toBeInTheDocument();
      fireEvent.click(within(card).getByRole('button', { name: 'All settings' }));
      const wing = row(card, 'Rear wing');
      expect(wing).toHaveAttribute('data-locked', 'true');
      expect(within(wing).queryByRole('spinbutton')).toBeNull();
      expect(nameNote(within(wing).getByText('Rear wing'))).toBe('Rear wing: locked by the fixed setup session');
    });

    it('turns open: every value unlocks; fixed again, a locked value goes back to the start; the rule is saved', async () => {
      const calls = mockApi({ saved: [fixedSetup()] });
      const card = await renderBuilder();
      const rule = within(identity(card)).getByRole('group', { name: 'Rule' });
      fireEvent.click(within(rule).getByRole('button', { name: 'Open' }));
      fireEvent.click(within(row(card, 'Rear wing')).getByTestId('builder-step-up'));
      fireEvent.click(within(rule).getByRole('button', { name: 'Fixed' }));
      expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent('No setting changed');
      fireEvent.click(within(rule).getByRole('button', { name: 'Open' }));
      fireEvent.click(button('Save changes'));
      await opened();
      expect(sent(calls, 'PUT')?.body).toMatchObject({ settings: {}, fixed: false });
    });
  });

  describe('a new setup', () => {
    it("opens on the car's defaults, unnamed, on the circuit last driven, and saves from the defaults once named", async () => {
      const calls = mockApi();
      const card = await renderBuilder(null);
      expect(within(card).getByText('New setup:')).toBeInTheDocument();
      expect(within(card).getByTestId('builder-based-on')).toHaveTextContent("every setting at the car's default");
      expect(definitionPaths(calls)).toEqual([`${DEFINITION_PATH}?layout=spa_gp`]);
      expect(within(identity(card)).getByRole('combobox', { name: 'Track' })).toHaveTextContent('Spa');
      expect(name(card)).toHaveValue('');
      expect(within(row(card, 'Rear wing')).getByRole('spinbutton')).toHaveAttribute('aria-valuetext', 'W12');
      expect(within(card).queryAllByTestId('builder-default')).toEqual([]);
      expect(within(footer()).queryByRole('button', { name: /Save as new/ })).toBeNull();
      expect(button('Save')).toBeDisabled();
      fireEvent.change(name(card), { target: { value: 'Baseline' } });
      // Nothing changed is still a setup to save.
      fireEvent.click(button('Save'));
      await opened();
      expect(sent(calls, 'POST')?.body).toEqual({ source: { defaults: true }, name: 'Baseline', note: '', circuit: SPA,
        session: 'race', conditions: 'dry', settings: {}, symmetric: true, layout: 'spa_gp', fixed: false });
      expect(locationState()).toEqual({ savedNotice: { name: 'Bahrain race', overwrote: false, undo: { kind: 'delete', savedId: 12 } } });
    });

    it('starts on the first circuit without a latest one', async () => {
      mockApi({ latestCircuit: null });
      const card = await renderBuilder(null);
      expect(within(identity(card)).getByRole('combobox', { name: 'Track' }).textContent).not.toBe('');
    });
  });

  describe('based on a setup that never changes', () => {
    it('opens a driven setup on its values and track, named after it and marked as based on it; Save creates', async () => {
      const calls = mockApi();
      const card = await renderBuilder('7');
      expect(within(card).getByText('Editing a copy')).toBeInTheDocument();
      expect(within(card).getByTestId('builder-based-on')).toHaveTextContent('of Spa, Nov 22');
      expect(name(card)).toHaveValue('Spa, Nov 22');
      expect(within(identity(card)).getByRole('combobox', { name: 'Track' })).toHaveTextContent('Spa');
      expect(within(identity(card)).queryByRole('group', { name: 'Rule' })).toBeNull();
      expect(within(row(card, 'Rear wing')).getByRole('spinbutton')).toHaveAttribute('aria-valuetext', '8.8 deg');
      expect(within(footer()).queryByRole('button', { name: /Save as new/ })).toBeNull();
      fireEvent.click(button('Save'));
      await opened();
      expect(sent(calls, 'POST')?.body).toEqual({ source: { setupId: 7 }, name: 'Spa, Nov 22', note: '', circuit: SPA, session: 'race', conditions: 'dry',
        settings: {}, symmetric: true, layout: 'spa_gp', fixed: false });
      expect(sent(calls, 'PUT')).toBeUndefined();
    });

    it('opens a driven setup of a fixed setup session fixed: only its free values change, the rule can open it', async () => {
      const calls = mockApi({ uses: [setupUse(7, { fixedSetup: true, freeKeys: FREE })] });
      const card = await renderBuilder('7');
      expect(pressed(card, 'Rule')).toEqual(['Fixed']);
      expect(row(card, 'Rear wing')).toBeUndefined();
      fireEvent.keyDown(within(row(card, 'TC map')).getByRole('spinbutton'), { key: 'ArrowUp' });
      fireEvent.click(button('Save'));
      await opened();
      expect(sent(calls, 'POST')?.body).toMatchObject({ source: { setupId: 7 }, settings: { VM_TRACTIONCONTROLMAP: 7 }, fixed: true });
    });

    it("opens a game file on the track a new setup starts on, the file's name suggested and marked as based on it", async () => {
      const calls = mockApi();
      const card = await renderBuilder('file:Spa/Race');
      expect(within(card).getByTestId('builder-based-on')).toHaveTextContent('of game file Race');
      expect(name(card)).toHaveValue('Race');
      expect(within(identity(card)).getByRole('combobox', { name: 'Track' })).toHaveTextContent('Spa');
      fireEvent.click(button('Save'));
      await opened();
      expect(sent(calls, 'POST')?.body).toMatchObject({ source: { folder: 'Spa', name: 'Race' }, name: 'Race', circuit: SPA, fixed: false });
    });
  });
});
