import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { CarSetupUse, SavedSetup, SavedSetupPatch, SavedSetupSource, SetupCircuit, SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { apiErrorMessage } from '../../api/apiClient.js';
import { createSavedSetup, deleteSavedSetup, updateSavedSetup } from '../../api/savedSetupApi.js';
import { SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { InlineConfirm } from '../settings/controls/InlineConfirm.js';
import { SavedSetupForm } from './SavedSetupForm.js';
import { drivenDraft, fileDraft, savedDraft, type SavedSetupDraft } from './savedSetupDraft.js';
import { SetupColumnHead, SetupSourceFacts, setupSourceTitle, type SetupSource } from './SetupColumnHead.js';
import { SetupSheet } from './SetupSheet.js';
import { SetupSheetSwitches } from './SetupSheetSwitches.js';

export interface SetupSheetCardProps {
  carId: string;
  /** The car's driven setups (the save form's circuits). */
  uses: readonly CarSetupUse[];
  views: readonly SetupViewContent[];
  sources: readonly SetupSource[];
  /** What Save copies: the one driven setup or setup file shown; null in a comparison or on a saved setup. */
  saveSource: SavedSetupSource | null;
  same: boolean;
  onRemove: (index: 0 | 1) => void;
  /** A new saved setup, or one edited: the car's list is out of date. */
  onSaved: (saved: SavedSetup, created: boolean) => void;
  onDeleted: (saved: SavedSetup) => void;
}

type Mode = 'view' | 'form' | 'confirm';

/** The form's starting fields: the saved setup's own, else the driven setup's or the file's. */
function initialDraft(source: SetupSource): SavedSetupDraft {
  switch (source.kind) {
    case 'driven': return drivenDraft(source.use);
    case 'file': return fileDraft(source.file);
    case 'saved': return savedDraft(source.saved);
  }
}

/**
 * The sheet card: one setup, or two on the same rows with the differences marked. One driven setup or setup file
 * shown alone can be saved; a saved setup shown alone can be edited (never its values) or deleted.
 */
export const SetupSheetCard: React.FC<SetupSheetCardProps> = ({ carId, uses, views, sources, saveSource, same, onRemove, onSaved, onDeleted }) => {
  const [showFixed, setShowFixed] = useState(false);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [mode, setMode] = useState<Mode>('view');
  const [failure, setFailure] = useState<string | null>(null);
  const deleting = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef<'trigger' | 'delete' | null>(null);
  const pair = views.length === 2;
  const source = sources[0];
  const saved = !pair && source.kind === 'saved' ? source.saved : null;
  const head = (index: 0 | 1) => <SetupColumnHead key={index} source={sources[index]} side={index === 0 ? 'A' : 'B'} onRemove={() => onRemove(index)} />;
  const title = setupSourceTitle(source);

  // Closing the form or the confirm gives focus back to the button that opened it.
  useEffect(() => {
    if (refocus.current === null || mode !== 'view') return;
    (refocus.current === 'delete' ? deleteButton : trigger).current?.focus();
    refocus.current = null;
  }, [mode]);
  const close = (focus: 'trigger' | 'delete' = 'trigger') => { refocus.current = focus; setMode('view'); };

  const submit = (draft: SavedSetupDraft & { circuit: SetupCircuit }, changes: SavedSetupPatch) => (saved
    ? updateSavedSetup(carId, saved.id, changes)
    : createSavedSetup(carId, { source: saveSource as SavedSetupSource, name: draft.name.trim(), note: draft.note.trim(),
      circuit: draft.circuit, session: draft.session, conditions: draft.conditions }));

  const remove = (target: SavedSetup) => {
    if (deleting.current) return;
    deleting.current = true;
    setFailure(null);
    void deleteSavedSetup(carId, target.id).then(() => onDeleted(target), (error: unknown) => {
      deleting.current = false;
      setFailure(apiErrorMessage(error, 'The saved setup could not be deleted.'));
      close('delete');
    });
  };

  const open = () => { setFailure(null); setMode('form'); };
  const actions = mode === 'form' || pair ? null : saved ? (
    <>
      <button ref={trigger} type="button" onClick={open} className={SECONDARY_BUTTON}><Pencil className="size-3.5" aria-hidden="true" />Edit</button>
      {mode === 'confirm' ? (
        <InlineConfirm label="Delete the saved setup" message="Remove this saved copy? Driven setups and setup files are untouched."
          confirmLabel="Delete" confirmIcon={<Trash2 className="size-3.5" aria-hidden="true" />} onConfirm={() => remove(saved)} onCancel={() => close('delete')} />
      ) : (
        <button ref={deleteButton} type="button" onClick={() => setMode('confirm')} className={SECONDARY_BUTTON}><Trash2 className="size-3.5" aria-hidden="true" />Delete</button>
      )}
    </>
  ) : saveSource && (
    <button ref={trigger} type="button" onClick={open} className={SECONDARY_BUTTON} title="Keep a named copy of this setup in the app's library">
      <Bookmark className="size-3.5" aria-hidden="true" />Save
    </button>
  );

  return (
    <SectionCard compact icon={SlidersHorizontal} title={pair ? 'Setups compared' : 'Setup'} data-testid="car-setups-sheet"
      subtitle={pair ? undefined : (
        <span className="flex min-w-0 items-baseline gap-2">
          <span className={`${source.kind === 'driven' ? 'shrink-0' : 'min-w-0 truncate'} text-sm font-semibold text-lmu-text`} title={title.hover}>{title.text}</span>
          <SetupSourceFacts source={source} />
        </span>
      )}
      actions={(
        <>
          <SetupSheetSwitches showFixed={showFixed} onShowFixed={setShowFixed}
            differencesOnly={differencesOnly} onDifferencesOnly={pair ? setDifferencesOnly : undefined} />
          {actions}
        </>
      )}>
      {mode === 'form' && (
        <SavedSetupForm label={saved ? 'Edit the saved setup' : 'Save the setup'} initial={initialDraft(source)} uses={uses} edit={saved !== null}
          onSubmit={submit} onCancel={() => close()} onDone={result => { close(); onSaved(result, saved === null); }} />
      )}
      {failure && <p role="alert" className="text-xs font-semibold text-lmu-loss">{failure}</p>}
      {saved && saved.note !== '' && mode !== 'form' && (
        <p className="whitespace-pre-line break-words text-xs text-lmu-muted" data-testid="saved-setup-note">{saved.note}</p>
      )}
      {same && <p role="status" className="text-xs text-lmu-text-soft">Both picks are the same setup: it shows once.</p>}
      <SetupSheet setups={views} showFixed={showFixed} differencesOnly={differencesOnly} perRunApart
        kinds={sources.map(entry => entry.kind)} heads={pair ? [head(0), head(1)] : undefined}
        freeKeys={sources.map(entry => (entry.kind === 'driven' ? entry.use.freeKeys : null))} />
    </SectionCard>
  );
};
