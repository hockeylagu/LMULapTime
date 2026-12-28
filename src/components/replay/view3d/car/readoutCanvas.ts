import type { CarMaterialRecipe, CarReadout } from '../../../../../shared/packageContract/index.js';
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderTarget, Color, type Object3D, type Texture, type WebGLRenderer } from 'three';
import type { ReplayTrajectoryPoint } from '../../../../../shared/types/replay.js';
import type { RenderPose } from '../scene/replayPose.js';
import { readoutQuads, type ReadoutQuad } from './readoutDraw.js';
import { readoutTextQuads, type ReadoutLapContext } from './readoutText.js';
import { readoutLapExtras } from './readoutLapExtras.js';
import { isStreaming } from '../scenery/materials/mipStreaming.js';

/** The most glyphs a text field draws (the game's text buffer holds 63 characters). */
const MAX_GLYPHS = 63;

/**
 * The ids of the materials that show `readout`'s canvas. The game draws into the texture of the material the readout names, so every
 * material with that texture shows it: the Lamborghini SC63's file names its TC and ABS lights, and its wheel screen shares their texture.
 */
export function readoutScreens(readout: CarReadout, materials: readonly CarMaterialRecipe[]): ReadonlySet<string> {
  const targets = new Set(materials.filter(material => material.name === readout.material).map(material => material.surface?.maps.albedo?.texture));
  if (!targets.size || targets.has(undefined)) throw Error(`Readout material ${readout.material} has no albedo map`);
  return new Set(materials.filter(material => targets.has(material.surface?.maps.albedo?.texture)).map(material => material.id));
}

/**
 * A car's readout canvas: the texture the game redraws every frame for the readout's screen materials (`readoutScreens`).
 * `draw` takes the lap's sample and its index in the lap; the canvas is repainted at the next `readoutPainter.flush` when its quads changed.
 */
export interface ReadoutCanvas {
  readonly texture: Texture;
  draw(point: ReplayTrajectoryPoint, timeSec: number, lap: ReadoutLapContext, index?: number): void;
}

interface PaintedCanvas extends ReadoutCanvas { paint(renderer: WebGLRenderer): void; sharp(): boolean }

const due = new Set<PaintedCanvas>();
/** Canvases last painted while one of their atlases still drew from its reduced levels: painted again once all are sharp. */
const blurred = new Set<PaintedCanvas>();
const clearColour = new Color(), savedColour = new Color();

/**
 * Paints the canvases whose quads changed since the last frame, and those whose atlases sharpened since they were painted (a paused
 * lap's canvas would otherwise keep the blurred glyphs of its first paint); called once per frame before the scene draws.
 */
export const readoutPainter = {
  flush(renderer: WebGLRenderer) {
    for (const canvas of blurred) if (canvas.sharp()) { blurred.delete(canvas); due.add(canvas); }
    if (!due.size) return;
    const target = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(savedColour);
    renderer.setClearColor(clearColour, 0);
    try { for (const canvas of due) canvas.paint(renderer); }
    finally { due.clear(); renderer.setRenderTarget(target); renderer.setClearColor(savedColour, alpha); }
  },
};

/** One quad per glyph slot: positions, UVs and the two triangles of each, drawn up to the text's length. */
function glyphGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_GLYPHS * 12), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(MAX_GLYPHS * 8), 2));
  geometry.setIndex(Array.from({length: MAX_GLYPHS}, (_, i) => [0, 1, 2, 0, 2, 3].map(corner => i * 4 + corner)).flat());
  return geometry;
}

const write = (mesh: Mesh<BufferGeometry, MeshBasicMaterial>, glyphs: ReadoutQuad[]) => {
  const position = mesh.geometry.attributes.position as BufferAttribute, uv = mesh.geometry.attributes.uv as BufferAttribute;
  const count = Math.min(glyphs.length, MAX_GLYPHS);
  for (let i = 0; i < count; i++) {
    const quad = glyphs[i], at = i * 4;
    position.setXYZ(at, quad.x0, quad.y0, 0); position.setXYZ(at + 1, quad.x1, quad.y0, 0); position.setXYZ(at + 2, quad.x1, quad.y1, 0); position.setXYZ(at + 3, quad.x0, quad.y1, 0);
    uv.setXY(at, quad.u0, quad.v0); uv.setXY(at + 1, quad.u1, quad.v0); uv.setXY(at + 2, quad.u1, quad.v1); uv.setXY(at + 3, quad.u0, quad.v1);
  }
  position.needsUpdate = true; uv.needsUpdate = true;
  mesh.geometry.setDrawRange(0, count * 6);
  mesh.visible = count > 0;
};
const place = (mesh: Mesh<BufferGeometry, MeshBasicMaterial>, quad: ReadoutQuad) => {
  const position = mesh.geometry.attributes.position as BufferAttribute, uv = mesh.geometry.attributes.uv as BufferAttribute;
  position.setXYZ(0, quad.x0, quad.y0, 0); position.setXYZ(1, quad.x1, quad.y0, 0); position.setXYZ(2, quad.x1, quad.y1, 0); position.setXYZ(3, quad.x0, quad.y1, 0);
  uv.setXY(0, quad.u0, quad.v0); uv.setXY(1, quad.u1, quad.v0); uv.setXY(2, quad.u1, quad.v1); uv.setXY(3, quad.u0, quad.v1);
  position.needsUpdate = true; uv.needsUpdate = true;
  // The game's colour multiplies the texel as stored (a raw factor, not a colour to convert).
  const [a, r, g, b] = quad.argb;
  mesh.material.color.setRGB(r / 255, g / 255, b / 255); mesh.material.opacity = a / 255;
};

/**
 * The canvas of `readout`: one quad per element over a transparent canvas, each its atlas (`atlas` returns the car's own copy of a body
 * texture; a null texture is the game's plain white) times its colour, and each text field's glyphs in its font. Drawn in the game's
 * order: elements of RenderOrder 0 and below in file order, then the texts, then the elements of higher RenderOrder (the BMW's icons
 * cover its digits). Canvas y runs down from the top; the screen samples it as the game's texture (v = 0 at the top). Freed with its
 * texture (the screen material frees it).
 */
export function createReadoutCanvas(readout: CarReadout, atlas: (path: string) => Texture): ReadoutCanvas {
  if (!readout.canvasSize) throw Error(`Readout ${readout.material} has no canvas size`);
  const [width, height] = readout.canvasSize;
  const target = new WebGLRenderTarget(width, height, {depthBuffer: false});
  target.texture.colorSpace = SRGBColorSpace;
  const scene = new Scene(), camera = new OrthographicCamera(0, 1, 1, 0, -1, 1);
  const atlases = new Map<string, Texture>();
  const quads = readout.elements.map((element, order) => {
    let map: Texture | null = null;
    if (element.texture !== null) {
      map = atlases.get(element.texture) ?? atlas(element.texture);
      atlases.set(element.texture, map);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(8), 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const material = new MeshBasicMaterial({map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false});
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = (element.renderOrder > 0 ? 2000 + element.renderOrder * 100 : 0) + order; mesh.frustumCulled = false; mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  const texts = readout.texts.map((field, order) => {
    const font = readout.fonts[field.font];
    const map = atlases.get(font.texture) ?? atlas(font.texture);
    atlases.set(font.texture, map);
    const [a, r, g, b] = field.alphaColor;
    const material = new MeshBasicMaterial({map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: a / 255});
    material.color.setRGB(r / 255, g / 255, b / 255);
    const mesh = new Mesh(glyphGeometry(), material);
    mesh.renderOrder = 1000 + order; mesh.frustumCulled = false; mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  let shown = '';
  const canvas: PaintedCanvas = {
    texture: target.texture,
    draw(point, timeSec, lap, index = -1) {
      const delta = readoutLapExtras(lap)?.delta?.[index];
      const next = readoutQuads(readout, point, timeSec, delta), glyphs = readoutTextQuads(readout, point, timeSec, lap, index), key = JSON.stringify([next, glyphs]);
      if (key === shown) return;
      shown = key;
      next.forEach((quad, element) => {
        const mesh = quads[element];
        mesh.visible = quad !== null;
        if (quad) place(mesh, quad);
      });
      glyphs.forEach((quadsOfText, field) => write(texts[field], quadsOfText));
      due.add(canvas);
    },
    paint(renderer) {
      renderer.setRenderTarget(target);
      renderer.clear(true, false, false);
      renderer.render(scene, camera);
      if (!canvas.sharp()) blurred.add(canvas);
    },
    sharp: () => ![...atlases.values()].some(isStreaming),
  };
  target.texture.addEventListener('dispose', () => {
    due.delete(canvas); blurred.delete(canvas); target.dispose();
    for (const mesh of [...quads, ...texts]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    for (const map of atlases.values()) map.dispose();
  });
  return canvas;
}

/** Redraws a car's readout canvases from its lap. */
export interface ReadoutStates { update(pose: RenderPose): void }

/**
 * Draws the readouts of `car` (the canvases its screen meshes name, `userData.readoutCanvas`) from its lap's samples. Null when the
 * car has none, or the track carries no engine rpm (the race's pose samples: the race draws the followed car's from its lap,
 * `useRaceCockpitLap`).
 */
export function createReadoutStates(car: Object3D, points: ReplayTrajectoryPoint[], lap: ReadoutLapContext = {}): ReadoutStates | null {
  const canvases = new Set<ReadoutCanvas>();
  car.traverse(object => { const canvas = object.userData.readoutCanvas as ReadoutCanvas | undefined; if (canvas) canvases.add(canvas); });
  if (!canvases.size || !points.some(point => point.engineRpm !== undefined)) return null;
  const gears = shownGears(points);
  return {
    update(pose) {
      const sample = points[pose.index], next = points[pose.index + 1] ?? sample;
      if (!sample) return;
      const timeSec = (sample.timeSec ?? 0) + ((next?.timeSec ?? 0) - (sample.timeSec ?? 0)) * pose.fraction;
      const gear = gears[pose.index], point = gear === sample.gear ? sample : {...sample, gear};
      for (const canvas of canvases) canvas.draw(point, timeSec, lap, pose.index);
    },
  };
}

/** The longest gear-0 run between two forward gears that is a gear change rather than neutral (the replay's run is 20–220 ms). */
const SHIFT_NEUTRAL_MAX_SEC = 0.5;

/**
 * The gear each sample's screens show: the replay's, except a gear change's neutral (gear 0 for a moment next to forward gears), which
 * keeps the gear before it, so the dash does not flash N at each shift. A shift across the line leaves its neutral at one end of the lap:
 * it takes the forward gear on its one side. A longer neutral (a pit stop, the grid) shows as N.
 */
export function shownGears(points: readonly Pick<ReplayTrajectoryPoint, 'gear' | 'timeSec'>[]): (number | undefined)[] {
  const gears = points.map(point => point.gear);
  for (let start = 0; start < gears.length; start++) {
    if (gears[start] !== 0) continue;
    let end = start;
    while (end + 1 < gears.length && gears[end + 1] === 0) end++;
    const before = gears[start - 1], after = gears[end + 1];
    const sides = [before, after].filter(gear => gear !== undefined);
    const length = (points[Math.min(end + 1, points.length - 1)].timeSec ?? Infinity) - (points[start].timeSec ?? -Infinity);
    if (sides.length && sides.every(gear => gear > 0) && length <= SHIFT_NEUTRAL_MAX_SEC) gears.fill(sides[0], start, end + 1);
    start = end;
  }
  return gears;
}
