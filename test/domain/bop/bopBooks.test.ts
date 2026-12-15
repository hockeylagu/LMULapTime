import { describe, expect, it } from 'vitest';
import { BOP_BOOKS, bopBookAt, bopCarRows, bopStintEnergyMJ, bopTrack } from '../../../shared/domain/bop/bopBooks.js';
import { CIRCUIT_SPECIFICATIONS } from '../../../shared/domain/circuitDefinitions.js';
import { listedCarId, VEHICLE_MODELS } from '../../../shared/domain/vehicleMapping.js';

const at = (day: string) => Date.parse(`${day}T12:00:00Z`);

describe('BoP books', () => {
  it('picks the newest book dated on or before the day', () => {
    expect(BOP_BOOKS.map(book => book.version)).toEqual(['1.4.1', '1.4.2', '1.4.3', '1.5', '1.5.0.2']);
    expect(bopBookAt(at('2026-08-09'))).toBeNull();
    expect(bopBookAt(Date.parse('2026-08-10T00:00:00Z'))?.version).toBe('1.4.1');
    expect(bopBookAt(at('2026-09-21'))?.version).toBe('1.4.1');
    expect(bopBookAt(at('2026-09-22'))?.version).toBe('1.4.2');
    expect(bopBookAt(at('2026-10-06'))?.version).toBe('1.4.3');
    expect(bopBookAt(at('2026-12-07'))?.version).toBe('1.4.3');
    expect(bopBookAt(at('2026-12-08'))?.version).toBe('1.5');
    expect(bopBookAt(Date.parse('2026-12-14T23:59:59Z'))?.version).toBe('1.5');
    expect(bopBookAt(Date.parse('2026-12-15T00:00:00Z'))?.version).toBe('1.5.0.2');
  });

  it('applies the McLaren stint energy correction only from the December hotfix', () => {
    const car = 'gt3-mclaren-720s-lmgt3-evo';
    expect(bopStintEnergyMJ(bopBookAt(at('2026-12-14'))!, 'sarthe_mulsanne', car)).toBe(662);
    expect(bopStintEnergyMJ(bopBookAt(at('2026-12-15'))!, 'sarthe_mulsanne', car)).toBe(655);
  });

  it('gives a car\'s stint energy on a layout, and none for fuel classes, unknown layouts or the two-generation Peugeot', () => {
    const book = bopBookAt(at('2026-10-06'));
    if (!book) throw new Error('no book');
    expect(bopTrack(book, 'road_atlanta')?.name).toBe('Road Atlanta');
    expect(bopTrack(book, 'nowhere')).toBeNull();
    expect(bopStintEnergyMJ(book, 'road_atlanta', 'gt3-aston-martin-vantage-amr-lmgt3')).toBe(795);
    expect(bopStintEnergyMJ(book, 'road_atlanta', 'gt3-chevrolet-corvette-z06-lmgt3-r')).toBe(826);
    expect(bopStintEnergyMJ(bopBookAt(at('2026-09-22'))!, 'road_atlanta', 'gt3-chevrolet-corvette-z06-lmgt3-r')).toBe(815);
    expect(bopStintEnergyMJ(book, 'sebring_school', 'hyper-ferrari-499p')).toBe(bopStintEnergyMJ(book, 'sebring_full', 'hyper-ferrari-499p'));
    expect(bopCarRows(book, 'spa_gp', 'hyper-peugeot-9x8').map(row => row.class === 'Hyper' && row.variant)).toEqual(['9x8', '9x8 Evo']);
    expect(bopStintEnergyMJ(book, 'spa_gp', 'hyper-peugeot-9x8')).toBeNull();
    expect(bopStintEnergyMJ(book, 'spa_gp', 'lmp2-elms-oreca-07')).toBeNull();
    expect(bopStintEnergyMJ(book, 'spa_gp', 'gte-ferrari-488-gte-evo')).toBeNull();
    expect(bopStintEnergyMJ(book, 'nowhere', 'gt3-bmw-m4-lmgt3')).toBeNull();
    expect(bopCarRows(book, 'nowhere', 'gt3-bmw-m4-lmgt3')).toEqual([]);
  });

  it('reads the Porsche 963, whose model name is a number, in its own columns', () => {
    const book = BOP_BOOKS.find(entry => entry.version === '1.4.3');
    expect(bopCarRows(book!, 'bahrain_wec', 'hyper-porsche-963')).toEqual([expect.objectContaining({
      minWeightKg: 1143, powerStage1Kw: 471, stintEnergyMJ: 909, dockingSeconds: 1,
    })]);
  });

  it('holds plausible values in every Hypercar and GT3 row, so a column shift cannot pass', () => {
    for (const book of BOP_BOOKS) {
      for (const track of book.tracks) {
        for (const row of track.cars) {
          if (row.class !== 'Hyper' && row.class !== 'GT3') continue;
          const where = `${book.version} ${track.name} ${row.car}`;
          expect(row.minWeightKg, where).toBeGreaterThanOrEqual(1000);
          expect(row.minWeightKg, where).toBeLessThanOrEqual(1600);
          expect(row.stintEnergyMJ, where).toBeGreaterThanOrEqual(500);
          expect(row.stintEnergyMJ, where).toBeLessThanOrEqual(1000);
          if (row.class === 'Hyper') {
            expect(row.dockingSeconds, where).toBeGreaterThanOrEqual(0);
            expect(row.dockingSeconds, where).toBeLessThanOrEqual(2);
          }
        }
      }
    }
  });

  it('names only listed cars and existing layouts', () => {
    const cars = new Set(VEHICLE_MODELS.map(row => listedCarId(row.carClass, row.model)));
    const layouts = new Set(Object.values(CIRCUIT_SPECIFICATIONS).map(spec => spec.layoutKey));
    for (const book of BOP_BOOKS) {
      for (const track of book.tracks) {
        for (const layoutKey of track.layoutKeys) expect(layouts, `${book.version} ${track.name}`).toContain(layoutKey);
        for (const row of track.cars) expect(cars, `${book.version} ${track.name}`).toContain(row.car);
      }
    }
  });
});
