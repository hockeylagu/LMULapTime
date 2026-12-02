import type { CarSetupGear, CarSetupRecord, CarSetupSetting } from '../../shared/types/cars/carSetup.js';

/** A recording's setup, and whether its session fixed the setup (a setting the car has is not free). */
export interface DecodedCarSetup {
  setup: CarSetupRecord;
  /** The session's rule, not part of the setup: stored on the file's link. */
  fixedSetup: boolean;
  /**
   * With a fixed setup, the keys of the settings the car has that the session left free (`isFreeSetting` not false),
   * sorted; empty with an open setup (every setting is free). The session's rule, stored beside the file's link.
   */
  freeKeys: string[];
}

/**
 * Decodes the `CarSetup` metadata of a LMU DuckDB recording (docs/TELEMETRY_FORMAT.md, CarSetup) into what the app
 * stores: per setting its position, range, trimmed label and caption; per forward gear its top speed; `symmetric`.
 * A setting the car does not have (label "N/A", or `available` false) is left out. The setup is fixed when a setting
 * the car has is not free (`isFreeSetting` false); then the settings it has that stay free are its `freeKeys`. Null
 * without a readable setup.
 */
export function decodeCarSetup(carSetup: string | undefined): DecodedCarSetup | null {
  if (!carSetup) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(carSetup); } catch { return null; }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const settings: CarSetupSetting[] = [];
  const free: string[] = [];
  for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
    const setting = decodeSetting(key, entry);
    if (!setting) continue;
    settings.push(setting);
    if ((entry as { isFreeSetting?: unknown }).isFreeSetting !== false) free.push(key);
  }
  if (!settings.length) return null;
  settings.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const fixedSetup = free.length < settings.length;
  const { symmetric, gearGraph } = parsed as { symmetric?: unknown; gearGraph?: unknown };
  return { setup: { symmetric: symmetric === true, settings, gears: decodeGears(gearGraph) }, fixedSetup,
    freeKeys: fixedSetup ? free.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) : [] };
}

function decodeSetting(key: string, entry: unknown): CarSetupSetting | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { value, minValue, maxValue, stringValue, available, caption } = entry as Record<string, unknown>;
  if (typeof value !== 'number' || typeof minValue !== 'number' || typeof maxValue !== 'number' || typeof stringValue !== 'string') return null;
  const label = stringValue.trim();
  if (label === 'N/A' || available === false) return null;
  const captionText = typeof caption === 'string' ? caption.trim() : '';
  return { key, position: value, firstPosition: minValue, lastPosition: maxValue - 1, label, caption: captionText || null };
}

/** `gearGraph.topSpeed` holds 0 at index 0, then one speed per forward gear (`numForwardGears`), then zeros. */
function decodeGears(gearGraph: unknown): CarSetupGear[] {
  if (typeof gearGraph !== 'object' || gearGraph === null) return [];
  const { topSpeed, numForwardGears, unit } = gearGraph as Record<string, unknown>;
  if (unit !== 'kph' || !Array.isArray(topSpeed) || typeof numForwardGears !== 'number') return [];
  const gears: CarSetupGear[] = [];
  for (let gear = 1; gear <= numForwardGears && gear < topSpeed.length; gear++) {
    const speed: unknown = topSpeed[gear];
    if (typeof speed === 'number' && speed > 0) gears.push({ gear, topSpeedKph: Math.round(speed * 100) / 100 });
  }
  return gears;
}
