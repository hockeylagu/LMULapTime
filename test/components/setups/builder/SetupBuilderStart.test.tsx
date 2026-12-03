import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CarSetupDefinition } from '../../../../shared/types/cars/setupDefinition.js';
import { currentUrl } from '../../../helpers/location.js';
import { DEFINITION, footer, mockApi, renderBuilder, row, sent, setting } from './builderApi.js';

// Invented track setups.
const SPA_DEFINITION: CarSetupDefinition = { ...DEFINITION, trackDefaults: {
  game: { setup: 'Spa', positions: { VM_REAR_WING: 15 } },
  coachDave: { setup: 'CDA Spa', positions: { VM_REAR_WING: 20, VM_FRONT_3RD_SPRING: 4 } },
} };
const BAHRAIN_DEFINITION: CarSetupDefinition = { ...DEFINITION, trackDefaults: { game: { setup: 'Bahrain', positions: { VM_REAR_WING: 5 } }, coachDave: null } };

const identity = (card: HTMLElement) => within(card).getByTestId('builder-identity');
const startGroup = (card: HTMLElement) => within(identity(card)).getByRole('group', { name: 'Start from' });
const startButton = (card: HTMLElement, name: string) => within(startGroup(card)).getByRole('button', { name });
const pressed = (card: HTMLElement) => within(startGroup(card)).getAllByRole('button').filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent);
const value = (card: HTMLElement, name: string) => within(row(card, name)).getAllByRole('spinbutton')[0].getAttribute('aria-valuetext');

describe('SetupBuilderPage, a new setup from the track', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("starts from the game's track setup; Coach Dave moves the untouched values only; Reset returns to the start; saves over the defaults", async () => {
    const calls = mockApi({ onLayout: { spa_gp: SPA_DEFINITION } });
    const card = await renderBuilder(null);
    expect(pressed(card)).toEqual(['Game']);
    expect(within(card).getByTestId('builder-based-on')).toHaveTextContent("based on the game's Spa setup");
    expect(within(card).getByTestId('builder-based-on')).toHaveAttribute('title', 'Setup file Spa');
    expect(value(card, 'Rear wing')).toBe('W15');
    expect(within(footer()).getByTestId('builder-change-count')).toHaveTextContent('No setting changed');
    fireEvent.click(startButton(card, 'Coach Dave'));
    expect(pressed(card)).toEqual(['Coach Dave']);
    expect([value(card, 'Rear wing'), value(card, 'Front third spring')]).toEqual(['W20', 'S4']);
    fireEvent.keyDown(within(row(card, 'Rear wing')).getByRole('spinbutton'), { key: 'ArrowUp' });
    fireEvent.click(startButton(card, 'Game'));
    // The wing the driver set stays; the spring the game's setup does not set is at the car's default.
    expect([value(card, 'Rear wing'), value(card, 'Front third spring')]).toEqual(['W21', 'S2']);
    fireEvent.click(within(footer()).getByRole('button', { name: /Reset/ }));
    expect(value(card, 'Rear wing')).toBe('W15');
    fireEvent.change(within(identity(card)).getByRole('textbox', { name: 'Name' }), { target: { value: 'Spa base' } });
    fireEvent.click(within(footer()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(currentUrl()).toMatch(/setups\?a=saved%3A12$/));
    // The server builds a new setup on the car's defaults: every value off them is sent.
    expect(sent(calls, 'POST')?.body).toMatchObject({ source: { defaults: true }, settings: { VM_REAR_WING: 15 } });
  });

  it("on another track moves the untouched values to its setup, falling back to the game's when the pick is missing there", async () => {
    mockApi({ onLayout: { spa_gp: SPA_DEFINITION, bahrain_wec: BAHRAIN_DEFINITION } });
    const card = await renderBuilder(null);
    fireEvent.click(startButton(card, 'Coach Dave'));
    fireEvent.keyDown(within(row(card, 'Camber')).getByRole('spinbutton', { name: 'Camber, front' }), { key: 'End' });
    fireEvent.click(within(identity(card)).getByRole('combobox', { name: 'Track' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Bahrain' }));
    await waitFor(() => expect(value(card, 'Rear wing')).toBe('W5'));
    expect(value(card, 'Front third spring')).toBe('S2');
    expect(within(row(card, 'Camber')).getByRole('spinbutton', { name: 'Camber, front' })).toHaveAttribute('aria-valuenow', '40');
    expect(pressed(card)).toEqual(['Game']);
    expect(startButton(card, 'Coach Dave')).toBeDisabled();
    expect(startButton(card, 'Coach Dave')).toHaveAttribute('title', 'No Coach Dave setup for this car at Bahrain');
    expect(within(identity(card)).getByTestId('builder-start-note')).toHaveTextContent("No Coach Dave setup for this car at Bahrain: started from the game's setup.");
  });

  it('starts from the defaults on a track with no setup of its own, the other starts disabled', async () => {
    mockApi();
    const card = await renderBuilder(null);
    expect(pressed(card)).toEqual(['Defaults']);
    expect(startButton(card, 'Game')).toBeDisabled();
    expect(startButton(card, 'Coach Dave')).toHaveAttribute('title', 'No Coach Dave setup for this car at Spa');
    expect(within(identity(card)).queryByTestId('builder-start-note')).toBeNull();
  });

  it("saves the start's tyre compound where the driver picked none", async () => {
    const compounds = ['FRONT', 'REAR'].map(axle => ({ ...setting(`VM_${axle}_TIRE_COMPOUND`, 3, 'X'), labels: ['Soft', 'Medium', 'Wet'] }));
    const calls = mockApi({ onLayout: { spa_gp: { ...SPA_DEFINITION, settings: [...DEFINITION.settings, ...compounds],
      trackDefaults: { game: { setup: 'Spa', positions: { VM_FRONT_TIRE_COMPOUND: 1 } }, coachDave: null } } } });
    const card = await renderBuilder(null);
    fireEvent.change(within(identity(card)).getByRole('textbox', { name: 'Name' }), { target: { value: 'Spa base' } });
    fireEvent.click(within(footer()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent(calls, 'POST')).toBeDefined());
    expect(sent(calls, 'POST')?.body).toMatchObject({ settings: { 'WM_COMPOUND-W_FL': 1, 'WM_COMPOUND-W_FR': 1 } });
  });

  it("offers no start for a setup that is not new", async () => {
    mockApi({ onLayout: { spa_gp: SPA_DEFINITION } });
    const card = await renderBuilder();
    expect(within(identity(card)).queryByRole('group', { name: 'Start from' })).toBeNull();
  });
});
