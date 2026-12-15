import type { LapConditions, LapIncident, LapTraffic, NonRepresentativeReason } from '../types/index.js';
import { isRacingLap } from './lapComparison.js';
import { LapConditionGroup, lapConditionGroup } from './lapConditions.js';
import { hadTraffic } from './raceTraffic.js';

/**
 * A racing lap with traffic must be this much slower than the driver's median racing lap to be
 * excluded as traffic. In multiclass races, 85–93% of racing laps involve passing or being passed
 * by another class; excluding every traffic lap above the median drops the entire slower half of
 * the race even when a pass cost nothing. 0.5% (~0.5s on a 1:45 lap) filters genuine traffic loss
 * while keeping normal laps.
 */
export const TRAFFIC_RATIO = 1.005;

/**
 * A racing lap this much slower than the driver's median racing lap is off pace (a mistake, a
 * yellow, traffic the line crossings do not show). Measured over 929 sessions (2026-09-27): laps
 * with nothing logged sit within 1.1% of the median 95% of the time and thin out past 1.5%, in
 * every class and on every layout with enough laps, so 2% is just past a driver's normal spread.
 */
export const OFF_PACE_RATIO = 1.02;

/** Below this many racing laps the median is not a pace reference, so no lap is called off pace. */
const MIN_LAPS_FOR_MEDIAN = 3;

interface ClassifiableLap {
  lapNumber: number;
  lapTime: number | null;
  isValid: boolean;
  isPitStop: boolean;
  isOutLap?: boolean;
  traffic?: LapTraffic;
  conditions?: LapConditions;
  nonRepresentativeReason?: NonRepresentativeReason;
}

/**
 * Whether a lap left out of the driver's pace for this reason still counts in the corner analysis
 * (the corner card, corner habits and trends). Traffic counts: a pass costs a corner or two, not
 * every corner of the lap ("it's a race, not a hotlap"). A new reason fails to compile here until
 * it is decided.
 */
export const COUNTS_IN_CORNERS: Readonly<Record<NonRepresentativeReason, boolean>> = {
  contact: false,
  traffic: true,
  warmup: false,
  offPace: false,
};

export interface LapRepresentativenessOptions {
  /**
   * True in qualifying with no tyre warmers: the first flying lap after leaving the pits is spent
   * bringing cold tyres up to temperature and is marked `warmup` when a later flying lap in the
   * same stint is faster.
   */
  coldTyreWarmup?: boolean;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Median of `laps`, preferring laps without contact when at least MIN_LAPS_FOR_MEDIAN exist. */
function referenceMedian(laps: ClassifiableLap[], contactLaps: ReadonlySet<number>): number | null {
  const withoutContact = laps.filter((lap) => !contactLaps.has(lap.lapNumber));
  const pool = withoutContact.length >= MIN_LAPS_FOR_MEDIAN ? withoutContact : laps;
  return pool.length >= MIN_LAPS_FOR_MEDIAN ? median(pool.map((lap) => lap.lapTime as number)) : null;
}

/**
 * Marks the first flying lap of each stint (lap 2, or immediately after an out-lap/pit stop) as
 * `warmup` when a later flying lap in the same stint and condition group is faster. Leaves
 * contact laps for the contact check and keeps a warmup lap if it is the only or fastest lap.
 */
function markColdTyreWarmupLaps(laps: ClassifiableLap[], contactLaps: ReadonlySet<number>): void {
  const byLapNumber = new Map(laps.map((lap) => [lap.lapNumber, lap]));
  const ordered = [...laps].sort((a, b) => a.lapNumber - b.lapNumber);
  for (let i = 0; i < ordered.length; i++) {
    const lap = ordered[i];
    if (!isRacingLap(lap) || lap.lapNumber <= 1 || typeof lap.lapTime !== 'number' || lap.lapTime <= 0) continue;
    if (contactLaps.has(lap.lapNumber)) continue;
    const prev = byLapNumber.get(lap.lapNumber - 1);
    const isStintFirstFlying = lap.lapNumber === 2 || Boolean(prev?.isOutLap || prev?.isPitStop);
    if (!isStintFirstFlying) continue;

    const group = lapConditionGroup(lap);
    let hasFasterLaterInStint = false;
    for (let j = i + 1; j < ordered.length; j++) {
      const later = ordered[j];
      if (later.isPitStop || later.isOutLap) break;
      if (isRacingLap(later) && typeof later.lapTime === 'number' && later.lapTime > 0 && lapConditionGroup(later) === group && later.lapTime < lap.lapTime) {
        hasFasterLaterInStint = true;
        break;
      }
    }
    if (hasFasterLaterInStint) lap.nonRepresentativeReason = 'warmup';
  }
}

/**
 * Marks the racing laps that do not show the driver's pace, so averages and consistency leave
 * them out. In qualifying with no tyre warmers, the first flying lap of a stint is marked `warmup`
 * when a later lap in that stint is faster. For the remaining racing laps, a lap is marked when it
 * is slower than the driver's median racing lap (computed without contact laps when enough clean
 * laps exist) and had contact or damage, was more than TRAFFIC_RATIO off that median while
 * overtaking, being overtaken or following another car, or was more than OFF_PACE_RATIO off that
 * median. A rub on a fast lap or a pass that cost little keeps the lap in.
 *
 * The median is taken within the lap's conditions (lapConditions.ts): a wet lap is compared with
 * the driver's other wet laps, so a shower does not make every lap in it off pace. With fewer than
 * MIN_LAPS_FOR_MEDIAN wet laps there is no wet reference and those laps are never called off pace;
 * dry laps then fall back to the median of all racing laps, as without conditions.
 *
 * Runs in the session classification (sessionLapClassification.ts), after lap times are inferred
 * and incidents, traffic and conditions are attached.
 */
export function markNonRepresentativeLaps(
  laps: ClassifiableLap[],
  incidents: readonly LapIncident[] = [],
  options: LapRepresentativenessOptions = {}
): void {
  const contactLaps = new Set(incidents.flatMap((incident) =>
    (incident.type === 'contact' || incident.type === 'damage') && incident.lapNumber !== undefined ? [incident.lapNumber] : []));
  laps.forEach((lap) => { delete lap.nonRepresentativeReason; });

  if (options.coldTyreWarmup) {
    markColdTyreWarmupLaps(laps, contactLaps);
  }

  // The start lap (lap 1) and cold-tyre warmup laps are left out of flying pace, so they are not pace references either.
  const racing = laps.filter((lap) =>
    isRacingLap(lap) && lap.lapNumber > 1 && lap.nonRepresentativeReason !== 'warmup' && typeof lap.lapTime === 'number' && lap.lapTime > 0
  );
  if (racing.length < MIN_LAPS_FOR_MEDIAN) return;

  const overallMedian = referenceMedian(racing, contactLaps);
  const groupMedian = new Map<LapConditionGroup, number | null>();
  for (const group of ['dry', 'wet'] as const) {
    const groupLaps = racing.filter((lap) => lapConditionGroup(lap) === group);
    const groupRef = referenceMedian(groupLaps, contactLaps);
    groupMedian.set(group, groupRef ?? (group === 'dry' ? overallMedian : null));
  }

  racing.forEach((lap) => {
    const lapTime = lap.lapTime as number;
    const medianLapTime = groupMedian.get(lapConditionGroup(lap)) ?? null;
    if (medianLapTime === null || lapTime <= medianLapTime) return;
    if (contactLaps.has(lap.lapNumber)) {
      lap.nonRepresentativeReason = 'contact';
    } else if (hadTraffic(lap.traffic) && lapTime > medianLapTime * TRAFFIC_RATIO) {
      lap.nonRepresentativeReason = 'traffic';
    } else if (lapTime > medianLapTime * OFF_PACE_RATIO) {
      lap.nonRepresentativeReason = 'offPace';
    }
  });
}
