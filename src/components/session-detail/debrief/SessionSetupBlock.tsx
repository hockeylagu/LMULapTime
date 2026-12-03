import type { SessionSetups } from '../../../../shared/types/cars/carSetup.js';
import { MainRunNames, SetupRule, ViewSetupButton } from '../setup/SessionSetupDialog.js';

/**
 * The side pane's Setup block where no Race strategy block carries "View setup" (qualifying, practice): the session's
 * rule and the main run's names on one line, then the button.
 */
export function SessionSetupBlock({ setups, carId, layoutKey }: { setups: SessionSetups; carId: string; layoutKey: string }) {
  return (
    <section aria-labelledby="debrief-setup" className="space-y-2.5" data-testid="session-setup-block">
      <h3 id="debrief-setup" className="text-sm font-semibold text-white">Setup</h3>
      <p className="flex min-w-0 items-baseline gap-1.5 text-xs text-lmu-muted">
        <SetupRule fixed={setups.fixedSetup} />
        <MainRunNames main={setups.runs.find(run => run.main)} />
      </p>
      <ViewSetupButton setups={setups} carId={carId} layoutKey={layoutKey} />
    </section>
  );
}
