// Copied from LMUTrackPipeline/shared/contract/limits.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * Size ceilings of the scenery catalog parser. They bound what the app will read and shape no output, so they live outside the
 * scenery build stamp (pipeline/scenery/sceneryStamp.ts): raising one rebuilds no scene.
 * MAX_TEXTURES was 8192 until game 1.5, whose three new layouts took the catalog to 8696 textures (user 2026-12-08: "Yes, raise it").
 */
export const SCENERY_LIMITS = {irradianceProbes: 64, layouts: 100, chunks: 4096, textures: 16384, materials: 8192} as const;
