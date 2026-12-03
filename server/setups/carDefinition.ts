import type { SetupDefinition, SetupOverride, SetupSetting } from '../../shared/packageContract/index.js';
import type {
  CarSetupDefinition, SetupDefinitionSetting, SetupDefinitionUnmapped, SetupTrackDefault, SetupTrackDefaultKind,
} from '../../shared/types/cars/setupDefinition.js';
import { listedCarId, resolveVehicle } from '../../shared/domain/vehicleMapping.js';
import { bopOverrides } from './bopOverrides.js';
import { positionLabels, type StoredLabel } from './definitionLabels.js';
import { definitionSettingKey } from './svmNames.js';

/** The definition a listed car takes, and how many of the car's vehicle ids other definitions serve. */
export interface PickedDefinition { definition: SetupDefinition; otherVehicleIds: number; }

/**
 * The setup definition of each car of the game's list, by car id (`carModelId`): the definition that serves the most
 * of the car's vehicle ids (all seasons of a model), ties to the one published first, as a car's outline takes its
 * most used body. An id resolves to its car through `resolveVehicle`; one that resolves to no listed car counts for none.
 */
export function pickCarDefinitions(definitions: readonly SetupDefinition[]): Map<string, PickedDefinition> {
  const counts = new Map<string, Array<{ definition: SetupDefinition; ids: number }>>();
  for (const definition of definitions) {
    const byCar = new Map<string, number>();
    for (const id of definition.vehicleIds) {
      const car = resolveVehicle(id);
      const carId = car ? listedCarId(car.carClass, car.model) : null;
      if (carId) byCar.set(carId, (byCar.get(carId) ?? 0) + 1);
    }
    for (const [carId, ids] of byCar) counts.set(carId, [...(counts.get(carId) ?? []), { definition, ids }]);
  }
  const picked = new Map<string, PickedDefinition>();
  for (const [carId, entries] of counts) {
    // Stable: a tie keeps the definition published first.
    const best = entries.reduce((held, entry) => (entry.ids > held.ids ? entry : held));
    picked.set(carId, { definition: best.definition, otherVehicleIds: entries.reduce((sum, entry) => sum + entry.ids, 0) - best.ids });
  }
  return picked;
}

const settingId = (setting: Pick<SetupOverride, 'section' | 'name'>): string => `${setting.section}\u0000${setting.name}`;

/** An override changes what the builder shows: a range or labels of a setting with an app key (a default alone does not). */
const showsChange = (override: SetupOverride): boolean =>
  (override.range !== undefined || override.labels !== undefined) && definitionSettingKey(override.section, override.name) !== null;

/**
 * The overrides of the garage upgrade types that change a range or a label of a setting the builder shows (`showsChange`,
 * the axle tyre compound lists included), in the package's order: each type's first level, the one of index 0 (none for
 * a type whose levels start above 0: its first level is the base rows). A type that only moves defaults or touches only
 * unmapped lines never applies. A type that is no garage choice (the AI drivers') is the package's to leave out; a type
 * the track picks (its levels name `circuits`) is `trackOverrides`'.
 */
function firstLevelOverrides(definition: Pick<SetupDefinition, 'upgradeLevels'>): SetupOverride[] {
  const types = new Map<string, Array<SetupDefinition['upgradeLevels'][number]>>();
  for (const level of definition.upgradeLevels) {
    if (level.circuits !== null) continue;
    const levels = types.get(level.type) ?? [];
    // The first listed level of an index stands.
    if (!levels.some(entry => entry.index === level.index)) levels.push(level);
    types.set(level.type, levels);
  }
  return [...types.values()].filter(levels => levels.some(level => level.overrides.some(showsChange)))
    .flatMap(levels => levels.find(level => level.index === 0)?.overrides ?? []);
}

/**
 * A setting with an upgrade level's line over it, as the game reads an upgrade's `HDV=` lines: a range replaces first,
 * step and count; `=` sets the default, `-=` lowers it; a label replaces the one at its position and the others stay
 * (a Special is a line of its own: the GTE Le Mans wings keep their P1 to P7 plates on the new range).
 */
function applyOverride(setting: SetupSetting, override: SetupOverride): SetupSetting {
  const next = { ...setting };
  if (override.range) [next.first, next.step, next.count] = override.range;
  if (override.default !== undefined) next.default = override.default;
  if (override.defaultShift !== undefined && next.default !== null) next.default += override.defaultShift;
  if (override.labels) {
    const own = new Set(override.labels.map(label => label.position));
    next.labels = [...setting.labels.filter(label => !own.has(label.position)), ...override.labels].toSorted((a, b) => a.position - b.position);
  }
  return next;
}

/** The settings with the overrides applied in order (a setting two levels change takes both). */
function applyOverrides(settings: readonly SetupSetting[], overrides: readonly SetupOverride[]): SetupSetting[] {
  const byId = new Map<string, SetupOverride[]>();
  for (const override of overrides) byId.set(settingId(override), [...(byId.get(settingId(override)) ?? []), override]);
  return settings.map(setting => (byId.get(settingId(setting)) ?? []).reduce(applyOverride, setting));
}

/**
 * The overrides the track picks on `layout` (a layout key): of each track-picked type, the level whose `circuits` names
 * the layout (the axle compound lists the track gives). None without a layout or for a layout no such level names: the
 * base lists stand.
 */
const trackOverrides = (definition: Pick<SetupDefinition, 'upgradeLevels'>, layout: string | null): SetupOverride[] =>
  layout === null ? [] : definition.upgradeLevels.filter(level => level.circuits?.includes(layout)).flatMap(level => level.overrides);

/**
 * The setup of each kind the game's garage loads on `layout` (the entry naming the layout, else its kind's "Default"
 * entry, `circuits` null), its positions moved onto the built settings (`lines`: each key's `SECTION.Name`) and clamped
 * into their ranges; a line the built settings lack is left out.
 */
function trackDefaultsOn(definition: Pick<SetupDefinition, 'trackDefaults'>, settings: readonly SetupDefinitionSetting[],
  lines: ReadonlyMap<string, string>, layout: string): Record<SetupTrackDefaultKind, SetupTrackDefault | null> {
  const on = (kind: SetupTrackDefaultKind): SetupTrackDefault | null => {
    const own = definition.trackDefaults.filter(entry => entry.kind === kind);
    const entry = own.find(item => item.circuits?.includes(layout)) ?? own.find(item => item.circuits === null);
    if (!entry) return null;
    const positions: Record<string, number> = {};
    for (const setting of settings) {
      const position = entry.positions[lines.get(setting.key) ?? ''];
      if (position !== undefined) positions[setting.key] = Math.min(Math.max(position, 0), setting.count - 1);
    }
    return { setup: entry.setup, positions };
  };
  return { game: on('game'), coachDave: on('coachDave') };
}

/**
 * A car's definition as the builder reads it: every setting with a count and an app key (`definitionSettingKey`; a key
 * two settings map to keeps the first with a count), each position's text from `positionLabels` with the car's stored
 * labels of that key (`stored`), and the game's caption the stored setups give it. The garage upgrade types that matter
 * apply their first level (`firstLevelOverrides`); on a `layout`, the levels the track picks there (`trackOverrides`),
 * then what the BoP book in force at `epochMs` sets there (`bopOverrides`: Hypercar compounds, LMP2 fuel tank), and
 * the setups the game's garage loads there (`trackDefaultsOn`).
 */
export function buildCarDefinition(carId: string, { definition, otherVehicleIds }: PickedDefinition,
  stored: ReadonlyMap<string, readonly StoredLabel[]>, layout: string | null = null, epochMs = Date.now()): CarSetupDefinition {
  const applied = applyOverrides(definition.settings, [...firstLevelOverrides(definition), ...trackOverrides(definition, layout),
    ...bopOverrides(carId, definition.settings, layout, epochMs)]);
  const settings: SetupDefinitionSetting[] = [];
  const unmapped: SetupDefinitionUnmapped[] = [];
  const keys = new Set<string>();
  const lines = new Map<string, string>();
  for (const setting of applied) {
    const key = definitionSettingKey(setting.section, setting.name);
    if (!key) { unmapped.push({ section: setting.section, name: setting.name }); continue; }
    if (setting.count === null || setting.count < 1 || keys.has(key)) continue;
    keys.add(key);
    lines.set(key, `${setting.section}.${setting.name}`);
    const count = setting.count;
    const defaultPosition = setting.default === null ? null : Math.min(Math.max(setting.default, 0), count - 1);
    const recorded = stored.get(key) ?? [];
    const caption = recorded.find(pair => pair.caption)?.caption;
    settings.push({ key, count, defaultPosition, ...positionLabels(setting, count, recorded), ...(caption ? { caption } : {}) });
  }
  return {
    carId, source: { car: definition.car, physics: definition.physics, upgrades: definition.upgrades }, otherVehicleIds, settings, unmapped,
    ...(layout === null ? {} : { trackDefaults: trackDefaultsOn(definition, settings, lines, layout) }),
  };
}
