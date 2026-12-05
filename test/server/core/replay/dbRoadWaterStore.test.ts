import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { encodeRoadWater, readRoadWaterAround, replaceRoadWater } from '../../../../server/core/replay/dbRoadWaterStore.js';

const name = 'Circuit de la Sarthe R1 53.Vcr';
/** Snapshot k: every byte k (k â‰¤ 255), the last byte k Ã— 3 so neighbours differ. */
const snapshot = (k: number, bytes = 5) => Uint8Array.from({length: bytes}, (_, i) => i === bytes - 1 ? (k * 3) & 255 : k);

describe('road water store', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = new Database(':memory:');
    initDbSchema(db);
  });

  it('round-trips every snapshot through whole and delta rows, and replaces a replay\'s rows', () => {
    replaceRoadWater(db, name, encodeRoadWater({elements: 9, stepSec: 30, snapshots: Array.from({length: 45}, (_, k) => snapshot(k + 1))}));
    const rows = db.prepare('SELECT is_delta, time_sec FROM replay_road_water WHERE filename = ? ORDER BY snapshot_index').all(name) as Array<{ is_delta: number; time_sec: number }>;
    expect(rows).toHaveLength(45);
    expect(rows.flatMap((row, k) => row.is_delta ? [] : [k])).toEqual([0, 20, 40]);
    for (let k = 0; k < 45; k++) {
      const read = readRoadWaterAround(db, name, k * 30 + 5);
      expect(read?.at0).toEqual(snapshot(k + 1));
      if (k < 44) expect(read?.at1).toEqual(snapshot(k + 2));
    }
    replaceRoadWater(db, name, encodeRoadWater({elements: 9, stepSec: 30, snapshots: [snapshot(0)]}));
    expect(db.prepare('SELECT COUNT(*) n FROM replay_road_water WHERE filename = ?').get(name)).toEqual({n: 1});
  });

  it('reads the two snapshots around a time: t0 <= t < t1, both the last at or past it', () => {
    replaceRoadWater(db, name, encodeRoadWater({elements: 9, stepSec: 30, snapshots: [snapshot(1), snapshot(2), snapshot(3)]}));
    expect(readRoadWaterAround(db, name, 0)).toEqual({elements: 9, t0: 0, t1: 30, at0: snapshot(1), at1: snapshot(2)});
    expect(readRoadWaterAround(db, name, 29.9)).toMatchObject({t0: 0, t1: 30});
    expect(readRoadWaterAround(db, name, 30)).toMatchObject({t0: 30, t1: 60, at0: snapshot(2), at1: snapshot(3)});
    expect(readRoadWaterAround(db, name, 60)).toMatchObject({t0: 60, t1: 60, at0: snapshot(3), at1: snapshot(3)});
    expect(readRoadWaterAround(db, name, 5000)).toMatchObject({t0: 60, t1: 60});
  });

  it('serves a dry replay\'s one snapshot at every time, and nothing for a replay without rows', () => {
    replaceRoadWater(db, name, encodeRoadWater({elements: 9, stepSec: 30, snapshots: [new Uint8Array(5)]}));
    expect(readRoadWaterAround(db, name, 1234)).toEqual({elements: 9, t0: 0, t1: 0, at0: new Uint8Array(5), at1: new Uint8Array(5)});
    expect(readRoadWaterAround(db, 'other.Vcr', 0)).toBeNull();
  });
});
