import type { SetupValue, SetupViewRow } from '../../types/cars/carSetup.js';

/**
 * Whether the session behind a setup locked a setting: it fixed the setup and left this one out of the settings it
 * kept free (`freeKeys`, `SessionSetupRun.freeKeys`). Null free keys lock nothing: an open setup, a fixed one whose free
 * settings are unknown, a setup file and a saved setup are always whole.
 */
export function isLockedSetting(key: string, freeKeys: readonly string[] | null): boolean {
  return freeKeys !== null && !freeKeys.includes(key);
}

/** A row is locked when none of its values is free: a per-wheel setting is free when any of its wheels is. */
export function isLockedRow(row: SetupViewRow, freeKeys: readonly string[] | null): boolean {
  if (freeKeys === null) return false;
  const values = row.value ? [row.value] : Object.values(row.wheels ?? {}).filter((value): value is SetupValue => value !== undefined);
  return values.length > 0 && values.every(value => isLockedSetting(value.key, freeKeys));
}
