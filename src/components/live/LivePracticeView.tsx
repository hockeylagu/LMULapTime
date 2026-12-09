import { useLiveTiming, type LiveTimingStore } from '../../api/liveStream.js';
import type { LiveSnapshot } from '../../../shared/types/live.js';
import { LiveEstimatedLap } from './LiveEstimatedLap.js';
import { LiveDelta } from './LiveDelta.js';
import { formatLapTime } from './liveFormat.js';
import { LivePracticeHistory } from './LivePracticeHistory.js';
import { RACE_COLUMN, RACE_LEAD, RACE_ROW, RULED } from './raceColumns.js';
import { deploymentReadout } from './race/deploymentReadout.js';
import { PlanReadoutView } from './race/LiveRacePlan.js';

/** The lap in progress against the best, live; the last lap is in the history below. */
function CurrentDelta({ store }: { store: LiveTimingStore }) {
  return <span data-testid="live-practice-delta"><LiveDelta seconds={useLiveTiming(store)?.deltaSeconds ?? null} unit={false} /></span>;
}

/**
 * Practice, qualifying, warmup and unknown sessions, on the race plan's columns so every value keeps its place from one
 * session to the next: the estimated lap leads, then the live delta, the session best and a hybrid's deployment advice
 * (the car systems column, empty without a battery), each on the race cell's label, value, note and detail lines; the
 * history follows. Laps left is in the session bar, as in a race.
 */
export function LivePracticeView({ snapshot, store }: { snapshot: LiveSnapshot; store: LiveTimingStore }) {
  const best = snapshot.sessionBest;
  const deployment = snapshot.strategy?.deployment;
  return (
    <>
      <section aria-label="Last lap and session timing" className={`${RACE_ROW} min-h-0 flex-1 items-center`}>
        <div className={RACE_LEAD}>
          {/* The race's lead cell, so titles and values sit where they do in a race; a lap time needs the smaller size to fit. */}
          <PlanReadoutView readout={{ label: 'ESTIMATED LAP', value: '' }} size="action" testId="live-practice-estimate">
            <span className="text-[182px]"><LiveEstimatedLap store={store} /></span>
          </PlanReadoutView>
        </div>
        <div className={`${RACE_COLUMN} ${RULED} self-center`}>
          <PlanReadoutView readout={{ label: 'DELTA', value: '' }} size="cell" testId="live-practice-delta-cell"><CurrentDelta store={store} /></PlanReadoutView>
        </div>
        <div className={`${RACE_COLUMN} ${RULED} self-center`}>
          <PlanReadoutView readout={{ label: 'SESSION BEST', value: formatLapTime(best?.lapSeconds) }} size="cell" testId="live-practice-best-cell" />
        </div>
        <div className={`${RACE_COLUMN} ${RULED} self-center`}>
          {deployment && <PlanReadoutView readout={deploymentReadout(deployment)} size="cell" testId="live-practice-deployment" />}
        </div>
      </section>
      <LivePracticeHistory laps={snapshot.recentLaps} best={best} store={store} />
    </>
  );
}
