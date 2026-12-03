import { describe, expect, it } from 'vitest';
import { parseSvm, svmCar } from '../../../server/setups/svmReader.js';
import { svmSettingKey } from '../../../server/setups/svmNames.js';
import { BMW_VEH, svmText } from './svmFixture.js';

describe('setup file reader', () => {
  it('reads the header, notes, symmetry and each known setting line by its telemetry key', () => {
    const file = parseSvm(svmText({ changes: { GENERAL: { Notes: '"Quali, low fuel"', Symmetric: '0' } } }));
    expect(file).toMatchObject({ vehicleClassTokens: ['BMW_M4_LMGT3', 'GT3', 'WEC2026'], vehicleFile: BMW_VEH, notes: 'Quali, low fuel', symmetric: false });
    expect(file.settings.get('VM_REAR_WING')).toEqual({ index: 23, label: '8.8 deg' });
    expect(file.settings.get('VM_FUEL_LEVEL')).toEqual({ index: 40, label: '30.0L (12.0 laps)' });
    // Labels are trimmed; the not-available form is kept as the file says it.
    expect(file.settings.get('VM_HANDFRONTBRAKE_PRESSURE')).toEqual({ index: 0, label: '0%' });
    expect(file.settings.get('VM_PITSTOP_2')).toEqual({ index: 50, label: 'N/A' });
    // Wheel sections give per-wheel keys; [BASIC] and the [GENERAL] header lines are no settings.
    expect(file.settings.get('WM_CAMBER-W_FL')).toEqual({ index: 12, label: '-2.20 deg' });
    expect(file.settings.get('WM_CAMBER-W_RR')).toEqual({ index: 12, label: '-1.90 deg' });
    expect([...file.settings.keys()].some(key => /Downforce|Custom|Notes|Symmetric/.test(key))).toBe(false);
    expect(file.settings.size).toBe(14);
  });

  it('reads LF line ends alike, and skips comment, unknown and malformed lines', () => {
    const text = svmText({ changes: {
      REARWING: { RWSetting: 'nine//3.3 deg', '//RWSetting': '9//3.3 deg' },
      FRONTWING: { FWSetting: '0', MysterySetting: '1//On' },
      ENGINE: { RevLimitSetting: '0//7,500' },
    } });
    for (const source of [text, text.replace(/\r\n/g, '\n')]) {
      const file = parseSvm(source);
      expect(file.settings.has('VM_REAR_WING')).toBe(false);
      expect(file.settings.has('VM_FRONT_WING')).toBe(false);
      expect(file.settings.get('VM_REV_LIMITER')).toEqual({ index: 0, label: '7,500' });
    }
    expect(parseSvm('garbage\r\n[GENERAL]\r\nNotes\r\n=1//x')).toEqual({ vehicleClassTokens: [], vehicleFile: null, notes: '', symmetric: null, settings: new Map() });
  });

  it('maps lines by section: one name in two sections is two settings', () => {
    expect(svmSettingKey('LEFTFENDER', 'FenderFlareSetting')).toBe('VM_LEFT_FENDER_FLARE');
    expect(svmSettingKey('RIGHTFENDER', 'FenderFlareSetting')).toBe('VM_RIGHT_FENDER_FLARE');
    expect(svmSettingKey('REARLEFT', 'RideHeightSetting')).toBe('WM_RIDEHEIGHT-W_RL');
    expect(svmSettingKey('SUSPENSION', 'ChassisAdj11Setting')).toBe('VM_CHASSIS_ADJ_11');
    expect(svmSettingKey('DRIVELINE', 'Gear6Setting')).toBe('VM_GEAR_6');
    // Lines named for their key's setting for the car setup definitions: no setup file has been seen to write them.
    expect(svmSettingKey('DRIVELINE', 'Gear7Setting')).toBe('VM_GEAR_7');
    expect(svmSettingKey('GENERAL', 'RearTireCompoundSetting')).toBe('VM_REAR_TIRE_COMPOUND');
    // The per-gear upshift revs: no setup file writes them and no recording carries them.
    for (const [section, name] of [['BASIC', 'Downforce'], ['DRIVELINE', 'Gear10Setting'], ['DRIVELINE', 'Gear3UpshiftRPMSetting'],
      ['GENERAL', 'toString'], ['FRONTLEFT', 'RWSetting']]) {
      expect(svmSettingKey(section, name)).toBeNull();
    }
  });

  it("resolves the file's car from its vehicle file, else from the class setting's tokens, never by a guess", () => {
    expect(svmCar(parseSvm(svmText()))).toEqual({ carClass: 'GT3', model: 'BMW M4 LMGT3' });
    expect(svmCar(parseSvm(svmText({ veh: null })))).toEqual({ carClass: 'GT3', model: 'BMW M4 LMGT3' });
    // The Oreca 07 runs in two classes: the class token decides.
    expect(svmCar(parseSvm(svmText({ veh: null, vehicleClass: 'ELMS2025 LMP2_ELMS Oreca_07' })))).toEqual({ carClass: 'LMP2_ELMS', model: 'Oreca 07' });
    expect(svmCar(parseSvm(svmText({ veh: 'C:\\Mods\\Unknown.VEH', vehicleClass: 'Oreca_07' })))).toBeNull();
    expect(svmCar(parseSvm(svmText({ veh: null, vehicleClass: 'Mod_Car GT3' })))).toBeNull();
    expect(svmCar(parseSvm(svmText({ veh: null, vehicleClass: 'Oreca_07 GT3' })))).toBeNull();
    expect(svmCar(parseSvm(svmText({ veh: null, vehicleClass: 'Oreca_07 LMP2 LMP2_ELMS' })))).toBeNull();
  });
});
