import { useEffect, useState } from 'react';
import type { SessionCornerAnalysis } from '../../../../../shared/types/corners/cornerAnalysis.js';
import { ApiError, apiErrorMessage } from '../../../../api/apiClient.js';
import { useRequest } from '../../../../api/useRequest.js';
import { fetchSessionCornerAnalysis, loadLayoutCorners, onSequenceMapsChanged } from '../../../../api/cornerApi.js';
import { cornerNumbering } from '../../../session-detail/debrief/drivingHabits.js';

export type SessionCornerAnalysisState =
  | { status: 'loading' }
  /** The session has no analysis: no replay passes, or too few dry flying laps. */
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  /** The session player's analysis, and the lap view's number of each of its corners. */
  | { status: 'ready'; analysis: SessionCornerAnalysis; cornerNumberOf: (cornerId: number) => number | null };

const LOADING: SessionCornerAnalysisState = { status: 'loading' };

/** A session's corner analysis for the lap view, read again when a sequence map changes; null without a session. */
export function useSessionCornerAnalysis(sessionId: string | undefined): SessionCornerAnalysisState | null {
  const [mapsChanged, setMapsChanged] = useState(0);
  useEffect(() => onSequenceMapsChanged(() => setMapsChanged(count => count + 1)), []);
  const { data, error } = useRequest(sessionId ?? null, async (id, signal) => {
    const analysis = await fetchSessionCornerAnalysis(id, signal);
    const layout = await loadLayoutCorners(analysis.layoutKey, analysis.carClass);
    return { status: 'ready', analysis, cornerNumberOf: cornerNumbering(layout) } as const;
  }, { refresh: mapsChanged });
  if (!sessionId) return null;
  if (data) return data;
  if (!error) return LOADING;
  return error instanceof ApiError && error.status === 404
    ? { status: 'unavailable' }
    : { status: 'error', message: apiErrorMessage(error, 'Could not read the corner analysis') };
}
