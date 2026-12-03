import { CIRCUIT_SPECIFICATIONS } from '../../../../shared/domain/circuitDefinitions.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { getDisplayTrackName } from '../../../../shared/domain/sessions/trackDisplayName.js';
import type {
  CarSetupUse, SavedSetupSource, SetupCircuit, SetupConditionsTag, SetupSessionTag, SetupViewContent,
} from '../../../../shared/types/cars/carSetup.js';
import { setupCircuitName, type SetupSource } from '../SetupColumnHead.js';

/**
 * A setup's identity as the builder's heading holds it: its name, track (circuit layout), session and conditions
 * tags and note. The track is also what the definition is asked on (`circuitLayout`).
 */
export interface SetupIdentity {
  name: string;
  note: string;
  circuit: SetupCircuit;
  session: SetupSessionTag;
  conditions: SetupConditionsTag;
}

/** The server's limits (`SavedSetup`). */
export const SAVED_NAME_MAX = 80;
export const SAVED_NOTE_MAX = 2000;

/** A circuit's identity: its layout, or venue and course for a track the definitions do not know (never two layouts of one facility). */
export const circuitKey = (circuit: SetupCircuit): string =>
  (circuit.layoutKey === 'unknown' ? JSON.stringify([circuit.trackVenue, circuit.trackCourse]) : circuit.layoutKey);

/** One circuit a setup can be for: its short name, its full name on hover. */
export interface CircuitChoice { key: string; label: string; title: string; circuit: SetupCircuit; }

const circuitOf = (circuit: SetupCircuit): SetupCircuit =>
  ({ layoutKey: circuit.layoutKey, trackVenue: circuit.trackVenue, trackCourse: circuit.trackCourse });

/**
 * Every circuit layout of the definitions, plus the tracks the definitions do not know that the car was driven on, by
 * short name. A layout the car drove keeps that drive's venue and course (the latest); another takes its official name
 * and layout name.
 */
export function circuitChoices(uses: readonly CarSetupUse[]): CircuitChoice[] {
  const choices = new Map<string, CircuitChoice>();
  for (const use of uses) {
    const circuit = circuitOf(use);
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

/** The layout whose track-picked tyre compound lists apply on a circuit: none (the base lists) for a track the definitions do not know. */
export const circuitLayout = (circuit: SetupCircuit): string | null => (circuit.layoutKey === 'unknown' ? null : circuit.layoutKey);

/**
 * Where a new setup starts (`CarSetups.latestCircuit`: the car's latest session's circuit, else the driver's), as a
 * choice of `circuitChoices`; else the first choice. A game file opens there too: it names only the game's folder.
 */
export function newSetupCircuit(choices: readonly CircuitChoice[], latest: SetupCircuit | null): SetupCircuit {
  const key = latest ? circuitKey(latest) : null;
  return (choices.find(choice => choice.key === key) ?? choices[0]).circuit;
}

/** What the builder opens on. */
export interface BuilderEntry {
  /** One of the driver's setups (Save overwrites it), a driven setup or a game file (a new setup based on it); null for a new setup. */
  source: SetupSource | null;
  /** Its values as the sheet reads them; null for a new setup, whose values are the car's defaults. */
  view: SetupViewContent | null;
  /** What a new saved setup is made from (the POST's source): the setup opened, or the car's defaults. */
  from: SavedSetupSource;
}

const dayText = (timestamp: number): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(timestamp));

/** What a driven setup goes by in the builder: a circuit's short name (its own by default) and its last drive ("Spa, Nov 30"). */
const drivenText = (use: CarSetupUse, circuit: SetupCircuit = use): string => `${setupCircuitName(circuit)}, ${dayText(use.lastDrivenTimestamp)}`;

/**
 * The name after the setup moves to another circuit (`next`): a copy of a driven setup still named as it opened (its
 * circuit and day) takes the new circuit's name; any other name is the driver's and stays.
 */
export function nameOnCircuit(source: SetupSource | null, identity: SetupIdentity, next: SetupCircuit): string {
  if (source?.kind !== 'driven' || identity.name.trim() !== drivenText(source.use, identity.circuit).slice(0, SAVED_NAME_MAX)) return identity.name;
  return drivenText(source.use, next).slice(0, SAVED_NAME_MAX);
}

/** What a setup opened in the builder that a save never changes is based on: a driven setup ("Spa, Nov 30") or a game file; null otherwise. */
export function basedOnText(source: SetupSource | null): string | null {
  if (source?.kind === 'driven') return drivenText(source.use);
  if (source?.kind === 'file') return `game file ${source.file.name}`;
  return null;
}

/**
 * The identity the builder opens with: a saved setup's own; a driven setup's circuit and latest tags, named after it;
 * a game file's name, on `circuit` (where a new setup starts: a file names no layout); a new setup's, unnamed, on `circuit`.
 */
export function entryIdentity(source: SetupSource | null, circuit: SetupCircuit): SetupIdentity {
  if (source === null) return { name: '', note: '', circuit, session: 'race', conditions: 'dry' };
  switch (source.kind) {
    case 'saved': {
      const { saved } = source;
      return { name: saved.name, note: saved.note, circuit: circuitOf(saved), session: saved.session, conditions: saved.conditions };
    }
    case 'driven': {
      const { use } = source;
      return { name: drivenText(use).slice(0, SAVED_NAME_MAX), note: '', circuit: circuitOf(use), session: use.latestSession, conditions: use.latestConditions };
    }
    case 'file': return { name: source.file.name.slice(0, SAVED_NAME_MAX), note: '', circuit, session: 'race', conditions: 'dry' };
  }
}

/**
 * The keys the fixed setup session behind a setup left free: a saved setup's, a driven setup's whose session fixed it;
 * null for one that is only open (a game file, a new setup, an open or unknown driven setup).
 */
export function entryFreeKeys(source: SetupSource | null): readonly string[] | null {
  if (source?.kind === 'saved') return source.saved.freeKeys;
  return source?.kind === 'driven' && source.use.fixedSetup ? source.use.freeKeys : null;
}

/** The rule the builder opens with: a saved setup's own; fixed for a driven setup of a fixed setup session with known free keys. */
export const entryFixed = (source: SetupSource | null): boolean =>
  (source?.kind === 'saved' ? source.saved.fixed : entryFreeKeys(source) !== null);

/** The identity as the server keeps it: the name and note trimmed. */
export const trimmedIdentity = (identity: SetupIdentity): SetupIdentity => ({ ...identity, name: identity.name.trim(), note: identity.note.trim() });

/** Two identities read the same once saved: the name and note trimmed, the circuit by its key. */
export function sameIdentity(a: SetupIdentity, b: SetupIdentity): boolean {
  return a.name.trim() === b.name.trim() && a.note.trim() === b.note.trim() && circuitKey(a.circuit) === circuitKey(b.circuit)
    && a.session === b.session && a.conditions === b.conditions;
}
