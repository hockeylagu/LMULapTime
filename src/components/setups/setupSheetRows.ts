import { compareSetups } from '../../../shared/domain/setups/setupCompare.js';
import { isNotInGarageKey } from '../../../shared/domain/setups/setupKeys.js';
import { isLockedRow } from '../../../shared/domain/setups/setupLocks.js';
import type { SetupViewContent, SetupValue, SetupViewRow, SetupWheel } from '../../../shared/types/cars/carSetup.js';
import { formatSigned } from '../../utils/format/signedFormat.js';

/** How a row lays out its values: one value, front and rear, or the four wheels. */
export type SheetRowLayout = 'single' | 'axles' | 'wheels';

/** Where a value of a per-wheel row sits: an axle, a wheel, or the whole car. */
export type SheetSlot = 'F' | 'R' | SetupWheel | null;

export const SLOT_NAMES: Record<Exclude<SheetSlot, null>, string> = {
  F: 'Front', R: 'Rear', FL: 'Front left', FR: 'Front right', RL: 'Rear left', RR: 'Rear right',
};

/** The tyre compound row (`WM_COMPOUND-W_<wheel>`): one cell per setup, a square of the four wheels' compounds, no meter. */
export const COMPOUND_ROW = 'WM_COMPOUND';

/** A setting with three or more positions shows its place in the range as a meter. */
export const METER_MIN_POSITIONS = 3;

export interface SheetMeter { index: number; count: number; }

/** One value as the sheet shows it. */
export interface SheetCell {
  slot: SheetSlot;
  /** The game's label; null when the setup does not have the setting (or that wheel). */
  label: string | null;
  /** The value's place in its range, in words, for the hover. */
  title: string;
  meter: SheetMeter | null;
  /** The value's stored position and its range (both ends null when not known); null without a value. */
  place: Pick<SetupValue, 'position' | 'firstPosition' | 'lastPosition'> | null;
  /** The two setups read differently here (`compareSetups`); always false with one setup. */
  differs: boolean;
  /**
   * A driven setup's side of a row only the file or saved setup beside it has: the recording does not carry the
   * setting (the Oreca's front third spring), so it reads "not recorded" and is never a difference.
   */
  notRecorded?: boolean;
  /** The compound row's cell: each wheel's label (absent for a wheel the setup does not have). */
  wheels?: Partial<Record<SetupWheel, string>>;
}

export interface SheetRow {
  id: string;
  name: string;
  /** One position in every setup that has the setting: not adjustable on the car. */
  fixed: boolean;
  perRun: boolean;
  /** A per-run row kept apart from the setup (`perRunApart`): never a difference. */
  apart: boolean;
  /** Locked by the session in every setup that has the setting (`isLockedRow`): hidden with the non-adjustable rows. */
  locked: boolean;
  /** Not in the game's garage (`isNotInGarageKey`: the planned stops and their fuel): hidden with the non-adjustable rows, never a difference. */
  offGarage: boolean;
  layout: SheetRowLayout;
  /** Per setup, the row's values in slot order (1, 2 or 4). */
  cells: SheetCell[][];
  differs: boolean;
}

export interface SheetGroup { id: string; name: string; rows: SheetRow[]; }

export interface SetupSheetModel {
  groups: SheetGroup[];
  /** Two setups whose every setting reads the same, those hidden by default included. */
  identical: boolean;
  /** Two setups: the differing rows hidden until "All settings" (not adjustable on the car, or locked by the sessions). */
  hiddenDifferences: number;
  /** Two setups: the rows hidden by default that read the same in both, left hidden under "All settings" too. */
  hiddenSame: number;
  /** A row is locked by a session. */
  anyLocked: boolean;
}

/** Hidden until "All settings": the car cannot change it, the session locked it, or the game's garage does not show it. */
export const hiddenByDefault = (row: SheetRow): boolean => row.fixed || row.locked || row.offGarage;

const AXLE_WHEELS = { F: ['FL', 'FR'], R: ['RL', 'RR'] } as const;
const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/** Left and right read the same on both axles. */
const axleSymmetric = (row: SetupViewRow): boolean => row.wheels?.FL?.label === row.wheels?.FR?.label && row.wheels?.RL?.label === row.wheels?.RR?.label;

/** A one-position setting's hover: the car cannot change it. */
export const NOT_ADJUSTABLE = 'not adjustable on this car';
/** A row a fixed setup session locked, on hover. */
export const LOCKED = 'locked by the fixed setup session';

/**
 * "Position 24 of 30" (from the first position), "Not adjustable on this car" for a one-position setting, and for a range not
 * known (a setup file's setting no driven setup of the car has) that it is not known.
 */
export function positionText(value: SetupValue): string {
  const range = rangePlace(value);
  if (!range) return 'Range not known: no driven setup of this car has this setting';
  if (range.count <= 1) return 'Not adjustable on this car';
  return `Position ${range.index + 1} of ${range.count}`;
}

/** The value's place from the first position and the number of positions; null when the range is not known. */
function rangePlace(value: SetupValue): SheetMeter | null {
  if (value.firstPosition === null || value.lastPosition === null) return null;
  return { index: value.position - value.firstPosition, count: value.lastPosition - value.firstPosition + 1 };
}

function cell(slot: SheetSlot, value: SetupValue | undefined, differs: boolean): SheetCell {
  if (!value) return { slot, label: null, title: slot ? `${SLOT_NAMES[slot]}: not on this setup` : 'Not on this setup', meter: null, place: null, differs };
  const range = rangePlace(value);
  const place = positionText(value);
  return {
    slot, label: value.label, differs, place: { position: value.position, firstPosition: value.firstPosition, lastPosition: value.lastPosition },
    title: slot ? `${SLOT_NAMES[slot]}: ${place.charAt(0).toLowerCase()}${place.slice(1)}` : place,
    meter: range && range.count >= METER_MIN_POSITIONS ? { index: Math.min(Math.max(range.index, 0), range.count - 1), count: range.count } : null,
  };
}

/** The setting keys behind a slot, as `compareSetups` names them. */
function slotKeys(rowId: string, slot: SheetSlot): string[] {
  if (slot === null) return [rowId];
  const wheels: readonly SetupWheel[] = slot === 'F' || slot === 'R' ? AXLE_WHEELS[slot] : [slot];
  return wheels.map(wheel => `${rowId}-W_${wheel}`);
}

/** The compound row's one cell: the four wheels' labels, each on its own line of the hover ("Front left: 98% Medium"). */
function compoundCell(row: SetupViewRow | undefined, rowId: string, differs: (keys: string[]) => boolean): SheetCell {
  const wheels: Partial<Record<SetupWheel, string>> = {};
  for (const wheel of WHEELS) {
    const value = row?.wheels?.[wheel];
    if (value) wheels[wheel] = value.label;
  }
  const lines = WHEELS.map(wheel => `${SLOT_NAMES[wheel]}: ${wheels[wheel] ?? 'not on this setup'}`);
  return { slot: null, label: row ? lines.join('; ') : null, title: row ? lines.join('\n') : 'Not on this setup', meter: null, place: null,
    differs: differs(slotKeys(rowId, 'F').concat(slotKeys(rowId, 'R'))), wheels: row ? wheels : undefined };
}

function rowCells(row: SetupViewRow | undefined, rowId: string, layout: SheetRowLayout, differs: (keys: string[]) => boolean): SheetCell[] {
  if (rowId === COMPOUND_ROW) return [compoundCell(row, rowId, differs)];
  if (layout === 'single') return [cell(null, row?.value, differs([rowId]))];
  if (layout === 'axles') {
    return (['F', 'R'] as const).map(slot => cell(slot, row?.wheels?.[AXLE_WHEELS[slot][0]] ?? row?.wheels?.[AXLE_WHEELS[slot][1]], differs(slotKeys(rowId, slot))));
  }
  return WHEELS.map(wheel => cell(wheel, row?.wheels?.[wheel], differs(slotKeys(rowId, wheel))));
}

/** The groups of every setup in the first one's order, a group or row only the second has after the first's. */
function mergedGroups(setups: readonly SetupViewContent[]): Array<{ id: string; name: string; rowIds: string[] }> {
  const groups: Array<{ id: string; name: string; rowIds: string[] }> = [];
  for (const setup of setups) {
    for (const group of setup.groups) {
      let merged = groups.find(candidate => candidate.id === group.id);
      if (!merged) groups.push(merged = { id: group.id, name: group.name, rowIds: [] });
      for (const row of group.rows) if (!merged.rowIds.includes(row.id)) merged.rowIds.push(row.id);
    }
  }
  return groups;
}

/** Which kind of setup a column shows: a driven one, a setup file or a saved setup. */
export type SetupSourceKind = 'driven' | 'file' | 'saved';

/** The hover of a driven setup's side of a row its recording does not carry. */
export const NOT_RECORDED = 'Not recorded: the recording does not carry this setting';

/** A per-run row kept apart never differs. */
const never = (): boolean => false;

/** The one-position axle compound readouts (`VM_FRONT_TIRE_COMPOUND`, `VM_REAR_TIRE_COMPOUND`). */
const AXLE_COMPOUNDS = new Set(['VM_FRONT_TIRE_COMPOUND', 'VM_REAR_TIRE_COMPOUND']);

/**
 * A setup without its axle compound readouts when it has the per-wheel compound: those readouts repeat the wheels' tyres
 * or contradict them (Medium on the axle while the wheels carry Wet), and the per-wheel entry is the tyre on the car. A
 * setup with no per-wheel compound keeps them. Only the sheet leaves them out: the stored setup is unchanged.
 */
function withoutAxleCompounds(setup: SetupViewContent): SetupViewContent {
  if (!setup.groups.some(group => group.rows.some(row => row.id === COMPOUND_ROW))) return setup;
  return { ...setup, groups: setup.groups.map(group => ({ ...group, rows: group.rows.filter(row => !AXLE_COMPOUNDS.has(row.id)) })) };
}

/**
 * One setup, or two on the same rows, as the sheet reads them: groups in the view's order, a per-wheel row as front
 * and rear when left and right read the same on both axles in every setup shown, else the four wheels. With two,
 * `compareSetups` marks what differs. With `perRunApart` (a car's setups, where a per-run value is only the latest
 * run's), a per-run row is never a difference: what is set per run is not the setup. With `freeKeys` (per
 * setup, null for a whole one), a row every setup that has it locks (`isLockedRow`) is locked: shown by default when
 * either side could change it.
 */
export function buildSetupSheet(setups: readonly SetupViewContent[], { perRunApart = false, freeKeys = [], kinds = [] }: {
  perRunApart?: boolean; freeKeys?: readonly (readonly string[] | null)[]; kinds?: readonly SetupSourceKind[];
} = {}): SetupSheetModel {
  const pair = setups.length === 2;
  const diffs = pair ? compareSetups(setups[0], setups[1]) : [];
  const differing = new Set(diffs.filter(diff => !diff.same).map(diff => diff.key));
  const differs = (keys: string[]) => keys.some(key => differing.has(key));
  const shown = setups.map(withoutAxleCompounds);
  // A driven setup beside a file or a saved setup: a row it lacks is one its recording does not carry.
  const recorded = setups.map(setup => new Set(setup.groups.flatMap(group => group.rows.map(row => row.id))));
  const unrecorded = (index: number, rowId: string): boolean => pair && (kinds[index] ?? 'driven') === 'driven'
    && (kinds[1 - index] ?? 'driven') !== 'driven' && !recorded[index].has(rowId);
  const lookup = shown.map(setup => new Map(setup.groups.flatMap(group => group.rows.map(row => [row.id, row] as const))));

  const groups: SheetGroup[] = mergedGroups(shown).map(group => ({
    id: group.id, name: group.name,
    rows: group.rowIds.map(rowId => {
      const rows = lookup.map(rowsById => rowsById.get(rowId));
      const present = rows.filter((row): row is SetupViewRow => row !== undefined);
      const first = present[0];
      // The compound is one square of the four wheels per setup, whatever `symmetric` says.
      const layout: SheetRowLayout = first.value || rowId === COMPOUND_ROW ? 'single' : present.every(axleSymmetric) ? 'axles' : 'wheels';
      const apart = perRunApart && first.perRun;
      const missing = rows.map((_, index) => unrecorded(index, rowId));
      const cells = rows.map((row, index) => {
        const slots = rowCells(row, rowId, layout, apart || missing.some(Boolean) ? never : differs);
        return missing[index] ? slots.map(slot => ({ ...slot, notRecorded: true, title: NOT_RECORDED })) : slots;
      });
      const locked = rows.every((row, index) => row === undefined || isLockedRow(row, freeKeys[index] ?? null));
      return {
        id: rowId, name: first.name, fixed: present.every(row => row.fixed), perRun: first.perRun, apart, locked, offGarage: isNotInGarageKey(rowId), layout, cells,
        differs: cells.some(slots => slots.some(slot => slot.differs)),
      };
    }),
  }));
  const all = groups.flatMap(group => group.rows);
  return {
    groups, identical: pair && !all.some(row => row.differs),
    hiddenDifferences: all.filter(row => row.differs && hiddenByDefault(row)).length,
    hiddenSame: pair ? all.filter(row => hiddenByDefault(row) && readsSame(row)).length : 0,
    anyLocked: all.some(row => row.locked),
  };
}

/** A name's hover where it adds something: why the row hides until "All settings". */
export const nameHover = (row: SheetRow): string | undefined => {
  if (row.fixed) return `${row.name}: ${NOT_ADJUSTABLE}`;
  if (row.offGarage) return `${row.name}: not shown in the game's garage`;
  return row.locked ? `${row.name}: ${LOCKED}` : undefined;
};

/** One position of a compared row: A's value and B's side by side ("F 5.3 → 5.0 cm"). */
export interface SheetPair {
  slot: SheetSlot;
  a: SheetCell;
  b: SheetCell;
  differs: boolean;
  /** B's position less A's, for a differing pair whose two values share one known range; null otherwise. */
  steps: number | null;
}

/**
 * The positions between two values: only when both ranges are known and the same (a setup file's or a saved setup's
 * range can be unknown, and two ranges that differ have no common scale), and never zero.
 */
export function pairSteps(a: SheetCell, b: SheetCell): number | null {
  const first = a.place, second = b.place;
  if (!first || !second || first.firstPosition === null || first.lastPosition === null) return null;
  if (first.firstPosition !== second.firstPosition || first.lastPosition !== second.lastPosition) return null;
  const steps = second.position - first.position;
  return steps === 0 ? null : steps;
}

/** A compared row's values paired by position: A's and B's in each slot, with the steps between a differing pair. */
export const rowPairs = (row: SheetRow): SheetPair[] => row.cells[0].map((a, index) => {
  const b = row.cells[1][index];
  return { slot: a.slot, a, b, differs: a.differs, steps: a.differs ? pairSteps(a, b) : null };
});

/** A value and its unit ("5.3 cm"); a word in brackets ("1 (soft)") or a label with no figure has none. */
const UNIT = /^(.*\d)\s+([A-Za-z°%/]+)$/;

/** A pair's two labels with the unit said once, after B's, when both share it ("5.3", "5.0 cm"). */
export function pairLabels(a: string | null, b: string | null): [string | null, string | null] {
  const first = a?.match(UNIT), second = b?.match(UNIT);
  return first && second && first[2] === second[2] ? [first[1], b] : [a, b];
}

/** A step count as the sheet writes it: "+7", "−3" (the minus sign). */
export const stepsText = (steps: number): string => formatSigned(steps, 0);

/**
 * The colour of a difference by its direction, so up and down read apart at a glance: up warm, down cool, neither a
 * signal colour (DESIGN.md, Neutral Difference Rule). A difference with no count (labels only) takes the cool one.
 */
export const stepsTone = (steps: number | null): string => (steps !== null && steps > 0 ? 'text-lmu-setup-higher' : 'text-lmu-setup-lower');

/** Both setups show the same here: no difference, both recorded, the same label (and wheels). */
export const samePair = (pair: SheetPair): boolean =>
  !pair.differs && !pair.a.notRecorded && !pair.b.notRecorded && pair.a.label === pair.b.label
  && JSON.stringify(pair.a.wheels ?? null) === JSON.stringify(pair.b.wheels ?? null);

/** Every value of a pair's row reads the same in both setups (a row never a difference, the planned stops, included). */
const readsSame = (row: SheetRow): boolean => rowPairs(row).every(samePair);

export interface SheetFilter { allSettings: boolean; differencesOnly: boolean; /** Two setups: "All settings" adds only the hidden rows that differ. */ pair?: boolean; }

/** The differing rows the sheet shows ("Differences only" leaves): those hidden by default only with "All settings". */
export const differenceCount = (groups: readonly SheetGroup[], allSettings: boolean): number =>
  groups.reduce((sum, group) => sum + group.rows.filter(row => row.differs && (allSettings || !hiddenByDefault(row))).length, 0);

/**
 * The rows the switches leave: the rows not adjustable on the car or locked by the session only with "All settings"
 * (of a pair, only those that differ: the same value twice says nothing), only differing rows with "Differences only".
 */
export function visibleSheetGroups(groups: readonly SheetGroup[], { allSettings, differencesOnly, pair = false }: SheetFilter): SheetGroup[] {
  const shows = (row: SheetRow): boolean => !hiddenByDefault(row) || (allSettings && (!pair || !readsSame(row)));
  return groups
    .map(group => ({ ...group, rows: group.rows.filter(row => shows(row) && (!differencesOnly || row.differs)) }))
    .filter(group => group.rows.length > 0);
}
