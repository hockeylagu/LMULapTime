import { describe, expect, it } from 'vitest';
import type { SetupDefinition } from '../../../shared/packageContract/index.js';
import { bopOverrides } from '../../../server/setups/bopOverrides.js';
import { buildCarDefinition } from '../../../server/setups/carDefinition.js';
import v40 from '../../fixtures/setups/v40BopLists.json' with { type: 'json' };

/** Per car and layout, the lists the personal-v40 package gives (its track levels over its base lists). */
const V40_LISTS: Record<string, Record<string, Record<string, string>>> = v40.cars;

/** 2 Dec 2026: book 1.4.3 is in force. */
const NOW = Date.UTC(2026, 11, 2);

const setting = (name: string, first: number, count: number, labels: string[] = []) =>
  ({ section: 'GENERAL', name, first, step: 1, count, default: 0, labels: labels.map((text, position) => ({ position, text })) });

/** A car with the base lists every layout starts from: the package's, with no track level. */
const base = (labels: string[], fuel: [number, number], stops: number): SetupDefinition => ({
  car: 'X', physics: 'x.hdv', upgrades: null, vehicleIds: [], upgradeLevels: [], trackDefaults: [],
  settings: [setting('FrontTireCompound', 0, labels.length, labels), setting('RearTireCompound', 0, labels.length, labels),
    setting('Fuel', fuel[0], fuel[1]), setting('Pitstop1', 0, stops), setting('Pitstop2', 0, stops), setting('Pitstop3', 0, stops)],
});

const HYPER_BASE = base(['Medium', 'Hard', 'Wet'], [1, 110], 116);
const LMP2_BASE = base([], [5, 59], 64);

/** What the definition reads on a layout from the base lists and the book alone, as the fixture writes it. */
function derived(carId: string, layout: string): Record<string, string> {
  const definition = buildCarDefinition(carId, { definition: carId.startsWith('hyper-') ? HYPER_BASE : LMP2_BASE, otherVehicleIds: 0 }, new Map(), layout, NOW);
  return Object.fromEntries(definition.settings.flatMap(entry => {
    if (carId.startsWith('hyper-')) return /COMPOUND/.test(entry.key) ? [[entry.key, entry.labels.join('/')]] : [];
    return /FUEL|PITSTOP_/.test(entry.key) ? [[entry.key, String(entry.count)]] : [];
  }));
}

describe('bopOverrides', () => {
  it('derives every Hypercar compound list and the LMP2 fuel ranges the personal-v40 package gives per track', () => {
    expect(Object.values(V40_LISTS).flatMap(layouts => Object.keys(layouts))).toHaveLength(15 * 32);
    for (const [carId, layouts] of Object.entries(V40_LISTS)) {
      for (const [layout, expected] of Object.entries(layouts)) {
        expect({ carId, layout, lists: derived(carId, layout) }).toEqual({ carId, layout, lists: expected });
      }
    }
  });

  it('sets nothing off the book: no layout, a layout it does not list, a car it does not list, a date before the first book', () => {
    expect(bopOverrides('hyper-porsche-963', HYPER_BASE.settings, null, NOW)).toEqual([]);
    expect(bopOverrides('hyper-porsche-963', HYPER_BASE.settings, 'nordschleife', NOW)).toEqual([]);
    expect(bopOverrides('gt3-bmw-m4-lmgt3', HYPER_BASE.settings, 'spa_gp', NOW)).toEqual([]);
    expect(bopOverrides('hyper-porsche-963', HYPER_BASE.settings, 'spa_gp', Date.UTC(2026, 0, 1))).toEqual([]);
  });

  it('lists the dry compounds the track names, then Wet; sizes an LMP2 tank from its first litre', () => {
    expect(bopOverrides('hyper-porsche-963', HYPER_BASE.settings, 'long_beach', NOW)[0])
      .toEqual({ section: 'GENERAL', name: 'FrontTireCompound', range: [0, 1, 2], labels: [{ position: 0, text: 'Soft' }, { position: 1, text: 'Wet' }] });
    expect(bopOverrides('lmp2-oreca-07', LMP2_BASE.settings, 'road_atlanta', NOW).map(entry => [entry.name, entry.range]))
      .toEqual([['Fuel', [5, 1, 71]], ['Pitstop1', [0, 1, 76]], ['Pitstop2', [0, 1, 76]], ['Pitstop3', [0, 1, 76]]]);
  });
});
