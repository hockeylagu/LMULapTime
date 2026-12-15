import { BackSide, BoxGeometry, CubeCamera, HalfFloatType, LinearFilter, Mesh, Ray, Scene, ShaderMaterial, Triangle, Vector3, Vector4, WebGLCubeRenderTarget, type CubeTexture, type WebGLRenderer } from 'three';
import type { SceneryIrradianceProbe } from '../../../../shared/packageContract/index.js';
import { nativeToScene } from './scene/replayPose.js';

/**
 * The game lights the whole scene by one irradiance cube a frame, blended from its probes by where the main camera is (traced in the
 * 1.5 executable and shaders, 2026-12-15; the pipeline's review/irradiance-probes/FINDINGS.md): a local probe weighs
 * 1 - d / INFLUENCE_RANGE, d the camera's distance to its influence volume's surface (0 inside); the three heaviest count, renormalised
 * when they reach 1, the venue's global probe taking what they leave.
 */
const MAX_BLENDED = 3;

/** A local probe in scene space: where it is captured, its influence volumes' triangles and its range from their surface. */
export interface ProbeInfluence {
  at: Vector3;
  triangles: Triangle[];
  rangeM: number;
}

/** The package's local probes in scene space (`origin` in LMU local metres). A probe with no volume or no range never weighs: left out. */
export function probeInfluences(probes: readonly SceneryIrradianceProbe[], origin: Vector3): ProbeInfluence[] {
  const toScene = (x: number, y: number, z: number) => new Vector3(...nativeToScene({x, y, z}, origin));
  return probes.flatMap(({position: [x, y, z], rangeM, volumes}) => {
    const triangles = volumes.flatMap(({positions, triangles: indices}) => {
      const point = (i: number) => toScene(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
      return Array.from({length: indices.length / 3}, (_, t) => new Triangle(point(indices[3 * t]), point(indices[3 * t + 1]), point(indices[3 * t + 2])));
    });
    return triangles.length && rangeM > 0 ? [{at: toScene(x, y, z), triangles, rangeM}] : [];
  });
}

// Off every axis, so the inside test's ray does not run along a volume's edges or faces.
const INSIDE_RAY = new Vector3(1, 0.0137, 0.0071).normalize();
const ray = new Ray(), hit = new Vector3(), closest = new Vector3();

/** The distance from `point` to a closed volume's surface, 0 inside it (an odd number of crossings along one ray). */
export function volumeDistance(triangles: readonly Triangle[], point: Vector3): number {
  ray.set(point, INSIDE_RAY);
  let crossings = 0, nearest = Infinity;
  for (const {a, b, c} of triangles) if (ray.intersectTriangle(a, b, c, false, hit)) crossings++;
  if (crossings % 2 === 1) return 0;
  for (const triangle of triangles) nearest = Math.min(nearest, triangle.closestPointToPoint(point, closest).distanceTo(point));
  return nearest;
}

/** Each local probe's share of the scene's irradiance seen from `eye` (the game's rule, above) and the global probe's. */
export function probeWeights(influences: readonly ProbeInfluence[], eye: Vector3): {local: number[]; global: number} {
  const raw = influences.map(({triangles, rangeM}) => Math.max(0, 1 - volumeDistance(triangles, eye) / rangeM));
  const kept = raw.map((weight, i) => ({weight, i})).filter(({weight}) => weight > 0).sort((p, q) => q.weight - p.weight).slice(0, MAX_BLENDED);
  const sum = kept.reduce((total, {weight}) => total + weight, 0), scale = sum >= 1 ? 1 / sum : 1;
  const local = raw.map(() => 0);
  for (const {weight, i} of kept) local[i] = weight * scale;
  return {local, global: Math.max(0, 1 - sum)};
}

/** Up to four cubes and their weights, the rest weighing 0. */
export interface WeightedCubes { cubes: CubeTexture[]; weights: number[] }

/**
 * Sums weighted capture cubes into one cube (`target`) a face at a time, for the scene's one irradiance: a box seen from inside by a
 * cube camera, each fragment reading the cubes along its direction (a cube camera's render target reads along the world direction).
 */
export function createCubeBlend(size: number): {target: WebGLCubeRenderTarget; blend(renderer: WebGLRenderer, input: WeightedCubes): void; dispose(): void} {
  const target = new WebGLCubeRenderTarget(size, {type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter});
  const camera = new CubeCamera(0.1, 10, target), scene = new Scene();
  const material = new ShaderMaterial({
    uniforms: {cube0: {value: null}, cube1: {value: null}, cube2: {value: null}, cube3: {value: null}, weights: {value: new Vector4()}},
    vertexShader: 'varying vec3 vDirection;\nvoid main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDirection;
      uniform samplerCube cube0, cube1, cube2, cube3; uniform vec4 weights;
      void main() {
        vec3 d = normalize(vDirection);
        gl_FragColor = vec4(weights.x * textureCube(cube0, d).rgb + weights.y * textureCube(cube1, d).rgb
          + weights.z * textureCube(cube2, d).rgb + weights.w * textureCube(cube3, d).rgb, 1.0);
      }`,
    side: BackSide, depthTest: false, depthWrite: false,
  });
  const box = new Mesh(new BoxGeometry(2, 2, 2), material);
  box.frustumCulled = false; scene.add(box);
  return {
    target,
    blend(renderer, {cubes, weights}) {
      if (!cubes.length || cubes.length > 4 || cubes.length !== weights.length) throw Error(`A cube blend takes 1 to 4 weighted cubes, not ${cubes.length}`);
      const u = material.uniforms;
      for (let i = 0; i < 4; i++) u[`cube${i}`].value = cubes[Math.min(i, cubes.length - 1)];
      (u.weights.value as Vector4).set(weights[0] ?? 0, weights[1] ?? 0, weights[2] ?? 0, weights[3] ?? 0);
      if (camera.coordinateSystem !== renderer.coordinateSystem) { camera.coordinateSystem = renderer.coordinateSystem; camera.updateCoordinateSystem(); }
      camera.update(renderer, scene);
    },
    dispose() { target.dispose(); material.dispose(); box.geometry.dispose(); },
  };
}
