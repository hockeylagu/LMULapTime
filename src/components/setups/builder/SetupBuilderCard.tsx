import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { SlidersHorizontal } from 'lucide-react';
import type { CarSetupUse, SavedSetup, SavedSetupBody, SetupCircuit } from '../../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../../../shared/types/cars/setupDefinition.js';
import {
  builderDirty, builderRevertSettings, builderSettings, changedSettingCount, outOfRangeKeys, rebaseBuilder, resetBuilderKeys, setBuilderPosition, setBuilderSymmetric, startBuilder,
  setBuilderCompound, stepBuilderPosition, type BuilderStart, type BuilderState,
} from '../../../../shared/domain/setups/setupBuilder.js';
import { trackStartKind, type SetupStartKind } from '../../../../shared/domain/setups/setupDefaults.js';
import { isLockedSetting } from '../../../../shared/domain/setups/setupLocks.js';
import { isPerRunKey } from '../../../../shared/domain/setups/setupKeys.js';
import { apiErrorMessage, isAbortError } from '../../../api/apiClient.js';
import { createSavedSetup, fetchSetupDefinition, replaceSavedSetup } from '../../../api/savedSetupApi.js';
import { SectionCard } from '../../common/layout/SectionCard.js';
import type { SavedNoticeState, SavedUndo } from '../SavedNotice.js';
import { splitPanes } from '../SetupSheet.js';
import { carSetupsHref } from '../setupText.js';
import { BuilderFooter } from './BuilderFooter.js';
import { BuilderIdentity } from './BuilderIdentity.js';
import { BuilderPane } from './BuilderPane.js';
import { BuilderSwitches } from './BuilderSwitches.js';
import {
  basedOnText, circuitChoices, circuitLayout, entryFixed, entryFreeKeys, nameOnCircuit, sameIdentity, trimmedIdentity, type BuilderEntry, type SetupIdentity,
} from './builderEntry.js';
import { buildBuilderSheet, builderStartOf, visibleBuilderGroups } from './builderSheet.js';
import { newSetupSettings, startBasedOn, startFallbackNote, startReason, startView } from './builderStart.js';
import { useLeaveGuard } from './useLeaveGuard.js';

export interface SetupBuilderCardProps {
  carId: string;
  /** The car's driven setups (the track list's circuits). */
  uses: readonly CarSetupUse[];
  /** The car's definition on the track the builder opens on (the levels the track picks there); a track change loads it again. */
  definition: CarSetupDefinition;
  entry: BuilderEntry;
  /** The identity it opens with (`entryIdentity`); its circuit is the track the definition was read on. */
  identity: SetupIdentity;
}

/** A save that created a setup is undone by deleting it. */
const created = (result: SavedSetup): SavedUndo => ({ kind: 'delete', savedId: result.id });

/** A new setup's start on a definition (`startView`: the defaults or a track setup), its own ranges. */
const startOf = (definition: CarSetupDefinition, kind: SetupStartKind): BuilderStart => builderStartOf(startView(definition, kind), true);

/**
 * What the card heading says the builder is on, in the card's muted 12px subtitle (DESIGN.md, Cards): the saved setup
 * edited, a new setup (what it starts from: `newStart`), or a copy of a driven setup or a file (saved as a new setup).
 */
const Subtitle: React.FC<{ entry: BuilderEntry; newStart: { text: string; file: string | null } | null }> = ({ entry: { source }, newStart }) => {
  if (source?.kind === 'saved') {
    return (
      <span className="flex min-w-0 items-baseline gap-1">
        <span className="shrink-0">Editing</span>
        <span className="min-w-0 truncate" title={source.saved.name}>{source.saved.name}</span>
      </span>
    );
  }
  const basedOn = basedOnText(source);
  return (
    <span className="flex min-w-0 items-baseline gap-1">
      <span className="shrink-0">{basedOn ? 'Editing a copy' : 'New setup:'}</span>
      <span className="min-w-0 truncate" data-testid="builder-based-on"
        title={basedOn ? 'Save keeps it as a new setup of yours; what it is a copy of stays as it is.' : newStart?.file ? `Setup file ${newStart.file}` : undefined}>
        {basedOn ? `of ${basedOn}` : newStart?.text}
      </span>
    </span>
  );
};

/**
 * The setup builder (DESIGN.md, Setup Builder): one page that edits a setup's identity (the heading: name, track,
 * tags, rule, note) and its values (every value a stepper on the car's setup definition, a change read against the
 * start). It opens on one of the driver's setups, which "Save" overwrites ("Save as new" keeps another), or on a new
 * setup (the car's defaults, a driven setup or a game file, never changed), which "Save" adds to the driver's setups.
 * A fixed setup changes only its free values while its rule is Fixed. Unsaved changes live here only.
 */
export const SetupBuilderCard: React.FC<SetupBuilderCardProps> = ({ carId, uses, definition: opened, entry, identity: openedAs }) => {
  const navigate = useNavigate();
  const { source, view: entryView } = entry;
  const saved = source?.kind === 'saved' ? source.saved : null;
  const [definition, setDefinition] = useState(opened);
  const [identity, setIdentity] = useState(openedAs);
  // A new setup starts from the track's setup the driver picks ("Start from"; the game's until one is picked), else the defaults.
  const [picked, setPicked] = useState<SetupStartKind | null>(null);
  const startKind = entryView === null ? trackStartKind(definition, picked) : null;
  const view = useMemo(() => entryView ?? startView(definition, startKind ?? 'defaults'), [entryView, definition, startKind]);
  // A new setup's start and a driven setup's recording state their ranges; a file's or saved setup's come from the car's driven setups.
  const ownRanges = entryView === null || source?.kind === 'driven';
  const start = useMemo(() => builderStartOf(view, ownRanges), [view, ownRanges]);
  // A new setup's values move with its start (a track change, another pick): untouched ones take it, "Symmetric" as the start reads.
  const startOn = (next: CarSetupDefinition, kind = picked): BuilderStart => (entryView ? start : startOf(next, trackStartKind(next, kind)));
  const restart = (current: BuilderState, from: CarSetupDefinition, next: CarSetupDefinition, nextStart: BuilderStart): BuilderState => {
    const rebased = rebaseBuilder(current, from, next, nextStart);
    return entryView ? rebased : { ...rebased, symmetric: nextStart.symmetric };
  };
  const [state, setState] = useState(() => startBuilder(opened, start));
  const fixable = entryFreeKeys(source);
  const [fixed, setFixed] = useState(() => entryFixed(source));
  const freeKeys = fixed ? fixable : null;
  const [switching, setSwitching] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [allSettings, setAllSettings] = useState(false);
  const [changesOnly, setChangesOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const choices = useMemo(() => circuitChoices(uses), [uses]);
  const rows = useMemo(() => buildBuilderSheet(definition, view, start, state, freeKeys), [definition, view, start, state, freeKeys]);
  const settings = useMemo(() => builderSettings(definition, start, state), [definition, start, state]);
  const valuesChanged = builderDirty(settings, state, start);
  const dirty = valuesChanged || !sameIdentity(identity, openedAs) || fixed !== entryFixed(source);
  const guard = useLeaveGuard(dirty);
  const outOfRange = outOfRangeKeys(definition, state);

  const groups = visibleBuilderGroups(rows, { allSettings, changesOnly });
  const wheels = groups.some(group => group.rows.some(row => row.layout === 'wheels'));
  const panes = splitPanes(groups, wheels ? 1 : 2);
  const unlabeledShown = groups.some(group => group.rows.some(row => row.cells.some(cell => cell.unlabeled)));

  // Another track: the definition there (the levels the track picks) replaces this one, the values carried over (`rebaseBuilder`).
  const load = (on: SetupCircuit, what: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSwitching(true);
    setFailure(null);
    fetchSetupDefinition(carId, controller.signal, circuitLayout(on)).then(next => {
      if (!next) throw Error('No setup definition for this car');
      setDefinition(next);
      setIdentity(current => ({ ...current, name: nameOnCircuit(source, current, on), circuit: on }));
      setState(current => restart(current, definition, next, startOn(next)));
      setSwitching(false);
    }).catch((error: unknown) => {
      if (isAbortError(error)) return;
      setSwitching(false);
      setFailure(apiErrorMessage(error, `The ${what} could not be loaded.`));
    });
  };
  const pickStart = (kind: SetupStartKind) => {
    setPicked(kind);
    setState(current => restart(current, definition, definition, startOn(definition, kind)));
  };
  // Fixed again: the values its session locked go back to the start.
  const changeRule = (next: boolean) => {
    setFixed(next);
    const locked = next ? fixable : null;
    if (locked) setState(current => resetBuilderKeys(current, definition, start, Object.keys(current.positions).filter(key => isLockedSetting(key, locked))));
  };

  // The identity and the values together; the track's layout says which tyre compound lists the values were built on.
  const layout = circuitLayout(identity.circuit);
  const saveSettings = entryView ? settings : newSetupSettings(definition, start, state);
  const body: SavedSetupBody = { ...trimmedIdentity(identity), settings: saveSettings, symmetric: state.symmetric,
    ...(layout === null ? {} : { layout }), fixed };
  // The setups page confirms the save with an undo: a new setup is deleted, an overwritten one written back as it opened.
  const save = (write: () => Promise<SavedSetup>, undoOf: (result: SavedSetup) => SavedUndo) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    write().then(result => {
      const undo = undoOf(result);
      const notice: SavedNoticeState = { savedNotice: { name: result.name, overwrote: undo.kind === 'restore', undo } };
      void navigate(carSetupsHref(carId, { savedId: result.id }), { state: notice });
    }, (error: unknown) => {
      setBusy(false);
      setFailure(apiErrorMessage(error, 'The setup could not be saved.'));
    });
  };
  const create = () => createSavedSetup(carId, { source: entry.from, ...body });
  const onSave = () => {
    if (!saved) { save(create, created); return; }
    const restore: SavedSetupBody = { ...body, ...trimmedIdentity(openedAs), settings: builderRevertSettings(definition, start, settings),
      symmetric: start.symmetric, fixed: entryFixed(source) };
    save(() => replaceSavedSetup(carId, saved.id, body), () => ({ kind: 'restore', savedId: saved.id, body: restore }));
  };
  const onSaveAsNew = () => save(create, created);
  // "Reset" is undone while nothing else changed since.
  const [reset, setReset] = useState<{ before: BuilderState; after: BuilderState } | null>(null);
  const onReset = () => { const after = startBuilder(definition, start); setReset({ before: state, after }); setState(after); };
  const onUndoReset = reset?.after === state ? () => { setState(reset.before); setReset(null); } : null;

  return (
    <>
      <SectionCard icon={SlidersHorizontal} title="Setup builder" data-testid="setup-builder" subtitle={<Subtitle entry={entry} newStart={startKind && startBasedOn(definition, startKind, identity.circuit)} />}
        actions={(
          <BuilderSwitches symmetric={state.symmetric} onSymmetric={on => setState(current => setBuilderSymmetric(current, definition, on))}
            changesOnly={changesOnly} onChangesOnly={setChangesOnly} allSettings={allSettings} onAllSettings={setAllSettings} />
        )}>
        <BuilderIdentity identity={identity} onChange={fields => setIdentity(current => ({ ...current, ...fields }))} choices={choices} switching={switching}
          onTrack={choice => load(choice.circuit, 'track')} fixed={fixable ? fixed : null} onFixed={changeRule}
          start={startKind && { kind: startKind, reason: kind => startReason(definition, kind, identity.circuit), note: startFallbackNote(definition, picked, identity.circuit), onChange: pickStart }} />
        {groups.length === 0 ? (
          <p role="status" className="py-6 text-center text-xs text-lmu-muted">{changesOnly ? 'No setting changed yet.' : 'No setting is adjustable here: "All settings" shows every setting.'}</p>
        ) : (
          <div className={`grid ${wheels ? 'grid-cols-1' : 'grid-cols-2'} items-start gap-x-6`} data-testid="builder-sheet">
            {panes.map((pane, index) => (
              <div key={index} className="min-w-0">
                {pane.length > 0 && (
                  <BuilderPane groups={pane} onSet={(key, position) => setState(current => setBuilderPosition(current, definition, key, position))}
                    onStep={(key, delta) => setState(current => stepBuilderPosition(current, definition, key, delta))}
                    onCompound={(wheel, choice) => setState(current => setBuilderCompound(current, definition, wheel, choice))}
                    onReset={row => setState(current => resetBuilderKeys(current, definition, start, row.keys))} />
                )}
              </div>
            ))}
          </div>
        )}
        {unlabeledShown && (
          <p className="text-xs text-lmu-muted" data-testid="builder-unlabeled-note">
            Grey values such as "7 of 12" are positions, not values: the game's text for them is not known yet. A drive of the car can fill them in.
          </p>
        )}
        {definition.otherVehicleIds > 0 && (
          <p className="text-xs text-lmu-muted" data-testid="builder-definition-note">
            {definition.otherVehicleIds} of this car's versions (another season or variant) use another definition: their ranges may differ.
          </p>
        )}
      </SectionCard>
      <BuilderFooter changedSettings={changedSettingCount(settings)} changedPerRun={Object.keys(settings).filter(isPerRunKey).length}
        valuesChanged={valuesChanged} dirty={dirty} missingName={identity.name.trim() === ''}
        invalid={outOfRange.length ? `${outOfRange.length} values are out of their range` : null} overwrites={saved?.name ?? null}
        busy={busy} failure={failure} leaving={guard.pending !== null}
        onReset={onReset} onUndoReset={onUndoReset} onSave={onSave} onSaveAsNew={onSaveAsNew} onLeave={guard.leave} onStay={guard.stay} />
    </>
  );
};
