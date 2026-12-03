import type { CarSetupRecord, CarSetupSetting, SetupWheel } from '../../types/cars/carSetup.js';
import type { CarSetupDefinition, SetupTrackDefaultKind } from '../../types/cars/setupDefinition.js';
import { axleCompoundKey, compoundChoices, compoundKey, partnerKey } from './setupBuilder.js';
import { isNotInGarageKey } from './setupKeys.js';

const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/** A position's text: the definition's, else the bare place ("7 of 12"), as the builder writes it. */
const labelAt = (labels: readonly string[], position: number, count: number): string => labels[position] ?? `${position + 1} of ${count}`;

/** Where a new setup starts: the definition's default positions, or one of the track's setups the game ships. */
export type SetupStartKind = 'defaults' | SetupTrackDefaultKind;

/**
 * The start a new setup takes on a definition (cars plan, item 2): the kind asked (`picked`, the game's when the driver
 * picked none) when the track has it, else the game's setup, else the defaults.
 */
export function trackStartKind(definition: Pick<CarSetupDefinition, 'trackDefaults'>, picked: SetupStartKind | null): SetupStartKind {
  const kinds: SetupStartKind[] = [picked ?? 'game', 'game', 'defaults'];
  return kinds.find(kind => kind === 'defaults' || definition.trackDefaults?.[kind]) ?? 'defaults';
}

/** A start's positions over the defaults: the track setup's of that kind; none for the defaults or a kind the track lacks. */
export const startPositions = (definition: Pick<CarSetupDefinition, 'trackDefaults'>, kind: SetupStartKind): Readonly<Record<string, number>> =>
  (kind === 'defaults' ? {} : definition.trackDefaults?.[kind]?.positions ?? {});

/**
 * A new setup (driver, 2026-12-02: "a button to create a new setup"): every setting of the car's setup definition at
 * its default position (the first one when the definition gives none), or at `positions` where they give one (a track
 * setup the game ships, `startPositions`), symmetric unless a left and right value differ; nothing the game's garage does not
 * show (`isNotInGarageKey`); each named by the game's caption where the car's driven setups give one. Each wheel's compound is its axle's default, a place in the axle's list
 * (`compoundChoices`), as the builder writes a pick; none without a list. The one rule for the server's lines
 * (`SavedSetupSource` `{ defaults: true }`) and the builder's start.
 */
export function defaultSetupRecord(definition: Pick<CarSetupDefinition, 'settings'>, positions: Readonly<Record<string, number>> = {}): CarSetupRecord {
  const settings: CarSetupSetting[] = definition.settings.filter(setting => !isNotInGarageKey(setting.key)).map(setting => {
    const position = Math.min(Math.max(positions[setting.key] ?? setting.defaultPosition ?? 0, 0), setting.count - 1);
    return { key: setting.key, position, firstPosition: 0, lastPosition: setting.count - 1, label: labelAt(setting.labels, position, setting.count), caption: setting.caption ?? null };
  });
  const byKey = new Map(settings.map(setting => [setting.key, setting]));
  for (const wheel of WHEELS) {
    const choices = compoundChoices(definition, wheel);
    const axle = byKey.get(axleCompoundKey(wheel));
    if (!choices?.length || !axle) continue;
    settings.push({ ...axle, key: compoundKey(wheel), label: choices[axle.position] });
  }
  const symmetric = settings.every(setting => { const partner = partnerKey(setting.key); return !partner || (byKey.get(partner)?.position ?? setting.position) === setting.position; });
  return { symmetric, settings: settings.toSorted((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)), gears: [] };
}
