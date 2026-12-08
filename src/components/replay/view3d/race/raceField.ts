import { Box3, Frustum, Group, Matrix4, Mesh, Quaternion, Sphere, Vector3, type Material, type Object3D, type OrthographicCamera, type PerspectiveCamera, type Texture } from 'three';
import { composedTextures } from '../shaders/composer.js';
import { normalizeVehicleId } from '../../../../../shared/packageContract/index.js';
import type { RaceReplayCar } from '../../../../../shared/types/replay.js';
import { RACE_LAMP, RACE_POSE_CHANNEL_COUNT, RACE_POSE_CHANNELS, type RacePoseWindow } from '../../../../../shared/domain/raceReplay/poseWindow.js';
import type { LoadedBody } from '../../../../api/vehicles/bodyApi.js';
import { isAbortError } from '../../../../api/apiClient.js';
import { MAP_COLORS } from '../../../../utils/themeColors.js';
import { disposeObjects } from '../scene/disposeObjects.js';
import type { RenderPose } from '../scene/replayPose.js';
import type { SceneShell } from '../scene/sceneShell.js';
import { makeCar } from '../cars/carObject.js';
import { buildCarParts, setCameraDistance, setCockpitView, type CarParts } from '../cars/carParts.js';
import { batchCars, sharedBatchOrigin, type CarBatchSet } from '../cars/carBatching.js';
import type { CarSets, DrawnCar, DrawnCars } from '../cars/drawnCar.js';
import { createFarCarLoader } from '../cars/farCars.js';
import { createFarGlows, FAR_GLOW_MAX, type FarGlowCar } from '../cars/farGlows.js';
import { isBraking } from '../car/lampStates.js';
import { attachWheelRigs } from '../cars/wheelGeometry.js';
import { windowPoints } from './racePosePoints.js';
import { createBlobShadows } from './blobShadows.js';
import { envelopeBounds } from './carPick.js';

/** Bodies loading their far models at once (each with all its cars), nearest the followed car first; and their full models. */
const BODY_LOADS = 2, NEAR_LOADS = 1;
/**
 * The same while the view is still (a paused replay), where a slow frame shows nothing: one body's full models at a time left the
 * view idle half of a 62-car field's 37 s to load everything paused (Spa, Le Mans, Daytona races, 2026-12-06).
 */
const STILL_BODY_LOADS = 4, STILL_NEAR_LOADS = 3;
/** Full models drawn at once: the cars nearest the camera. */
const NEAR_MAX = 6;
/**
 * A car turns near (its full model) inside this share of its body's far distance (`far.fromM`), and far again beyond it: a car
 * at the threshold does not switch back and forth.
 */
const NEAR_ENTER = 0.85;
/** A sphere holding a car about its origin (metres), for the view test. */
const CAR_RADIUS_M = 4;
/** Poses of a window a far car's road fit samples, and the largest fit taken (as the full models' wheels do). */
const FIT_SAMPLES = 32, MAX_FIT_M = 0.75;
/** How far from the camera a far car's headlights and brake lights glow (`farGlows`, the nearest `FAR_GLOW_MAX`). */
const FAR_GLOW_M = 1000;
const BRAKE = RACE_POSE_CHANNELS.indexOf('brake'), LAMPS = RACE_POSE_CHANNELS.indexOf('lamps');

/** A body's cars with their far models loaded. Their full models build per body (`buildNear`), the far models in or not. */
interface FieldBody {
  folder: string;
  cars: FieldCar[];
}

/** A car of the field: its far model always, its full model once its body's full models are built. */
interface FieldCar {
  slot: number;
  body: LoadedBody;
  of: FieldBody;
  far: {car: Group; parts: CarParts};
  /**
   * The far model's road fit, as a full model's wheels place its body (`createWheelAnimation`), so the swap between them does not
   * jump: its body moves by `y` so that its bottom (`footprint.min.y`) lies on the road under its poses in `window`.
   */
  fit: {envelope: Object3D; y: number; window: RacePoseWindow | null};
  /**
   * The far model's bounds in its frame: its contact shadow's footprint (`blobShadows`). Its bottom is the full model's tyre contact
   * (hubs less radius, at rest) once its body's full models are built; until then the far model's lowest point, which can be a body
   * part a little below the tyres.
   */
  footprint: Box3;
  near: DrawnCar | null;
  tier: 'far' | 'near';
  /** The camera's distance to it at the last drawn frame, metres (its LOD distance, `beforeDraw`); Infinity without a pose. */
  metres: number;
  /**
   * Its pose at the last drawn time (null while off the track or followed): `placed`, its own, copied from the scene's; and the
   * window and index its samples are in.
   */
  pose: RenderPose | null;
  placed: RenderPose;
  orientation: Quaternion;
  window: RacePoseWindow | null;
  carIndex: number;
  /** Its far model's body frame (`FarGlowCar.frame`), while its lamps glow. */
  glowFrame: Matrix4;
}

export interface RaceField {
  /** Whether the slot draws as a model (its far model is loaded): its stand-in hides. */
  has(slot: number): boolean;
  /** The car's pose at the drawn time, or null off the track or while followed (the followed car draws its own model). */
  pose(slot: number, pose: RenderPose | null, window: RacePoseWindow, carIndex: number): void;
  /** Starts the next bodies to load: those of the cars given (on the track, without a model), nearest first. */
  load(distances: ReadonlyArray<{slot: number; metres: number}>): void;
  /**
   * The car's full model, its body's full models built first when they are not, ahead of every other load (its body's far models
   * and the other bodies' start once they are): null for a car without a model or whose body's full models fail.
   */
  near(slot: number): Promise<DrawnCar | null>;
  /** The followed car draws the car's full model from now on (`near`), until `reclaim`: the field draws it again, outside view. */
  lend(slot: number): void;
  reclaim(slot: number): void;
  /** Places the cars in view for the frame: the nearest few with their full model, wheels and lamps, the others with their far model. */
  beforeDraw(camera: PerspectiveCamera | OrthographicCamera): void;
  /**
   * The car's body bounds in its frame (metres, its far model's), its bottom where it meets the road; null without a model. The
   * field's own box, to read only.
   */
  bounds(slot: number): Box3 | null;
  /** The body envelope of the car's model drawn (its full model's while near, else its far model's road fit); null without a model. */
  envelope(slot: number): Object3D | null;
  /** Where the cars the last `beforeDraw` drew are (world), far models included: each casts the sun's shadow. */
  casters(): readonly Vector3[];
  refreshHeights(): void;
  dispose(): void;
}

/** The tyres' contact height in a full model's frame (hubs less radius, at rest); null for a body without wheel rigs. */
const tyreContact = (car: Group): number | null => {
  const envelope = car.getObjectByName('body-envelope') as Group | undefined;
  if (!envelope?.getObjectByName('wheel_fl')) return null;
  const rigs = attachWheelRigs(envelope);
  return envelope.position.y + rigs.reduce((sum, rig) => sum + rig.hub.y - rig.radiusM, 0) / rigs.length;
};
const hide = (shape: {car: Group; parts: CarParts} | null) => { if (shape?.car.visible) { shape.car.visible = false; shape.parts.hide(); } };

/**
 * The race's other cars, by distance from the camera: near (the nearest `NEAR_MAX` inside their body's far distance) as full
 * models with wheels, lamps and their contact shadows; far as the body's far model, still, its contact shadow drawn with the others
 * (`blobShadows`); both cast and take the sun's shadow, so a car turning near or far keeps it; out of view hidden. The cars of a body share their batches in each tier. Every car of a body loads its far
 * model at once, and its full model with the others of the body the first time one of them turns near; both stay. The nearest far cars' headlights and brake lights glow (`farGlows`).
 * `sets` builds the full models, `root` is the cars' parent; `changed` asks for a redraw. `farModel` sees each car's far model as it
 * is built, before its batching releases the parsed vertices (the stand-ins take their shape from it).
 */
export function createRaceField(
  shell: SceneShell, sets: CarSets, root: Group, cars: readonly RaceReplayCar[],
  bodyOf: (slot: number) => Promise<LoadedBody | null>, changed: () => void, farModel: (slot: number, car: Group) => void = () => {},
): RaceField {
  const {origin} = shell;
  const handlingOf = new Map(cars.map(car => [car.slot, car.handling]));
  /** The field by slot: null while its body loads, 'none' for a car that cannot load (its stand-in stays). */
  const field = new Map<number, FieldCar | null | 'none'>();
  const farSets: CarBatchSet[] = [], nearSets: DrawnCars[] = [], bodies = new Set<string>(), fieldBodies: FieldBody[] = [];
  /** Loads under way; and the followed car's full model builds under way, during which no other load starts (`near`). */
  let bodyLoads = 0, nearLoads = 0, followedLoads = 0, disposed = false;
  /** Each body's full models by folder once asked for (whether they built), its cars' full models by slot, and its tyre contact. */
  const nearBuilds = new Map<string, Promise<boolean>>(), nearBySlot = new Map<number, DrawnCar>(), contactOf = new Map<string, number>();
  /** The bodies whose parse is held (`CarTemplates.hold`): from their full models' build while any of their cars is near. */
  const held = new Map<string, LoadedBody>();
  /** Each full model's body envelope, found once. */
  const envelopes = new WeakMap<Object3D, Object3D | null>();
  const bodyEnvelope = (car: Object3D) => {
    let envelope = envelopes.get(car);
    if (envelope === undefined) { envelope = car.getObjectByName('body-envelope') ?? null; envelopes.set(car, envelope); }
    return envelope;
  };
  /** The cars whose full model the followed car draws (`lend`): the field leaves them alone. */
  const lent = new Set<number>();
  const view = new Frustum(), viewMatrix = new Matrix4(), bounds = new Sphere(), centre = new Vector3();
  const glows = createFarGlows(root, shell.carTextures, object => shell.warm(object), changed), glowing: FarGlowCar[] = [];
  const blobs = createBlobShadows(root, cars.length, object => shell.warm(object));
  /** A far car's lamps at its pose: braking by `isBraking`, headlights from the lamp flags (the full models' lamps read the same). */
  const glowOf = (car: FieldCar): FarGlowCar => {
    const window = car.window!, base = (car.carIndex * window.count + car.pose!.index) * RACE_POSE_CHANNEL_COUNT;
    car.far.car.updateMatrix(); car.fit.envelope.updateMatrix();
    return {
      body: car.body, frame: car.glowFrame.multiplyMatrices(car.far.car.matrix, car.fit.envelope.matrix),
      braking: isBraking(window.data[base + BRAKE]), headlights: (window.data[base + LAMPS] & RACE_LAMP.headlights) !== 0,
    };
  };
  /** The median, over the car's poses in its window, of how far its far model's lowest point is above the road under it. */
  const fitFar = (car: FieldCar) => {
    const {window, carIndex, fit} = car, data = window!.data, offsets: number[] = [];
    fit.window = window;
    const step = Math.max(1, Math.floor(window!.count / FIT_SAMPLES));
    for (let sample = 0; sample < window!.count; sample += step) {
      const base = (carIndex * window!.count + sample) * RACE_POSE_CHANNEL_COUNT, x = data[base], y = data[base + 1], z = data[base + 2];
      if (!Number.isFinite(x)) continue;
      const ground = shell.surfaceHeight({x, y, z});
      if (ground === null) continue;
      const offset = ground - (y + car.footprint.min.y);
      if (Math.abs(offset) <= MAX_FIT_M) offsets.push(offset);
    }
    // Without road under the poses yet, the fit stays: the road streaming in fits it again (`refreshHeights`).
    if (!offsets.length) return;
    offsets.sort((a, b) => a - b);
    fit.y = offsets[Math.floor(offsets.length / 2)];
    fit.envelope.position.y = fit.y;
  };
  /** The scene's corner note counts the cars asked for and those settled (a model, or a stand-in for good), while any load. */
  let reported = '';
  const reportLoads = () => {
    let loaded = 0;
    for (const car of field.values()) if (car !== null) loaded++;
    const key = `${loaded}/${field.size}`;
    if (key === reported) return;
    reported = key;
    shell.report({carModels: {loaded, total: field.size}});
  };
  /** The cars of the race `body` draws: its far and full models are built for them all. */
  const carsOf = (body: LoadedBody) => {
    const served = new Set(body.resource.vehicleIds.map(normalizeVehicleId));
    return cars.filter(car => car.vehicleId && served.has(normalizeVehicleId(car.vehicleId))).map(car => car.slot);
  };
  const loadBody = async (slot: number) => {
    let slots = [slot];
    // Far cars built but not yet in the field: a load that fails or outlives the field frees them.
    /** The body this load claimed (`bodies`), and whether the race view cut it off. */
    let unplaced: Group[] = [], loading: string | null = null, aborted = false;
    bodyLoads++;
    try {
      const body = await bodyOf(slot);
      if (!body || disposed) return;
      // A body already loading covers this car: that load settles it.
      if (bodies.has(body.resource.folder)) { slots = []; return; }
      const folder = body.resource.folder;
      bodies.add(folder); loading = folder;
      slots = carsOf(body);
      for (const each of slots) if (!field.get(each)) field.set(each, null);
      // The body's far file is parsed for this load alone: once its cars are batched, nothing holds the parsed vertices.
      const farLoader = createFarCarLoader(shell.carTextures);
      const built = await Promise.all(slots.map(async each => {
        const livery = await bodyOf(each);
        return livery ? {livery, car: makeCar(MAP_COLORS.carBody, false, await farLoader.model(livery))} : null;
      }));
      built.forEach((entry, index) => { if (entry) farModel(slots[index], entry.car); });
      glows.lamps(body, await farLoader.lamps(body));
      const present = built.filter(entry => entry !== null);
      unplaced = present.map(({car}) => car);
      const boxes = present.map(({car}) => envelopeBounds(car)), tables = present.map(({car}) => buildCarParts(car));
      const batches = await batchCars(tables);
      farSets.push(batches);
      await Promise.all([shell.warm(batches.shared), ...present.map(({car}) => shell.warm(car))]);
      if (disposed) return;
      root.add(batches.shared); batches.ready();
      const of: FieldBody = {folder, cars: []};
      fieldBodies.push(of);
      built.forEach((entry, index) => {
        if (!entry) { field.set(slots[index], 'none'); return; }
        entry.car.visible = false; root.add(entry.car);
        // A body whose full models came first (the followed car's) fits its far models by their wheels at once.
        const each = slots[index], footprint = boxes[present.indexOf(entry)];
        footprint.min.y = contactOf.get(folder) ?? footprint.min.y;
        const car: FieldCar = {
          slot: each, body: entry.livery, of, far: {car: entry.car, parts: tables[present.indexOf(entry)]}, near: nearBySlot.get(each) ?? null,
          fit: {envelope: entry.car.getObjectByName('body-envelope')!, y: 0, window: null}, footprint,
          tier: lent.has(each) ? 'near' : 'far', metres: Infinity, pose: null, placed: {x: 0, y: 0, z: 0, index: 0, fraction: 0}, orientation: new Quaternion(),
          window: null, carIndex: 0, glowFrame: new Matrix4(),
        };
        of.cars.push(car); field.set(each, car);
      });
      unplaced = [];
      changed();
    } catch (error) {
      // The cars that cannot load stay stand-ins (below); a load the race view cut off as it left loads again for the next one.
      aborted = isAbortError(error);
    } finally {
      for (const car of unplaced) { car.removeFromParent(); disposeObjects(car); }
      bodyLoads--;
      if (aborted && loading !== null) bodies.delete(loading);
      for (const each of slots) if (field.get(each) === null) { if (aborted) field.delete(each); else field.set(each, 'none'); }
      if (!disposed) reportLoads();
    }
  };
  /**
   * Tells the scene where each texture of a body's full models is (`CarTextures.place`): at the nearest of the cars drawing it, the
   * car the cameras follow at the camera. A car without a pose, or not yet in the field, is nowhere.
   */
  const placeTextures = (set: DrawnCars, slots: readonly number[]) => {
    const users = new Map<Texture, Set<number>>();
    set.cars.forEach((near, index) => near.car.traverse(object => {
      if (!(object instanceof Mesh)) return;
      for (const material of [object.material as Material | Material[]].flat()) {
        for (const texture of composedTextures(material) ?? []) users.set(texture, (users.get(texture) ?? new Set()).add(slots[index]));
      }
    }));
    for (const [texture, drawing] of users) shell.carTextures.place(texture, () => {
      let nearest = Infinity;
      for (const slot of drawing) {
        const car = field.get(slot);
        nearest = Math.min(nearest, lent.has(slot) ? 0 : car && car !== 'none' ? car.metres : Infinity);
      }
      return nearest;
    });
  };
  /**
   * Builds the full models of every car of the body at once, once, from one parse of the body, their parts sharing batches as their
   * far models do (one copy of each geometry; only the livery's own materials split them). A car turning near then only shows its
   * instances: going back and forth through the grid loads nothing. They do not wait for the body's far models: the followed car's
   * come first. Until built, and for a body that fails, its cars stay far.
   */
  const buildNear = (body: LoadedBody): Promise<boolean> => {
    let building = nearBuilds.get(body.resource.folder);
    if (!building) { building = buildNearOf(body); nearBuilds.set(body.resource.folder, building); }
    return building;
  };
  const buildNearOf = async (body: LoadedBody): Promise<boolean> => {
    const folder = body.resource.folder, slots = carsOf(body);
    nearLoads++;
    let set: DrawnCars | null = null;
    // The body's parse stays while its cars are near: following one of them builds its cabin from it instead of parsing the file again.
    shell.carTemplates.hold(body); held.set(folder, body);
    try {
      const liveries = await Promise.all(slots.map(bodyOf));
      if (liveries.some(livery => !livery)) throw Error(`A car of ${folder} has no body`);
      set = await sets.build(liveries as LoadedBody[]);
      // Every car of the body has the same wheels: the far models fit to the road by them from now on.
      const contact = tyreContact(set.cars[0].car);
      if (contact !== null) contactOf.set(folder, contact);
      const shared = set.shared;
      for (const object of [...(shared ? [shared] : []), ...set.cars.map(car => car.car)]) shell.shareReflection(object);
      await Promise.all([...(shared ? [shell.warm(shared)] : []), ...set.cars.map(car => shell.warm(car.car))]);
      if (disposed) { set.dispose(); return false; }
      nearSets.push(set);
      if (shared) root.add(shared);
      set.ready();
    } catch (error) {
      set?.dispose();
      // Cut off by the race view leaving: the next one builds them again.
      if (isAbortError(error)) { nearBuilds.delete(folder); return false; }
      // The cars stay far, for the rest of the race: said in the console, or a package error only shows as far models up close.
      console.warn(`[raceField] The full models of ${folder} failed; its cars stay far:`, error);
      return false;
    } finally { nearLoads--; }
    // Once built: what the cars do with their models from here on is not the build's failure.
    set.cars.forEach((near, index) => { near.car.visible = false; root.add(near.car); nearBySlot.set(slots[index], near); });
    placeTextures(set, slots);
    const contact = contactOf.get(folder);
    for (const car of field.values()) {
      if (!car || car === 'none' || car.of.folder !== folder) continue;
      car.near = nearBySlot.get(car.slot) ?? null;
      if (contact !== undefined) { car.footprint.min.y = contact; car.fit.window = null; }
    }
    changed();
    return true;
  };
  /** The cars in view this frame, nearest first. */
  const inView: Array<{car: FieldCar; metres: number}> = [];
  /** The cars drawn this frame, and their places (`casters`), reused. */
  const casting: Object3D[] = [], castingAt: Vector3[] = [];
  /** Where the shared batches and far glows draw from this frame (`sharedBatchOrigin`). */
  const drawOrigin = new Vector3();
  return {
    has: slot => typeof field.get(slot) === 'object' && field.get(slot) !== null,
    bounds(slot) {
      const car = field.get(slot);
      return !car || car === 'none' ? null : car.footprint;
    },
    envelope(slot) {
      const car = field.get(slot);
      if (!car || car === 'none') return null;
      return car.tier === 'near' && car.near ? bodyEnvelope(car.near.car) : car.fit.envelope;
    },
    pose(slot, pose, window, carIndex) {
      const car = field.get(slot);
      if (!car || car === 'none') return;
      if (pose) {
        const own = car.placed;
        own.x = pose.x; own.y = pose.y; own.z = pose.z; own.yaw = pose.yaw; own.index = pose.index; own.fraction = pose.fraction;
        own.orientation = pose.orientation ? car.orientation.copy(pose.orientation) : undefined;
      }
      car.pose = pose && car.placed;
      car.window = window; car.carIndex = carIndex;
    },
    load(distances) {
      const limit = shell.still() ? STILL_BODY_LOADS : BODY_LOADS;
      if (bodyLoads >= limit || followedLoads > 0) return;
      const waiting = distances.filter(car => !field.has(car.slot)).sort((a, b) => a.metres - b.metres);
      for (const {slot} of waiting.slice(0, limit - bodyLoads)) { field.set(slot, null); void loadBody(slot); }
      reportLoads();
    },
    async near(slot) {
      let body: LoadedBody | null;
      followedLoads++;
      try {
        body = await bodyOf(slot);
        if (body && !disposed) await buildNear(body);
      } finally { followedLoads--; }
      if (!body || disposed) return null;
      // Its body's far models next (the field draws the car with them when its full models fail), then the rest of the field.
      if (!field.has(slot)) { field.set(slot, null); void loadBody(slot); reportLoads(); }
      return nearBySlot.get(slot) ?? null;
    },
    lend(slot) {
      const near = nearBySlot.get(slot), car = field.get(slot);
      if (!near) return;
      lent.add(slot);
      if (car && car !== 'none') { hide(car.far); car.tier = 'near'; }
      // The followed car draws its full level whatever the camera's distance.
      setCameraDistance(near.car, 0);
    },
    reclaim(slot) {
      const near = nearBySlot.get(slot);
      if (!lent.delete(slot) || !near) return;
      setCockpitView(near.car, 'out'); hide(near);
      changed();
    },
    beforeDraw(camera) {
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      sharedBatchOrigin(root.worldToLocal(camera.getWorldPosition(drawOrigin)));
      for (const set of farSets) set.shared.position.copy(drawOrigin);
      for (const set of nearSets) set.shared?.position.copy(drawOrigin);
      inView.length = 0;
      for (const car of field.values()) {
        if (!car || car === 'none' || lent.has(car.slot)) continue;
        const pose = car.pose;
        // A car out of view costs nothing more this frame (its shadow included): most of the field is behind the camera or far
        // round the lap. The world group mirrors native z: the car's centre goes through the root's world matrix.
        if (pose) centre.set(pose.x - origin.x, pose.y - origin.y, pose.z - origin.z).applyMatrix4(root.matrixWorld);
        // The LOD distance: the view's multiplier keeps detail further out (`CameraRig.lodMultiplier`). Kept for every car, in view or
        // not: its textures sharpen by it (`placeTextures`).
        car.metres = pose ? camera.position.distanceTo(centre) / shell.rig.lodMultiplier : Infinity;
        if (!pose || !view.intersectsSphere(bounds.set(centre, CAR_RADIUS_M))) { hide(car.far); hide(car.near); car.tier = 'far'; continue; }
        inView.push({car, metres: car.metres});
      }
      inView.sort((a, b) => a.metres - b.metres);
      let near = 0;
      glowing.length = 0; casting.length = 0;
      blobs.begin();
      for (const {car, metres} of inView) {
        const reach = car.body.resource.far.fromM * (car.tier === 'near' ? 1 : NEAR_ENTER);
        car.tier = near < NEAR_MAX && metres < reach ? 'near' : 'far';
        if (car.tier === 'near') {
          near++;
          if (!nearBuilds.has(car.of.folder) && nearLoads < NEAR_LOADS && followedLoads === 0) void buildNear(car.body);
        }
        const shown = car.tier === 'near' && car.near ? car.near : car.far, other = shown === car.far ? car.near : car.far;
        hide(other);
        shown.car.visible = true;
        const motion = shown === car.near ? car.near.motion : null, window = car.window!, carIndex = car.carIndex, slot = window.slots[carIndex];
        motion?.setTrack(window, () => ({points: windowPoints(window, carIndex), handlingCalibration: handlingOf.get(slot)}));
        if (shown === car.far && car.fit.window !== window) fitFar(car);
        shell.placeCar(shown.car, car.pose!, motion);
        casting.push(shown.car);
        setCameraDistance(shown.car, metres);
        shown.parts.sync();
        if (shown === car.far && metres < FAR_GLOW_M && glowing.length < FAR_GLOW_MAX) glowing.push(glowOf(car));
        // The road under a far model: its lowest point, fitted to the road by the envelope's offset.
        if (shown === car.far) { shown.car.updateMatrix(); blobs.place(shown.car.matrix, car.footprint.min.y + car.fit.y, car.footprint); }
      }
      blobs.end();
      // While the view is still (a paused replay), the next bodies' full models build ahead of need: built as a car comes near, they
      // held the first seconds of play at 20-50 ms frames (Road Atlanta race, 2026-12-06). `STILL_NEAR_LOADS` at a time, in the
      // field's order.
      if (shell.still() && followedLoads === 0) {
        const waiting = fieldBodies.filter(each => each.cars.length && !nearBuilds.has(each.folder));
        for (const next of waiting.slice(0, Math.max(0, STILL_NEAR_LOADS - nearLoads))) void buildNear(next.cars[0].body);
      }
      glows.draw(glowing, drawOrigin);
      for (const [folder, body] of held) {
        // A body not yet in the field is the followed car's, whose full models came first: its parse stays.
        const of = fieldBodies.find(each => each.folder === folder);
        if (of && !of.cars.some(car => car.tier === 'near')) { shell.carTemplates.release(body); held.delete(folder); }
      }
    },
    casters: () => casting.map((car, i) => car.getWorldPosition(castingAt[i] ??= new Vector3())),
    refreshHeights() {
      for (const car of field.values()) if (car && car !== 'none') { car.near?.motion.refreshHeights(); car.fit.window = null; }
    },
    dispose() {
      disposed = true;
      glows.dispose(); blobs.dispose();
      for (const set of [...farSets, ...nearSets]) set.dispose();
      for (const car of field.values()) {
        if (!car || car === 'none') continue;
        car.far.car.removeFromParent(); disposeObjects(car.far.car);
      }
    },
  };
}
