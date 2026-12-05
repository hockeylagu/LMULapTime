import type { Database } from 'better-sqlite3';
import type { ReplayMetadata } from '../../shared/types/index.js';
import { getCircuitSpecification } from '../../shared/domain/circuitSpecs.js';
import { FileIngestWorker } from '../core/ingest/fileIngestWorkerClient.js';
import { replaceRoadWater } from '../core/replay/dbRoadWaterStore.js';
import { dataPlugin } from '../plugins/dataPlugin.js';

export type RoadWaterOutcome = { status: 'stored'; snapshots: number } | { status: 'skipped'; reason: string };

/**
 * Builds and stores a replay's road water (replay_road_water) from its .Vcr, once its laps are stored: one pass over the file and the
 * compression run on a worker. The element count is the layout's RealRoad count from the data package; without a package the replay
 * keeps no water and its road draws dry.
 */
export async function refreshReplayRoadWater(db: Database, filename: string, filePath: string, metadata: ReplayMetadata): Promise<RoadWaterOutcome> {
  const { layoutKey } = getCircuitSpecification(metadata.trackVenue, metadata.trackCourse, metadata.sceneDesc, filename);
  const elements = dataPlugin.sceneryLayout(layoutKey)?.realRoad.elements;
  if (!elements) return { status: 'skipped', reason: `no RealRoad elements for layout ${layoutKey}` };
  const worker = new FileIngestWorker();
  try {
    const water = await worker.buildRoadWater(filePath, elements);
    replaceRoadWater(db, filename, water);
    return { status: 'stored', snapshots: water.rows.length };
  } finally {
    await worker.close();
  }
}
