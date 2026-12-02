/**
 * Synthetic game setup file text (docs/SVM_FORMAT.md) that reads the same as `RAW_SETUP` (test/helpers/carSetupFixture.ts),
 * apart from its per-run fuel and compounds. Never a copy of a real file.
 */
import type { SetupFile } from '../../../server/setups/setupFolder.js';
import { parseSvm, svmCar } from '../../../server/setups/svmReader.js';

type Sections = Record<string, Record<string, string | undefined>>;

const wheel = (camber: string) => ({ CamberSetting: camber, CompoundSetting: '0//Soft' });

const BASE: Sections = {
  GENERAL: { Notes: '""', Symmetric: '1', FuelSetting: '40//30.0L (12.0 laps)', Pitstop2Setting: '50//N/A', WedgeSetting: '0//N/A' },
  FRONTWING: { FWSetting: '0//Standard' },
  REARWING: { RWSetting: '23//8.8 deg' },
  CONTROLS: { HandfrontbrakePressSetting: '0// 0%' },
  FRONTLEFT: wheel('12//-2.20 deg'), FRONTRIGHT: wheel('12//-2.20 deg'),
  REARLEFT: wheel('12//-1.90 deg'), REARRIGHT: wheel('12//-1.90 deg'),
  BASIC: { Downforce: '0.500000', Custom: '1' },
};

export const BMW_VEH = 'C:\\Game\\Installed\\Vehicles\\BMW_M4_LMGT3_2023\\1.21\\397_26_BMW.VEH';

/** The file's text with lines replaced (undefined removes one), CRLF line ends. */
export function svmText({ vehicleClass = 'BMW_M4_LMGT3 GT3 WEC2026', veh = BMW_VEH, changes = {} }: {
  vehicleClass?: string; veh?: string | null; changes?: Sections;
} = {}): string {
  const lines = [`VehicleClassSetting="${vehicleClass}"`, 'UpgradeSetting=(1,0,0,0)'];
  if (veh !== null) lines.push(`//VEH=${veh}`);
  lines.push('//UpgradeClass=', '//Note: settings commented out if using the default', '');
  for (const section of new Set([...Object.keys(BASE), ...Object.keys(changes)])) {
    lines.push(`[${section}]`);
    for (const [name, value] of Object.entries({ ...BASE[section], ...changes[section] })) if (value !== undefined) lines.push(`${name}=${value}`);
    lines.push('');
  }
  return lines.join('\r\n');
}

/** A listed file read from the text, as `listSetupFiles` gives it. */
export function setupFile(text: string, { folder = 'Spa', name = 'Race', savedTimestamp = 0 } = {}): SetupFile {
  const parsed = parseSvm(text);
  return { folder, name, savedTimestamp, notes: parsed.notes, symmetric: parsed.symmetric ?? false, car: svmCar(parsed), settings: parsed.settings };
}
