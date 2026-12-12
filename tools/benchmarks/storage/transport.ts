import type { DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';
import type { ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, brotliCompressSync, constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { decodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import { fromColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import { decompressJson } from '../../../server/core/dbCache.js';

type NativeColumns = ColumnarTrajectory<DuckDbLapTelemetry>;
interface Header {
  info: Omit<NativeColumns, 'columns'>;
  layout: [string, number, boolean][];
}
interface Received { bytes: Buffer; received: unknown }
// In-process body benchmark, with no HTTP, fusion, rendering or persistent format changes.

// Float64 preserves values from both sources. Reserve NaN for missing values and keep
// booleans distinct from numbers. Encode tuples in FL, FR, RL, RR order.
function pack({ columns, ...info }: NativeColumns) {
  const parts: Buffer[] = [], layout: Header['layout'] = [];
  for (const [key, values] of Object.entries(columns)) {
    const example = values.find(v => v !== null);
    const width = Array.isArray(example) ? 4 : 1;
    const flag = typeof example === 'boolean';
    layout.push([key, width, flag]);
    const data = new Float64Array(width * values.length);
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v === null) data.fill(NaN, i * width, (i + 1) * width);
      else if (Array.isArray(v)) data.set(v, i * width);
      else data[i] = Number(v);
    }
    parts.push(Buffer.from(data.buffer));
  }
  const header = Buffer.from(JSON.stringify({ info, layout }));
  const prefix = Buffer.alloc(Math.ceil((header.length + 4) / 8) * 8);
  prefix.writeUInt32LE(header.length);
  header.copy(prefix, 4);
  return Buffer.concat([prefix, ...parts]);
}

function open(bytes: Buffer) {
  const n = bytes.readUInt32LE();
  const { info, layout } = JSON.parse(bytes.toString('utf8', 4, n + 4)) as Header;
  let offset = Math.ceil((n + 4) / 8) * 8;
  const views: Record<string, { data: Float64Array; width: number; flag: boolean }> = {};
  for (const [key, width, flag] of layout) {
    const data = new Float64Array(bytes.buffer, bytes.byteOffset + offset, width * info.pointsLength);
    views[key] = { data, width, flag };
    offset += data.byteLength;
  }
  assert.equal(offset, bytes.length);
  return { info, views };
}

function verify({ info, views }: ReturnType<typeof open>, { columns, ...meta }: NativeColumns) {
  assert.deepStrictEqual(info, meta);
  assert.deepStrictEqual(Object.keys(views), Object.keys(columns));
  for (const [key, { data, width, flag }] of Object.entries(views)) {
    const expected = columns[key];
    for (let i = 0; i < expected.length; i++) {
      for (let j = 0; j < width; j++) {
        const num = data[i * width + j];
        const actual = Number.isNaN(num) ? null : flag ? Boolean(num) : num;
        const value = expected[i];
        assert.ok(Object.is(actual, Array.isArray(value) ? value[j] : value));
      }
    }
  }
}

const dir = process.argv[2];
if (!dir) throw new Error('Pass the finished native benchmark directory');
const db = new Database(join(dir, 'trial.db'), { readonly: true, fileMustExist: true });
const rows = db.prepare<[], { id: number }>(`SELECT b.rowid id FROM baseline b JOIN candidate c USING(filename,lap_number)
  ORDER BY b.points_count,b.rowid`).all();
const read = db.prepare<[number], { json: Buffer; packed: Buffer }>('SELECT b.telemetry_br json,c.telemetry_br packed FROM baseline b JOIN candidate c USING(filename,lap_number) WHERE b.rowid=?');
const stats: Record<string, number[]> = {};
function time<T>(name: string, fn: () => T): T {
  const start = performance.now();
  const value = fn();
  (stats[name]??=[]).push(performance.now() - start);
  return value;
}
const count = Math.min(40, rows.length);
assert.ok(count >= 2);
for (let i = 0; i < count; i++) {
  const row = read.get(rows[Math.round(i * (rows.length - 1) / (count - 1))].id)!;
  // Compare the current consumer path, a storage-only change and a typed-array consumer.
  const cases: [string, () => Received][] = [
    ['json', () => {
      const bytes = Buffer.from(JSON.stringify(decompressJson(row.json)));
      return { bytes, received: JSON.parse(bytes.toString()) as unknown };
    }],
    ['columnsJson', () => {
      const bytes = Buffer.from(JSON.stringify(fromColumnarTrajectory(decodeLapColumns<NativeColumns>(row.packed))));
      return { bytes, received: JSON.parse(bytes.toString()) as unknown };
    }],
    ['columnsBinary', () => {
      const bytes = pack(decodeLapColumns<NativeColumns>(row.packed));
      return { bytes, received: open(bytes) };
    }],
  ];
  const results: Record<string, Received> = {};
  for (let j = 0; j < cases.length; j++) {
    const [label, fn] = cases[(i + j)%cases.length];
    results[label] = time(label, fn);
    (stats[label + 'Bytes']??=[]).push(results[label].bytes.length);
  }
  assert.deepStrictEqual(results.json.received, results.columnsJson.received);
  verify(results.columnsBinary.received as ReturnType<typeof open>, decodeLapColumns<NativeColumns>(row.packed));
  const raw = brotliDecompressSync(row.packed);
  for (const [label, level] of [['br9', 9], ['br6', 6], ['zstd3', 3]] as const) {
    const bytes = time(label + 'Write', () => label === 'zstd3' ? zstdCompressSync(raw, { params: { [constants.ZSTD_c_compressionLevel]: level } })
      : brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: level, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }));
    (stats[label + 'Bytes']??=[]).push(bytes.length);
    assert.ok(time(label + 'Inflate', () => label === 'zstd3'?zstdDecompressSync(bytes): brotliDecompressSync(bytes)).equals(raw));
  }
}
db.close();
const report: Record<string, unknown> = {};
for (const [key, values] of Object.entries(stats)) {
  values.sort((a, b) => a - b);
  const at = (p: number) => values[Math.ceil(p * values.length) - 1];
  report[key] = { n: count, median: at(.5), p95: at(.95), total: values.reduce((a, b) => a + b, 0) };
}
writeFileSync(join(dir, 'transport.json'), JSON.stringify(report, null, 2));
console.table(report);
