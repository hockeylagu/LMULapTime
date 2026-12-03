import type { CarSetupDefinition, SetupDefinitionSetting } from '../../types/cars/setupDefinition.js';
import type { SetupWheel } from '../../types/cars/carSetup.js';
import { isNotInGarageKey, isPerRunKey, splitSetupKey } from './setupKeys.js';

/**
 * The setup builder's rules (DESIGN.md, Setup Builder): a copy of a driven, saved or file setup edited on the car's
 * setup definition. Deterministic and side-effect free: the page keeps a `BuilderState` and replaces it with these.
 */

/** Each wheel's axle compound setting: its package labels are the wheel's compound choices; never stepped itself. */
const AXLE_COMPOUND: Record<SetupWheel, string> = {
  FL: 'VM_FRONT_TIRE_COMPOUND', FR: 'VM_FRONT_TIRE_COMPOUND', RL: 'VM_REAR_TIRE_COMPOUND', RR: 'VM_REAR_TIRE_COMPOUND',
};
const AXLE_COMPOUND_KEYS = new Set(Object.values(AXLE_COMPOUND));

/** A value of the start: its position and the label it showed (and, for the start, its number of positions when known). */
export interface BuilderValue {
  position: number;
  label: string;
  /** The setting's number of positions as the start's range states it; absent when not known. */
  count?: number;
}

/** The setup the builder starts from (never changed): its values by key (no "N/A" lines) and whether it was symmetric. */
export interface BuilderStart { symmetric: boolean; values: ReadonlyMap<string, BuilderValue>; }

/** The builder's values: one position per editable key, the "Symmetric" switch, and the keys the driver has set. */
export interface BuilderState {
  symmetric: boolean;
  positions: Readonly<Record<string, number>>;
  /** Keys the driver set (a step, a reset leaves them out): a setting the start lacks is unmarked once touched. */
  touched: readonly string[];
}

/** The change of one value against the start. */
export interface BuilderChange {
  start: BuilderValue | null;
  now: BuilderValue;
  /** Now less the start's position; null without a start value. */
  steps: number | null;
  /** Differs from the start, or a setting the start lacks that the driver set. */
  changed: boolean;
  /** The start lacks the setting and the driver has not touched it: the car's default, marked as not from the source. */
  fromDefault: boolean;
}

/**
 * The builder can step a setting: more than one position, not an axle compound (its labels are the wheels' choices,
 * `compoundChoices`) and in the game's garage (`isNotInGarageKey`: never the planned stops or their fuel). The fuel and
 * virtual energy step like any other setting (driver, 2026-12-02: "the fuel can be changed for a setup").
 */
export const isBuilderEditable = (setting: Pick<SetupDefinitionSetting, 'key' | 'count'>): boolean =>
  setting.count > 1 && !AXLE_COMPOUND_KEYS.has(setting.key) && !isNotInGarageKey(setting.key);

/** A wheel's compound key (`WM_COMPOUND-W_FL`). */
export const compoundKey = (wheel: SetupWheel): string => `WM_COMPOUND-W_${wheel}`;

/** A wheel's axle compound key (`VM_FRONT_TIRE_COMPOUND` for both front wheels). */
export const axleCompoundKey = (wheel: SetupWheel): string => AXLE_COMPOUND[wheel];

/**
 * A wheel's compound choices: its axle compound setting's labels when the package gives every one ("Soft", "Medium",
 * "Wet"); null otherwise (no list for the car yet), the start's compound then kept.
 */
export function compoundChoices(definition: Pick<CarSetupDefinition, 'settings'>, wheel: SetupWheel): string[] | null {
  const setting = definition.settings.find(entry => entry.key === AXLE_COMPOUND[wheel]);
  return setting && setting.sources.every(source => source === 'package') ? setting.labels : null;
}

/** A compound label as a choice reads it: no leading wear ("98% Medium" is a used Medium), any case. */
const compoundName = (label: string): string => label.trim().replace(/^\d+(?:\.\d+)?%\s*/, '').toLowerCase();

/**
 * The choice a wheel's label names, by text (a wheel's stored position indexes the tyre set, not the list); null for a
 * label no choice names.
 */
export function matchCompound(choices: readonly string[], label: string | undefined): number | null {
  if (label === undefined) return null;
  const index = choices.findIndex(choice => compoundName(choice) === compoundName(label));
  return index < 0 ? null : index;
}

/** The definition's editable settings by key. */
export function editableSettings(definition: Pick<CarSetupDefinition, 'settings'>): Map<string, SetupDefinitionSetting> {
  return new Map(definition.settings.filter(isBuilderEditable).map(setting => [setting.key, setting]));
}

const clamp = (position: number, count: number): number => Math.min(Math.max(Math.round(position), 0), count - 1);

/** A setting's starting position: the start's (inside the range), else the car's default (the first position without one). */
const startPosition = (setting: SetupDefinitionSetting, start: BuilderStart): number =>
  clamp(start.values.get(setting.key)?.position ?? setting.defaultPosition ?? 0, setting.count);

/** The builder as it opens: every editable setting at the start's position, "Symmetric" as the start was. */
export function startBuilder(definition: Pick<CarSetupDefinition, 'settings'>, start: BuilderStart): BuilderState {
  const positions: Record<string, number> = {};
  for (const setting of editableSettings(definition).values()) positions[setting.key] = startPosition(setting, start);
  return { symmetric: start.symmetric, positions, touched: [] };
}

const PARTNER: Record<SetupWheel, SetupWheel> = { FL: 'FR', FR: 'FL', RL: 'RR', RR: 'RL' };
const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/** The same setting on the other side of the axle (`WM_CAMBER-W_FL` → `WM_CAMBER-W_FR`); null for a whole-car key. */
export function partnerKey(key: string): string | null {
  const { id, wheel } = splitSetupKey(key);
  return wheel ? `${id}-W_${PARTNER[wheel]}` : null;
}

const withTouched = (touched: readonly string[], keys: readonly string[]): string[] => [...new Set([...touched, ...keys])];

/**
 * Sets a value (inside its range); with "Symmetric" on, the other side of the axle follows. A key the builder cannot
 * change leaves the state as it is.
 */
export function setBuilderPosition(state: BuilderState, definition: Pick<CarSetupDefinition, 'settings'>, key: string, position: number): BuilderState {
  const settings = editableSettings(definition);
  const setting = settings.get(key);
  if (!setting) return state;
  const positions = { ...state.positions, [key]: clamp(position, setting.count) };
  const keys = [key];
  const partner = state.symmetric ? partnerKey(key) : null;
  const other = partner ? settings.get(partner) : undefined;
  if (partner && other) { positions[partner] = clamp(positions[key], other.count); keys.push(partner); }
  return { ...state, positions, touched: withTouched(state.touched, keys) };
}

/** Steps a value by `delta` positions (`setBuilderPosition`). */
export const stepBuilderPosition = (state: BuilderState, definition: Pick<CarSetupDefinition, 'settings'>, key: string, delta: number): BuilderState =>
  setBuilderPosition(state, definition, key, (state.positions[key] ?? 0) + delta);

/** One wheel's compound against the start. */
export interface BuilderCompoundWheel {
  /** The start's label ("98% Medium"); null when the start lacks the wheel. */
  start: string | null;
  /** The label now: the picked choice's (a plain compound name), else the start's. */
  now: string | null;
  /** The choice now: the picked one, else the one the start's label names; null when no choice names it. */
  choice: number | null;
  /** The wheel's axle has a compound list (`compoundChoices`). */
  editable: boolean;
  /** A choice is picked that the start's label does not name. */
  changed: boolean;
}

/** A wheel's compound now: a picked choice is kept under its compound key in `positions`; an unpicked wheel reads the start. */
export function builderCompound(definition: Pick<CarSetupDefinition, 'settings'>, start: BuilderStart, state: BuilderState,
  wheel: SetupWheel): BuilderCompoundWheel {
  const choices = compoundChoices(definition, wheel);
  const own = start.values.get(compoundKey(wheel))?.label ?? null;
  const startChoice = choices ? matchCompound(choices, own ?? undefined) : null;
  const pick = choices && Object.hasOwn(state.positions, compoundKey(wheel)) ? state.positions[compoundKey(wheel)] : null;
  return {
    start: own, now: pick !== null && choices ? choices[pick] : own, choice: pick ?? startChoice,
    editable: (choices?.length ?? 0) > 0, changed: pick !== null && pick !== startChoice,
  };
}

/**
 * Sets a wheel's compound to a choice of its axle's list (an index into `compoundChoices`); a choice outside the list, or a
 * wheel with no list, leaves the state as it is. Only that wheel changes: "Symmetric" does not apply to compounds. The
 * start's own compound is kept as a pick but is no change (`builderCompound`).
 */
export function setBuilderCompound(state: BuilderState, definition: Pick<CarSetupDefinition, 'settings'>, wheel: SetupWheel, choice: number): BuilderState {
  const count = compoundChoices(definition, wheel)?.length ?? 0;
  if (!Number.isInteger(choice) || choice < 0 || choice >= count) return state;
  const key = compoundKey(wheel);
  return { ...state, positions: { ...state.positions, [key]: choice }, touched: withTouched(state.touched, [key]) };
}

/**
 * Turns "Symmetric" on or off; on, every right-side value takes its left side's (front left for front right, rear left
 * for rear right). Tyre compounds are not mirrored: each wheel keeps its own.
 */
export function setBuilderSymmetric(state: BuilderState, definition: Pick<CarSetupDefinition, 'settings'>, symmetric: boolean): BuilderState {
  if (!symmetric) return { ...state, symmetric };
  const settings = editableSettings(definition);
  const positions = { ...state.positions };
  const keys: string[] = [];
  for (const key of settings.keys()) {
    const { wheel } = splitSetupKey(key);
    const partner = wheel === 'FL' || wheel === 'RL' ? partnerKey(key) : null;
    const other = partner ? settings.get(partner) : undefined;
    if (!partner || !other) continue;
    const position = clamp(positions[key], other.count);
    if (positions[partner] !== position) { positions[partner] = position; keys.push(partner); }
  }
  return { symmetric, positions, touched: withTouched(state.touched, keys) };
}

/**
 * The builder on another definition of the car (the track changed, and with it the levels the track picks): a value
 * the driver set keeps its position, clamped into the new range; the others start again from the start
 * (`startPosition`: a start outside the range is clamped and so reads as a change); a compound pick keeps its compound
 * while the axle's new list names it, else it is dropped (the wheel reads the start again). Keys the new definition
 * cannot step are dropped.
 */
export function rebaseBuilder(state: BuilderState, from: Pick<CarSetupDefinition, 'settings'>, to: Pick<CarSetupDefinition, 'settings'>,
  start: BuilderStart): BuilderState {
  const positions: Record<string, number> = {};
  for (const setting of editableSettings(to).values()) {
    const own = state.touched.includes(setting.key) ? state.positions[setting.key] : undefined;
    positions[setting.key] = own === undefined ? startPosition(setting, start) : clamp(own, setting.count);
  }
  for (const wheel of WHEELS) {
    const key = compoundKey(wheel);
    if (!Object.hasOwn(state.positions, key)) continue;
    const label = compoundChoices(from, wheel)?.[state.positions[key]];
    const choice = matchCompound(compoundChoices(to, wheel) ?? [], label);
    if (choice !== null) positions[key] = choice;
  }
  return { ...state, positions, touched: state.touched.filter(key => Object.hasOwn(positions, key)) };
}

/** Puts the given keys back to the start (a setting the start lacks back to its marked default, a compound to the start's). */
export function resetBuilderKeys(state: BuilderState, definition: Pick<CarSetupDefinition, 'settings'>, start: BuilderStart, keys: readonly string[]): BuilderState {
  const settings = editableSettings(definition);
  // A compound pick is dropped: the wheel reads the start again.
  const positions = Object.fromEntries(Object.entries(state.positions).filter(([key]) => settings.has(key) || !keys.includes(key)));
  for (const key of keys) {
    const setting = settings.get(key);
    if (setting) positions[key] = startPosition(setting, start);
  }
  return { ...state, positions, touched: state.touched.filter(key => !keys.includes(key)) };
}

/** A position's label: the start's own where the position is the start's (so an unchanged value reads as before), else the definition's. */
export function builderLabel(setting: SetupDefinitionSetting, start: BuilderStart, position: number): string {
  const own = start.values.get(setting.key);
  return own && own.position === position ? own.label : setting.labels[position] ?? `${position + 1} of ${setting.count}`;
}

/** One editable value against the start. */
export function builderChange(setting: SetupDefinitionSetting, start: BuilderStart, state: BuilderState): BuilderChange {
  const position = state.positions[setting.key] ?? startPosition(setting, start);
  const own = start.values.get(setting.key) ?? null;
  const touched = state.touched.includes(setting.key);
  return {
    start: own, now: { position, label: builderLabel(setting, start, position) },
    steps: own ? position - own.position : null,
    changed: own ? position !== own.position : touched,
    fromDefault: own === null && !touched,
  };
}

/**
 * The keys a save writes: every value changed against the start (`BuilderChange.changed`), and each wheel whose
 * compound changed (`BuilderCompoundWheel.changed`) at its choice's place in its axle's list.
 */
export function builderSettings(definition: Pick<CarSetupDefinition, 'settings'>, start: BuilderStart, state: BuilderState): Record<string, number> {
  const settings: Record<string, number> = {};
  for (const setting of editableSettings(definition).values()) {
    if (builderChange(setting, start, state).changed) settings[setting.key] = state.positions[setting.key];
  }
  for (const wheel of WHEELS) {
    const compound = builderCompound(definition, start, state, wheel);
    if (compound.changed && compound.choice !== null) settings[compoundKey(wheel)] = compound.choice;
  }
  return settings;
}

/**
 * The keys a save wrote (`settings`) at the start's positions, each compound at the choice the start's label names: what
 * writes an overwritten saved setup back as it was (the start is the saved setup as it opened). A key the start lacks, or
 * a compound no choice names, is left out: its saved value stays.
 */
export function builderRevertSettings(definition: Pick<CarSetupDefinition, 'settings'>, start: BuilderStart,
  settings: Readonly<Record<string, number>>): Record<string, number> {
  const revert: Record<string, number> = {};
  for (const key of Object.keys(settings)) {
    const wheel = WHEELS.find(entry => compoundKey(entry) === key);
    const own = start.values.get(key);
    const position = wheel ? matchCompound(compoundChoices(definition, wheel) ?? [], own?.label) : own?.position ?? null;
    if (position !== null) revert[key] = position;
  }
  return revert;
}

/** How many settings (rows: a per-wheel setting once) changed, per-run ones left out: they are never a setup change. */
export function changedSettingCount(settings: Readonly<Record<string, number>>): number {
  return new Set(Object.keys(settings).filter(key => !isPerRunKey(key)).map(key => splitSetupKey(key).id)).size;
}

/** The builder holds something to save: a value changed, or "Symmetric" switched. */
export const builderDirty = (settings: Readonly<Record<string, number>>, state: BuilderState, start: BuilderStart): boolean =>
  Object.keys(settings).length > 0 || state.symmetric !== start.symmetric;

/** The keys whose value is outside its range (none once built by these rules): a save is refused while any is. */
export function outOfRangeKeys(definition: Pick<CarSetupDefinition, 'settings'>, state: BuilderState): string[] {
  return [...editableSettings(definition).values()]
    .filter(setting => { const position = state.positions[setting.key]; return !Number.isInteger(position) || position < 0 || position >= setting.count; })
    .map(setting => setting.key);
}
