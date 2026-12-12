import type { DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';
import type { ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { compressJson, decompressJson } from '../../../server/core/dbCache.js';
import { encodeLapColumns, decodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import { toColumnarTrajectory, fromColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';


interface NativeRow {
  filename: string;
  lap_number: number;
  telemetry_br: Buffer;
  points_count: number;
  cache_version: string;
  updated_at: number;
}
// Run from the repository root with node --import tsx. Only the disposable database receives writes.

mkdirSync('.cache/storage', { recursive: true });
const dir = mkdtempSync('.cache/storage/native-');
console.log(dir);
const source = new Database('server/lmu_cache.db', { readonly: true, fileMustExist: true });
const file = dir + '/trial.db';
const trial = new Database(file);
trial.pragma('journal_mode = WAL');
const times: Record<string, number[]> = {};
function measure<T>(key: string, action: () => T): T {
  const start = performance.now();
  const value = action();
  (times[key] ??= []).push(performance.now() - start);
  return value;
}
const columns = ['timeSec', 'distM', 'x', 'z', 'speedKmh', 'brake', 'throttle'];
let count = 0, points = 0, original = 0, candidate = 0;
try {
  const inserts = ['baseline', 'candidate'].map(table => {
    trial.exec(`CREATE TABLE ${table} (filename TEXT, lap_number INTEGER, points_count INTEGER,
      telemetry_br BLOB, cache_version TEXT, updated_at INTEGER, PRIMARY KEY(filename, lap_number))`);
    return trial.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, ?, ?, ?)`);
  });
  // Copy incrementally to bound memory, then release the original snapshot before any encoding.
  const sourceRows = source.prepare<[string, number], NativeRow>('SELECT * FROM telemetry_lap_cache WHERE cache_version = ? ORDER BY filename, lap_number LIMIT ?');
  trial.transaction(() => {
    for (const row of sourceRows.iterate('v13', process.argv.includes('--smoke') ? 4 : -1)) {
      inserts[0].run(row.filename, row.lap_number, row.points_count, row.telemetry_br, row.cache_version, row.updated_at);
    }
  })();
  source.close();
  const read = trial.prepare<[number], NativeRow>('SELECT * FROM baseline WHERE rowid=?');
  const ids = trial.prepare<[], { id: number }>('SELECT rowid AS id FROM baseline ORDER BY rowid').all();
  assert.ok(ids.length, 'This historical comparison requires v13 cache rows');
  for (const { id } of ids) {
    const row = read.get(id)!;
    const lap = measure('jsonRead', () => decompressJson(row.telemetry_br) as DuckDbLapTelemetry);
    // The existing adapter touches only points and passes metadata through unchanged.
    const packed = measure('columnWrite', () => encodeLapColumns(toColumnarTrajectory(lap)));
    const decoded = measure('columnRead', () => decodeLapColumns<ColumnarTrajectory<DuckDbLapTelemetry>>(packed));
    const restored = measure('materialize', () => fromColumnarTrajectory(decoded));
    times.fullRead ??= [];
    times.fullRead.push(times.columnRead.at(-1)! + times.materialize.at(-1)!);
    assert.deepStrictEqual(restored, lap);
    assert.equal(lap.points.length, row.points_count);
    const narrow = measure('selectedRead', () => decodeLapColumns(packed, columns));
    for (const key of columns) assert.deepStrictEqual(narrow.columns[key], decoded.columns[key]);
    if (count % 10 === 0) {
      measure('jsonWriteSubset', () => compressJson(lap));
      (times.columnWriteSubset ??= []).push(times.columnWrite.at(-1)!);
    }
    inserts[1].run(row.filename, row.lap_number, row.points_count, packed, 'v14', row.updated_at);
    points += lap.points.length;
    original += row.telemetry_br.length;
    candidate += packed.length;
    if (++count % 50 === 0) console.log({ count, points, original, candidate });
  }
  assert.ok(count > 0);
  const pages = trial.prepare('SELECT name,sum(pgsize) bytes FROM dbstat GROUP BY name').all();
  const stats = Object.fromEntries(Object.entries(times).map(([key, values]) => {
    values.sort((a, b) => a - b);
    const at = (p: number) => values[Math.ceil(values.length * p) - 1];
    return [key, { n: values.length, total: values.reduce((a, b) => a + b, 0), median: at(.5), p95: at(.95) }];
  }));
  const result = { node: process.version, count, points, original, candidate, pages, stats,
    walAtEnd: statSync(file + '-wal').size, processPeakKiB: process.resourceUsage().maxRSS};
  writeFileSync(dir + '/results.json', JSON.stringify(result, null, 2));
  console.log(result);
} finally {
  if (source.open) source.close();
  trial.close();
}
