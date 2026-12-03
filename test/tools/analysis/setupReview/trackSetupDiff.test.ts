import { expect, it } from 'vitest';
import type { CarSetupSetting } from '../../../../shared/types/cars/carSetup.js';
import type { SetupDefinitionSetting } from '../../../../shared/types/cars/setupDefinition.js';
import { differencesFromTrackSetup } from '../../../../tools/analysis/setupReview/trackSetupDiff.js';

const driven = (key: string, position: number, label: string, firstPosition = 0, lastPosition = 9): CarSetupSetting =>
  ({ key, position, firstPosition, lastPosition, label, caption: null });
const defined = (key: string, count = 10): SetupDefinitionSetting =>
  ({ key, count, defaultPosition: 0, labels: Array.from({ length: count }, (_, i) => `L${i}`), sources: [] });

it('lists the garage settings set elsewhere than the track setup, by place in the range', () => {
  const settings = [
    driven('VM_REAR_WING', 14, 'L4', 10, 19), // place 4 of 10, as the track's: the same
    driven('WM_CAMBER-W_FL', 3, '-1.6 deg'),
    driven('VM_FUEL_LEVEL', 5, '0.8'), // per run
    driven('VM_FRONT_TIRE_COMPOUND', 1, 'Medium'), // compounds come from the laps
    driven('VM_BRAKE_DUCTS', 2, 'Open 2', 0, 4), // another count: labels decide
    driven('VM_REAR_TOEIN', 7, 'L7'), // no track position
  ];
  const definition = ['VM_REAR_WING', 'WM_CAMBER-W_FL', 'VM_FUEL_LEVEL', 'VM_FRONT_TIRE_COMPOUND', 'VM_BRAKE_DUCTS', 'VM_REAR_TOEIN'].map(key => defined(key));
  const positions = { VM_REAR_WING: 4, 'WM_CAMBER-W_FL': 5, VM_FUEL_LEVEL: 0, VM_FRONT_TIRE_COMPOUND: 0, VM_BRAKE_DUCTS: 2 };
  expect(differencesFromTrackSetup({ symmetric: true, settings, gears: [] }, definition, positions)).toEqual([
    { key: 'WM_CAMBER-W_FL', name: 'Camber FL', driven: '-1.6 deg', track: 'L5', steps: -2 },
    { key: 'VM_BRAKE_DUCTS', name: 'Front brake ducts', driven: 'Open 2', track: 'L2', steps: null },
  ]);
});
