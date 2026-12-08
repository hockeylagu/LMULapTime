import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { SessionDatabase } from '../../server/core/db.js';
import { refreshReplayRoadWater } from '../../server/replay/roadWaterBuild.js';

// Builds the road water of every stored replay that has none, with the builder ingestion uses (server/replay/roadWaterBuild.ts):
// ingestion builds it once, so a replay stored before the data package had its layout keeps a dry road until this runs. Needs the
// .Vcr (a deleted one is skipped) and LMU_PLUGIN_ROOT. Run it with the app stopped: it writes the app's database.
// Usage: tsx --env-file-if-exists=.env.local tools/analysis/buildRoadWater.ts [path/to/lmu_cache.db] [--filter <replay filename part>]
const { values, positionals } = parseArgs({ allowPositionals: true, options: { filter: { type: 'string' } } });
const dbPath = path.resolve(positionals[0] ?? path.join('server', 'lmu_cache.db'));
if (!fs.existsSync(dbPath)) throw new Error(`No database at ${dbPath}`);
const db = new SessionDatabase(dbPath);
const replays = db.getDb().prepare(`SELECT filename, file_path FROM replay_metadata
  WHERE filename NOT IN (SELECT DISTINCT filename FROM replay_road_water) ORDER BY filename`).all() as Array<{ filename: string; file_path: string }>;
const counts = { stored: 0, skipped: 0 };
const started = Date.now();
for (const { filename, file_path: filePath } of replays.filter(replay => !values.filter || replay.filename.includes(values.filter))) {
  const metadata = db.getStoredReplayMetadata(filename);
  const outcome = !metadata ? { status: 'skipped', reason: 'no stored metadata' } as const
    : !fs.existsSync(filePath) ? { status: 'skipped', reason: 'replay file deleted' } as const
    // oxlint-disable-next-line eslint/no-await-in-loop -- One replay at a time: each build reads a whole .Vcr on a worker.
    : await refreshReplayRoadWater(db.getDb(), filename, filePath, metadata);
  counts[outcome.status]++;
  console.log(`${filename}: ${outcome.status === 'stored' ? `${outcome.snapshots} snapshots` : outcome.reason}`);
}
db.close();
console.log(`Stored ${counts.stored}, skipped ${counts.skipped} in ${((Date.now() - started) / 1000).toFixed(0)} s`);
