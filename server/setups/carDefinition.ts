import type { SetupDefinition, SetupOverride, SetupSetting } from '../../shared/packageContract/index.js';
import type { CarSetupDefinition, SetupDefinitionSetting, SetupDefinitionUnmapped } from '../../shared/types/cars/setupDefinition.js';
import { setupRake } from '../../shared/domain/setups/setupReading.js';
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

/** The settings whose Range values are the game's stiffness numbers, so one step can be read as a share. */
const STIFFNESS = new Set(['Spring', 'FrontAntiSway', 'RearAntiSway']);

/**
 * One step of a spring or anti-roll bar as a share of the middle of its range, in percent, from the Range values; a
 * first value of 0 is a bar's "Detached" position and is left out. Undefined for other settings or a range without
 * values.
 */
function clickPercent(setting: SetupSetting): number | undefined {
  if (!STIFFNESS.has(setting.name) || setting.first === null || setting.step === null || setting.count === null || setting.count < 2) return undefined;
  const low = setting.first > 0 ? setting.first : setting.first + setting.step;
  const high = setting.first + setting.step * (setting.count - 1);
  return low > 0 && setting.step > 0 ? Math.round((100 * setting.step) / ((low + high) / 2)) : undefined;
}

/**
 * The positions the game's own setups give a setting across the car's tracks (`trackDefaults` of kind "game"), clamped
 * into its range: the lowest, the highest, and the one on `layout` (the setup naming the layout, else the "Default"
 * entry the game loads on any other; null without a layout). Undefined when no game setup sets it.
 */
function gameTracks(definition: Pick<SetupDefinition, 'trackDefaults'>, setting: SetupSetting, count: number,
  layout: string | null): { min: number; max: number; here: number | null } | undefined {
  const line = `${setting.section}.${setting.name}`;
  const game = definition.trackDefaults.filter(entry => entry.kind === 'game');
  const at = (entry: SetupDefinition['trackDefaults'][number] | undefined) => {
    const position = entry?.positions[line];
    return position === undefined ? null : Math.min(position, count - 1);
  };
  const positions = game.map(at).filter((position): position is number => position !== null);
  if (!positions.length) return undefined;
  const here = layout === null ? null
    : at(game.find(entry => entry.circuits?.includes(layout)) ?? game.find(entry => entry.circuits === null));
  return { min: Math.min(...positions), max: Math.max(...positions), here };
}

/**
 * The rake (`setupRake`) of each of the game's own track setups of the car, its positions placed on the built settings
 * (`lines`: each key's setup line), clamped into their ranges: the lowest and the highest. Undefined when none states
 * its heights.
 */
function gameRake(definition: Pick<SetupDefinition, 'trackDefaults'>, settings: readonly SetupDefinitionSetting[],
  lines: ReadonlyMap<string, string>): { min: number; max: number } | undefined {
  const rakes = definition.trackDefaults.filter(entry => entry.kind === 'game').map(entry => {
    const positions: Record<string, number> = {};
    for (const setting of settings) {
      const position = entry.positions[lines.get(setting.key) ?? ''];
      if (position !== undefined) positions[setting.key] = Math.min(position, setting.count - 1);
    }
    return setupRake(settings, positions);
  }).filter((rake): rake is number => rake !== null);
  return rakes.length ? { min: Math.min(...rakes), max: Math.max(...rakes) } : undefined;
}

/**
 * A car's definition as the builder reads it: every setting with a count and an app key (`definitionSettingKey`; a key
 * two settings map to keeps the first with a count), each position's text from `positionLabels` with the car's stored
 * labels of that key (`stored`), and the game's caption the stored setups give it. The garage upgrade types that matter
 * apply their first level (`firstLevelOverrides`); on a `layout`, the levels the track picks there (`trackOverrides`),
 * then what the BoP book in force at `epochMs` sets there (`bopOverrides`: Hypercar compounds, LMP2 fuel tank). Each
 * setting carries where the game's own track setups put it (`gameTracks`) and, for springs and bars, the size of one
 * step (`clickPercent`); the definition, the rake the game's setups take (`gameRake`).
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
    const tracks = gameTracks(definition, setting, count, layout);
    const click = clickPercent(setting);
    settings.push({ key, count, defaultPosition, ...positionLabels(setting, count, recorded), ...(caption ? { caption } : {}),
      ...(tracks ? { gameTracks: tracks } : {}), ...(click === undefined ? {} : { clickPercent: click }) });
  }
  const rake = gameRake(definition, settings, lines);
  return {
    carId, source: { car: definition.car, physics: definition.physics, upgrades: definition.upgrades }, otherVehicleIds, settings, unmapped,
    ...(rake ? { gameRake: rake } : {}),
  };
}
