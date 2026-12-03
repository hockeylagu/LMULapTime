import { describe, expect, it } from 'vitest';
import type { SetupSettingDiff, SetupWheel } from '../../../shared/types/cars/carSetup.js';
import { carSetupsHref, describeRunChanges, hiddenDifferencesText, parseSetupSlot, setupSlotParam } from '../../../src/components/setups/setupText.js';

const diff = (name: string, before: string, after: string, wheel: SetupWheel | null = null, perRun = false): SetupSettingDiff =>
  ({ key: wheel ? `WM_${name}-W_${wheel}` : `VM_${name}`, groupId: 'suspension', name, wheel, before, after, same: false, perRun });

describe('describeRunChanges', () => {
  it('names a per-wheel setting once, per axle or per wheel, setup changes before per-run ones', () => {
    const changes = describeRunChanges([
      diff('Fuel', '50.0L', '30.0L', null, true),
      diff('Rear wing', '8.8 deg', '9.5 deg'),
      ...(['FL', 'FR', 'RL', 'RR'] as const).map(wheel => diff('Pressure', '136 kPa', '140 kPa', wheel)),
      diff('Ride height', '7.2 cm', '7.0 cm', 'RL'), diff('Ride height', '7.2 cm', '7.0 cm', 'RR'),
      diff('Camber', '-2.20 deg', '-2.00 deg', 'FL'),
      { ...diff('Toe', '0 deg', '0 deg'), same: true },
    ]);
    expect(changes).toEqual([
      { text: 'Rear wing 8.8 deg → 9.5 deg', perRun: false },
      { text: 'Pressure 136 kPa → 140 kPa', perRun: false },
      { text: 'Ride height rear 7.2 cm → 7.0 cm', perRun: false },
      { text: 'Camber front left -2.20 deg → -2.00 deg', perRun: false },
      { text: 'Fuel 50.0L → 30.0L', perRun: true },
    ]);
  });

  it('builds the setups page address', () => {
    expect(carSetupsHref('gt3-bmw-m4-lmgt3', { setupId: 4 })).toBe('/car/gt3-bmw-m4-lmgt3/setups?a=4');
    expect(carSetupsHref('gt3-bmw-m4-lmgt3', { setupId: 4 }, { setupId: 9 })).toBe('/car/gt3-bmw-m4-lmgt3/setups?a=4&b=9');
    const href = carSetupsHref('gt3-bmw-m4-lmgt3', { folder: 'Bahrain', name: 'GT3 Base' }, { setupId: 9 });
    expect(new URLSearchParams(href.split('?')[1]).get('a')).toBe('file:Bahrain/GT3 Base');
  });

  it('reads a slot: a setup id, or a file split at its first slash', () => {
    expect(parseSetupSlot('73')).toEqual({ setupId: 73 });
    expect(parseSetupSlot('file:Bahrain/GT3_M4_Balanced_Bahrain')).toEqual({ folder: 'Bahrain', name: 'GT3_M4_Balanced_Bahrain' });
    expect(parseSetupSlot('file:Spa/a/b')).toEqual({ folder: 'Spa', name: 'a/b' });
    for (const value of [null, '', 'abc', '-1', '7.5', 'file:', 'file:Spa', 'file:/Race', 'file:Spa/', 'File:Spa/Race']) expect(parseSetupSlot(value)).toBeNull();
    for (const slot of [{ setupId: 5 }, { folder: 'Le Mans', name: 'Q 1' }]) expect(parseSetupSlot(setupSlotParam(slot))).toEqual(slot);
  });

  it('reads and writes a saved setup slot', () => {
    expect(parseSetupSlot('saved:12')).toEqual({ savedId: 12 });
    expect(setupSlotParam({ savedId: 12 })).toBe('saved:12');
    for (const value of ['saved:', 'saved:x', 'saved:-1', 'Saved:3', 'saved:3/4']) expect(parseSetupSlot(value)).toBeNull();
    const href = carSetupsHref('gt3-bmw-m4-lmgt3', { savedId: 12 }, { setupId: 9 });
    expect(new URLSearchParams(href.split('?')[1]).get('a')).toBe('saved:12');
    expect(href).toBe('/car/gt3-bmw-m4-lmgt3/setups?a=saved%3A12&b=9');
  });
});

describe('hiddenDifferencesText', () => {
  it('never says two setups read the same when settings hidden until "All settings" differ', () => {
    expect(hiddenDifferencesText(1, false)).toBe('The settings either setup could change read the same, but 1 hidden setting differs: "All settings" shows it.');
    expect(hiddenDifferencesText(3, false)).toBe('The settings either setup could change read the same, but 3 hidden settings differ: "All settings" shows them.');
    expect(hiddenDifferencesText(2, true)).toBe('2 hidden settings differ too: "All settings" shows them.');
  });
});
