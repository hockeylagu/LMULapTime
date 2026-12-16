import React, { useContext, useMemo } from 'react';
import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { CornerSegmentComparison } from '../../../utils/cornerAnalysis/types.js';
import { ReplayFullscreenControlsContext } from '../inspector/replayFullscreenControls.js';
import { currentPass, lapClockToReplay, lapInsightAt, type StripCell } from './cornerInsight.js';
import { CornerInsightCard } from './CornerInsightCard.js';
import { cornerCardCompare, useCornerCardShown } from './cornerCardShown.js';
import { useStoredSetting } from '../../../utils/storedSetting.js';

import { useCornerInsightIndex } from './useCornerInsightIndex.js';

interface Props {
  trajectory: ReplayTrajectoryData;
  /** The compare lap, when one is shown: the card can measure against its pass through each turn. */
  baseline?: ReplayTrajectoryData | null;
  /** The sample's time: session time for a replay lap, lap time for one fused with the telemetry (`timeReference`). */
  timeSec: number | null | undefined;
  /** The view shown takes the card's key (K); a view kept loaded behind another does not. */
  active: boolean;
  /** Shared lap-pair segment comparisons: overrides independent pass subtraction in Compare mode. */
  corners?: readonly CornerSegmentComparison[];
  /** Suppresses the overlay (e.g. embedded 3D while the Corners sidebar is open) without changing preference. */
  suppressed?: boolean;
  className?: string;
}

/**
 * The corner card of the lap view: the shown lap's pass through the turn at the playhead, against the car's usual and
 * its class's fastest of the session, or against the compare lap's pass. A cell of its strip opens that lap (one the
 * session has telemetry for).
 */
export const LapCornerCard: React.FC<Props> = ({ trajectory, baseline, timeSec, active, corners, suppressed = false, className }) => {
  const shown = useCornerCardShown(active && !suppressed) && !suppressed;
  const compareOn = useStoredSetting(cornerCardCompare);
  const { sessionId, driverSlot: slot, currentLap: lapNumber } = trajectory;
  const { index, reason, loading } = useCornerInsightIndex(shown ? sessionId : null, corners?.[0]?.segmentKind);
  const versusMode = baseline ? compareOn : undefined;
  const base = useCornerInsightIndex(shown && versusMode ? baseline?.sessionId : null, corners?.[0]?.segmentKind);
  const baseIndex = base.index;
  // Why no turn has a compare time: its passes still load, or its session has none.
  const versusNote = base.loading ? "Loading the compare lap's corner times…" : base.reason && `The compare lap: ${base.reason}`;
  const baseSlot = baseline?.driverSlot, baseLap = baseline?.currentLap;
  const compareLap = useMemo(() => (versusMode && baseIndex && baseSlot !== undefined && baseLap !== undefined
    ? { index: baseIndex, slot: baseSlot, lapNumber: baseLap } : null), [versusMode, baseIndex, baseSlot, baseLap]);
  const choice = useContext(ReplayFullscreenControlsContext)?.primary;
  // Ten times a second is enough for the card; the playhead moves every frame.
  const tenth = typeof timeSec === 'number' ? Math.floor(timeSec * 10) : null;
  const onReplay = (sec: number) => (!index || slot === undefined || lapNumber === undefined ? null
    : trajectory.timeReference === 'lap' ? lapClockToReplay(index, slot, lapNumber, sec) : sec);
  // The rounded-down time can still be in the previous turn just after an entry (as when a strip cell lands there):
  // the card never shows a turn before the one the car is in.
  const exactSec = typeof timeSec === 'number' ? onReplay(timeSec) : null;
  const enteredSec = index && slot !== undefined && exactSec !== null ? currentPass(index, slot, exactSec)?.entrySec ?? null : null;
  const insight = useMemo(() => {
    if (!index || slot === undefined || lapNumber === undefined || tenth === null) return null;
    const replaySec = trajectory.timeReference === 'lap' ? lapClockToReplay(index, slot, lapNumber, tenth / 10) : tenth / 10;
    const baseInsight = replaySec === null ? null : lapInsightAt(index, slot, lapNumber, Math.max(replaySec, enteredSec ?? replaySec), compareLap);
    if (!baseInsight || !versusMode || !baseInsight.versus || !corners?.length) return baseInsight;
    // Use the shared computeLapSegmentComparisons trace delta for the Compare headline.
    const matched = corners.find(c => c.cornerId === baseInsight.turn.id);
    if (!matched) return baseInsight;
    return {
      ...baseInsight,
      versus: {
        ...baseInsight.versus,
        timeDelta: matched.rawTimeDeltaSec ?? matched.timeDeltaSec,
        entrySec: matched.compactSplit?.entryToMinSec ?? null,
        exitSec: matched.compactSplit?.minToExitSec ?? null,
      },
    };
  }, [index, slot, lapNumber, tenth, enteredSec, trajectory.timeReference, compareLap, versusMode, corners]);
  if (!shown) return null;
  const why = sessionId ? reason : 'This lap has no session replay.';
  // The lap opens at this turn's entry, so the car stays in the turn (not back at the start line).
  const onPick = choice && ((cell: StripCell) => {
    if (cell.lapNumber === lapNumber || !choice.laps.some(lap => lap.lapNumber === cell.lapNumber)) return;
    const lapStartSec = index && slot !== undefined ? lapClockToReplay(index, slot, cell.lapNumber, 0) : null;
    if (lapStartSec !== null) choice.onSelect(cell.lapNumber, { replaySec: cell.entrySec, lapStartSec });
  });
  const selectableLaps = choice && new Set(choice.laps.filter(l => index && slot !== undefined &&
    lapClockToReplay(index, slot, l.lapNumber, 0) !== null).map(l => l.lapNumber));
  return <CornerInsightCard selectableLaps={selectableLaps} insight={insight} reason={why} loading={loading} onPick={onPick} versusMode={versusMode}
    versusNote={versusNote} className={className} />;
};
