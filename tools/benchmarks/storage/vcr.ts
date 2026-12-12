// Offline experiment. No writer for the application database and no production format changes.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { decodeLapColumns, encodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import type { ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import { SAFETY_CAR_CLASS } from '../../../shared/domain/vehicleMapping.js';
import { getStoredReplayFileInfo } from '../../../server/core/replay/dbReplayMetadataStore.js';
import { predict, predictVelocity, restore } from './vcrFields.js';
import { compress, inspect, packResiduals, unpackResiduals } from './vcrPacking.js';

interface Row { id: number; filename: string; bytes: number }
type Metrics = Record<string, number>;
const smoke = process.argv.includes('--smoke');
const direct = process.argv.includes('--direct');
const db = new Database('server/lmu_cache.db', { readonly: true, fileMustExist: true });
// Optional because dbstat walks overflow pages even on a multi-GB archive.
const storage = process.argv.includes('--pages') ? {
  allocation: db.prepare(`SELECT name,sum(pgsize) bytes,sum(unused) unused,sum(payload) payload
    FROM dbstat WHERE name LIKE '%replay%' OR name LIKE '%pose%' GROUP BY name ORDER BY bytes DESC`).all(),
  archives: db.prepare(`SELECT parser_version,count(*) rows,sum(points_count) samples,sum(trajectory_bytes) bytes,
    sum(length(source_path)+length(filename)) pathChars FROM replay_trajectories GROUP BY parser_version`).all(),
} : undefined;
const inventory = db.transaction(() => {
  const rows = db.prepare<[], Row>(`SELECT rowid id,filename,trajectory_bytes bytes
    FROM replay_trajectories INDEXED BY idx_replay_trajectory_bytes ORDER BY trajectory_bytes,filename,rowid`).all();
  const present = new Set<string>(), pace = new Set<number>();
  const find = db.prepare<[string, number], { id: number }>('SELECT rowid id FROM replay_trajectories WHERE filename=? AND driver_slot=?');
  for (const name of new Set(rows.map(r => r.filename))) {
    const file = getStoredReplayFileInfo(db, name);
    if (file && existsSync(file.file_path)) present.add(name);
    for (const car of file?.metadata.drivers ?? []) {
      if (car.carClass === SAFETY_CAR_CLASS && car.slot !== undefined) {
        for (const r of find.all(name, car.slot)) pace.add(r.id);
      }
    }
  }
  const runs = new Set(db.prepare<[], { id: number }>(`SELECT t.rowid id FROM race_pose_runs r
    JOIN replay_trajectories t ON t.filename=r.filename AND t.driver_slot=r.driver_slot AND t.lap_key=r.lap_key`).all().map(r => r.id));
  const classes: Record<string, Row[]> = { present: [], absent: [], repeated: [], pace: [] };
  for (const row of rows) {
    classes[pace.has(row.id) ? 'pace' : runs.has(row.id) ? 'repeated' : present.has(row.filename) ? 'present' : 'absent'].push(row);
  }
  const read = db.prepare<[number], { blob: Buffer }>('SELECT trajectory_br blob FROM replay_trajectories WHERE rowid=?');
  return Object.entries(classes).map(([name, list]) => {
    const n = Math.min(list.length, smoke ? 4 : name === 'pace' ? 8 : name === 'repeated' ? 24 : name === 'present' ? 192 : 96);
    // Midpoint of each equal-count bin, sorted by compressed size. No double counting.
    const chosen = Array.from({ length: n }, (_, i) => list[Math.floor((i + 0.5) * list.length / n)]);
    return { name, rows: list.length, bytes: list.reduce((sum, row) => sum + row.bytes, 0),
      recordings: new Set(chosen.map(r => r.filename)).size, blobs: chosen.map(row => read.get(row.id)!.blob) };
  });
});
const groups = inventory();
db.close();
mkdirSync('.cache/storage', { recursive: true });
const dir = mkdtempSync('.cache/storage/vcr-');
console.log(dir);

function benchmark(blob: Buffer, index: number) {
  const values: Metrics = { bytes: blob.length };
  function time<T>(key: string, fn: () => T) {
    const start = performance.now();
    const value = fn();
    values[key] = performance.now() - start;
    return value;
  }
  const original = time('fullReadMs', () => decodeLapColumns<ColumnarTrajectory>(blob));
  values.points = original.pointsLength;
  const raw = time('inflateMs', () => brotliDecompressSync(blob));
  const { header, offset } = inspect(raw);
  // Independently compressed parts rank costs; they are not additive within a Brotli frame.
  values.header = compress(raw.subarray(0, offset), 5).length;
  values.metadata = compress(Buffer.from(JSON.stringify(header.lap)), 5).length;
  let pos = offset;
  for (const { key, column } of header.columns) {
    const length = column.parts.reduce((a, b) => a + b, 0);
    values['field.' + key] = compress(raw.subarray(pos, pos + length), 5).length;
    pos += length;
  }
  assert.equal(pos, raw.length);
  const normal = time('recompressMs', () => compress(raw));
  assert.ok(brotliDecompressSync(normal).equals(raw));
  values.recompressed = normal.length;
  if (!direct) {
    const rice = time('riceWriteMs', () => packResiduals(raw));
    values.rice = rice.length;
    assert.ok(time('riceInflateMs', () => unpackResiduals(rice)).equals(raw));
  }
  const cases = direct ? ['baseline', 'zero', 'velocity', 'velocityCodes'] : ['baseline', 'speed', 'codes', 'directSpeed', 'world'];
  const map = ['x', 'z', 'timeSec', 'speedKmh', 'rotY', 'inPit', 'inGarage', 'isTeleport'];
  const race = [...map, 'y', 'rotX', 'rotZ', 'gear', 'brake', 'throttle', 'steerYaw', 'accelLonG', 'accelLatG',
    'suspensionDeflections', 'wheelAngularSpeeds', 'absActive', 'tcActive', 'headlights', 'rainLight', 'pitLimiter'];
  const motion = ['velocityLon', 'velocityLat', 'velocityLonError', 'velocityLatError'];
  for (let i = 0; i < cases.length; i++) {
    const name = cases[(i + index) % cases.length];
    const buffer = time(name + 'WriteMs', () => {
      if (name === 'baseline') return encodeLapColumns(original);
      if (name === 'zero') return encodeLapColumns(predict(original, false, false, false));
      if (direct) return encodeLapColumns(predictVelocity(original, name === 'velocityCodes'));
      return encodeLapColumns(predict(original, name !== 'speed', name === 'world' || name === 'directSpeed', name !== 'directSpeed'));
    });
    values[name] = buffer.length;
    const decoded = time(name + 'ReadMs', () => {
      const fields = decodeLapColumns<ColumnarTrajectory>(buffer);
      return name === 'baseline' ? fields : restore(fields);
    });
    assert.deepStrictEqual(decoded, original);
    for (const [label, keys] of [['Map', map], ['Race', race]] as const) {
      const fields = [...keys];
      if (!direct && name !== 'baseline' && name !== 'directSpeed') fields.push(...motion);
      if (label === 'Race') fields.push('accelLonGError', 'accelLatGError');
      const partial = time(name + label + 'Ms', () => restore(decodeLapColumns<ColumnarTrajectory>(buffer, fields)));
      for (const key of keys) assert.deepStrictEqual(partial.columns[key], original.columns[key]);
    }
    if (name === 'codes' || name === 'world') {
      const source = brotliDecompressSync(buffer);
      const packed = packResiduals(source);
      values[name + 'Rice'] = packed.length;
      assert.ok(unpackResiduals(packed).equals(source));
      const fast = compress(source, 6);
      values[name + 'Q6'] = fast.length;
      assert.ok(brotliDecompressSync(fast).equals(source));
    }
  }
  values.velocityRows = Number(Boolean(original.columns.velocityLon));
  values.negativeZeroRows = Number(Boolean(predict(original, false, false).negativeZero));
  return values;
}

const report: Record<string, unknown> = { node: process.version, direct, smoke, storage };
for (const { name, rows, bytes, recordings, blobs } of groups) {
  const results = blobs.map(benchmark);
  const summary: Record<string, { total: number; median: number; p95: number }> = {};
  for (const key of new Set(results.flatMap(r => Object.keys(r)))) {
    const sorted = results.map(row => row[key] ?? 0).sort((a, b) => a - b);
    const at = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
    summary[key] = { total: sorted.reduce((a, b) => a + b, 0), median: at(.5), p95: at(.95) };
  }
  report[name] = { rows, bytes, sample: blobs.length, recordings, summary };
  writeFileSync(join(dir, 'results.json'), JSON.stringify(report, null, 2));
  console.log(name, rows, bytes, 'sample', results.length,
    Object.fromEntries(Object.entries(summary).filter(([key]) => !key.includes('.') && !key.endsWith('Ms')).map(([key, m]) => [key, m.total])));
}
