import React, { useMemo } from 'react';
import type { SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import type { SetupSource } from './SetupColumnHead.js';
import { SetupMeter } from './SetupMeter.js';
import { CompoundSquare } from '../common/tyres/CompoundDot.js';
import { SetupPairPane } from './SetupPairPane.js';
import { buildSetupSheet, COMPOUND_ROW, hiddenByDefault, nameHover, SLOT_NAMES, visibleSheetGroups, type SheetCell, type SheetGroup, type SheetRow } from './setupSheetRows.js';
import { hiddenDifferencesText, hiddenSameText } from './setupText.js';

export interface SetupSheetProps {
  /** One setup, or two side by side on the same rows. */
  setups: readonly SetupViewContent[];
  /** Also the rows hidden by default: not adjustable on the car, or locked by a fixed setup session. */
  allSettings: boolean;
  differencesOnly?: boolean;
  /** With two setups: the "A" and "B" heads, side by side over the sheet. */
  heads?: readonly [React.ReactNode, React.ReactNode];
  /**
   * A car's setups: a per-run row (the load, the cockpit adjustments) is quiet and never a difference, with a line
   * saying whose values it shows: a driven setup's latest run, a setup file's or a saved setup's stored ones. A
   * session's sheet leaves it off: there the values are that run's.
   */
  perRunApart?: boolean;
  /** Per setup, what it is (`perRunApart`'s line); driven setups when absent. */
  kinds?: readonly SetupKind[];
  /**
   * Per setup, the settings its session left free when it fixed the setup (`SessionSetupRun.freeKeys`); null or absent
   * for a whole setup. The others hide with the non-adjustable rows until "All settings".
   */
  freeKeys?: readonly (readonly string[] | null)[];
}

type SetupKind = SetupSource['kind'];

/** Every setup is a driven one. */
const DRIVEN: readonly SetupKind[] = [];
/** Every setup is whole. */
const NONE_LOCKED: readonly (readonly string[] | null)[] = [];

const PER_RUN_ROWS = 'fuel, brake balance, traction control and the like';

/** Whose stored values a file or a saved setup shows, alone and beside a driven setup. */
const STORED = { file: ['the values the file was saved with', 'the saved values for the file'], saved: ['the values it was saved with', 'the saved values for the saved setup'] } as const;

/** The per-run line under a car's sheet: whose per-run values each column shows. */
function perRunNote(size: 1 | 2, kinds: readonly SetupKind[]): string {
  const [first = 'driven', second = 'driven'] = kinds;
  if (size === 1) {
    return `Muted rows (${PER_RUN_ROWS}) are set for each run, not in the setup: they show ${first === 'driven' ? 'the latest run' : STORED[first][0]}.`;
  }
  const stored = [first, second].filter((kind): kind is keyof typeof STORED => kind !== 'driven');
  let whose: string;
  if (stored.length === 0) whose = "each setup's latest run";
  else if (stored.length === 1) whose = `the latest run for the driven setup, ${STORED[stored[0]][1]}`;
  else whose = stored.every(kind => kind === 'file') ? 'the values each file was saved with' : 'the values each was saved with';
  return `Fuel, brake balance, traction control and the like are set for each run, not in the setup: they are never marked and show ${whose}.`;
}

/** Whole class names per pane count, so Tailwind finds them. */
const PANE_COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' } as const;
/** Each setup's values take four columns: a whole-car value spans them, an axle two, a wheel one. */
const SPAN = { single: 4, axles: 2, wheels: 1 } as const;

/** A group's height in rows: its heading, its rows and the gap under it. */
const groupHeight = (group: { rows: readonly unknown[] }) => group.rows.length + 2;

/** Groups in order across `count` panes of about equal height: each group goes to the pane its middle falls in, the first to the first. */
export function splitPanes<G extends { rows: readonly unknown[] }>(groups: readonly G[], count: number): G[][] {
  const total = groups.reduce((sum, group) => sum + groupHeight(group), 0);
  const panes: G[][] = Array.from({ length: count }, () => []);
  let start = 0;
  for (const group of groups) {
    const middle = start + groupHeight(group) / 2;
    panes[start === 0 ? 0 : Math.min(count - 1, Math.floor((middle / total) * count))].push(group);
    start += groupHeight(group);
  }
  return panes;
}

/** A row hidden until "All settings" (locked, not in the garage) reads like a non-adjustable one, faint. */
const valueTone = (row: SheetRow): string => {
  if (hiddenByDefault(row)) return 'text-lmu-faint';
  return row.quiet ? 'text-lmu-text-soft' : 'text-lmu-text';
};

const nameTone = (row: SheetRow): string => {
  if (hiddenByDefault(row)) return 'text-lmu-faint';
  return row.quiet ? 'text-lmu-muted' : 'text-lmu-text-soft';
};

/**
 * One value: the wheel or axle marker (its width kept on a whole-car value, so every value starts on one edge), the
 * meter, then the label, never cut: the setting's name gives way first.
 */
const Slot: React.FC<{ row: SheetRow; cell: SheetCell; last: boolean }> = ({ row, cell, last }) => (
  <td colSpan={SPAN[row.layout]} title={cell.wheels ? undefined : cell.title} className={`whitespace-nowrap ${last ? '' : 'pr-1.5'}`}>
    <span className="flex items-center gap-1">
      <span aria-hidden="true" className="w-4 shrink-0 text-[10px] font-bold uppercase tracking-wider text-lmu-faint">{cell.slot ?? ''}</span>
      {cell.slot && <span className="sr-only">{SLOT_NAMES[cell.slot]} </span>}
      {cell.wheels ? (
        // The compound: the four wheels as a square of tyre indicators, each wheel's whole label on hover; no meter.
        <CompoundSquare wheels={cell.wheels} />
      ) : (
        <>
          {row.id !== COMPOUND_ROW && <SetupMeter meter={row.fixed ? null : cell.meter} />}
          <span className={`font-mono tabular-nums ${cell.label === null ? 'text-lmu-faint' : valueTone(row)}`}>{cell.label ?? '—'}</span>
        </>
      )}
    </span>
  </td>
);

const Row: React.FC<{ row: SheetRow }> = ({ row }) => (
  // The compound row is the one taller row: its square of four tyre indicators (42px) with the usual padding.
  <tr className={row.id === COMPOUND_ROW ? 'h-14' : 'h-7'} data-testid="setup-row" data-differs={row.differs || undefined} data-fixed={row.fixed || undefined}
    data-locked={row.locked || undefined} data-per-run={row.quiet || undefined}>
    {/* The name is never cut: it keeps its whole width and the column takes the spare room. */}
    <th scope="row" className={`w-full whitespace-nowrap pr-2 text-left font-normal ${nameTone(row)}`}>
      <span className="flex items-center gap-1.5"><span title={nameHover(row)}>{row.name}</span></span>
    </th>
    {row.cells[0].map((cell, index) => <Slot key={cell.slot ?? 'value'} row={row} cell={cell} last={index === row.cells[0].length - 1} />)}
  </tr>
);

/** One pane of a single setup: its groups as one table, so the value columns line up from group to group. */
const Pane: React.FC<{ groups: SheetGroup[] }> = ({ groups }) => (
  <table className="w-full text-xs" data-testid="setup-pane">
    <caption className="sr-only">{groups.map(group => group.name).join(', ')}</caption>
    {groups.map((group, position) => (
      <tbody key={group.id} className="divide-y divide-lmu-border/40" data-testid="setup-group">
        <tr className={`${position === 0 ? 'h-7' : 'h-12'} border-b border-lmu-border/60`}>
          <th scope="colgroup" colSpan={5} className="pb-1 text-left align-bottom text-[10px] font-bold uppercase tracking-wider text-lmu-muted">{group.name}</th>
        </tr>
        {group.rows.map(row => <Row key={row.id} row={row} />)}
      </tbody>
    ))}
  </table>
);

/**
 * A setup sheet: the setting groups as label and value rows in panes, one row height everywhere. A per-wheel setting
 * is one row (front and rear, or the four wheels); a value's place in its range is on hover, with a hairline meter for
 * a setting of three or more positions. With two setups, each position pairs A's value with B's ("5.3 → 5.0 cm", the
 * steps between them after a differing pair), under the "A" and "B" heads (`SetupPairPane`); a change is marked by
 * text tier and one neutral accent, never a signal colour. Nothing here suggests a value can be changed. A setting the
 * session locked (`freeKeys`) hides with the non-adjustable ones; two setups that differ only there never read the same.
 */
export const SetupSheet: React.FC<SetupSheetProps> = ({ setups, allSettings, differencesOnly = false, heads, perRunApart = false, kinds = DRIVEN, freeKeys = NONE_LOCKED }) => {
  const size = setups.length === 2 ? 2 : 1;
  const model = useMemo(() => buildSetupSheet(setups, { perRunApart, freeKeys, kinds }), [setups, perRunApart, freeKeys, kinds]);
  const groups = visibleSheetGroups(model.groups, { allSettings, differencesOnly: size === 2 && differencesOnly, pair: size === 2 });
  const hidden = size === 2 && !allSettings && model.hiddenDifferences > 0;
  const shownDiffer = model.groups.some(group => group.rows.some(row => row.differs && !hiddenByDefault(row)));
  let empty = model.anyLocked ? 'No setting is adjustable on this car or left open by the session: "All settings" shows every setting.' : 'No setting is adjustable on this car: "All settings" shows every setting.';
  if (size === 2 && differencesOnly) empty = hidden ? 'No setting either setup could change differs.' : 'No setting differs.';
  // Three panes for one setup, two for a pair; one fewer when a row shows four wheels, so no value is ever cut.
  const wheels = groups.some(group => group.rows.some(row => row.layout === 'wheels'));
  const paneCount = ((size === 2 ? 2 : 3) - (wheels ? 1 : 0)) as 1 | 2 | 3;
  const panes = splitPanes(groups, paneCount);
  const perRunShown = groups.some(group => group.rows.some(row => row.quiet));

  return (
    <div className="space-y-3" data-testid="setup-sheet">
      {size === 2 && heads && (
        <div className="grid grid-cols-2 gap-x-6 border-b border-lmu-border pb-2" data-testid="setup-heads">{heads}</div>
      )}
      {model.identical && <p role="status" className="text-xs text-lmu-text-soft">The two setups read the same: no setting differs.</p>}
      {size === 2 && !model.identical && (
        <p className="text-xs text-lmu-muted" data-testid="setup-compare-legend">
          Each value is A&apos;s, B&apos;s on hover; the number after it is B&apos;s garage clicks from A:{' '}
          <span className="font-mono tabular-nums text-lmu-orange">+3</span> higher, <span className="font-mono tabular-nums text-lmu-info">−3</span> lower.
        </p>
      )}
      {hidden && (
        <p role="status" className="text-xs text-lmu-text-soft" data-testid="setup-hidden-differences">{hiddenDifferencesText(model.hiddenDifferences, shownDiffer)}</p>
      )}
      {size === 2 && allSettings && model.hiddenSame > 0 && (
        <p className="text-xs text-lmu-muted" data-testid="setup-hidden-same">{hiddenSameText(model.hiddenSame)}</p>
      )}
      {groups.length === 0 ? (
        <p role="status" className="py-6 text-center text-xs text-lmu-muted">{empty}</p>
      ) : (
        <div className={`grid ${PANE_COLUMNS[paneCount]} items-start gap-x-6`}>
          {panes.map((pane, index) => (
            <div key={index} className="min-w-0">
              {pane.length > 0 && (size === 2 ? <SetupPairPane groups={pane} /> : <Pane groups={pane} />)}
            </div>
          ))}
        </div>
      )}
      {perRunApart && perRunShown && (
        <p className="text-xs text-lmu-muted" data-testid="setup-per-run-note">{perRunNote(size, kinds)}</p>
      )}
    </div>
  );
};
