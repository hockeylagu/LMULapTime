import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayMetadata } from '../../../shared/types/index.js';
import { initDbSchema } from '../../../server/core/dbSchema.js';
import { readRoadWaterAround } from '../../../server/core/replay/dbRoadWaterStore.js';
import { OP_SURFACE_RESET, OP_SURFACE_UPDATE } from '../../../server/replay/decode/replaySurface.js';
import { refreshReplayRoadWater } from '../../../server/replay/roadWaterBuild.js';
import { dataPlugin } from '../../../server/plugins/dataPlugin.js';
import { resetPayload, updatePayload, writeSurfaceReplay } from './decode/surfaceFixture.js';

// The package's layouts, by a spy on the shared plugin: a module mock is skipped where another test file in the worker loaded it first.
const layouts = { elements: new Map<string, number>() };

const metadata = { trackVenue: 'Bahrain International Circuit', trackCourse: 'Outer Circuit', sceneDesc: '' } as ReplayMetadata;

describe('road water built with the laps', () => {
  let dir: string, db: Database.Database;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'road-water-'));
    db = new Database(':memory:');
    initDbSchema(db);
    layouts.elements.clear();
    vi.spyOn(dataPlugin, 'sceneryLayout').mockImplementation(layoutKey => {
      const elements = layouts.elements.get(layoutKey);
      return elements === undefined ? null : { realRoad: { elements } } as ReturnType<typeof dataPlugin.sceneryLayout>;
    });
  });
  afterEach(() => { vi.restoreAllMocks(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  it("stores the replay's water over the layout's element count, built on the worker", async () => {
    const file = path.join(dir, 'wet.Vcr');
    writeSurfaceReplay(file, [{ time: 1, op: OP_SURFACE_RESET, payload: resetPayload(0, 0, 0, 100) },
      { time: 40, op: OP_SURFACE_UPDATE, payload: updatePayload(2, 0, 170) }], 70);
    layouts.elements.set('bahrain_outer', 160);
    expect(await refreshReplayRoadWater(db, 'wet.Vcr', file, metadata)).toEqual({ status: 'stored', snapshots: 3 });
    const water = readRoadWaterAround(db, 'wet.Vcr', 45)!;
    expect([water.elements, water.t0, water.t1, water.at0[0], water.at1[0]]).toEqual([160, 30, 60, 0, 10 | (10 << 4)]);
  });

  it('stores nothing for a layout the package has no element count for', async () => {
    expect(await refreshReplayRoadWater(db, 'wet.Vcr', path.join(dir, 'missing.Vcr'), metadata))
      .toEqual({ status: 'skipped', reason: 'no RealRoad elements for layout bahrain_outer' });
    expect(readRoadWaterAround(db, 'wet.Vcr', 0)).toBeNull();
  });
});
