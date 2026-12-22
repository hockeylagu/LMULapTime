import { fetchJson } from './apiClient.js';
import { parseTrackBoundaryGeometry } from '../../shared/domain/trackGeometry.js';
import type { TrackBoundaryGeometry } from '../../shared/types/trackGeometry.js';
import type { PluginTrackResource } from '../../shared/types/dataPlugin.js';

export function getTrackOutlineUrl(layoutKey: string): string {
  return `/track-outlines/${encodeURIComponent(layoutKey)}.svg`;
}

/** Loads the active local package's track: metric geometry with its map `surfaces` and `brakeMarkers`; null when no package covers it. */
export async function loadTrackBoundaryGeometry(layoutKey: string): Promise<TrackBoundaryGeometry | null> {
  const resource = await fetchJson<PluginTrackResource | null>(`/api/data-plugin/tracks/${encodeURIComponent(layoutKey)}`, { cache: 'no-cache' });
  return resource && parseTrackBoundaryGeometry(resource.geometry, layoutKey);
}
