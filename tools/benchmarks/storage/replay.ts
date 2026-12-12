import type { StoredLapColumns, LapValue, LapColumn } from '../../../server/core/replay/lapColumnsCodec.js';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';
import { decodeLapColumns, encodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import { decodePoseRuns } from '../../../server/traffic/poseRuns.js';
import { resampleLapPoses } from '../../../server/traffic/racePoses.js';

interface BlobRow { blob: Buffer; runs: Buffer | null }
interface Info { id: number; filename: string; bytes: number }
type Metrics = Record<string, number>;

// Same binary codec in each frame. The first frame owns metadata, constants and map fields.
const map = ['timeSec', 'distM', 'x', 'z', 'rotY', 'speedKmh', 'inPit', 'inGarage', 'isTeleport'];
const motion = ['y', 'rotX', 'rotZ', 'brake', 'throttle', 'steerYaw', 'gear', 'wheelAngularSpeeds',
  'suspensionDeflections', 'tcActive', 'absActive', 'headlights', 'rainLight', 'pitLimiter', 'accelLatG', 'accelLonG'];
function split(lap: StoredLapColumns) {
  const groups: StoredLapColumns[] = [{ ...lap, columns: {} }, { pointsLength: lap.pointsLength, columns: {} }, { pointsLength: lap.pointsLength, columns: {} }];
  for (const [key, values] of Object.entries(lap.columns)) {
    groups[map.includes(key) ? 0 : motion.includes(key) ? 1 : 2].columns[key] = values;
  }
  return groups.map(group => encodeLapColumns(group));
}

function readGroups(frames: Buffer[], fields?: readonly string[]) {
  const first = decodeLapColumns(frames[0], fields);
  for (const block of frames.slice(1)) Object.assign(first.columns, decodeLapColumns(block, fields).columns);
  return first;
}

// Source-rate alternative to the disposable race projection. Retain every clock sample.
// One run index for the other channels ensures an input change at rest survives.
function same(a: LapValue | null, b: LapValue | null) {
  return Object.is(a, b) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
}

function compact({ columns: { timeSec, ...state }, ...meta}: StoredLapColumns) {
  assert.ok(timeSec);
  const starts: number[] = [];
  const values = Object.values(state);
  for (let i = 0; i < timeSec.length; i++) {
    if (i === 0 || values.some(v => !same(v[i], v[i - 1]))) starts.push(i);
  }
  const columns: Record<string, LapColumn> = { starts };
  for (const [k, v] of Object.entries(state)) columns[k] = starts.map(i => v[i]);
  return [encodeLapColumns({ ...meta, columns: { timeSec } }), encodeLapColumns({ pointsLength: starts.length, columns })];
}

function expand([clock, states]: Buffer[]) {
  const lap = decodeLapColumns(clock);
  const { starts, ...values } = decodeLapColumns(states).columns as Record<string, LapColumn> & { starts: number[] };
  for (const [key, v] of Object.entries(values)) {
    const column = new Array<LapValue | null>(lap.pointsLength);
    for (let j = 0; j < starts.length; j++) column.fill(v[j], starts[j], starts[j + 1] ?? lap.pointsLength);
    lap.columns[key] = column;
  }
  return lap;
}

// Frame directory: a UInt32LE length per frame, fixed order per candidate.
const size = (frames: Buffer[]) => frames.reduce((n, b) => n + 4 + b.length, 0);
const compressors: Record<string, [number, (bytes: Buffer) => Buffer]> = {
  br9: [9, zlib.brotliDecompressSync],
  br6: [6, zlib.brotliDecompressSync],
  zstd3: [3, zlib.zstdDecompressSync],
};
function trial(row: BlobRow, index: number) {
  const { blob, runs } = row;
  const result: Metrics = { bytes: blob.length, projection: runs?.length ?? 0 };
  function measure<T>(key: string, action: () => T): T {
    const start = performance.now();
    const value = action();
    result[key] = performance.now() - start;
    return value;
  }
  const lap = measure('fullMs', () => decodeLapColumns(blob));
  result.points = lap.pointsLength;
  const groups = measure('groupWriteMs', () => split(lap));
  result.groupBytes = size(groups);
  assert.deepStrictEqual(measure('groupFullMs', () => readGroups(groups)), lap);
  for (const [name, keys, n] of [['map', map, 1], ['motion', [...map, ...motion], 2]] as const) {
    const a = () => decodeLapColumns(blob, keys);
    const b = () => readGroups(groups.slice(0, n), keys);
    const order: [string, () => StoredLapColumns][] = [[name + 'Ms', a], [name + 'GroupMs', b]];
    if (index%2) order.reverse();
    const [left, right] = order.map(([key, fn]) => measure(key, fn));
    assert.deepStrictEqual(left, right);
    result[name + 'Bytes'] = size(groups.slice(0, n));
  }
  const raw = zlib.brotliDecompressSync(blob);
  const methods = Object.entries(compressors);
  for (let j = 0; j < methods.length; j++) {
    const [name, [level, decode]] = methods[(index + j)%methods.length];
    const bytes = measure(name + 'WriteMs', () => name === 'zstd3'
      ? zlib.zstdCompressSync(raw, { params: { [zlib.constants.ZSTD_c_compressionLevel]: level } })
      : zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: level, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }));
    result[name + 'Bytes'] = bytes.length;
    assert.ok(raw.equals(measure(name + 'InflateMs', () => decode(bytes))));
  }
  if (runs) {
    const frames = measure('compactWriteMs', () => compact(lap));
    result.compactBytes = size(frames);
    assert.deepStrictEqual(measure('expandMs', () => expand(frames)), lap);
    const sparse = measure('projectionMs', () => decodePoseRuns(runs));
    const dense = measure('resampleMs', () => resampleLapPoses(blob));
    assert.equal(sparse.count, dense.count);
    // The signed integer tick in the wire header represents both Math.ceil(-epsilon) and zero as 0.
    assert.equal(sparse.firstTick, dense.firstTick + 0);
    const width = dense.data.length / dense.count;
    for (let i = 0, k = 0; i < dense.count; i++) {
      if (sparse.runStarts![k + 1] === i) k++;
      for (let c = 0; c<width; c++) assert.ok(Object.is(dense.data[i * width + c], sparse.data[k * width + c]));
    }
  }
  return result;
}

function summarize(rows: Metrics[]) {
  const result: Record<string, { n: number; total: number; median: number; p95: number }> = {};
  for (const key of new Set(rows.flatMap(row => Object.keys(row)))) {
    const sorted = rows.map(r => r[key]).filter(Number.isFinite).sort((a, b) => a - b);
    const at = (p: number) => sorted[Math.ceil(sorted.length * p) - 1];
    result[key] = { n: sorted.length, total: sorted.reduce((a, b) => a + b, 0), median: at(.5), p95: at(.95) };
  }
  return result;
}

function sample<T>(rows: T[], n: number) {
  if (rows.length <= n) return rows;
  return Array.from({ length: n }, (_, i) => rows[Math.round(i * (rows.length - 1) / (n - 1))]);
}
mkdirSync('.cache/storage', { recursive: true });
const dir = mkdtempSync('.cache/storage/replay-');
const db = new Database('server/lmu_cache.db', { readonly: true, fileMustExist: true });
const load = db.transaction(() => {
  const rows = db.prepare<[], Info>('SELECT rowid id,filename,trajectory_bytes bytes FROM replay_trajectories ORDER BY trajectory_bytes,filename,rowid').all();
  const paths = new Map(db.prepare<[], { filename: string; file_path: string }>('SELECT filename,file_path FROM replay_metadata').all().map(r => [r.filename, existsSync(r.file_path)]));
  const projections = db.prepare<[], { id: number; bytes: number }>('SELECT t.rowid id,length(r.runs) bytes FROM race_pose_runs r JOIN replay_trajectories t ON t.filename=r.filename AND t.driver_slot=r.driver_slot AND t.lap_key=r.lap_key ORDER BY length(r.runs),t.rowid').all();
  const read = db.prepare<[number], BlobRow>('SELECT t.trajectory_br blob,r.runs FROM replay_trajectories t LEFT JOIN race_pose_runs r USING(filename,driver_slot,lap_key) WHERE t.rowid=?');
  const ids = new Set(projections.map(r => r.id));
  const regular = rows.filter(r => !ids.has(r.id));
  const select = (list: { id: number }[]) => list.map(r => read.get(r.id)!);
  const inventory = { total: rows.length, bytes: rows.reduce((sum, r) => sum + r.bytes, 0),
    sourceMissing: rows.filter(r => paths.get(r.filename) === false).length, projected: projections.length,
    projectedBytes: projections.reduce((sum, r) => sum + r.bytes, 0)};
  return { inventory, cohorts: {
    present: select(sample(regular.filter(r => paths.get(r.filename)), 80)),
    absent: select(sample(regular.filter(r => paths.get(r.filename) === false), 40)),
    repeated: select(sample(projections, 20)),
  } };
});
const { inventory, cohorts } = load();
db.close();
console.log(dir, inventory);
const report: Record<string, unknown> = { node: process.version, inventory };
for (const [name, rows] of Object.entries(cohorts)) {
  assert.ok(rows.length);
  const results = rows.map(trial);
  const summary = summarize(results);
  report[name] = summary;
  console.log(name, rows.length, summary.bytes.total);
  writeFileSync(join(dir, 'results.json'), JSON.stringify(report, null, 2));
}
