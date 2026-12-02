// Copied from LMUTrackPipeline/shared/contract/catalogFiles.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * The fixed catalog files of a package (docs/PACKAGE_FORMAT.md, Manifest). Kept out of paths.ts, which the track, scenery and car build stamps
 * hash: adding a catalog file changes no track, scene or car, so it must not rebuild them (as the schema number lives in manifest.ts).
 */

/** The catalog files of every package, release or debug. These paths are constants of the schema: the manifest names none. */
export const PACKAGE_FILES = {tracks: 'tracks/index.json', vehicles: 'vehicles/index.json', logos: 'vehicles/logos.json', outlines: 'vehicles/outlines.json', setups: 'vehicles/setups.json', scenery: 'scenery/index.json', rendering: 'rendering/index.json'} as const;
export const MANIFEST_FILE = 'manifest.json';
