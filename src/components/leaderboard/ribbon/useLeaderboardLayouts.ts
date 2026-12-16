import type { LeaderboardLayout } from '../../../../shared/types/leaderboard.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { loadLeaderboardLayouts } from '../../../api/leaderboardApi.js';
import { useRequest } from '../../../api/useRequest.js';

export interface LeaderboardLayoutsState {
  layouts: LeaderboardLayout[];
  loading: boolean;
  error: string | null;
  /** Loads the layouts again after an error. */
  retry: () => void;
}

const NO_LAYOUTS: LeaderboardLayout[] = [];

/** The layouts the player drove, newest first, loaded once per page visit (and again on retry). */
export function useLeaderboardLayouts(): LeaderboardLayoutsState {
  const { data, loading, error, reload } = useRequest('layouts', (_request, signal) => loadLeaderboardLayouts(signal));
  return {
    layouts: data ?? NO_LAYOUTS,
    loading,
    error: error ? apiErrorMessage(error, 'Your tracks could not be loaded.') : null,
    retry: reload,
  };
}
