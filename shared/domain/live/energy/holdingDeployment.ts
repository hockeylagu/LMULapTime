import { median } from '../../numbers.js';

/** The newest laps of a car on a layout that say which setting holds the battery. */
export const HOLDING_LAPS = 30;
/** A setting whose median lap moves the battery more than this, percentage points, does not hold it (Spa 2026-10-27: 60 kW, +21 a lap). */
const HOLDING_CHANGE = 10;

/** The motor map whose laps moved the battery least; null when every map driven charges or drains it. */
export function holdingMap(laps: readonly { motorMap: number; chargeChange: number }[]): number | null {
  let best: { map: number; change: number } | null = null;
  for (const map of new Set(laps.map(lap => lap.motorMap))) {
    const change = Math.abs(median(laps.filter(lap => lap.motorMap === map).map(lap => lap.chargeChange)) ?? Infinity);
    if (change <= HOLDING_CHANGE && (best === null || change < best.change)) best = { map, change };
  }
  return best?.map ?? null;
}
