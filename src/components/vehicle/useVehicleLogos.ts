import { useSyncExternalStore } from 'react';
import { useRequest } from '../../api/useRequest.js';
import { fetchVehicleLogos, getCachedVehicleLogos, getVehicleLogoCacheGeneration, subscribeVehicleLogos } from '../../api/vehicles/vehicleLogosApi.js';
import { resolveCarManufacturer } from '../../../shared/domain/vehicleMapping.js';

export function useVehicleLogos(): {
  logos: Record<string, string> | null;
  getLogoSvg: (carTypeOrModel?: string | null) => { brand: string; svg: string } | null;
} {
  // The shared logo cache is an external store: every hook reads it and is told when it changes.
  const cached = useSyncExternalStore(subscribeVehicleLogos, getCachedVehicleLogos);
  const generation = useSyncExternalStore(subscribeVehicleLogos, getVehicleLogoCacheGeneration);
  // A missing or invalidated cache loads again, once per cache generation.
  const fetched = useRequest(cached === null ? generation : null, () => fetchVehicleLogos()).data;
  const logos = cached ?? fetched;

  const getLogoSvg = (carTypeOrModel?: string | null): { brand: string; svg: string } | null => {
    if (!carTypeOrModel) return null;
    const brand = resolveCarManufacturer(carTypeOrModel);
    if (!brand || !logos) return null;
    const svg = logos[brand];
    if (!svg) return null;
    return { brand, svg };
  };

  return { logos, getLogoSvg };
}
