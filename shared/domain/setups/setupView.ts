import type { CarSetupGear, CarSetupSetting, SetupGroupId, SetupValue, SetupViewContent, SetupViewRow, SetupWheel } from '../../types/cars/carSetup.js';
import { captionName, isPerRunKey, SETUP_GROUPS, setupSettingInfo, splitSetupKey } from './setupKeys.js';

/** A setting a view is built from: a stored one, or a setup file's line whose range may be unknown (both ends null). */
export type SetupViewSetting = Omit<CarSetupSetting, 'firstPosition' | 'lastPosition'> & Pick<SetupValue, 'firstPosition' | 'lastPosition'>;

/** What a view is built from: a stored setup (`CarSetupRecord`), or a setup file read with the car's ranges. */
export interface SetupViewSource {
  symmetric: boolean;
  settings: readonly SetupViewSetting[];
  gears: CarSetupGear[];
}

/**
 * A game label as the app writes it: a space before an opening bracket and none inside the closing one, as the game
 * writes most of its labels ("516 deg(19.7 )" reads "516 deg (19.7)"). Nothing else changes.
 */
export const tidySetupLabel = (label: string): string => label.replace(/(\S)\(/g, '$1 (').replace(/\s+\)/g, ')');

/** How many positions a setting has; null when its range is unknown. */
export function positionCount(value: Pick<SetupValue, 'firstPosition' | 'lastPosition'>): number | null {
  return value.firstPosition === null || value.lastPosition === null ? null : value.lastPosition - value.firstPosition + 1;
}

interface RowDraft { row: SetupViewRow; groupId: SetupGroupId; order: number; captioned: boolean; }

/**
 * The fuel rows' names, by what the car stores (docs/TELEMETRY_FORMAT.md, CarSetup): with virtual energy,
 * `VM_FUEL_LEVEL` is the fuel ratio and the one-position `VM_FUEL_CAPACITY` reads the fuel in litres; without it,
 * `VM_FUEL_LEVEL` reads the litres.
 */
function nameFuelRows(drafts: Map<string, RowDraft>): void {
  const energy = drafts.has('VM_VIRTUAL_ENERGY');
  const level = drafts.get('VM_FUEL_LEVEL'), capacity = drafts.get('VM_FUEL_CAPACITY');
  if (level && !level.captioned) level.row.name = energy ? 'Fuel ratio' : 'Fuel';
  if (capacity && !capacity.captioned) capacity.row.name = 'Fuel';
}

/**
 * A setup grouped for reading: groups in garage order, settings in the table's order (unknown ones by key),
 * a per-wheel setting on one row with each wheel the car has it on. The game's caption names a setting on that car,
 * keeping the setting's side (`captionName`); the fuel rows are named by whether the car has virtual energy; labels are
 * tidied (`tidySetupLabel`). A row is
 * fixed when every value has one position; a value of unknown range is never fixed.
 */
export function buildSetupView(setup: SetupViewSource): SetupViewContent {
  const drafts = new Map<string, RowDraft>();
  for (const setting of setup.settings) {
    const { id: rowId, wheel } = splitSetupKey(setting.key);
    const value: SetupValue = { key: setting.key, label: tidySetupLabel(setting.label), position: setting.position,
      firstPosition: setting.firstPosition, lastPosition: setting.lastPosition };
    let draft = drafts.get(rowId);
    if (!draft) {
      const info = setupSettingInfo(rowId);
      draft = { groupId: info.groupId, order: info.order, captioned: false,
        row: { id: rowId, name: info.name, fixed: true, perRun: isPerRunKey(rowId), ...(wheel ? { wheels: {} } : {}) } };
      drafts.set(rowId, draft);
    }
    if (setting.caption) { draft.row.name = captionName(rowId, setting.caption); draft.captioned = true; }
    draft.row.fixed &&= positionCount(setting) === 1;
    if (wheel) (draft.row.wheels ??= {})[wheel] = value;
    else draft.row.value = value;
  }
  nameFuelRows(drafts);
  const ordered = [...drafts.values()].sort((a, b) => a.order - b.order || a.row.id.localeCompare(b.row.id));
  const groups = SETUP_GROUPS.map(group => ({ ...group, rows: ordered.filter(draft => draft.groupId === group.id).map(draft => draft.row) }))
    .filter(group => group.rows.length > 0);
  return { symmetric: setup.symmetric, groups, gears: setup.gears };
}

/** Every value of a view by its setting key, with the row it sits on and its wheel. */
export function setupViewValues(view: SetupViewContent):Map<string, { groupId: SetupGroupId; row: SetupViewRow; wheel: SetupWheel | null; value: SetupValue }> {
  const values = new Map<string, { groupId: SetupGroupId; row: SetupViewRow; wheel: SetupWheel | null; value: SetupValue }>();
  for (const group of view.groups) {
    for (const row of group.rows) {
      if (row.value) values.set(row.value.key, { groupId: group.id, row, wheel: null, value: row.value });
      for (const [wheel, value] of Object.entries(row.wheels ?? {}) as Array<[SetupWheel, SetupValue]>) {
        values.set(value.key, { groupId: group.id, row, wheel, value });
      }
    }
  }
  return values;
}
