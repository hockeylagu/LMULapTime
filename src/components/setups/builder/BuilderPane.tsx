import React from 'react';
import type { SetupWheel } from '../../../../shared/types/cars/carSetup.js';
import { SetupMeter } from '../SetupMeter.js';
import { LOCKED, NOT_ADJUSTABLE, SLOT_NAMES, stepsText, stepsTone } from '../setupSheetRows.js';
import { BuilderCompound, compoundHint } from './BuilderCompound.js';
import { DEFAULT_MARK, type BuilderCell, type BuilderGroup, type BuilderRow } from './builderSheet.js';
import { BuilderStepper } from './BuilderStepper.js';
import { ResetCount } from './ResetCount.js';

/** Per position of a pane: the marker, the value now and the steps (or the default mark); the start is in the hover. */
const SLOT_COLUMNS = 3;

export interface BuilderPaneProps {
  groups: BuilderGroup[];
  onStep: (key: string, delta: number) => void;
  onSet: (key: string, position: number) => void;
  /** Sets a wheel's tyre compound to a choice of its list (`setBuilderCompound`). */
  onCompound: (wheel: SetupWheel, choice: number) => void;
  onReset: (row: BuilderRow) => void;
}

/** How a value is changed: by steps, to a position, a wheel's compound to a choice, or its row back to the start. */
type Edit = Pick<BuilderPaneProps, 'onStep' | 'onSet' | 'onCompound' | 'onReset'>;

const paneSlots = (groups: readonly BuilderGroup[]): 1 | 2 | 4 => {
  const rows = groups.flatMap(group => group.rows);
  if (rows.some(row => row.layout === 'wheels')) return 4;
  return rows.some(row => row.layout === 'axles') ? 2 : 1;
};

/**
 * A setup change is marked with the neutral accent; a per-run one never is (DESIGN.md, Neutral Difference Rule). An
 * editable per-run row reads like any editable row; a per-run readout keeps the quiet tier.
 */
const marked = (row: BuilderRow) => row.changed && !row.perRun;

function nameTone(row: BuilderRow): string {
  if (row.fixed || row.locked) return 'text-lmu-faint';
  if (row.perRun && !row.editable) return 'text-lmu-muted';
  return marked(row) ? 'text-lmu-text font-semibold' : 'text-lmu-text-soft';
}

function valueTone(row: BuilderRow, cell: BuilderCell): string {
  if (row.fixed || row.locked) return 'text-lmu-faint';
  // A bare position ("7 of 12") is no value: it reads quieter than one, changed or not.
  if (cell.unlabeled) return cell.changed ? 'text-lmu-text-soft font-bold' : 'text-lmu-muted';
  if (!cell.key) return 'text-lmu-text-soft';
  return cell.changed ? 'text-lmu-text font-bold' : 'text-lmu-text';
}

const slotName = (row: BuilderRow, cell: BuilderCell) => (cell.slot ? `${row.name}, ${SLOT_NAMES[cell.slot].toLowerCase()}` : row.name);

/** The start's value in words once the value moved from it: "Was 3.9 deg"; null otherwise. */
export function wasText(cell: BuilderCell): string | null {
  if (!cell.changed || cell.startLabel === null || cell.steps === null || cell.steps === 0) return null;
  return `Was ${cell.startLabel}`;
}

/** The value now: a stepper for an editable value, else the start's label as a readout (its meter, no control). */
const Now: React.FC<{ row: BuilderRow; cell: BuilderCell; edit: Edit }> = ({ row, cell, edit }) => {
  const tone = valueTone(row, cell);
  if (cell.key !== null && cell.count !== null) {
    return <BuilderStepper cell={{ ...cell, key: cell.key, count: cell.count }} name={slotName(row, cell)} tone={tone} was={wasText(cell)} onStep={edit.onStep} onSet={edit.onSet} />;
  }
  return (
    <span className="inline-flex items-center whitespace-nowrap pl-0.5" title={cell.title} data-testid="builder-readout">
      <SetupMeter meter={row.fixed ? null : cell.meter} />
      <span className={`font-mono tabular-nums ${tone}`}>{cell.label}</span>
    </span>
  );
};

/**
 * The steps from the start ("+3", coloured by direction) as the row's reset: a button that reads as the count,
 * its hover and accessible name the start and what a click does. A value the start lacks that the driver set reads
 * "changed" the same way; one not touched yet, the default mark.
 */
const Steps: React.FC<{ row: BuilderRow; cell: BuilderCell; onReset: BuilderPaneProps['onReset'] }> = ({ row, cell, onReset }) => {
  if (cell.fromDefault) return <span className="whitespace-nowrap text-lmu-muted" title={`The car's default: ${DEFAULT_MARK}`} data-testid="builder-default">default</span>;
  if (!cell.changed) return null;
  const was = wasText(cell) ?? "Not in the starting setup: the car's default";
  return <ResetCount row={row} text={cell.steps === null ? 'changed' : stepsText(cell.steps)} was={was} tone={stepsTone(cell.steps)} onReset={onReset} mono={cell.steps !== null} />;
};

// The steps column is as wide as "default" whether or not a value moved, so a change never shifts the columns.
const STEPS_CELL = 'inline-block min-w-11';

const Slot: React.FC<{ row: BuilderRow; cell: BuilderCell; last: boolean; edit: Edit }> = ({ row, cell, last, edit }) => (
  <>
    <td className="whitespace-nowrap pr-1">
      <span aria-hidden="true" className="inline-block w-4 text-[10px] font-bold uppercase tracking-wider text-lmu-faint">{cell.slot ?? ''}</span>
    </td>
    <td><Now row={row} cell={cell} edit={edit} /></td>
    <td className={`pl-1.5 ${last ? '' : 'pr-4'}`}><span className={STEPS_CELL}><Steps row={row} cell={cell} onReset={edit.onReset} /></span></td>
  </>
);

const Row: React.FC<{ row: BuilderRow; slots: 1 | 2 | 4; edit: Edit }> = ({ row, slots, edit }) => {
  const placed: Array<BuilderCell | null> = Array.from({ length: slots }, () => null);
  row.cells.forEach((cell, index) => { placed[row.layout === 'axles' && slots === 4 ? index * 2 : index] = cell; });
  return (
    <tr className={row.compound ? 'h-14' : 'h-7'} data-testid="builder-row" data-changed={row.changed || undefined} data-fixed={row.fixed || undefined}
      data-per-run={row.perRun || undefined} data-default={row.fromDefault || undefined} data-locked={row.locked || undefined}>
      <th scope="row" className={`w-full whitespace-nowrap pr-3 text-left font-normal ${nameTone(row)}`}>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${marked(row) ? 'bg-lmu-info' : ''}`} data-testid={marked(row) ? 'builder-change-mark' : undefined} />
          {marked(row) && <span className="sr-only">Changed: </span>}
          <span title={row.fixed ? `${row.name}: ${NOT_ADJUSTABLE}` : row.locked ? `${row.name}: ${LOCKED}` : compoundHint(row)}>{row.name}</span>
        </span>
      </th>
      {row.compound ? (
        <td colSpan={SLOT_COLUMNS * slots} title={row.compound.editable.length ? undefined : compoundHint(row)}>
          <BuilderCompound row={row} onCompound={edit.onCompound} onReset={edit.onReset} />
        </td>
      ) : placed.map((cell, index) => (cell ? <Slot key={index} row={row} cell={cell} last={index === placed.length - 1} edit={edit} />
          : <td key={index} colSpan={SLOT_COLUMNS} />))}
    </tr>
  );
};

/**
 * One pane of the setup builder: its groups as one table, so the values now and the steps line up in columns from
 * row to row, as a comparison's do (`SetupPairPane`), the value now being the stepper and the steps the row's reset. A whole-car value
 * sits in the first position's column, so every row's < and > are at the same place.
 */
export const BuilderPane: React.FC<BuilderPaneProps> = ({ groups, onStep, onSet, onCompound, onReset }) => {
  const slots = paneSlots(groups);
  const edit: Edit = { onStep, onSet, onCompound, onReset };
  return (
    <table className="w-full text-xs" data-testid="builder-pane">
      <caption className="sr-only">{groups.map(group => group.name).join(', ')}</caption>
      {groups.map((group, position) => (
        <tbody key={group.id} className="divide-y divide-lmu-border/40" data-testid="builder-group">
          <tr className={`${position === 0 ? 'h-7' : 'h-12'} border-b border-lmu-border/60`}>
            <th scope="colgroup" colSpan={1 + SLOT_COLUMNS * slots} className="pb-1 text-left align-bottom text-[10px] font-bold uppercase tracking-wider text-lmu-muted">
              {group.name}
              {group.hidden && (
                <span className="ml-2 font-normal normal-case tracking-normal text-lmu-faint" title={`Not adjustable here: ${group.hidden.join(', ')}. "All settings" shows them.`} data-testid="builder-group-hidden">
                  {group.hidden.length === 1 ? `${group.hidden[0]} not adjustable` : `${group.hidden.length} not adjustable`}
                </span>
              )}
            </th>
          </tr>
          {group.rows.map(row => <Row key={row.id} row={row} slots={slots} edit={edit} />)}
        </tbody>
      ))}
    </table>
  );
};
