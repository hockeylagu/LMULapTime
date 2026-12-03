import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeftRight, SlidersHorizontal, SlidersVertical, Trash2 } from 'lucide-react';
import type { SavedSetup, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../../shared/types/cars/setupDefinition.js';
import { apiErrorMessage } from '../../api/apiClient.js';
import { deleteSavedSetup } from '../../api/savedSetupApi.js';
import { SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { InlineConfirm } from '../settings/controls/InlineConfirm.js';
import { SetupColumnHead, SetupSourceFacts, SetupTag, setupSourceTitle, type SetupSource } from './SetupColumnHead.js';
import { readViewPhases, SetupReading, useDefaultsHere } from './SetupReading.js';
import { SetupSheet } from './SetupSheet.js';
import { SetupSheetSwitches } from './SetupSheetSwitches.js';
import { buildSetupSheet, differenceCount } from './setupSheetRows.js';

export interface SetupSheetCardProps {
  carId: string;
  views: readonly SetupViewContent[];
  sources: readonly SetupSource[];
  /** The setup builder on the one setup shown ("Edit"); null in a comparison or for a car without a setup definition. */
  editHref: string | null;
  same: boolean;
  /** The car's setup definition: the safe-or-pointy reading of each setup shown; null for a car without one. */
  definition: CarSetupDefinition | null;
  onRemove: (index: 0 | 1) => void;
  /** Two setups: B becomes A and A becomes B. */
  onSwap: () => void;
  onDeleted: (saved: SavedSetup) => void;
}

/** The free keys that trim a setup: a driven setup's fixed session's, a fixed saved setup's; null for a whole one. */
const trimKeys = (source: SetupSource): readonly string[] | null =>
  (source.kind === 'driven' ? source.use.freeKeys : source.kind === 'saved' && source.saved.fixed ? source.saved.freeKeys : null);

/** The layout of a setup, for its reading's default there: a saved setup's or a driven setup's ('unknown': none); a file names none. */
const layoutOf = (source: SetupSource): string | null =>
  (source.kind === 'saved' ? source.saved.layoutKey : source.kind === 'driven' ? source.use.layoutKey : null);

/** What "Edit" does, on hover: one of the driver's setups changes; a driven setup or a game file starts a new one. */
const EDIT_HINT = {
  saved: 'Change its name, track, tags, rule, note and values in the setup builder',
  driven: 'Open its values in the setup builder: Save keeps a new setup of yours, this one stays as it is',
  file: 'Open its values in the setup builder: Save keeps a new setup of yours, the file stays as it is',
} as const;

/**
 * The sheet card: one setup, or two on the same rows with the differences marked. Any setup shown alone has "Edit"
 * (the setup builder, for a car the data package has a setup definition for); one of the driver's setups also has
 * "Delete", asked in place. Nothing is changed or saved here.
 */
export const SetupSheetCard: React.FC<SetupSheetCardProps> = ({ carId, views, sources, editHref, same, definition, onRemove, onSwap, onDeleted }) => {
  const [allSettings, setAllSettings] = useState(false);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const deleting = useRef(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const pair = views.length === 2;
  const source = sources[0];
  const saved = !pair && source.kind === 'saved' ? source.saved : null;
  const freeKeys = useMemo(() => sources.map(trimKeys), [sources]);
  const kinds = useMemo(() => sources.map(entry => entry.kind), [sources]);
  const groups = useMemo(() => (pair ? buildSetupSheet(views, { perRunApart: true, freeKeys, kinds }).groups : []), [pair, views, freeKeys, kinds]);
  const hereA = useDefaultsHere(carId, layoutOf(source));
  const hereB = useDefaultsHere(carId, sources[1] ? layoutOf(sources[1]) : null);
  const readings = useMemo(() => (definition ? views.map((view, index) => readViewPhases(definition, view, sources[index]?.kind === 'driven',
    index === 0 ? hereA : hereB)) : null), [definition, views, sources, hereA, hereB]);
  const head = (index: 0 | 1) => <SetupColumnHead key={index} source={sources[index]} side={index === 0 ? 'A' : 'B'} onRemove={() => onRemove(index)} />;
  const title = setupSourceTitle(source);

  // Closing the confirm gives focus back to "Delete".
  useEffect(() => {
    if (!refocus.current || confirming) return;
    deleteButton.current?.focus();
    refocus.current = false;
  }, [confirming]);
  const close = () => { refocus.current = true; setConfirming(false); };

  const remove = (target: SavedSetup) => {
    if (deleting.current) return;
    deleting.current = true;
    setFailure(null);
    void deleteSavedSetup(carId, target.id).then(() => onDeleted(target), (error: unknown) => {
      deleting.current = false;
      setFailure(apiErrorMessage(error, 'The saved setup could not be deleted.'));
      close();
    });
  };

  const actions = pair ? (
    <button type="button" onClick={onSwap} className={SECONDARY_BUTTON} title="Swap the two setups: B becomes A" data-testid="setup-swap">
      <ArrowLeftRight className="size-3.5" aria-hidden="true" />Swap
    </button>
  ) : (
    <>
      {editHref && (
        <Link to={editHref} className={SECONDARY_BUTTON} title={EDIT_HINT[source.kind]} data-testid="setup-edit">
          <SlidersVertical className="size-3.5" aria-hidden="true" />Edit
        </Link>
      )}
      {saved && (confirming ? (
        <InlineConfirm label="Delete the saved setup" message="Remove this saved copy? Driven setups and setup files are untouched."
          confirmLabel="Delete" confirmIcon={<Trash2 className="size-3.5" aria-hidden="true" />} onConfirm={() => remove(saved)} onCancel={close} />
      ) : (
        <button ref={deleteButton} type="button" onClick={() => setConfirming(true)} className={SECONDARY_BUTTON}><Trash2 className="size-3.5" aria-hidden="true" />Delete</button>
      ))}
    </>
  );

  return (
    <SectionCard icon={SlidersHorizontal} title={pair ? 'Setups compared' : 'Setup'} data-testid="car-setups-sheet"
      subtitle={pair ? undefined : (
        <span className="flex min-w-0 items-baseline gap-2">
          <span className={`${source.kind === 'driven' ? 'shrink-0' : 'min-w-0 truncate'} text-sm font-semibold text-lmu-text`} title={title.hover}>{title.text}</span>
          <SetupSourceFacts source={source} />
        </span>
      )}
      actions={(
        <>
          <SetupSheetSwitches allSettings={allSettings} onAllSettings={setAllSettings}
            differencesOnly={differencesOnly} onDifferencesOnly={pair ? setDifferencesOnly : undefined}
            differences={pair ? differenceCount(groups, allSettings) : undefined} />
          {actions}
        </>
      )}>
      {failure && <p role="alert" className="text-xs font-semibold text-lmu-loss">{failure}</p>}
      {saved && saved.note !== '' && (
        <p className="whitespace-pre-line break-words text-xs text-lmu-muted" data-testid="saved-setup-note">{saved.note}</p>
      )}
      {readings && (pair ? (
        <div className="grid grid-cols-2 gap-6" data-testid="setup-readings">
          {readings.map((phases, index) => <SetupReading key={index} phases={phases} compact tag={<SetupTag side={index === 0 ? 'A' : 'B'} />} />)}
        </div>
      ) : <SetupReading phases={readings[0]} />)}
      {same && <p role="status" className="text-xs text-lmu-text-soft">Both picks are the same setup: it shows once.</p>}
      <SetupSheet setups={views} allSettings={allSettings} differencesOnly={differencesOnly} perRunApart
        kinds={kinds} heads={pair ? [head(0), head(1)] : undefined} freeKeys={freeKeys} />
    </SectionCard>
  );
};
