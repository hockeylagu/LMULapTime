import { lapConditionGroup, type LapConditionGroup } from '../lapConditions.js';
import type { LapSelectionInput } from '../lapComparison.js';

export const BEST_STINT_WINDOW_LAPS = 10;

export interface ConditionStintMetrics {
  longestCleanRun: number;
  bestTenLapAvg: number | null;
}

/**
 * Traverses a driver's laps in original lap order so invalid laps, pit boundaries,
 * out-laps, non-representative laps, lap-number gaps or condition changes break
 * both the clean run and any 10-lap stint window.
 */
export function computeConditionStintMetrics<T extends LapSelectionInput>(
  laps: readonly T[],
  cleanSet: ReadonlySet<T>
): Record<LapConditionGroup, ConditionStintMetrics> {
  const result: Record<LapConditionGroup, ConditionStintMetrics> = {
    dry: { longestCleanRun: 0, bestTenLapAvg: null },
    wet: { longestCleanRun: 0, bestTenLapAvg: null },
  };

  let activeGroup: LapConditionGroup | null = null;
  let lastLapNumber: number | null = null;
  let windowTimes: number[] = [];
  let windowSum = 0;

  const reset = () => {
    activeGroup = null;
    lastLapNumber = null;
    windowTimes = [];
    windowSum = 0;
  };

  for (const lap of laps) {
    const time = lap.lapTime;
    if (!cleanSet.has(lap) || time === null || time <= 0) {
      reset();
      continue;
    }

    const group = lapConditionGroup(lap);
    const lapNumber = lap.lapNumber ?? null;
    const isContiguous =
      activeGroup === group &&
      (lastLapNumber === null || lapNumber === null || lapNumber === lastLapNumber + 1);

    if (!isContiguous) {
      activeGroup = group;
      windowTimes = [time];
      windowSum = time;
    } else {
      windowTimes.push(time);
      windowSum += time;
    }
    lastLapNumber = lapNumber;

    const bucket = result[group];
    if (windowTimes.length > bucket.longestCleanRun) {
      bucket.longestCleanRun = windowTimes.length;
    }

    if (windowTimes.length >= BEST_STINT_WINDOW_LAPS) {
      let rollingSum = windowSum;
      if (windowTimes.length > BEST_STINT_WINDOW_LAPS) {
        rollingSum = 0;
        for (let i = windowTimes.length - BEST_STINT_WINDOW_LAPS; i < windowTimes.length; i++) {
          rollingSum += windowTimes[i];
        }
      }
      const avg = Number((rollingSum / BEST_STINT_WINDOW_LAPS).toFixed(3));
      if (bucket.bestTenLapAvg === null || avg < bucket.bestTenLapAvg) {
        bucket.bestTenLapAvg = avg;
      }
    }
  }

  return result;
}
