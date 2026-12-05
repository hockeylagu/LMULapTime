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
 *
 * The water is smoothed over the road mesh before it is drawn, which the game does not do. Nearly every point is its own element
 * (Road Atlanta: 122,780 elements for 138,104 points) and the water has 16 levels, so a drying line flips wet to dry from one vertex
 * to the next. Drawn per vertex as the game does, its edge follows the long road triangles in a sawtooth. Each pass averages a point
 * with its neighbours along the triangles' edges (the user's call, 2026-12-05: a smoother mix over the game's jagged edge).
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
/** Averaging passes over the point's neighbours: each spreads a wet-to-dry step one vertex further. */
const WATER_SMOOTHING_PASSES = 2;
/** Neighbours kept per point: road vertices have about six; a point past this keeps the first ones. */
const MAX_NEIGHBOURS = 16;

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

/** Writes each vertex its point's water byte (`pointWater`: one per point); a vertex without a point, or naming one past it, reads none. */
export function fillVertexWater(pointIds: ArrayLike<number>, pointWater: Uint8Array, out: Uint8Array): void {
  for (let vertex = 0; vertex < out.length; vertex++) {
    const point = Math.round(pointIds[vertex]);
    out[vertex] = point >= 0 && point < pointWater.length ? pointWater[point] : 0;
  }
}

/** The points' neighbours along the edges of the road triangles prepared so far, each pair once. */
export interface PointGraph {
  /** Adds the edges of `geometry`'s triangles between points of the layout. Returns whether any edge was new. */
  addTriangles(pointIds: ArrayLike<number>, index: ArrayLike<number> | null): boolean;
  /** Point `point`'s neighbours: `neighbours[point * MAX_NEIGHBOURS + i]` for i below `degree[point]`. */
  readonly neighbours: Uint32Array;
  readonly degree: Uint8Array;
}

/** An empty graph over the layout's points (`table`); a point not in the layout's RealRoad takes no edge. */
export function createPointGraph(table: Uint32Array): PointGraph {
  const neighbours = new Uint32Array(table.length * MAX_NEIGHBOURS), degree = new Uint8Array(table.length);
  const inLayout = (point: number) => point >= 0 && point < table.length && table[point] !== REALROAD_NONE;
  const link = (a: number, b: number): boolean => {
    const start = a * MAX_NEIGHBOURS, count = degree[a];
    for (let i = 0; i < count; i++) if (neighbours[start + i] === b) return false;
    if (count === MAX_NEIGHBOURS) return false;
    neighbours[start + count] = b; degree[a] = count + 1;
    return true;
  };
  const edge = (a: number, b: number): boolean => a !== b && inLayout(a) && inLayout(b) && link(a, b) && link(b, a);
  return {
    neighbours, degree,
    addTriangles(pointIds, index) {
      let added = false;
      const corners = index ? index.length : pointIds.length, point = (corner: number) => Math.round(pointIds[index ? index[corner] : corner]);
      for (let corner = 0; corner + 2 < corners; corner += 3) {
        const a = point(corner), b = point(corner + 1), c = point(corner + 2);
        if (edge(a, b)) added = true;
        if (edge(b, c)) added = true;
        if (edge(c, a)) added = true;
      }
      return added;
    },
  };
}

/**
 * Each point's water (`out`, one byte per point): its element's (`water`, one per element; none without one or for a dry road), then
 * `WATER_SMOOTHING_PASSES` passes each averaging a point with its neighbours in `graph`.
 */
export function smoothPointWater(table: Uint32Array, water: Uint8Array | null, graph: PointGraph, out: Uint8Array): void {
  if (!water) { out.fill(0); return; }
  let current = new Float32Array(table.length), next = new Float32Array(table.length);
  for (let point = 0; point < table.length; point++) current[point] = table[point] === REALROAD_NONE ? 0 : water[table[point]];
  const {neighbours, degree} = graph;
  for (let pass = 0; pass < WATER_SMOOTHING_PASSES; pass++) {
    for (let point = 0; point < table.length; point++) {
      const count = degree[point], start = point * MAX_NEIGHBOURS;
      let sum = current[point];
      for (let i = 0; i < count; i++) sum += current[neighbours[start + i]];
      next[point] = sum / (count + 1);
    }
    [current, next] = [next, current];
  }
  for (let point = 0; point < table.length; point++) out[point] = Math.round(current[point]);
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
  /**
   * Smooths the water again over the triangles prepared since it was set and rewrites every geometry under `root`, when there are
   * new ones and the road is wet: a chunk's border points gain neighbours in the chunks around it.
   */
  refresh(root: Object3D): void;
}

/**
 * The layout's surface over its point table (`table[point]` = element index or `REALROAD_NONE`), drawing the assumed rubber and the
 * water set (`setWater`, dry until then).
 */
export function createRealRoadSurface(table: Uint32Array, elements: number): RealRoadSurface {
  for (const element of table) if (element !== REALROAD_NONE && element >= elements) throw Error(`RealRoad table names element ${element} of ${elements}`);
  const points = new Uint8Array(table.length * 2);
  gatherPointStates(table, assumedSurfaceState(elements), points);
  const graph = createPointGraph(table), pointWater = new Uint8Array(table.length);
  let current: Uint8Array | null = null, grown = false;
  const rewrite = (root: Object3D) => {
    smoothPointWater(table, current, graph, pointWater);
    grown = false;
    root.traverse(child => {
      const geometry = (child as Partial<Mesh>).geometry, ids = geometry?.getAttribute(REALROAD_POINT_ATTRIBUTE), out = geometry?.getAttribute(SURFACE_WATER_ATTRIBUTE);
      if (!(ids instanceof BufferAttribute) || !(out instanceof BufferAttribute) || out.array.length === 0) return;
      fillVertexWater(ids.array, pointWater, out.array as Uint8Array);
      out.needsUpdate = true;
    });
  };
  return {
    prepare(root) {
      root.traverse(child => {
        if (!(child instanceof Mesh)) return;
        const geometry = (child as Mesh).geometry, ids = geometry.getAttribute(REALROAD_POINT_ATTRIBUTE);
        if (!(ids instanceof BufferAttribute) || geometry.getAttribute(REALROAD_STATE_ATTRIBUTE)) return;
        if (graph.addTriangles(ids.array, geometry.index?.array ?? null)) grown = true;
        const state = new Uint8Array(ids.count * 2), water = new Uint8Array(ids.count);
        fillVertexStates(ids.array, points, state);
        fillVertexWater(ids.array, pointWater, water);
        geometry.setAttribute(REALROAD_STATE_ATTRIBUTE, new BufferAttribute(state, 2, true));
        geometry.setAttribute(SURFACE_WATER_ATTRIBUTE, new BufferAttribute(water, 1, true));
      });
    },
    setWater(root, water) {
      if (water && water.length !== elements) throw Error(`Surface water of ${water.length} elements for a layout of ${elements}`);
      current = water;
      rewrite(root);
    },
    refresh(root) {
      if (grown && current) rewrite(root);
    },
  };
}
