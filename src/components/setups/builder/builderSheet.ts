import type { SetupGroupId, SetupValue, SetupViewContent, SetupViewRow, SetupWheel } from '../../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition, SetupDefinitionSetting } from '../../../../shared/types/cars/setupDefinition.js';
import { builderChange, builderCompound, compoundChoices, compoundKey, editableSettings, type BuilderStart, type BuilderState } from '../../../../shared/domain/setups/setupBuilder.js';
import { captionName, isNotInGarageKey, isPerRunKey, SETUP_GROUPS, setupSettingInfo, splitSetupKey } from '../../../../shared/domain/setups/setupKeys.js';
import { isLockedSetting } from '../../../../shared/domain/setups/setupLocks.js';
import { setupViewValues } from '../../../../shared/domain/setups/setupView.js';
import { COMPOUND_ROW, METER_MIN_POSITIONS, NOT_ADJUSTABLE, SLOT_NAMES, type SheetSlot } from '../setupSheetRows.js';

/** A value's place in its range, with the start's place as a faint tick (null when the start lacks the setting). */
export interface BuilderMeter { index: number; count: number; start: number | null; }

/** One value of a builder row: an editable one (`key`), or a readout of the start. */
export interface BuilderCell {
  slot: SheetSlot;
  /** The editable key the value steps (an axle's left wheel; the right follows with "Symmetric", compounds excepted); null for a readout. */
  key: string | null;
  /** The start's label; null when the start lacks the setting. */
  startLabel: string | null;
  /** The label now. */
  label: string;
  position: number;
  /** The number of positions; null for a readout of unknown range. */
  count: number | null;
  steps: number | null;
  changed: boolean;
  /** The car's default, the start lacking the setting: marked until the driver touches it. */
  fromDefault: boolean;
  /** The label is only the position ("7 of 12"): neither the package nor a driven setup gives its text. */
  unlabeled: boolean;
  meter: BuilderMeter | null;
  title: string;
}

export interface BuilderRow {
  id: string;
  name: string;
  perRun: boolean;
  /** No value the builder can change, and one position on the car (not adjustable): hidden until "All settings". */
  fixed: boolean;
  /** A fixed setup's row its session locked (no free value): a readout, hidden until "All settings". */
  locked: boolean;
  /** A value the builder can change. */
  editable: boolean;
  layout: 'single' | 'axles' | 'wheels';
  cells: BuilderCell[];
  /** A value differs from the start (per-run ones included: never marked nor counted). */
  changed: boolean;
  fromDefault: boolean;
  /** The editable keys of the row (its reset). */
  keys: string[];
  /** The compound row: four tyres, each a dropdown of its axle's list where the car has one. */
  compound?: BuilderCompound;
}

/** The compound row's wheels: the start's labels, the labels now and the wheels the builder can change. */
export interface BuilderCompound {
  start: Partial<Record<SetupWheel, string>>;
  now: Partial<Record<SetupWheel, string>>;
  /** Wheels whose axle has a compound list: an empty list keeps the start's compounds as a readout. */
  editable: SetupWheel[];
  /** Each editable wheel's choices (its axle's list) and the one picked now, or named by the start; null when none is. */
  choices: Partial<Record<SetupWheel, { names: readonly string[]; chosen: number | null }>>;
}

export interface BuilderGroup {
  id: SetupGroupId;
  name: string;
  rows: BuilderRow[];
  /** The rows the switches hide (`visibleBuilderGroups`): named in the group's heading, so a gap never reads as missing. */
  hidden?: string[];
}

const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];
const AXLES = { F: ['FL', 'FR'], R: ['RL', 'RR'] } as const;
/** The axle compound readouts: never beside the per-wheel compound (DESIGN.md, No duplicate compounds). */
const AXLE_COMPOUNDS = new Set(['VM_FRONT_TIRE_COMPOUND', 'VM_REAR_TIRE_COMPOUND']);

/** Where a value sits, for its hover: "Front left: position 24 of 30". */
const slotPrefix = (slot: SheetSlot): string => (slot ? `${SLOT_NAMES[slot]}: ` : '');

export const DEFAULT_MARK = 'default, not from the source';

/** The hover of a value whose label is only its position. */
export const UNLABELED = 'the game\'s text for this position is not known yet';

/** The definition writes a position's label as its place alone (`SetupLabelSource` `position`) and the value reads it. */
const unlabeledAt = (setting: SetupDefinitionSetting | undefined, position: number, label: string): boolean =>
  setting?.sources[position] === 'position' && setting.labels[position] === label;

function editableCell(slot: SheetSlot, setting: SetupDefinitionSetting, start: BuilderStart, state: BuilderState): BuilderCell {
  const change = builderChange(setting, start, state);
  const place = `position ${change.now.position + 1} of ${setting.count}`;
  const from = change.start ? `; start ${change.start.label} (position ${change.start.position + 1})` : `; the starting setup lacks it: ${DEFAULT_MARK}`;
  return {
    slot, key: setting.key, startLabel: change.start?.label ?? null, label: change.now.label, position: change.now.position,
    count: setting.count, steps: change.steps, changed: change.changed, fromDefault: change.fromDefault,
    unlabeled: unlabeledAt(setting, change.now.position, change.now.label),
    meter: setting.count >= METER_MIN_POSITIONS ? { index: change.now.position, count: setting.count, start: change.start?.position ?? null } : null,
    title: `${slotPrefix(slot)}${place}${change.fromDefault || change.start ? from : ''}${unlabeledAt(setting, change.now.position, change.now.label) ? `; ${UNLABELED}` : ''}`,
  };
}

function readoutCell(slot: SheetSlot, value: SetupValue, setting: SetupDefinitionSetting | undefined): BuilderCell {
  const count = value.firstPosition === null || value.lastPosition === null ? null : value.lastPosition - value.firstPosition + 1;
  const index = value.firstPosition === null ? 0 : value.position - value.firstPosition;
  return {
    slot, key: null, startLabel: value.label, label: value.label, position: value.position, count, steps: null, changed: false, fromDefault: false,
    unlabeled: unlabeledAt(setting, value.position, value.label),
    meter: count !== null && count >= METER_MIN_POSITIONS ? { index, count, start: null } : null,
    title: `${slotPrefix(slot)}${count === null ? 'range not known' : count === 1 ? NOT_ADJUSTABLE : `position ${index + 1} of ${count}`}; not changed here`,
  };
}

const groupIndex = (id: SetupGroupId) => SETUP_GROUPS.findIndex(group => group.id === id);

interface RowDraft { id: string; groupId: SetupGroupId; name: string; keys: Set<string>; }

/**
 * Every row of the start and of the definition's editable settings, by setting id, with the start's name and group where
 * it has the row, else the game's caption the definition gives (one name whatever the builder opened on); never a setting the game's garage does not show (`isNotInGarageKey`), even when the start has it.
 */
function rowDrafts(view: SetupViewContent, editable: ReadonlyMap<string, SetupDefinitionSetting>): RowDraft[] {
  const drafts = new Map<string, RowDraft>();
  const withAxle = view.groups.some(group => group.rows.some(row => row.id === COMPOUND_ROW));
  for (const group of view.groups) {
    for (const row of group.rows) {
      if ((withAxle && AXLE_COMPOUNDS.has(row.id)) || isNotInGarageKey(row.id)) continue;
      const keys = new Set<string>([...(row.value ? [row.value.key] : []), ...Object.values(row.wheels ?? {}).map(value => value.key)]);
      drafts.set(row.id, { id: row.id, groupId: group.id, name: row.name, keys });
    }
  }
  for (const key of editable.keys()) {
    const { id } = splitSetupKey(key);
    const draft = drafts.get(id);
    if (draft) { draft.keys.add(key); continue; }
    const info = setupSettingInfo(id);
    const caption = editable.get(key)?.caption;
    drafts.set(id, { id, groupId: info.groupId, name: caption ? captionName(id, caption) : info.name, keys: new Set([key]) });
  }
  return [...drafts.values()].sort((a, b) => groupIndex(a.groupId) - groupIndex(b.groupId)
    || setupSettingInfo(a.id).order - setupSettingInfo(b.id).order || a.id.localeCompare(b.id));
}

/** A per-wheel row's layout: the four wheels when "Symmetric" is off or a side differs, else front and rear. */
function wheelLayout(cells: ReadonlyMap<SetupWheel, BuilderCell>, symmetric: boolean, editable: boolean): 'axles' | 'wheels' {
  if (editable && !symmetric) return 'wheels';
  const same = (a: SetupWheel, b: SetupWheel) => cells.get(a)?.label === cells.get(b)?.label;
  return same('FL', 'FR') && same('RL', 'RR') ? 'axles' : 'wheels';
}

/** An axle's cell: its left wheel's, changed or marked when either wheel is. */
function axleCell(slot: 'F' | 'R', cells: ReadonlyMap<SetupWheel, BuilderCell>): BuilderCell | null {
  const [left, right] = AXLES[slot];
  const first = cells.get(left) ?? cells.get(right);
  if (!first) return null;
  const other = cells.get(right);
  return { ...first, slot, changed: first.changed || (other?.changed ?? false), fromDefault: first.fromDefault || (other?.fromDefault ?? false),
    title: first.title.replace(/^[^:]+: /, `${SLOT_NAMES[slot]}: `) };
}

function buildRow(draft: RowDraft, values: ReturnType<typeof setupViewValues>, definition: Pick<CarSetupDefinition, 'settings'>,
  editable: ReadonlyMap<string, SetupDefinitionSetting>, start: BuilderStart, state: BuilderState, viewRow: SetupViewRow | undefined,
  freeKeys: readonly string[] | null): BuilderRow {
  const free = (key: string) => !isLockedSetting(key, freeKeys);
  const keys = [...draft.keys].filter(key => editable.has(key) && free(key));
  const lockedKeys = [...draft.keys].filter(key => editable.has(key) && !free(key));
  const cellFor = (key: string, slot: SheetSlot): BuilderCell | null => {
    const setting = editable.get(key);
    // A value the fixed setup locks reads as it is now, with no control.
    if (setting) return free(key) ? editableCell(slot, setting, start, state) : { ...editableCell(slot, setting, start, state), key: null };
    const value = values.get(key)?.value;
    return value ? readoutCell(slot, value, definition.settings.find(entry => entry.key === key)) : null;
  };
  let layout: BuilderRow['layout'] = 'single';
  let cells: BuilderCell[];
  let compound: BuilderRow['compound'];
  let compoundChanged = false;
  if (draft.id === COMPOUND_ROW) {
    compound = { start: {}, now: {}, editable: [], choices: {} };
    for (const wheel of WHEELS) {
      const value = viewRow?.wheels?.[wheel];
      const wheelNow = builderCompound(definition, start, state, wheel);
      if (value) compound.start[wheel] = value.label;
      const now = wheelNow.changed ? wheelNow.now : value?.label;
      if (now) compound.now[wheel] = now;
      const names = compoundChoices(definition, wheel);
      if (!free(compoundKey(wheel))) lockedKeys.push(compoundKey(wheel));
      else if (wheelNow.editable && names) { compound.editable.push(wheel); compound.choices[wheel] = { names, chosen: wheelNow.choice }; keys.push(compoundKey(wheel)); }
      compoundChanged ||= wheelNow.changed;
    }
    cells = [];
  } else if (draft.id.startsWith('WM_')) {
    const byWheel = new Map<SetupWheel, BuilderCell>();
    for (const wheel of WHEELS) { const cell = cellFor(`${draft.id}-W_${wheel}`, wheel); if (cell) byWheel.set(wheel, cell); }
    layout = wheelLayout(byWheel, state.symmetric, keys.length > 0);
    cells = layout === 'wheels' ? WHEELS.flatMap(wheel => byWheel.get(wheel) ?? [])
      : (['F', 'R'] as const).flatMap(slot => axleCell(slot, byWheel) ?? []);
  } else {
    const cell = cellFor(draft.id, null);
    cells = cell ? [cell] : [];
  }
  const editableRow = keys.length > 0;
  return {
    id: draft.id, name: draft.name, perRun: isPerRunKey(draft.id), editable: editableRow, layout, cells, compound, keys,
    fixed: !editableRow && compound === undefined && cells.every(cell => cell.count === 1), locked: !editableRow && lockedKeys.length > 0,
    changed: compoundChanged || cells.some(cell => cell.changed), fromDefault: cells.some(cell => cell.fromDefault),
  };
}

/**
 * The builder's sheet: the start's rows and the definition's editable settings, in garage order. An editable value
 * reads its position now against the start (`builderChange`); a value the definition does not let the builder change
 * is a readout of the start, and so is one a fixed setup locks (`freeKeys`: its session's free keys, null when open). A
 * per-wheel row is front and rear while "Symmetric" is on, the four wheels while it is off.
 */
export function buildBuilderSheet(definition: Pick<CarSetupDefinition, 'settings'>, view: SetupViewContent, start: BuilderStart,
  state: BuilderState, freeKeys: readonly string[] | null = null): BuilderGroup[] {
  const editable = editableSettings(definition);
  const values = setupViewValues(view);
  const viewRows = new Map(view.groups.flatMap(group => group.rows.map(row => [row.id, row] as const)));
  const groups: BuilderGroup[] = [];
  for (const draft of rowDrafts(view, editable)) {
    const row = buildRow(draft, values, definition, editable, start, state, viewRows.get(draft.id), freeKeys);
    if (row.cells.length === 0 && !row.compound) continue;
    let group = groups.find(entry => entry.id === draft.groupId);
    if (!group) groups.push(group = { id: draft.groupId, name: SETUP_GROUPS.find(entry => entry.id === draft.groupId)?.name ?? draft.groupId, rows: [] });
    group.rows.push(row);
  }
  return groups;
}

export interface BuilderFilter { allSettings: boolean; changesOnly: boolean; }

/**
 * The rows the switches leave: rows not adjustable on the car or locked by a fixed setup with "All settings", only
 * changed rows with "Changes only". A group keeps the names of the rows "All settings" would show (`hidden`).
 */
export function visibleBuilderGroups(groups: readonly BuilderGroup[], { allSettings, changesOnly }: BuilderFilter): BuilderGroup[] {
  const shown = (row: BuilderRow) => allSettings || !(row.fixed || row.locked);
  return groups
    .map(group => {
      const rows = group.rows.filter(row => shown(row) && (!changesOnly || row.changed));
      const hidden = changesOnly ? [] : group.rows.filter(row => !shown(row)).map(row => row.name);
      return { ...group, rows, ...(hidden.length ? { hidden } : {}) };
    })
    .filter(group => group.rows.length > 0);
}

/**
 * The start's values (no "N/A" lines: a view leaves them out) and symmetry, as the builder compares against them. With
 * `ownRanges` (a driven setup, whose recording states its ranges) each value carries its number of positions; a file's
 * or saved setup's ranges come from the car's driven setups, not from it, and are left out.
 */
export function builderStartOf(view: SetupViewContent, ownRanges = false): BuilderStart {
  return {
    symmetric: view.symmetric,
    values: new Map([...setupViewValues(view).values()].map(({ value }) => {
      const { position, label, firstPosition, lastPosition } = value;
      const known = ownRanges && firstPosition !== null && lastPosition !== null;
      return [value.key, known ? { position, label, count: lastPosition - firstPosition + 1 } : { position, label }];
    })),
  };
}
