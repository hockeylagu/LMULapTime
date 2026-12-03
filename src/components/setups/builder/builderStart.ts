import type { SetupCircuit, SetupViewContent, SetupWheel } from '../../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../../../shared/types/cars/setupDefinition.js';
import { builderCompound, builderSettings, compoundKey, type BuilderStart, type BuilderState } from '../../../../shared/domain/setups/setupBuilder.js';
import { defaultSetupRecord, startPositions, trackStartKind, type SetupStartKind } from '../../../../shared/domain/setups/setupDefaults.js';
import { buildSetupView } from '../../../../shared/domain/setups/setupView.js';
import { setupCircuitName } from '../SetupColumnHead.js';
import { builderStartOf } from './builderSheet.js';

/** The "Start from" choices of a new setup, in the order the builder shows them. */
export const START_WORDS: Record<SetupStartKind, string> = { defaults: 'Defaults', game: 'Game', coachDave: 'Coach Dave' };

/** A start in a sentence. */
const START_NAMES: Record<SetupStartKind, string> = { defaults: "the car's defaults", game: "the game's setup", coachDave: "Coach Dave's setup" };
const KIND_NAMES = { game: 'game', coachDave: 'Coach Dave' } as const;

/** A new setup's start on a definition: every setting at the start's position (`defaultSetupRecord` over `startPositions`). */
export const startView = (definition: CarSetupDefinition, kind: SetupStartKind): SetupViewContent =>
  buildSetupView(defaultSetupRecord(definition, startPositions(definition, kind)));

/** Why a start cannot be picked on the track ("No Coach Dave setup for this car at Spa"); null when it can. */
export function startReason(definition: CarSetupDefinition, kind: SetupStartKind, circuit: SetupCircuit): string | null {
  if (kind === 'defaults' || definition.trackDefaults?.[kind]) return null;
  return `No ${KIND_NAMES[kind]} setup for this car at ${setupCircuitName(circuit)}`;
}

/** The muted line when the driver's pick is not on the track (the start fell back, `trackStartKind`); null otherwise. */
export function startFallbackNote(definition: CarSetupDefinition, picked: SetupStartKind | null, circuit: SetupCircuit): string | null {
  const kind = trackStartKind(definition, picked);
  if (picked === null || kind === picked) return null;
  return `${startReason(definition, picked, circuit) ?? ''}: started from ${START_NAMES[kind]}.`;
}

/** What a new setup is based on, for the card heading: "the game's Barcelona setup"; the setup file's name for its hover. */
export function startBasedOn(definition: CarSetupDefinition, kind: SetupStartKind, circuit: SetupCircuit): { text: string; file: string | null } {
  if (kind === 'defaults') return { text: "every setting at the car's default", file: null };
  const track = setupCircuitName(circuit);
  const text = kind === 'game' ? `based on the game's ${track} setup` : `based on Coach Dave's ${track} setup`;
  return { text, file: definition.trackDefaults?.[kind]?.setup ?? null };
}

const WHEELS: readonly SetupWheel[] = ['FL', 'FR', 'RL', 'RR'];

/**
 * What a new setup's save sends (`SavedSetupSource` `{ defaults: true }`: the server starts from the car's defaults):
 * every value off the defaults, whatever its start, each wheel's compound the start's where the driver picked none.
 */
export function newSetupSettings(definition: CarSetupDefinition, start: BuilderStart, state: BuilderState): Record<string, number> {
  const positions = { ...state.positions };
  for (const wheel of WHEELS) {
    const choice = builderCompound(definition, start, state, wheel).choice;
    if (!Object.hasOwn(positions, compoundKey(wheel)) && choice !== null) positions[compoundKey(wheel)] = choice;
  }
  return builderSettings(definition, builderStartOf(startView(definition, 'defaults'), true), { ...state, positions });
}
