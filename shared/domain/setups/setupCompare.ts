import type { SetupSettingDiff, SetupValue, SetupViewContent, SetupWheel } from '../../types/cars/carSetup.js';
import { isNotInGarageKey, SETUP_GROUPS, setupSettingInfo } from './setupKeys.js';
import { positionCount, setupViewValues } from './setupView.js';

const WHEEL_ORDER: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/**
 * One position: the car cannot change it, so its label is a readout (fuel in litres, a fixed part), never a setting. A
 * value of unknown range is no readout.
 */
const readout = (value: SetupValue | undefined): boolean => value !== undefined && positionCount(value) === 1;

/**
 * Two setups setting by setting, in the views' order: the same when both labels read the same, whatever their positions
 * (a compound can carry one label at two positions). A setting only one side has is a difference, its other label null.
 * A setting with one position in both is a readout and never a difference: it is left out, so no run change, mark or
 * "Differences only" row ever shows it; so is a setting not in the game's garage (`isNotInGarageKey`).
 */
export function compareSetups(before: SetupViewContent, after: SetupViewContent): SetupSettingDiff[] {
  const a = setupViewValues(before), b = setupViewValues(after);
  const diffs: Array<SetupSettingDiff & { rank: [number, number, string, number] }> = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const first = a.get(key), second = b.get(key);
    const entry = second ?? first;
    if (!entry || isNotInGarageKey(key) || (readout(first?.value) && readout(second?.value))) continue;
    const beforeLabel = first?.value.label ?? null, afterLabel = second?.value.label ?? null;
    diffs.push({
      key, groupId: entry.groupId, name: entry.row.name, wheel: entry.wheel,
      before: beforeLabel, after: afterLabel, same: beforeLabel === afterLabel, perRun: entry.row.perRun,
      rank: [SETUP_GROUPS.findIndex(group => group.id === entry.groupId), setupSettingInfo(entry.row.id).order, entry.row.id,
        entry.wheel ? WHEEL_ORDER.indexOf(entry.wheel) : -1],
    });
  }
  diffs.sort((x, y) => x.rank[0] - y.rank[0] || x.rank[1] - y.rank[1] || x.rank[2].localeCompare(y.rank[2]) || x.rank[3] - y.rank[3]);
  return diffs.map(({ rank: _rank, ...diff }) => diff);
}
