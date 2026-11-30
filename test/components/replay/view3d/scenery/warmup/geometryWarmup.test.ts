import { BoxGeometry, Group, Mesh, PerspectiveCamera, type Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createGeometryWarmup } from '../../../../../../src/components/replay/view3d/scenery/warmup/geometryWarmup.js';

afterEach(() => vi.restoreAllMocks());

function fixture() {
  let target: WebGLRenderTarget | null = null;
  const render = vi.fn<(scene: Scene) => void>(), setRenderTarget = vi.fn((next: WebGLRenderTarget | null) => { target = next; });
  const compile = vi.fn((scene: Scene) => ({target, attributes: Object.keys((scene.children[0] as Mesh).geometry.attributes)}));
  const renderer = {getRenderTarget: () => target, setRenderTarget, render, compile} as unknown as WebGLRenderer;
  const root = new Group(), first = new BoxGeometry(), second = new BoxGeometry();
  root.add(new Mesh(first), new Mesh(first), new Mesh(second));
  return {renderer, root, render, setRenderTarget, compile, first, second};
}

const bytes = (geometry: BoxGeometry) => Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, geometry.index!.array.byteLength);

it('uploads each shared geometry once offscreen, passing its bytes to the slice and restoring the render target', async () => {
  const {renderer, root, render, setRenderTarget, first, second} = fixture();
  const geometries: unknown[] = [];
  render.mockImplementation(scene => { geometries.push((scene.children[0] as Mesh).geometry); });
  const slice = vi.fn((_bytes: number) => undefined), warmup = createGeometryWarmup(renderer);
  try {
    await warmup.upload(root, new PerspectiveCamera(), new AbortController().signal, slice);
    expect(geometries).toEqual([first, second]);
    expect(slice.mock.calls).toEqual([[bytes(first)], [bytes(second)]]);
    expect(setRenderTarget.mock.calls[2][0]?.width).toBe(1);
    expect(setRenderTarget.mock.calls[2][0]?.height).toBe(1);
    expect(renderer.getRenderTarget()).toBeNull();
    await warmup.upload(root, new PerspectiveCamera(), new AbortController().signal, slice);
    expect(render).toHaveBeenCalledTimes(2);
  } finally { warmup.dispose(); }
});

it('links its program when created, for its own target and for geometry with positions and normals', () => {
  const {renderer, compile} = fixture(), warmup = createGeometryWarmup(renderer);
  try {
    expect(compile).toHaveBeenCalledOnce();
    const linked = compile.mock.results[0].value as {target: WebGLRenderTarget | null; attributes: string[]};
    expect([linked.target?.width, linked.attributes, renderer.getRenderTarget()]).toEqual([1, ['position', 'normal'], null]);
  } finally { warmup.dispose(); }
});

/** A slice callback that does nothing. */
const noSlice = () => undefined;

it('restores the target after an upload error and does not upload canceled or disposed work', async () => {
  const {renderer, root, render} = fixture();
  const warmup = createGeometryWarmup(renderer), camera = new PerspectiveCamera();
  try {
    render.mockImplementation(() => { throw Error('upload failed'); });
    await expect(warmup.upload(root, camera, new AbortController().signal, noSlice)).rejects.toThrow('upload failed');
    expect(renderer.getRenderTarget()).toBeNull();
    render.mockClear();
    const abort = new AbortController(); abort.abort();
    await expect(warmup.upload(root, camera, abort.signal, noSlice)).rejects.toThrow();
    expect(render).not.toHaveBeenCalled();
    warmup.dispose();
    await warmup.upload(root, camera, new AbortController().signal, noSlice);
    expect(render).not.toHaveBeenCalled();
  } finally { warmup.dispose(); }
});