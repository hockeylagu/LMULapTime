import React, { useId } from 'react';
import { MapPin } from 'lucide-react';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { Select } from '../../common/dropdown/Select.js';
import { SEGMENT_RESTING } from '../../common/SessionTypePills.js';
import { FIELD_LABEL } from '../../settings/labelStyles.js';
import { CONDITIONS_WORDS, savedRuleHint, SESSION_WORDS } from '../setupText.js';
import type { SetupStartKind } from '../../../../shared/domain/setups/setupDefaults.js';
import { circuitKey, SAVED_NAME_MAX, SAVED_NOTE_MAX, type CircuitChoice, type SetupIdentity } from './builderEntry.js';
import { START_WORDS } from './builderStart.js';

const FIELD = `w-full bg-lmu-bg border border-lmu-border rounded-xl px-3 text-xs text-lmu-text placeholder-lmu-muted ${FOCUS_RING}`;
const TRACK_HINT = 'The circuit the setup is for: its tyre compound lists follow the track. Saved with the setup.';
const RULE_WORDS = { fixed: 'Fixed', open: 'Open' } as const;

interface SegmentsProps<T extends string> {
  label: string; value: T; words: Record<T, string>; title?: (value: T) => string;
  /** Why a choice cannot be picked (its hover); null for one that can. */
  disabled?: (value: T) => string | null;
  onChange: (value: T) => void;
}

/** Choices as the app's segments: a 36px well, the chosen one neutral (`SEGMENT_RESTING`): a choice, not a filter. */
function Segments<T extends string>({ label, value, words, title, disabled, onChange }: SegmentsProps<T>) {
  const labelId = useId();
  return (
    <div className="shrink-0">
      <span id={labelId} className={`mb-1.5 block ${FIELD_LABEL}`}>{label}</span>
      <div role="group" aria-labelledby={labelId}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-lmu-border bg-lmu-bg px-1.5 font-semibold box-border">
        {(Object.keys(words) as T[]).map(option => {
          const reason = disabled?.(option) ?? null;
          return (
            <button key={option} type="button" aria-pressed={option === value} title={reason ?? title?.(option)} disabled={reason !== null} onClick={() => onChange(option)}
              className={`h-6 px-3.5 inline-flex items-center rounded-[5px] border font-mono text-xs font-bold uppercase leading-none tracking-wider whitespace-nowrap transition-colors box-border ${FOCUS_RING} ${
                option === value ? SEGMENT_RESTING : reason ? 'border-lmu-border text-lmu-faint opacity-40 cursor-not-allowed' : 'cursor-pointer border-lmu-border text-lmu-faint hover:text-lmu-text hover:border-lmu-rule'}`}>
              {words[option]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface BuilderIdentityProps {
  identity: SetupIdentity;
  onChange: (fields: Partial<SetupIdentity>) => void;
  choices: readonly CircuitChoice[];
  /** The track's definition is loading. */
  switching: boolean;
  /** Another track picked: its definition loads, then the identity takes it. */
  onTrack: (choice: CircuitChoice) => void;
  /** Fixed or open; null for a setup with no fixed setup session behind it (always open). */
  fixed: boolean | null;
  onFixed: (fixed: boolean) => void;
  /** A new setup's "Start from": the start now, why a start the track lacks cannot be picked, and the fallback line; null for any other setup. */
  start: { kind: SetupStartKind; reason: (kind: SetupStartKind) => string | null; note: string | null; onChange: (kind: SetupStartKind) => void } | null;
}

/**
 * The setup's identity at the top of the builder, always in view: one row of 36px controls (Name, Track, Session,
 * Conditions, then Start from for a new setup and Rule for a setup a fixed setup session's free settings came with),
 * then the optional note on one line. The track is the setup's circuit and the layout its definition is read on: there is no other.
 */
export const BuilderIdentity: React.FC<BuilderIdentityProps> = ({ identity, onChange, choices, switching, onTrack, fixed, onFixed, start }) => {
  const ids = { name: useId(), track: useId(), note: useId() };
  return (
    <div className="space-y-3 border-b border-lmu-border/60 pb-4" data-testid="builder-identity">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="w-72">
          <label htmlFor={ids.name} className={`mb-1.5 block ${FIELD_LABEL}`}>Name</label>
          <input id={ids.name} value={identity.name} maxLength={SAVED_NAME_MAX} required autoComplete="off" aria-invalid={identity.name.trim() === '' || undefined}
            onChange={event => onChange({ name: event.target.value })} className={`h-9 ${FIELD}`} placeholder="Name of the setup" />
        </div>
        <div className="w-64">
          <label htmlFor={ids.track} className={`mb-1.5 block ${FIELD_LABEL}`}>Track</label>
          <Select id={ids.track} size="filter" className="w-full" title={TRACK_HINT} value={circuitKey(identity.circuit)} busy={switching}
            icon={<MapPin className="size-3.5 shrink-0 text-lmu-muted" aria-hidden="true" />}
            options={choices.map(choice => ({ value: choice.key, label: choice.label, title: choice.title }))}
            onChange={key => { const choice = choices.find(entry => entry.key === key); if (choice) onTrack(choice); }} />
        </div>
        <Segments label="Session" value={identity.session} words={SESSION_WORDS} onChange={session => onChange({ session })} />
        <Segments label="Conditions" value={identity.conditions} words={CONDITIONS_WORDS} onChange={conditions => onChange({ conditions })} />
        {start && (
          <Segments label="Start from" value={start.kind} words={START_WORDS} disabled={start.reason} onChange={start.onChange}
            title={kind => (kind === 'defaults' ? "Every setting at the car's default" : `The ${START_WORDS[kind]} setup the game ships for this track`)} />
        )}
        {fixed !== null && (
          <Segments label="Rule" value={fixed ? 'fixed' : 'open'} words={RULE_WORDS} title={rule => savedRuleHint(rule === 'fixed')}
            onChange={rule => onFixed(rule === 'fixed')} />
        )}
      </div>
      {start?.note && <p className="text-xs text-lmu-muted" data-testid="builder-start-note">{start.note}</p>}
      <div>
        <label htmlFor={ids.note} className="sr-only">Note</label>
        <textarea id={ids.note} value={identity.note} maxLength={SAVED_NOTE_MAX} rows={1} onChange={event => onChange({ note: event.target.value })}
          className={`block min-h-9 resize-y py-2 leading-5 ${FIELD}`} placeholder="Note (optional): what the setup is for, what changed" />
      </div>
    </div>
  );
};
