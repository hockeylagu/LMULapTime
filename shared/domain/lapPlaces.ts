import type { DetailedSession, DriverData, LapData } from '../types/index.js';

function classPosition(position: number, peerPositions: readonly number[]): number {
  return position <= 0 ? position : 1 + peerPositions.filter(peer => peer > 0 && peer < position).length;
}

function isClassPeer(other: DriverData, driver: DriverData | undefined): boolean {
  return !!driver && other !== driver && other.carClass === driver.carClass
    && (driver.driverOrdinal == null || other.driverOrdinal !== driver.driverOrdinal);
}

/** Index a driver's lap positions once, preserving the first recorded lap of each rival. */
export function lapClassPositions(session: DetailedSession, driver: DriverData | undefined, isMultiClass: boolean): ReadonlyMap<LapData, number> {
  const positions = new Map<LapData, number>();
  const laps = driver?.laps ?? [];
  const peers = new Map<number, number[]>();
  if (isMultiClass) {
    for (const other of session.drivers || []) {
      if (!isClassPeer(other, driver)) continue;
      const seen = new Set<number>();
      for (const lap of other.laps || []) {
        if (seen.has(lap.lapNumber)) continue;
        seen.add(lap.lapNumber);
        if (lap.position <= 0) continue;
        const onLap = peers.get(lap.lapNumber) ?? [];
        onLap.push(lap.position);
        peers.set(lap.lapNumber, onLap);
      }
    }
  }
  for (const lap of laps) {
    positions.set(lap, !isMultiClass ? lap.position : classPosition(lap.position, peers.get(lap.lapNumber) ?? []));
  }
  return positions;
}

/**
 * The driver's position at the end of a lap: in their class in a multiclass session (the cars of
 * the class ahead of them on that lap, plus one), otherwise overall.
 */
export function lapClassPosition(session: DetailedSession, driver: DriverData | undefined, lap: LapData, isMultiClass: boolean): number {
  if (!isMultiClass || lap.position <= 0) return lap.position;
  const peerPositions = (session.drivers || []).flatMap(other => {
    if (!isClassPeer(other, driver)) return [];
    const firstLap = other.laps?.find(candidate => candidate.lapNumber === lap.lapNumber);
    return firstLap ? [firstLap.position] : [];
  });
  return classPosition(lap.position, peerPositions);
}
