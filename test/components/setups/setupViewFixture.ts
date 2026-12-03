import { fireEvent, screen } from '@testing-library/react';
import type { CarSetupUse, SavedSetup, CarSetupView, SetupValue, SetupViewGroup, SetupViewRow } from '../../../shared/types/cars/carSetup.js';

/**
 * A setting name's own note (not adjustable, locked, not in the garage): the explanation panel's last line where the
 * setting has an explanation (focus opens it, Escape closes it), else the name's hover.
 */
export function nameNote(name: HTMLElement): string | null {
  if (name.hasAttribute('title')) return name.getAttribute('title');
  fireEvent.focus(name);
  const note = screen.getByRole('tooltip').lastElementChild?.textContent ?? null;
  fireEvent.keyDown(name, { key: 'Escape' });
  return note;
}

/** A value at `position` of `first`..`last`. */
export const value = (key: string, label: string, position: number, last: number, first = 0): SetupValue =>
  ({ key, label, position, firstPosition: first, lastPosition: last });

/** A whole-car row. */
export const carRow = (id: string, name: string, label: string, position: number, last: number, extra: Partial<SetupViewRow> = {}): SetupViewRow =>
  ({ id, name, fixed: last === 0, perRun: false, value: value(id, label, position, last), ...extra });

/** A per-wheel row: labels FL, FR, RL, RR. */
export const wheelRow = (id: string, name: string, labels: [string, string, string, string], last: number, extra: Partial<SetupViewRow> = {}): SetupViewRow => {
  const wheels = ['FL', 'FR', 'RL', 'RR'] as const;
  return {
    id, name, fixed: last === 0, perRun: false,
    wheels: Object.fromEntries(wheels.map((wheel, index) => [wheel, value(`${id}-W_${wheel}`, labels[index], 1, last)])),
    ...extra,
  };
};

/** A small setup: tyres, the wings, ride height and camber, a TC map, the engine mixture, fuel only when given; two gears. */
export function setupView(id = 1, groups: Partial<Record<string, SetupViewRow[]>> = {}): CarSetupView {
  const base: SetupViewGroup[] = [
    { id: 'tyres', name: 'Tyres', rows: groups.tyres ?? [
      wheelRow('WM_COMPOUND', 'Compound', ['Medium', 'Medium', 'Medium', 'Medium'], 3),
      wheelRow('WM_PRESSURE', 'Pressure', ['136 kPa', '136 kPa', '136 kPa', '136 kPa'], 74),
    ] },
    { id: 'aerodynamics', name: 'Aerodynamics', rows: groups.aerodynamics ?? [
      carRow('VM_FRONT_WING', 'Splitter', 'Standard', 0, 0),
      carRow('VM_REAR_WING', 'Rear wing', '8.8 deg', 23, 29),
    ] },
    { id: 'suspension', name: 'Suspension', rows: groups.suspension ?? [
      wheelRow('WM_RIDEHEIGHT', 'Ride height', ['5.0 cm', '5.0 cm', '7.2 cm', '7.2 cm'], 40),
      wheelRow('WM_CAMBER', 'Camber', ['-2.20 deg', '-2.10 deg', '-1.90 deg', '-1.90 deg'], 40),
    ] },
    { id: 'electronics', name: 'Electronics', rows: groups.electronics ?? [carRow('VM_TRACTIONCONTROLMAP', 'TC map', '6', 6, 11)] },
    { id: 'engine', name: 'Engine and cooling', rows: groups.engine ?? [carRow('VM_ENGINE_MIXTURE', 'Engine mixture', 'Race', 1, 1)] },
    { id: 'fuel', name: 'Fuel', rows: groups.fuel ?? [] },
  ];
  return { id, carSetupKey: `key-${id}`, symmetric: true, groups: base.filter(group => group.rows.length > 0),
    gears: [{ gear: 1, topSpeedKph: 106.99 }, { gear: 2, topSpeedKph: 138.42 }] };
}

const DAY = 86_400_000;

/** A setup's row in a car's list. */
export const setupUse = (setupId: number, extra: Partial<CarSetupUse> = {}): CarSetupUse => ({
  carSetupKey: `key-${setupId}`, setupId, layoutKey: 'spa_gp', trackVenue: 'Spa', trackCourse: '', track: 'Circuit de Spa-Francorchamps',
  sessions: 3, runs: 4, firstDrivenTimestamp: Date.UTC(2026, 10, 20, 12), lastDrivenTimestamp: Date.UTC(2026, 10, 20, 12) + 2 * DAY,
  latestSessionId: `session-${setupId}`, fixedSetup: false, freeKeys: null, fileNames: [], savedNames: [], latestSession: 'race', latestConditions: 'dry', ...extra,
});

/** A saved setup of the car, at Bahrain, with a note. */
export const savedSetup = (extra: Partial<SavedSetup> = {}): SavedSetup => ({
  id: 4, name: 'Bahrain race', note: 'Softer rear\nfor the long run', layoutKey: 'bahrain_wec', trackVenue: 'Bahrain International Circuit',
  trackCourse: 'Bahrain WEC', track: 'Bahrain International Circuit (WEC)', session: 'race', conditions: 'dry', sourceKind: 'driven',
  sourceLabel: null, freeKeys: null, fixed: false, createdTimestamp: Date.UTC(2026, 11, 1, 12), updatedTimestamp: Date.UTC(2026, 11, 1, 12), carSetupKeys: ['key-201'], ...extra,
});
