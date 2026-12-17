import React from 'react';
import type { ReplayTrajectoryData } from '../../../../../shared/types/index.js';
import { useCornerLapDifference } from './useCornerLapDifference.js';
import { formatSigned } from '../../../../utils/format/signedFormat.js';

const CONCLUSION_SHELL = 'border-t border-lmu-border/60 px-3 py-2 text-xs leading-snug';

interface Props {
  trajectory: ReplayTrajectoryData;
  baseline: ReplayTrajectoryData | null | undefined;
  /** The corner's number in the lap view. */
  cornerNumber: number;
}

/** One observation from the two measured laps, chosen by the largest absolute time difference. */
export const LapDifferenceSection: React.FC<Props> = ({ trajectory, baseline, cornerNumber }) => {
  const state = useCornerLapDifference(trajectory, baseline, cornerNumber);
  if (!state) return null;
  if (state.status === 'loading') return <p className={`${CONCLUSION_SHELL} text-lmu-muted`} role="status">Reading the two laps' corner passes…</p>;
  if (state.status === 'unavailable') return <p className={`${CONCLUSION_SHELL} text-lmu-muted`}>{state.reason}</p>;
  const { difference } = state;
  const lines = difference?.lines ?? [];
  const visible = lines.toSorted((a, b) => Math.abs(b.deltaSec) - Math.abs(a.deltaSec)).slice(0, 1);
  return (
    <section className="space-y-2 text-[13px] leading-5" aria-label="This lap against the baseline" data-testid="lap-difference">
      <span className="text-xs font-semibold uppercase text-lmu-muted" title="What the two laps on screen did differently through this corner, from their measured passes. One lap each: what differs here may not repeat on other laps.">
        This lap vs baseline
      </span>
      {difference?.notes.map(note => <p key={note} className="text-lmu-warn-soft">{note}</p>)}
      {visible.map(line => (
        <div key={line.key} className="flex items-baseline gap-2" data-testid="lap-difference-line">
          <span className={`w-14 shrink-0 font-mono font-bold tabular-nums ${line.deltaSec > 0 ? 'text-lmu-loss' : 'text-lmu-gain'}`}
            title={line.deltaSec > 0 ? 'Time this lap loses to the baseline there' : 'Time this lap gains on the baseline there'}>
            {formatSigned(line.deltaSec, 2, ' s')}
          </span>
          <p className="min-w-0">
            <span className="text-lmu-muted">{line.where} · </span>
            <span className="font-semibold text-lmu-text">{line.text}</span>
          </p>
        </div>
      ))}
      {!difference && <p className="text-lmu-muted">This corner was not measured on both laps.</p>}
      {difference && difference.lines.length === 0 && <p className="text-lmu-text-soft">No difference worth telling between the two laps here.</p>}
    </section>
  );
};
