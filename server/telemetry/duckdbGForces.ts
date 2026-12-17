/**
 * LMU's exported G-force channels as ISO 8855 vehicle axes (docs/TELEMETRY_FORMAT.md, "Sign conventions"):
 * longitudinal (a_x) positive accelerating, lateral (a_y) positive in a left turn.
 *
 * The export changed with LMU 1.5. Up to 1.42 the labels are swapped: `G Force Lat` holds longitudinal G, positive
 * under braking, and `G Force Long` holds lateral G, positive in a left turn (`swapped`). From 1.5 each channel holds
 * what it names, already ISO signed (`named`). A recording carries no game version, so a lap reads its layout from its
 * own samples: the longitudinal channel is the one that follows the change in speed.
 */
export type DuckDbGLayout = 'named' | 'swapped';

/** Half the window, in seconds, over which a lap's speed change is measured: wider than the channels' 10 Hz steps. */
const SPEED_CHANGE_HALF_WINDOW_SEC = 0.25;

function correlation(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  let meanX = 0, meanY = 0;
  for (let i = 0; i < n; i++) { meanX += xs[i]; meanY += ys[i]; }
  meanX /= n; meanY /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX, dy = ys[i] - meanY;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

/**
 * Which layout a lap's G channels follow: `swapped` when `G Force Lat` follows the lap's speed change more closely than
 * `G Force Long`, else `named` (the current game's, also when the lap holds no evidence either way). Every lap checked
 * (39 laps, 1.42 and 1.5, 2026-12-17) separates clearly: |r| ≥ 0.95 for the longitudinal channel, ≤ 0.15 for the other.
 */
export function duckDbGLayout(
  timesSec: readonly number[], speedsMs: readonly number[],
  exportedLat: readonly (number | undefined)[], exportedLong: readonly (number | undefined)[], sampleRateHz: number,
): DuckDbGLayout {
  const half = Math.max(1, Math.round(SPEED_CHANGE_HALF_WINDOW_SEC * sampleRateHz));
  const change: number[] = [], lat: number[] = [], long: number[] = [];
  for (let i = half; i < timesSec.length - half; i++) {
    const dt = timesSec[i + half] - timesSec[i - half];
    const a = exportedLat[i], b = exportedLong[i];
    if (!(dt > 0) || a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    const dv = speedsMs[i + half] - speedsMs[i - half];
    if (!Number.isFinite(dv)) continue;
    change.push(dv / dt); lat.push(a); long.push(b);
  }
  return Math.abs(correlation(lat, change)) > Math.abs(correlation(long, change)) ? 'swapped' : 'named';
}

/** One sample's exported channels on ISO 8855 axes, by the lap's layout. */
export function normalizeDuckDbGForces(
  exportedLat: number | undefined,
  exportedLong: number | undefined,
  layout: DuckDbGLayout,
): { accelLatG: number | undefined; accelLonG: number | undefined; accelTotalG: number | undefined } {
  const accelLatG = layout === 'named' ? exportedLat : exportedLong;
  const accelLonG = layout === 'named' ? exportedLong : exportedLat !== undefined ? -exportedLat : undefined;
  const accelTotalG = accelLatG !== undefined && accelLonG !== undefined
    ? parseFloat(Math.hypot(accelLatG, accelLonG).toFixed(2))
    : undefined;
  return { accelLatG, accelLonG, accelTotalG };
}
