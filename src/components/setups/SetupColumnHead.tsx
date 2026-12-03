import React from 'react';
import { Link } from 'react-router';
import { Bookmark, FileText, X } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import type { CarSetupFile, CarSetupUse, SavedSetup, SetupCircuit } from '../../../shared/types/cars/carSetup.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { LastDriven } from '../cars/CarCard.js';
import { SetupNames } from './SetupNames.js';
import { CONDITIONS_WORDS, FIXED_SETUP_HINT, OPEN_SETUP_HINT, savedRuleHint, SESSION_WORDS } from './setupText.js';

const LINK = `rounded-sm text-lmu-text-soft hover:text-white underline underline-offset-4 decoration-lmu-rule ${FOCUS_RING}`;

/** What a sheet column shows: a driven setup (its row in the car's list), one of the car's setup files or one of its saved setups. */
export type SetupSource = { kind: 'driven'; use: CarSetupUse } | { kind: 'file'; file: CarSetupFile } | { kind: 'saved'; saved: SavedSetup };

/** A circuit's short name (DESIGN.md, Circuit names). */
export const setupCircuitName = (circuit: SetupCircuit): string =>
  getCircuitSpecification(circuit.trackVenue, circuit.trackCourse, null, null, circuit.layoutKey).shortName;

/** A source's title: a driven setup's circuit (short name, the full one on hover), a file's or a saved setup's name. */
export function setupSourceTitle(source: SetupSource): { text: string; hover: string } {
  switch (source.kind) {
    case 'driven': return { text: setupCircuitName(source.use), hover: source.use.track };
    case 'file': return { text: source.file.name, hover: source.file.name };
    case 'saved': return { text: source.saved.name, hover: source.saved.name };
  }
}

/** A driven setup goes by a saved setup's or a setup file's name. */
export const hasNames = (use: CarSetupUse): boolean => use.savedNames.length + use.fileNames.length > 0;

const Dot: React.FC = () => <span aria-hidden="true" className="shrink-0 text-lmu-faint">·</span>;

/**
 * What a setup is in the car's list: its saved setups' and setup files' names when it reads the same as one, its last
 * drive, fixed or open, and its latest session.
 */
const SetupFacts: React.FC<{ use: CarSetupUse }> = ({ use }) => (
  <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap text-[11px] text-lmu-muted">
    {hasNames(use) && <><SetupNames saved={use.savedNames} files={use.fileNames} /><Dot /></>}
    <span className="shrink-0 font-mono tabular-nums"><LastDriven timestamp={use.lastDrivenTimestamp} /></span>
    <Dot />
    <span className="shrink-0 cursor-help" title={use.fixedSetup ? FIXED_SETUP_HINT : OPEN_SETUP_HINT}>{use.fixedSetup ? 'Fixed' : 'Open'}</span>
    <Dot />
    <Link to={`/session/${encodeURIComponent(use.latestSessionId)}`} className={`shrink-0 ${LINK}`} title="Open the latest session with this setup">Latest session</Link>
  </span>
);

/** What a setup file is: "Setup file", its folder (the part that gives way) and when it was saved. */
const SetupFileFacts: React.FC<{ file: CarSetupFile }> = ({ file }) => (
  <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap text-[11px] text-lmu-muted" data-testid="setup-file-facts">
    <span className="inline-flex shrink-0 items-baseline gap-1 text-lmu-text-soft">
      <FileText className="size-3 shrink-0 self-center" aria-hidden="true" />Setup file
    </span>
    <Dot />
    <span className="min-w-0 truncate" title={`Folder: ${file.folder}`}>{file.folder}</span>
    <Dot />
    <span className="shrink-0 font-mono tabular-nums" title="Saved"><span className="sr-only">Saved </span><LastDriven timestamp={file.savedTimestamp} /></span>
  </span>
);

/** What a saved setup is: "Saved setup", its circuit (the part that gives way), its session and conditions, fixed or open, and when it was saved. */
const SavedSetupFacts: React.FC<{ saved: SavedSetup }> = ({ saved }) => (
  <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap text-[11px] text-lmu-muted" data-testid="saved-setup-facts">
    <span className="inline-flex shrink-0 items-baseline gap-1 text-lmu-text-soft">
      <Bookmark className="size-3 shrink-0 self-center" aria-hidden="true" />Saved setup
    </span>
    <Dot />
    <span className="min-w-0 truncate" title={saved.track}>{setupCircuitName(saved)}</span>
    <Dot />
    <span className="shrink-0">{SESSION_WORDS[saved.session]}</span>
    <Dot />
    <span className="shrink-0">{CONDITIONS_WORDS[saved.conditions]}</span>
    <Dot />
    <span className="shrink-0 cursor-help" title={savedRuleHint(saved.fixed)}>{saved.fixed ? 'Fixed' : 'Open'}</span>
    <Dot />
    <span className="shrink-0 font-mono tabular-nums" title="Saved"><span className="sr-only">Saved </span><LastDriven timestamp={saved.createdTimestamp} /></span>
    {saved.updatedTimestamp !== saved.createdTimestamp && (
      <>
        <Dot />
        <span className="shrink-0" title="Last changed: its values, name, circuit, tags or note" data-testid="saved-setup-edited">
          Edited <span className="font-mono tabular-nums"><LastDriven timestamp={saved.updatedTimestamp} /></span>
        </span>
      </>
    )}
  </span>
);

/** A source's facts line: a driven setup's names first, a file's folder or a saved setup's circuit. */
export const SetupSourceFacts: React.FC<{ source: SetupSource }> = ({ source }) => {
  switch (source.kind) {
    case 'driven': return <SetupFacts use={source.use} />;
    case 'file': return <SetupFileFacts file={source.file} />;
    case 'saved': return <SavedSetupFacts saved={source.saved} />;
  }
};

/** Which side of a comparison a setup is: "A" or "B", as its values read "A → B". */
export type SetupSide = 'A' | 'B';

/** A side's tag: the letter on a raised chip, before the head's title and before its line of gear speeds. */
export const SetupTag: React.FC<{ side: SetupSide }> = ({ side }) => (
  <span className="inline-flex size-5 shrink-0 items-center justify-center rounded bg-lmu-raised font-mono text-[11px] font-bold text-lmu-text" data-testid="setup-tag">
    {side}
  </span>
);

/**
 * A comparison head: the side's tag ("A" or "B", so "A → B" in the rows reads one way), the circuit (short name, the
 * full one on hover) or the setup file's or saved setup's name, its facts, then a way to drop it. The heads sit side by
 * side over the sheet, free of the value columns: the facts line is the part that gives way.
 */
export const SetupColumnHead: React.FC<{ source: SetupSource; side: SetupSide; onRemove: () => void }> = ({ source, side, onRemove }) => {
  const title = setupSourceTitle(source);
  const what = source.kind === 'file' ? `${title.text} setup file` : source.kind === 'saved' ? `${title.text} saved setup` : `${title.text} setup`;
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid="setup-column-head">
      <SetupTag side={side} />
      <span className={`${source.kind === 'driven' ? 'shrink-0' : 'min-w-0 max-w-[45%] truncate'} text-sm font-semibold text-lmu-text`} title={title.hover}>{title.text}</span>
      <SetupSourceFacts source={source} />
      <button type="button" onClick={onRemove} aria-label={`Remove the ${what} from the comparison`} title="Remove from the comparison"
        className={`ml-auto shrink-0 rounded p-0.5 text-lmu-faint hover:bg-lmu-raised hover:text-white transition-colors ${FOCUS_RING}`}>
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
