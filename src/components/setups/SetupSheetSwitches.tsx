import React from 'react';
import { CHIP_IDLE, FILTER_CHIP, SEGMENT_RESTING, segmentWellClass } from '../common/controls/segmentStyles.js';

interface SwitchProps { label: string; title: string; pressed: boolean; onChange: (pressed: boolean) => void; count?: number; }

/**
 * A setup page switch (DESIGN.md, Segmented controls): a filter chip that rests neutral when pressed: it shows or links
 * values, it never narrows a list in red. A count after its label is said by its hover, so the switch keeps its name.
 */
export const SetupSwitch: React.FC<SwitchProps> = ({ label, title, pressed, onChange, count }) => (
  <button type="button" aria-pressed={pressed} title={title} onClick={() => onChange(!pressed)}
    className={`${FILTER_CHIP} ${pressed ? SEGMENT_RESTING : CHIP_IDLE}`}>
    {label}{count !== undefined && <span aria-hidden="true" className="tabular-nums" data-testid="setup-difference-count">{count}</span>}
  </button>
);

/** A group of setup switches in the card heading's 32px well. */
export const SetupSwitchWell: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div role="group" aria-label={label} className={segmentWellClass('card')}>{children}</div>
);

export interface SetupSheetSwitchesProps {
  allSettings: boolean;
  onAllSettings: (allSettings: boolean) => void;
  /** Only with two setups. */
  differencesOnly?: boolean;
  onDifferencesOnly?: (differencesOnly: boolean) => void;
  /** How many settings differ among those shown (`differenceCount`), on "Differences only". */
  differences?: number;
}

/** The sheet's switches in the card heading, one well: "Differences only" with two setups (and their count), "All settings". */
export const SetupSheetSwitches: React.FC<SetupSheetSwitchesProps> = ({ allSettings, onAllSettings, differencesOnly, onDifferencesOnly, differences }) => (
  <SetupSwitchWell label="Settings shown">
    {onDifferencesOnly && (
      <SetupSwitch label="Differences only" count={differences}
        title={`Only the settings the two setups read differently${differences === undefined ? '' : `: ${differences} shown`}`} pressed={differencesOnly === true} onChange={onDifferencesOnly} />
    )}
    <SetupSwitch label="All settings" title="Also show the settings not adjustable on this car and those locked by a fixed setup session" pressed={allSettings} onChange={onAllSettings} />
  </SetupSwitchWell>
);
