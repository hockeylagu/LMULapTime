import { describe, expect, it } from 'vitest';
import type { CarSetupDefinition } from '../../../../shared/types/cars/setupDefinition.js';
import { applyBuiltSettings, moveCompoundPicks } from '../../../../server/core/setups/definitionQueries.js';
import type { SetupLines } from '../../../../server/setups/svmReader.js';

const DEFINITION: CarSetupDefinition = {
  carId: 'gt3-bmw-m4-lmgt3', source: { car: 'Car', physics: 'Car.hdv', upgrades: null }, otherVehicleIds: 0, unmapped: [],
  settings: [
    { key: 'VM_REAR_WING', count: 3, defaultPosition: 0, labels: ['1 deg', '2 deg', '3 deg'], sources: ['package', 'package', 'package'] },
    { key: 'VM_FRONT_3RD_SPRING', count: 2, defaultPosition: 0, labels: ['Soft', 'Hard'], sources: ['package', 'package'] },
    { key: 'VM_FUEL_LEVEL', count: 4, defaultPosition: 0, labels: ['5.0L', '6.0L', '7.0L', '8.0L'], sources: ['derived', 'derived', 'derived', 'derived'] },
  ],
};

const LINES: SetupLines = { symmetric: true, settings: new Map([
  ['VM_REAR_WING', { index: 1, label: '2.0 deg' }], ['VM_FRONT_3RD_SPRING', { index: 0, label: 'N/A' }], ['VM_FUEL_LEVEL', { index: 3, label: '8.0L (3.8 laps)' }],
]) };

const axle = (key: string, labels: string[]) => ({ key, count: labels.length, defaultPosition: 0, labels, sources: labels.map(() => 'package' as const) });
/** Invented front and rear compound lists, every position labelled. */
const lists = (labels: string[]): CarSetupDefinition => ({ ...DEFINITION, settings: [axle('VM_FRONT_TIRE_COMPOUND', labels), axle('VM_REAR_TIRE_COMPOUND', labels)] });

describe('built setup values', () => {
  it("applies positions over a setup's lines: the source's label kept at its own position, the definition's elsewhere", () => {
    const same = applyBuiltSettings(LINES, { VM_REAR_WING: 1 }, DEFINITION);
    expect('lines' in same && same.lines.settings.get('VM_REAR_WING')).toEqual({ index: 1, label: '2.0 deg' });
    const built = applyBuiltSettings(LINES, { VM_REAR_WING: 2, VM_FRONT_3RD_SPRING: 0 }, DEFINITION, false);
    if (!('lines' in built)) throw new Error(built.error);
    // An "N/A" line takes the definition's label even at its own index; the others stay as they are.
    expect(Object.fromEntries(built.lines.settings)).toEqual({ VM_REAR_WING: { index: 2, label: '3 deg' }, VM_FRONT_3RD_SPRING: { index: 0, label: 'Soft' },
      VM_FUEL_LEVEL: { index: 3, label: '8.0L (3.8 laps)' } });
    expect(built.lines.symmetric).toBe(false);
    expect(LINES.settings.get('VM_REAR_WING')?.index).toBe(1);
  });

  it("applies the load like any setting: the fuel at another position takes the definition's label", () => {
    const built = applyBuiltSettings(LINES, { VM_FUEL_LEVEL: 1 }, DEFINITION);
    expect('lines' in built && built.lines.settings.get('VM_FUEL_LEVEL')).toEqual({ index: 1, label: '6.0L' });
    const kept = applyBuiltSettings(LINES, { VM_FUEL_LEVEL: 3 }, DEFINITION);
    expect('lines' in kept && kept.lines.settings.get('VM_FUEL_LEVEL')).toEqual({ index: 3, label: '8.0L (3.8 laps)' });
  });

  it('refuses a key the builder cannot change and a position outside its range, with a plain message', () => {
    expect(applyBuiltSettings(LINES, { VM_FRONT_WING: 0 }, DEFINITION)).toEqual({ error: '"VM_FRONT_WING" is not a setting the setup builder can change on this car.' });
    expect(applyBuiltSettings(LINES, { VM_REAR_WING: 3 }, DEFINITION)).toEqual({ error: '"VM_REAR_WING" must be a position from 0 to 2.' });
    expect(applyBuiltSettings(LINES, { VM_REAR_WING: -1 }, DEFINITION)).toHaveProperty('error');
  });

  it("writes a picked wheel's compound as its axle list's label, and the axle line once both wheels name one choice", () => {
    // Invented lists: the front axle's from the package, the rear's positions only (no list for the car yet).
    const definition: CarSetupDefinition = { ...DEFINITION, settings: [
      { key: 'VM_FRONT_TIRE_COMPOUND', count: 3, defaultPosition: 1, labels: ['Soft', 'Medium', 'Wet'], sources: ['package', 'package', 'package'] },
      { key: 'VM_REAR_TIRE_COMPOUND', count: 2, defaultPosition: 0, labels: ['1 of 2', '2 of 2'], sources: ['position', 'position'] },
    ] };
    const tyres: SetupLines = { symmetric: true, settings: new Map([
      ['VM_FRONT_TIRE_COMPOUND', { index: 0, label: 'Medium' }], ['VM_REAR_TIRE_COMPOUND', { index: 0, label: 'Medium' }],
      ['WM_COMPOUND-W_FL', { index: 6, label: '98% Medium' }], ['WM_COMPOUND-W_FR', { index: 3, label: 'Medium' }],
      ['WM_COMPOUND-W_RL', { index: 1, label: 'Medium' }],
    ]) };
    const one = applyBuiltSettings(tyres, { 'WM_COMPOUND-W_FL': 0 }, definition);
    if (!('lines' in one)) throw new Error(one.error);
    // The wheels differ: the axle line is kept.
    expect(one.lines.settings.get('WM_COMPOUND-W_FL')).toEqual({ index: 0, label: 'Soft' });
    expect(one.lines.settings.get('WM_COMPOUND-W_FR')).toEqual({ index: 3, label: 'Medium' });
    expect(one.lines.settings.get('VM_FRONT_TIRE_COMPOUND')).toEqual({ index: 0, label: 'Medium' });
    const both = applyBuiltSettings(tyres, { 'WM_COMPOUND-W_FL': 2, 'WM_COMPOUND-W_FR': 2 }, definition);
    expect('lines' in both && both.lines.settings.get('VM_FRONT_TIRE_COMPOUND')).toEqual({ index: 2, label: 'Wet' });
    expect('lines' in both && both.lines.settings.get('VM_REAR_TIRE_COMPOUND')).toEqual({ index: 0, label: 'Medium' });
    // Only a choice of the axle's package list: none on the rear, none past the list's end, never the axle line itself.
    expect(applyBuiltSettings(tyres, { 'WM_COMPOUND-W_RL': 0 }, definition)).toEqual({ error: '"WM_COMPOUND-W_RL": the car\'s setup definition has no tyre compound list.' });
    expect(applyBuiltSettings(tyres, { 'WM_COMPOUND-W_FR': 3 }, definition)).toEqual({ error: '"WM_COMPOUND-W_FR" must be a compound from 0 to 2.' });
    expect(applyBuiltSettings(tyres, { VM_FRONT_TIRE_COMPOUND: 1 }, definition)).toHaveProperty('error');
  });

  it("moves compound picks built on one layout's lists to another's by name, refusing one the circuit lacks", () => {
    const base = lists(['Soft', 'Medium', 'Hard', 'Wet']);
    const track = lists(['Medium', 'Hard', 'Wet']);
    expect(moveCompoundPicks({ 'WM_COMPOUND-W_FL': 2, 'WM_COMPOUND-W_RR': 3, VM_REAR_WING: 2 }, base, track, 'Spa'))
      .toEqual({ settings: { 'WM_COMPOUND-W_FL': 1, 'WM_COMPOUND-W_RR': 2, VM_REAR_WING: 2 } });
    expect(moveCompoundPicks({ 'WM_COMPOUND-W_RL': 0 }, base, track, 'Spa'))
      .toEqual({ error: 'Soft (rear left tyre) is not a compound of this car at Spa: there its rear compounds are Medium, Hard, Wet.' });
    expect(moveCompoundPicks({ 'WM_COMPOUND-W_FL': 4 }, base, track, 'Spa')).toEqual({ error: '"WM_COMPOUND-W_FL" must be a compound from 0 to 3.' });
  });
});
