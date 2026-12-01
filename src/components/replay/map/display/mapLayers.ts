import type { TrackBoundaryGeometry, TrackMapSurfaces } from '../../../../../shared/types/trackGeometry.js';
import { MAP_COLORS } from '../../../../utils/themeColors.js';

export const DEFAULT_MAP_LAYERS = {
  road: true, kerb: true, brakeMarkers: false,
  brakeDistance: true, brakeAds: true, brakeDigi: true,
  // `runoff` shows every surface outside the track: paved runoff, painted apron, gravel, grass and other roads.
  pit: false, centerline: false, runoff: false,
  // `turns` shows the Corners layer; `officialTurns` switches it from the class's sequences to the official turns.
  sectors: true, turns: true, officialTurns: false, startFinish: true,
};
export type MapLayers = typeof DEFAULT_MAP_LAYERS;
export type MapLayerKey = keyof MapLayers;
/** Surface kinds shown by the runoff toggle; colour tells them apart, so they share one checkbox. */
export const RUNOFF_SURFACES = ['runoff', 'otherRoad', 'apron', 'gravel', 'grass'] as const;
export type RunoffSurface = typeof RUNOFF_SURFACES[number];
/** Colour key shown under the runoff toggle for the kinds a layout has. */
export const RUNOFF_LEGEND = [
  { key: 'runoff', label: 'Paved runoff', color: MAP_COLORS.runoffSurface },
  { key: 'apron', label: 'Painted apron', color: MAP_COLORS.apronSurface },
  { key: 'gravel', label: 'Gravel', color: MAP_COLORS.gravelSurface },
  { key: 'grass', label: 'Grass', color: MAP_COLORS.grassSurface },
  { key: 'otherRoad', label: 'Other roads', color: MAP_COLORS.outerRoadSurface },
] as const satisfies ReadonlyArray<{ key: RunoffSurface; label: string; color: string }>;
export const MAP_LAYER_LABELS: Record<Exclude<MapLayerKey, 'brakeDistance' | 'brakeAds' | 'brakeDigi' | 'officialTurns'>, string> = {
  road: 'Active track', kerb: 'Kerbs', runoff: 'Runoff and other roads', pit: 'Pit lane',
  startFinish: 'Start / finish line', sectors: 'Sector markers', turns: 'Corners', centerline: 'Centerline guide',
  brakeMarkers: 'Braking markers',
};

export type CornerLayerKind = 'sequences' | 'official';

/**
 * What the Corners layer draws (driver, 2026-11-19: one layer, never both at once): the class's sequences, or the
 * official turns when switched to them; the other kind when the chosen one is unavailable, nothing when neither is.
 */
export function cornerLayerKind(layers: MapLayers, available: { sequences: boolean; official: boolean }): CornerLayerKind | null {
  if (!layers.turns) return null;
  if (layers.officialTurns && available.official) return 'official';
  if (available.sequences) return 'sequences';
  return available.official ? 'official' : null;
}
export const MAP_LAYERS_STORAGE_KEY = 'lmu-map-layers-v1';

export function readMapLayers(): MapLayers {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(MAP_LAYERS_STORAGE_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return { ...DEFAULT_MAP_LAYERS };
    const result = { ...DEFAULT_MAP_LAYERS };
    for (const key of Object.keys(result) as MapLayerKey[]) {
      if (key in value && typeof value[key as keyof typeof value] === 'boolean') {
        result[key] = value[key as keyof typeof value] as boolean;
      }
    }
    return result;
  } catch { return { ...DEFAULT_MAP_LAYERS }; }
}

export function activeTrackBounds(geometry: TrackBoundaryGeometry | null | undefined) {
  const points = [...(geometry?.leftBoundary ?? []), ...(geometry?.rightBoundary ?? []), ...(geometry?.centerline ?? [])];
  if (!points.length) return undefined;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ, spanX: maxX - minX, spanZ: maxZ - minZ };
}

/** Raised kerbs follow the Kerbs toggle; other roads' kerbs also need the runoff layer, which shows other roads. */
export function surfaceLayerVisible(kind: keyof TrackMapSurfaces, layers: MapLayers): boolean {
  switch (kind) {
    case 'road': case 'kerb': case 'pit': return layers[kind];
    case 'raisedKerb': return layers.kerb;
    case 'otherRoadKerb': return layers.kerb && layers.runoff;
    case 'runoff': case 'otherRoad': case 'apron': case 'gravel': case 'grass': return layers.runoff;
  }
}

export function visibleSurfacePoints(surfaces: TrackMapSurfaces | undefined, layers: MapLayers): Array<[number, number]> {
  if (!surfaces) return [];
  return (['road', 'kerb', 'raisedKerb', 'otherRoadKerb', 'runoff', 'apron', 'gravel', 'grass', 'pit', 'otherRoad'] as const)
    .flatMap(key => surfaceLayerVisible(key, layers) ? (surfaces[key] ?? []).flatMap(polygon => polygon.flat()) : []);
}
