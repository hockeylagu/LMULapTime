import React from 'react';
import { Link, useNavigate } from 'react-router';
import { StickyNote } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import type { CarSetupUse, SavedSetup } from '../../../shared/types/cars/carSetup.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { LastDriven } from '../cars/CarCard.js';
import { carSetupsHref, CONDITIONS_WORDS, SESSION_WORDS, type SetupSlot } from '../setups/setupText.js';
import { DrivenRuns, drivenRuns } from './CarSetupFilesTable.js';
import { SetupCompareTick } from './SetupCompareTick.js';

const HEADERS: ReadonlyArray<{ label: string; width: string; align: 'left' | 'right'; hint?: string }> = [
  { label: 'Compare', width: 'w-[8%]', align: 'left', hint: 'Tick two setups to compare them' },
  { label: 'Name', width: 'w-[22%]', align: 'left' },
  { label: 'Circuit', width: 'w-[14%]', align: 'left' },
  { label: 'Session', width: 'w-[10%]', align: 'left' },
  { label: 'Conditions', width: 'w-[10%]', align: 'left' },
  { label: 'Source', width: 'w-[16%]', align: 'left', hint: 'What the saved setup was copied from' },
  { label: 'Saved', width: 'w-[10%]', align: 'right' },
  { label: 'Driven', width: 'w-[10%]', align: 'right', hint: 'Runs of the driven setups that read the same' },
];

const LINK = `rounded-sm hover:underline underline-offset-4 ${FOCUS_RING}`;

/** Where a saved setup came from: "Driven setup", or "Setup file" and the file's name. */
const Source: React.FC<{ saved: SavedSetup }> = ({ saved }) => {
  if (saved.sourceKind === 'driven' || saved.sourceLabel === null) return <span className="text-lmu-text-soft">Driven setup</span>;
  const name = saved.sourceLabel.slice(saved.sourceLabel.indexOf('/') + 1);
  return <span className="block truncate text-lmu-text-soft" title={`Setup file ${saved.sourceLabel}`}>Setup file {name}</span>;
};

interface SavedRowProps { carId: string; saved: SavedSetup; runs: number; ticked: boolean; full: boolean; onTick: (ticked: boolean) => void; }

/** One saved setup: a click opens it in the sheet; the tick picks it for the comparison, as the other rows. */
const SavedRow: React.FC<SavedRowProps> = ({ carId, saved, runs, ticked, full, onTick }) => {
  const navigate = useNavigate();
  const href = carSetupsHref(carId, { savedId: saved.id });
  const open = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('a, input, label')) return;
    void navigate(href);
  };
  return (
    <tr data-testid="car-saved-setup-row" onClick={open} className="cursor-pointer hover:bg-lmu-cardHover transition-colors">
      <td className="px-3 py-2"><SetupCompareTick what={`the ${saved.name} saved setup`} ticked={ticked} full={full} onTick={onTick} /></td>
      <th scope="row" className="px-3 py-2 text-left font-semibold text-lmu-text">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link to={href} title={saved.name} className={`truncate ${LINK}`}>{saved.name}</Link>
          {saved.note !== '' && (
            <span className="shrink-0 text-lmu-muted" title={saved.note} role="img" aria-label={`Note: ${saved.note}`}>
              <StickyNote className="size-3" aria-hidden="true" />
            </span>
          )}
        </span>
      </th>
      <td className="px-3 py-2 text-lmu-text-soft">
        <span className="block truncate" title={saved.track}>
          {getCircuitSpecification(saved.trackVenue, saved.trackCourse, null, null, saved.layoutKey).shortName}
        </span>
      </td>
      <td className="px-3 py-2 text-lmu-text-soft">{SESSION_WORDS[saved.session]}</td>
      <td className="px-3 py-2 text-lmu-text-soft">{CONDITIONS_WORDS[saved.conditions]}</td>
      <td className="px-3 py-2"><Source saved={saved} /></td>
      <td className="px-3 py-2 text-right font-mono tabular-nums text-lmu-muted"><LastDriven timestamp={saved.createdTimestamp} /></td>
      <td className="px-3 py-2 text-right font-mono tabular-nums text-lmu-text-soft"><DrivenRuns runs={runs} /></td>
    </tr>
  );
};

interface CarSavedSetupsTableProps {
  carId: string;
  saved: readonly SavedSetup[];
  setups: readonly CarSetupUse[];
  /** The card's ticks, shared with the driven setups and the setup files: two in any mix. */
  isTicked: (slot: SetupSlot) => boolean;
  full: boolean;
  onTick: (slot: SetupSlot, ticked: boolean) => void;
}

/** The car's saved setups, latest saved first; a row opens the saved setup in the sheet. Nothing without one. */
export const CarSavedSetupsTable: React.FC<CarSavedSetupsTableProps> = ({ carId, saved, setups, isTicked, full, onTick }) => {
  if (saved.length === 0) return null;
  return (
    <div data-testid="car-saved-setups">
      <h4 className="mb-1 text-[10px] font-bold uppercase tracking-wider text-lmu-muted">Saved setups</h4>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-left text-xs">
          <caption className="sr-only">Saved setups of this car, latest saved first</caption>
          <colgroup>{HEADERS.map(header => <col key={header.label} className={header.width} />)}</colgroup>
          <thead className="bg-lmu-bg/80 uppercase tracking-wider text-[11px] font-bold text-lmu-muted border-b border-lmu-border">
            <tr>
              {HEADERS.map(header => (
                <th key={header.label} scope="col" title={header.hint} className={`px-3 py-3 ${header.align === 'right' ? 'text-right' : 'text-left'}`}>{header.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-lmu-border/60">
            {saved.map(entry => {
              const slot = { savedId: entry.id };
              return (
                <SavedRow key={entry.id} carId={carId} saved={entry} runs={drivenRuns(entry.carSetupKeys, setups)}
                  ticked={isTicked(slot)} full={full} onTick={ticked => onTick(slot, ticked)} />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
