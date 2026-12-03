import React from 'react';
import { FOCUS_RING } from '../common/buttonStyles.js';

interface SwitchProps { label: string; title: string; pressed: boolean; onChange: (pressed: boolean) => void; count?: number; }

/**
 * A setup page switch (DESIGN.md, Setup switches): a 24px mono segment of the filter control, 11px, in its own
 * `lmu-border` hairline 6px from the next, as the filter's segments; pressed it rests neutral (`lmu-raised`, white,
 * `lmu-rule` hairline): it shows or links values, it never narrows a list in red. A count after its label is said by
 * its hover, so the switch keeps its name.
 */
export const SetupSwitch: React.FC<SwitchProps> = ({ label, title, pressed, onChange, count }) => (
  <button type="button" aria-pressed={pressed} title={title} onClick={() => onChange(!pressed)}
    className={`inline-flex h-6 items-center rounded-[5px] border px-2 font-mono text-[11px] font-bold uppercase leading-none tracking-wider whitespace-nowrap transition-colors cursor-pointer ${
      pressed ? 'border-lmu-rule bg-lmu-raised text-white' : 'border-lmu-border text-lmu-muted hover:border-lmu-rule hover:text-white'} ${FOCUS_RING}`}>
    {label}{count !== undefined && <span aria-hidden="true" className="ml-1.5 tabular-nums" data-testid="setup-difference-count">{count}</span>}
  </button>
);

/** A group of setup switches in the filter control's well: 32px, `lmu-bg`, hairline, 12px radius. */
export const SetupSwitchWell: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div role="group" aria-label={label} className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-lmu-border bg-lmu-bg px-1">{children}</div>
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
