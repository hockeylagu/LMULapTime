import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, LoaderCircle, MapPin } from 'lucide-react';
import type { CarSetupUse, SavedSetup, SavedSetupPatch, SetupCircuit } from '../../../shared/types/cars/carSetup.js';
import { apiErrorMessage, isAbortError } from '../../api/apiClient.js';
import { FOCUS_RING, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { Select } from '../common/dropdown/Select.js';
import { SEGMENT_RESTING } from '../common/SessionTypePills.js';
import { FIELD_LABEL } from '../settings/labelStyles.js';
import { circuitChoices, circuitKey, draftChanges, draftReady, SAVED_NAME_MAX, SAVED_NOTE_MAX, type SavedSetupDraft } from './savedSetupDraft.js';
import { CONDITIONS_WORDS, SESSION_WORDS } from './setupText.js';

const FIELD = `w-full bg-lmu-bg border border-lmu-border rounded-xl px-3 text-xs text-lmu-text placeholder-lmu-muted ${FOCUS_RING}`;

interface SegmentsProps<T extends string> { label: string; value: T; words: Record<T, string>; onChange: (value: T) => void; }

/** Two choices as the app's segments: a 36px well, the chosen one neutral (`SEGMENT_RESTING`): a choice, not a filter. */
function Segments<T extends string>({ label, value, words, onChange }: SegmentsProps<T>) {
  const labelId = useId();
  return (
    <div>
      <span id={labelId} className={`mb-1.5 block ${FIELD_LABEL}`}>{label}</span>
      <div role="group" aria-labelledby={labelId}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-lmu-border bg-lmu-bg px-1.5 font-semibold box-border">
        {(Object.keys(words) as T[]).map(option => (
          <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}
            className={`h-6 px-3.5 inline-flex items-center rounded-[5px] border font-mono text-xs font-bold uppercase leading-none tracking-wider whitespace-nowrap transition-colors cursor-pointer box-border ${FOCUS_RING} ${
              option === value ? SEGMENT_RESTING : 'border-lmu-border text-lmu-faint hover:text-lmu-text hover:border-lmu-rule'}`}>
            {words[option]}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface SavedSetupFormProps {
  /** The form's name for screen readers ("Save the setup", "Edit the saved setup"). */
  label: string;
  initial: SavedSetupDraft;
  /** The car's driven setups: the circuits they were driven on keep their venue and course. */
  uses: readonly CarSetupUse[];
  /** Editing: Save waits for a change, and only the changed fields are sent. */
  edit?: boolean;
  /** Sends the draft (a create), or the changed fields (an edit); the saved setup as the server keeps it. */
  onSubmit: (draft: SavedSetupDraft & { circuit: SetupCircuit }, changes: SavedSetupPatch) => Promise<SavedSetup>;
  onDone: (saved: SavedSetup) => void;
  onCancel: () => void;
}

/**
 * The save form, for a new saved setup and to edit one: name, circuit, session, conditions and a note. Focus goes to
 * the name; Escape cancels. A server error shows under the fields and the form stays filled.
 */
export const SavedSetupForm: React.FC<SavedSetupFormProps> = ({ label, initial, uses, edit = false, onSubmit, onDone, onCancel }) => {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const ids = { name: useId(), circuit: useId(), note: useId(), error: useId() };
  const choices = circuitChoices(uses);
  const changes = draftChanges(initial, draft);
  const changed = Object.keys(changes).length > 0;
  const ready = draftReady(draft) && (!edit || changed);
  const set = (fields: Partial<SavedSetupDraft>) => setDraft(current => ({ ...current, ...fields }));

  useEffect(() => { nameRef.current?.focus(); }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || busy || !draftReady(draft)) return;
    setBusy(true);
    setError(null);
    void onSubmit(draft, changes).then(onDone, (failure: unknown) => {
      setBusy(false);
      if (!isAbortError(failure)) setError(apiErrorMessage(failure, 'The setup could not be saved.'));
    });
  };

  const missing = draft.name.trim() === '' ? 'Name the setup first' : draft.circuit === null ? 'Pick the circuit first' : edit && !changed ? 'Nothing changed' : undefined;
  return (
    <form aria-label={label} onSubmit={submit} noValidate data-testid="saved-setup-form"
      onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onCancel(); } }}
      className="space-y-3 border-b border-lmu-border/60 pb-4">
      <div className="grid grid-cols-[18rem_16rem_max-content_max-content] items-start gap-x-4 gap-y-3">
        <div>
          <label htmlFor={ids.name} className={`mb-1.5 block ${FIELD_LABEL}`}>Name</label>
          <input id={ids.name} ref={nameRef} value={draft.name} maxLength={SAVED_NAME_MAX} required autoComplete="off"
            aria-invalid={error !== null || undefined} aria-describedby={error ? ids.error : undefined}
            onChange={event => set({ name: event.target.value })} className={`h-9 ${FIELD}`} placeholder="Name of the setup" />
        </div>
        <div>
          <label htmlFor={ids.circuit} className={`mb-1.5 block ${FIELD_LABEL}`}>Circuit</label>
          <Select id={ids.circuit} size="filter" className="w-full" value={draft.circuit ? circuitKey(draft.circuit) : null}
            placeholder={<span className="text-lmu-muted">Pick the circuit</span>} icon={<MapPin className="size-3.5 shrink-0 text-lmu-muted" aria-hidden="true" />}
            options={choices.map(choice => ({ value: choice.key, label: choice.label, title: choice.title }))}
            onChange={key => set({ circuit: choices.find(choice => choice.key === key)?.circuit ?? null })} />
        </div>
        <Segments label="Session" value={draft.session} words={SESSION_WORDS} onChange={session => set({ session })} />
        <Segments label="Conditions" value={draft.conditions} words={CONDITIONS_WORDS} onChange={conditions => set({ conditions })} />
        <div className="col-span-4">
          <label htmlFor={ids.note} className={`mb-1.5 block ${FIELD_LABEL}`}>Note <span className="normal-case tracking-normal font-normal">(optional)</span></label>
          <textarea id={ids.note} value={draft.note} maxLength={SAVED_NOTE_MAX} rows={3} onChange={event => set({ note: event.target.value })}
            className={`block resize-y py-2 leading-5 ${FIELD}`} placeholder="What the setup is for, what changed" />
        </div>
      </div>
      {error && (
        <p id={ids.error} role="alert" className="flex items-start gap-1.5 text-xs font-semibold text-lmu-loss break-words">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0">{error}</span>
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!ready || busy} data-busy={busy || undefined} title={busy ? undefined : missing} className={PRIMARY_BUTTON}>
          {busy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
          {busy ? 'Saving' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className={SECONDARY_BUTTON}>Cancel</button>
      </div>
    </form>
  );
};
