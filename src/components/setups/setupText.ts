import type { CarSetupFile, CarSetupUse, SetupConditionsTag, SetupSessionTag, SetupSettingDiff, SetupWheel } from '../../../shared/types/cars/carSetup.js';
import { plural, pluralize } from '../../utils/format/countFormat.js';

/** What a slot of the setups page (`a`, `b`) shows: a driven setup by its id, one of the car's setup files, or a saved setup by its id. */
export type SetupSlot = Pick<CarSetupUse, 'setupId'> | Pick<CarSetupFile, 'folder' | 'name'> | { savedId: number };

const FILE_SLOT = 'file:';
const SAVED_SLOT = 'saved:';

/** A slot as the address writes it: the setup id, `file:<folder>/<name>` or `saved:<id>`. */
export function setupSlotParam(slot: SetupSlot): string {
  if ('setupId' in slot) return String(slot.setupId);
  if ('savedId' in slot) return `${SAVED_SLOT}${slot.savedId}`;
  return `${FILE_SLOT}${slot.folder}/${slot.name}`;
}

/** A slot from the address (`setupSlotParam`, the file split at its first `/`); null when absent or malformed. */
export function parseSetupSlot(value: string | null): SetupSlot | null {
  if (value === null) return null;
  if (/^\d+$/.test(value)) return { setupId: Number(value) };
  if (/^saved:\d+$/.test(value)) return { savedId: Number(value.slice(SAVED_SLOT.length)) };
  if (!value.startsWith(FILE_SLOT)) return null;
  const path = value.slice(FILE_SLOT.length);
  const slash = path.indexOf('/');
  return slash > 0 && slash < path.length - 1 ? { folder: path.slice(0, slash), name: path.slice(slash + 1) } : null;
}

/** The car's setups page, with one setup, setup file or saved setup (`a`) or two side by side (`a` and `b`). */
export function carSetupsHref(carId: string, a?: SetupSlot, b?: SetupSlot): string {
  const params = new URLSearchParams();
  if (a !== undefined) params.set('a', setupSlotParam(a));
  if (b !== undefined) params.set('b', setupSlotParam(b));
  const query = params.toString();
  return `/car/${encodeURIComponent(carId)}/setups${query ? `?${query}` : ''}`;
}

/**
 * The setup builder on one of the car's setups (`?setup=`, the slot as the address writes it): a saved setup to
 * overwrite, or a driven setup or setup file to start a new one from. The one place a setup's values change.
 */
export const setupEditHref = (carId: string, slot: SetupSlot): string =>
  `/car/${encodeURIComponent(carId)}/setups/edit?${new URLSearchParams({ setup: setupSlotParam(slot) }).toString()}`;

/** The setup builder on a new setup: the car's defaults, on a circuit picked there. */
export const newSetupHref = (carId: string): string => `/car/${encodeURIComponent(carId)}/setups/new`;

/** A saved setup's tags in words. */
export const SESSION_WORDS: Record<SetupSessionTag, string> = { qualifying: 'Qualifying', race: 'Race' };
export const CONDITIONS_WORDS: Record<SetupConditionsTag, string> = { dry: 'Dry', wet: 'Wet' };

/** The hover of "Fixed setup": what the event fixed and what stayed free. */
export const FIXED_SETUP_HINT = 'The event fixed the setup: fuel, tyres and cockpit adjustments stay free.';
export const OPEN_SETUP_HINT = 'The event left the setup open: the driver could change it.';

/** A saved setup's rule on hover: a copy of a fixed setup session's setup changes only what the session left free. */
export const savedRuleHint = (fixed: boolean): string => (fixed
  ? 'Fixed: a copy of a fixed setup session\'s setup; only the values the session left free change.'
  : 'Open: every value of the setup can change.');

/**
 * Two setups whose differences include rows hidden until "All settings" (not adjustable on the car or locked by a
 * session): never "read the same". `shownDiffer`: a row shown by default differs too.
 */
export function hiddenDifferencesText(count: number, shownDiffer: boolean): string {
  const hidden = `${count} hidden ${plural(count, 'setting differs', 'settings differ')}`;
  const lists = `"All settings" shows ${plural(count, 'it', 'them')}`;
  return shownDiffer ? `${hidden} too: ${lists}.` : `The settings either setup could change read the same, but ${hidden}: ${lists}.`;
}

/** Two setups under "All settings": the rows neither could change that read the same in both stay hidden. */
export const hiddenSameText = (count: number): string =>
  `Not shown: ${pluralize(count, 'setting')} not adjustable or locked, the same in both.`;

const WHEEL_WORDS: Record<SetupWheel, string> = { FL: 'front left', FR: 'front right', RL: 'rear left', RR: 'rear right' };
const AXLES = [['front', 'FL', 'FR'], ['rear', 'RL', 'RR']] as const;

/** One difference of a run from the main run, in words. */
export interface RunChange { text: string; perRun: boolean; }

const changeText = (name: string, where: string | null, before: string | null, after: string | null): string =>
  `${name}${where ? ` ${where}` : ''} ${before ?? '—'} → ${after ?? '—'}`;

const sameChange = (a: SetupSettingDiff | undefined, b: SetupSettingDiff | undefined): boolean =>
  a !== undefined && b !== undefined && a.before === b.before && a.after === b.after;

/**
 * A run's differences as the driver reads them ("Rear wing 8.8 deg → 9.5 deg"): a per-wheel setting once when all four
 * wheels moved alike, else per axle when both its wheels moved alike, else per wheel. Setup changes first, then the
 * per-run ones (the load: fuel, virtual energy), each in the sheet's order.
 */
export function describeRunChanges(changes: readonly SetupSettingDiff[]): RunChange[] {
  const settings = new Map<string, SetupSettingDiff[]>();
  for (const change of changes) {
    if (change.same) continue;
    const id = `${change.groupId}:${change.name}`;
    settings.set(id, [...(settings.get(id) ?? []), change]);
  }
  const described: RunChange[] = [];
  for (const diffs of settings.values()) {
    const { name, perRun } = diffs[0];
    const byWheel = new Map(diffs.filter(diff => diff.wheel).map(diff => [diff.wheel as SetupWheel, diff]));
    for (const diff of diffs.filter(entry => !entry.wheel)) described.push({ text: changeText(name, null, diff.before, diff.after), perRun });
    if (byWheel.size === 4 && [...byWheel.values()].every(diff => sameChange(diff, byWheel.get('FL')))) {
      const diff = byWheel.get('FL') as SetupSettingDiff;
      described.push({ text: changeText(name, null, diff.before, diff.after), perRun });
      continue;
    }
    for (const [axle, left, right] of AXLES) {
      if (sameChange(byWheel.get(left), byWheel.get(right))) {
        const diff = byWheel.get(left) as SetupSettingDiff;
        described.push({ text: changeText(name, axle, diff.before, diff.after), perRun });
        continue;
      }
      for (const wheel of [left, right]) {
        const diff = byWheel.get(wheel);
        if (diff) described.push({ text: changeText(name, WHEEL_WORDS[wheel], diff.before, diff.after), perRun });
      }
    }
  }
  return [...described.filter(change => !change.perRun), ...described.filter(change => change.perRun)];
}
