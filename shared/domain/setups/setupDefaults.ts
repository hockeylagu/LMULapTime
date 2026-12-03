import type { CarSetupRecord, CarSetupSetting, SetupWheel } from '../../types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../types/cars/setupDefinition.js';
import { axleCompoundKey, compoundChoices, compoundKey } from './setupBuilder.js';
import { isNotInGarageKey } from './setupKeys.js';

const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/** A position's text: the definition's, else the bare place ("7 of 12"), as the builder writes it. */
const labelAt = (labels: readonly string[], position: number, count: number): string => labels[position] ?? `${position + 1} of ${count}`;

/**
 * A new setup (driver, 2026-12-02: "a button to create a new setup"): every setting of the car's setup definition at
 * its default position (the first one when the definition gives none), symmetric; nothing the game's garage does not
 * show (`isNotInGarageKey`); each named by the game's caption where the car's driven setups give one. Each wheel's compound is its axle's default, a place in the axle's list
 * (`compoundChoices`), as the builder writes a pick; none without a list. The one rule for the server's lines
 * (`SavedSetupSource` `{ defaults: true }`) and the builder's start.
 */
export function defaultSetupRecord(definition: Pick<CarSetupDefinition, 'settings'>): CarSetupRecord {
  const settings: CarSetupSetting[] = definition.settings.filter(setting => !isNotInGarageKey(setting.key)).map(setting => {
    const position = Math.min(Math.max(setting.defaultPosition ?? 0, 0), setting.count - 1);
    return { key: setting.key, position, firstPosition: 0, lastPosition: setting.count - 1, label: labelAt(setting.labels, position, setting.count), caption: setting.caption ?? null };
  });
  const byKey = new Map(settings.map(setting => [setting.key, setting]));
  for (const wheel of WHEELS) {
    const choices = compoundChoices(definition, wheel);
    const axle = byKey.get(axleCompoundKey(wheel));
    if (!choices?.length || !axle) continue;
    settings.push({ ...axle, key: compoundKey(wheel), label: choices[axle.position] });
  }
  return { symmetric: true, settings: settings.toSorted((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)), gears: [] };
}
