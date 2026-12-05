import type {
  CarSetupFile, CarSetups, CarSetupUse, CarSetupView, SavedSetupSource, SetupViewContent,
} from '../../../shared/types/cars/carSetup.js';
import { fetchJson } from '../../api/apiClient.js';
import type { SetupSource } from './SetupColumnHead.js';
import type { SetupSlot } from './setupText.js';

type FileSlot = Pick<CarSetupFile, 'folder' | 'name'>;
/** A slot of the setups page, or the setup the builder opens on, loaded: a driven setup, a setup file or a saved setup, read as the sheet reads it. */
export type LoadedView = { kind: 'driven'; view: CarSetupView } | { kind: 'file'; slot: FileSlot; view: SetupViewContent }
  | { kind: 'saved'; savedId: number; view: SetupViewContent };

/** Reads a slot's setup. */
export async function loadView(carId: string, slot: SetupSlot, signal: AbortSignal): Promise<LoadedView> {
  const car = `/api/cars/${encodeURIComponent(carId)}`;
  if ('setupId' in slot) return { kind: 'driven', view: await fetchJson<CarSetupView>(`/api/setups/${slot.setupId}`, { signal }) };
  if ('savedId' in slot) return { kind: 'saved', savedId: slot.savedId, view: await fetchJson<SetupViewContent>(`${car}/saved-setups/${slot.savedId}`, { signal }) };
  const path = `${car}/setup-files/${encodeURIComponent(slot.folder)}/${encodeURIComponent(slot.name)}`;
  return { kind: 'file', slot, view: await fetchJson<SetupViewContent>(path, { signal }) };
}

/** A setup's row in the car's list: by its id, else the latest use of the same setup. */
const findUse = (list: CarSetups, view: CarSetupView): CarSetupUse | undefined =>
  list.setups.find(use => use.setupId === view.id) ?? list.setups.find(use => use.carSetupKey === view.carSetupKey);

/** What a loaded column is in the car's list: a driven setup's row, the file's or the saved setup's; undefined when the car has none. */
export function findSource(list: CarSetups, loaded: LoadedView): SetupSource | undefined {
  switch (loaded.kind) {
    case 'driven': {
      const use = findUse(list, loaded.view);
      return use && { kind: 'driven', use };
    }
    case 'file': {
      const file = list.files.find(candidate => candidate.folder === loaded.slot.folder && candidate.name === loaded.slot.name);
      return file && { kind: 'file', file };
    }
    case 'saved': {
      const saved = list.saved.find(candidate => candidate.id === loaded.savedId);
      return saved && { kind: 'saved', saved };
    }
  }
}

/** What a saved setup made in the setup builder from a loaded setup comes from: the driven setup (by its own id), the setup file or the saved setup. */
export function saveSourceOf(loaded: LoadedView): SavedSetupSource {
  switch (loaded.kind) {
    case 'driven': return { setupId: loaded.view.id };
    case 'file': return { folder: loaded.slot.folder, name: loaded.slot.name };
    case 'saved': return { savedId: loaded.savedId };
  }
}

