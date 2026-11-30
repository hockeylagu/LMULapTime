import { describe, expect, it, vi } from 'vitest';
import { BatchedMesh, BoxGeometry, DoubleSide, Group, Mesh, type ShaderMaterial } from 'three';
import type { SceneryShading } from '../../../../../shared/types/scenes/scenery.js';
import type { LoadedBody } from '../../../../../src/api/vehicles/bodyApi.js';
import type { CarTextures } from '../../../../../src/components/replay/view3d/cars/carModels.js';
import type { CarTemplates } from '../../../../../src/components/replay/view3d/cars/carTemplates.js';
import { createCarSets, createDrawnCars } from '../../../../../src/components/replay/view3d/cars/drawnCar.js';
import { makeCar } from '../../../../../src/components/replay/view3d/cars/carObject.js';
import { setCockpitView } from '../../../../../src/components/replay/view3d/cars/carParts.js';
import { rigMaterial, rigModel } from '../../../../helpers/scenes/rigModel.js';

/** Whether each loader made shares materials; its models are the rig with a cabin part (the interior) and two glass panes. */
const loaders = vi.hoisted(() => [] as boolean[]);
vi.mock('../../../../../src/components/replay/view3d/cars/carModels.js', async () => {
  const three = await import('three'), {rigMaterial: lit, rigModel: rig} = await import('../../../../helpers/scenes/rigModel.js');
  const {makeCar: make} = await import('../../../../../src/components/replay/view3d/cars/carObject.js');
  const withParts = () => {
    const rigged = rig(), cabin = new three.Mesh(new three.BoxGeometry(1, 1, 1), lit());
    cabin.name = 'cabin'; cabin.userData.interior = true;
    // A level drawn from 30 m: the field's cars switch to it, the own car never does.
    const far = new three.Group(), farHull = new three.Mesh(new three.BoxGeometry(1, 1, 1), lit());
    far.name = 'far'; far.userData.lod = {inM: 30, outM: null}; far.add(farHull); rigged.add(far);
    const tint = Object.assign(lit(), {transparent: true, opacity: 0.4}), pane = new three.BoxGeometry(1, 1, 1);
    rigged.add(cabin, new three.Mesh(pane, tint), new three.Mesh(pane, tint));
    return rigged;
  };
  return {
    createCarModels: (_templates: unknown, _textures: unknown, _shading: unknown, {shareMaterials = false} = {}) => {
      loaders.push(shareMaterials);
      // A cabin of two dash panels under the body and a part under a node the car leaves out.
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- builds from the factory's own `three` and `lit` imports (vi.mock factories cannot reach module scope)
      const cabin = async () => {
        const parts = new three.Group(), material = lit(), geometry = new three.BoxGeometry(1, 1, 1);
        for (const name of ['dash', 'dash 2']) { const dash = new three.Mesh(geometry, material); dash.name = name; dash.userData.cabinParent = 'body'; parts.add(dash); }
        const lost = new three.Mesh(geometry, material); lost.name = 'lost'; lost.userData.cabinParent = 'other livery'; parts.add(lost);
        return parts;
      };
      return {model: async () => withParts(), car: async () => make('#38bdf8', false, withParts()), cabin, sharedMaterial: () => shareMaterials};
    },
  };
});

/** The rig model plus two body panels of one material: a batch. */
function model(): Group {
  const rig = rigModel(), geometry = new BoxGeometry(1, 1, 1), carbon = Object.assign(rigMaterial(), {shadowSide: DoubleSide});
  for (const x of [0, 1]) { const panel = new Mesh(geometry, carbon); panel.position.x = x; panel.castShadow = true; rig.add(panel); }
  return rig;
}

const batchesIn = (car: Group) => car.children.filter(child => child instanceof BatchedMesh);

describe('createDrawnCars', () => {
  it('batches a lone car into its own batches, which draw once ready and go with the car', async () => {
    const root = new Group(), set = await createDrawnCars([makeCar('#38bdf8', false, model())], () => 0), [drawn] = set.cars;
    root.add(drawn.car);
    expect(set.shared).toBeNull();
    expect(drawn.parts.own.length).toBeGreaterThan(0);
    expect(batchesIn(drawn.car)).toEqual(drawn.parts.own);
    // Its solid parts cast from the shadow-only batch.
    expect(drawn.parts.own.some(batch => batch.name === 'car shadow batch')).toBe(true);
    drawn.parts.sync(); set.ready();
    expect(drawn.parts.own.some(batch => batch.visible)).toBe(true);
    set.dispose();
    expect(root.children).toHaveLength(0);
    expect(batchesIn(drawn.car)).toHaveLength(0);
  });

  it('batches the cars of a set together, their shared batches for the caller to place', async () => {
    const shared = model(), set = await createDrawnCars([makeCar('#38bdf8', false, shared.clone()), makeCar('#38bdf8', false, shared.clone())], () => 0);
    expect(set.shared?.children.length).toBeGreaterThan(0);
    for (const drawn of set.cars) expect(batchesIn(drawn.car)).toHaveLength(0);
    set.dispose();
    expect(set.shared!.children).toHaveLength(0);
  });

  it('leaves the materials other cars draw with when dropped', async () => {
    const rig = model(), panel = rig.children.find(child => child instanceof Mesh) as Mesh<BoxGeometry, ShaderMaterial>;
    const material = panel.material, disposed: unknown[] = [];
    material.addEventListener('dispose', () => disposed.push(material));
    (await createDrawnCars([makeCar('#38bdf8', false, rig)], () => 0, {sharedMaterial: each => each === material})).dispose();
    expect(disposed).toHaveLength(0);
  });

  it('keeps a car part by part when not batched', async () => {
    const set = await createDrawnCars([makeCar('#38bdf8', true, model())], () => 0, {batched: false}), [drawn] = set.cars;
    expect(drawn.parts.own).toHaveLength(0);
    expect(batchesIn(drawn.car)).toHaveLength(0);
    expect(() => { set.ready(); set.dispose(); }).not.toThrow();
  });
});

const sets = () => createCarSets({} as CarTemplates, {} as CarTextures, {} as SceneryShading, () => 0);

const sortedBatches = (car: Group) => batchesIn(car).filter(batch => batch.sortObjects);

describe('createCarSets', () => {
  const body = {vehicleId: 'oreca'} as unknown as LoadedBody;

  it('builds every car on one path, with shared materials: glass sorted in its batch, every level and the interior parts kept', async () => {
    const set = await sets().build([body]), [drawn] = set.cars;
    expect(loaders).toEqual([true, false]);
    // The cabin seen through the windows.
    expect(drawn.car.getObjectByName('cabin')).toBeDefined();
    expect(drawn.car.getObjectByName('far')).toBeDefined();
    expect(sortedBatches(drawn.car)).toHaveLength(1);
    set.dispose();
  });

  it('adds a cabin to a built car, hidden until shown, and takes it out again to the outside view', async () => {
    const built = sets(), set = await built.build([body]), [drawn] = set.cars, before = batchesIn(drawn.car).length;
    const cabin = (await built.cabin(body, Promise.resolve(drawn)))!;
    expect(drawn.car.getObjectByName('dash')).toBeDefined();
    expect(drawn.car.getObjectByName('lost')).toBeUndefined();
    // The dash panels share a material: their batch rides in the car, in no camera's layer until shown.
    expect(cabin.parts.parts).toHaveLength(2);
    expect(cabin.parts.own.length).toBeGreaterThan(0);
    expect(batchesIn(drawn.car)).toHaveLength(before + cabin.parts.own.length);
    const seen = () => cabin.parts.own.map(batch => batch.layers.isEnabled(0) || batch.layers.isEnabled(1));
    expect(seen().every(layer => !layer)).toBe(true);
    cabin.show();
    expect(seen().every(Boolean)).toBe(true);
    setCockpitView(drawn.car, 'in');
    cabin.dispose();
    expect(drawn.car.getObjectByName('dash')).toBeUndefined();
    expect(batchesIn(drawn.car)).toHaveLength(before);
    // The car's own table shows the outside view again.
    setCockpitView(drawn.car, 'out');
    expect(drawn.parts.parts.length).toBeGreaterThan(0);
    set.dispose();
  });

  it('drops a cabin loaded for a car that has no full model', async () => {
    expect(await sets().cabin(body, Promise.resolve(null))).toBeNull();
  });

  it('keeps the ghost part by part, see-through and without shadows', async () => {
    const ghost = await sets().ghost(body);
    expect(ghost.parts.own).toHaveLength(0);
    ghost.car.traverse(object => { if (object instanceof Mesh) expect(object.castShadow || object.receiveShadow).toBe(false); });
  });
});
