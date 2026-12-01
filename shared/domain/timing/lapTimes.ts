export function computeTheoreticalBest(s1: number | null, s2: number | null, s3: number | null): number | null {
  if (s1 !== null && s2 !== null && s3 !== null && s1 > 0 && s2 > 0 && s3 > 0) {
    return parseFloat((s1 + s2 + s3).toFixed(3));
  }
  return null;
}

export function computeTheoreticalGap(
  bestLapTime?: number | null,
  theoreticalBest?: number | null
): number | null {
  if (
    bestLapTime !== null &&
    bestLapTime !== undefined &&
    theoreticalBest !== null &&
    theoreticalBest !== undefined &&
    bestLapTime > 0 &&
    theoreticalBest > 0
  ) {
    const gap = bestLapTime - theoreticalBest;
    return parseFloat(Math.max(0, gap).toFixed(3));
  }
  return null;
}

/** The faster of two lap times; a missing or zero time never wins. */
export function fasterLapTime(current: number | null, next: number | null | undefined): number | null {
  return next !== null && next !== undefined && next > 0 && (current === null || next < current) ? next : current;
}
