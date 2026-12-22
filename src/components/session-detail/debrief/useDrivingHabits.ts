import { useEffect, useState } from 'react';
import type { DetailedSession } from '../../../../shared/types/index.js';
import type { LayoutCorners } from '../../../../shared/types/corners/cornerPasses.js';
import { ApiError, apiErrorMessage } from '../../../api/apiClient.js';
import { useRequest } from '../../../api/useRequest.js';
import { fetchSessionCornerAnalysis, loadLayoutCorners, onSequenceMapsChanged, unpinHabitFocus } from '../../../api/cornerApi.js';
import { useSessionDataContext } from '../../../api/sessionDataContext.js';
import { useTrackDataGap } from '../../../api/trackDataPackage.js';
import { cornerNumbering, drivingHabits, type DrivingHabits } from './drivingHabits.js';

export type DrivingHabitsState =
  | { status: 'loading' }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; habits: DrivingHabits; layoutKey: string; layout: LayoutCorners | null };

const LOADING: DrivingHabitsState = { status: 'loading' };

/**
 * The session player's driving habits (goal, focus corners, one-off), read when shown: fetched again when sessions are stored, a sequence
 * map changes or the driver retries. A session the analysis cannot read (no replay passes, too few laps) is unavailable.
 */
export function useDrivingHabits(session: DetailedSession, driverName: string, hasReplay: boolean): {
  state: DrivingHabitsState;
  retry: () => void;
  /** Unpins the corner holding the turn, then reads the focus again; null while nothing can be unpinned. */
  unpin: ((turnId: number) => void) | null;
} {
  const { revision } = useSessionDataContext();
  const gap = useTrackDataGap('Corner times and driving habits');
  const [mapsChanged, setMapsChanged] = useState(0);
  useEffect(() => onSequenceMapsChanged(() => setMapsChanged(count => count + 1)), []);
  const { data, error, reload: retry } = useRequest(hasReplay && !gap ? { sessionId: session.id, driverName } : null, async ({ sessionId, driverName: name }, signal) => {
    const analysis = await fetchSessionCornerAnalysis(sessionId, signal);
    const layout = await loadLayoutCorners(analysis.layoutKey, analysis.carClass);
    return { status: 'ready', habits: drivingHabits(analysis, name, cornerNumbering(layout)), layoutKey: analysis.layoutKey, layout } as const;
  }, { refresh: `${revision}|${mapsChanged}` });

  const state: DrivingHabitsState = !hasReplay ? { status: 'unavailable', message: 'No replay linked to this session.' }
    : gap ? { status: 'unavailable', message: gap }
    : data ?? (!error ? LOADING : error instanceof ApiError && error.status === 404
      ? { status: 'unavailable', message: 'No corner analysis for this session. It needs a replay with enough dry flying laps.' }
      : { status: 'error', message: apiErrorMessage(error, 'Could not read the corner analysis') });
  const pinScope = state.status === 'ready' ? state.habits.pinScope : null;
  // Read again either way: a failed unpin shows the corner still pinned.
  return { state, retry, unpin: pinScope && ((turnId) => { void unpinHabitFocus({ ...pinScope, turnId }).then(retry, retry); }) };
}
