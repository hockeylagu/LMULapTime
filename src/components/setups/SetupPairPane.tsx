import React from 'react';
import { ArrowRight } from 'lucide-react';
import { CompoundSquare } from '../common/tyres/CompoundDot.js';
import { SetupMeter } from './SetupMeter.js';
import { nameHover, pairLabels, rowPairs, SLOT_NAMES, stepsText, type SheetCell, type SheetGroup, type SheetPair, type SheetRow } from './setupSheetRows.js';

/** Per position of a pane: the marker, A's value, the arrow, B's value and the steps between them. */
const SLOT_COLUMNS = 5;

/** The positions a pane lines up: the four wheels when a row shows them, front and rear when one shows axles, else one. */
const paneSlots = (groups: readonly SheetGroup[]): 1 | 2 | 4 => {
  const rows = groups.flatMap(group => group.rows);
  if (rows.some(row => row.layout === 'wheels')) return 4;
  return rows.some(row => row.layout === 'axles') ? 2 : 1;
};

/** Where each of a row's pairs sits among the pane's positions: an axle's rear lines up with the rear left wheel. */
function placePairs(row: SheetRow, slots: 1 | 2 | 4): Array<SheetPair | null> {
  const placed: Array<SheetPair | null> = Array.from({ length: slots }, () => null);
  const pairs = rowPairs(row);
  pairs.forEach((pair, index) => { placed[row.layout === 'axles' && slots === 4 ? index * 2 : index] = pair; });
  return placed;
}

/** A row's tier: fixed and locked rows faint, per-run rows and rows that read the same quiet, a differing row bright. */
type PairTone = 'faint' | 'quiet' | 'equal' | 'changed';

function pairTone(row: SheetRow, pair: SheetPair): PairTone {
  if (row.fixed || (row.locked && !row.differs)) return 'faint';
  if (row.quiet || !row.differs) return 'quiet';
  return pair.differs ? 'changed' : 'equal';
}

/** The value text per tier: an equal pair inside a differing row steps down, a differing pair is bright. */
const VALUE_TONE: Record<PairTone, string> = {
  faint: 'text-lmu-faint', quiet: 'text-lmu-text-soft', equal: 'text-lmu-muted', changed: 'text-lmu-text font-bold',
};

const nameTone = (row: SheetRow): string => {
  if (row.fixed) return 'text-lmu-faint';
  if (row.quiet) return 'text-lmu-muted';
  if (row.differs) return 'text-lmu-text font-semibold';
  return row.locked ? 'text-lmu-faint' : 'text-lmu-muted';
};

/** One side's value: its meter (none on a fixed row; its width kept), then its label, or the compound square. */
const Value: React.FC<{ row: SheetRow; cell: SheetCell; label: string | null; tone: PairTone; side: 'A' | 'B' }> = ({ row, cell, label, tone, side }) => (
  <span title={cell.wheels ? undefined : `${side}: ${cell.title}`} className="flex items-center whitespace-nowrap" data-testid={side === 'A' ? 'setup-pair-a' : 'setup-pair-b'}>
    <span className="sr-only">{side} </span>
    {cell.wheels ? <CompoundSquare wheels={cell.wheels} /> : (
      <>
        <SetupMeter meter={row.fixed ? null : cell.meter} />
        {cell.notRecorded
          ? <span className="text-lmu-muted" data-testid="setup-not-recorded">not recorded</span>
          : <span className={`font-mono tabular-nums ${cell.label === null ? 'text-lmu-faint' : VALUE_TONE[tone]}`}>{label ?? '—'}</span>}
      </>
    )}
  </span>
);

const Arrow: React.FC<{ changed: boolean }> = ({ changed }) => (
  <ArrowRight aria-hidden="true" className={`size-3 shrink-0 ${changed ? 'text-lmu-info' : 'text-lmu-faint'}`} data-testid={changed ? 'setup-change-arrow' : undefined} />
);

const Steps: React.FC<{ pair: SheetPair; changed: boolean }> = ({ pair, changed }) => (changed && pair.steps !== null ? (
  <span title={`${Math.abs(pair.steps)} ${Math.abs(pair.steps) === 1 ? 'position' : 'positions'} ${pair.steps > 0 ? 'up' : 'down'} from A`}>{stepsText(pair.steps)}</span>
) : null);

const STEPS = 'whitespace-nowrap font-mono tabular-nums text-lmu-info';

/** The pair's parts: its tier, the two labels (the unit once when both share it) and whether it changed. */
function pairParts(row: SheetRow, pair: SheetPair) {
  const tone = pairTone(row, pair);
  const [a, b] = pairLabels(pair.a.label, pair.b.label);
  return { tone, a, b, changed: tone === 'changed' };
}

/** One position of a compared row in the pane's columns: "F 5.3 → 5.0 cm −3", the steps after a differing pair. */
const Pair: React.FC<{ row: SheetRow; pair: SheetPair; last: boolean }> = ({ row, pair, last }) => {
  const { tone, a, b, changed } = pairParts(row, pair);
  return (
    <>
      <td className="whitespace-nowrap pr-1">
        <span aria-hidden="true" className="inline-block w-4 text-[10px] font-bold uppercase tracking-wider text-lmu-faint">{pair.slot ?? ''}</span>
        {pair.slot && <span className="sr-only">{SLOT_NAMES[pair.slot]} </span>}
      </td>
      <td><Value row={row} cell={pair.a} label={a} tone={tone} side="A" /></td>
      <td className="px-1.5"><Arrow changed={changed} /></td>
      <td><Value row={row} cell={pair.b} label={b} tone={tone} side="B" /></td>
      <td className={`pl-1.5 ${STEPS} ${last ? '' : 'pr-4'}`} data-testid="setup-pair-steps"><Steps pair={pair} changed={changed} /></td>
    </>
  );
};

/**
 * A whole-car value in a pane whose columns are the axles' or wheels': A's value starts on the axles' A edge, and the
 * arrow, B's value and the steps follow it in one cell, so a long label ("Non-adjustable") never widens their columns.
 */
const SpanningPair: React.FC<{ row: SheetRow; pair: SheetPair; slots: 2 | 4 }> = ({ row, pair, slots }) => {
  const { tone, a, b, changed } = pairParts(row, pair);
  return (
    <>
      <td className="pr-1" />
      <td colSpan={SLOT_COLUMNS * slots - 1}>
        <span className="flex items-center gap-1.5">
          <Value row={row} cell={pair.a} label={a} tone={tone} side="A" />
          <Arrow changed={changed} />
          <Value row={row} cell={pair.b} label={b} tone={tone} side="B" />
          <span className={`pl-1.5 ${STEPS}`} data-testid="setup-pair-steps"><Steps pair={pair} changed={changed} /></span>
        </span>
      </td>
    </>
  );
};

const PairRow: React.FC<{ row: SheetRow; slots: 1 | 2 | 4 }> = ({ row, slots }) => {
  const placed = placePairs(row, slots);
  return (
    // The compound row is the one taller row: its squares of four tyre indicators (42px) with the usual padding.
    <tr className={row.cells[0][0]?.wheels || row.cells[1][0]?.wheels ? 'h-12' : 'h-7'} data-testid="setup-row" data-differs={row.differs || undefined}
      data-fixed={row.fixed || undefined} data-locked={row.locked || undefined} data-per-run={row.quiet || undefined}>
      <th scope="row" className={`w-full whitespace-nowrap pr-3 text-left font-normal ${nameTone(row)}`}>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${row.differs ? 'bg-lmu-info' : ''}`} data-testid={row.differs ? 'setup-difference-mark' : undefined} />
          {row.differs && <span className="sr-only">Differs: </span>}
          <span title={nameHover(row)}>{row.name}</span>
        </span>
      </th>
      {row.layout === 'single' && slots > 1
        ? <SpanningPair row={row} pair={rowPairs(row)[0]} slots={slots as 2 | 4} />
        : placed.map((pair, index) => (pair
          ? <Pair key={index} row={row} pair={pair} last={index === placed.length - 1} />
          : <td key={index} colSpan={SLOT_COLUMNS} />))}
    </tr>
  );
};

/**
 * One pane of a comparison: its groups as one table, each row's values paired by position (A's beside B's with an
 * arrow), so A's values, the arrows, B's values and the steps each line up in a column from row to row; a whole-car
 * value among axles or wheels starts on their A edge and runs on in one cell.
 */
export const SetupPairPane: React.FC<{ groups: SheetGroup[] }> = ({ groups }) => {
  const slots = paneSlots(groups);
  return (
    <table className="w-full text-xs" data-testid="setup-pane">
      <caption className="sr-only">{groups.map(group => group.name).join(', ')}</caption>
      {groups.map((group, position) => (
        <tbody key={group.id} className="divide-y divide-lmu-border/40" data-testid="setup-group">
          <tr className={`${position === 0 ? 'h-7' : 'h-12'} border-b border-lmu-border/60`}>
            <th scope="colgroup" colSpan={1 + SLOT_COLUMNS * slots} className="pb-1 text-left align-bottom text-[10px] font-bold uppercase tracking-wider text-lmu-muted">{group.name}</th>
          </tr>
          {group.rows.map(row => <PairRow key={row.id} row={row} slots={slots} />)}
        </tbody>
      ))}
    </table>
  );
};
