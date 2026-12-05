import { BufferAttribute, Mesh, type Object3D } from 'three';
import { REALROAD_NONE } from '../../../../../shared/packageContract/scenery.js';
import type { ShaderPart } from '../shaders/composer.js';

/**
 * The track surface state the road and kerb surfaces draw (docs/SCENE_PACKAGE.md#realroad-elements): each vertex names a venue point
 * (`_lmu_realroad`), the layout's table maps the point to a surface element, and the element's state gives its rubber and loose
 * material. The table is applied here into each vertex's own two bytes (`surfaceRealRoad`, rubber and loose material as fractions of
 * full). An attribute rather than a texture: a texture unit more would keep the roads with the most maps out of their batches
 * (`sceneryBatches.ts`). The rubber drawn is the assumed one; the water is the replay's own at the scene's time (`setWater`, one
 * byte per vertex, `surfaceWater`), which wet road and kerb surfaces read (materials/wetRoad.ts).
 */

/** The package's per-vertex point (float, -1 for none). */
export const REALROAD_POINT_ATTRIBUTE = '_lmu_realroad';
/** The vertex's rubber and loose material (two normalized bytes), written here. */
export const REALROAD_STATE_ATTRIBUTE = 'surfaceRealRoad';
/** The vertex's surface water (one normalized byte), written here. */
export const SURFACE_WATER_ATTRIBUTE = 'surfaceWater';
/** Bytes per element of a replay surface state: rubber laid, loose material, surface water, surface temperature. */
const SURFACE_STATE_CHANNELS = 4;
/**
 * The rubber drawn on every element: a fifth of full, the look accepted with freeze-v18. It is also the track's median rubber, which
 * surfaces that draw the track average instead of their own vertices' read (`flags.groove: 'trackAverage'`; the scene block's
 * `surface_realRoadMedian`, every element having it). The game frames of the reference views
 * were nearly bare (the captures' road state held rubber on 0–10 % of the visible road), so the road draws darker than them.
 */
export const ASSUMED_RUBBER = 51;

/**
 * The vertex's rubber and loose material (0 to 1) passed on to a road or kerb surface that reads them (`vSurfaceRealRoad`, declared
 * by the surface for its fragment stage); a geometry without the attribute reads none.
 */
export const realRoadPart: ShaderPart = {
  name: 'realRoad',
  slots: {
    vertexPars: {at: 30, glsl: `attribute vec2 ${REALROAD_STATE_ATTRIBUTE};\nvarying vec2 vSurfaceRealRoad;`},
    vertexPosition: {at: 20, glsl: `  vSurfaceRealRoad = ${REALROAD_STATE_ATTRIBUTE};`},
  },
};

/** Writes each point's rubber and loose material from `state` (elements x 4 bytes) through `table`; a point without an element reads none. */
export function gatherPointStates(table: Uint32Array, state: Uint8Array, out: Uint8Array): void {
  for (let point = 0; point < table.length; point++) {
    const element = table[point];
    if (element === REALROAD_NONE) { out[2 * point] = 0; out[2 * point + 1] = 0; continue; }
    out[2 * point] = state[SURFACE_STATE_CHANNELS * element];
    out[2 * point + 1] = state[SURFACE_STATE_CHANNELS * element + 1];
  }
}

/** Writes each vertex its point's two bytes; a vertex without a point, or naming one past the table, reads none. */
export function fillVertexStates(pointIds: ArrayLike<number>, points: Uint8Array, out: Uint8Array): void {
  const count = points.length / 2;
  for (let vertex = 0; vertex < pointIds.length; vertex++) {
    const point = Math.round(pointIds[vertex]);
    const known = point >= 0 && point < count;
    out[2 * vertex] = known ? points[2 * point] : 0;
    out[2 * vertex + 1] = known ? points[2 * point + 1] : 0;
  }
}

/** The state drawn: the assumed rubber on every element, nothing else. */
function assumedSurfaceState(elements: number): Uint8Array {
  const state = new Uint8Array(elements * SURFACE_STATE_CHANNELS);
  for (let i = 0; i < state.length; i += SURFACE_STATE_CHANNELS) state[i] = ASSUMED_RUBBER;
  return state;
}

/** Writes each vertex its element's water byte (`water`: one per element, none for a dry road); a vertex without an element reads none. */
export function fillVertexWater(pointIds: ArrayLike<number>, table: Uint32Array, water: Uint8Array | null, out: Uint8Array): void {
  for (let vertex = 0; vertex < out.length; vertex++) {
    const point = Math.round(pointIds[vertex]), element = water && point >= 0 && point < table.length ? table[point] : REALROAD_NONE;
    out[vertex] = element === REALROAD_NONE ? 0 : water![element];
  }
}

/**
 * The track's median water (0..255) of `water` (one byte per element): the game's `RoadMedianWaterDepth`, which road decals take for
 * their depth (they have no element), as do road and kerb surfaces set to the track average. A dry road (none) is 0.
 */
export function medianWater(water: Uint8Array | null): number {
  if (!water || water.length === 0) return 0;
  const counts = new Uint32Array(256);
  for (const level of water) counts[level]++;
  let below = 0;
  for (let level = 0; level < 256; level++) if ((below += counts[level]) * 2 >= water.length) return level;
  return 255;
}

export interface RealRoadSurface {
  /** Gives each mesh under `root` that names points its state attribute and its water. Before the chunk is batched. */
  prepare(root: Object3D): void;
  /**
   * The surface water of the scene's time (one byte per element, the replay's water: 255 full), or none for a dry road. Rewrites the
   * water of every prepared geometry under `root`, batches included: they keep the water and the point ids on the processor for it
   * (sceneryBatches.ts).
   */
  setWater(root: Object3D, water: Uint8Array | null): void;
}

/**
 * The layout's surface over its point table (`table[point]` = element index or `REALROAD_NONE`), drawing the assumed rubber and the
 * water set (`setWater`, dry until then).
 */
export function createRealRoadSurface(table: Uint32Array, elements: number): RealRoadSurface {
  for (const element of table) if (element !== REALROAD_NONE && element >= elements) throw Error(`RealRoad table names element ${element} of ${elements}`);
  const points = new Uint8Array(table.length * 2);
  gatherPointStates(table, assumedSurfaceState(elements), points);
  let current: Uint8Array | null = null;
  return {
    prepare(root) {
      root.traverse(child => {
        if (!(child instanceof Mesh)) return;
        const geometry = (child as Mesh).geometry, ids = geometry.getAttribute(REALROAD_POINT_ATTRIBUTE);
        if (!(ids instanceof BufferAttribute) || geometry.getAttribute(REALROAD_STATE_ATTRIBUTE)) return;
        const state = new Uint8Array(ids.count * 2), water = new Uint8Array(ids.count);
        fillVertexStates(ids.array, points, state);
        fillVertexWater(ids.array, table, current, water);
        geometry.setAttribute(REALROAD_STATE_ATTRIBUTE, new BufferAttribute(state, 2, true));
        geometry.setAttribute(SURFACE_WATER_ATTRIBUTE, new BufferAttribute(water, 1, true));
      });
    },
    setWater(root, water) {
      if (water && water.length !== elements) throw Error(`Surface water of ${water.length} elements for a layout of ${elements}`);
      current = water;
      root.traverse(child => {
        const geometry = (child as Partial<Mesh>).geometry, ids = geometry?.getAttribute(REALROAD_POINT_ATTRIBUTE), out = geometry?.getAttribute(SURFACE_WATER_ATTRIBUTE);
        if (!(ids instanceof BufferAttribute) || !(out instanceof BufferAttribute) || out.array.length === 0) return;
        fillVertexWater(ids.array, table, water, out.array as Uint8Array);
        out.needsUpdate = true;
      });
    },
  };
}
