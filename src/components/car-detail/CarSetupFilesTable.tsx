import React from 'react';
import { Link, useNavigate } from 'react-router';
import { StickyNote } from 'lucide-react';
import type { CarSetupFile, CarSetupUse } from '../../../shared/types/cars/carSetup.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { LastDriven } from '../cars/CarCard.js';
import { carSetupsHref, type SetupSlot } from '../setups/setupText.js';
import { SetupCompareTick } from './SetupCompareTick.js';

const HEADERS: ReadonlyArray<{ label: string; width: string; align: 'left' | 'right'; hint?: string }> = [
  { label: 'Compare', width: 'w-[8%]', align: 'left', hint: 'Tick two setups to compare them' },
  { label: 'File', width: 'w-[36%]', align: 'left' },
  { label: 'Folder', width: 'w-[20%]', align: 'left' },
  { label: 'Saved', width: 'w-[18%]', align: 'right' },
  { label: 'Driven', width: 'w-[18%]', align: 'right' },
];

const LINK = `rounded-sm hover:underline underline-offset-4 ${FOCUS_RING}`;

/** The runs of the car's driven setups that read the same as a file or a saved setup (its `carSetupKeys`). */
export const drivenRuns = (carSetupKeys: readonly string[], setups: readonly CarSetupUse[]): number =>
  setups.reduce((sum, use) => sum + (carSetupKeys.includes(use.carSetupKey) ? use.runs : 0), 0);

/** Runs driven, or a muted "Not driven". */
export const DrivenRuns: React.FC<{ runs: number }> = ({ runs }) => (runs === 0
  ? <span className="font-sans text-lmu-muted">Not driven</span>
  : <>{runs.toLocaleString()} {runs === 1 ? 'run' : 'runs'}</>);

interface FileRowProps { carId: string; file: CarSetupFile; runs: number; ticked: boolean; full: boolean; onTick: (ticked: boolean) => void; }

/** One setup file: a click opens it in the sheet; the tick picks it for the comparison, as a driven setup's row. */
const FileRow: React.FC<FileRowProps> = ({ carId, file, runs, ticked, full, onTick }) => {
  const navigate = useNavigate();
  const href = carSetupsHref(carId, { folder: file.folder, name: file.name });
  const open = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('a, input, label')) return;
    void navigate(href);
  };
  return (
    <tr data-testid="car-setup-file-row" onClick={open} className="cursor-pointer hover:bg-lmu-cardHover transition-colors">
      <td className="px-3 py-2"><SetupCompareTick what={`the ${file.name} setup file`} ticked={ticked} full={full} onTick={onTick} /></td>
      <th scope="row" className="px-3 py-2 text-left font-semibold text-lmu-text">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link to={href} title={file.name} className={`truncate ${LINK}`}>{file.name}</Link>
          {file.notes !== '' && (
            <span className="shrink-0 text-lmu-muted" title={file.notes} role="img" aria-label={`Notes: ${file.notes}`}>
              <StickyNote className="size-3" aria-hidden="true" />
            </span>
          )}
        </span>
      </th>
      <td className="px-3 py-2 text-lmu-text-soft"><span className="block truncate" title={file.folder}>{file.folder}</span></td>
      <td className="px-3 py-2 text-right font-mono tabular-nums text-lmu-muted"><LastDriven timestamp={file.savedTimestamp} /></td>
      <td className="px-3 py-2 text-right font-mono tabular-nums text-lmu-text-soft"><DrivenRuns runs={runs} /></td>
    </tr>
  );
};

interface CarSetupFilesTableProps {
  carId: string;
  files: readonly CarSetupFile[];
  setups: readonly CarSetupUse[];
  /** The card's ticks, shared with the driven setups: two in any mix. */
  isTicked: (slot: SetupSlot) => boolean;
  full: boolean;
  onTick: (slot: SetupSlot, ticked: boolean) => void;
}

/** The setup files of the car in the game's settings folder, latest saved first; a row opens the file in the sheet. */
export const CarSetupFilesTable: React.FC<CarSetupFilesTableProps> = ({ carId, files, setups, isTicked, full, onTick }) => (
  <div data-testid="car-setup-files">
    <h4 className="mb-1 text-[10px] font-bold uppercase tracking-wider text-lmu-muted">Setup files</h4>
    {files.length === 0 ? (
      <p className="text-xs text-lmu-muted">No setup file for this car in the game's settings folder.</p>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-left text-xs">
          <caption className="sr-only">Setup files of this car in the game's settings folder, latest saved first</caption>
          <colgroup>{HEADERS.map(header => <col key={header.label} className={header.width} />)}</colgroup>
          <thead className="bg-lmu-bg/80 uppercase tracking-wider text-[11px] font-bold text-lmu-muted border-b border-lmu-border">
            <tr>
              {HEADERS.map(header => (
                <th key={header.label} scope="col" title={header.hint} className={`px-3 py-3 ${header.align === 'right' ? 'text-right' : 'text-left'}`}>{header.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-lmu-border/60">
            {files.map(file => {
              const slot = { folder: file.folder, name: file.name };
              return (
                <FileRow key={`${file.folder}/${file.name}`} carId={carId} file={file} runs={drivenRuns(file.carSetupKeys, setups)}
                  ticked={isTicked(slot)} full={full} onTick={ticked => onTick(slot, ticked)} />
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </div>
);
