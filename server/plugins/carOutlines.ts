import { listedCarId, resolveVehicle } from '../../shared/domain/vehicleMapping.js';

/**
 * The outline that stands for each car of the game's list (a class and public model, all seasons together), by car id
 * (`carModelId`). A car takes the body that serves the most of its vehicle ids, ties to the folder that sorts first; an id
 * resolves to its car through `resolveVehicle`, and one that resolves to no listed car counts for none. A car no body
 * serves, or whose body has no outline, has no entry.
 */
export function pickCarOutlines(
  bodies: ReadonlyArray<{ folder: string; vehicleIds: readonly string[] }>,
  outlines: Readonly<Record<string, string>>,
): Record<string, string> {
  const best = new Map<string, { folder: string; ids: number }>();
  for (const body of bodies) {
    const counts = new Map<string, number>();
    for (const id of body.vehicleIds) {
      const car = resolveVehicle(id);
      const carId = car ? listedCarId(car.carClass, car.model) : null;
      if (carId) counts.set(carId, (counts.get(carId) ?? 0) + 1);
    }
    for (const [carId, ids] of counts) {
      const held = best.get(carId);
      if (!held || ids > held.ids || (ids === held.ids && body.folder < held.folder)) best.set(carId, { folder: body.folder, ids });
    }
  }
  const picked: Record<string, string> = {};
  for (const [carId, { folder }] of best) {
    if (Object.hasOwn(outlines, folder)) picked[carId] = outlines[folder];
  }
  return picked;
}
