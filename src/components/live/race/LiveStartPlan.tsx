import type { LiveTimingStore } from '../../../api/liveStream.js';
import { LiveSetupConfirm } from '../LiveGarageChecklist.js';
import type { LiveScreen } from '../liveScreens.js';
import { LiveRacePlan } from './LiveRacePlan.js';
import type { RacePlanView } from './raceAction.js';

/**
 * From the formation lap to the green flag with a stop planned: the race plan where the race view keeps it, and the
 * start phase with the setup line in the place (and height) of the lap history, so nothing moves at the green.
 */
export function LiveStartPlan({ screen, view, store }: { screen: LiveScreen; view: RacePlanView; store: LiveTimingStore }) {
  return (
    <>
      <LiveRacePlan view={view} store={store} />
      <section aria-label="Race start" className="flex h-[530px] shrink-0 flex-col justify-center gap-6 border-t border-lmu-border px-9">
        <h2 className="text-[96px] font-bold leading-[1.1] tracking-[-0.03em] text-lmu-text">{screen.title}</h2>
        {screen.confirm && <LiveSetupConfirm checks={screen.confirm} />}
      </section>
    </>
  );
}
