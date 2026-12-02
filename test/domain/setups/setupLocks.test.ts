import { describe, expect, it } from 'vitest';
import type { SetupViewRow } from '../../../shared/types/cars/carSetup.js';
import { isLockedRow, isLockedSetting } from '../../../shared/domain/setups/setupLocks.js';

const value = (key: string) => ({ key, label: 'x', position: 1, firstPosition: 0, lastPosition: 4 });
const wing: SetupViewRow = { id: 'VM_REAR_WING', name: 'Rear wing', fixed: false, perRun: false, value: value('VM_REAR_WING') };
const camber: SetupViewRow = { id: 'WM_CAMBER', name: 'Camber', fixed: false, perRun: false,
  wheels: { FL: value('WM_CAMBER-W_FL'), FR: value('WM_CAMBER-W_FR'), RL: value('WM_CAMBER-W_RL'), RR: value('WM_CAMBER-W_RR') } };

describe('setup locks', () => {
  it('locks a setting a fixed session left out of its free settings, and nothing without them', () => {
    expect(isLockedSetting('VM_REAR_WING', ['VM_FUEL_LEVEL'])).toBe(true);
    expect(isLockedSetting('VM_FUEL_LEVEL', ['VM_FUEL_LEVEL'])).toBe(false);
    // Unknown, open, a file or a saved setup: whole.
    expect(isLockedSetting('VM_REAR_WING', null)).toBe(false);
  });

  it('locks a row when none of its values is free', () => {
    expect(isLockedRow(wing, ['VM_FUEL_LEVEL'])).toBe(true);
    expect(isLockedRow(wing, ['VM_REAR_WING'])).toBe(false);
    expect(isLockedRow(wing, null)).toBe(false);
    expect(isLockedRow(camber, ['VM_FUEL_LEVEL'])).toBe(true);
    // A per-wheel setting with one free wheel stays shown.
    expect(isLockedRow(camber, ['WM_CAMBER-W_RR'])).toBe(false);
  });
});
