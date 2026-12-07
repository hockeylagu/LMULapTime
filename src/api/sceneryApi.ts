import { cloudMapFiles, loadClouds } from '../../shared/domain/scenery/cloudMaps.js';
import { readRoadHeight } from '../../shared/domain/scenery/roadHeight.js';
import { sceneryHeightPath, sceneryRealRoadPath } from '../../shared/packageContract/paths.js';
import { realRoadBytes } from '../../shared/packageContract/scenery.js';
import type { SceneryChunkFile, SceneryLayoutPayload, SceneryLayoutResource } from '../../shared/types/scenes/scenery.js';
import { fetchBinary, fetchJson } from './apiClient.js';

/** Content-named scenery files: a chunk GLB at `<sha256>.glb.zst` and the KTX2 textures it names at `textures/<sha256>.ktx2.zst` beside it. */
export const SCENERY_FILES = '/api/data-plugin/scenery/files/';
/** The URL of a package file under `scenery/` (the contract's path), which the files route serves from the package's scenery folder. */
const sceneryFile = (packagePath: string) => {
  if (!packagePath.startsWith('scenery/')) throw Error(`Not a scenery file: ${packagePath}`);
  return `${SCENERY_FILES}${packagePath.slice('scenery/'.length)}`;
};

/** Content-named cloud map files of the package's `rendering/` folder: `<sha256>.bin`, the decoded mip levels of one map, largest first. */
export const RENDERING_FILES = '/api/data-plugin/rendering/files/';

/**
 * The layout with its sky's cloud maps, its road height grid and its RealRoad point table read: the layout JSON names each file. The
 * grid is read before the scene starts, so a height a car or line takes from it is final (no refit as the scenery streams in).
 */
export async function fetchSceneryLayout(layoutKey: string, signal: AbortSignal): Promise<SceneryLayoutResource> {
  const layout = await fetchJson<SceneryLayoutPayload>(`/api/data-plugin/scenery/${encodeURIComponent(layoutKey)}`, { signal });
  if (layout.layoutKey !== layoutKey) throw Error('3D scenery layout mismatch');
  const files = cloudMapFiles(layout.sky.clouds);
  const [maps, heights, realRoad] = await Promise.all([
    Promise.all([...files].map(async ([path, map]) => {
      const file = await fetchBinary(`${RENDERING_FILES}${map.sha256}.bin`, { signal, cache: 'default' });
      if (file.byteLength !== map.byteLength) throw Error(`Incomplete cloud map ${path}`);
      return [path, new Uint8Array(file)] as const;
    })),
    fetchBinary(sceneryFile(sceneryHeightPath(layout.roadHeight.sha256)), { signal, cache: 'default' }),
    fetchBinary(sceneryFile(sceneryRealRoadPath(layout.realRoad.sha256)), { signal, cache: 'default' }),
  ]);
  // The layout's `byteLength` is the stored (zstd) file's: the decoded table's length follows from its counts.
  if (realRoad.byteLength !== realRoadBytes(layout.realRoad)) throw Error(`RealRoad table: ${realRoad.byteLength} bytes decoded, the layout's counts make ${realRoadBytes(layout.realRoad)}`);
  return {
    ...layout, sky: { ...layout.sky, clouds: loadClouds(layout.sky.clouds, new Map(maps)) }, roadHeightAt: readRoadHeight(layout.roadHeight, heights),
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
