import { firstMovingSec, RACE_POSE_CHANNEL_COUNT, type RacePoseWindow } from '../../../../shared/domain/raceReplay/poseWindow.js';

type FetchWindow = (index: number, signal: AbortSignal) => Promise<RacePoseWindow>;

/** Windows kept around the clock: the current one, the next (fetched ahead) and a few behind. */
const KEEP_WINDOWS = 6;
/** Windows a car's next pose is looked for in, from the clock's: a car out of the replay longer than this has none. */
const NEXT_POSE_WINDOWS = 30;

/** Windows the race start is looked for in: a grid wait longer than this (minutes) is not skipped. */
const START_SEARCH_WINDOWS = 15;

/**
 * The frame car `slot` (any car when null) starts from after the grid (`firstMovingSec`), searched window by window from
 * `fromSec`. Null when it does not move in the first windows.
 */
export async function findRaceStartSec(windowSec: number, fromSec: number, slot: number | null, fetchWindow: FetchWindow,
  signal: AbortSignal): Promise<number | null> {
  const first = Math.floor(fromSec / windowSec);
  for (let index = first; index < first + START_SEARCH_WINDOWS; index++) {
    // oxlint-disable-next-line no-await-in-loop -- one window at a time: the search stops at the first that holds the start
    const startSec = firstMovingSec(await fetchWindow(index, signal), fromSec, slot);
    if (startSec !== null) return startSec;
  }
  return null;
}

/** A car's next sample with a pose: the window holding it, the car's index in it and the sample's time. */
export interface NextPose { window: RacePoseWindow; carIndex: number; timeSec: number }

/**
 * The race replay's pose windows on the client: loads the window under the clock, fetches the
 * next one once the clock is past half of it, and drops windows far from the clock.
 */
export function createRacePoseCache(windowSec: number, fetchWindow: FetchWindow, onChange: () => void) {
  const windows = new Map<number, RacePoseWindow>();
  const loading = new Map<number, AbortController>();
  /** Every window being fetched (by `load`, `read` or a car's next-pose search), for the others to share. */
  const pending = new Map<number, Promise<RacePoseWindow>>();
  const failed = new Map<number, string>();

  /** A window kept, or one being fetched by any caller, else fetched now and shared while it loads (not kept). */
  const shared = async (index: number, signal: AbortSignal): Promise<RacePoseWindow> => {
    const kept = windows.get(index) ?? await pending.get(index)?.catch(() => null);
    if (kept) return kept;
    const fetching = fetchWindow(index, signal);
    pending.set(index, fetching);
    try { return await fetching; } finally { if (pending.get(index) === fetching) pending.delete(index); }
  };

  const load = (index: number) => {
    if (index < 0 || windows.has(index) || loading.has(index) || failed.has(index)) return;
    // Being fetched for a search (the race start, a car's next pose): kept once it arrives; asked again if that fetch stops.
    const searched = pending.get(index), controller = new AbortController();
    if (searched) {
      loading.set(index, controller);
      searched.then(window => { windows.set(index, window); }, () => {}).finally(() => {
        if (loading.get(index) === controller) loading.delete(index);
        if (!controller.signal.aborted) onChange();
      });
      return;
    }
    loading.set(index, controller);
    const fetching = fetchWindow(index, controller.signal);
    pending.set(index, fetching);
    fetching.then(
      (window) => { windows.set(index, window); },
      (error: unknown) => { if (!controller.signal.aborted) failed.set(index, error instanceof Error ? error.message : String(error)); },
    ).finally(() => {
      if (loading.get(index) === controller) { loading.delete(index); pending.delete(index); }
      if (!controller.signal.aborted) onChange();
    });
  };

  const evict = (current: number) => {
    const far = [...windows.keys()].sort((a, b) => Math.abs(b - current) - Math.abs(a - current));
    while (windows.size > KEEP_WINDOWS && far.length) windows.delete(far.shift()!);
    for (const [index, controller] of loading) {
      if (index < current - 1 || index > current + 1) { controller.abort(); loading.delete(index); pending.delete(index); }
    }
  };

  /** Each car's next pose by slot and window index, found once. */
  const nextPoses = new Map<string, Promise<NextPose | null>>();
  /** One window after another (the first with a pose ends the search), from `index`. */
  const findNextPose = async (slot: number, timeSec: number, index: number, last: number): Promise<NextPose | null> => {
    if (index > last) return null;
    // A window past the replay's end does not load: the car has no pose ahead.
    const window = await shared(index, new AbortController().signal).catch(() => null);
    if (!window) return null;
    const carIndex = window.slots.indexOf(slot);
    if (carIndex >= 0) {
      const from = Math.max(0, Math.ceil((timeSec - window.fromSec) * window.hz));
      for (let sample = from; sample < window.count; sample++) {
        if (Number.isFinite(window.data[(carIndex * window.count + sample) * RACE_POSE_CHANNEL_COUNT])) return {window, carIndex, timeSec: window.fromSec + sample / window.hz};
      }
    }
    return findNextPose(slot, timeSec, index + 1, last);
  };

  return {
    /**
     * The car's first pose at or after `timeSec`, looked for in the windows ahead (not kept), or null if it has none in the next
     * `NEXT_POSE_WINDOWS`: where a car out of the replay (in its garage) appears.
     */
    nextPose(slot: number, timeSec: number): Promise<NextPose | null> {
      const index = Math.max(0, Math.floor(timeSec / windowSec)), key = `${slot}:${index}`;
      let found = nextPoses.get(key);
      if (!found) { found = findNextPose(slot, timeSec, index, index + NEXT_POSE_WINDOWS - 1); nextPoses.set(key, found); }
      return found;
    },
    /** The window holding `timeSec`, or null while it loads; starts the loads it needs. */
    windowAt(timeSec: number): RacePoseWindow | null {
      const index = Math.max(0, Math.floor(timeSec / windowSec));
      load(index);
      if (timeSec - index * windowSec > windowSec / 2) load(index + 1);
      evict(index);
      return windows.get(index) ?? null;
    },
    /**
     * Window `index`, kept, loading or fetched now, and kept once fetched (`windowAt` drops it when far from the clock): the race
     * start search reads through the cache, so the windows it reads are fetched once.
     */
    read: async (index: number, signal: AbortSignal): Promise<RacePoseWindow> => {
      const window = await shared(index, signal);
      windows.set(index, window);
      return window;
    },
    /** Why the window holding `timeSec` could not load, if it failed. */
    errorAt: (timeSec: number) => failed.get(Math.max(0, Math.floor(timeSec / windowSec))) ?? null,
    isLoading: (timeSec: number) => loading.has(Math.max(0, Math.floor(timeSec / windowSec))),
    retry: () => { failed.clear(); onChange(); },
    dispose: () => { loading.forEach(controller => controller.abort()); loading.clear(); pending.clear(); windows.clear(); },
  };
}

export type RacePoseCache = ReturnType<typeof createRacePoseCache>;
