import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import { decodeLapColumns, encodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import { predict, predictVelocity, restore } from './vcrFields.js';

// All archived rows for one recording, including the pace car. No raw VCR required.
const direct = process.argv.includes('--direct');
const filename = process.argv.slice(2).find(arg => arg !== '--direct') ?? 'Daytona International Speedway Road Course R1 14.Vcr';
const source = new Database('server/lmu_cache.db', { readonly: true, fileMustExist: true });
const trial = new Database(':memory:');
try {
  const schema = `(filename TEXT NOT NULL, source_path TEXT, driver_slot INTEGER NOT NULL,
    lap_key INTEGER NOT NULL, file_mtime_ms INTEGER NOT NULL, file_size_bytes INTEGER NOT NULL,
    parser_version TEXT NOT NULL, points_count INTEGER NOT NULL, trajectory_br BLOB NOT NULL,
    trajectory_bytes INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(filename,driver_slot,lap_key))`;
  const tables = ['original', 'candidate'];
  for (const name of tables) {
    trial.exec(`CREATE TABLE ${name} ${schema};
      CREATE INDEX bytes_${name} ON ${name}(filename,trajectory_bytes)`);
  }
  const read = source.prepare<[string], { filename: string }>(
    'SELECT * FROM replay_trajectories WHERE filename=? ORDER BY driver_slot,lap_key');
  const copy = trial.prepare(`INSERT INTO original VALUES (@filename,@source_path,@driver_slot,@lap_key,
    @file_mtime_ms,@file_size_bytes,@parser_version,@points_count,@trajectory_br,@trajectory_bytes,@updated_at)`);
  trial.transaction(() => {
    for (const row of read.iterate(filename)) copy.run(row);
  })();
  source.close();
  const ids = trial.prepare<[], { id: number }>('SELECT rowid id FROM original ORDER BY rowid').all();
  assert.ok(ids.length, 'No replay rows found');
  const get = trial.prepare<[number], { blob: Buffer }>('SELECT trajectory_br blob FROM original WHERE rowid=?');
  const save = trial.prepare(`INSERT INTO candidate SELECT filename,source_path,driver_slot,lap_key,file_mtime_ms,
    file_size_bytes,parser_version,points_count,?,?,updated_at FROM original WHERE rowid=?`);
  const verify = trial.prepare<[number], { blob: Buffer }>('SELECT trajectory_br blob FROM candidate WHERE rowid=?');
  let points = 0, before = 0, after = 0, larger = 0, originalMs = 0, candidateMs = 0, encodeMs = 0;
  for (const { id } of ids) {
    const start = performance.now();
    const original = get.get(id)!.blob;
    const lap = decodeLapColumns<ColumnarTrajectory>(original);
    const decoded = performance.now();
    const packed = encodeLapColumns(direct ? predictVelocity(lap, false) : predict(lap, true, true));
    encodeMs += performance.now() - decoded;
    save.run(packed, packed.length, id);
    const check = performance.now();
    const result = restore(decodeLapColumns<ColumnarTrajectory>(verify.get(id)!.blob));
    candidateMs += performance.now() - check;
    originalMs += decoded - start;
    assert.deepStrictEqual(result, lap);
    points += lap.pointsLength;
    before += original.length;
    after += packed.length;
    if (packed.length > original.length) larger++;
    if (id % 200 === 0) console.log({ id, points, before, after });
  }
  const pages = trial.prepare('SELECT name,sum(pgsize) bytes,sum(unused) unused FROM dbstat GROUP BY name').all();
  const report = { direct, rows: ids.length, points, before, after, larger, originalMs, candidateMs, encodeMs, pages };
  mkdirSync('.cache/storage', { recursive: true });
  const dir = mkdtempSync('.cache/storage/session-');
  writeFileSync(join(dir, 'results.json'), JSON.stringify(report, null, 2));
  console.log(dir, report);
} finally {
  trial.close();
  if (source.open) source.close();
}
