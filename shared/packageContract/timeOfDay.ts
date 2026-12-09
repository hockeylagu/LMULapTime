// Copied from LMUTrackPipeline/shared/contract/timeOfDay.ts, do not edit: change it there and run npm run package -- sync-contract.
/** The fractional profile index at a sun elevation in degrees, clamped at the table's ends. */
export function timeOfDayPosition(knots: readonly number[], elevationDeg: number): number {
  const high = knots.findIndex(knot => elevationDeg <= knot);
  if (high < 0) return knots.length - 1;
  if (high === 0) return 0;
  const low = high - 1;
  return low + (elevationDeg - knots[low]) / (knots[high] - knots[low]);
}
