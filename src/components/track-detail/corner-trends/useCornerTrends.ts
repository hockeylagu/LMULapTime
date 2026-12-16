import { useEffect, useState } from 'react';
import type { CornerTrendsResponse } from '../../../../shared/types/corners/cornerTrends.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { fetchCornerTrends, onSequenceMapsChanged } from '../../../api/cornerApi.js';
import { useSessionDataContext } from '../../../api/sessionDataContext.js';
import { useRequest } from '../../../api/useRequest.js';

export interface CornerTrendsState {
  trends: CornerTrendsResponse | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * The layout's corner trends for a class (and car model, '' for any): fetched again when sessions are stored, a
 * sequence map changes or the driver retries, keeping the rows shown until it answers. Nothing is fetched without a
 * layout or a class.
 */
export function useCornerTrends(layoutKey: string | null, carClass: string | null, carType: string): CornerTrendsState {
  const { revision } = useSessionDataContext();
  const [mapsChanged, setMapsChanged] = useState(0);
  useEffect(() => onSequenceMapsChanged(() => setMapsChanged(count => count + 1)), []);
  const request = layoutKey && carClass ? { layoutKey, carClass, carType } : null;
  const { data, loading, error, reload } = useRequest(request,
    (scope, signal) => fetchCornerTrends(scope.layoutKey, scope.carClass, scope.carType, signal),
    { refresh: `${revision}|${mapsChanged}` });
  return { trends: data, loading, error: error ? apiErrorMessage(error, 'Corner trends are unavailable.') : null, retry: reload };
}
