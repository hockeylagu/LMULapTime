import { describe, expect, it } from 'vitest';
import type { CarSetupRecord, CarSetupSetting } from '../../../shared/types/cars/carSetup.js';
import { buildSetupView, tidySetupLabel } from '../../../shared/domain/setups/setupView.js';
import { isPerRunKey, SETUP_GROUPS, setupSettingInfo } from '../../../shared/domain/setups/setupKeys.js';

const setting = (key: string, label: string, extra: Partial<CarSetupSetting> = {}): CarSetupSetting =>
  ({ key, position: 1, firstPosition: 0, lastPosition: 9, label, caption: null, ...extra });

const record = (settings: CarSetupSetting[]): CarSetupRecord => ({ symmetric: true, settings, gears: [{ gear: 1, topSpeedKph: 110 }] });

const names = (settings: CarSetupSetting[]) => buildSetupView(record(settings)).groups
  .find(group => group.id === 'fuel')?.rows.map(row => [row.id, row.name]);
describe('buildSetupView', () => {
  it('groups settings in garage order and puts a per-wheel setting on one row', () => {
    const view = buildSetupView(record([
      setting('VM_REAR_WING', '8.8 deg'), setting('VM_FUEL_LEVEL', '50.0L'),
      setting('WM_CAMBER-W_FR', '-2.2 deg'), setting('WM_CAMBER-W_FL', '-2.2 deg'),
      setting('WM_COMPOUND-W_FL', 'Medium'), setting('VM_FRONT_WING', 'Standard'),
    ]));
    expect(view).toMatchObject({ symmetric: true, gears: [{ gear: 1, topSpeedKph: 110 }] });
    expect(view.groups.map(group => group.id)).toEqual(['tyres', 'aerodynamics', 'suspension', 'fuel']);
    expect(view.groups[1].rows.map(row => row.name)).toEqual(['Front wing', 'Rear wing']);
    const camber = view.groups[2].rows[0];
    expect(camber).toMatchObject({ id: 'WM_CAMBER', name: 'Camber', fixed: false, perRun: false });
    expect(Object.keys(camber.wheels ?? {}).sort()).toEqual(['FL', 'FR']);
    expect(camber.value).toBeUndefined();
    expect(view.groups[0].rows[0]).toMatchObject({ id: 'WM_COMPOUND', perRun: false });
    expect(view.groups[3].rows[0]).toMatchObject({ id: 'VM_FUEL_LEVEL', perRun: true, value: { key: 'VM_FUEL_LEVEL', label: '50.0L' } });
  });

  it("names a setting by the game's caption in sentence case and flags a one-position setting fixed", () => {
    const view = buildSetupView(record([
      setting('VM_FRONT_WING', 'Standard', { caption: 'SPLITTER', firstPosition: 0, lastPosition: 0, position: 0 }),
      setting('VM_LEFT_FENDER_FLARE', 'HDF', { caption: 'DIVE PLANE', firstPosition: 0, lastPosition: 0, position: 0 }),
      setting('VM_RIGHT_FENDER_FLARE', 'HDF', { caption: 'DIVE PLANE', firstPosition: 0, lastPosition: 0, position: 0 }),
      setting('VM_STEER_LOCK', '524deg (18.5deg)', { caption: 'Wheel Range (Lock)' }),
      setting('VM_OIL_RADIATOR', 'Open', { caption: 'OIL RADIATOR TAPE' }),
    ]));
    const rows = view.groups.flatMap(group => group.rows);
    // A caption keeps the side of the setting it renames, so the two dive planes stay apart; the splitter names its end.
    expect(rows.map(row => [row.name, row.fixed])).toEqual([
      ['Splitter', true], ['Left dive plane', true], ['Right dive plane', true], ['Oil radiator tape', false], ['Wheel range (lock)', false],
    ]);
  });

  it('puts an unknown key in "Other" under a name made from the key, never dropping it', () => {
    const view = buildSetupView(record([setting('VM_NEW_THING', 'On'), setting('WM_NEW_PART-W_RL', '3'), setting('VM_REAR_WING', '9 deg')]));
    expect(view.groups.map(group => group.id)).toEqual(['aerodynamics', 'other']);
    expect(view.groups[1].rows.map(row => [row.id, row.name])).toEqual([['VM_NEW_THING', 'New thing'], ['WM_NEW_PART', 'New part']]);
    expect(view.groups[1].rows[1].wheels?.RL?.label).toBe('3');
  });

  it('knows a group and a name for every key of the table, and the per-run settings', () => {
    expect(SETUP_GROUPS.at(-1)?.id).toBe('other');
    expect(setupSettingInfo('VM_CHASSIS_ADJ_07')).toMatchObject({ groupId: 'chassis', name: 'Chassis adjustment 7' });
    expect(setupSettingInfo('VM_GEAR_UPSHIFT_RPM_3')).toMatchObject({ groupId: 'gearing', name: 'Upshift revs, gear 3' });
    // The load: fuel, energy, the planned stops and their fuel.
    for (const key of ['VM_FUEL_LEVEL', 'VM_FUEL_CAPACITY', 'VM_VIRTUAL_ENERGY', 'VM_NUM_PITSTOPS', 'VM_PITSTOP_1', 'VM_PITSTOP_3']) {
      expect(isPerRunKey(key)).toBe(true);
    }
    // The setup, cockpit adjustments, compounds, pedal force and steering lock included.
    for (const key of ['VM_REAR_WING', 'WM_PRESSURE-W_FL', 'VM_BRAKE_DUCTS', 'VM_BRAKE_DUCTS_REAR', 'VM_WATER_RADIATOR', 'VM_OIL_RADIATOR',
      'WM_COMPOUND-W_RR', 'VM_FRONT_TIRE_COMPOUND', 'VM_BRAKE_BALANCE', 'VM_BRAKE_MIGRATION', 'VM_TRACTIONCONTROLMAP', 'VM_TRACTIONCONTROLPOWERCUTMAP',
      'VM_TRACTIONCONTROLSLIPANGLEMAP', 'VM_ANTILOCKBRAKESYSTEMMAP', 'VM_ELECTRIC_MOTOR_MAP', 'VM_REGEN_LEVEL', 'VM_BRAKE_PRESSURE', 'VM_STEER_LOCK']) {
      expect(isPerRunKey(key)).toBe(false);
    }
  });

  it('names the fuel rows by virtual energy: a ratio and the litres with it, the litres without', () => {
    const capacity = setting('VM_FUEL_CAPACITY', '25.8L (12.1 laps)', { position: 0, lastPosition: 0 });
    expect(names([setting('VM_FUEL_LEVEL', '0.84'), capacity, setting('VM_VIRTUAL_ENERGY', '89% (18.4 laps)')]))
      .toEqual([['VM_FUEL_LEVEL', 'Fuel ratio'], ['VM_FUEL_CAPACITY', 'Fuel'], ['VM_VIRTUAL_ENERGY', 'Virtual energy']]);
    expect(names([setting('VM_FUEL_LEVEL', '34.0L (10.4 laps)')])).toEqual([['VM_FUEL_LEVEL', 'Fuel']]);
  });

  it('writes a space before an opening bracket and none inside the closing one, nothing else', () => {
    expect(tidySetupLabel('516 deg(19.7 )')).toBe('516 deg (19.7)');
    expect(tidySetupLabel('120 kgf (100%)')).toBe('120 kgf (100%)');
    expect(tidySetupLabel('51.8:48.2')).toBe('51.8:48.2');
  });
});
