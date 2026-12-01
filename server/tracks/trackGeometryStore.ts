import type { PackagedTrackGeometry } from '../../shared/types/trackGeometry.js';
import { buildCenterlineSpatialIndex, type CenterlineSpatialIndex } from './trackProjection.js';

export type CachedTrackDefinition = PackagedTrackGeometry & { spatialIndex: CenterlineSpatialIndex };

/** Builds each layout's spatial index once from the package geometry; package files never change while the app runs. */
export class TrackGeometryStore {
  private readonly cache = new Map<string, CachedTrackDefinition>();

  public constructor(private readonly loadGeometry: (key: string) => PackagedTrackGeometry | null) {}

  public get(layoutKey: string): CachedTrackDefinition | null {
    if (!/^[a-z0-9_]+$/.test(layoutKey)) return null;
    const cached = this.cache.get(layoutKey);
    if (cached) return cached;
    const geometry = this.loadGeometry(layoutKey);
    if (!geometry) return null;
    const spatialIndex = buildCenterlineSpatialIndex(geometry.centerline);
    if (!(spatialIndex.totalLengthM > 0)) return null;
    const definition = { ...geometry, spatialIndex };
    this.cache.set(layoutKey, definition);
    return definition;
  }
}
