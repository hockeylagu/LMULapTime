import type { CarSetupRecord } from '../../shared/types/cars/carSetup.js';
import { isPerRunKey } from '../../shared/domain/setups/setupKeys.js';
import type { SetupLines } from './svmReader.js';

/**
 * A driven setup reads the same as a setup file of its car (or a saved setup, which reads like one) when every setting
 * the telemetry records for the setup, other than the per-run ones (`isPerRunKey`), has the same label in the lines. A
 * line for a setting the recording does not carry at all (the Oreca 07's front third spring) does not count: the
 * telemetry cannot say what it was (driver, 2026-12-01: "Match on recorded settings"). Labels, not indexes, compare, as
 * `compareSetups` does; a per-run difference is never a different setup. The caller checks the car.
 */
export function readsSameAs(setup: CarSetupRecord, lines: SetupLines): boolean {
  return setup.settings.every(setting => isPerRunKey(setting.key) || lines.settings.get(setting.key)?.label === setting.label);
}
