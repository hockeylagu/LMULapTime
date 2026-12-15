import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { probeInfluences, probeWeights, volumeDistance } from '../../../../src/components/replay/view3d/irradianceProbes.js';
import type { SceneryIrradianceProbe } from '../../../../shared/packageContract/index.js';

/** A closed box volume from `min` to `max` (LMU local metres), as the package lists a probe's influence volume. */
function box(name: string, [x0, y0, z0]: number[], [x1, y1, z1]: number[]): SceneryIrradianceProbe['volumes'][number] {
  const positions = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
  const triangles = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
  return {name, positions, triangles};
}
const probe = (name: string, rangeM: number, volumes: SceneryIrradianceProbe['volumes']): SceneryIrradianceProbe => ({name, position: [0, 1, 0], rangeM, volumes});
const origin = new Vector3();
/** A point in LMU local metres as the scene has it (z mirrored). */
const at = (x: number, y: number, z: number) => new Vector3(x, y, -z);

it('measures from the volume surface: 0 inside, the nearest face outside', () => {
  const [inner] = probeInfluences([probe('A', 100, [box('V', [0, 0, 0], [10, 10, 10])])], origin);
  expect(volumeDistance(inner.triangles, at(5, 5, 5))).toBe(0);
  expect(volumeDistance(inner.triangles, at(15, 5, 5))).toBeCloseTo(5, 9);
  expect(volumeDistance(inner.triangles, at(13, 14, 5))).toBeCloseTo(5, 9); // Off an edge: to the edge, not a face's plane.
});

it("weighs local probes by the game's rule: 1 - d / range from the volume, the global probe taking what they leave", () => {
  const influences = probeInfluences([
    probe('A', 100, [box('VA', [0, 0, 0], [10, 10, 10])]),
    probe('B', 50, [box('VB', [100, 0, 0], [110, 10, 10])]),
    probe('none', 100, []), // A probe the scene names without a volume never weighs: left out.
    probe('zero range', 0, [box('VZ', [0, 0, 0], [10, 10, 10])]),
  ], origin);
  expect(influences).toHaveLength(2);
  expect(probeWeights(influences, at(5, 5, 5))).toEqual({local: [1, 0], global: 0});
  // 40 m from A (0.6) and 50 m from B (0): A 0.6, the global 0.4.
  const between = probeWeights(influences, at(50, 5, 5));
  expect(between.local[0]).toBeCloseTo(0.6, 9); expect(between.local[1]).toBeCloseTo(0, 9); expect(between.global).toBeCloseTo(0.4, 9);
  expect(probeWeights(influences, at(500, 5, 5))).toEqual({local: [0, 0], global: 1});
});

it('keeps the three heaviest and renormalises them when they reach 1', () => {
  // Four probes whose volumes all hold the point: the three heaviest (all 1) share it, the fourth gets nothing.
  const influences = probeInfluences(['A', 'B', 'C', 'D'].map(name => probe(name, 100, [box(name, [0, 0, 0], [10, 10, 10])])), origin);
  const {local, global} = probeWeights(influences, at(5, 5, 5));
  expect(local.filter(weight => weight > 0)).toHaveLength(3);
  for (const weight of local.filter(w => w > 0)) expect(weight).toBeCloseTo(1 / 3, 9);
  expect(global).toBe(0);
});

it('places a probe and its volume in scene space (z mirrored about the origin)', () => {
  const [influence] = probeInfluences([{...probe('A', 100, [box('V', [0, 0, 0], [10, 10, 10])]), position: [3, 2, 7]}], new Vector3(1, 1, 1));
  expect(influence.at.toArray()).toEqual([2, 1, -6]);
});
