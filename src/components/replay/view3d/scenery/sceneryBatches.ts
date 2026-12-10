import { Box3, BufferGeometry, Frustum, Matrix4, Mesh, Object3D, Vector3, type BatchedMesh, type Camera, type Material } from 'three';
import type { SceneryMaterialTotals } from '../../../../../shared/packageContract/index.js';
import { BATCH_VERTEX_TEXTURES } from './materials/shaderParts.js';
import { sceneVisibility } from '../night/nightSwitch.js';
import { addHiddenInstance, computeBatchBounds, createBatch, createShownCounts, layoutOf, releaseBatchOnUpload } from '../batching/batchedParts.js';
import { REALROAD_POINT_ATTRIBUTE, SURFACE_WATER_ATTRIBUTE } from './realRoad.js';

/** The attributes a batch keeps on the processor: the road's water and the point ids it is gathered by (realRoad.ts `setWater`). */
const ROAD_WATER_ATTRIBUTES = [REALROAD_POINT_ATTRIBUTE, SURFACE_WATER_ATTRIBUTE];

export interface SceneryBatches {
  /**
   * Moves `root`'s batchable meshes into their batches, hidden until the chunk joins the scene. Returns the batches this chunk
   * put parts in: the ones it created have programs to compile, and all have buffers to upload (an existing batch the chunk's
   * parts; uploaded at its next draw, they would all go in the frame the chunk joins).
   */
  add(root: Object3D): BatchedMesh[];
  /** Shows each chunk's instances while its root is in the scene and visible. */
  sync(): void;
  /**
   * Draws each instance only within its node's distance range from `eye` (world space): the package's `lmuLod` {inM, outM},
   * measured to the nearest point of the instance's box. Checked again once the eye has moved `CULL_STEP_M`; a batch with no
   * instance in range leaves the scene, so it costs no draw. A null eye draws every instance: the zoomed trackside views, whose
   * distance scale follows the zoom, and the free views. `lodMultiplier` scales every range (the view's, `CameraRig.lodMultiplier`).
   */
  cull(eye: Vector3 | null, lodMultiplier?: number): void;
  /** The batches of parts the car's reflection does not draw (`reflects`): it hides them while its faces render. */
  notReflected(): readonly BatchedMesh[];
  /**
   * Leaves out, while the car's reflection faces draw from `eye` (world space), every drawn instance whose box lies wholly beyond
   * the faces' reach (their far plane `clipM`, √3 times that at a face's corners): no face sees it, yet a batch draws all its shown instances in every face (2.1 M triangles a face in a
   * Daytona race, 2026-12-10). A null eye puts them back, before the next pass draws.
   */
  reflectAround(eye: Vector3 | null, clipM: number): void;
  /** Clips the instances in reach of the probe against the current face. `reflectAround(null, ...)` restores them. */
  reflectFace(camera: Camera): void;
  dispose(): void;
}

/** Whether the car's reflection draws a scenery part: the package's node flag (`extras.lmuReflect`, on the mesh or its group). */
export const reflects = (object: Object3D): boolean => (object.userData.lmuReflect ?? object.parent?.userData.lmuReflect) === true;

/** An instance and its node's distance range (squared, metres), against its box in the batch's space. */
interface Ranged {
  batch: Batch; instance: number; box: Box3; reflectionBox: Box3; inSq: number; outSq: number;
  inRange: boolean; drawn: boolean; inFace: boolean;
}
interface Placed { batch: BatchedMesh; instances: Ranged[] }
interface Batch { mesh: BatchedMesh; layout: string; inProbe: boolean; faceDraws: number }
interface Used { primitives: number; draws: number }

/** Stands in for a batched mesh's own geometry: its data lives in the batch. */
const MOVED = new BufferGeometry();

/** The eye moves this far before the distance ranges are checked again. */
export const CULL_STEP_M = 10;

/**
 * The node's distance range (`extras.lmuLod`, on the mesh or, for a node of several primitives, on its group): drawn from inM to
 * outM metres, to any distance when outM is null. A node without one draws at every distance.
 */
function rangeOf(mesh: Mesh): {inSq: number; outSq: number} {
  const lod: unknown = mesh.userData.lmuLod ?? mesh.parent?.userData.lmuLod;
  if (!lod || typeof lod !== 'object') return {inSq: 0, outSq: Infinity};
  const {inM, outM} = lod as {inM?: unknown; outM?: unknown};
  return {inSq: typeof inM === 'number' ? inM * inM : 0, outSq: typeof outM === 'number' ? outM * outM : Infinity};
}

/**
 * Whether a mesh can draw from a batch. Only configured surfaces share one material across chunks (a mesh without a surface
 * description keeps its chunk's own glTF material). A camera-facing card batches with its shadow material (`customDepthMaterial`,
 * which its batch takes), and a mesh with a per-draw hook must keep its own draw. A see-through surface (fences, glass, decals) batches too, its batch sorting its instances back to
 * front in each pass. A program whose samplers plus the batch's vertex textures pass `maxTextures` (three's limit on texture units
 * across both stages) keeps its mesh's own draw, and so does a node the night switch shows and hides (night/nightSwitch.ts).
 */
function batchable(mesh: Mesh, maxTextures: number): mesh is Mesh<BufferGeometry, Material> {
  if (!mesh.visible || sceneVisibility(mesh) || Array.isArray(mesh.material) || mesh.material.userData.surfaceConfigured !== true) return false;
  const units: unknown = mesh.material.userData.surfaceTextureUnits;
  if (typeof units !== 'number') throw Error(`Configured scenery material without its texture unit count (${mesh.name})`);
  return units + BATCH_VERTEX_TEXTURES <= maxTextures && mesh.onBeforeRender === Object3D.prototype.onBeforeRender;
}

/**
 * How far a camera-facing card's corners reach from its rest plane as it turns (its widest `_lmu_corner`), metres; 0 for a mesh that
 * is no card. Its batch's culling bounds grow by it, as the card's own bounds did (configureSurfaceMaterial.ts).
 */
function cardReach(geometry: BufferGeometry): number {
  const corners = geometry.getAttribute('_lmu_corner');
  let reach = 0;
  if (corners) for (let i = 0; i < corners.count; i++) reach = Math.max(reach, Math.abs(corners.getX(i)));
  return reach;
}

/**
 * Draws each scenery material once across the chunks, as one multi-draw per material and shadow flags, in place of a draw per
 * chunk: a draw costs the main thread about the same whatever its size, and a venue has about one primitive per material per
 * chunk. The package names each material by its content (`lmuMaterial`, kept on the mesh by the chunk loader) and gives its totals
 * over the layout, so a batch is sized once and its buffers never grow; a material split by shadow flags reserves its totals in each part.
 * A chunk's instances stay in their batches until the scene goes (chunks never unload): a hidden chunk only hides them.
 * `maxTextures` is the renderer's `capabilities.maxTextures`. Main and shadow passes skip per-instance frustum tests. Distance ranges
 * are checked once per step of the eye (`cull`). The car probe clips reflected instances to each cube face and restores visibility
 * after the last face in the update. A material is split by reflection membership (`reflects`) and shadow flags.
 */
export function createSceneryBatches(parent: Object3D, materials: readonly SceneryMaterialTotals[], maxTextures: number): SceneryBatches {
  const totals = new Map(materials.map(row => [row.key, row]));
  const batches = new Map<string, Batch>(), byKey = new Map<string, Batch[]>(), used = new Map<string, Used>();
  const chunks = new Map<Object3D, {placed: Placed[]; shown: boolean}>();
  const hiddenInReflection: BatchedMesh[] = [];
  /** A card batch's widest card reach (`cardReach`), world metres. */
  const reaches = new Map<BatchedMesh, number>();
  const batchFor = (key: string, mesh: Mesh<BufferGeometry, Material>, layout: string): Batch => {
    const reflected = reflects(mesh), id = `${key}|${mesh.castShadow}|${mesh.receiveShadow}|${reflected}`, existing = batches.get(id);
    if (existing) {
      if (existing.mesh.material !== mesh.material || existing.mesh.customDepthMaterial !== mesh.customDepthMaterial) throw Error(`Scenery material ${key} draws with two materials (${mesh.name})`);
      if (existing.layout !== layout) throw Error(`Scenery material ${key} has primitives with different attributes (${mesh.name})`);
      return existing;
    }
    const total = totals.get(key);
    if (!total) throw Error(`Scenery material ${key} is not in the layout (${mesh.name})`);
    const made = createBatch({...total, material: mesh.material, name: `batch ${id}`, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow});
    made.sortObjects = mesh.material.transparent;
    made.customDepthMaterial = mesh.customDepthMaterial;
    // Outside the scene until a chunk that draws from it is shown, like a chunk's root: three sets a drawn object's program even
    // with no instance to draw, so a batch in the scene before its chunk's warm-up would link its program on the main thread.
    const batch = {mesh: made, layout, inProbe: false, faceDraws: 0};
    batches.set(id, batch);
    if (!reflected) hiddenInReflection.push(made);
    byKey.set(key, [...byKey.get(key) ?? [], batch]);
    return batch;
  };
  /** A batch is in the scene while it draws any instance: one of a shown chunk, within its distance range. */
  const counts = createShownCounts((mesh, visible) => { if (!visible) mesh.removeFromParent(); else if (!mesh.parent) parent.add(mesh); });
  const draw = (mesh: BatchedMesh, ranged: Ranged, drawn: boolean) => {
    if (ranged.drawn === drawn) return;
    ranged.drawn = drawn;
    mesh.setVisibleAt(ranged.instance, drawn);
    counts.change(mesh, drawn ? 1 : -1);
  };
  /** Shows or hides a chunk's instances (those in range). */
  const show = (placed: readonly Placed[], shown: boolean) => {
    for (const {batch: mesh, instances} of placed) for (const ranged of instances) draw(mesh, ranged, shown && ranged.inRange);
  };
  const local = new Vector3(), reflectEye = new Vector3(), faceMatrix = new Matrix4(), frustum = new Frustum();
  /** The instances `reflectAround` left out, to put back. */
  const leftOut: Ranged[] = [];
  /** The reflected instances that can reach at least one face at the current eye. */
  const faceCandidates: Ranged[] = [];
  const probeBatches: Batch[] = [];
  /** Where the ranges were last checked (batch space); null while every instance draws. */
  let culledAt: Vector3 | null = null, lodSq = 1;
  /** Sets an instance's range flag against the eye (batch space), or in range with none; a new chunk's instances are set before it is shown. */
  const place = (ranged: Ranged, eye: Vector3 | null) => {
    const distanceSq = eye ? ranged.box.distanceToPoint(eye) ** 2 / lodSq : 0;
    ranged.inRange = !eye || (distanceSq >= ranged.inSq && distanceSq < ranged.outSq);
  };
  const placeAll = (eye: Vector3 | null) => {
    for (const chunk of chunks.values()) {
      for (const {batch: mesh, instances} of chunk.placed) {
        for (const ranged of instances) {
          place(ranged, eye);
          if (chunk.shown) draw(mesh, ranged, ranged.inRange);
        }
      }
    }
  };
  return {
    add(root) {
      if (chunks.has(root)) throw Error('Scenery chunk batched twice');
      root.updateWorldMatrix(true, true);
      const byBatch = new Map<BatchedMesh, Placed>(), moved: Mesh[] = [], keys = new Set<string>();
      // A geometry several nodes use is stored once in its batch.
      const stored = new Map<BufferGeometry, number>(), switchedGeometry = new Set<BufferGeometry>();
      root.traverse(object => {
        if (!(object instanceof Mesh)) return;
        const mesh = object as Mesh;
        const ownKey: unknown = mesh.userData.lmuMaterial;
        // A switched part keeps its own draw but counts toward its material's totals: the batches free their arrays once every part arrived.
        if (sceneVisibility(mesh) && typeof ownKey === 'string' && totals.has(ownKey)) {
          const count = used.get(ownKey) ?? {primitives: 0, draws: 0};
          used.set(ownKey, count); keys.add(ownKey);
          if (!switchedGeometry.has(mesh.geometry)) { switchedGeometry.add(mesh.geometry); count.primitives++; }
          count.draws++;
          return;
        }
        if (!batchable(mesh, maxTextures)) return;
        const key: unknown = mesh.userData.lmuMaterial;
        if (typeof key !== 'string') throw Error(`Scenery material without its package key (${mesh.name})`);
        const batch = batchFor(key, mesh, layoutOf(mesh.geometry)), total = totals.get(key)!;
        const reach = mesh.customDepthMaterial ? cardReach(mesh.geometry) * mesh.matrixWorld.getMaxScaleOnAxis() : 0;
        if (reach) reaches.set(batch.mesh, Math.max(reaches.get(batch.mesh) ?? 0, reach));
        const count = used.get(key) ?? {primitives: 0, draws: 0};
        used.set(key, count); keys.add(key);
        let placed = byBatch.get(batch.mesh);
        if (!placed) { placed = {batch: batch.mesh, instances: []}; byBatch.set(batch.mesh, placed); }
        let geometryId = stored.get(mesh.geometry);
        if (geometryId === undefined) {
          if (++count.primitives > total.primitives) throw Error(`Scenery material ${key} has more primitives than the layout gives`);
          try { geometryId = batch.mesh.addGeometry(mesh.geometry); } catch (error) {
            throw Error(`Scenery material ${key} has more geometry than the layout gives (${mesh.name})`, {cause: error});
          }
          stored.set(mesh.geometry, geometryId);
        }
        if (++count.draws > total.draws) throw Error(`Scenery material ${key} draws more than the layout gives`);
        mesh.geometry.computeBoundingBox();
        const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
        const ranged: Ranged = {batch, instance: addHiddenInstance(batch.mesh, geometryId, mesh.matrixWorld), box,
          reflectionBox: reach ? box.clone().expandByScalar(reach) : box, ...rangeOf(mesh), inRange: true, drawn: false, inFace: true};
        place(ranged, culledAt);
        placed.instances.push(ranged);
        moved.push(mesh);
      });
      // The originals stay in the chunk (their materials are released with it) but draw nothing, hold no geometry and are in no
      // camera layer, so no program is linked for them (sceneWarmup.ts).
      for (const mesh of moved) { mesh.geometry.dispose(); mesh.geometry = MOVED; mesh.visible = false; mesh.layers.disableAll(); }
      // A batch's bounds (its frustum culling) cover the instances it had when first computed: they grow with each chunk, a card
      // batch's by its cards' reach as they turn.
      for (const batch of byBatch.keys()) {
        computeBatchBounds(batch);
        const reach = reaches.get(batch) ?? 0;
        batch.boundingBox!.expandByScalar(reach); batch.boundingSphere!.radius += reach;
      }
      // The last primitive of a material fills its batches: they keep no CPU copy past their next upload. A material only switched parts
      // draw has none.
      // The road's water is rewritten as the scene's time moves: its array and the point ids it is gathered by stay.
      for (const key of keys) if (used.get(key)!.primitives === totals.get(key)!.primitives) for (const {mesh} of byKey.get(key) ?? []) releaseBatchOnUpload(mesh, ROAD_WATER_ATTRIBUTES);
      chunks.set(root, {placed: [...byBatch.values()], shown: false});
      return [...byBatch.keys()];
    },
    sync() {
      for (const [root, chunk] of chunks) {
        const shown = root.parent !== null && root.visible;
        if (shown === chunk.shown) continue;
        chunk.shown = shown;
        show(chunk.placed, shown);
      }
    },
    cull(eye, lodMultiplier = 1) {
      if (!eye) {
        if (culledAt) { culledAt = null; placeAll(null); }
        return;
      }
      parent.updateWorldMatrix(true, false);
      parent.worldToLocal(local.copy(eye));
      const scaled = lodMultiplier * lodMultiplier !== lodSq;
      if (culledAt && !scaled && local.distanceToSquared(culledAt) < CULL_STEP_M * CULL_STEP_M) return;
      lodSq = lodMultiplier * lodMultiplier;
      culledAt = (culledAt ?? new Vector3()).copy(local);
      placeAll(culledAt);
    },
    notReflected: () => hiddenInReflection,
    reflectAround(eye, clipM) {
      for (const ranged of faceCandidates) {
        if (!ranged.inFace) { ranged.batch.mesh.setVisibleAt(ranged.instance, true); ranged.inFace = true; }
      }
      faceCandidates.length = 0;
      for (const batch of probeBatches) { batch.inProbe = false; batch.mesh.visible = true; }
      probeBatches.length = 0;
      for (const {batch, instance} of leftOut) batch.mesh.setVisibleAt(instance, true);
      leftOut.length = 0;
      if (!eye) return;
      parent.updateWorldMatrix(true, false);
      parent.worldToLocal(reflectEye.copy(eye));
      // A face's clip is its far plane: its corners see √3 times as far.
      const reach = clipM * Math.sqrt(3);
      for (const chunk of chunks.values()) {
        if (!chunk.shown) continue;
        for (const {batch: mesh, instances} of chunk.placed) {
          if (!mesh.visible || hiddenInReflection.includes(mesh)) continue;
          for (const ranged of instances) {
            if (!ranged.drawn) continue;
            const {batch} = ranged;
            if (!batch.inProbe) { batch.inProbe = true; probeBatches.push(batch); }
            if (ranged.reflectionBox.distanceToPoint(reflectEye) >= reach) {
              mesh.setVisibleAt(ranged.instance, false); leftOut.push(ranged);
            } else faceCandidates.push(ranged);
          }
        }
      }
    },
    reflectFace(camera) {
      faceMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(parent.matrixWorld);
      frustum.setFromProjectionMatrix(faceMatrix, camera.coordinateSystem, camera.reversedDepth);
      for (const batch of probeBatches) batch.faceDraws = 0;
      for (const ranged of faceCandidates) {
        const visible = frustum.intersectsBox(ranged.reflectionBox);
        if (visible) ranged.batch.faceDraws++;
        if (visible === ranged.inFace) continue;
        ranged.inFace = visible; ranged.batch.mesh.setVisibleAt(ranged.instance, visible);
      }
      for (const batch of probeBatches) batch.mesh.visible = batch.faceDraws > 0;
    },
    dispose() {
      for (const {mesh} of batches.values()) { mesh.removeFromParent(); mesh.dispose(); }
      batches.clear(); reaches.clear(); hiddenInReflection.length = 0; leftOut.length = 0; faceCandidates.length = 0; probeBatches.length = 0;
      byKey.clear(); counts.clear(); chunks.clear(); used.clear();
    },
  };
}
