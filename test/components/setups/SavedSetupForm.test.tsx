import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '../../../src/api/apiClient.js';
import { SavedSetupForm } from '../../../src/components/setups/SavedSetupForm.js';
import {
  circuitChoices, draftChanges, drivenDraft, fileDraft, savedDraft, type SavedSetupDraft,
} from '../../../src/components/setups/savedSetupDraft.js';
import { savedSetup, setupUse } from './setupViewFixture.js';

const bahrain = setupUse(201, { layoutKey: 'bahrain_wec', trackVenue: 'Bahrain International Circuit', trackCourse: 'Bahrain WEC',
  track: 'Bahrain International Circuit (WEC)', savedNames: [], fileNames: ['GT3_M4_Balanced_Bahrain'], latestSession: 'qualifying', latestConditions: 'wet' });
const odd = setupUse(9, { layoutKey: 'unknown', trackVenue: 'Mod Raceway', trackCourse: 'Long', track: 'Mod Raceway (Long)' });
const uses = [bahrain, setupUse(7), odd];

function renderForm(initial: SavedSetupDraft, extra: { edit?: boolean; onSubmit?: ReturnType<typeof vi.fn> } = {}) {
  const onSubmit = extra.onSubmit ?? vi.fn(() => Promise.resolve(savedSetup()));
  const onDone = vi.fn(), onCancel = vi.fn();
  render(<SavedSetupForm label="Save the setup" initial={initial} uses={uses} edit={extra.edit} onSubmit={onSubmit as never} onDone={onDone} onCancel={onCancel} />);
  return { onSubmit, onDone, onCancel, form: screen.getByRole('form', { name: 'Save the setup' }) };
}

const pressed = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('button')
  .filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent);

describe('savedSetupDraft', () => {
  it('lists every layout by short name, a driven one with its own venue and course, an unknown track the car drove too', () => {
    const choices = circuitChoices(uses);
    const labels = choices.map(choice => choice.label);
    expect(labels).toEqual(labels.toSorted((a, b) => a.localeCompare(b)));
    expect(choices.find(choice => choice.key === 'bahrain_wec')?.circuit).toEqual({ layoutKey: 'bahrain_wec', trackVenue: 'Bahrain International Circuit', trackCourse: 'Bahrain WEC' });
    expect(choices.find(choice => choice.key === 'bahrain_outer')?.circuit.trackVenue).not.toBe('');
    // Layouts of one facility stay apart.
    expect(choices.filter(choice => choice.key.startsWith('bahrain_')).length).toBeGreaterThan(1);
    expect(choices.find(choice => choice.circuit.layoutKey === 'unknown')).toMatchObject({ title: 'Mod Raceway (Long)', circuit: { trackVenue: 'Mod Raceway', trackCourse: 'Long' } });
  });

  it('prefills a driven setup, a file and a saved setup, and sends only what changed', () => {
    expect(drivenDraft(bahrain)).toEqual({ name: 'GT3_M4_Balanced_Bahrain', note: '', session: 'qualifying', conditions: 'wet',
      circuit: { layoutKey: 'bahrain_wec', trackVenue: 'Bahrain International Circuit', trackCourse: 'Bahrain WEC' } });
    expect(drivenDraft({ ...bahrain, savedNames: ['Kept'] }).name).toBe('Kept');
    expect(drivenDraft(setupUse(7)).name).toBe('');
    expect(fileDraft({ folder: 'Bahrain', name: 'GT3', savedTimestamp: 0, notes: '', carSetupKeys: [] }))
      .toEqual({ name: 'GT3', note: '', circuit: null, session: 'race', conditions: 'dry' });
    const initial = savedDraft(savedSetup());
    expect(draftChanges(initial, { ...initial, name: ' Bahrain race ' })).toEqual({});
    expect(draftChanges(initial, { ...initial, name: 'Quali', conditions: 'wet' })).toEqual({ name: 'Quali', conditions: 'wet' });
  });
});

describe('SavedSetupForm', () => {
  it("opens on a driven setup's own facts, the name focused", () => {
    renderForm(drivenDraft(bahrain));
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveFocus();
    expect(name).toHaveValue('GT3_M4_Balanced_Bahrain');
    expect(name).toHaveAttribute('maxLength', '80');
    expect(screen.getByRole('combobox', { name: 'Circuit' })).toHaveTextContent('Bahrain');
    expect(pressed('Session')).toEqual(['Qualifying']);
    expect(pressed('Conditions')).toEqual(['Wet']);
    expect(screen.getByRole('textbox', { name: /Note/ })).toHaveAttribute('maxLength', '2000');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('keeps Save off for a file until a circuit is picked, and without a name', () => {
    const { onSubmit } = renderForm(fileDraft({ folder: 'Bahrain', name: 'GT3', savedTimestamp: 0, notes: '', carSetupKeys: [] }));
    expect(pressed('Session')).toEqual(['Race']);
    expect(pressed('Conditions')).toEqual(['Dry']);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('title', 'Pick the circuit first');
    fireEvent.click(screen.getByRole('combobox', { name: 'Circuit' }));
    fireEvent.click(screen.getByRole('option', { name: /^Sebring School$/ }));
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: '  ' } });
    expect(save).toBeDisabled();
    fireEvent.submit(screen.getByRole('form'));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows a server error as an alert and stays filled; Escape cancels', async () => {
    const onSubmit = vi.fn(() => Promise.reject(new ApiError('A saved setup named "Bahrain race" already exists for this car on Bahrain.', 409)));
    const { onDone, onCancel } = renderForm(drivenDraft(bahrain), { onSubmit });
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Bahrain race' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'Saving' })).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('already exists for this car on Bahrain.');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Bahrain race');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('aria-invalid', 'true');
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('edits: Save waits for a change and passes only the changed fields', async () => {
    const { onSubmit, onDone } = renderForm(savedDraft(savedSetup()), { edit: true });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /Note/ })).toHaveValue('Softer rear\nfor the long run');
    fireEvent.click(within(screen.getByRole('group', { name: 'Session' })).getByRole('button', { name: 'Qualifying' }));
    fireEvent.click(save);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][1]).toEqual({ session: 'qualifying' });
  });
});
