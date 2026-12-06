import type { ReplayCloudFieldSample, ReplayDaylightClock } from '../../types/replay.js';
import type { ScenerySessionId } from '../../types/scenes/scenery.js';

const SESSIONS: Record<string, ScenerySessionId> = { Practice: 'practice1', Qualifying: 'qualify', Race: 'race' };

/**
 * The in-game clock of a replay moment: the session's start time of day (the replay's weather packets) and the session
 * time. Without a start (no weather packet) the start is null and the track's
 * default time for the session applies. The cloud cover is the replay's weather sample nearest the lap start, and so are
 * the cloud cells; the two drifts are ramps (the scene, when the replay names it, picks the layout's night scene), so they are interpolated between the samples around the moment (held outside them).
 */
export function replayDaylightClock(
  sessionType: string | undefined, sessionStartMinute: number | null | undefined, sessionTimeSec: number,
  cloudCover?: ReadonlyArray<readonly [number, number]> | null, cloudField?: ReadonlyArray<ReplayCloudFieldSample> | null,
  cloudVariants?: readonly string[] | null, sceneDesc?: string | null,
): ReplayDaylightClock {
  const session = SESSIONS[sessionType ?? ''] ?? 'race';
  const clock: ReplayDaylightClock = { session, startMinute: typeof sessionStartMinute === 'number' ? sessionStartMinute : null, sessionTimeSec };
  // The weather sample nearest the lap start.
  let nearest: readonly [number, number] | undefined;
  for (const sample of cloudCover ?? []) if (!nearest || Math.abs(sample[0] - sessionTimeSec) < Math.abs(nearest[0] - sessionTimeSec)) nearest = sample;
  if (nearest) clock.cloudCover = nearest[1];
  if (sceneDesc) clock.scene = sceneDesc.toLowerCase();
  const field = cloudField ?? [];
  if (field.length) {
    const next = field.findIndex(sample => sample[0] >= sessionTimeSec), a = field[Math.max(0, (next < 0 ? field.length : next) - 1)], b = field[next < 0 ? field.length - 1 : next];
    const t = b[0] > a[0] ? Math.min(1, Math.max(0, (sessionTimeSec - a[0]) / (b[0] - a[0]))) : 0;
    clock.cloudField = { cells: (t < 0.5 ? a : b)[3], upperDrift: a[1] + (b[1] - a[1]) * t, lowerDrift: a[2] + (b[2] - a[2]) * t, startUpperDrift: field[0][1], startLowerDrift: field[0][2], ...(cloudVariants ? { variants: [...cloudVariants] } : {}) };
    // The rain holds from one packet to the next (the game blends each in over a few seconds; packets come every ~3 s).
    clock.rain = (t >= 1 ? b : a)[4];
    clock.paintDrops = paintDropShare(field, sessionTimeSec);
  }
  return clock;
}

/** How long a drop shows on the paint (s): the game's map fades 10 % a second, so a drop older than this is all but gone. */
const DROP_LIFE_SEC = 30;

/**
 * The share of the car paint's full drop map showing at `timeSec`: the mean of √(rain / 255) over the last `DROP_LIFE_SEC`, each
 * packet's rain held up to the next and none before the replay's first packet. The game adds drops at random at a rate of
 * √(rain / 255) (WetBodyRainIntensity), fades its map 10 % a second and wipes it 60 s after the last drop, so a drop counts while it
 * is younger than 30 s (the wipe then never cuts a younger one): 1 under full rain held 30 s, building up over 30 s and gone 30 s
 * after the rain stops.
 */
function paintDropShare(field: ReadonlyArray<ReplayCloudFieldSample>, timeSec: number): number {
  const from = timeSec - DROP_LIFE_SEC;
  let sum = 0;
  for (let i = 0; i < field.length; i++) {
    const start = Math.max(field[i][0], from), end = Math.min(field[i + 1]?.[0] ?? Infinity, timeSec);
    if (end > start) sum += Math.sqrt(Math.min(1, Math.max(0, field[i][4] / 255))) * (end - start);
  }
  return sum / DROP_LIFE_SEC;
}
