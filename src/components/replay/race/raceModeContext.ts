import { createContext } from 'react';
import { useReplayKeys } from '../../../utils/replayShortcuts.js';

/**
 * Opens the race mode of the inspector on a car (replay slot) and lap, `lapSec` seconds into it (the lap view's cursor), from the
 * lap view; null outside an inspector page.
 */
export const RaceModeContext = createContext<((slot: number | null, lapNumber: number | null, lapSec?: number | null) => void) | null>(null);

/**
 * Shares the race's 3D code import between background loading and opening the view.
 */
export function loadRace3DView(): Promise<Race3DViewModule> {
  load3d ??= import('./Race3DView.js').then(
    module => (loadedRace3DView = module),
    (error: unknown) => { load3d = null; throw error; },
  );
  return load3d;
}

type Race3DViewModule = typeof import('./Race3DView.js');
let load3d: Promise<Race3DViewModule> | null = null;
/** The race's 3D view code once loaded: drawn directly, without the lazy view's one fallback render. */
export let loadedRace3DView: Race3DViewModule | null = null;

/** The key that switches between the lap view and the session replay, at the same moment. */
export const MODE_SWITCH_KEY = 'L';

/**
 * Runs `open` on `MODE_SWITCH_KEY` anywhere on the page (the other mode's button: Session in the lap view, Lap view in the race),
 * unless typing or a dialog holds the keys; null while that button is disabled.
 */
export function useModeSwitchKey(open: (() => void) | null): void {
  useReplayKeys({ [MODE_SWITCH_KEY.toLowerCase()]: { run: () => open?.(), noShift: true } }, 'page', open !== null);
}
