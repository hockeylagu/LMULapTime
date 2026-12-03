import { describe, expect, it } from 'vitest';
import { settingExplanation } from '../../../shared/domain/setups/settingExplanations.js';
import { setupSettingInfo } from '../../../shared/domain/setups/setupKeys.js';

/**
 * Every setting the setup groups list that is adjustable (more than one position) on some car of the data package's
 * setup definitions (personal-v42, 35 cars), per-wheel settings once, plus the per-wheel compound the sheet and the
 * builder show as one row.
 */
const ADJUSTABLE = [
  'WM_COMPOUND', 'VM_FRONT_TIRE_COMPOUND', 'VM_REAR_TIRE_COMPOUND', 'WM_PRESSURE',
  'VM_FRONT_WING', 'VM_REAR_WING',
  'WM_RIDEHEIGHT', 'WM_CAMBER', 'VM_FRONT_TOEIN', 'VM_REAR_TOEIN', 'WM_SPRING', 'WM_TENDERSPRING', 'WM_TENDERSPRINGTRAVEL',
  'WM_PACKERS', 'VM_FRONT_ANTISWAY', 'VM_REAR_ANTISWAY', 'VM_FRONT_3RD_SPRING', 'VM_FRONT_3RD_PACKERS', 'VM_REAR_3RD_SPRING', 'VM_REAR_3RD_PACKERS',
  'WM_SLOWBUMP', 'WM_FASTBUMP', 'WM_SLOWREBOUND', 'WM_FASTREBOUND',
  'VM_FRONT_3RD_SLOWBUMP', 'VM_FRONT_3RD_FASTBUMP', 'VM_FRONT_3RD_SLOWREBOUND', 'VM_FRONT_3RD_FASTREBOUND',
  'VM_REAR_3RD_SLOWBUMP', 'VM_REAR_3RD_FASTBUMP', 'VM_REAR_3RD_SLOWREBOUND', 'VM_REAR_3RD_FASTREBOUND',
  'VM_BRAKE_BALANCE', 'VM_BRAKE_MIGRATION', 'VM_BRAKE_PRESSURE', 'VM_BRAKE_DUCTS', 'VM_BRAKE_DUCTS_REAR',
  'VM_DIFF_POWER', 'VM_DIFF_COAST', 'VM_DIFF_PRELOAD', 'VM_FRONT_DIFF_POWER', 'VM_FRONT_DIFF_COAST', 'VM_FRONT_DIFF_PRELOAD',
  'VM_TRACTIONCONTROLMAP', 'VM_TRACTIONCONTROLPOWERCUTMAP', 'VM_TRACTIONCONTROLSLIPANGLEMAP', 'VM_ANTILOCKBRAKESYSTEMMAP',
  'VM_ELECTRIC_MOTOR_MAP', 'VM_REGEN_LEVEL',
  'VM_ENGINE_MIXTURE', 'VM_WATER_RADIATOR', 'VM_OIL_RADIATOR',
  'VM_STEER_LOCK',
  'VM_RATIO_SET', 'VM_GEAR_FINAL', 'VM_GEAR_1', 'VM_GEAR_2', 'VM_GEAR_3', 'VM_GEAR_4', 'VM_GEAR_5', 'VM_GEAR_6', 'VM_GEAR_7',
  'VM_FUEL_LEVEL', 'VM_VIRTUAL_ENERGY', 'VM_NUM_PITSTOPS', 'VM_PITSTOP_1', 'VM_PITSTOP_2', 'VM_PITSTOP_3',
];

/** Directions are physical, never a label's number; no lap-time claim; "the defaults", not the game. */
const BANNED = /higher|lower|game|lap ?time|faster|quicker|slower|seconds/i;

const texts = (id: string): string[] => {
  const entry = settingExplanation(id);
  if (!entry) return [];
  return [entry.what, entry.more?.label, entry.more?.text, entry.less?.label, entry.less?.text].filter((text): text is string => text !== undefined);
};

describe('setting explanations', () => {
  it('explains every setting adjustable on some car', () => {
    expect(ADJUSTABLE.filter(id => settingExplanation(id) === null)).toEqual([]);
    // Every id is a setting the groups list, not "Other".
    expect(ADJUSTABLE.filter(id => setupSettingInfo(id).groupId === 'other')).toEqual([]);
  });

  it('names related settings the groups list, never itself', () => {
    const broken = ADJUSTABLE.flatMap(id => (settingExplanation(id)?.worksWith ?? [])
      .filter(other => other === id || setupSettingInfo(other).groupId === 'other' || settingExplanation(other) === null)
      .map(other => `${id} → ${other}`));
    expect(broken).toEqual([]);
  });

  it('gives both directions or neither, in physical words and without lap-time claims', () => {
    expect(ADJUSTABLE.filter(id => {
      const entry = settingExplanation(id);
      return Boolean(entry?.more) !== Boolean(entry?.less);
    })).toEqual([]);
    expect(ADJUSTABLE.flatMap(texts).filter(text => BANNED.test(text))).toEqual([]);
  });

  it('has nothing for a setting the app does not explain', () => {
    expect(settingExplanation('VM_WEIGHT_WEDGE')).toBeNull();
    expect(settingExplanation('WM_CAMBER-W_FL')).toBeNull();
  });
});
