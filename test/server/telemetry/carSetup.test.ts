import { describe, expect, it } from 'vitest';
import { decodeCarSetup } from '../../../server/telemetry/carSetup.js';
import { carSetupJson, FIXED_WING } from '../../helpers/carSetupFixture.js';

/** A per-wheel setting's four keys. */
const wheels = (name: string) => ['FL', 'FR', 'RL', 'RR'].map(wheel => `${name}-W_${wheel}`);

describe('decodeCarSetup', () => {
  it('keeps the settings the car has, with trimmed labels, their range and the game caption', () => {
    const setup = decodeCarSetup(carSetupJson())!.setup;
    expect(setup.symmetric).toBe(true);
    expect(setup.settings.map(setting => setting.key)).toEqual([
      'VM_FRONT_WING', 'VM_FUEL_LEVEL', 'VM_HANDFRONTBRAKE_PRESSURE', 'VM_REAR_WING',
      'WM_CAMBER-W_FL', 'WM_CAMBER-W_FR', 'WM_CAMBER-W_RL', 'WM_CAMBER-W_RR',
      'WM_COMPOUND-W_FL', 'WM_COMPOUND-W_FR', 'WM_COMPOUND-W_RL', 'WM_COMPOUND-W_RR',
    ]);
    const byKey = new Map(setup.settings.map(setting => [setting.key, setting]));
    expect(byKey.get('VM_REAR_WING')).toEqual({ key: 'VM_REAR_WING', position: 23, firstPosition: 0, lastPosition: 29, label: '8.8 deg', caption: null });
    expect(byKey.get('VM_FRONT_WING')).toMatchObject({ firstPosition: 0, lastPosition: 0, label: 'Standard', caption: 'SPLITTER' });
    expect(byKey.get('VM_HANDFRONTBRAKE_PRESSURE')?.caption).toBeNull();
  });

  it('leaves out "N/A" settings at any number of positions and those marked unavailable', () => {
    const keys = decodeCarSetup(carSetupJson())!.setup.settings.map(setting => setting.key);
    expect(keys).not.toContain('VM_GEAR_8');
    expect(keys).not.toContain('VM_PITSTOP_2');
    expect(keys).not.toContain('VM_VIRTUAL_ENERGY');
  });

  it('reads a range that does not start at the first position', () => {
    const setup = decodeCarSetup(carSetupJson({ VM_REAR_WING: { value: 10, minValue: 10, maxValue: 30, stringValue: '4.8 deg' } }))!.setup;
    expect(setup.settings.find(setting => setting.key === 'VM_REAR_WING')).toMatchObject({ position: 10, firstPosition: 10, lastPosition: 29 });
  });

  it('reads one top speed per forward gear from index 1 of the gear graph', () => {
    expect(decodeCarSetup(carSetupJson())!.setup.gears).toEqual([{ gear: 1, topSpeedKph: 111.07 }, { gear: 2, topSpeedKph: 141.7 }]);
  });

  it('calls the setup fixed when a setting the car has is not free', () => {
    expect(decodeCarSetup(carSetupJson())!.fixedSetup).toBe(false);
    const fixed = decodeCarSetup(carSetupJson({ VM_REAR_WING: FIXED_WING }))!;
    expect(fixed.fixedSetup).toBe(true);
    // The flag is the session's rule, never part of the setup itself.
    expect(fixed.setup).toEqual(decodeCarSetup(carSetupJson())!.setup);
    // A setting the car does not have does not count, free or not.
    expect(decodeCarSetup(carSetupJson({ VM_GEAR_8: { value: 0, maxValue: 1, stringValue: 'N/A', isFreeSetting: false } }))!.fixedSetup).toBe(false);
  });

  it('keeps the settings a fixed session left free, sorted: only those the car has', () => {
    expect(decodeCarSetup(carSetupJson({ VM_REAR_WING: FIXED_WING }))!.freeKeys).toEqual([
      'VM_FRONT_WING', 'VM_FUEL_LEVEL', 'VM_HANDFRONTBRAKE_PRESSURE', ...wheels('WM_CAMBER'), ...wheels('WM_COMPOUND'),
    ]);
    // An open setup has nothing to keep: every setting is free.
    expect(decodeCarSetup(carSetupJson())!.freeKeys).toEqual([]);
  });

  it('gives null without a readable setup', () => {
    expect(decodeCarSetup(undefined)).toBeNull();
    expect(decodeCarSetup('{not json')).toBeNull();
    expect(decodeCarSetup('[]')).toBeNull();
    expect(decodeCarSetup(JSON.stringify({ symmetric: true, VM_GEAR_8: { value: 0, minValue: 0, maxValue: 1, stringValue: 'N/A' } }))).toBeNull();
  });
});
