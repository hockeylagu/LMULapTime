import { useReplayKeys } from '../../../utils/replayShortcuts.js';
import { storedSetting, useStoredSetting } from '../../../utils/storedSetting.js';

const shown = storedSetting('lmu-corner-card-v1', saved => saved !== 'false');

/** Whether the lap view's card measures against the compare lap when there is one (the default) or the car's usual. */
export const cornerCardCompare = storedSetting('lmu-corner-card-compare-v1', saved => saved !== 'false');

/** Shows or hides the corner card in every view at once. */
export function toggleCornerCard(): void {
  shown.set(!shown.get());
}

/**
 * Whether the corner card shows: open until closed, closed until reopened, the same in every view. `keys`: this view
 * takes K (only the view shown, so a view kept loaded behind another does not toggle it twice).
 */
export function useCornerCardShown(keys: boolean): boolean {
  useReplayKeys({ k: { run: toggleCornerCard, noShift: true } }, 'page', keys);
  return useStoredSetting(shown);
}
