import { playerEntry } from '../../../../shared/domain/leaderboard.js';
import type { ReplayMetadata, ReplayTrajectoryData } from '../../../../shared/types/index.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { resolveDriverCarClass } from '../../../../shared/domain/vehicleMapping.js';
import { loadLeaderboard } from '../../../api/leaderboardApi.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { useRequest } from '../../../api/useRequest.js';

/** Personal best comes from the canonical same-layout/class board, never inferred from replay isBest. */
export function useReplayPersonalBest(metadata?: ReplayMetadata | null, trajectory?: ReplayTrajectoryData | null) {
  const driver = metadata?.drivers.find(entry => entry.slot === trajectory?.driverSlot);
  const layoutKey = trajectory?.layoutKey ? getCircuitSpecification(trajectory.layoutKey)?.layoutKey : undefined;
  const carClass = driver?.isPlayer ? resolveDriverCarClass(driver) : '';
  const { data: lap, error } = useRequest(layoutKey && carClass ? { layoutKey, carClass } : null,
    async (scope, signal) => playerEntry(await loadLeaderboard(scope, signal))?.bestLap ?? null);
  return {
    isPersonalBest: Boolean(driver?.isPlayer && lap && trajectory?.sessionId &&
      lap.sessionId === trajectory.sessionId && lap.driverOrdinal === trajectory.driverOrdinal &&
      lap.lapOrdinal === trajectory.lapOrdinal),
    error: error ? apiErrorMessage(error, 'Personal best unavailable') : undefined,
  };
}
