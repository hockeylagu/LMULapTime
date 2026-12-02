import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { SlidersHorizontal, X } from 'lucide-react';
import type { SessionSetupRun, SessionSetups } from '../../../../shared/types/cars/carSetup.js';
import { FOCUS_RING, SECONDARY_BUTTON } from '../../common/buttonStyles.js';
import { SectionCard } from '../../common/layout/SectionCard.js';
import { useModalFocus } from '../../common/useModalFocus.js';
import { SetupNames } from '../../setups/SetupNames.js';
import { SetupSheet } from '../../setups/SetupSheet.js';
import { SetupSheetSwitches } from '../../setups/SetupSheetSwitches.js';
import { carSetupsHref, FIXED_SETUP_HINT, OPEN_SETUP_HINT } from '../../setups/setupText.js';
import { lapCount, SessionSetupRuns } from './SessionSetupRuns.js';

const LINK = `text-xs font-semibold text-lmu-text-soft hover:text-white underline underline-offset-4 decoration-lmu-rule rounded-sm ${FOCUS_RING}`;

/** "2", "2 and 3", "2, 3 and 5". */
const runList = (runs: readonly number[]): string =>
  (runs.length === 1 ? String(runs[0]) : `${runs.slice(0, -1).join(', ')} and ${runs[runs.length - 1]}`);

/**
 * Whether the setup itself changed between runs, in a few words: "setup changed in run 2", or "same setup in every run"
 * when the other runs changed only what is set per run. Null with one run, or when no other run has a setup.
 */
export function runSetupPhrase(runs: readonly SessionSetupRun[]): string | null {
  const others = runs.filter(run => !run.main && run.setupId !== null);
  if (others.length === 0) return null;
  const changed = others.filter(run => run.changes?.some(change => !change.same && !change.perRun)).map(run => run.run);
  if (changed.length === 0) return 'same setup in every run';
  return `setup changed in ${changed.length === 1 ? 'run' : 'runs'} ${runList(changed)}`;
}

const Dot = () => <span aria-hidden="true" className="text-lmu-faint">·</span>;

/** The session's rule as a plain label, "Fixed setup" or "Open setup", whose hover says what it means. */
export const SetupRule: React.FC<{ fixed: boolean }> = ({ fixed }) => (
  <span className="cursor-help font-semibold text-lmu-text-soft" title={fixed ? FIXED_SETUP_HINT : OPEN_SETUP_HINT}>
    {fixed ? 'Fixed setup' : 'Open setup'}
  </span>
);

/** The main run's saved setup and setup file names, when one reads the same as its setup. */
export const MainRunNames: React.FC<{ main: SessionSetupRun | undefined }> = ({ main }) =>
  (main && main.savedNames.length + main.fileNames.length > 0 ? <><Dot /><SetupNames saved={main.savedNames} files={main.fileNames} /></> : null);

/** Which run the sheet shows and its laps, the session's rule, the main run's names, and whether the setup changed. */
const SetupFacts: React.FC<{ setups: SessionSetups }> = ({ setups }) => {
  const main = setups.runs.find(run => run.main);
  const phrase = runSetupPhrase(setups.runs);
  return (
    <span className="flex min-w-0 items-baseline gap-1.5" data-testid="session-setup-facts">
      {main && (
        <span>
          {setups.runs.length > 1 ? `Run ${main.run} of ${setups.runs.length}, the most laps · ` : ''}
          <span className="font-mono tabular-nums">{lapCount(main.laps)}</span>
        </span>
      )}
      {main && <Dot />}
      <SetupRule fixed={setups.fixedSetup} />
      <MainRunNames main={main} />
      {phrase && <><Dot /><span data-testid="setup-run-phrase">{phrase}</span></>}
    </span>
  );
};

interface SessionSetupDialogProps { setups: SessionSetups; carId: string; open: boolean; onClose: () => void; }

/**
 * The session's setup in a dialog: the main run's sheet (trimmed to what the session left free when it fixed the setup,
 * "Show fixed" for the whole setup), the "Car setups" link, then how every other run differed.
 */
function SessionSetupDialog({ setups, carId, open, onClose }: SessionSetupDialogProps) {
  const dialogRef = useModalFocus(open, onClose);
  const [showFixed, setShowFixed] = useState(false);
  if (!open || !setups.setup) return null;
  const main = setups.runs.find(run => run.main);
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-setup-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
      data-testid="session-setup-dialog"
    >
      <SectionCard
        icon={SlidersHorizontal}
        title="Setup"
        headingId="session-setup-title"
        headingLevel="h2"
        subtitle={<SetupFacts setups={setups} />}
        className="flex max-h-[90dvh] w-full max-w-[1440px] flex-col overflow-hidden"
        onClick={event => event.stopPropagation()}
        actions={(
          <>
            <SetupSheetSwitches showFixed={showFixed} onShowFixed={setShowFixed} />
            {main?.setupId != null && (
              <Link to={carSetupsHref(carId, { setupId: main.setupId })} className={LINK} title="This setup among the car's setups, to compare it with another">
                Car setups
              </Link>
            )}
            <button type="button" onClick={onClose} aria-label="Close setup" className={`rounded-lg p-2 text-lmu-muted hover:bg-lmu-raised hover:text-white ${FOCUS_RING}`}>
              <X aria-hidden="true" className="size-5" />
            </button>
          </>
        )}
      >
        <div role="region" aria-label="Setup details" tabIndex={0} className={`min-h-0 space-y-3 overflow-y-auto ${FOCUS_RING}`}>
          <SetupSheet setups={[setups.setup]} showFixed={showFixed} freeKeys={[main?.freeKeys ?? null]} />
          <SessionSetupRuns runs={setups.runs} />
        </div>
      </SectionCard>
    </div>,
    document.body,
  );
}

/** "View setup": opens the session's setup dialog; focus comes back to it on close. */
export function ViewSetupButton({ setups, carId }: { setups: SessionSetups; carId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={SECONDARY_BUTTON}>View setup</button>
      <SessionSetupDialog setups={setups} carId={carId} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
