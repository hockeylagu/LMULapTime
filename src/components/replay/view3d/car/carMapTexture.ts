import { NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { MAX_ANISOTROPY } from '../scenery/materials/textureSource.js';

/** How a car map reads its texture: its colour role (`srgb`; unset keeps the file's), its UV set and its tiling. */
export interface MapUse { srgb?: boolean; channel?: number; repeat?: readonly [number, number] }

/**
 * A car material's textures: a copy of the KTX2 texture at a `textures/<sha256>.ktx2.zst` path, set up for `use` (`setUpMap`). The
 * maps of one path and use may share a copy (one GPU texture, sharpened once): a material frees its maps with it, so only materials
 * freed together share.
 */
export type CarMapTexture = (path: string, use: MapUse) => Texture;

/**
 * Sets a car map's texture up for `use`: repeat-wrapped (car UVs keep their native range, V in [-1, 0], which relies on the glTF
 * default REPEAT sampler; the KTX2 loader's clamp default pinned every lookup to the texture edge, a black car), anisotropic.
 */
export function setUpMap(copy: Texture, use: MapUse): Texture {
  copy.wrapS = RepeatWrapping; copy.wrapT = RepeatWrapping; copy.anisotropy = MAX_ANISOTROPY;
  if (use.srgb !== undefined) copy.colorSpace = use.srgb ? SRGBColorSpace : NoColorSpace;
  if (use.channel !== undefined) copy.channel = use.channel;
  if (use.repeat) copy.repeat.set(...use.repeat);
  copy.needsUpdate = true;
  return copy;
}
