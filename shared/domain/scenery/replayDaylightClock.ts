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

/** The game wipes the car's drop map this long after the rain last stopped (s). */
const DROP_WIPE_SEC = 60;
/**
 * The drops one second of full rain leaves, as a share of the map's texels in the exponent (coverage = 1 − e^(−k·∫√(rain/255) dt)):
 * fitted to the game's map, 36 % covered at 622 s of Road Atlanta R1 7 (rain from 383 s, up to 25 then; game frame 37447).
 */
const DROP_BUILD_UP = 0.0096;

/**
 * The share of the car paint covered by drops at `timeSec`, 0..1: 1 − e^(−k·N) with N the integral of √(rain / 255) since the
 * map was last wiped, each packet's rain held up to the next and none before the replay's first packet. The game adds drops at
 * random at a rate of √(rain / 255) (WetBodyRainIntensity) while any rain falls and wipes its map 60 s after the rain stops. Its
 * 10 % a second fade does not show: the map's 8-bit steps round it to nothing at any frame rate, so drops build up, all of them
 * fully wet, until the wipe (frames 37447 and 58560 of Road Atlanta R1 7). Taken from the rain record, not the playback, so a
 * seek shows the same drops (the game starts a seek from an empty map).
 */
function paintDropShare(field: ReadonlyArray<ReplayCloudFieldSample>, timeSec: number): number {
  let wet = 0, dryFrom: number | null = null;
  for (let i = 0; i < field.length && field[i][0] < timeSec; i++) {
    const start = field[i][0], end = Math.min(field[i + 1]?.[0] ?? Infinity, timeSec), rain = field[i][4];
    if (rain > 0) { wet += Math.sqrt(Math.min(1, rain / 255)) * (end - start); dryFrom = null; continue; }
    dryFrom ??= start;
    if (end - dryFrom >= DROP_WIPE_SEC) wet = 0;
  }
  return 1 - Math.exp(-DROP_BUILD_UP * wet);
}
