import { describe, expect, it } from 'vitest';
import type { SetupDefinitionSetting } from '../../../shared/types/cars/setupDefinition.js';
import {
  builderChange, builderCompound, builderRevertSettings, builderDirty, builderLabel, builderSettings, changedSettingCount, compoundChoices, editableSettings, isBuilderEditable,
  matchCompound, outOfRangeKeys, partnerKey, rebaseBuilder, resetBuilderKeys, setBuilderPosition, setBuilderSymmetric, startBuilder, setBuilderCompound,
  stepBuilderPosition, type BuilderStart,
} from '../../../shared/domain/setups/setupBuilder.js';

/** A synthetic setting whose labels read "<key> <position>". */
const setting = (key: string, count: number, defaultPosition: number | null = 0): SetupDefinitionSetting => ({
  key, count, defaultPosition, labels: Array.from({ length: count }, (_, i) => `${key} ${i}`), sources: Array.from({ length: count }, () => 'package' as const),
});

const DEFINITION = { settings: [
  setting('VM_REAR_WING', 10, 5), setting('VM_BRAKE_BALANCE', 40, 20), setting('VM_FUEL_LEVEL', 100), setting('VM_FRONT_WING', 1),
  setting('VM_FRONT_3RD_SPRING', 5, 2), setting('VM_GEAR_6', 3),
  ...['FL', 'FR', 'RL', 'RR'].map(wheel => setting(`WM_CAMBER-W_${wheel}`, 20, 10)),
] };

const START: BuilderStart = {
  symmetric: true,
  values: new Map([
    ['VM_REAR_WING', { position: 3, label: '3.3 deg' }], ['VM_BRAKE_BALANCE', { position: 22, label: '51.5:48.5' }],
    ['VM_FUEL_LEVEL', { position: 50, label: '0.51' }], ['VM_GEAR_6', { position: 9, label: 'Long' }],
    ['WM_CAMBER-W_FL', { position: 4, label: '-2.0' }], ['WM_CAMBER-W_FR', { position: 4, label: '-2.0' }],
    ['WM_CAMBER-W_RL', { position: 6, label: '-1.8' }], ['WM_CAMBER-W_RR', { position: 7, label: '-1.7' }],
  ]),
};

describe('setup builder', () => {
  it('edits settings of more than one position, the fuel included, never an axle compound nor the planned stops and their fuel', () => {
    expect([...editableSettings(DEFINITION).keys()]).toEqual(['VM_REAR_WING', 'VM_BRAKE_BALANCE', 'VM_FUEL_LEVEL', 'VM_FRONT_3RD_SPRING', 'VM_GEAR_6',
      'WM_CAMBER-W_FL', 'WM_CAMBER-W_FR', 'WM_CAMBER-W_RL', 'WM_CAMBER-W_RR']);
    for (const key of ['VM_FUEL_LEVEL', 'VM_FUEL_CAPACITY', 'VM_VIRTUAL_ENERGY']) expect(isBuilderEditable({ key, count: 120 })).toBe(true);
    // Not in the game's garage (driver, 2026-12-02).
    for (const key of ['VM_NUM_PITSTOPS', 'VM_PITSTOP_1', 'VM_PITSTOP_2', 'VM_PITSTOP_3']) expect(isBuilderEditable({ key, count: 120 })).toBe(false);
    expect(isBuilderEditable({ key: 'VM_FUEL_CAPACITY', count: 1 })).toBe(false);
    expect(isBuilderEditable({ key: 'VM_FRONT_TIRE_COMPOUND', count: 3 })).toBe(false);
  });

  it('steps the fuel like any setting: a per-run value, saved, never counted as a setup change', () => {
    const state = stepBuilderPosition(startBuilder(DEFINITION, START), DEFINITION, 'VM_FUEL_LEVEL', -10);
    expect(builderChange(DEFINITION.settings[2], START, state)).toMatchObject({ steps: -10, changed: true, now: { position: 40, label: 'VM_FUEL_LEVEL 40' } });
    const settings = builderSettings(DEFINITION, START, state);
    expect(settings).toEqual({ VM_FUEL_LEVEL: 40, VM_GEAR_6: 2 });
    expect(changedSettingCount(settings)).toBe(1);
    expect(builderSettings(DEFINITION, START, resetBuilderKeys(state, DEFINITION, START, ['VM_FUEL_LEVEL']))).toEqual({ VM_GEAR_6: 2 });
  });

  it("opens on the start's positions (inside the range), a setting the start lacks at the car's default, marked", () => {
    const state = startBuilder(DEFINITION, START);
    expect(state.positions).toMatchObject({ VM_REAR_WING: 3, VM_GEAR_6: 2, VM_FRONT_3RD_SPRING: 2 });
    expect(state.symmetric).toBe(true);
    const spring = builderChange(DEFINITION.settings[4], START, state);
    expect(spring).toEqual({ start: null, now: { position: 2, label: 'VM_FRONT_3RD_SPRING 2' }, steps: null, changed: false, fromDefault: true });
    // Touched, it is the driver's value: unmarked and saved, even back at the default.
    const touched = stepBuilderPosition(stepBuilderPosition(state, DEFINITION, 'VM_FRONT_3RD_SPRING', 1), DEFINITION, 'VM_FRONT_3RD_SPRING', -1);
    expect(builderChange(DEFINITION.settings[4], START, touched)).toMatchObject({ changed: true, fromDefault: false });
    expect(builderSettings(DEFINITION, START, touched)).toEqual({ VM_FRONT_3RD_SPRING: 2, VM_GEAR_6: 2 });
  });

  it('clamps a value to its range, counts steps from the start and reads the start label at the start position', () => {
    let state = startBuilder(DEFINITION, START);
    state = setBuilderPosition(state, DEFINITION, 'VM_REAR_WING', 40);
    expect(state.positions.VM_REAR_WING).toBe(9);
    expect(builderChange(DEFINITION.settings[0], START, state)).toMatchObject({ steps: 6, changed: true, now: { label: 'VM_REAR_WING 9' } });
    state = setBuilderPosition(state, DEFINITION, 'VM_REAR_WING', 3);
    expect(builderChange(DEFINITION.settings[0], START, state)).toMatchObject({ steps: 0, changed: false, now: { label: '3.3 deg' } });
    expect(builderLabel(DEFINITION.settings[0], START, 4)).toBe('VM_REAR_WING 4');
    expect(setBuilderPosition(state, DEFINITION, 'VM_FRONT_WING', 0)).toBe(state);
    expect(outOfRangeKeys(DEFINITION, state)).toEqual([]);
    expect(outOfRangeKeys(DEFINITION, { ...state, positions: { ...state.positions, VM_REAR_WING: 10 } })).toEqual(['VM_REAR_WING']);
  });

  it('links left and right while Symmetric is on; on again, the left side is taken for both', () => {
    let state = startBuilder(DEFINITION, START);
    expect(partnerKey('WM_CAMBER-W_RR')).toBe('WM_CAMBER-W_RL');
    expect(partnerKey('VM_REAR_WING')).toBeNull();
    state = stepBuilderPosition(state, DEFINITION, 'WM_CAMBER-W_FL', 2);
    expect([state.positions['WM_CAMBER-W_FL'], state.positions['WM_CAMBER-W_FR']]).toEqual([6, 6]);
    state = setBuilderSymmetric(state, DEFINITION, false);
    state = stepBuilderPosition(state, DEFINITION, 'WM_CAMBER-W_FR', 1);
    expect([state.positions['WM_CAMBER-W_FL'], state.positions['WM_CAMBER-W_FR']]).toEqual([6, 7]);
    state = setBuilderSymmetric(state, DEFINITION, true);
    expect([state.positions['WM_CAMBER-W_FR'], state.positions['WM_CAMBER-W_RR']]).toEqual([6, 6]);
    expect(builderSettings(DEFINITION, START, state)).toMatchObject({ 'WM_CAMBER-W_FL': 6, 'WM_CAMBER-W_FR': 6, 'WM_CAMBER-W_RR': 6 });
  });

  it('counts changed settings by row without the per-run ones, and resets rows or everything', () => {
    let state = startBuilder(DEFINITION, START);
    expect(builderDirty(builderSettings(DEFINITION, START, state), state, START)).toBe(true);
    state = setBuilderPosition(state, DEFINITION, 'VM_GEAR_6', 2);
    state = stepBuilderPosition(state, DEFINITION, 'WM_CAMBER-W_FL', 1);
    state = stepBuilderPosition(state, DEFINITION, 'VM_FUEL_LEVEL', -2);
    const settings = builderSettings(DEFINITION, START, state);
    expect(changedSettingCount(settings)).toBe(2);
    // Brake balance is the setup: it counts.
    expect(changedSettingCount(builderSettings(DEFINITION, START, stepBuilderPosition(state, DEFINITION, 'VM_BRAKE_BALANCE', -2)))).toBe(3);
    const reset = resetBuilderKeys(state, DEFINITION, START, ['WM_CAMBER-W_FL', 'WM_CAMBER-W_FR', 'VM_FUEL_LEVEL']);
    expect(builderSettings(DEFINITION, START, reset)).toEqual({ VM_GEAR_6: 2 });
    expect(reset.touched).toEqual(['VM_GEAR_6']);
    expect(builderDirty({}, startBuilder(DEFINITION, START), START)).toBe(false);
    expect(builderDirty({}, setBuilderSymmetric(startBuilder(DEFINITION, START), DEFINITION, false), START)).toBe(true);
  });
});

/** Invented compound lists: the front axle has a list from the package, the rear none yet (no labels, positions only). */
const COMPOUNDS: { settings: SetupDefinitionSetting[] } = { settings: [
  { key: 'VM_FRONT_TIRE_COMPOUND', count: 3, defaultPosition: 0, labels: ['Soft', 'Medium', 'Wet'], sources: ['package', 'package', 'package'] },
  { key: 'VM_REAR_TIRE_COMPOUND', count: 2, defaultPosition: 0, labels: ['1 of 2', '2 of 2'], sources: ['position', 'position'] },
] };

const TYRES: BuilderStart = { symmetric: true, values: new Map([
  // A wheel's position indexes its tyre set, never the list: matched by label, wear left out.
  ['WM_COMPOUND-W_FL', { position: 6, label: '98% Medium' }], ['WM_COMPOUND-W_FR', { position: 3, label: 'Medium' }],
  ['WM_COMPOUND-W_RL', { position: 1, label: 'Medium' }], ['WM_COMPOUND-W_RR', { position: 1, label: 'Medium' }],
]) };

describe('setup builder tyre compounds', () => {
  it('picks from the axle list only where the package names every compound, never stepping the axle setting itself', () => {
    expect(compoundChoices(COMPOUNDS, 'FR')).toEqual(['Soft', 'Medium', 'Wet']);
    expect(compoundChoices(COMPOUNDS, 'RL')).toBeNull();
    expect(compoundChoices({ settings: [] }, 'FL')).toBeNull();
    expect(editableSettings(COMPOUNDS).size).toBe(0);
    expect(matchCompound(['Soft', 'Medium'], '98% MEDIUM')).toBe(1);
    expect(matchCompound(['Soft', 'Medium'], 'Hard')).toBeNull();
    const state = startBuilder(COMPOUNDS, TYRES);
    expect(builderCompound(COMPOUNDS, TYRES, state, 'FL')).toEqual({ start: '98% Medium', now: '98% Medium', choice: 1, editable: true, changed: false });
    expect(builderCompound(COMPOUNDS, TYRES, state, 'RL')).toMatchObject({ editable: false, choice: null });
    expect(setBuilderCompound(state, COMPOUNDS, 'RL', 1)).toBe(state);
    // A choice outside the list (or not a whole number) changes nothing.
    for (const choice of [-1, 3, 1.5, Number.NaN]) expect(setBuilderCompound(state, COMPOUNDS, 'FL', choice)).toBe(state);
  });

  it('steps a wheel round its list on its own whatever Symmetric says, and saves only the changed wheels', () => {
    let state = setBuilderCompound(startBuilder(COMPOUNDS, TYRES), COMPOUNDS, 'FL', 2);
    expect(state.symmetric).toBe(true);
    expect(builderCompound(COMPOUNDS, TYRES, state, 'FL')).toMatchObject({ now: 'Wet', changed: true });
    expect(builderCompound(COMPOUNDS, TYRES, state, 'FR')).toMatchObject({ now: 'Medium', changed: false });
    expect(state.touched).toEqual(['WM_COMPOUND-W_FL']);
    state = setBuilderCompound(state, COMPOUNDS, 'FL', 0);
    expect(builderCompound(COMPOUNDS, TYRES, state, 'FL')).toMatchObject({ now: 'Soft', choice: 0 });
    state = setBuilderCompound(state, COMPOUNDS, 'FR', 2);
    expect(builderSettings(COMPOUNDS, TYRES, state)).toEqual({ 'WM_COMPOUND-W_FL': 0, 'WM_COMPOUND-W_FR': 2 });
    // The compound is the setup: one setting changed, whatever the wheels.
    expect(changedSettingCount(builderSettings(COMPOUNDS, TYRES, state))).toBe(1);
    // Back to the start's compound: not a change, whatever its wear.
    expect(builderSettings(COMPOUNDS, TYRES, setBuilderCompound(state, COMPOUNDS, 'FL', 1))).toEqual({ 'WM_COMPOUND-W_FR': 2 });
    // Turning Symmetric off and on leaves differing compounds as they are, and reports no compound key.
    state = setBuilderSymmetric(state, COMPOUNDS, false);
    const before = state.touched;
    state = setBuilderSymmetric(state, COMPOUNDS, true);
    expect(builderCompound(COMPOUNDS, TYRES, state, 'FL')).toMatchObject({ now: 'Soft' });
    expect(builderCompound(COMPOUNDS, TYRES, state, 'FR')).toMatchObject({ now: 'Wet' });
    expect(state.touched).toEqual(before);
    const reset = resetBuilderKeys(state, COMPOUNDS, TYRES, ['WM_COMPOUND-W_FL', 'WM_COMPOUND-W_FR']);
    expect(builderSettings(COMPOUNDS, TYRES, reset)).toEqual({});
    expect(builderCompound(COMPOUNDS, TYRES, reset, 'FL').now).toBe('98% Medium');
  });

  it('keeps a start label no choice names until the driver picks one', () => {
    const start: BuilderStart = { symmetric: false, values: new Map([['WM_COMPOUND-W_FL', { position: 0, label: 'Hard' }]]) };
    const state = startBuilder(COMPOUNDS, start);
    expect(builderCompound(COMPOUNDS, start, state, 'FL')).toMatchObject({ now: 'Hard', choice: null, changed: false });
    expect(builderCompound(COMPOUNDS, start, setBuilderCompound(state, COMPOUNDS, 'FL', 2), 'FL')).toMatchObject({ now: 'Wet', changed: true });
    expect(builderCompound(COMPOUNDS, start, setBuilderCompound(state, COMPOUNDS, 'FL', 0), 'FL')).toMatchObject({ now: 'Soft' });
  });
});

describe('setup builder on another upgrade level', () => {
  // Invented: the level narrows the wing to 4 positions and swaps the front compound list (a hypercar's track level).
  const narrow = { settings: [setting('VM_REAR_WING', 4, 1), setting('VM_BRAKE_BALANCE', 40, 20),
    { ...COMPOUNDS.settings[0], labels: ['Wet', 'Medium', 'Hard'] }] };
  const wide = { settings: [...DEFINITION.settings, ...COMPOUNDS.settings] };
  const start: BuilderStart = { symmetric: true, values: new Map([...START.values, ...TYRES.values]) };

  it('keeps a set value inside the new range (clamped), sends an untouched one back to the start, and drops what the level cannot step', () => {
    let state = setBuilderPosition(startBuilder(wide, start), wide, 'VM_BRAKE_BALANCE', 30);
    state = setBuilderPosition(state, wide, 'VM_REAR_WING', 8);
    const rebased = rebaseBuilder(state, wide, narrow, start);
    expect(rebased.positions).toMatchObject({ VM_REAR_WING: 3, VM_BRAKE_BALANCE: 30 });
    expect(rebased.positions).not.toHaveProperty('WM_CAMBER-W_FL');
    expect(rebased.touched).toEqual(['VM_BRAKE_BALANCE', 'VM_REAR_WING']);
    // Untouched: the start's 3 clamped into 4 positions (a change), then its own 3 again on the wide level.
    const untouched = rebaseBuilder(startBuilder(wide, start), wide, narrow, start);
    expect(builderChange(narrow.settings[0], start, untouched)).toMatchObject({ now: { position: 3 }, steps: 0, changed: false });
    expect(rebaseBuilder(untouched, narrow, wide, start).positions.VM_REAR_WING).toBe(3);
  });

  it('keeps a compound pick the new list names (at its new place), drops one it lacks, and a start compound it lacks reads as it is', () => {
    const wet = rebaseBuilder(setBuilderCompound(startBuilder(wide, start), wide, 'FL', 2), wide, narrow, start);
    expect(builderCompound(narrow, start, wet, 'FL')).toMatchObject({ now: 'Wet', choice: 0, changed: true });
    const soft = setBuilderCompound(startBuilder(wide, start), wide, 'FL', 0);
    expect(builderCompound(wide, start, soft, 'FL').now).toBe('Soft');
    const dropped = rebaseBuilder(soft, wide, narrow, start);
    expect(dropped.positions).not.toHaveProperty('WM_COMPOUND-W_FL');
    expect(dropped.touched).not.toContain('WM_COMPOUND-W_FL');
    expect(builderCompound(narrow, start, dropped, 'FL')).toMatchObject({ now: '98% Medium', choice: 1, changed: false });
    const hard: BuilderStart = { symmetric: true, values: new Map([['WM_COMPOUND-W_FL', { position: 0, label: 'Soft' }]]) };
    expect(builderCompound(narrow, hard, rebaseBuilder(startBuilder(wide, hard), wide, narrow, hard), 'FL')).toMatchObject({ now: 'Soft', choice: null, changed: false });
  });
});

describe('setup builder revert', () => {
  it("writes the saved keys back at the start's positions, a compound at the start's choice, leaving out what the start lacks", () => {
    const definition = { settings: [
      { key: 'VM_REAR_WING', count: 30, defaultPosition: 0, labels: [], sources: [] },
      { key: 'VM_REAR_TIRE_COMPOUND', count: 2, defaultPosition: 0, labels: ['Soft', 'Medium'], sources: ['package' as const, 'package' as const] },
    ] };
    const start = { symmetric: true, values: new Map([['VM_REAR_WING', { position: 12, label: 'W12' }], ['WM_COMPOUND-W_RL', { position: 3, label: '98% Medium' }]]) };
    expect(builderRevertSettings(definition, start, { VM_REAR_WING: 20, 'WM_COMPOUND-W_RL': 0, VM_FRONT_WING: 4 }))
      .toEqual({ VM_REAR_WING: 12, 'WM_COMPOUND-W_RL': 1 });
  });
});
