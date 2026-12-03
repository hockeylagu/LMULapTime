import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CarSetupDefinition } from '../../../../shared/types/cars/setupDefinition.js';
import { SetupBuilderPage } from '../../../../src/components/setups/builder/SetupBuilderPage.js';
import { currentUrl } from '../../../helpers/location.js';
import { CAR, DEFINITION, definitionPaths, footer, mockApi, renderBuilder, row, sent, setting } from './builderApi.js';

// Invented lists, as the package names them.
const lists = (labels: string[], axles: ReadonlyArray<'FRONT' | 'REAR'> = ['FRONT', 'REAR']): CarSetupDefinition => ({ ...DEFINITION,
  settings: [...DEFINITION.settings, ...axles.map(axle => ({ ...setting(`VM_${axle}_TIRE_COMPOUND`, labels.length, 'X'), labels }))] });
const NAMES = ['Front left tyre compound', 'Front right tyre compound', 'Rear left tyre compound', 'Rear right tyre compound'];
const tyre = (card: HTMLElement, name: string) => within(row(card, 'Compound')).getByRole('combobox', { name });
/** The compound a tyre's trigger shows, by its indicator's name ("Front left: Wet"). */
const shown = (card: HTMLElement, name: string) => within(tyre(card, name)).getByRole('img', { hidden: true }).getAttribute('aria-label');
const pick = async (card: HTMLElement, name: string, option: string) => {
  fireEvent.click(tyre(card, name));
  fireEvent.click(await screen.findByRole('option', { name: option }));
};
/** "Save as new" from the saved setup edited: a POST at once, then the new setup opens. */
const saveAsNew = async () => {
  fireEvent.click(within(footer()).getByRole('button', { name: /Save as new/ }));
  await waitFor(() => expect(currentUrl()).toBe(`/car/${CAR}/setups?a=saved%3A12`));
};

describe('SetupBuilderPage, values', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("opens one of the driver's setups: steppers, the default the setup lacks marked, nothing changed, no top speed per gear", async () => {
    mockApi();
    const card = await renderBuilder();
    expect(within(card).getByText('Editing')).toBeInTheDocument();
    expect(within(row(card, 'Rear wing')).getByRole('spinbutton', { name: 'Rear wing' })).toHaveAttribute('aria-valuetext', '8.8 deg');
    // < and > side by side after the value, out of the tab order.
    const stepper = within(row(card, 'Rear wing')).getByTestId('builder-stepper');
    expect([...stepper.querySelectorAll('[role="spinbutton"], button')].map(element => element.getAttribute('aria-label'))).toEqual(['Rear wing', 'Lower Rear wing', 'Raise Rear wing']);
    expect(within(stepper).getByRole('button', { name: 'Raise Rear wing' })).toHaveAttribute('tabindex', '-1');
    expect(within(row(card, 'Front third spring')).getByTestId('builder-default')).toHaveTextContent('default');
    expect(row(card, 'Front third spring')).toHaveAttribute('data-default', 'true');
    expect(within(row(card, 'Engine mixture') ?? card).queryByRole('spinbutton')).toBeNull();
    expect(within(row(card, 'Compound')).getByText('kept from the start')).toBeInTheDocument();
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent('No setting changed');
    // No top speed per gear (the reading's "Top speed" end is the downforce trade-off).
    expect(screen.queryAllByText(/Top speed/).filter(element => !element.closest('[data-testid="setup-reading"]'))).toEqual([]);
    expect(screen.queryByTestId('builder-upgrades')).toBeNull();
    expect(within(card).queryByText('Splitter')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'All settings' }));
    expect(within(row(card, 'Splitter')).getByText('Splitter')).toHaveAttribute('title', 'Splitter: not adjustable on this car');
  });

  it('steps by button and by key, both sides following while Symmetric is on, and counts the change against the start', async () => {
    mockApi();
    const card = await renderBuilder();
    fireEvent.click(within(row(card, 'Rear wing')).getByTestId('builder-step-up'));
    const wing = row(card, 'Rear wing');
    expect(within(wing).getByRole('button', { name: 'Was 8.8 deg. Click to go back' })).toHaveTextContent('+1');
    expect(within(wing).getByRole('spinbutton')).toHaveAccessibleDescription('Was 8.8 deg');
    expect(within(wing).getByRole('spinbutton')).toHaveAttribute('title', 'position 25 of 30; start 8.8 deg (position 24)');
    expect(within(wing).getByRole('spinbutton')).toHaveFocus();
    expect(within(wing).getByRole('spinbutton')).toHaveAttribute('aria-valuetext', 'W24');
    expect(within(wing).getByTestId('builder-change-mark')).toBeInTheDocument();
    fireEvent.keyDown(within(row(card, 'Camber')).getByRole('spinbutton', { name: 'Camber, front left' }), { key: 'End' });
    expect(within(row(card, 'Camber')).getByRole('spinbutton', { name: 'Camber, front' })).toHaveAttribute('aria-valuenow', '40');
    const tc = row(card, 'TC map');
    expect(within(tc).getByRole('rowheader')).toHaveClass('text-lmu-text-soft');
    fireEvent.keyDown(within(tc).getByRole('spinbutton'), { key: 'ArrowDown' });
    expect(within(row(card, 'TC map')).getByTestId('builder-steps')).toHaveClass('text-lmu-info');
    // The TC map is the setup: marked and counted.
    expect(within(row(card, 'TC map')).getByTestId('builder-change-mark')).toBeInTheDocument();
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent(/^3 settings changed$/);
    fireEvent.click(within(card).getByRole('button', { name: 'Changes only' }));
    expect(within(card).getAllByTestId('builder-row').map(element => element.querySelector('th')?.textContent)).toEqual(['Changed: Rear wing', 'Changed: Camber', 'Changed: TC map']);
    fireEvent.click(within(row(card, 'Rear wing')).getByTestId('builder-steps'));
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent(/^2 settings changed$/);
    fireEvent.click(within(footer()).getByRole('button', { name: /Reset/ }));
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent('No setting changed');
    // The reset is taken back while nothing changed since.
    fireEvent.click(within(footer()).getByRole('button', { name: 'Undo reset' }));
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent(/^2 settings changed$/);
    expect(within(footer()).queryByRole('button', { name: 'Undo reset' })).toBeNull();
  });

  it('reads the setup safe or pointy per phase and says what the last change does', async () => {
    mockApi();
    const card = await renderBuilder();
    const reading = within(card).getByTestId('setup-reading');
    expect(within(reading).getAllByTestId('setup-phase').map(phase => phase.getAttribute('data-phase'))).toEqual(['entry', 'slow', 'exit', 'fast', 'downforce', 'margin', 'compliance']);
    expect(within(reading).getByTestId('builder-last-change')).toHaveTextContent('Change a value to see what it does.');
    fireEvent.click(within(row(card, 'Rear wing')).getByTestId('builder-step-up'));
    expect(within(reading).getByTestId('builder-last-change')).toHaveTextContent(/^Rear wing .+ \(more wing\)\. A more planted rear in fast corners; more downforce; less top speed\.$/);
    fireEvent.click(within(footer()).getByRole('button', { name: /Reset/ }));
    expect(within(reading).getByTestId('builder-last-change')).toHaveTextContent('Change a value to see what it does.');
  });

  it('edits the four wheels apart with Symmetric off', async () => {
    mockApi();
    const card = await renderBuilder();
    fireEvent.click(within(card).getByRole('button', { name: 'Symmetric' }));
    const camber = row(card, 'Camber');
    expect(within(camber).getAllByRole('spinbutton').map(element => element.getAttribute('aria-label'))).toEqual([
      'Camber, front left', 'Camber, front right', 'Camber, rear left', 'Camber, rear right']);
    fireEvent.keyDown(within(camber).getByRole('spinbutton', { name: 'Camber, rear right' }), { key: 'ArrowUp' });
    expect(within(row(card, 'Camber')).getByRole('spinbutton', { name: 'Camber, rear left' })).toHaveAttribute('aria-valuenow', '1');
  });

  it('steps the fuel like any setting, and never shows the planned stops or their fuel', async () => {
    const calls = mockApi({ definition: { ...DEFINITION, settings: [...DEFINITION.settings, setting('VM_FUEL_LEVEL', 20, 'F', 10),
      setting('VM_NUM_PITSTOPS', 4, 'N'), setting('VM_PITSTOP_1', 20, 'P')] } });
    const card = await renderBuilder();
    expect(row(card, 'Planned pit stops')).toBeUndefined();
    expect(row(card, 'Stop 1 fuel')).toBeUndefined();
    fireEvent.click(within(card).getByRole('button', { name: 'All settings' }));
    expect(row(card, 'Stop 1 fuel')).toBeUndefined();
    const fuel = row(card, 'Fuel');
    fireEvent.keyDown(within(fuel).getByRole('spinbutton'), { key: 'ArrowUp' });
    expect(within(row(card, 'Fuel')).getByRole('spinbutton')).toHaveAttribute('aria-valuetext', 'F11');
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent('No setting changed · 1 per-run value');
    await saveAsNew();
    expect(sent(calls, 'POST')?.body).toEqual(expect.objectContaining({ source: { savedId: 4 }, settings: { VM_FUEL_LEVEL: 11 }, fixed: false }));
  });

  describe('tyre compounds', () => {
    it("is the square of the four tyres, each tyre's indicator alone the trigger of its list of compounds", async () => {
      mockApi({ definition: lists(['Soft', 'Medium', 'Wet']) });
      const card = await renderBuilder();
      const compound = row(card, 'Compound');
      expect(within(compound).getByTestId('builder-compound-row')).toHaveClass('grid-cols-2');
      expect(compound).toHaveClass('h-14');
      const fields = within(compound).getAllByRole('combobox');
      expect(fields.map(field => field.getAttribute('aria-label'))).toEqual(NAMES);
      expect(fields.map(field => field.textContent)).toEqual(['M', 'M', 'M', 'M']);
      fireEvent.click(tyre(card, NAMES[0]));
      expect(within(screen.getByRole('listbox')).getAllByRole('option').map(option => option.textContent)).toEqual(['SSoft', 'MMedium', 'WWet']);
      fireEvent.keyDown(tyre(card, NAMES[0]), { key: 'Escape' });
      expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('sets only the picked wheel (Symmetric on), counts the compound as one setting changed and saves it', async () => {
      const calls = mockApi({ definition: lists(['Soft', 'Medium', 'Wet']) });
      const card = await renderBuilder();
      await pick(card, NAMES[0], 'Wet');
      expect(shown(card, NAMES[0])).toBe('Front left: Wet');
      for (const name of NAMES.slice(1)) expect(shown(card, name)).toMatch(/: Medium$/);
      await pick(card, NAMES[3], 'Soft');
      expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent(/^1 setting changed$/);
      await saveAsNew();
      const body = sent(calls, 'POST')?.body as { settings: unknown } | undefined;
      expect(body?.settings).toEqual({ 'WM_COMPOUND-W_FL': 2, 'WM_COMPOUND-W_RR': 0 });
    });

    it('is no change to pick the start compound again, and resets a changed row to the start', async () => {
      mockApi({ definition: lists(['Medium', 'Soft']) });
      const card = await renderBuilder();
      await pick(card, NAMES[1], 'Medium');
      expect(within(row(card, 'Compound')).queryByTestId('builder-steps')).toBeNull();
      await pick(card, NAMES[2], 'Soft');
      fireEvent.click(within(row(card, 'Compound')).getByRole('button', { name: /^Was rear left Medium.*Click to go back$/ }));
      expect(shown(card, NAMES[2])).toBe('Rear left: Medium');
    });

    it('keeps the wheels of an axle without a list as read-only indicators in the square', async () => {
      mockApi({ definition: lists(['Soft', 'Medium', 'Wet'], ['FRONT']) });
      const card = await renderBuilder();
      const compound = row(card, 'Compound');
      expect(within(compound).getAllByRole('combobox').map(field => field.getAttribute('aria-label'))).toEqual(NAMES.slice(0, 2));
      expect(within(compound).getAllByTestId('builder-compound-readout').map(readout => readout.textContent)).toEqual(['M', 'M']);
    });
  });

  it('asks no upgrade level and sends none: the game picks the levels per track', async () => {
    const calls = mockApi();
    await renderBuilder();
    expect(definitionPaths(calls).every(path => !path.includes('upgrade='))).toBe(true);
    await saveAsNew();
    expect(sent(calls, 'POST')?.body).not.toHaveProperty('upgrades');
  });

  it('says why a car without a setup definition has no builder', async () => {
    mockApi({ definition: null });
    window.history.replaceState(null, '', `/car/${CAR}/setups/new`);
    render(<SetupBuilderPage carId={CAR} newSetup />);
    expect(await screen.findByText('No setup definition for this car')).toBeInTheDocument();
  });

  it('says so for a setup the car does not have, and for an address without one', async () => {
    mockApi({ saved: [] });
    window.history.replaceState(null, '', `/car/${CAR}/setups/edit?setup=saved%3A9`);
    const { unmount } = render(<SetupBuilderPage carId={CAR} newSetup={false} />);
    expect(await screen.findByText('Setup not found')).toBeInTheDocument();
    unmount();
    window.history.replaceState(null, '', `/car/${CAR}/setups/edit`);
    render(<SetupBuilderPage carId={CAR} newSetup={false} />);
    expect(screen.getByText('No setup to edit')).toBeInTheDocument();
  });
});
