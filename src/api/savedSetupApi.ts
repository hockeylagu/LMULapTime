import type { SavedSetup, SavedSetupCreate, SavedSetupPatch } from '../../shared/types/cars/carSetup.js';
import { deleteRequest, patchJson, postJson } from './apiClient.js';

const savedSetupsPath = (carId: string) => `/api/car/${encodeURIComponent(carId)}/saved-setups`;

/** Saves a copy of a driven setup or a setup file in the car's library. */
export const createSavedSetup = (carId: string, body: SavedSetupCreate): Promise<SavedSetup> =>
  postJson<SavedSetup>(savedSetupsPath(carId), body);

/** Changes a saved setup's name, note, circuit or tags; never its values. */
export const updateSavedSetup = (carId: string, savedId: number, patch: SavedSetupPatch): Promise<SavedSetup> =>
  patchJson<SavedSetup>(`${savedSetupsPath(carId)}/${savedId}`, patch);

/** Removes a saved setup; driven setups and setup files stay. */
export const deleteSavedSetup = (carId: string, savedId: number): Promise<void> =>
  deleteRequest(`${savedSetupsPath(carId)}/${savedId}`);
