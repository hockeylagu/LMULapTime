import { loadClouds, unpackCloudMaps } from '../../shared/domain/scenery/cloudMaps.js';
import { readRoadHeight } from '../../shared/domain/scenery/roadHeight.js';
import { MAX_TEXTURE_BATCH, unpackTextureBundle } from '../../shared/domain/scenery/textureBundle.js';
import { SHA256 } from '../../shared/packageContract/strict.js';
import { sceneryHeightPath, sceneryRealRoadPath } from '../../shared/packageContract/paths.js';
import { realRoadBytes } from '../../shared/packageContract/scenery.js';
import type { SceneryChunkFile, SceneryLayoutPayload, SceneryLayoutResource } from '../../shared/types/scenes/scenery.js';
import { fetchBinary, fetchJson } from './apiClient.js';

/** Content-named scenery files: a chunk GLB at `<sha256>.glb.zst` and the KTX2 textures it names at `textures/<sha256>.ktx2.zst` beside it. */
export const SCENERY_FILES = '/api/data-plugin/scenery/files/';
const TEXTURES = `${SCENERY_FILES}textures/`, SUFFIX = '.ktx2.zst';

interface TextureRequest {
  url: string;
  resolve: (data: ArrayBuffer | Promise<ArrayBuffer>) => void;
  reject: (error: unknown) => void;
}

/** Coalesce the initial burst from one scenery loader. Its lifetime cancels both queued and in-flight requests. */
export function createSceneryTextureReader(signal: AbortSignal, loading: () => boolean) {
  const queue = new Map<string, TextureRequest[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async () => {
    clearTimeout(timer); timer = undefined;
    const hashes = [...queue.keys()], groups = [...queue.values()];
    queue.clear();
    if (hashes.length > 1) {
      try {
        const data = await fetchBinary('/api/data-plugin/scenery/texture-bundle', {
          method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(hashes), signal,
        });
        signal.throwIfAborted();
        const files = unpackTextureBundle(data, hashes.length);
        groups.forEach((group, i) => { for (const request of group) request.resolve(files[i]); });
        return;
      } catch {
        // An unavailable bundle or an unsupported concatenated frame must not strand the rest of the chunk.
      }
    }
    for (const group of groups) {
      if (signal.aborted) { for (const request of group) request.reject(signal.reason); continue; }
      const file = fetchBinary(group[0].url, {signal});
      for (const request of group) request.resolve(file);
    }
  };
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    for (const group of queue.values()) for (const request of group) request.reject(signal.reason);
    queue.clear();
  }, {once: true});

  return async (url: string): Promise<ArrayBuffer> => {
    signal.throwIfAborted();
    const hash = url.slice(TEXTURES.length, -SUFFIX.length);
    if (!loading() || !url.startsWith(TEXTURES) || !url.endsWith(SUFFIX) || !SHA256.test(hash)) return fetchBinary(url, {signal});
    return new Promise((resolve, reject) => {
      const group = queue.get(hash) ?? [];
      group.push({url, resolve, reject});
      queue.set(hash, group);
      if (queue.size === MAX_TEXTURE_BATCH) void flush();
      else timer ??= setTimeout(() => { void flush(); }, 3);
    });
  };
}
/** The URL of a package file under `scenery/` (the contract's path), which the files route serves from the package's scenery folder. */
const sceneryFile = (packagePath: string) => {
  if (!packagePath.startsWith('scenery/')) throw Error(`Not a scenery file: ${packagePath}`);
  return `${SCENERY_FILES}${packagePath.slice('scenery/'.length)}`;
};

/** Content-named cloud map files of the package's `rendering/` folder: `<sha256>.bin`, the decoded mip levels of one map, largest first. */
export const RENDERING_FILES = '/api/data-plugin/rendering/files/';

/** All distinct cloud map `.bin` files concatenated in `cloudMapFiles` order: fetched in one request alongside the layout JSON. */
const RENDERING_CLOUDS = '/api/data-plugin/rendering/clouds';

/**
 * The layout with its sky's cloud maps, its road height grid and its RealRoad point table read: the layout JSON names each file. The
 * grid is read before the scene starts, so a height a car or line takes from it is final (no refit as the scenery streams in).
 */
export async function fetchSceneryLayout(layoutKey: string, signal: AbortSignal): Promise<SceneryLayoutResource> {
  const [layout, cloudsBundle] = await Promise.all([
    fetchJson<SceneryLayoutPayload>(`/api/data-plugin/scenery/${encodeURIComponent(layoutKey)}`, { signal }),
    fetchBinary(RENDERING_CLOUDS, { signal, cache: 'default' }),
  ]);
  if (layout.layoutKey !== layoutKey) throw Error('3D scenery layout mismatch');
  const [heights, realRoad] = await Promise.all([
    fetchBinary(sceneryFile(sceneryHeightPath(layout.roadHeight.sha256)), { signal, cache: 'default' }),
    fetchBinary(sceneryFile(sceneryRealRoadPath(layout.realRoad.sha256)), { signal, cache: 'default' }),
  ]);
  // The layout's `byteLength` is the stored (zstd) file's: the decoded table's length follows from its counts.
  if (realRoad.byteLength !== realRoadBytes(layout.realRoad)) throw Error(`RealRoad table: ${realRoad.byteLength} bytes decoded, the layout's counts make ${realRoadBytes(layout.realRoad)}`);
  return {
    ...layout,
    sky: { ...layout.sky, clouds: loadClouds(layout.sky.clouds, unpackCloudMaps(layout.sky.clouds, new Uint8Array(cloudsBundle))) },
    roadHeightAt: readRoadHeight(layout.roadHeight, heights),
    // Little-endian, as every browser's typed arrays are.
    realRoadTable: new Uint32Array(realRoad),
  };
}

/**
 * One chunk's GLB bytes, which the browser decompresses from the stored zstd file (a truncated file fails its checksum there). Files never
 * change under their hash, so the browser may cache them.
 */
export function fetchSceneryChunk(chunk: SceneryChunkFile, signal: AbortSignal): Promise<ArrayBuffer> {
  return fetchBinary(`${SCENERY_FILES}${chunk.sha256}.glb.zst`, { signal, cache: 'default' });
}
