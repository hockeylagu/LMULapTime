import React from 'react';
import { SetupSwitch, SetupSwitchWell } from '../SetupSheetSwitches.js';

const SYMMETRIC_HINT = 'Left and right follow each other: edit front and rear. Switching it on when the sides differ takes the left side\'s values for both.';

export interface BuilderSwitchesProps {
  symmetric: boolean;
  onSymmetric: (symmetric: boolean) => void;
  changesOnly: boolean;
  onChangesOnly: (on: boolean) => void;
  allSettings: boolean;
  onAllSettings: (on: boolean) => void;
}

/** The builder card heading's switches, two wells: "Symmetric" (a value of the setup), then "Changes only" and "All settings" (what the sheet shows). */
export const BuilderSwitches: React.FC<BuilderSwitchesProps> = props => (
  <div role="group" aria-label="Builder switches" className="flex items-center gap-2">
    <SetupSwitchWell label="Setup">
      <SetupSwitch label="Symmetric" title={SYMMETRIC_HINT} pressed={props.symmetric} onChange={props.onSymmetric} />
    </SetupSwitchWell>
    <SetupSwitchWell label="Settings shown">
      <SetupSwitch label="Changes only" title="Only the settings changed against the starting setup" pressed={props.changesOnly} onChange={props.onChangesOnly} />
      <SetupSwitch label="All settings" title="Also show the settings not adjustable on this car, and those a fixed setup locks" pressed={props.allSettings} onChange={props.onAllSettings} />
    </SetupSwitchWell>
  </div>
);
