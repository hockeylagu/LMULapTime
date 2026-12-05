import zlib from 'node:zlib';
import { Database as DatabaseType } from 'better-sqlite3';
import type { RoadWaterSeries } from '../../replay/decode/replaySurface.js';

/**
 * Every this many snapshots one is stored whole; the others are stored as the XOR on the one before, so a read decodes at most this many
 * (Le Mans R1 53, 143 snapshots of 302 KB: well under 100 ms), and a road that changes little stores little.
 */
const WHOLE_EVERY = 20;

/** Brotli at its best: Le Mans R1 53 stores 1.65 MB at quality 11 (26 s to write), 1.75 MB at 10 (8 s), 1.96 MB at 9 (1 s). */
const brotli = (raw: Uint8Array): Buffer => zlib.brotliCompressSync(raw, {
  params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length },
});

function xorInto(target: Uint8Array, other: Uint8Array): void {
  for (let i = 0; i < target.length; i++) target[i] ^= other[i];
}

/** A replay's road water as its rows store it: each snapshot whole or as the XOR on the one before, compressed (`encodeRoadWater`). */
export interface EncodedRoadWater {
  elements: number;
  stepSec: number;
  rows: Array<{ whole: boolean; blob: Uint8Array }>;
}

/** Compresses a replay's road water for its rows: tens of seconds of CPU on a long wet race, so it runs on a worker (roadWaterBuild.ts). */
export function encodeRoadWater(series: RoadWaterSeries): EncodedRoadWater {
  const rows = series.snapshots.map((snapshot, index) => {
    const whole = index % WHOLE_EVERY === 0;
    const raw = whole ? snapshot : Uint8Array.from(snapshot);
    if (!whole) xorInto(raw, series.snapshots[index - 1]);
    return { whole, blob: brotli(raw) };
  });
  return { elements: series.elements, stepSec: series.stepSec, rows };
}

/** Replaces a replay's road water rows (replay_road_water) in one transaction. */
export function replaceRoadWater(db: DatabaseType, filename: string, water: EncodedRoadWater): void {
  db.transaction(() => {
    db.prepare('DELETE FROM replay_road_water WHERE filename = ?').run(filename);
    const insert = db.prepare(`
      INSERT INTO replay_road_water (filename, snapshot_index, time_sec, elements, is_delta, water_br) VALUES (?, ?, ?, ?, ?, ?)
    `);
    water.rows.forEach((row, index) => insert.run(filename, index, index * water.stepSec, water.elements, row.whole ? 0 : 1, row.blob));
  })();
}

/** The two stored snapshots around a session time: `t0` <= t < `t1`; at or past the last snapshot (or before the first) both are that one. */
export interface RoadWaterAround {
  elements: number;
  t0: number;
  t1: number;
  /** 4-bit packed water (`RoadWaterSeries.snapshots`) at t0 and at t1. */
  at0: Uint8Array;
  at1: Uint8Array;
}

/** The replay's road water around session time `timeSec`; null when the replay has none stored. */
export function readRoadWaterAround(db: DatabaseType, filename: string, timeSec: number): RoadWaterAround | null {
  const first = db.prepare('SELECT snapshot_index FROM replay_road_water WHERE filename = ? ORDER BY snapshot_index LIMIT 1')
    .get(filename) as { snapshot_index: number } | undefined;
  if (!first) return null;
  const before = db.prepare(`
    SELECT snapshot_index FROM replay_road_water WHERE filename = ? AND time_sec <= ? ORDER BY snapshot_index DESC LIMIT 1
  `).get(filename, timeSec) as { snapshot_index: number } | undefined;
  const k0 = before?.snapshot_index ?? first.snapshot_index;
  const after = before ? db.prepare(`
    SELECT snapshot_index FROM replay_road_water WHERE filename = ? AND snapshot_index > ? ORDER BY snapshot_index LIMIT 1
  `).get(filename, k0) as { snapshot_index: number } | undefined : undefined;
  const k1 = after?.snapshot_index ?? k0;
  const whole = db.prepare(`
    SELECT MAX(snapshot_index) k FROM replay_road_water WHERE filename = ? AND is_delta = 0 AND snapshot_index <= ?
  `).get(filename, k0) as { k: number | null };
  if (whole.k === null) throw Error(`Road water of ${filename} has no whole snapshot before ${k0}`);
  const rows = db.prepare(`
    SELECT snapshot_index, time_sec, elements, is_delta, water_br FROM replay_road_water
    WHERE filename = ? AND snapshot_index BETWEEN ? AND ? ORDER BY snapshot_index
  `).all(filename, whole.k, k1) as Array<{ snapshot_index: number; time_sec: number; elements: number; is_delta: number; water_br: Buffer }>;
  let current: Uint8Array | null = null, at0: Uint8Array | null = null, t0 = 0;
  for (const row of rows) {
    const raw = new Uint8Array(zlib.brotliDecompressSync(row.water_br));
    if (row.is_delta && current) xorInto(raw, current);
    current = raw;
    if (row.snapshot_index === k0) { at0 = raw; t0 = row.time_sec; }
  }
  const last = rows[rows.length - 1];
  if (!at0 || !current || last.snapshot_index !== k1) throw Error(`Road water of ${filename} misses a snapshot between ${whole.k} and ${k1}`);
  return { elements: last.elements, t0, t1: last.time_sec, at0, at1: current };
}
