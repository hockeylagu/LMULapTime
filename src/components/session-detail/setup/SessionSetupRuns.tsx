import React from 'react';
import type { SessionSetupRun } from '../../../../shared/types/cars/carSetup.js';
import { describeRunChanges } from '../../setups/setupText.js';

const clock = (timestamp: number): string => new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date(timestamp));
export const lapCount = (count: number): string => `${count} ${count === 1 ? 'lap' : 'laps'}`;

const Separator = () => <span aria-hidden="true" className="text-lmu-faint"> · </span>;

/**
 * What a run did differently from the main run: its setup changes, then after a muted "Per run:" the ones set for
 * each run (the load), in the same text. Each change is one unit: a line breaks only between changes.
 */
const RunChanges: React.FC<{ run: SessionSetupRun }> = ({ run }) => {
  if (run.setupId === null) return <span className="text-lmu-faint">No setup recorded</span>;
  const changes = describeRunChanges(run.changes ?? []);
  const setupChanges = changes.filter(change => !change.perRun);
  const perRun = changes.filter(change => change.perRun);
  return (
    <>
      {setupChanges.length === 0 && <span className="whitespace-nowrap text-lmu-text-soft">Same setup</span>}
      {setupChanges.map((change, index) => (
        <React.Fragment key={change.text}>
          {index > 0 && <Separator />}
          <span className="whitespace-nowrap text-lmu-text" data-testid="run-setup-change">{change.text}</span>
        </React.Fragment>
      ))}
      {perRun.length > 0 && <>{' '}<span className="ml-1 whitespace-nowrap text-lmu-muted" data-testid="run-per-run-lead">Per run:</span>{' '}</>}
      {perRun.map((change, index) => (
        <React.Fragment key={change.text}>
          {index > 0 && <Separator />}
          <span className="whitespace-nowrap text-lmu-text" data-testid="run-per-run-change">{change.text}</span>
        </React.Fragment>
      ))}
    </>
  );
};

/** One line per run other than the main one: its number, start time and laps, then how it differed from the main run. */
export const SessionSetupRuns: React.FC<{ runs: readonly SessionSetupRun[] }> = ({ runs }) => {
  const others = runs.filter(run => !run.main);
  if (others.length === 0) return null;
  return (
    <ol aria-label="Other runs" className="border-t border-lmu-border/60 pt-2 text-xs">
      {others.map(run => (
        <li key={run.run} data-testid="setup-run" className="grid grid-cols-[48px_56px_56px_minmax(0,1fr)] gap-x-3 py-1 leading-5">
          <span className="font-semibold text-lmu-text-soft whitespace-nowrap">Run {run.run}</span>
          <span className="font-mono tabular-nums text-lmu-muted">{clock(run.startTimestamp)}</span>
          <span className="font-mono tabular-nums text-lmu-muted whitespace-nowrap">{lapCount(run.laps)}</span>
          <span className="min-w-0"><RunChanges run={run} /></span>
        </li>
      ))}
    </ol>
  );
};

