import type { RaceReplayOverview } from '../../../../shared/types/index.js';
import { fetchSessionTelemetry } from '../../../api/replayApi.js';
import { useRequest } from '../../../api/useRequest.js';

/** Enough points for a smooth line at the map's closest zoom, a few hundred for a lap. */
const LINE_QUERY = 'pointSpacingM=5';

/** The session's fastest lap that can be loaded, a valid one first: driven at speed from line to line, so it draws the circuit. */
export function drivenLineLap(overview: Pick<RaceReplayOverview, 'cars' | 'laps'>): { driverOrdinal: number; lapOrdinal: number } | null {
  const cars = new Map(overview.cars.map(car => [car.slot, car]));
  let best: { driverOrdinal: number; lapOrdinal: number; isValid: boolean; lapTimeSec: number } | null = null;
  for (const { slot, lapNumber, lapTimeSec, isValid } of overview.laps) {
    const car = cars.get(slot);
    const lapOrdinal = car?.sessionLapOrdinals?.[String(lapNumber)];
    if (car?.sessionDriverOrdinal === undefined || lapOrdinal === undefined || !lapTimeSec || lapTimeSec <= 0) continue;
    const better = !best || (isValid === best.isValid ? lapTimeSec < best.lapTimeSec : isValid);
    if (better) best = { driverOrdinal: car.sessionDriverOrdinal, lapOrdinal, isValid, lapTimeSec };
  }
  return best && { driverOrdinal: best.driverOrdinal, lapOrdinal: best.lapOrdinal };
}

/** The driven line that stands for the road where the layout has no track geometry (`needed`): a picture only, never a reference for timing. */
export function useDrivenLine(sessionId: string, overview: RaceReplayOverview, needed: boolean): { line: Array<[number, number]> | null; isLoading: boolean } {
  const lap = needed ? drivenLineLap(overview) : null;
  const { data, loading } = useRequest(lap && { sessionId, ...lap }, async ({ sessionId: id, ...locator }, signal) => {
    const { points } = await fetchSessionTelemetry(id, { ...locator, source: 'vcr', resolutionQuery: LINE_QUERY }, { signal });
    return points.map((point): [number, number] => [point.x, point.z]);
  });
  return { line: data?.length ? data : null, isLoading: loading };
}
