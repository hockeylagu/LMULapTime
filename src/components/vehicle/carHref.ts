import { carModelId, listedCarId } from '../../../shared/domain/vehicleMapping.js';

/** The page of a car by its class and model (the list's, or a driven one's). */
export const carHref = (car: { carClass: string; model: string }): string => `/car/${carModelId(car.carClass, car.model)}`;

/** The page of a car of the game's list; null for any other car, which has no page to open from here. */
export function listedCarHref(carClass: string | null | undefined, model: string | null | undefined): string | null {
  const id = listedCarId(carClass, model);
  return id ? `/car/${id}` : null;
}
