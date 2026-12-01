import type { DetailedSession } from '../../types/index.js';
import { classResult } from '../classResult.js';
import type { SessionAggregateProjection,SessionDriverProjection, SessionLapProjection } from '../../types/sessionSummaries.js';

/** Reuse driver projections; never recalculate clean pace or lap classification here. */
export function buildSessionAggregate(session: DetailedSession, drivers: SessionDriverProjection[], laps: SessionLapProjection[], primary: number): SessionAggregateProjection {
  const player = drivers.find(driver => driver.isPlayer) ?? null;
  const source = player ? session.drivers[player.driverOrdinal] : undefined;
  const timeString = session.timeString ?? '';
  const fallbackTimestamp = Date.parse(timeString.replace(/\//g, '-') + (timeString ? 'Z' : ''));
  const primaryLaps = laps.filter(lap => lap.driverOrdinal === primary);
  return {
    sessionDay: timeString.split(' ')[0],
    eventTimestamp: session.timestamp > 0 ? session.timestamp : Number.isFinite(fallbackTimestamp) ? fallbackTimestamp : 0,
    positionGain: source ? classResult(source).positionGain : null,
    primaryLapCount: primaryLaps.length, primaryValidLapCount: primaryLaps.filter(lap => lap.isValid).length,
  };
}
