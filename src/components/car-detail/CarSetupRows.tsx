import React from 'react';
import { Link } from 'react-router';
import type { CarSetupFile, CarSetupUse, SavedSetup } from '../../../shared/types/cars/carSetup.js';
import { LastDriven } from '../cars/CarCard.js';
import { SetupNames } from '../setups/SetupNames.js';
import { carSetupsHref, CONDITIONS_WORDS, FIXED_SETUP_HINT, OPEN_SETUP_HINT, savedRuleHint, SESSION_WORDS, setupEditHref } from '../setups/setupText.js';
import { circuitShortName } from './carSetupList.js';
import { CopyEditLink } from './CopyEditLink.js';
import { SetupCompareTick } from './SetupCompareTick.js';
import { CELL, DrivenRuns, EditLink, FIGURE, KindCell, NameWithNote, NoneCell, ROW_LINK, RuleCell, useRowOpen } from './setupRowParts.js';
import { pluralize } from '../../utils/format/countFormat.js';

const ROW = 'cursor-pointer hover:bg-lmu-cardHover transition-colors';

interface TickProps { ticked: boolean; full: boolean; onTick: (ticked: boolean) => void; buildable: boolean; }

/** Where one of the driver's setups came from: "Driven setup", "New setup" (the car's defaults), or "Setup file" and the file's name. */
function sourceText(saved: SavedSetup): string {
  if (saved.sourceKind === 'defaults') return 'New setup';
  if (saved.sourceKind === 'driven' || saved.sourceLabel === null) return 'Driven setup';
  return `Setup file ${saved.sourceLabel.slice(saved.sourceLabel.indexOf('/') + 1)}`;
}

/** One of the driver's setups: a click opens it in the sheet, "Edit" in the builder. */
export const SavedSetupRow: React.FC<TickProps & { carId: string; saved: SavedSetup; runs: number }> = ({ carId, saved, runs, buildable, ticked, full, onTick }) => {
  const href = carSetupsHref(carId, { savedId: saved.id });
  const details = `${SESSION_WORDS[saved.session]} · ${CONDITIONS_WORDS[saved.conditions]} · from ${sourceText(saved)}`;
  return (
    <tr data-testid="car-setup-entry" data-kind="mine" onClick={useRowOpen(href)} className={ROW}>
      <td className={CELL}><SetupCompareTick what={`the ${saved.name} saved setup`} ticked={ticked} full={full} onTick={onTick} /></td>
      <th scope="row" className={`${CELL} text-left font-semibold text-lmu-text`}><NameWithNote href={href} name={saved.name} note={saved.note} noteWord="Note" /></th>
      <KindCell kind="mine" />
      <td className={`${CELL} text-lmu-text-soft`}><span className="block truncate" title={saved.track}>{circuitShortName(saved)}</span></td>
      <RuleCell fixed={saved.fixed} hint={savedRuleHint(saved.fixed)} />
      <td className={`${CELL} text-lmu-text-soft`}><span className="block truncate" title={details}>{details}</span></td>
      <td className={`${FIGURE} text-lmu-muted`}><span title="Last changed"><LastDriven timestamp={saved.updatedTimestamp} /></span></td>
      <td className={`${FIGURE} text-lmu-text-soft`}><DrivenRuns runs={runs} /></td>
      <td className={`${CELL} text-right`}>{buildable && <EditLink href={setupEditHref(carId, { savedId: saved.id })} name={saved.name} />}</td>
    </tr>
  );
};

/** A setup the car ran on a circuit, numbered among those of its circuit: never changed; "Edit" starts a setup of the driver's from a copy. */
export const DrivenSetupRow: React.FC<TickProps & { carId: string; use: CarSetupUse; ordinal: number | null }> = ({ carId, use, ordinal, buildable, ticked, full, onTick }) => {
  const circuit = ordinal === null ? circuitShortName(use) : `${circuitShortName(use)} #${ordinal}`;
  const href = carSetupsHref(carId, { setupId: use.setupId });
  const named = use.savedNames.length + use.fileNames.length > 0;
  const sessions = pluralize(use.sessions, 'session');
  return (
    <tr data-testid="car-setup-entry" data-kind="driven" onClick={useRowOpen(href)} className={ROW}>
      <td className={CELL}><SetupCompareTick what={`the ${circuit} setup`} ticked={ticked} full={full} onTick={onTick} /></td>
      <th scope="row" className={`${CELL} text-left font-semibold text-lmu-text`}>
        {named ? <SetupNames saved={use.savedNames} files={use.fileNames} />
          : <Link to={href} className={`block truncate font-normal text-lmu-text-soft ${ROW_LINK}`} title="Reads as none of your setups or the game's files">Driven setup</Link>}
      </th>
      <KindCell kind="driven" />
      <td className={`${CELL} text-lmu-text-soft`}>
        <span className="block truncate" title={`${use.track}${ordinal === null ? '' : `: the setups driven on this circuit are numbered oldest first`}`}>
          {circuitShortName(use)}{ordinal !== null && <span className="ml-1 font-mono tabular-nums text-lmu-muted">#{ordinal}</span>}
        </span>
      </td>
      <RuleCell fixed={use.fixedSetup} hint={use.fixedSetup ? FIXED_SETUP_HINT : OPEN_SETUP_HINT} />
      <td className={`${CELL} text-lmu-text-soft`}>
        <span className="block truncate">{sessions} · first <LastDriven timestamp={use.firstDrivenTimestamp} /></span>
      </td>
      <td className={FIGURE}>
        <Link to={`/session/${encodeURIComponent(use.latestSessionId)}`} aria-label={`Open the latest session with the ${circuit} setup`}
          title="Last driven: opens the latest session with this setup" className={`text-lmu-text-soft hover:text-lmu-text ${ROW_LINK}`}>
          <LastDriven timestamp={use.lastDrivenTimestamp} />
        </Link>
      </td>
      <td className={`${FIGURE} text-lmu-text-soft`}><DrivenRuns runs={use.runs} /></td>
      <td className={`${CELL} text-right`}>{buildable && <CopyEditLink href={setupEditHref(carId, { setupId: use.setupId })} what={`the ${circuit} setup`} />}</td>
    </tr>
  );
};

/** One setup file of the game's settings folder: never changed; "Edit" starts a setup of the driver's from a copy. */
export const SetupFileRow: React.FC<TickProps & { carId: string; file: CarSetupFile; runs: number }> = ({ carId, file, runs, buildable, ticked, full, onTick }) => {
  const href = carSetupsHref(carId, { folder: file.folder, name: file.name });
  return (
    <tr data-testid="car-setup-entry" data-kind="file" onClick={useRowOpen(href)} className={ROW}>
      <td className={CELL}><SetupCompareTick what={`the ${file.name} setup file`} ticked={ticked} full={full} onTick={onTick} /></td>
      <th scope="row" className={`${CELL} text-left font-semibold text-lmu-text`}><NameWithNote href={href} name={file.name} note={file.notes} noteWord="Notes" /></th>
      <KindCell kind="file" />
      <NoneCell />
      <NoneCell />
      <td className={`${CELL} text-lmu-text-soft`}>
        <span className="block truncate" title="The subfolder of the game's settings folder the file is in, as the game names it">Folder {file.folder}</span>
      </td>
      <td className={`${FIGURE} text-lmu-muted`}><span title="File saved"><LastDriven timestamp={file.savedTimestamp} /></span></td>
      <td className={`${FIGURE} text-lmu-text-soft`}><DrivenRuns runs={runs} /></td>
      <td className={`${CELL} text-right`}>{buildable && <CopyEditLink href={setupEditHref(carId, { folder: file.folder, name: file.name })} what={`the ${file.name} setup file`} />}</td>
    </tr>
  );
};
