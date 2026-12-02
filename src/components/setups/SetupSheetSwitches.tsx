import React from 'react';
import { quietSwitchClass } from '../common/buttonStyles.js';

interface SwitchProps { label: string; title: string; pressed: boolean; onChange: (pressed: boolean) => void; }

const Switch: React.FC<SwitchProps> = ({ label, title, pressed, onChange }) => (
  <button type="button" aria-pressed={pressed} title={title} onClick={() => onChange(!pressed)} className={quietSwitchClass(pressed)}>
    {label}
  </button>
);

export interface SetupSheetSwitchesProps {
  showFixed: boolean;
  onShowFixed: (showFixed: boolean) => void;
  /** Only with two setups. */
  differencesOnly?: boolean;
  onDifferencesOnly?: (differencesOnly: boolean) => void;
}

/** The sheet's switches in the card heading, the chart switches' quiet segments: "Differences only" with two setups, "Show fixed". */
export const SetupSheetSwitches: React.FC<SetupSheetSwitchesProps> = ({ showFixed, onShowFixed, differencesOnly, onDifferencesOnly }) => (
  <div role="group" aria-label="Settings shown" className="flex items-center gap-2">
    {onDifferencesOnly && (
      <>
        <Switch label="Differences only" title="Only the settings the two setups read differently" pressed={differencesOnly === true} onChange={onDifferencesOnly} />
        <span aria-hidden="true" className="h-3 w-px bg-lmu-border" />
      </>
    )}
    <Switch label="Show fixed" title="Add the settings the car cannot change and those the session fixed" pressed={showFixed} onChange={onShowFixed} />
  </div>
);
