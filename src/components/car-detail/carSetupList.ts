import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import type { CarSetupFile, CarSetups, CarSetupUse, SavedSetup } from '../../../shared/types/cars/carSetup.js';
import type { SetupSlot } from '../setups/setupText.js';

/** What a row of the car's setups list is: one of the driver's setups, a setup the car ran, or a game file. */
export type CarSetupKind = 'mine' | 'driven' | 'file';
/** The list's filter: every setup, or one kind. */
export type CarSetupFilter = 'all' | CarSetupKind;

export const CAR_SETUP_FILTERS: ReadonlyArray<{ value: CarSetupFilter; label: string; hint: string }> = [
  { value: 'all', label: 'All', hint: 'Every setup of the car' },
  { value: 'mine', label: 'Mine', hint: 'Your setups: made in the setup builder, the only ones that change' },
  { value: 'driven', label: 'Driven', hint: "The setups the car ran, from the game's telemetry recordings; never changed" },
  { value: 'file', label: 'Game files', hint: "The car's setup files in the game's settings folder; never changed" },
];

export type CarSetupEntry =
  | { kind: 'mine'; key: string; slot: SetupSlot; timestamp: number; saved: SavedSetup }
  | { kind: 'driven'; key: string; slot: SetupSlot; timestamp: number; use: CarSetupUse; ordinal: number | null }
  | { kind: 'file'; key: string; slot: SetupSlot; timestamp: number; file: CarSetupFile };

export const circuitShortName = (circuit: Pick<CarSetupUse, 'trackVenue' | 'trackCourse' | 'layoutKey'>): string =>
  getCircuitSpecification(circuit.trackVenue, circuit.trackCourse, null, null, circuit.layoutKey).shortName;

/** Each driven setup's place among those under one circuit name (two layouts can share a short name), oldest first; only where a name has more than one. */
function circuitOrdinals(setups: readonly CarSetupUse[]): Map<CarSetupUse, number> {
  const byCircuit = new Map<string, CarSetupUse[]>();
  for (const use of setups) byCircuit.set(circuitShortName(use), [...(byCircuit.get(circuitShortName(use)) ?? []), use]);
  const ordinals = new Map<CarSetupUse, number>();
  for (const uses of byCircuit.values()) {
    if (uses.length < 2) continue;
    uses.toSorted((a, b) => a.firstDrivenTimestamp - b.firstDrivenTimestamp).forEach((use, index) => ordinals.set(use, index + 1));
  }
  return ordinals;
}

/**
 * The car's setups as one list (driver, 2026-12-02: one list and a filter), latest first by each one's own date: a
 * setup of the driver's by its last change, a driven setup by its last run, a file by its last write. A tie keeps the
 * driver's setups first, then the driven ones, then the files.
 */
export function carSetupEntries(list: Pick<CarSetups, 'saved' | 'setups' | 'files'>): CarSetupEntry[] {
  const ordinals = circuitOrdinals(list.setups);
  const entries: CarSetupEntry[] = [
    ...list.saved.map(saved => ({ kind: 'mine' as const, key: `saved:${saved.id}`, slot: { savedId: saved.id }, timestamp: saved.updatedTimestamp, saved })),
    ...list.setups.map(use => ({ kind: 'driven' as const, key: `driven:${use.setupId}:${use.layoutKey}:${use.track}`, slot: { setupId: use.setupId },
      timestamp: use.lastDrivenTimestamp, use, ordinal: ordinals.get(use) ?? null })),
    ...list.files.map(file => ({ kind: 'file' as const, key: `file:${file.folder}/${file.name}`, slot: { folder: file.folder, name: file.name },
      timestamp: file.savedTimestamp, file })),
  ];
  // Stable: a tie keeps the order above.
  return entries.toSorted((a, b) => b.timestamp - a.timestamp);
}

/** How many rows each filter shows. */
export const carSetupCounts = (entries: readonly CarSetupEntry[]): Record<CarSetupFilter, number> => ({
  all: entries.length,
  mine: entries.filter(entry => entry.kind === 'mine').length,
  driven: entries.filter(entry => entry.kind === 'driven').length,
  file: entries.filter(entry => entry.kind === 'file').length,
});

/** The runs of the car's driven setups that read the same as a file or a saved setup (its `carSetupKeys`). */
export const drivenRuns = (carSetupKeys: readonly string[], setups: readonly CarSetupUse[]): number =>
  setups.reduce((sum, use) => sum + (carSetupKeys.includes(use.carSetupKey) ? use.runs : 0), 0);

/** What the list says when a filter leaves no row. */
export function emptyListText(filter: CarSetupFilter, buildable: boolean, copyable: boolean): string {
  switch (filter) {
    case 'all':
      return buildable ? "No setup yet: drive the car, save a setup file in the game, or start a new setup from the car's defaults."
        : "No setup yet: driven setups come from the game's telemetry recordings, files from the game's settings folder.";
    case 'mine':
      if (!buildable) return 'None yet: the data package has no setup definition for this car, so no setup of yours can be made.';
      return copyable ? 'None yet: start a new setup, or choose Edit on a driven setup or a game file.' : "None yet: start a new setup from the car's defaults.";
    case 'driven':
      return "No setup recorded in this car yet: driven setups come from the game's telemetry recordings.";
    case 'file':
      return "No setup file for this car in the game's settings folder.";
  }
}
