import { CIRCUIT_SPECIFICATIONS } from '../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { getDisplayTrackName } from '../../../shared/domain/sessions/trackDisplayName.js';
import type {
  CarSetupFile, CarSetupUse, SavedSetup, SavedSetupPatch, SetupCircuit, SetupConditionsTag, SetupSessionTag,
} from '../../../shared/types/cars/carSetup.js';

/** What the save form holds: a saved setup's fields, the circuit not yet picked for a setup file. */
export interface SavedSetupDraft {
  name: string;
  note: string;
  circuit: SetupCircuit | null;
  session: SetupSessionTag;
  conditions: SetupConditionsTag;
}

/** The server's limits (`SavedSetup`). */
export const SAVED_NAME_MAX = 80;
export const SAVED_NOTE_MAX = 2000;

/** A circuit's identity: its layout, or venue and course for a track the definitions do not know (never two layouts of one facility). */
export const circuitKey = (circuit: SetupCircuit): string =>
  (circuit.layoutKey === 'unknown' ? JSON.stringify([circuit.trackVenue, circuit.trackCourse]) : circuit.layoutKey);

/** One circuit a saved setup can be for: its short name, its full name on hover. */
export interface CircuitChoice { key: string; label: string; title: string; circuit: SetupCircuit; }

/**
 * Every circuit layout of the definitions, plus the tracks the definitions do not know that the car was driven on, by
 * short name. A layout the car drove keeps that drive's venue and course (the latest); another takes its official name
 * and layout name.
 */
export function circuitChoices(uses: readonly CarSetupUse[]): CircuitChoice[] {
  const choices = new Map<string, CircuitChoice>();
  for (const use of uses) {
    const circuit = { layoutKey: use.layoutKey, trackVenue: use.trackVenue, trackCourse: use.trackCourse };
    const key = circuitKey(circuit);
    if (!choices.has(key)) {
      choices.set(key, { key, label: getCircuitSpecification(use.trackVenue, use.trackCourse, null, null, use.layoutKey).shortName, title: use.track, circuit });
    }
  }
  for (const spec of Object.values(CIRCUIT_SPECIFICATIONS)) {
    if (choices.has(spec.layoutKey)) continue;
    const circuit = { layoutKey: spec.layoutKey, trackVenue: spec.officialName, trackCourse: spec.layoutName };
    choices.set(spec.layoutKey, { key: spec.layoutKey, label: spec.shortName, title: getDisplayTrackName(spec.officialName, spec.layoutName), circuit });
  }
  return [...choices.values()].toSorted((a, b) => a.label.localeCompare(b.label));
}

/** A driven setup's draft: the first name it goes by, its own circuit, and the tags of its latest run. */
export const drivenDraft = (use: CarSetupUse): SavedSetupDraft => ({
  name: use.savedNames[0] ?? use.fileNames[0] ?? '',
  note: '',
  circuit: { layoutKey: use.layoutKey, trackVenue: use.trackVenue, trackCourse: use.trackCourse },
  session: use.latestSession,
  conditions: use.latestConditions,
});

/** A setup file's draft: its name, no circuit yet, a dry race. */
export const fileDraft = (file: CarSetupFile): SavedSetupDraft =>
  ({ name: file.name.slice(0, SAVED_NAME_MAX), note: '', circuit: null, session: 'race', conditions: 'dry' });

/** A saved setup's fields, to edit. */
export const savedDraft = (saved: SavedSetup): SavedSetupDraft => ({
  name: saved.name,
  note: saved.note,
  circuit: { layoutKey: saved.layoutKey, trackVenue: saved.trackVenue, trackCourse: saved.trackCourse },
  session: saved.session,
  conditions: saved.conditions,
});

/** The draft can be sent: a name and a circuit. */
export const draftReady = (draft: SavedSetupDraft): draft is SavedSetupDraft & { circuit: SetupCircuit } =>
  draft.name.trim() !== '' && draft.circuit !== null;

/** The fields of `draft` that differ from `initial` (the name and note as the server keeps them, trimmed); empty when none. */
export function draftChanges(initial: SavedSetupDraft, draft: SavedSetupDraft): SavedSetupPatch {
  const patch: SavedSetupPatch = {};
  if (draft.name.trim() !== initial.name.trim()) patch.name = draft.name.trim();
  if (draft.note.trim() !== initial.note.trim()) patch.note = draft.note.trim();
  if (draft.circuit && (!initial.circuit || circuitKey(draft.circuit) !== circuitKey(initial.circuit))) patch.circuit = draft.circuit;
  if (draft.session !== initial.session) patch.session = draft.session;
  if (draft.conditions !== initial.conditions) patch.conditions = draft.conditions;
  return patch;
}
