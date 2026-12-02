import { describe, expect, it } from 'vitest';
import { pickCarOutlines } from '../../../server/plugins/carOutlines.js';
import { carModelId } from '../../../shared/domain/vehicleMapping.js';

const AMR = carModelId('GT3', 'Aston Martin Vantage AMR LMGT3');
const BMW = carModelId('GT3', 'BMW M4 LMGT3');
const FERRARI = carModelId('Hyper', 'Ferrari 499P');
const svg = (name: string): string => `<svg name="${name}"/>`;

describe('pickCarOutlines', () => {
  it('takes the body serving the most of a car\'s ids', () => {
    const outlines = { AMR_A: svg('a'), AMR_B: svg('b'), BMW: svg('bmw') };
    expect(pickCarOutlines([
      { folder: 'AMR_A', vehicleIds: ['397_24_AMV'] },
      { folder: 'AMR_B', vehicleIds: ['397_25_AMV', '397_26_AMV'] },
      { folder: 'BMW', vehicleIds: ['31_24_WRT_6CBE4475'] },
    ], outlines)).toEqual({ [AMR]: svg('b'), [BMW]: svg('bmw') });
  });

  it('breaks a tie on the folder that sorts first, whatever the list order', () => {
    const outlines = { Z_AMR: svg('z'), A_AMR: svg('a') };
    expect(pickCarOutlines([
      { folder: 'Z_AMR', vehicleIds: ['397_24_AMV'] },
      { folder: 'A_AMR', vehicleIds: ['397_25_AMV'] },
    ], outlines)).toEqual({ [AMR]: svg('a') });
  });

  it('counts only ids that resolve to a listed car', () => {
    const outlines = { MIXED: svg('mixed'), AMR: svg('amr') };
    // MIXED has three ids, but only one is an Aston Martin; the unknown ids count for no car.
    expect(pickCarOutlines([
      { folder: 'AMR', vehicleIds: ['397_24_AMV', '397_25_AMV'] },
      { folder: 'MIXED', vehicleIds: ['397_26_AMV', 'NOT_A_CAR', 'ANOTHER_MOD'] },
    ], outlines)).toEqual({ [AMR]: svg('amr') });
  });

  it('gives a car no body and an unlisted body no outline', () => {
    const picked = pickCarOutlines([{ folder: 'MOD', vehicleIds: ['NOT_A_CAR'] }, { folder: 'F499', vehicleIds: ['397_24_499P'] }], { MOD: svg('mod') });
    expect(picked).toEqual({});
    expect(Object.hasOwn(picked, FERRARI)).toBe(false);
    expect(pickCarOutlines([], {})).toEqual({});
  });
});
