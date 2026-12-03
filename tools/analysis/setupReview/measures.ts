/**
 * Pure measures the setup review prints (tools/analysis/reviewSetupDrive.ts, .claude/skills/setup-review/SKILL.md):
 * corner phases and speed bands for the balance estimate, tyre temperatures across the tread, near-ground dips. Each
 * threshold is the review's reading convention, printed with the output; none is an app rule.
 */
import { median } from '../../../shared/domain/pitStops.js';

export type CornerPhase = 'entry' | 'mid' | 'exit';
export type SpeedBand = 'slow' | 'medium' | 'fast';
export const CORNER_PHASES: readonly CornerPhase[] = ['entry', 'mid', 'exit'];
export const SPEED_BANDS: readonly SpeedBand[] = ['slow', 'medium', 'fast'];

/** A sample counts as cornering from this lateral load and speed. */
export const CORNERING_MIN_LAT_G = 0.5;
export const CORNERING_MIN_SPEED_KMH = 50;
/** Entry: on the brake (trail braking included). Exit: on the throttle. Mid: between the two. */
export const ENTRY_MIN_BRAKE_PCT = 5;
export const EXIT_MIN_THROTTLE_PCT = 50;
/** Slow corners are mechanical, fast corners aero (SETUP_EFFECTS §1.3): the bands' edges in km/h. */
export const SLOW_BELOW_KMH = 120;
export const FAST_FROM_KMH = 180;

export interface BalanceSample { speedKmh: number; latG: number; brakePct: number; throttlePct: number; understeerDeg: number; dtSec: number }

/** The phase of a cornering sample, or null for a sample that is not cornering. */
export function cornerPhase(sample: Pick<BalanceSample, 'speedKmh' | 'latG' | 'brakePct' | 'throttlePct'>): CornerPhase | null {
  if (sample.speedKmh < CORNERING_MIN_SPEED_KMH || Math.abs(sample.latG) < CORNERING_MIN_LAT_G) return null;
  if (sample.brakePct >= ENTRY_MIN_BRAKE_PCT) return 'entry';
  return sample.throttlePct >= EXIT_MIN_THROTTLE_PCT ? 'exit' : 'mid';
}

export function speedBand(speedKmh: number): SpeedBand {
  return speedKmh < SLOW_BELOW_KMH ? 'slow' : speedKmh >= FAST_FROM_KMH ? 'fast' : 'medium';
}

/** The value at fraction `q` (0..1) of the sorted values, by linear interpolation; null for none. */
export function quantile(values: readonly number[], q: number): number | null {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const at = Math.min(Math.max(q, 0), 1) * (sorted.length - 1);
  const low = Math.floor(at), high = Math.ceil(at);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

export interface BalanceCell { seconds: number; medianDeg: number | null; p10Deg: number | null; p90Deg: number | null }

/** The understeer estimate per phase and speed band: its median, 10th and 90th percentile and the time it covers. */
export function balanceByPhase(samples: readonly BalanceSample[]): Record<CornerPhase, Record<SpeedBand, BalanceCell>> {
  const cells = Object.fromEntries(CORNER_PHASES.map(phase => [phase, Object.fromEntries(SPEED_BANDS.map(band => [band,
    { values: [] as number[], seconds: 0 }]))])) as Record<CornerPhase, Record<SpeedBand, { values: number[]; seconds: number }>>;
  for (const sample of samples) {
    const phase = cornerPhase(sample);
    if (!phase || !Number.isFinite(sample.understeerDeg)) continue;
    const cell = cells[phase][speedBand(sample.speedKmh)];
    cell.values.push(sample.understeerDeg);
    cell.seconds += sample.dtSec;
  }
  return Object.fromEntries(CORNER_PHASES.map(phase => [phase, Object.fromEntries(SPEED_BANDS.map(band => {
    const { values, seconds } = cells[phase][band];
    return [band, { seconds, medianDeg: median(values), p10Deg: quantile(values, 0.1), p90Deg: quantile(values, 0.9) }];
  }))])) as Record<CornerPhase, Record<SpeedBand, BalanceCell>>;
}

export type Wheel = 'FL' | 'FR' | 'RL' | 'RR';
export const WHEELS: readonly Wheel[] = ['FL', 'FR', 'RL', 'RR'];

export interface TreadTemps { inner: number; middle: number; outer: number }

/**
 * A wheel's tread temperatures from the channels' left, centre and right (the car's left and right, as rFactor 2 gives
 * them, not inside and outside): on a left wheel the inner edge is the right one. Checked on the driver's laps: with
 * negative camber the edge nearer the car runs hotter on both sides (Barcelona 2026-11-27, FL right +8 C, FR left +11 C).
 */
export function treadTemps(wheel: Wheel, left: number, centre: number, right: number): TreadTemps {
  const leftWheel = wheel === 'FL' || wheel === 'RL';
  return { inner: leftWheel ? right : left, middle: centre, outer: leftWheel ? left : right };
}

/** Inner minus outer (camber reads here), and middle minus the edges' mean (pressure reads here), in C. */
export function treadSpread(temps: TreadTemps): { innerMinusOuter: number; middleMinusEdges: number } {
  return { innerMinusOuter: temps.inner - temps.outer, middleMinusEdges: temps.middle - (temps.inner + temps.outer) / 2 };
}

/**
 * Separate dips of a series at or under `limit`: a dip ends when the value rises above the limit for at least `gap`
 * samples, so one kerb strike that bounces is one dip.
 */
export function countDips(values: readonly number[], limit: number, gap = 10): number {
  let dips = 0, above = gap;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value <= limit) {
      if (above >= gap) dips++;
      above = 0;
    } else above++;
  }
  return dips;
}
