import { isAbortError } from '../../../../api/apiClient.js';
import { fetchRoadWater } from '../../../../api/replayApi.js';
import { decodeRoadWaterWire, type RoadWaterPair } from '../../../../../shared/domain/scenery/roadWaterWire.js';

/** Whether `timeSec` lies between the pair's snapshots (or past the last one, which both are). */
export const coversRoadWater = (pair: RoadWaterPair, timeSec: number) => pair.t0 <= timeSec && (timeSec < pair.t1 || pair.t0 === pair.t1);

/** How far the session clock moves before the road's water is drawn again, seconds: it changes over minutes. */
const WATER_STEP_SEC = 3;

/** A scene that draws road water: null for a dry road. */
export interface RoadWaterTarget { roadWater(water: Uint8Array | null): void }

/** The road water a scene follows for one session: the snapshots around its time, and the scene and time it was last drawn for. */
export interface RoadWaterFollow {
  sessionId: string;
  pair: RoadWaterPair | null;
  loading: AbortController | null;
  /** The replay has no stored water (or it could not be read): the road stays dry. */
  none: boolean;
  shown: RoadWaterTarget | null;
  at: number;
}
export const dryRoad = (sessionId: string): RoadWaterFollow => ({sessionId, pair: null, loading: null, none: false, shown: null, at: -Infinity});

/**
 * Draws the road's water at `timeSec` on `target`: the snapshots either side are fetched once, then interpolated every
 * `WATER_STEP_SEC`. Once they arrive, the scene and time `now` gives (if any) take them.
 */
export function followRoadWater(follow: RoadWaterFollow, target: RoadWaterTarget, timeSec: number, now: () => {target: RoadWaterTarget; timeSec: number} | null): void {
  if (follow.none) return;
  if (follow.shown !== target) { follow.shown = target; follow.at = -Infinity; }
  if (follow.pair && coversRoadWater(follow.pair, timeSec)) {
    if (Math.abs(timeSec - follow.at) < WATER_STEP_SEC) return;
    follow.at = timeSec;
    try { target.roadWater(roadWaterAt(follow.pair, timeSec)); } catch { follow.none = true; target.roadWater(null); }
    return;
  }
  if (follow.loading) return;
  const loading = new AbortController();
  follow.loading = loading;
  fetchRoadWater(follow.sessionId, timeSec, loading.signal).then(buffer => {
    follow.loading = null;
    if (!buffer) { follow.none = true; return; }
    follow.pair = decodeRoadWaterWire(buffer); follow.at = -Infinity;
    const current = now();
    if (current) followRoadWater(follow, current.target, current.timeSec, now);
  }).catch((error: unknown) => {
    follow.loading = null;
    // The water only adds to the scene: a replay whose water cannot be read (or that names another layout) draws a dry road.
    if (!isAbortError(error)) follow.none = true;
  });
}

/** The water of each element at `timeSec` (0..255), interpolated between the pair's snapshots as the game blends each update in. */
export function roadWaterAt(pair: RoadWaterPair, timeSec: number): Uint8Array {
  const {elements, t0, t1, a, b} = pair, out = new Uint8Array(elements);
  const t = t1 > t0 ? Math.min(1, Math.max(0, (timeSec - t0) / (t1 - t0))) : 0;
  for (let element = 0; element < elements; element++) {
    const byte = element >> 1, shift = (element & 1) * 4;
    const from = (a[byte] >> shift) & 15, to = (b[byte] >> shift) & 15;
    out[element] = Math.round(17 * (from + (to - from) * t));
  }
  return out;
}
