import Database from 'better-sqlite3';
import { RACE_POSE_RUN_SCHEMA } from '../../server/core/dbSchema.js';
import { getStoredReplayFileInfo } from '../../server/core/replay/dbReplayMetadataStore.js';
import { SAFETY_CAR_CLASS } from '../../shared/domain/vehicleMapping.js';
import { decodePoseRuns, encodePoseRuns, MIN_RUN_POINTS, POSE_RUN_VERSION } from '../../server/traffic/poseRuns.js';
import { resampleLapPoses } from '../../server/traffic/racePoses.js';
import { RACE_POSE_CHANNEL_COUNT } from '../../shared/domain/raceReplay/poseWindow.js';

// Offline projection rebuild. Never replace a source lap or hold the writer lock during decoding.
const db = new Database(process.argv[2] ?? 'server/lmu_cache.db', {fileMustExist: true});
try {
  db.pragma('journal_mode = WAL');
  db.exec(RACE_POSE_RUN_SCHEMA);
  const candidates = db.prepare(`
    SELECT t.filename, t.driver_slot AS slot, t.lap_key AS lap
    FROM replay_trajectories t LEFT JOIN race_pose_runs r USING(filename,driver_slot,lap_key)
    WHERE t.lap_key > 0 AND t.points_count >= ? AND (r.version IS NULL OR r.version <> ?)
    ORDER BY t.filename, t.driver_slot, t.lap_key
  `).all(MIN_RUN_POINTS, POSE_RUN_VERSION) as Array<{filename: string; slot: number; lap: number}>;
  const read = db.prepare('SELECT trajectory_br FROM replay_trajectories WHERE filename=? AND driver_slot=? AND lap_key=?');
  const save = db.prepare(`INSERT OR REPLACE INTO race_pose_runs
    SELECT filename, driver_slot, lap_key, ?, ? FROM replay_trajectories
    WHERE filename=? AND driver_slot=? AND lap_key=? AND trajectory_br=?`);
  let current = '', pace = new Set<number>(), written = 0, bytes = 0, ignored = 0;
  console.log('Candidates', candidates.length);
  for (const [index, {filename, slot, lap}] of candidates.entries()) {
    if (index && index % 100 === 0) console.log({index, written, bytes, ignored});
    if (current !== filename) {
      current = filename;
      const drivers = getStoredReplayFileInfo(db, filename)?.metadata.drivers ?? [];
      pace = new Set(drivers.flatMap(d => d.carClass === SAFETY_CAR_CLASS && d.slot !== undefined ? [d.slot] : []));
    }
    if (pace.has(slot)) { ignored++; continue; }
    const row = read.get(filename, slot, lap) as {trajectory_br: Buffer} | undefined;
    if (!row) continue;
    const dense = resampleLapPoses(row.trajectory_br);
    const packed = encodePoseRuns(dense);
    if (!packed) continue;
    const sparse = decodePoseRuns(packed);
    const starts = sparse.runStarts!;
    if (dense.firstTick !== sparse.firstTick || dense.count !== sparse.count) throw new Error('Pose clock mismatch');
    const stride = RACE_POSE_CHANNEL_COUNT * 4;
    const a = Buffer.from(dense.data.buffer, dense.data.byteOffset, dense.data.byteLength);
    const b = Buffer.from(sparse.data.buffer, sparse.data.byteOffset, sparse.data.byteLength);
    for (let tick = 0, run = 0; tick < dense.count; tick++) {
      if (starts[run + 1] === tick) run++;
      if (a.compare(b, run * stride, (run + 1) * stride, tick * stride, (tick + 1) * stride)) {
        throw new Error(`Pose mismatch for ${filename} slot ${slot} lap ${lap} tick ${tick}`);
      }
    }
    if (save.run(POSE_RUN_VERSION, packed, filename, slot, lap, row.trajectory_br).changes) {
      written++;
      bytes += packed.length;
    }
  }
  console.log({written, bytes, ignored});
} finally {
  db.close();
}
