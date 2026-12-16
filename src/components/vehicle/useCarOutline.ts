import { useSyncExternalStore } from 'react';
import { useRequest } from '../../api/useRequest.js';
import {
  fetchVehicleOutlines, getCachedVehicleOutlines, getVehicleOutlineCacheGeneration, subscribeVehicleOutlines, type CarOutlineDrawing,
} from '../../api/vehicles/vehicleOutlinesApi.js';
import { carModelId } from '../../../shared/domain/vehicleMapping.js';

/** The outline drawing of a car of the list (class and model), or null while loading, without a package, or for a car with no body. */
export function useCarOutline(car: { carClass: string; model: string }): CarOutlineDrawing | null {
  // The shared outline cache is an external store: every hook reads it and is told when it changes.
  const cached = useSyncExternalStore(subscribeVehicleOutlines, getCachedVehicleOutlines);
  const generation = useSyncExternalStore(subscribeVehicleOutlines, getVehicleOutlineCacheGeneration);
  // A missing or invalidated cache loads again, once per cache generation.
  const fetched = useRequest(cached === null ? generation : null, () => fetchVehicleOutlines()).data;
  const outlines = cached ?? fetched;

  const id = carModelId(car.carClass, car.model);
  return outlines && Object.hasOwn(outlines, id) ? outlines[id] : null;
}
