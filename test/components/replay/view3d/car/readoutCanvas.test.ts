import type { CarMaterialRecipe, CarReadout, CarReadoutFont } from '../../../../../shared/packageContract/index.js';
import { CompressedTexture, RGBA_BPTC_Format, type Color, type Texture, type WebGLRenderer } from 'three';
import { expect, it, vi } from 'vitest';
import { createReadoutCanvas, readoutPainter, readoutScreens, shownGears } from '../../../../../src/components/replay/view3d/car/readoutCanvas.js';
import { startStreaming, streamTexture, type MipLevel } from '../../../../../src/components/replay/view3d/scenery/materials/mipStreaming.js';

/** A BC7 chain of `size` px: 16 bytes per 4×4 block. */
const levels = (size: number): MipLevel[] => Array.from({length: Math.log2(size) + 1}, (_, i) => {
  const side = size >> i;
  return {data: new Uint8Array(Math.ceil(side / 4) ** 2 * 16), width: side, height: side};
});

/** A renderer double: counts the canvas paints, and uploads a texture as three does (then runs its `onUpdate`). */
function fakeRenderer() {
  const paints = vi.fn();
  const renderer = {
    getRenderTarget: () => null, setRenderTarget: () => {}, getClearAlpha: () => 1, getClearColor: (colour: Color) => colour, setClearColor: () => {},
    clear: () => {}, render: paints, initTexture: (texture: Texture) => texture.onUpdate?.(texture),
  } as unknown as WebGLRenderer;
  return {renderer, paints};
}

const font: CarReadoutFont = {texture: 'textures/font.ktx2.zst', size: [256, 256], cell: [16, 16], columns: 16, advances: Array.from({length: 240}, () => 8)};
const readout: CarReadout = {material: 'SCREEN', rpm: {min: 0, max: -1, altMin: -1, altMax: -1}, revLimitRpm: 8000, canvasSize: [64, 64], elements: [],
  texts: [{name: 'RPM', font: 0, scale: [1, 1], offset: [0.5, 0.5], alignW: 0, alignH: 0, alphaColor: [255, 255, 255, 255], units: 1, defaultValue: ''}], fonts: [font]};

it('paints a still canvas again once its font sheet sharpens, and only then', async () => {
  const gpu = fakeRenderer(), sheets: Texture[] = [];
  // The font sheet first draws from its start file's 64 px levels; the two levels above stream in later.
  const canvas = createReadoutCanvas(readout, () => {
    const sheet = new CompressedTexture(levels(64), 64, 64, RGBA_BPTC_Format);
    startStreaming(sheet, {missing: 2, load: async () => levels(256).slice(0, 2), drop: () => {}});
    sheet.needsUpdate = true;
    gpu.renderer.initTexture(sheet); // On the GPU from the first paint.
    sheets.push(sheet);
    return sheet;
  });
  canvas.draw({x: 0, y: 0, z: 0, engineRpm: 7000}, 0, {});
  readoutPainter.flush(gpu.renderer);
  readoutPainter.flush(gpu.renderer);
  expect(gpu.paints).toHaveBeenCalledTimes(1); // A paused lap draws nothing new while the sheet is still blurred.
  // The sheet sharpens, as the scene's streaming does: the same digits are painted again from its full levels, once.
  await vi.waitFor(() => { expect(streamTexture(sheets[0], gpu.renderer)).toBeGreaterThan(0); });
  readoutPainter.flush(gpu.renderer);
  readoutPainter.flush(gpu.renderer);
  expect(gpu.paints).toHaveBeenCalledTimes(2);
  canvas.texture.dispose();
});

/** A material of the car, with this albedo texture when it has a surface. */
const material = (id: string, name: string, texture?: string) => ({id, name, paint: false, ...(texture ? {surface: {maps: {albedo: {texture}}}} : {})}) as unknown as CarMaterialRecipe;

it('shows the canvas on every material that shares the named material\'s texture', () => {
  // The Lamborghini SC63: the readout names the TC and ABS lights; the wheel screen draws the same texture under another name.
  const materials = [material('a', 'SCREEN', 'textures/canvas'), material('b', 'WHEEL_SCREEN', 'textures/canvas'), material('c', 'BACKING', 'textures/art'), material('d', 'PAINT')];
  expect([...readoutScreens(readout, materials)]).toEqual(['a', 'b']);
  expect(() => readoutScreens(readout, [material('a', 'SCREEN')])).toThrow('no albedo map');
});

it('refuses a readout without a canvas size (the car draws none)', () => {
  expect(() => createReadoutCanvas({...readout, canvasSize: null}, () => { throw Error('no atlas expected'); })).toThrow('no canvas size');
});

/** Lap samples with these gears, `step` seconds apart (the replay's 50 Hz by default). */
const at = (gears: number[], step = 0.02) => gears.map((gear, i) => ({timeSec: 100 + i * step, gear}));

it('keeps the gear before a gear change neutral, but shows a longer neutral as N', () => {
  // The replay's upshift 4 -> 0 -> 5 (one 20 ms sample) and downshift 3 -> 0 -> 0 -> 2.
  expect(shownGears(at([4, 0, 5, 3, 0, 0, 2]))).toEqual([4, 4, 5, 3, 3, 3, 2]);
  // A shift across the line: its neutral ends one lap (4 -> 0) and starts the next (0 -> 5).
  expect(shownGears(at([3, 4, 0, 0]))).toEqual([3, 4, 4, 4]);
  expect(shownGears(at([0, 5, 6]))).toEqual([5, 5, 6]);
  // Neutral before reverse, or held past 0.5 s (a pit stop, the grid), stays 0.
  expect(shownGears(at([1, 0, -1]))).toEqual([1, 0, -1]);
  expect(shownGears(at([1, 0, 0, 1], 0.3))).toEqual([1, 0, 0, 1]);
  expect(shownGears(at([0, 0, 0, 1], 0.3))).toEqual([0, 0, 0, 1]);
});