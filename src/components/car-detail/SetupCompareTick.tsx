import React from 'react';
import { FOCUS_RING } from '../common/buttonStyles.js';

/**
 * A row's Compare tick on the car's Setups card, driven setups and setup files alike: two ticks in any mix are the
 * limit, so a third box is disabled with the reason in its accessible name. `what` names the row ("the Spa setup").
 */
export const SetupCompareTick: React.FC<{ what: string; ticked: boolean; full: boolean; onTick: (ticked: boolean) => void }> = ({ what, ticked, full, onTick }) => {
  const blocked = full && !ticked;
  return (
    <input type="checkbox" checked={ticked} disabled={blocked} onChange={event => onTick(event.target.checked)}
      aria-label={blocked ? `Compare ${what}: two setups are ticked, untick one first` : `Compare ${what}`}
      title={blocked ? 'Two setups are ticked: untick one to pick this one' : 'Tick two setups to compare them'}
      className={`block size-3.5 accent-lmu-accent cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`} />
  );
};
