// Copied from LMUTrackPipeline/shared/contract/setups.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * `vehicles/setups.json` (docs/PACKAGE_FORMAT.md#car-setups): the garage settings of every car as its physics file (HDV) defines them, and the
 * setup lines its upgrade levels override. Positions count from 0; a setting's labels are its physics file's Special positions in file order,
 * then the other positions the game data gives a text for, ascending. A label's
 * position is not checked against `count`, nor a default against the range: files do both (a Range of 0 positions with a Special at 0).
 */
import type {Obj} from './strict.js';
import {array, count, exactKeys, finite, knownKeys, orderedKeys, record, text} from './strict.js';

/**
 * A position with its text: the text the garage shows, a Special's label and suffix as written, else the text the cars' shipped setup (.svm)
 * files show for that position, directly or by a value rule they confirm (null only for a Special with an empty label and no shipped text),
 * and the tooth counts a gear position assigns.
 */
export interface Label {position: number; text: string | null; teeth?: number[]}

/**
 * One garage setting, `[section] <name>Range / <name>Setting / <name>Special` of the physics file. `first`, `step` and `count` are the Range
 * triple (null without one); `default` is the Setting position (null without one).
 */
export interface SetupSetting {section: string; name: string; first: number | null; step: number | null; count: number | null; default: number | null; labels: Label[]}

/** What one upgrade level's lines change in one setting: a new Range, a new default (`=`) or a lowered one (`-=`, negative), Special labels. */
export interface SetupOverride {section: string; name: string; range?: [number, number, number]; default?: number; defaultShift?: number; labels?: Label[]}

/**
 * An upgrade level (`UpgradeType` / `UpgradeLevel`, `index` its 0-based place in the type) that overrides setup lines. `circuits` is null for a
 * level the driver picks in the garage. A level the game sets per track has the layout keys it is set on (one or more, code-unit sorted; each in
 * at most one level of its type); a layout without a level of that type uses the base settings.
 */
export interface UpgradeLevel {type: string; level: string; index: number; circuits: string[] | null; overrides: SetupOverride[]}

/**
 * A setup the game's garage loads for a car on a track, from the default setup map its VEH files name (`DefaultSetupForTrack.json`, the
 * Oreca 07 ELMS car's `DefaultSetupForTrackELMS.json`): `kind` "game" (its "default" column) or
 * "coachDave" (its "cda" column, Coach Dave Academy's race setups); `setup` the setup file's name without `.svm`. `circuits` are the layouts
 * it is named for (code-unit sorted; a layout in at most one entry of its kind), or null for the file's "Default" entry, which applies on any
 * layout no entry of its kind names (at most one per kind). `positions` maps `SECTION.Name` to a position of that setting, for every line of
 * the file whose setting the definition has, in settings order (the file's per-wheel compound lines as the axle compound settings); the file
 * was saved with the track's upgrade levels applied.
 */
export interface TrackDefault {kind: 'game' | 'coachDave'; setup: string; circuits: string[] | null; positions: Record<string, number>}
export const TRACK_DEFAULT_KINDS = ['game', 'coachDave'] as const;

/** The settings of the cars (vehicle ids) that use one physics file and upgrades file in one car package. */
export interface SetupDefinition {car: string; physics: string; upgrades: string | null; vehicleIds: string[]; settings: SetupSetting[]; upgradeLevels: UpgradeLevel[]; trackDefaults: TrackDefault[]}

export interface VehicleSetups {setups: SetupDefinition[]}

/**
 * Upgrade lines LMU's public Balance of Performance books give in full, which the app takes from those books and the package leaves out (user
 * 2026-12-02: "drop what is fully in the bop, keep the rest in the package"): the tyre compound lines of "AI Tweaks" levels (the hypercars'
 * dry compounds per track) and every level of the "Fuel tank capacity" type (the LMP2 WEC tank). Types match without case, as the game's do.
 */
const BOP_COMPOUND_TYPES = ['ai tweaks'], BOP_COMPOUND_SETTINGS = ['FrontTireCompound', 'RearTireCompound'], BOP_LEVEL_TYPES = ['fuel tank capacity'];
/** Whether the BoP books cover a whole level of this type (`line` null) or one of its lines. */
export function coveredByBop(type: string, line: {section: string; name: string} | null): boolean {
  const key = type.toLowerCase();
  if (BOP_LEVEL_TYPES.includes(key)) return true;
  return line !== null && BOP_COMPOUND_TYPES.includes(key) && line.section === 'GENERAL' && BOP_COMPOUND_SETTINGS.includes(line.name);
}

const byCodeUnit = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

const MAX_DEFINITIONS = 512, MAX_SETTINGS = 1024, MAX_LABELS = 4096, MAX_LEVELS = 1024, MAX_IDS = 4096;
const LAYOUT = /^[a-z0-9_]{1,64}$/;
const NAME = /^\w{1,64}$/, SECTION = /^[A-Za-z0-9_ ]{1,64}$/, FILE = /^[\w .()+-]{1,128}\.(?:hdv|ini)$/i, VEHICLE_ID = /^[A-Z0-9_.+-]{1,64}$/;

/** A position text: a non-empty string of at most 256 characters (it may be only spaces, as the file writes it), or null. */
function labelText(value: unknown, what: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !value.length || value.length > 256) throw Error(`${what}: expected null or a label of 1 to 256 characters`);
  return value;
}

const integer = (value: unknown, what: string) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw Error(`${what}: expected an integer`);
  return value;
};
const nullable = <T>(value: unknown, parse: (value: unknown, what: string) => T, what: string): T | null => value === null ? null : parse(value, what);

function parseLabels(value: unknown, what: string): Label[] {
  const labels = array(value, what, MAX_LABELS).map((item, i) => {
    const at = `${what}[${i}]`, row = record(item, at);
    orderedKeys(row, row.teeth === undefined ? ['position', 'text'] : ['position', 'text', 'teeth'], at);
    const label: Label = {position: count(row.position, `${at}.position`, 100_000), text: labelText(row.text, `${at}.text`)};
    if (row.teeth !== undefined) {
      const teeth = array(row.teeth, `${at}.teeth`, 8);
      if (teeth.length < 2) throw Error(`${at}.teeth: expected at least two tooth counts`);
      label.teeth = teeth.map((n, j) => { const c = count(n, `${at}.teeth[${j}]`, 1000); if (!c) throw Error(`${at}.teeth[${j}]: must be positive`); return c; });
    }
    return label;
  });
  if (new Set(labels.map(label => label.position)).size !== labels.length) throw Error(`${what}: repeated position`);
  return labels;
}

function parseSetting(value: unknown, what: string): SetupSetting {
  const row = record(value, what);
  orderedKeys(row, ['section', 'name', 'first', 'step', 'count', 'default', 'labels'], what);
  const section = text(row.section, `${what}.section`, 64), name = text(row.name, `${what}.name`, 64);
  if (!SECTION.test(section) || !NAME.test(name)) throw Error(`${what}: invalid section or name`);
  const first = nullable(row.first, finite, `${what}.first`), step = nullable(row.step, finite, `${what}.step`);
  const positions = nullable(row.count, (v, w) => count(v, w, 100_000), `${what}.count`);
  if ((first === null) !== (step === null) || (first === null) !== (positions === null)) throw Error(`${what}: first, step and count are all set or all null`);
  return {section, name, first, step, count: positions, default: nullable(row.default, integer, `${what}.default`), labels: parseLabels(row.labels, `${what}.labels`)};
}

function parseOverride(value: unknown, what: string): SetupOverride {
  const row = record(value, what);
  knownKeys(row, ['section', 'name'], ['range', 'default', 'defaultShift', 'labels'], what);
  const keys = Object.keys(row), order = ['section', 'name', 'range', 'default', 'defaultShift', 'labels'].filter(key => keys.includes(key));
  orderedKeys(row, order, what);
  if (keys.length === 2) throw Error(`${what}: overrides nothing`);
  if (row.default !== undefined && row.defaultShift !== undefined) throw Error(`${what}: default and defaultShift together`);
  const section = text(row.section, `${what}.section`, 64), name = text(row.name, `${what}.name`, 64);
  if (!SECTION.test(section) || !NAME.test(name)) throw Error(`${what}: invalid section or name`);
  const override: SetupOverride = {section, name};
  if (row.range !== undefined) {
    const range = array(row.range, `${what}.range`, 3);
    if (range.length !== 3) throw Error(`${what}.range: expected (first, step, count)`);
    override.range = [finite(range[0], `${what}.range[0]`), finite(range[1], `${what}.range[1]`), count(range[2], `${what}.range[2]`, 100_000)];
  }
  if (row.default !== undefined) override.default = integer(row.default, `${what}.default`);
  if (row.defaultShift !== undefined) override.defaultShift = integer(row.defaultShift, `${what}.defaultShift`);
  if (row.labels !== undefined) override.labels = parseLabels(row.labels, `${what}.labels`);
  return override;
}

function parseLevel(value: unknown, what: string): UpgradeLevel {
  const row = record(value, what);
  orderedKeys(row, ['type', 'level', 'index', 'circuits', 'overrides'], what);
  const overrides = array(row.overrides, `${what}.overrides`, MAX_SETTINGS).map((item, i) => parseOverride(item, `${what}.overrides[${i}]`));
  if (!overrides.length) throw Error(`${what}.overrides: a level is published only when it overrides a setup line`);
  const keys = overrides.map(o => `${o.section}\u0000${o.name}`);
  if (new Set(keys).size !== keys.length) throw Error(`${what}.overrides: repeated setting`);
  const circuits = nullable(row.circuits, (v, w) => array(v, w, 64).map((key, i) => {
    const layout = text(key, `${w}[${i}]`, 64);
    if (!LAYOUT.test(layout)) throw Error(`${w}[${i}]: invalid layout key`);
    return layout;
  }), `${what}.circuits`);
  if (circuits !== null) {
    if (!circuits.length) throw Error(`${what}.circuits: a track-picked level applies to at least one layout`);
    if (circuits.some((key, i) => i > 0 && !(circuits[i - 1] < key))) throw Error(`${what}.circuits: not sorted and unique`);
  }
  const type = text(row.type, `${what}.type`, 128);
  if (coveredByBop(type, null) || overrides.some(o => coveredByBop(type, o))) throw Error(`${what}: carries lines the BoP books cover (${type})`);
  return {type, level: text(row.level, `${what}.level`, 128), index: count(row.index, `${what}.index`, 10_000), circuits, overrides};
}

function parseDefinition(value: unknown, what: string): SetupDefinition {
  const row = record(value, what);
  orderedKeys(row, ['car', 'physics', 'upgrades', 'vehicleIds', 'settings', 'upgradeLevels', 'trackDefaults'], what);
  const car = text(row.car, `${what}.car`, 128), physics = text(row.physics, `${what}.physics`, 128);
  const upgrades = nullable(row.upgrades, (v, w) => text(v, w, 128), `${what}.upgrades`);
  if (!FILE.test(physics) || !/\.hdv$/i.test(physics) || (upgrades !== null && (!FILE.test(upgrades) || !/\.ini$/i.test(upgrades)))) throw Error(`${what}: invalid physics or upgrades file name`);
  const vehicleIds = array(row.vehicleIds, `${what}.vehicleIds`, MAX_IDS).map((id, i) => {
    const value = text(id, `${what}.vehicleIds[${i}]`, 64);
    if (!VEHICLE_ID.test(value)) throw Error(`${what}.vehicleIds[${i}]: invalid vehicle id`);
    return value;
  });
  if (!vehicleIds.length) throw Error(`${what}.vehicleIds: serves no vehicle`);
  // Code-unit order, as the catalog sorts its vehicle ids.
  if (vehicleIds.some((id, i) => i > 0 && !(vehicleIds[i - 1] < id))) throw Error(`${what}.vehicleIds: not sorted and unique`);
  const settings = array(row.settings, `${what}.settings`, MAX_SETTINGS).map((item, i) => parseSetting(item, `${what}.settings[${i}]`));
  const keys = settings.map(s => `${s.section}\u0000${s.name}`);
  if (new Set(keys).size !== keys.length) throw Error(`${what}.settings: repeated setting`);
  const upgradeLevels = array(row.upgradeLevels, `${what}.upgradeLevels`, MAX_LEVELS).map((item, i) => parseLevel(item, `${what}.upgradeLevels[${i}]`));
  // A type's levels are all garage levels or all track-picked, and a layout is in at most one level of a type.
  const types = new Map<string, {picked: boolean; layouts: Set<string>}>();
  for (const [i, level] of upgradeLevels.entries()) {
    const seen = types.get(level.type) ?? {picked: level.circuits !== null, layouts: new Set<string>()};
    types.set(level.type, seen);
    if (seen.picked !== (level.circuits !== null)) throw Error(`${what}.upgradeLevels[${i}]: type mixes garage and track-picked levels`);
    for (const key of level.circuits ?? []) {
      if (seen.layouts.has(key)) throw Error(`${what}.upgradeLevels[${i}]: layout ${key} in two levels of its type`);
      seen.layouts.add(key);
    }
  }
  const trackDefaults = array(row.trackDefaults, `${what}.trackDefaults`, MAX_LEVELS).map((item, i) => parseTrackDefault(item, `${what}.trackDefaults[${i}]`, settings));
  // Sorted by kind, the "Default" entry first, then setup name; a layout in at most one entry of its kind, at most one "Default" per kind.
  const sortKey = (d: TrackDefault) => [TRACK_DEFAULT_KINDS.indexOf(d.kind), d.circuits === null ? 0 : 1, d.setup] as const;
  for (let i = 1; i < trackDefaults.length; i++) {
    const a = sortKey(trackDefaults[i - 1]), b = sortKey(trackDefaults[i]);
    if ((a[0] - b[0] || a[1] - b[1] || byCodeUnit(a[2], b[2])) >= 0) throw Error(`${what}.trackDefaults[${i}]: not sorted by kind, Default first and setup, or repeated`);
  }
  for (const kind of TRACK_DEFAULT_KINDS) {
    const ofKind = trackDefaults.filter(d => d.kind === kind), layouts = ofKind.flatMap(d => d.circuits ?? []);
    if (ofKind.filter(d => d.circuits === null).length > 1) throw Error(`${what}.trackDefaults: two ${kind} Default entries`);
    if (new Set(layouts).size !== layouts.length) throw Error(`${what}.trackDefaults: a layout in two ${kind} entries`);
  }
  return {car, physics, upgrades, vehicleIds, settings, upgradeLevels, trackDefaults};
}

function parseTrackDefault(value: unknown, what: string, settings: SetupSetting[]): TrackDefault {
  const row = record(value, what);
  orderedKeys(row, ['kind', 'setup', 'circuits', 'positions'], what);
  const kind = text(row.kind, `${what}.kind`, 16) as TrackDefault['kind'];
  if (!TRACK_DEFAULT_KINDS.includes(kind)) throw Error(`${what}.kind: expected game or coachDave`);
  const setup = text(row.setup, `${what}.setup`, 128);
  if (!/^[\w .()+-]{1,128}$/.test(setup)) throw Error(`${what}.setup: invalid setup file name`);
  const circuits = nullable(row.circuits, (v, w) => array(v, w, 64).map((key, i) => {
    const layout = text(key, `${w}[${i}]`, 64);
    if (!LAYOUT.test(layout)) throw Error(`${w}[${i}]: invalid layout key`);
    return layout;
  }), `${what}.circuits`);
  if (circuits !== null && (!circuits.length || circuits.some((key, i) => i > 0 && !(circuits[i - 1] < key)))) throw Error(`${what}.circuits: empty, or not sorted and unique`);
  const rows = record(row.positions, `${what}.positions`), index = new Map(settings.map((s, i) => [`${s.section}.${s.name}`, i]));
  const positions: Record<string, number> = {};
  let last = -1;
  for (const [key, position] of Object.entries(rows)) {
    const at = index.get(key);
    if (at === undefined) throw Error(`${what}.positions.${key}: not a setting of this definition`);
    if (at <= last) throw Error(`${what}.positions.${key}: not in settings order`);
    last = at;
    const n = count(position, `${what}.positions.${key}`, 100_000), limit = settings[at].count;
    if (limit !== null && n >= limit) throw Error(`${what}.positions.${key}: position ${n} outside the setting's ${limit}`);
    positions[key] = n;
  }
  if (!Object.keys(positions).length) throw Error(`${what}.positions: sets no setting`);
  return {kind, setup, circuits, positions};
}

/** `vehicles/setups.json`: `{setups}`, sorted by car, physics file and upgrades file (code-unit order). Which vehicle ids it covers is a package check (vehicleSetupProblems). */
export function parseSetups(value: unknown): VehicleSetups {
  const payload: Obj = record(value, 'vehicle setups');
  exactKeys(payload, ['setups'], 'vehicle setups');
  const setups = array(payload.setups, 'vehicle setups.setups', MAX_DEFINITIONS).map((item, i) => parseDefinition(item, `vehicle setups.setups[${i}]`));
  const order = setups.map(s => [s.car, s.physics, s.upgrades ?? ''] as const);
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1], b = order[i];
    // Code-unit order (not localeCompare, which depends on the runtime's ICU data), as vehicleIds are sorted.
    const cmp = byCodeUnit(a[0], b[0]) || byCodeUnit(a[1], b[1]) || byCodeUnit(a[2], b[2]);
    if (cmp >= 0) throw Error(`vehicle setups.setups[${i}]: not sorted by car, physics and upgrades, or repeated`);
  }
  return {setups};
}

/** How setups fail to cover a catalog: every vehicle id of a record is in exactly one setup definition, and no definition names another id. */
export function vehicleSetupProblems(setups: VehicleSetups, catalog: {vehicles: Array<{vehicleIds: string[]}>}): string[] {
  const ids = new Set(catalog.vehicles.flatMap(row => row.vehicleIds)), seen = new Map<string, number>(), problems: string[] = [];
  for (const definition of setups.setups) for (const id of definition.vehicleIds) seen.set(id, (seen.get(id) ?? 0) + 1);
  for (const id of ids) if (seen.get(id) !== 1) problems.push(`vehicle ${id} is in ${seen.get(id) ?? 0} setup definitions`);
  for (const id of seen.keys()) if (!ids.has(id)) problems.push(`setup vehicle ${id} is not a catalog vehicle`);
  return problems;
}
