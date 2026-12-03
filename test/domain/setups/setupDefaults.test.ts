import { describe, expect, it } from 'vitest';
import type { SetupDefinitionSetting } from '../../../shared/types/cars/setupDefinition.js';
import { defaultSetupRecord } from '../../../shared/domain/setups/setupDefaults.js';

/** A synthetic setting whose labels read "<prefix><position>". */
const setting = (key: string, count: number, defaultPosition: number | null, prefix = 'P'): SetupDefinitionSetting => ({
  key, count, defaultPosition, labels: Array.from({ length: count }, (_, i) => `${prefix}${i}`), sources: Array.from({ length: count }, () => 'package' as const),
});

const compounds = (key: string) => ({ ...setting(key, 3, 1), labels: ['Soft', 'Medium', 'Hard'] });

describe('defaultSetupRecord', () => {
  it("puts every garage setting at its default (the first without one), never the planned stops or their fuel, symmetric", () => {
    const record = defaultSetupRecord({ settings: [
      setting('VM_REAR_WING', 10, 4, 'W'), setting('VM_FRONT_WING', 1, null, 'F'), setting('VM_NUM_PITSTOPS', 4, 1), setting('VM_PITSTOP_1', 20, 5),
      { ...setting('VM_GEAR_1', 3, 9), labels: ['Short'] },
    ] });
    expect(record).toEqual({ symmetric: true, gears: [], settings: [
      { key: 'VM_FRONT_WING', position: 0, firstPosition: 0, lastPosition: 0, label: 'F0', caption: null },
      // A default past the range is clamped; a position without a text reads its place.
      { key: 'VM_GEAR_1', position: 2, firstPosition: 0, lastPosition: 2, label: '3 of 3', caption: null },
      { key: 'VM_REAR_WING', position: 4, firstPosition: 0, lastPosition: 9, label: 'W4', caption: null },
    ] });
  });

  it("gives each wheel its axle's default compound where the package lists them, as a place in the list", () => {
    const record = defaultSetupRecord({ settings: [compounds('VM_FRONT_TIRE_COMPOUND'), compounds('VM_REAR_TIRE_COMPOUND')] });
    expect(record.settings.filter(entry => entry.key.startsWith('WM_COMPOUND')).map(entry => [entry.key, entry.position, entry.label])).toEqual([
      ['WM_COMPOUND-W_FL', 1, 'Medium'], ['WM_COMPOUND-W_FR', 1, 'Medium'], ['WM_COMPOUND-W_RL', 1, 'Medium'], ['WM_COMPOUND-W_RR', 1, 'Medium'],
    ]);
    // Without the package's list (a label from elsewhere), no wheel compound.
    const seen = { ...compounds('VM_FRONT_TIRE_COMPOUND'), sources: ['seen' as const, 'seen' as const, 'seen' as const] };
    expect(defaultSetupRecord({ settings: [seen] }).settings.map(entry => entry.key)).toEqual(['VM_FRONT_TIRE_COMPOUND']);
  });

  it("names each setting by the game's caption the definition carries, as a driven setup names it", () => {
    const pressure: SetupDefinitionSetting = { key: 'VM_BRAKE_PRESSURE', count: 3, defaultPosition: 1, labels: ['a', 'b', 'c'], sources: ['package', 'package', 'package'], caption: 'Max Pedal Force' };
    expect(defaultSetupRecord({ settings: [pressure] }).settings).toEqual([
      { key: 'VM_BRAKE_PRESSURE', position: 1, firstPosition: 0, lastPosition: 2, label: 'b', caption: 'Max Pedal Force' },
    ]);
  });
});
