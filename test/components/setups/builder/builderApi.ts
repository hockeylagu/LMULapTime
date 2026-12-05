import { vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { createElement, Fragment } from 'react';
import { useLocation } from 'react-router';
import type { CarSetupFile, CarSetups, CarSetupUse, SavedSetup, SetupCircuit } from '../../../../shared/types/cars/carSetup.js';
import type { CarSetupDefinition, SetupDefinitionSetting } from '../../../../shared/types/cars/setupDefinition.js';
import { SetupBuilderPage } from '../../../../src/components/setups/builder/SetupBuilderPage.js';
import { savedSetup, setupUse, setupView } from '../setupViewFixture.js';

export const CAR = 'gt3-bmw-m4-lmgt3';
const car = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 1, laps: 10, km: 50, layouts: 1, lastDrivenTimestamp: null, paceLevel: null, records: 0, bestPace: null };

/** A synthetic setting whose positions read "<prefix><n>". */
export const setting = (key: string, count: number, prefix: string, defaultPosition = 0): SetupDefinitionSetting => ({
  key, count, defaultPosition, labels: Array.from({ length: count }, (_, n) => `${prefix}${n}`), sources: Array.from({ length: count }, () => 'package' as const),
});

export const DEFINITION: CarSetupDefinition = {
  carId: CAR, source: { car: 'Car', physics: 'Car.hdv', upgrades: null }, otherVehicleIds: 0, unmapped: [],
  settings: [
    setting('VM_REAR_WING', 30, 'W', 12), setting('VM_TRACTIONCONTROLMAP', 12, 'TC'), setting('VM_FRONT_3RD_SPRING', 5, 'S', 2), setting('VM_GEAR_1', 2, 'G'),
    ...['FL', 'FR', 'RL', 'RR'].map(wheel => setting(`WM_CAMBER-W_${wheel}`, 41, 'C', 20)),
  ],
};
export const DEFINITION_PATH = `/api/cars/${CAR}/setup-definition`;
export const SPA: SetupCircuit = { layoutKey: 'spa_gp', trackVenue: 'Spa', trackCourse: '' };
export const BAHRAIN: SetupCircuit = { layoutKey: 'bahrain_wec', trackVenue: 'Bahrain International Circuit', trackCourse: 'Bahrain WEC' };
/** A game file of the car, in the game's "Spa" folder. */
export const FILE: CarSetupFile = { folder: 'Spa', name: 'Race', savedTimestamp: Date.UTC(2026, 10, 1), notes: '', carSetupKeys: [] };

const reply = (body: unknown, status = 200) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) });
export interface Call { method: string; path: string; body: unknown; }

export interface MockOptions {
  definition?: CarSetupDefinition | null;
  /** The definition on a layout (`?layout=`), over `definition`. */
  onLayout?: Record<string, CarSetupDefinition>;
  saved?: SavedSetup[]; uses?: CarSetupUse[]; latestCircuit?: SetupCircuit | null;
  /** The reply to a save: a refusal as the server words it. */
  refuse?: string;
}

/** The API as the builder uses it; every request is recorded. */
export function mockApi({ definition = DEFINITION, onLayout = {}, saved = [savedSetup()], uses = [setupUse(7)], latestCircuit = SPA, refuse }: MockOptions = {}): Call[] {
  const list: CarSetups = { id: CAR, setups: uses, files: [FILE], saved, latestCircuit };
  const calls: Call[] = [];
  global.fetch = vi.fn((path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    if (path === `/api/cars/${CAR}`) return reply({ car });
    if (path === `/api/cars/${CAR}/setups`) return reply(list);
    if (path === DEFINITION_PATH || path.startsWith(`${DEFINITION_PATH}?layout=`)) {
      const own = onLayout[new URLSearchParams(path.split('?')[1] ?? '').get('layout') ?? ''] ?? definition;
      return own ? reply(own) : reply({ error: 'No setup definition for this car' }, 404);
    }
    if (path === '/api/setups/7') return reply(setupView(7));
    if (path === `/api/cars/${CAR}/setup-files/Spa/Race`) return reply({ symmetric: true, groups: setupView(9).groups, gears: [] });
    if (path === `/api/cars/${CAR}/saved-setups/4` && method === 'GET') return reply({ symmetric: true, groups: setupView(4).groups, gears: [] });
    if (refuse && method !== 'GET') return reply({ error: refuse }, 409);
    if (path === `/api/cars/${CAR}/saved-setups` && method === 'POST') return reply(savedSetup({ id: 12 }), 201);
    if (path === `/api/cars/${CAR}/saved-setups/4` && method === 'PUT') return reply(savedSetup({ id: 4 }));
    return reply({ error: 'Not found' }, 404);
  }) as unknown as typeof fetch;
  return calls;
}

/** The history entry's state, as a navigation left it (what the builder hands the setups page). */
const LocationState = () => createElement('output', { 'data-testid': 'location-state', hidden: true }, JSON.stringify(useLocation().state ?? null));
export const locationState = (): unknown => JSON.parse(screen.getByTestId('location-state').textContent ?? 'null');

/** The builder on `/car/:carId/setups/edit?setup=<slot>`; a new setup without one. */
export const renderBuilder = async (slot: string | null = 'saved:4') => {
  const search = slot === null ? '' : `?${new URLSearchParams({ setup: slot }).toString()}`;
  window.history.replaceState(null, '', `/car/${CAR}/setups/${slot === null ? 'new' : 'edit'}${search}`);
  render(createElement(Fragment, null, createElement(SetupBuilderPage, { carId: CAR, newSetup: slot === null }), createElement(LocationState)));
  return screen.findByRole('region', { name: 'Setup builder' });
};

export const row = (card: HTMLElement, name: string) => within(card).getAllByTestId('builder-row').find(element => within(element).queryByText(name, { selector: 'span' })) as HTMLElement;
export const footer = () => screen.getByTestId('builder-footer');
export const definitionPaths = (calls: Call[]) => calls.map(call => call.path).filter(path => path.startsWith(DEFINITION_PATH));
export const sent = (calls: Call[], method: 'POST' | 'PUT') => calls.find(call => call.method === method);
