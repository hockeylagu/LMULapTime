import { describe, expect, it } from 'vitest';
import type { CarSetupSetting, SetupValue } from '../../../shared/types/cars/carSetup.js';
import { setupViewValues } from '../../../shared/domain/setups/setupView.js';
import { buildSetupFileView } from '../../../server/setups/setupFileView.js';
import { setupFile, svmText } from './svmFixture.js';

const driven = (key: string, first: number, last: number, caption: string | null = null): CarSetupSetting =>
  ({ key, position: first, firstPosition: first, lastPosition: last, label: 'driven', caption });

const DRIVEN = new Map([
  driven('VM_REAR_WING', 0, 29), driven('VM_FRONT_WING', 0, 0, 'SPLITTER'),
  ...['FL', 'FR', 'RL', 'RR'].flatMap(wheel => [driven(`WM_CAMBER-W_${wheel}`, 0, 15), driven(`WM_COMPOUND-W_${wheel}`, 0, 3)]),
].map(setting => [setting.key, setting]));

const values = (text: string) => {
  const view = buildSetupFileView(setupFile(text), DRIVEN);
  return { view, byKey: setupViewValues(view) };
};

describe('buildSetupFileView', () => {
  it("reads each line at its index, with the range and caption of the car's driven setting", () => {
    const { view, byKey } = values(svmText());
    expect(view.symmetric).toBe(true);
    expect(view.gears).toEqual([]);
    expect(byKey.get('VM_REAR_WING')?.value).toEqual<SetupValue>({ key: 'VM_REAR_WING', label: '8.8 deg', position: 23, firstPosition: 0, lastPosition: 29 });
    // The driven caption names the row, and its one position makes it fixed.
    expect(byKey.get('VM_FRONT_WING')?.row).toMatchObject({ name: 'Splitter', fixed: true });
    expect(byKey.get('WM_CAMBER-W_FL')?.value).toMatchObject({ label: '-2.20 deg', position: 12, firstPosition: 0, lastPosition: 15 });
    expect(view).not.toHaveProperty('id');
    expect(view).not.toHaveProperty('carSetupKey');
  });

  it('keeps a setting no driven setup has with an unknown range, never fixed, and drops the "N/A" lines', () => {
    const { byKey } = values(svmText());
    expect(byKey.get('VM_FUEL_LEVEL')?.value).toEqual<SetupValue>({ key: 'VM_FUEL_LEVEL', label: '30.0L (12.0 laps)', position: 40, firstPosition: null, lastPosition: null });
    expect(byKey.get('VM_FUEL_LEVEL')?.row).toMatchObject({ fixed: false, perRun: true });
    // A label with a leading space is trimmed; no caption without a driven one.
    expect(byKey.get('VM_HANDFRONTBRAKE_PRESSURE')?.value).toMatchObject({ label: '0%', firstPosition: null });
    expect(byKey.has('VM_WEIGHT_WEDGE')).toBe(false);
    expect(byKey.has('VM_PITSTOP_2')).toBe(false);
  });

  it('is not symmetric without the line, and reads a car never driven with every range unknown', () => {
    const view = buildSetupFileView(setupFile(svmText({ changes: { GENERAL: { Symmetric: undefined } } })), new Map());
    expect(view.symmetric).toBe(false);
    const all = [...setupViewValues(view).values()];
    expect(all.length).toBeGreaterThan(0);
    expect(all.every(entry => entry.value.firstPosition === null && entry.value.lastPosition === null && !entry.row.fixed)).toBe(true);
  });
});
