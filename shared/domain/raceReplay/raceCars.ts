import type { RaceReplayCar, ReplayDriverEntry } from '../../types/replay.js';
import { SAFETY_CAR_CLASS } from '../vehicleMapping.js';

/** The session replay's competitors: every driver with a replay slot but the pace car, which runs in the replay but is no competitor. */
export function raceCars(drivers: readonly ReplayDriverEntry[]): RaceReplayCar[] {
  return drivers.flatMap(({slot, name, carClass, carNumber, team, vehicleId, carType, handling, isPlayer, sessionDriverOrdinal, sessionLapOrdinals, retired}) =>
    typeof slot === 'number' && carClass !== SAFETY_CAR_CLASS
      ? [{slot, name, carClass, carNumber, team, vehicleId, carType, handling, isPlayer, sessionDriverOrdinal, sessionLapOrdinals, retired}] : []);
}
