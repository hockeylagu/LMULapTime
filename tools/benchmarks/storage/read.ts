import type { DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';
import type { ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { decodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import { fromColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import { decompressJson } from '../../../server/core/dbCache.js';

interface Key { filename: string; lap_number: number }
// Fresh process per mode. Compare two live laps at a time, with SQLite lookup included.

const [dir, mode] = process.argv.slice(2);
assert.ok(['json', 'points', 'columns', 'selected'].includes(mode));
const db = new Database(join(dir, 'trial.db'), { readonly: true, fileMustExist: true });
const keys = db.prepare<[], Key>('SELECT filename,lap_number FROM baseline ORDER BY filename,lap_number').all();
const read = db.prepare<[string, number], { telemetry_br: Buffer }>(mode === 'json'
  ? 'SELECT telemetry_br FROM baseline WHERE filename=? AND lap_number=?'
  : 'SELECT telemetry_br FROM candidate WHERE filename=? AND lap_number=?');
const fields = ['timeSec', 'distM', 'x', 'z', 'speedKmh', 'brake', 'throttle'];
function load(key: Key) {
  const blob = read.get(key.filename, key.lap_number)!.telemetry_br;
  if (mode === 'json') return decompressJson(blob) as DuckDbLapTelemetry;
  const lap = decodeLapColumns<ColumnarTrajectory<DuckDbLapTelemetry>>(blob, mode === 'selected' ? fields : undefined);
  return mode === 'points' ? fromColumnarTrajectory(lap) : lap;
}
const times: number[] = [];
const baselineKiB = process.resourceUsage().maxRSS;
let samples = 0, checksum = 0;
for (let i = 0; i < keys.length; i += 2) {
  const start = performance.now();
  const pair = keys.slice(i, i + 2).map(load);
  for (const lap of pair) {
    const n = 'points' in lap ? lap.points.length : lap.pointsLength;
    samples += n;
    for (let j = 0; j < n; j++) checksum += Number('points' in lap ? lap.points[j].speedKmh : lap.columns.speedKmh?.[j] ?? lap.constants.speedKmh);
  }
  times.push(performance.now() - start);
}
db.close();
assert.ok(Number.isFinite(checksum) && samples>0);
times.sort((a, b) => a - b);
const at = (p: number) => times[Math.ceil(times.length * p) - 1];
const report = { mode, samples, checksum, pairs: times.length, medianMs: at(.5), p95Ms: at(.95),
  totalMs: times.reduce((a, b) => a + b, 0), baselineKiB, peakKiB: process.resourceUsage().maxRSS};
writeFileSync(join(dir, mode + '.json'), JSON.stringify(report, null, 2));
console.log(report);
