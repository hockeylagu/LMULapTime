import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, copyFileSync, constants, createReadStream, mkdirSync, mkdtempSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import Database from 'better-sqlite3';
import { snapshotDatabase } from '../endpointHarness.js';
import { DUCKDB_TELEMETRY_CACHE_VERSION, decompressJson } from '../../../server/core/dbCache.js';
import { decodeLapColumns, encodeLapColumns } from '../../../server/core/replay/lapColumnsCodec.js';
import { fromColumnarTrajectory, toColumnarTrajectory, type ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import type { DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';
import { recordingState } from '../../../server/telemetry/telemetrySource.js';

type Db = Database.Database;
interface Row {
  filename: string;
  lap_number: number;
  points_count: number;
  updated_at: number;
  cache_version: string;
  telemetry_br: Buffer;
}

function unpack(row: Row) {
  if (row.cache_version === 'v13') return decompressJson(row.telemetry_br) as DuckDbLapTelemetry;
  assert.equal(row.cache_version, 'v14');
  return fromColumnarTrajectory(decodeLapColumns<ColumnarTrajectory<DuckDbLapTelemetry>>(row.telemetry_br));
}

function convert(db: Db, limit: number) {
  const ids = db.prepare<[number], { id: number }>("SELECT rowid id FROM telemetry_lap_cache WHERE cache_version='v13' ORDER BY rowid LIMIT ?").all(limit);
  const get = db.prepare<[number], Row>('SELECT * FROM telemetry_lap_cache WHERE rowid=?');
  const save = db.prepare("UPDATE telemetry_lap_cache SET telemetry_br=?,cache_version=? WHERE rowid=? AND cache_version='v13' AND telemetry_br=?");
  for (const { id } of ids) {
    const row = get.get(id)!;
    const lap = decompressJson(row.telemetry_br) as DuckDbLapTelemetry;
    assert.equal(lap.points.length, row.points_count);
    const blob = encodeLapColumns(toColumnarTrajectory(lap));
    assert.equal(save.run(blob, DUCKDB_TELEMETRY_CACHE_VERSION, id, row.telemetry_br).changes, 1);
    assert.deepStrictEqual(unpack(get.get(id)!), lap);
  }
  return ids.length;
}

function exerciseFailures(db: Db, knownFile: string) {
  const first = db.prepare<[], Row>("SELECT * FROM telemetry_lap_cache WHERE cache_version='v13' ORDER BY rowid LIMIT 1").get()!;
  assert.ok(first);
  // Force SQLITE_FULL without exhausting the host volume.
  const limited = new Database(':memory:');
  try {
    limited.exec(`CREATE TABLE telemetry_lap_cache(filename,lap_number,points_count,telemetry_br,updated_at,cache_version);
      CREATE TABLE disk_probe(payload);
      CREATE TRIGGER exhaust_space AFTER UPDATE ON telemetry_lap_cache
      BEGIN INSERT INTO disk_probe VALUES(zeroblob(8388608)); END;`);
    limited.prepare('INSERT INTO telemetry_lap_cache VALUES(@filename,@lap_number,@points_count,@telemetry_br,@updated_at,@cache_version)').run(first);
    limited.pragma('max_page_count = ' + String(limited.pragma('page_count', { simple: true })));
    assert.throws(() => convert(limited, 1), { code: 'SQLITE_FULL' });
    assert.deepStrictEqual(limited.prepare('SELECT * FROM telemetry_lap_cache').get(), first);
    limited.exec('DROP TRIGGER exhaust_space');
    limited.pragma('max_page_count = 2147483646');
    assert.equal(convert(limited, 1), 1);
  } finally {
    limited.close();
  }
  // Use absent and changed catalog signatures without touching the source recordings.
  for (const state of ['missing', 'changed']) {
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE telemetry_metadata SET file_path=?, file_size_bytes=-1 WHERE filename=?')
        .run(state === 'missing' ? '' : knownFile, first.filename);
      const source = db.prepare<[string], Parameters<typeof recordingState>[0]>('SELECT file_path filePath,file_size_bytes fileSizeBytes,file_mtime_ms mtimeMs FROM telemetry_metadata WHERE filename=?').get(first.filename)!;
      assert.equal(recordingState(source), state);
      assert.equal(convert(db, 1), 1);
    } finally {
      db.exec('ROLLBACK');
    }
  }
}

function size(db: Db) {
  return { pages: db.pragma('page_count', { simple: true }), pageBytes: db.pragma('page_size', { simple: true }),
    freePages: db.pragma('freelist_count', { simple: true }), schema: db.pragma('schema_version', { simple: true }),
    user: db.pragma('user_version', { simple: true }) };
}

async function checksum(file: string) {
  const hash = createHash('sha256');
  for await (const block of createReadStream(file)) {
    assert.ok(Buffer.isBuffer(block));
    hash.update(block);
  }
  return hash.digest('hex');
}

assert.equal(DUCKDB_TELEMETRY_CACHE_VERSION, 'v14');
mkdirSync('.cache/storage', { recursive: true });
const dir = mkdtempSync('.cache/storage/migration-');
const backup = join(dir, 'backup.db'), staged = join(dir, 'stage.db'), compact = join(dir, 'compact.db');
const published = join(dir, 'published.db');
console.log(dir);
await snapshotDatabase('server/lmu_cache.db', backup);
const originalHash = await checksum(backup);
copyFileSync(backup, staged, constants.COPYFILE_EXCL);
const open = (path: string, readonly = false) => new Database(path, { fileMustExist: true, readonly });
const trial = open(staged);
const before = size(trial);
try {
  assert.equal(trial.pragma('journal_mode', { simple: true }), 'wal');
  exerciseFailures(trial, backup);
  assert.equal(convert(trial, 1), 1);
} finally {
  trial.close();
}
// Restart with one committed row. Do not use a cursor or assume remaining rows are contiguous.
const resumed = open(staged);
let converted = 0;
let beforeVacuum;
try {
  converted = 1 + convert(resumed, -1);
  assert.equal(convert(resumed, -1), 0);
  resumed.pragma('wal_checkpoint(TRUNCATE)');
  beforeVacuum = size(resumed);
  console.log({ converted, before, staged: beforeVacuum });
  resumed.prepare('VACUUM INTO ?').run(compact);
} finally {
  resumed.close();
}
console.log('Compacted');
// Hash the unchanged tables in storage order. Include rowids because session ranks use them.
function manifest(db: Db) {
  const schema = db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name").raw().all();
  const tables = db.prepare<[], { name: string; wr: number }>("SELECT name,wr FROM pragma_table_list WHERE schema='main' AND type='table' AND name NOT IN ('sqlite_schema','telemetry_lap_cache') ORDER BY name").all();
  const checksums: Record<string, string> = {};
  for (const { name, wr } of tables) {
    const hash = createHash('sha256');
    const query = 'SELECT ' + (wr ? '*' : 'rowid,*') + ' FROM "' + name.replaceAll('"', '""') + '" NOT INDEXED' + (wr ? '' : ' ORDER BY rowid');
    for (const row of db.prepare(query).raw().safeIntegers().iterate()) hash.update(serialize(row));
    checksums[name] = hash.digest('hex');
  }
  return { schema: createHash('sha256').update(serialize(schema)).digest('hex'), checksums };
}

function verify(source: Db, target: Db) {
  const read = target.prepare<[string, number], Row>('SELECT * FROM telemetry_lap_cache WHERE filename=? AND lap_number=?');
  const coverage = { current: 0, missing: 0, changed: 0 };
  const catalog = source.prepare<[string], Parameters<typeof recordingState>[0]>('SELECT file_path filePath,file_size_bytes fileSizeBytes,file_mtime_ms mtimeMs FROM telemetry_metadata WHERE filename=?');
  const oldHash = createHash('sha256'), newHash = createHash('sha256');
  let points = 0, rows = 0;
  for (const row of source.prepare<[], Row>('SELECT * FROM telemetry_lap_cache ORDER BY filename,lap_number').iterate()) {
    const next = read.get(row.filename, row.lap_number)!;
    assert.ok(next);
    assert.equal(next.cache_version, 'v14');
    assert.equal(next.updated_at, row.updated_at);
    assert.equal(next.points_count, row.points_count);
    const decoded = unpack(next);
    assert.equal(decoded.points.length, row.points_count);
    assert.deepStrictEqual(decoded, unpack(row));
    const metadata = catalog.get(row.filename);
    assert.ok(metadata);
    coverage[recordingState(metadata)]++;
    oldHash.update(serialize(row));
    newHash.update(serialize(next));
    rows++;
    points += row.points_count;
  }
  assert.equal(target.prepare('SELECT count(*) FROM telemetry_lap_cache').pluck().get(), rows);
  console.log({ rows, points, coverage });
  assert.equal(target.pragma('integrity_check', { simple: true }), 'ok');
  assert.deepStrictEqual(target.pragma('foreign_key_check'), source.pragma('foreign_key_check'));
  const original = manifest(source);
  assert.deepStrictEqual(manifest(target), original);
  return { rows, points, coverage, oldHash: oldHash.digest('hex'), newHash: newHash.digest('hex'), ...original };
}

const source = open(backup, true), candidate = open(compact);
let report;
try {
  assert.equal(candidate.pragma('journal_mode = WAL', { simple: true }), 'wal');
  assert.equal(source.pragma('integrity_check', { simple: true }), 'ok');
  const verified = verify(source, candidate);
  report = { ...verified, before, beforeVacuum, after: size(candidate), converted, originalHash };
} finally {
  candidate.close();
  source.close();
}
// Closed, private copies only. A checksum check cannot exclude racing writers on a live database.
const candidateHash = await checksum(compact);
const afterBytes = statSync(compact).size;
const publish = async (replacement: string, expected: string) => {
  for (const file of [published, replacement]) {
    for (const ext of ['-wal', '-shm', '-journal']) assert.ok(!existsSync(file + ext));
  }
  assert.equal(await checksum(published), expected, 'Stale generation');
  renameSync(replacement, published);
};
copyFileSync(backup, published, constants.COPYFILE_EXCL);
await assert.rejects(publish(compact, candidateHash), /Stale generation/);
await publish(compact, originalHash);
const rollback = join(dir, 'rollback.db');
copyFileSync(backup, rollback, constants.COPYFILE_EXCL);
assert.equal(await checksum(rollback), originalHash);
await publish(rollback, candidateHash);
assert.equal(await checksum(published), originalHash);
const result = { ...report, candidateHash, beforeBytes: statSync(backup).size, afterBytes };
writeFileSync(join(dir, 'results.json'), JSON.stringify(result, null, 2));
console.log({ ...result, checksums: Object.keys(report.checksums).length });
