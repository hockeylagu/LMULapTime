import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  fetchVehicleOutlines, getCachedVehicleOutlines, getVehicleOutlineCacheGeneration, subscribeVehicleOutlines, type CarOutlineDrawing,
} from '../../api/vehicles/vehicleOutlinesApi.js';
import { carModelId } from '../../../shared/domain/vehicleMapping.js';

/** The outline drawing of a car of the list (class and model), or null while loading, without a package, or for a car with no body. */
export function useCarOutline(car: { carClass: string; model: string }): CarOutlineDrawing | null {
  // The shared outline cache is an external store: every hook reads it and is told when it changes.
  const cached = useSyncExternalStore(subscribeVehicleOutlines, getCachedVehicleOutlines);
  const generation = useSyncExternalStore(subscribeVehicleOutlines, getVehicleOutlineCacheGeneration);
  const [fetched, setFetched] = useState<{ generation: number; outlines: Record<string, CarOutlineDrawing> } | null>(null);
  const outlines = cached ?? (fetched?.generation === generation ? fetched.outlines : null);

  // A missing or invalidated cache loads again.
  useEffect(() => {
    if (cached !== null) return;
    let active = true;
    void fetchVehicleOutlines().then((loaded) => {
      if (active && loaded) setFetched({ generation, outlines: loaded });
    });
    return () => {
      active = false;
    };
  }, [cached, generation]);

  const id = carModelId(car.carClass, car.model);
  return outlines && Object.hasOwn(outlines, id) ? outlines[id] : null;
}
