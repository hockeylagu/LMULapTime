import type { Database } from 'better-sqlite3';
import type { SetupDefinition } from '../../../shared/packageContract/index.js';
import type { CarSetupDefinition } from '../../../shared/types/cars/setupDefinition.js';
import type { SetupWheel } from '../../../shared/types/cars/carSetup.js';
import { axleCompoundKey, compoundChoices, compoundKey, isBuilderEditable, matchCompound } from '../../../shared/domain/setups/setupBuilder.js';
import { buildCarDefinition, pickCarDefinitions, type PickedDefinition } from '../../setups/carDefinition.js';
import type { StoredLabel } from '../../setups/definitionLabels.js';
import type { SetupLines, SvmCar, SvmSetting } from '../../setups/svmReader.js';
import { resolveCarId } from '../sessionSummaries/carDetailQueries.js';

/** The label of a setting the car does not have, in a setup file as in telemetry. */
const NOT_AVAILABLE = 'N/A';

const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/** The definitions picked per car, once per package load (the list is replaced, never changed, when the package changes). */
const picks = new WeakMap<readonly SetupDefinition[], Map<string, PickedDefinition>>();

function pickedFor(definitions: readonly SetupDefinition[], carId: string): PickedDefinition | undefined {
  let picked = picks.get(definitions);
  if (!picked) picks.set(definitions, picked = pickCarDefinitions(definitions));
  return picked.get(carId);
}

/**
 * Every label the car's driven setups showed, by key: each (position, label, number of positions, caption) once, from the setups of runs with laps in
 * sessions of the car (as `queryCarSetups` counts them), ordered by position.
 */
export function readCarStoredLabels(db: Database, car: SvmCar): Map<string, StoredLabel[]> {
  const rows = db.prepare(`SELECT DISTINCT c.setting_key key,c.position,c.label,c.last_position-c.first_position+1 count,c.caption FROM car_setup_settings c
    WHERE c.setup_id IN (SELECT f.setup_id FROM telemetry_file_setups f JOIN telemetry_metadata t ON t.filename=f.filename
      JOIN session_summary_facts s ON s.session_id=t.matched_session_id
      WHERE s.car_class=? AND s.car_type=? AND s.laps_count>0 AND t.laps_count>0 AND f.setup_id IS NOT NULL)
    ORDER BY c.setting_key,c.position,c.label,count,c.caption`).all(car.carClass, car.model) as Array<StoredLabel & { key: string }>;
  const labels = new Map<string, StoredLabel[]>();
  for (const row of rows) labels.set(row.key, [...(labels.get(row.key) ?? []), { position: row.position, label: row.label, count: row.count, caption: row.caption }]);
  return labels;
}

/**
 * A car's setup definition (`GET /api/cars/:id/setup-definition`): the package's definition the car takes
 * (`pickCarDefinitions`) with the levels the track picks on `layout` (a layout key; none: the base lists) and its
 * labels from the package and the car's stored setups (`buildCarDefinition`); null for an id that names no car, or a
 * car no definition serves (no package, a mod).
 */
export function queryCarSetupDefinition(db: Database, id: string, definitions: readonly SetupDefinition[],
  layout: string | null = null): CarSetupDefinition | null {
  const car = resolveCarId(db, id);
  const picked = car ? pickedFor(definitions, id) : undefined;
  return car && picked ? buildCarDefinition(id, picked, readCarStoredLabels(db, car), layout) : null;
}

const WHEEL_NAMES: Record<SetupWheel, string> = { FL: 'front left', FR: 'front right', RL: 'rear left', RR: 'rear right' };
const axleName = (wheel: SetupWheel): string => (wheel === 'FL' || wheel === 'FR' ? 'front' : 'rear');

/**
 * Built compound picks (`WM_COMPOUND-W_FL`: a place in the axle's list) moved from the definition they were built on
 * (`from`) to the one a save is checked against (`to`, on the saved setup's circuit), by the compound's name
 * (`matchCompound`); the plain message naming the compound and the circuit (`circuitName`) when `to`'s list lacks it.
 */
export function moveCompoundPicks(settings: Readonly<Record<string, number>>, from: CarSetupDefinition, to: CarSetupDefinition,
  circuitName: string): { settings: Record<string, number> } | { error: string } {
  const next = { ...settings };
  for (const wheel of WHEELS) {
    const key = compoundKey(wheel);
    if (!Object.hasOwn(settings, key)) continue;
    const built = compoundChoices(from, wheel) ?? [];
    const label = built[settings[key]];
    if (label === undefined) return { error: `"${key}" must be a compound from 0 to ${built.length - 1}.` };
    const choices = compoundChoices(to, wheel) ?? [];
    const choice = matchCompound(choices, label);
    if (choice === null) {
      return { error: `${label} (${WHEEL_NAMES[wheel]} tyre) is not a compound of this car at ${circuitName}: there its ${axleName(wheel)} compounds are ${choices.join(', ') || 'not known'}.` };
    }
    next[key] = choice;
  }
  return { settings: next };
}

/** Lines with the builder's values applied, or the plain message that says why they cannot be. */
export type BuiltLines = { lines: SetupLines } | { error: string };

/**
 * Applies positions by key over a setup's lines (a source or a saved setup; it is not changed): each key must be one
 * the builder can change on the car (`isBuilderEditable`) at a whole position inside its range. A position the line
 * already has keeps the line's label (so an unchanged value reads as before); another takes the definition's. A
 * wheel's compound (`WM_COMPOUND-W_FL`) is a place in its axle's compound list (`compoundChoices`), written as that
 * choice's label; an axle whose two wheels then name one choice (`matchCompound`) gets it on its axle line too, an axle
 * with no wheel picked keeps its line. Every other line, "N/A" ones included, is kept as it is.
 */
export function applyBuiltSettings(lines: SetupLines, settings: Readonly<Record<string, number>>, definition: CarSetupDefinition,
  symmetric?: boolean): BuiltLines {
  const known = new Map(definition.settings.filter(isBuilderEditable).map(setting => [setting.key, setting]));
  const next = new Map<string, SvmSetting>(lines.settings);
  const pickedWheels: SetupWheel[] = [];
  for (const [key, position] of Object.entries(settings)) {
    const wheel = WHEELS.find(entry => compoundKey(entry) === key);
    if (wheel) {
      const choices = compoundChoices(definition, wheel);
      if (!choices?.length) return { error: `"${key}": the car's setup definition has no tyre compound list.` };
      if (!Number.isSafeInteger(position) || position < 0 || position >= choices.length) {
        return { error: `"${key}" must be a compound from 0 to ${choices.length - 1}.` };
      }
      next.set(key, { index: position, label: choices[position] });
      pickedWheels.push(wheel);
      continue;
    }
    const setting = known.get(key);
    if (!setting) return { error: `"${key}" is not a setting the setup builder can change on this car.` };
    if (!Number.isSafeInteger(position) || position < 0 || position >= setting.count) {
      return { error: `"${key}" must be a position from 0 to ${setting.count - 1}.` };
    }
    const line = lines.settings.get(key);
    const keep = line && line.index === position && line.label !== NOT_AVAILABLE;
    next.set(key, { index: position, label: keep ? line.label : setting.labels[position] });
  }
  for (const [left, right] of [['FL', 'FR'], ['RL', 'RR']] as const) {
    if (!pickedWheels.includes(left) && !pickedWheels.includes(right)) continue;
    const choices = compoundChoices(definition, left) ?? [];
    const choice = matchCompound(choices, next.get(compoundKey(left))?.label);
    if (choice !== null && choice === matchCompound(choices, next.get(compoundKey(right))?.label)) {
      next.set(axleCompoundKey(left), { index: choice, label: choices[choice] });
    }
  }
  return { lines: { symmetric: symmetric ?? lines.symmetric, settings: next } };
}
