import type { CarDetail } from '../../../shared/types/cars/carDetail.js';
import type { CarSetups } from '../../../shared/types/cars/carSetup.js';
import type { CarsOverview } from '../../../shared/types/cars/carsOverview.js';
import { fetchJson } from '../apiClient.js';

/** Every car of a class (or `All`) with what was driven in it. */
export const fetchCarsOverview = (carClass: string, signal?: AbortSignal): Promise<CarsOverview> =>
  fetchJson<CarsOverview>(`/api/cars?carClass=${encodeURIComponent(carClass)}`, { signal });

/** One car's page: its records, circuits and latest sessions. */
export const fetchCarDetail = (carId: string, signal?: AbortSignal): Promise<CarDetail> =>
  fetchJson<CarDetail>(`/api/cars/${encodeURIComponent(carId)}`, { signal });

/** One car's setups: the ones driven and the ones saved. */
export const fetchCarSetups = (carId: string, signal?: AbortSignal): Promise<CarSetups> =>
  fetchJson<CarSetups>(`/api/cars/${encodeURIComponent(carId)}/setups`, { signal });
