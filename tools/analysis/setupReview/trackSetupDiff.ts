/**
 * A driven setup against a setup the game's garage loads on the track (the game's own or Coach Dave's, from the data
 * package: `CarSetupDefinition.trackDefaults`), setting by setting by place in the range, as the builder counts it
 * (`position - firstPosition`). Read-only review helper for tools/analysis/reviewSetupDrive.ts.
 */
import type { CarSetupRecord } from '../../../shared/types/cars/carSetup.js';
import type { SetupDefinitionSetting } from '../../../shared/types/cars/setupDefinition.js';
import { isNotInGarageKey, isPerRunKey, setupSettingInfo, splitSetupKey } from '../../../shared/domain/setups/setupKeys.js';

export interface TrackSetupDifference {
  key: string;
  /** The app's setting name, with its wheel for a per-wheel setting ("Camber FL"). */
  name: string;
  driven: string;
  track: string;
  /** Steps from the track setup to the driven one (positive: a higher place in the range); null when the ranges differ. */
  steps: number | null;
}

/** Compounds are read from the laps, and their positions are places in a track-picked list, not a range. */
const isCompoundKey = (key: string): boolean => /COMPOUND/.test(splitSetupKey(key).id);

/**
 * The settings where the driven setup sits elsewhere than the track setup's `positions`: garage settings only (not per
 * run, not out of the garage, not compounds), each a setting both have. A setting whose driven range has another count
 * than the definition's is listed when its labels differ, with no step count.
 */
export function differencesFromTrackSetup(driven: CarSetupRecord, settings: readonly SetupDefinitionSetting[],
  positions: Readonly<Record<string, number>>): TrackSetupDifference[] {
  const byKey = new Map(settings.map(setting => [setting.key, setting]));
  const differences: TrackSetupDifference[] = [];
  for (const value of driven.settings) {
    const setting = byKey.get(value.key);
    const position = positions[value.key];
    if (!setting || position === undefined || isPerRunKey(value.key) || isNotInGarageKey(value.key) || isCompoundKey(value.key)) continue;
    const { id, wheel } = splitSetupKey(value.key);
    const name = `${setupSettingInfo(id).name}${wheel ? ` ${wheel}` : ''}`;
    const track = setting.labels[position] ?? `${position + 1} of ${setting.count}`;
    const sameRange = value.lastPosition - value.firstPosition + 1 === setting.count;
    const index = value.position - value.firstPosition;
    if (sameRange ? index === position : value.label.trim() === track.trim()) continue;
    differences.push({ key: value.key, name, driven: value.label, track, steps: sameRange ? index - position : null });
  }
  return differences;
}
