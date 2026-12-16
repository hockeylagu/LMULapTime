import { storedSetting } from '../../../../utils/storedSetting.js';
import type { ReplayDaylightClock } from '../../../../../shared/types/replay.js';

/**
 * The 3D scene's time of day, the viewer's choice, the same in every view and remembered: the session's own (`session`, a night race
 * at night) or a fixed midday (`daylight`, easier to see). The daylight keeps the session's weather and clouds; only the clock moves.
 */
export type SceneTimeOfDay = 'session' | 'daylight';

/** The fixed daylight: midday, minutes past local midnight. */
export const DAYLIGHT_MINUTE = 12 * 60;

/** The viewer's pick: remembered, the same in every view. */
export const sceneTimeOfDay = storedSetting<SceneTimeOfDay>('lmu-scene-time-of-day-v1', saved => (saved === 'daylight' ? 'daylight' : 'session'));

/** The clock the scene is lit by: the session's, or midday at the session's start under `daylight`. Without a clock, the session default. */
export function shownDaylight(clock: ReplayDaylightClock | undefined): ReplayDaylightClock | undefined {
  return clock && sceneTimeOfDay.get() === 'daylight' ? {...clock, startMinute: DAYLIGHT_MINUTE, sessionTimeSec: 0} : clock;
}
