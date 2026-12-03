import React from 'react';
import type { SetupWheel } from '../../../../shared/types/cars/carSetup.js';
import { Select } from '../../common/dropdown/Select.js';
import { CompoundSquare, WheelCompound, wheelCompoundText } from '../../common/tyres/CompoundDot.js';
import { SLOT_NAMES, stepsTone } from '../setupSheetRows.js';
import type { BuilderCompound as BuilderCompoundValues, BuilderRow } from './builderSheet.js';
import { ResetCount } from './ResetCount.js';

const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

const KEPT_HINT = "The package has no tyre compound list for this car yet: the starting setup's tyres are kept.";
const PICK_HINT = "Click a tyre to pick its compound, each wheel on its own (Symmetric does not apply).";

/** The compound row's hover: how to pick, or why the start's tyres are kept. */
export const compoundHint = (row: BuilderRow): string | undefined => (row.compound ? (row.compound.editable.length ? PICK_HINT : KEPT_HINT) : undefined);

export interface BuilderCompoundProps {
  row: BuilderRow;
  /** Sets a wheel's compound to a choice of its list (`setBuilderCompound`). */
  onCompound: (wheel: SetupWheel, choice: number) => void;
  /** Puts the row back to the start. */
  onReset: (row: BuilderRow) => void;
}

/** The wheels whose compound now differs from the start's. */
const movedWheels = ({ start, now }: BuilderCompoundValues): SetupWheel[] => WHEELS.filter(wheel => start[wheel] !== now[wheel]);

/** A tyre's indicator, decoration only (the field names it and keeps the hover). */
const Indicator: React.FC<{ wheel: SetupWheel; label: string | undefined }> = ({ wheel, label }) => (
  <span aria-hidden="true" className="pointer-events-none inline-flex"><WheelCompound wheel={wheel} label={label} /></span>
);

/** An option of a tyre's list: the compound's indicator and its name. */
const Choice: React.FC<{ wheel: SetupWheel; name: string }> = ({ wheel, name }) => (
  <span className="inline-flex items-center gap-2 text-xs"><Indicator wheel={wheel} label={name} /><span>{name}</span></span>
);

/**
 * One tyre of the square with a compound list: the indicator alone is the dropdown's trigger, its list each compound's
 * indicator and name, the one now ticked (none for a start's compound outside the list).
 */
const WheelPick: React.FC<{ compound: BuilderCompoundValues; wheel: SetupWheel; onCompound: BuilderCompoundProps['onCompound'] }> = ({ compound, wheel, onCompound }) => {
  const { start, now, choices } = compound;
  const list = choices[wheel];
  if (!list) return null;
  const text = `${wheelCompoundText(wheel, now[wheel])}${start[wheel] !== now[wheel] ? `, was ${start[wheel] ?? 'not on the setup'}` : ''}`;
  return (
    <Select size="indicator" aria-label={`${SLOT_NAMES[wheel]} tyre compound`} title={text} value={list.chosen}
      options={list.names.map((name, index) => ({ value: index, label: <Choice wheel={wheel} name={name} />, text: name }))}
      renderValue={() => <Indicator wheel={wheel} label={now[wheel]} />} onChange={choice => onCompound(wheel, choice)} />
  );
};

/** One tyre without a list: its indicator as a readout, in the same 24px place. */
const WheelReadout: React.FC<{ compound: BuilderCompoundValues; wheel: SetupWheel }> = ({ compound, wheel }) => (
  <span className="inline-flex size-6 items-center justify-center" data-testid="builder-compound-readout"><WheelCompound wheel={wheel} label={compound.now[wheel]} /></span>
);

/**
 * The compound row's value. With no compound list on the car, the start's square and "kept from the start". With one,
 * the square of the four tyres as seen from above (front left and front right over rear left and rear right), each a
 * dropdown of its axle's list, or a readout for a wheel without one; once a wheel changed, "changed" after it: the
 * row's reset, the start's compounds in its hover and name.
 */
export const BuilderCompound: React.FC<BuilderCompoundProps> = ({ row, onCompound, onReset }) => {
  const compound = row.compound;
  if (!compound) return null;
  if (compound.editable.length === 0) {
    return <span className="flex items-center gap-2 pl-5"><CompoundSquare wheels={compound.start} /><span className="text-lmu-muted">kept from the start</span></span>;
  }
  const was = `Was ${movedWheels(compound).map(wheel => `${SLOT_NAMES[wheel].toLowerCase()} ${compound.start[wheel] ?? 'not on the setup'}`).join(', ')}`;
  return (
    <span className="flex items-center gap-2 pl-4">
      <span role="group" aria-label="Tyre compounds" className="inline-grid grid-cols-2" data-testid="builder-compound-row">
        {WHEELS.map(wheel => (compound.editable.includes(wheel)
          ? <WheelPick key={wheel} compound={compound} wheel={wheel} onCompound={onCompound} />
          : <WheelReadout key={wheel} compound={compound} wheel={wheel} />))}
      </span>
      {row.changed && <ResetCount row={row} text="changed" was={was} tone={stepsTone(null)} onReset={onReset} />}
    </span>
  );
};
