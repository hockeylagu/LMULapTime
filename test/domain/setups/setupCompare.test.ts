import { describe, expect, it } from 'vitest';
import type { CarSetupSetting } from '../../../shared/types/cars/carSetup.js';
import { compareSetups } from '../../../shared/domain/setups/setupCompare.js';
import { buildSetupView } from '../../../shared/domain/setups/setupView.js';

const setting = (key: string, label: string, position = 1): CarSetupSetting =>
  ({ key, position, firstPosition: 0, lastPosition: 9, label, caption: null });
const view = (settings: CarSetupSetting[]) => buildSetupView({ symmetric: true, settings, gears: [] });

const fixed = (key: string, label: string): CarSetupSetting => ({ key, position: 0, firstPosition: 0, lastPosition: 0, label, caption: null });
describe('compareSetups', () => {
  it('compares by label in view order, so a label at another position is no change', () => {
    const before = view([setting('VM_REAR_WING', '8.8 deg', 23), setting('WM_COMPOUND-W_FL', 'Medium', 0), setting('VM_FUEL_LEVEL', '50.0L')]);
    const after = view([setting('VM_FUEL_LEVEL', '60.0L', 2), setting('WM_COMPOUND-W_FL', 'Medium', 1), setting('VM_REAR_WING', '9.3 deg', 24)]);
    expect(compareSetups(before, after)).toEqual([
      { key: 'WM_COMPOUND-W_FL', groupId: 'tyres', name: 'Compound', wheel: 'FL', before: 'Medium', after: 'Medium', same: true, perRun: false },
      { key: 'VM_REAR_WING', groupId: 'aerodynamics', name: 'Rear wing', wheel: null, before: '8.8 deg', after: '9.3 deg', same: false, perRun: false },
      { key: 'VM_FUEL_LEVEL', groupId: 'fuel', name: 'Fuel', wheel: null, before: '50.0L', after: '60.0L', same: false, perRun: true },
    ]);
  });

  it('lists a setting only one side has as a difference with the other label null', () => {
    const before = view([setting('WM_CAMBER-W_FL', '-2.2 deg'), setting('WM_CAMBER-W_RR', '-1.9 deg'), setting('VM_FRONT_WING', 'Standard')]);
    const after = view([setting('WM_CAMBER-W_FL', '-2.2 deg'), setting('WM_CAMBER-W_FR', '-2.2 deg')]);
    expect(compareSetups(before, after).map(diff => [diff.key, diff.before, diff.after, diff.same])).toEqual([
      ['VM_FRONT_WING', 'Standard', null, false],
      ['WM_CAMBER-W_FL', '-2.2 deg', '-2.2 deg', true],
      ['WM_CAMBER-W_FR', null, '-2.2 deg', false],
      ['WM_CAMBER-W_RR', '-1.9 deg', null, false],
    ]);
  });

  it('never lists a setting with one position in both setups: a readout is not a difference', () => {
    const before = view([fixed('VM_FUEL_CAPACITY', '25.8L (12.1 laps)'), setting('VM_REAR_WING', '8.8 deg')]);
    const after = view([fixed('VM_FUEL_CAPACITY', '28.0L (11.2 laps)'), fixed('VM_REAR_WING', '9.0 deg')]);
    // The wing is fixed on one side only: still a setting that differs.
    expect(compareSetups(before, after).map(diff => [diff.key, diff.same])).toEqual([['VM_REAR_WING', false]]);
  });

  it("never lists the planned stops or their fuel: not in the game's garage", () => {
    const before = view([setting('VM_NUM_PITSTOPS', '1'), setting('VM_PITSTOP_1', '20L'), setting('VM_PITSTOP_3', '5L')]);
    const after = view([setting('VM_NUM_PITSTOPS', '2'), setting('VM_PITSTOP_1', '40L'), setting('VM_PITSTOP_2', '10L')]);
    expect(compareSetups(before, after)).toEqual([]);
  });
});
