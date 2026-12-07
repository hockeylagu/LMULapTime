import type { SceneryClouds as PackageClouds } from '../../packageContract/index.js';
import { renderingBinPath, type CloudMapFile } from '../../packageContract/index.js';
import type { SceneryClouds } from '../../types/scenes/clouds.js';

/** The mip levels of a cloud map from its file: level `i` starts after the `mipByteLengths` before it (docs/PACKAGE_FORMAT.md, Rendering). */
export function cloudMapLevels(map: CloudMapFile, bytes: Uint8Array): Uint8Array[] {
  if (bytes.byteLength !== map.byteLength) throw Error(`Cloud map file ${map.sha256}: ${bytes.byteLength} bytes, expected ${map.byteLength}`);
  let at = 0;
  return map.mipByteLengths.map(length => { const level = bytes.slice(at, at + length); at += length; return level; });
}

/** Every distinct file the cloud field's maps name, by `rendering/<sha256>.bin` path. */
export function cloudMapFiles(clouds: PackageClouds): Map<string, CloudMapFile> {
  const files = new Map<string, CloudMapFile>();
  for (const map of [...Object.values(clouds.maps), ...Object.values(clouds.lightMaps)]) files.set(renderingBinPath(map.sha256), map);
  return files;
}

/** Slices a single concatenated cloud-map bundle back into the `cloudMapFiles` map, in the same deterministic order. */
export function unpackCloudMaps(clouds: PackageClouds, bundle: Uint8Array): Map<string, Uint8Array> {
  const files = cloudMapFiles(clouds), result = new Map<string, Uint8Array>();
  let at = 0;
  for (const [filePath, map] of files) {
    if (at + map.byteLength > bundle.byteLength) throw Error(`Incomplete cloud map bundle at ${filePath}`);
    result.set(filePath, bundle.subarray(at, at + map.byteLength));
    at += map.byteLength;
  }
  if (at !== bundle.byteLength) throw Error(`Cloud map bundle: ${bundle.byteLength} bytes, expected ${at}`);
  return result;
}

/** The cloud field with its maps' mip bytes read from `files` (the content of each `cloudMapFiles` path). */
export function loadClouds(clouds: PackageClouds, files: ReadonlyMap<string, Uint8Array>): SceneryClouds {
  const levels = (map: CloudMapFile) => {
    const bytes = files.get(renderingBinPath(map.sha256));
    if (!bytes) throw Error(`Cloud map file ${map.sha256} was not loaded`);
    return cloudMapLevels(map, bytes);
  };
  return {
    ...clouds,
    maps: Object.fromEntries(Object.entries(clouds.maps).map(([key, map]) => [key, { width: map.width, height: map.height, mips: levels(map) }])),
    lightMaps: Object.fromEntries(Object.entries(clouds.lightMaps).map(([key, map]) => [key, { width: map.width, height: map.height, channels: map.channels, mips: levels(map) }])),
  };
}
