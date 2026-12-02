// Copied from LMUTrackPipeline/shared/contract/paths.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * Where the files of a package are (docs/PACKAGE_FORMAT.md): every path the catalogs do not state because it is derived from a hash or a folder
 * name. The one place these rules are written. The track, scenery and car build stamps hash this file, so what changes no build output lives
 * elsewhere: the schema number in manifest.ts, the catalog file names in catalogFiles.ts (re-exported here).
 */

export {MANIFEST_FILE, PACKAGE_FILES} from './catalogFiles.js';

/** `tracks/<layoutKey>.json` */
export const trackLayoutPath = (layoutKey: string): string => `tracks/${layoutKey}.json`;

/** Scenery chunk GLB and texture (or start) file of a content hash. */
export const sceneryChunkPath = (sha256: string): string => `scenery/${sha256}.glb.zst`;
export const sceneryTexturePath = (sha256: string): string => `scenery/textures/${sha256}.ktx2.zst`;
/** Scenery road height grid of a content hash (raw little-endian, docs/SCENE_PACKAGE.md#road-height). */
export const sceneryHeightPath = (sha256: string): string => `scenery/heights/${sha256}.bin`;
/** Scenery RealRoad point table of a content hash (raw little-endian uint32, docs/SCENE_PACKAGE.md#realroad-elements). */
export const sceneryRealRoadPath = (sha256: string): string => `scenery/realroad/${sha256}.bin`;

/** Vehicle body GLB (exterior, interior or far), texture (or start) file and descriptor. */
export const bodyGlbPath = (sha256: string): string => `vehicles/${sha256}.glb.zst`;
export const bodyTexturePath = (sha256: string): string => `vehicles/textures/${sha256}.ktx2.zst`;
export const bodyDescriptorPath = (folder: string): string => `vehicles/bodies/${folder}.json`;
/** A texture path as the body descriptor writes it: relative to `vehicles/`. */
export const descriptorTexturePath = (sha256: string): string => `textures/${sha256}.ktx2.zst`;
/** Matches a descriptor-relative texture path. */
export const DESCRIPTOR_TEXTURE_PATH = /^textures\/[0-9a-f]{64}\.ktx2\.zst$/;
/** Vehicle body cockpit volume (raw 8-bit voxels) of a content hash, and the same path as the body descriptor writes it (relative to `vehicles/`). */
export const bodyVolumePath = (sha256: string): string => `vehicles/volumes/${sha256}.bin`;
export const descriptorVolumePath = (sha256: string): string => `volumes/${sha256}.bin`;
/** Matches a descriptor-relative volume path. */
export const DESCRIPTOR_VOLUME_PATH = /^volumes\/[0-9a-f]{64}\.bin$/;

/** One cloud map's decoded mips of the rendering profiles. */
export const RENDERING_FOLDER = 'rendering';
export const renderingBinPath = (sha256: string): string => `${RENDERING_FOLDER}/${sha256}.bin`;

/** Characters a layout key, a body folder name and a vehicle id may have. */
export const LAYOUT_KEY = /^[a-z0-9_]+$/;
export const BODY_FOLDER = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
