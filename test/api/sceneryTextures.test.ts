import { afterEach, expect, it, vi } from 'vitest';
import { createSceneryTextureReader, SCENERY_FILES } from '../../src/api/sceneryApi.js';

const hash = (n: number) => n.toString(16).padStart(64, '0');
const file = (n: number) => `${SCENERY_FILES}textures/${hash(n)}.ktx2.zst`;
const endpoint = '/api/data-plugin/scenery/texture-bundle';
afterEach(() => { vi.unstubAllGlobals(); });

it('batches distinct first-view textures up to the cap and keeps later streaming on individual URLs', async () => {
  const files = Array.from({length: 32}, (_, i) => file(i));
  const fetchMock = vi.fn<typeof fetch>(async url => {
    if (url !== endpoint) return new Response(new Uint8Array([42]));
    const data = new Uint8Array(32 * 5), view = new DataView(data.buffer);
    for (let i = 0; i < 32; i++) { view.setUint32(i * 4, 1, true); data[128 + i] = i; }
    return new Response(data);
  });
  vi.stubGlobal('fetch', fetchMock);
  let loading = true;
  const read = createSceneryTextureReader(new AbortController().signal, () => loading);
  const results = await Promise.all([read(file(0)), ...files.map(read), read(file(32))]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock).toHaveBeenCalledWith(endpoint, expect.objectContaining({method: 'POST', body: JSON.stringify(files.map((_, i) => hash(i)))}));
  expect(fetchMock).toHaveBeenCalledWith(file(32), expect.anything());
  expect(results.map(data => new Uint8Array(data)[0])).toEqual([0, ...files.map((_, i) => i), 42]);
  loading = false;
  await Promise.all([read(file(1)), read(file(2))]);
  expect(fetchMock.mock.calls.slice(2).map(([url]) => url)).toEqual([file(1), file(2)]);
});

it.each(['unavailable', 'truncated', 'trailing'])('falls back to individual files for an %s bundle', async failure => {
  const fetchMock = vi.fn<typeof fetch>(async url => {
    if (url !== endpoint) return new Response(url === file(2) ? 'two' : 'one');
    if (failure === 'unavailable') return new Response(null, {status: 404});
    const bytes = new Uint8Array(failure === 'truncated' ? 9 : 11);
    bytes[0] = bytes[4] = 1;
    return new Response(bytes);
  });
  vi.stubGlobal('fetch', fetchMock);
  const read = createSceneryTextureReader(new AbortController().signal, () => true);
  const files = await Promise.all([read(file(2)), read(file(1))]);
  expect(files.map(data => new TextDecoder().decode(data))).toEqual(['two', 'one']);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('cancels queued requests and never retries a cancelled batch', async () => {
  const controller = new AbortController();
  const fetchMock = vi.fn<typeof fetch>(async () => { controller.abort(); throw controller.signal.reason; });
  vi.stubGlobal('fetch', fetchMock);
  const read = createSceneryTextureReader(controller.signal, () => true);
  const pending = Promise.all([read(file(1)), read(file(2))]);
  await expect(pending).rejects.toMatchObject({name: 'AbortError'});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const queued = new AbortController();
  const one = createSceneryTextureReader(queued.signal, () => true)(file(3));
  queued.abort();
  await expect(one).rejects.toMatchObject({name: 'AbortError'});
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
