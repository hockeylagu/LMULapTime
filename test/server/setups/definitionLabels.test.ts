import { describe, expect, it } from 'vitest';
import type { SetupSetting } from '../../../shared/packageContract/index.js';
import { positionLabels, positionWriter, storedLabelWriter } from '../../../server/setups/definitionLabels.js';

/** A synthetic setting: a range and, optionally, its own labels. */
const setting = (first: number | null, step: number | null, count: number | null, labels: SetupSetting['labels'] = []): SetupSetting =>
  ({ section: 'S', name: 'N', first, step, count, default: 0, labels });

describe('definition labels', () => {
  it('learns how stored labels write a value: decimals, scale and unit, checked on every stored pair', () => {
    const write = storedLabelWriter({ first: 0.05, step: 0.001 }, [{ position: 0, label: '5.0 cm' }, { position: 3, label: '5.3 cm' }]);
    expect(write && [0, 1, 12].map(write)).toEqual(['5.0 cm', '5.1 cm', '6.2 cm']);
    const kpa = storedLabelWriter({ first: 130, step: 1 }, [{ position: 0, label: '130 kPa' }, { position: 5, label: '135 kPa' }]);
    expect(kpa?.(2)).toBe('132 kPa');
  });

  it('writes a front:rear split from the rear share, the front the rest of 100, an exact half to the even digit', () => {
    const write = storedLabelWriter({ first: 0.43, step: 0.0025 }, [{ position: 22, label: '51.5:48.5' }, { position: 24, label: '51.0:49.0' }]);
    expect(write && [19, 21, 23, 25].map(write)).toEqual(['52.2:47.8', '51.8:48.2', '51.2:48.8', '50.8:49.2']);
  });

  it('keeps the sign of a value a hair under zero, as the game writes "-0.00 deg"', () => {
    const write = storedLabelWriter({ first: -0.9374, step: 0.05858 }, [{ position: 0, label: '-0.94 deg' }, { position: 2, label: '-0.82 deg' }]);
    expect(write?.(16)).toBe('-0.00 deg');
    expect(write?.(17)).toBe('0.06 deg');
  });

  it('learns nothing from one stored position, a setting without a range, or labels no way of writing gives', () => {
    expect(storedLabelWriter({ first: 1, step: 1 }, [{ position: 0, label: '1 mm' }, { position: 0, label: '1 mm' }])).toBeNull();
    expect(storedLabelWriter({ first: null, step: null }, [{ position: 0, label: '1' }, { position: 1, label: '2' }])).toBeNull();
    expect(storedLabelWriter({ first: 1, step: 1 }, [{ position: 0, label: 'P1' }, { position: 1, label: 'P3' }])).toBeNull();
    expect(storedLabelWriter({ first: 1, step: 1 }, [{ position: 0, label: 'Soft' }, { position: 1, label: 'Hard' }])).toBeNull();
  });

  it('labels each position: the package text (trimmed), else the learned writing, else a seen label, else its place', () => {
    const own = setting(0, 1, 3, [{ position: 0, text: ' Off ' }, { position: 1, text: null }]);
    expect(positionLabels(own, 3, [{ position: 2, label: 'Full', count: 3 }])).toEqual({ labels: ['Off', '2 of 3', 'Full'], sources: ['package', 'position', 'seen'] });
    const learned = setting(1, 1, 4, [{ position: 0, text: 'Detached' }]);
    expect(positionLabels(learned, 4, [{ position: 1, label: '2 mm', count: 4 }, { position: 2, label: '3 mm', count: 4 }])).toEqual({
      labels: ['Detached', '2 mm', '3 mm', '4 mm'], sources: ['package', 'derived', 'derived', 'derived'],
    });
  });

  it('leaves out recordings with another number of positions: a range changed by a game update labels positions otherwise', () => {
    // Invented: a pressure of 4 positions once (to 30 units, 10 a step), 6 today (to 50, 8 a step): both labels right in their day.
    const pressure = setting(10, 8, 6, []);
    const today = [{ position: 1, label: '18 u', count: 6 }, { position: 2, label: '26 u', count: 6 }];
    const before = [{ position: 1, label: '20 u', count: 4 }, { position: 3, label: '40 u', count: 4 }];
    const expected = { labels: ['10 u', '18 u', '26 u', '34 u', '42 u', '50 u'], sources: Array.from({ length: 6 }, () => 'derived') };
    expect(positionLabels(pressure, 6, [...today, ...before])).toEqual(expected);
    // Only old recordings: neither a disagreement nor their labels; the bare places.
    expect(positionLabels(pressure, 6, before).sources).toEqual(Array.from({ length: 6 }, () => 'position'));
  });
  it('writes the value alone when only a trailing bracket keeps the stored labels from a writer: the start of every position', () => {
    // Invented fuel labels whose bracket reads otherwise per recording ("laps" on the recording's track).
    const fuel = setting(5, 1, 6, []);
    const stored = [{ position: 3, label: '8.0L (3.8 u)', count: 6 }, { position: 4, label: '9.0L (3.3 u)', count: 6 }];
    expect(positionLabels(fuel, 6, stored)).toEqual({
      labels: ['5.0L', '6.0L', '7.0L', '8.0L', '9.0L', '10.0L'], sources: Array.from({ length: 6 }, () => 'derived'),
    });
    // One point does not check a step: its seen label, the bare places elsewhere.
    expect(positionLabels(fuel, 6, stored.slice(0, 1)).labels).toEqual(['1 of 6', '2 of 6', '3 of 6', '8.0L (3.8 u)', '5 of 6', '6 of 6']);
  });

  it('prefers a writer that gives the stored labels whole, bracket included', () => {
    // Invented: a bracket every stored label shares is part of the writing.
    const write = positionWriter({ first: 0.05, step: 0.001 }, [{ position: 0, label: '5.0 cm (std)' }, { position: 3, label: '5.3 cm (std)' }]);
    expect(write?.(2)).toBe('5.2 cm (std)');
    // The value left once the bracket is gone must still be the step's: nothing learned otherwise.
    expect(positionWriter({ first: 40, step: 2 }, [{ position: 0, label: '40 u (44)' }, { position: 1, label: '41 u (47)' }])).toBeNull();
  });

  it('tidies the brackets of a label as a view does: "516 deg(19.7 )" reads "516 deg (19.7)"', () => {
    expect(positionLabels(setting(null, null, 2, [{ position: 0, text: '516 deg(19.7 )' }]), 2, []).labels).toEqual(['516 deg (19.7)', '2 of 2']);
  });
});
