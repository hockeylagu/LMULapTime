import { Box3, Mesh, Object3D, Vector3, type Material, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { composedTextures } from '../../shaders/composer.js';
import { trackSurfaceTextures } from '../materials/configureSurfaceMaterial.js';
import { fullPixels, isStreaming, streamTexture, whenUploaded } from '../materials/mipStreaming.js';
import { createFirstDraws, materialMeshes } from './firstDraws.js';
import { createGeometryWarmup, type UploadSlice } from './geometryWarmup.js';

/** Upload slice while the scene shows (a frame each), and behind the loading screen (a task each). */
const UPLOAD_SLICE_MS = 1, LOADING_SLICE_MS = 50;
/**
 * Bytes a frame uploads once the first frame is out, the sharpening and the warm-ups together: an upload call returns before the
 * GPU has copied the data, so time alone does not bound its cost (a millisecond slice let a near car send 7-15 MiB a frame, and a
 * race's cars warming at once, each with a budget of its own, up to 17 MiB). A texture or geometry goes whole, so a frame's first
 * upload goes even if it is bigger, and the frames after it pay for the excess: a near car's batches of 3-12 MiB, one a frame,
 * kept the GPU process behind for a second and a half of 20-50 ms frames.
 */
const UPLOAD_BYTES_PER_FRAME = 2 * 1024 * 1024;
/**
 * The slice and bytes of a frame while the view is still (a paused replay, the camera at rest): a slow frame there shows nothing, so
 * the uploads go near the loading screen's pace and the view is sharp sooner once it plays. Bytes still bound a frame, as the GPU
 * copies after the call returns: the frame that starts the replay or moves the camera waits for at most this many to be copied.
 */
const STILL_SLICE_MS = 8, STILL_BYTES_PER_FRAME = 32 * 1024 * 1024;
/**
 * Textures sharpen by bands of camera distance, metres, the largest first within a band: what covers the most of the view near the
 * camera first. Within a band the surfaces the cars drive on lead the rest of the scenery: a chunk's parts merge each material's
 * meshes, so tents and power lines across the chunk sat as near as the road (the road under the car came 136th of 419 on a cold
 * load, 7.5 s after the first). The car the cameras ride on is in the first band with the road around it (its 76 textures ahead of
 * everything kept the road blurred 4 s more, 2026-11-17), a car of the race's field at the camera's distance to the nearest car
 * drawing it (`place`; at `FIELD_CAR_RANK_M` until placed).
 */
const BAND_M = 10, FIELD_CAR_RANK_M = 30;
/**
 * A field car's textures sharpen only inside this distance of the camera, metres. Its reduced levels (a quarter of the full size
 * and less) draw the same as the full ones beyond about 10 m at 1080p: a 62-car field sent 4.4-5 GiB to sharpen every car paused
 * (Spa, Le Mans, Daytona races, 2026-12-06). The margin is the seconds a car closing in takes to sharpen before it shows.
 */
const FIELD_SHARPEN_M = 60;
/** How often textures waiting outside `FIELD_SHARPEN_M` are looked at again, ms, once nothing else waits. */
const RECHECK_MS = 500;

/** The bytes a texture's upload sends: its levels' data, else its image's pixels (four bytes each). */
function textureBytes(texture: Texture): number {
  const levels = texture.mipmaps as {data?: ArrayBufferView}[] | undefined;
  if (levels?.length && levels.every(level => level.data)) return levels.reduce((sum, level) => sum + level.data!.byteLength, 0);
  const image = texture.image as {data?: ArrayBufferView; width?: number; height?: number} | null | undefined;
  if (image?.data) return image.data.byteLength;
  return (image?.width ?? 0) * (image?.height ?? 0) * 4;
}

/**
 * What a compile walks: the objects of `roots` but the meshes in no camera layer (a batch's stand-in parts, car and scenery). three's
 * compile links a program for every mesh under the object it is given, hidden or not, in any layer: a stand-in would link a
 * plain-mesh program that nothing ever draws (over a third of the programs at a race start). The compile walks that object with `traverse`.
 */
function drawnView(roots: readonly Object3D[]): Object3D {
  const view = new Object3D();
  view.traverse = callback => {
    for (const root of roots) root.traverse(object => { if (!(object instanceof Mesh) || object.layers.mask !== 0) callback(object); });
  };
  return view;
}

export interface SceneWarmup {
  /**
   * Compiles the programs of `roots` and uploads their textures and geometry, so their first draw does not stall playback; their
   * streamed textures then queue to sharpen. `prepare` runs before the compile (the frame's render target and haze).
   */
  warm(roots: Object3D | readonly Object3D[], signal: AbortSignal): Promise<void>;
  /**
   * As `warm`, with the uploads one call after another: chunks that arrive together compile together and upload in turn. A chunk
   * comes with the scenery batches it put parts in, which draw outside its root, and its world box (`where`): its textures sharpen
   * in order of the camera's distance to the nearest of its parts that use them (the chunk's box for a texture none places).
   */
  queue(roots: Object3D | readonly Object3D[], signal: AbortSignal, where?: Box3): Promise<void>;
  /** The first frame is out: warm-ups upload in per-frame slices from now on, and the reduced textures start sharpening. */
  shown(): void;
  /**
   * Queues a car texture to sharpen: the car the cameras ride on (and the lap's ghost) ahead of everything; a car of the race's
   * field (`field`) by its distance (`place`), with the scenery of that distance.
   */
  sharpen(texture: Texture, field?: boolean): void;
  /**
   * Where a field car texture is: `metres` reads the camera's distance to the nearest car drawing it, read at each sharpening
   * frame. It sharpens once inside `FIELD_SHARPEN_M`, and waits on its reduced levels further out.
   */
  place(texture: Texture, metres: () => number): void;
  /** Keeps a streamed texture on its reduced levels until `sharpenHeld`. */
  hold(texture: Texture): void;
  /** Sharpens the held textures from now on, ahead of the rest. */
  sharpenHeld(): void;
  /** How many queued textures have their full detail (or failed to get it): the streaming indicator's progress. */
  sharpening(): {sharp: number; total: number};
  dispose(): void;
}

const nextTask = () => new Promise<void>(resolve => { setTimeout(resolve, 0); });
const list = (roots: Object3D | readonly Object3D[]): readonly Object3D[] => (roots instanceof Object3D ? [roots] : roots);

/**
 * A chunk compiles its programs and uploads its textures before it joins the scene: a texture per frame while the scene shows, in
 * long slices behind the loading screen. Scenery textures join on their reduced levels; once the first frame is out, they sharpen
 * one texture after another within the frame's byte budget: the car's first, then the scenery nearest the camera, the
 * largest first within the same chunk. `changed` asks for a frame. `compileShadows` links the sun shadow's depth programs of the same
 * roots, which the shadow pass would otherwise link at their first cast, in a frame; `drawShadowsFirst` draws them once as that
 * pass does (`FirstDraws`). `still` tells whether the view is still (`STILL_BYTES_PER_FRAME`).
 */
export function createSceneWarmup(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, prepare: () => void,
  changed: () => void, compileShadows: (roots: readonly Object3D[]) => Promise<unknown>,
  drawShadowsFirst: (root: Object3D, view: PerspectiveCamera) => void, still: () => boolean = () => false): SceneWarmup {
  const frameBudget = () => (still() ? STILL_BYTES_PER_FRAME : UPLOAD_BYTES_PER_FRAME);
  const geometryWarmup = createGeometryWarmup(renderer), firstDraws = createFirstDraws(renderer, scene, drawShadowsFirst);
  const sent = new WeakSet<Texture>();
  const held = new Set<Texture>(), cars = new WeakSet<Texture>(), fieldCars = new WeakSet<Texture>(), places = new WeakMap<Texture, Box3[]>(), eye = new Vector3();
  const fieldPlaces = new WeakMap<Texture, () => number>();
  const blurry = new Set<Texture>();
  /** The queued field textures outside `FIELD_SHARPEN_M` at the last sharpening frame: not counted as still to sharpen. */
  let waitingFar = 0;
  let shown = false, disposed = false, sharpening = false, warming = Promise.resolve(), sharp = 0, recheck: ReturnType<typeof setTimeout> | undefined;
  /**
   * The bytes uploaded and not yet paid for by a budget frame (more than a frame's budget after an upload bigger than it), the next
   * budget frame's wait while one is asked for, and whether a warm-up waits on it.
   */
  let frameBytes = 0, budgetFrame: Promise<void> | null = null, warmsWait = false;
  /**
   * A texture's rank: its distance band (`BAND_M`), the track surfaces and cars ahead of the other scenery of the band. The ridden
   * car's comes before every band (the car, then the road under it), a field car's by the camera's distance to the nearest car
   * drawing it (null outside `FIELD_SHARPEN_M`: it waits), the scenery's by the camera's distance to the nearest place using it;
   * unplaced ones last.
   */
  const band = (texture: Texture): number | null => {
    if (cars.has(texture)) return -1;
    const field = fieldCars.has(texture), metres = field ? fieldPlaces.get(texture)?.() ?? FIELD_CAR_RANK_M
      : (places.get(texture) ?? []).reduce((nearest, box) => Math.min(nearest, box.distanceToPoint(eye)), Infinity);
    if (field && metres > FIELD_SHARPEN_M) return null;
    return Math.floor(metres / BAND_M) * 2 + (field || trackSurfaceTextures.has(texture) ? 0 : 1);
  };
  const sharpen = () => {
    sharpening = false;
    if (disposed) return;
    // Half the frame while warm-ups wait: a car or chunk still missing shows more than a blurry texture.
    let uploaded = 0;
    const budget = warmsWait ? frameBudget() / 2 : frameBudget();
    // Still paying off an upload: no order to build (a distance per blurry texture) for a frame that sends nothing.
    if (frameBytes >= budget) { sharpening = true; void nextFrame(); return; }
    camera.getWorldPosition(eye);
    const ranked = [...blurry].map(texture => ({texture, band: band(texture), pixels: fullPixels(texture)}));
    const order = ranked.filter((each): each is typeof each & {band: number} => each.band !== null)
      .sort((a, b) => a.band - b.band || b.pixels - a.pixels);
    waitingFar = ranked.length - order.length;
    for (const {texture} of order) {
      if (frameBytes >= budget) break;
      const bytes = streamTexture(texture, renderer, still());
      uploaded += bytes; frameBytes += bytes;
      if (!isStreaming(texture)) { blurry.delete(texture); sharp++; }
    }
    if (uploaded) changed();
    if (blurry.size > waitingFar) { sharpening = true; void nextFrame(); }
    // Only far field cars' textures wait: looked at again now and then, as their cars come near.
    else if (blurry.size) recheck = setTimeout(() => { recheck = undefined; startSharpen(); }, RECHECK_MS);
  };
  /**
   * The next frame of the shared upload budget: it pays a frame's budget off the bytes sent, sharpens first, then lets the warm-ups
   * waiting on it go on. One frame request serves them all, so a frame's budget starts once, whatever its timestamp.
   */
  const nextFrame = () => budgetFrame ??= new Promise<void>(resolve => {
    requestAnimationFrame(() => {
      // A frame pays off the budget of the pace it ran at: the bytes of still frames left when the view moves wait a few frames.
      budgetFrame = null; frameBytes = Math.max(0, frameBytes - frameBudget());
      if (sharpening) sharpen();
      warmsWait = false;
      resolve();
    });
  });
  const startSharpen = () => {
    if (!shown || sharpening || !blurry.size || disposed) return;
    clearTimeout(recheck); recheck = undefined;
    sharpening = true; void nextFrame();
  };
  /**
   * During playback, uploads go in per-frame slices of time and of the frame's bytes, which all warm-ups share: a whole chunk or car
   * at once is the stall this avoids. Behind the loading screen nothing is drawn, so long slices only yield a task now and then to
   * keep the page responsive. Each pause reads whether the scene shows now: a warm-up begun behind the loading screen waits on the
   * frames once the first one is out, since only a frame pays the bytes off.
   */
  const budgetMs = () => (!shown ? LOADING_SLICE_MS : still() ? STILL_SLICE_MS : UPLOAD_SLICE_MS);
  const slice = (): UploadSlice => {
    let end = performance.now() + budgetMs();
    return sentBytes => {
      if (shown) frameBytes += sentBytes;
      if (performance.now() < end && (!shown || frameBytes < frameBudget())) return undefined;
      const paused = shown ? (warmsWait = true, nextFrame()) : nextTask();
      return paused.then(() => { end = performance.now() + budgetMs(); });
    };
  };
  /** Materials compiled here: a batch a later chunk adds parts to links nothing new. */
  const linked = new WeakSet<Material>();
  const compile = (roots: readonly Object3D[]) => {
    for (const {mesh} of materialMeshes(roots)) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) linked.add(material);
    // Programs depend on the render target (tone mapping, output colour space): compile for the HDR target the frame uses.
    const previous = renderer.getRenderTarget();
    prepare();
    const compiled = Promise.all([renderer.compileAsync(drawnView(roots), camera, scene), compileShadows(roots)]);
    renderer.setRenderTarget(previous);
    return compiled;
  };
  /**
   * The next material's turn: the next frame, or at once while the view is still (a frame held there shows nothing). Paced a frame
   * each while paused, the full models built ahead of play (`raceField`) were still linking when it started (Road Atlanta race,
   * 2026-12-06).
   */
  const stepOrFrame = () => (still() ? Promise.resolve() : nextFrame());
  /**
   * While the scene shows, one material's programs a frame (`stepOrFrame`): links run in the GPU process, and a GT3 body's 21 at once
   * held the next frame there 230-330 ms (Barcelona race, 2026-11-27). Behind the loading screen everything links at once.
   */
  const paced = async (roots: readonly Object3D[], signal: AbortSignal) => {
    const links: Promise<unknown>[] = [];
    for (const {mesh} of materialMeshes(roots)) {
      if ((Array.isArray(mesh.material) ? mesh.material : [mesh.material]).every(material => linked.has(material))) continue;
      // oxlint-disable-next-line no-await-in-loop -- one material's links a frame
      await stepOrFrame();
      signal.throwIfAborted();
      // A failed link rejects at the end, as an abort may leave the loop first.
      const link = compile([mesh]);
      link.catch(() => {});
      links.push(link);
    }
    await Promise.all(links);
  };
  /** Whether a frame draws into a target (`prepare` sets it), as the passes the first draws mirror do: a renderer double's may not. */
  const framesIntoTarget = () => {
    const previous = renderer.getRenderTarget();
    prepare();
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(previous);
    return target !== null;
  };
  const warm = async (roots: readonly Object3D[], signal: AbortSignal, given?: Promise<unknown>, where?: Box3) => {
    signal.throwIfAborted();
    // While the scene shows, the links and the first draws go one material a frame (at once while still); behind the loading screen,
    // the first frame pays them.
    const pacing = shown && framesIntoTarget(), compiled = given ?? (pacing ? paced(roots, signal) : compile(roots));
    // The programs link off the main thread while the textures and geometry upload (a followed car's 0.1-0.6 s of links and
    // 0.3-1 s of uploads one after the other, 2026-11-17); a failed link rejects at the end.
    compiled.catch(() => {});
    const textures = new Set<Texture>();
    /**
     * Where a chunk's textures are used: the parts' boxes drawn with each, joined (a chunk's box holds far more than its road: the
     * camera sat inside the boxes of 212 textures' chunks). A material's batch spans the circuit: its parts place its textures.
     */
    const used = new Map<Texture, Box3>();
    const use = (texture: Texture, object: Mesh) => {
      textures.add(texture);
      const bounds = object.geometry.boundingBox;
      if (!where || !bounds || (object as Mesh & {isBatchedMesh?: boolean}).isBatchedMesh) return;
      const box = bounds.clone().applyMatrix4(object.matrixWorld), joined = used.get(texture);
      if (joined) joined.union(box); else used.set(texture, box);
    };
    for (const root of roots) root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const mesh = object as Mesh, own = mesh.material, materials: Material[] = Array.isArray(own) ? own : [own];
      // A composed material holds its textures in uniforms: the composer knows which are its own (not the scene-wide ones). Any
      // other material (a readout's canvas) holds them in its fields.
      for (const material of materials) {
        const maps = composedTextures(material) ?? Object.values(material as unknown as Record<string, unknown>).filter((value): value is Texture => !!value && (value as Texture).isTexture);
        for (const texture of maps) use(texture, mesh);
      }
    });
    const next = slice();
    // oxlint-disable-next-line no-await-in-loop -- waits for a slice with room, checked again just before each upload
    for (let wait = next(0); wait; wait = next(0)) await wait;
    for (const texture of textures) {
      signal.throwIfAborted();
      // A texture already on the GPU sends nothing again.
      const bytes = sent.has(texture) ? 0 : textureBytes(texture);
      renderer.initTexture(texture);
      sent.add(texture);
      // eslint-disable-next-line no-await-in-loop -- yields between upload slices, checking for room again just before the next upload
      for (let wait = next(bytes); wait; wait = next(0)) await wait;
    }
    // oxlint-disable-next-line no-await-in-loop -- one root's geometry after another, in the same slices
    for (const root of roots) await geometryWarmup.upload(root, camera, signal, next);
    await compiled;
    signal.throwIfAborted();
    if (pacing) await firstDraws.draw(roots, camera, prepare, stepOrFrame, signal);
    for (const texture of textures) {
      if (!isStreaming(texture)) continue;
      if (where) places.set(texture, [...places.get(texture) ?? [], used.get(texture) ?? where]);
      if (!held.has(texture)) blurry.add(texture);
    }
    startSharpen();
  };
  return {
    warm: (roots, signal) => warm(list(roots), signal),
    queue(roots, signal, where) {
      if (signal.aborted) return Promise.reject(new DOMException('Scene warm-up aborted', 'AbortError'));
      // Behind the loading screen, programs compile off the main thread: a chunk's start as it arrives, while the chunks before it
      // compile and upload. While the scene shows, a chunk's links go one material a frame in its turn, as a car's: linked at once,
      // a pit lane chunk's 4-5 held the frame 35-53 ms (Road Atlanta race, 2026-12-06).
      const all = list(roots), compiled = shown ? undefined : compile(all);
      compiled?.catch(() => {});
      const warmed = warming.then(async () => { signal.throwIfAborted(); await warm(all, signal, compiled, where); });
      warming = warmed.catch(() => {});
      return warmed;
    },
    shown() { shown = true; startSharpen(); },
    // A texture nothing has drawn yet is not on the GPU: it joins the queue at its first upload, so the queue can empty.
    sharpen(texture, field = false) { (field ? fieldCars : cars).add(texture); whenUploaded(texture, () => { blurry.add(texture); startSharpen(); }); },
    hold(texture) {
      held.add(texture);
      const release = () => {
        held.delete(texture);
        blurry.delete(texture);
        texture.removeEventListener('dispose', release);
      };
      texture.addEventListener('dispose', release);
    },
    sharpenHeld() {
      // Car textures: ahead of the scenery, those on the GPU now and the others as each is first drawn.
      const released = [...held];
      held.clear();
      for (const texture of released) { cars.add(texture); whenUploaded(texture, () => { blurry.add(texture); startSharpen(); }); }
    },
    place(texture, metres) { fieldPlaces.set(texture, metres); },
    sharpening: () => ({sharp, total: sharp + blurry.size - waitingFar}),
    dispose() { disposed = true; clearTimeout(recheck); held.clear(); blurry.clear(); geometryWarmup.dispose(); firstDraws.dispose(); },
  };
}
