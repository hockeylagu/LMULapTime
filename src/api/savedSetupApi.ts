import type { SavedSetup, SavedSetupBody, SavedSetupCreate } from '../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition } from '../../shared/types/cars/setupDefinition.js';
import { deleteRequest, fetchJson, postJson, putJson } from './apiClient.js';

const carPath = (carId: string) => `/api/cars/${encodeURIComponent(carId)}`;
const savedSetupsPath = (carId: string) => `${carPath(carId)}/saved-setups`;

/** A new setup in the car's library, from the car's defaults, a driven setup, a setup file or a saved setup, with the setup builder's identity and values. */
export const createSavedSetup = (carId: string, body: SavedSetupCreate): Promise<SavedSetup> =>
  postJson<SavedSetup>(savedSetupsPath(carId), body);

/** Overwrites one of the car's saved setups with the setup builder's identity and values ("Save"). */
export const replaceSavedSetup = (carId: string, savedId: number, body: SavedSetupBody): Promise<SavedSetup> =>
  putJson<SavedSetup>(`${savedSetupsPath(carId)}/${savedId}`, body);

/** Removes a saved setup; driven setups and setup files stay. */
export const deleteSavedSetup = (carId: string, savedId: number): Promise<void> =>
  deleteRequest(`${savedSetupsPath(carId)}/${savedId}`);

/**
 * The car's setup definition from the data package (null when the package has none for it) with the levels the track
 * picks on `layout` (a layout key; the base lists when null). The game picks upgrade levels per track: the app never
 * chooses one.
 */
export function fetchSetupDefinition(carId: string, signal?: AbortSignal, layout: string | null = null): Promise<CarSetupDefinition | null> {
  const query = layout === null ? '' : `?layout=${encodeURIComponent(layout)}`;
  return fetchJson<CarSetupDefinition | null>(`${carPath(carId)}/setup-definition${query}`, { signal });
}
