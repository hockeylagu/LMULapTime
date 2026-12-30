import { Database as DatabaseType } from 'better-sqlite3';
import { initSessionSummarySchema } from './sessionSummaries/schema.js';
import { initSessionRowsSchema } from './sessionRows/schema.js';
import { initCarSetupSchema } from './setups/schema.js';

/** Disposable race playback projection. The original lap owns its lifetime, including archive renames. */
export const RACE_POSE_RUN_SCHEMA = `
  CREATE TABLE IF NOT EXISTS race_pose_runs (
    filename TEXT NOT NULL, driver_slot INTEGER NOT NULL, lap_key INTEGER NOT NULL,
    version INTEGER NOT NULL, runs BLOB NOT NULL,
    PRIMARY KEY (filename, driver_slot, lap_key),
    FOREIGN KEY (filename, driver_slot, lap_key)
      REFERENCES replay_trajectories(filename, driver_slot, lap_key) ON UPDATE CASCADE ON DELETE CASCADE
  ) WITHOUT ROWID;
`;

/** Durable identity/provenance survives manual deletion of a raw recording. */
const LIVE_CAPTURE_INDEX_SCHEMA = `
CREATE TABLE IF NOT EXISTS live_capture_index (
  recording_id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 1,
  session_id TEXT,
  game_version TEXT,
  match_version INTEGER NOT NULL DEFAULT 0,
  match_rule_version INTEGER NOT NULL DEFAULT 1,
  match_status TEXT NOT NULL DEFAULT 'pending',
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_capture_session ON live_capture_index(session_id);
CREATE INDEX IF NOT EXISTS idx_live_capture_interval ON live_capture_index(started_at, ended_at);
`;

export interface CacheStats {
  sessionsCount: number;
  lastSyncedAt: string | null;
  dbSizeBytes: number;
  replaysCount: number;
  telemetryFilesCount: number;
  liveTelemetryFilesCount: number;
}

export interface SyncResult {
  added: number;
  updated: number;
  total: number;
  lastSyncedAt: string;
}

export interface SessionSyncProgress {
  processed: number;
  total: number;
  currentFile: string;
  stage?: string;
  filePercent?: number;
}

export interface ReplaySyncProgress {
  processed: number;
  total: number;
  currentFile: string;
  stage?: string;
  filePercent?: number;
}

export interface ReplaySyncResult {
  added: number;
  updated: number;
  skipped: number;
  total: number;
  lastSyncedAt: string;
  interrupted: boolean;
}

/**
 * A pass's drive cues (`CornerPass`): gear at the slowest point, peak brake (per mille), and the
 * time braking, on part throttle out of the slowest point, with ABS, and coasting (ms). Passes are rebuilt offline, so a database
 * from before them gets the columns from the offline rebuild script, never here.
 */
export const DRIVE_CUE_COLUMNS = `min_speed_gear INTEGER, peak_brake_pm INTEGER, brake_ms INTEGER,
      part_throttle_ms INTEGER, abs_ms INTEGER, coast_ms INTEGER,
      arc_radius_dm INTEGER, apex_lateral_cm INTEGER,`;

export function initDbSchema(db: DatabaseType): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS peripheral_presets (
      plugin_id TEXT NOT NULL, product_uuid TEXT NOT NULL, device_uuid TEXT NOT NULL,
      preset_uuid TEXT NOT NULL, name TEXT NOT NULL, tags_json TEXT NOT NULL,
      official INTEGER NOT NULL, available INTEGER NOT NULL,
      PRIMARY KEY (plugin_id, product_uuid, device_uuid, preset_uuid)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS peripheral_catalog_refreshes (
      plugin_id TEXT NOT NULL, product_uuid TEXT NOT NULL, device_uuid TEXT NOT NULL,
      refreshed_at INTEGER, last_error TEXT,
      PRIMARY KEY (plugin_id, product_uuid, device_uuid)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS peripheral_car_preset_mappings (
      plugin_id TEXT NOT NULL,
      scope_kind TEXT NOT NULL CHECK (scope_kind IN ('model', 'class')), scope_key TEXT NOT NULL,
      product_uuid TEXT NOT NULL, device_uuid TEXT NOT NULL, preset_uuid TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (plugin_id, scope_kind, scope_key)
    ) WITHOUT ROWID;
  `);
  db.exec(LIVE_CAPTURE_INDEX_SCHEMA);
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      timestamp INTEGER NOT NULL,
      track_venue TEXT NOT NULL,
      track_course TEXT NOT NULL,
      session_type TEXT NOT NULL,
      session_name TEXT NOT NULL,
      player_driver_name TEXT,
      player_car_class TEXT,
      player_car_type TEXT,
      player_best_lap_time REAL,
      player_laps_count INTEGER,
      drivers_count INTEGER,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_timestamp ON sessions(timestamp);
    CREATE INDEX IF NOT EXISTS idx_sessions_track ON sessions(track_venue);

    CREATE TABLE IF NOT EXISTS reference_laptimes (
      key TEXT PRIMARY KEY,
      track_name TEXT NOT NULL,
      car_class TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ref_track_class ON reference_laptimes(track_name, car_class);

    CREATE TABLE IF NOT EXISTS benchmark_diff_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      source_url TEXT,
      total_entries INTEGER NOT NULL,
      added_count INTEGER NOT NULL,
      updated_count INTEGER NOT NULL,
      removed_count INTEGER NOT NULL,
      has_changes INTEGER NOT NULL,
      total_affected_sessions INTEGER NOT NULL DEFAULT 0,
      total_category_shifts INTEGER NOT NULL DEFAULT 0,
      diff_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_benchmark_diff_history_ts ON benchmark_diff_history(timestamp DESC);

    CREATE TABLE IF NOT EXISTS cache_metadata (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    -- The player's rival on a layout, per class (car_type '' ) or per car: a real driver about
    -- 0.3 s ahead, or a ghost time. A target stays until it is beaten or replaced, so the
    -- ended rows are the ladder the player climbed. User state, not a cache: never cleared.
    CREATE TABLE IF NOT EXISTS rival_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      car_type TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL,
      driver_name TEXT,
      target_time REAL NOT NULL,
      start_time REAL NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      set_at INTEGER NOT NULL,
      ended_at INTEGER,
      beaten_time REAL,
      beaten_session_id TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_rival_targets_scope ON rival_targets(layout_key, car_class, car_type, status);

    -- The driver's pinned focus corners (user state, never cleared): a turn of the corner, so a pin follows the
    -- sequence that holds it when a class map is regenerated.
    CREATE TABLE IF NOT EXISTS habit_focus_pins (
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      car_model TEXT NOT NULL,
      turn_id INTEGER NOT NULL,
      set_at INTEGER NOT NULL,
      PRIMARY KEY (layout_key, car_class, car_model, turn_id)
    ) WITHOUT ROWID;

    -- Sessions the driver marked as driven by a guest (user state, never cleared): they count in none of the driver's history.
    CREATE TABLE IF NOT EXISTS guest_sessions (
      session_id TEXT PRIMARY KEY,
      set_at INTEGER NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS replay_metadata (
      filename TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      parser_version TEXT NOT NULL,
      metadata_br BLOB NOT NULL,
      updated_at INTEGER NOT NULL,
      matching_json TEXT,
      recording_start_ms INTEGER,
      matching_version INTEGER NOT NULL DEFAULT 0,
      settled_sig TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_replay_matching_end ON replay_metadata(file_mtime_ms);
    CREATE INDEX IF NOT EXISTS idx_replay_matching_start ON replay_metadata(recording_start_ms);
    CREATE INDEX IF NOT EXISTS idx_replay_metadata_updated ON replay_metadata(updated_at);

    CREATE TABLE IF NOT EXISTS replay_trajectories (
      filename TEXT NOT NULL,
      source_path TEXT,
      driver_slot INTEGER NOT NULL,
      lap_key INTEGER NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      parser_version TEXT NOT NULL,
      points_count INTEGER NOT NULL,
      trajectory_br BLOB NOT NULL,
      -- length(trajectory_br), set by every insert: the replay cache list sums it from idx_replay_trajectory_bytes.
      trajectory_bytes INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (filename, driver_slot, lap_key)
    );
    -- Covers the cache list's count and size: a column after the blob, or length() of it, made SQLite walk every
    -- lap's overflow pages (71k laps: 180 of the list's 190 ms with length(), 2026-11-20).
    CREATE INDEX IF NOT EXISTS idx_replay_trajectory_bytes ON replay_trajectories(filename, trajectory_bytes);
    ${RACE_POSE_RUN_SCHEMA}

    CREATE TABLE IF NOT EXISTS replay_driver_roster (
      filename TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      PRIMARY KEY (filename, driver_name)
    ) WITHOUT ROWID;
    CREATE TRIGGER IF NOT EXISTS replay_roster_delete AFTER DELETE ON replay_metadata BEGIN
      DELETE FROM replay_driver_roster WHERE filename=old.filename;
    END;
    CREATE TRIGGER IF NOT EXISTS replay_roster_rename AFTER UPDATE OF filename ON replay_metadata BEGIN
      UPDATE replay_driver_roster SET filename=new.filename WHERE filename=old.filename;
    END;

    -- Normalized replay facts (server/core/replay/dbReplayLapStore.ts): each fact once, at its own
    -- level (replay -> driver -> lap), instead of copied into every lap blob. Replay-wide conditions
    -- and events are keyed by time; a lap gets its conditions by joining on its time span.

    -- One row per replay whose replay-wide facts are stored, and the decode they came from.
    CREATE TABLE IF NOT EXISTS replay_facts (
      filename TEXT PRIMARY KEY,
      source_version TEXT NOT NULL,
      end_sec REAL NOT NULL,
      session_running_order TEXT,
      updated_at INTEGER NOT NULL
    );

    -- One row per driver per lap: the lap's timing facts. start_sec / end_sec are the replay times
    -- of the lap's first and last stored sample (null when the lap's points are not stored).
    CREATE TABLE IF NOT EXISTS replay_laps (
      filename TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      lap_number INTEGER NOT NULL,
      start_sec REAL,
      end_sec REAL,
      lap_time_sec REAL,
      s1_sec REAL,
      s2_sec REAL,
      s3_sec REAL,
      lap_dist_m REAL,
      is_out_lap INTEGER,
      is_valid INTEGER,
      is_best INTEGER,
      start_frame INTEGER,
      end_frame INTEGER,
      source_version TEXT NOT NULL,
      PRIMARY KEY (filename, driver_slot, lap_number)
    );
    CREATE INDEX IF NOT EXISTS idx_replay_laps_time ON replay_laps(filename, start_sec);

    -- Replay-wide conditions over time, one row per change: weather (rain 0-255 as decoded, ambient
    -- °C). Null = not recorded yet.
    CREATE TABLE IF NOT EXISTS replay_conditions (
      filename TEXT NOT NULL,
      start_sec REAL NOT NULL,
      end_sec REAL NOT NULL,
      rain INTEGER,
      ambient_c REAL,
      PRIMARY KEY (filename, start_sec)
    );

    -- The replay's surface water every 30 s of session time (server/replay/decode/replaySurface.ts buildRoadWater): water_br is
    -- brotli of 4 bits per RealRoad element (low nibble = even element, byte = level x 17), whole or (is_delta = 1) the XOR on
    -- the snapshot before (server/core/replay/dbRoadWaterStore.ts). A dry replay keeps one snapshot at 0.
    CREATE TABLE IF NOT EXISTS replay_road_water (
      filename TEXT NOT NULL,
      snapshot_index INTEGER NOT NULL,
      time_sec REAL NOT NULL,
      elements INTEGER NOT NULL,
      is_delta INTEGER NOT NULL,
      water_br BLOB NOT NULL,
      PRIMARY KEY (filename, snapshot_index)
    );

    -- Events of one car at one moment: 'pit', 'contact', 'penalty_given', 'penalty_served'. seq is
    -- the event's place in the decoded array, so the arrays rebuild in their original order; detail
    -- holds the fields without a column, as JSON.
    CREATE TABLE IF NOT EXISTS replay_driver_events (
      filename TEXT NOT NULL,
      kind TEXT NOT NULL,
      seq INTEGER NOT NULL,
      driver_slot INTEGER NOT NULL,
      time_sec REAL NOT NULL,
      code INTEGER,
      value REAL,
      other_slot INTEGER,
      detail TEXT,
      PRIMARY KEY (filename, kind, seq)
    );
    CREATE INDEX IF NOT EXISTS idx_replay_driver_events_slot ON replay_driver_events(filename, driver_slot, time_sec);

    -- The running order over the replay (P1 first), only where it changes.
    CREATE TABLE IF NOT EXISTS replay_running_order (
      filename TEXT NOT NULL,
      time_sec REAL NOT NULL,
      order_json TEXT NOT NULL,
      PRIMARY KEY (filename, time_sec)
    );


    -- Corner passes (server/corners/cornerPasses.ts): every car's time and cues through each turn
    -- segment of each lap, built from the stored laps, disposable. Integers keep the row lean:
    -- times in ms on the replay clock (the slowest point and the exit from the entry), distances from the
    -- start line in decimetres, speeds in 0.1 km/h, traffic as the closest car ahead's slot and gap in ms at this car's speed.
    CREATE TABLE IF NOT EXISTS replay_corner_passes (
      filename TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      lap_number INTEGER NOT NULL,
      segment INTEGER NOT NULL,
      entry_ms INTEGER NOT NULL,
      min_speed_after_ms INTEGER,
      duration_ms INTEGER NOT NULL,
      entry_speed_dkmh INTEGER,
      min_speed_dkmh INTEGER,
      exit_speed_dkmh INTEGER,
      min_speed_dm INTEGER,
      brake_dm INTEGER,
      turn_in_dm INTEGER,
      throttle_dm INTEGER,
      ahead_slot INTEGER,
      ahead_gap_ms INTEGER,
      ${DRIVE_CUE_COLUMNS}
      PRIMARY KEY (filename, driver_slot, lap_number, segment)
    ) WITHOUT ROWID;

    -- Which build a replay's corner passes come from: missing or another version_key = not built.
    CREATE TABLE IF NOT EXISTS replay_corner_pass_builds (
      filename TEXT PRIMARY KEY,
      version_key TEXT NOT NULL,
      layout_key TEXT NOT NULL,
      pass_count INTEGER NOT NULL,
      built_at INTEGER NOT NULL
    );

    -- Sequence passes: the same rows through each sequence of the car's class map (segment = the sequence's first
    -- turn id), with their own build (its version_key names the maps it read).
    CREATE TABLE IF NOT EXISTS replay_sequence_passes (
      filename TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      lap_number INTEGER NOT NULL,
      segment INTEGER NOT NULL,
      entry_ms INTEGER NOT NULL,
      min_speed_after_ms INTEGER,
      duration_ms INTEGER NOT NULL,
      entry_speed_dkmh INTEGER,
      min_speed_dkmh INTEGER,
      exit_speed_dkmh INTEGER,
      min_speed_dm INTEGER,
      brake_dm INTEGER,
      turn_in_dm INTEGER,
      throttle_dm INTEGER,
      ahead_slot INTEGER,
      ahead_gap_ms INTEGER,
      ${DRIVE_CUE_COLUMNS}
      PRIMARY KEY (filename, driver_slot, lap_number, segment)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS replay_sequence_pass_builds (
      filename TEXT PRIMARY KEY,
      version_key TEXT NOT NULL,
      layout_key TEXT NOT NULL,
      pass_count INTEGER NOT NULL,
      built_at INTEGER NOT NULL
    );

    -- Turn sequence maps (server/corners/sequenceMapService.ts): one per layout and class, from its fastest laps;
    -- map_key names the rule, turns, centre line and laps it was built from.
    CREATE TABLE IF NOT EXISTS corner_sequence_maps (
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      map_key TEXT NOT NULL,
      length_m REAL NOT NULL,
      lap_count INTEGER NOT NULL,
      built_at INTEGER NOT NULL,
      PRIMARY KEY (layout_key, car_class)
    );

    -- A map's sequences: turn ids in driving order (comma separated), start and slowest point from the start line in
    -- decimetres, and the driver's own laps' check (same grouping, start offset), null without one.
    CREATE TABLE IF NOT EXISTS corner_sequence_map_sequences (
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      first_turn INTEGER NOT NULL,
      turn_ids TEXT NOT NULL,
      exit_turn_ids TEXT NOT NULL,
      start_dm INTEGER NOT NULL,
      min_dm INTEGER NOT NULL,
      spread_median_dm INTEGER NOT NULL,
      spread_max_dm INTEGER NOT NULL,
      lap_count INTEGER NOT NULL,
      check_same INTEGER,
      check_offset_dm INTEGER,
      PRIMARY KEY (layout_key, car_class, first_turn)
    ) WITHOUT ROWID;

    -- A full map checked against a fresh map from the class's fastest laps of the day (after new fast laps came in):
    -- whether they agree and, when not, what differs. Flagged for the driver; the map only changes on regenerate.
    CREATE TABLE IF NOT EXISTS corner_sequence_map_checks (
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      checked_at INTEGER NOT NULL,
      agrees INTEGER NOT NULL,
      detail TEXT NOT NULL,
      PRIMARY KEY (layout_key, car_class)
    );

    -- The laps a map was built from (role 'map'), checked against (role 'check', the driver's own), and the fastest
    -- laps of its last check (role 'fresh').
    CREATE TABLE IF NOT EXISTS corner_sequence_map_laps (
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      role TEXT NOT NULL,
      filename TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      lap_number INTEGER NOT NULL,
      lap_time_ms INTEGER NOT NULL,
      driver_name TEXT NOT NULL,
      PRIMARY KEY (layout_key, car_class, role, filename, driver_slot, lap_number)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS replay_trajectory_defaults (
      filename TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      default_lap_key INTEGER,
      resolved_driver_slot INTEGER,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (filename, driver_slot)
    );

    CREATE TABLE IF NOT EXISTS telemetry_metadata (
      filename TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      track_name TEXT NOT NULL,
      session_type TEXT NOT NULL,
      session_timestamp TEXT NOT NULL,
      laps_count INTEGER NOT NULL,
      metadata_json TEXT NOT NULL,
      matched_session_id TEXT,
      matched_replay_filename TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telemetry_lap_cache (
      filename TEXT NOT NULL,
      lap_number INTEGER NOT NULL,
      points_count INTEGER NOT NULL,
      telemetry_br BLOB NOT NULL,
      cache_version TEXT NOT NULL DEFAULT 'v1',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (filename, lap_number)
    );

    CREATE TABLE IF NOT EXISTS live_learning_sources (
      recording_id TEXT PRIMARY KEY,
      signature TEXT NOT NULL,
      state TEXT NOT NULL,
      error TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS live_learning_examples (
      session_id TEXT NOT NULL,
      driver_ordinal INTEGER NOT NULL,
      lap_ordinal INTEGER NOT NULL,
      resource_kind TEXT NOT NULL,
      recording_id TEXT NOT NULL,
      match_version INTEGER NOT NULL,
      eligible INTEGER NOT NULL,
      example_json TEXT NOT NULL,
      PRIMARY KEY(session_id, driver_ordinal, lap_ordinal, resource_kind)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_live_learning_recording ON live_learning_examples(recording_id);
    -- One measured race stop each (shared/domain/live/livePitLane.ts): the pit lane loss without the time stopped.
    CREATE TABLE IF NOT EXISTS live_pit_lane_losses (
      stop_key TEXT PRIMARY KEY,
      layout_key TEXT NOT NULL,
      car_class TEXT NOT NULL,
      loss_seconds REAL NOT NULL,
      measured_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_live_pit_lane_layout ON live_pit_lane_losses(layout_key, car_class, measured_at);
    -- One full lap on one hybrid deployment setting each (shared/domain/live/energy/holdingDeployment.ts): which setting holds the battery.
    CREATE TABLE IF NOT EXISTS live_deployment_laps (
      lap_key TEXT PRIMARY KEY,
      layout_key TEXT NOT NULL,
      car_model TEXT NOT NULL,
      motor_map INTEGER NOT NULL,
      charge_change REAL NOT NULL,
      measured_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_live_deployment_car ON live_deployment_laps(layout_key, car_model, measured_at);
    -- Every radio call the live engine proposed, said or not (server/core/live/dbRadioLogStore.ts): the debrief's radio timeline.
    CREATE TABLE IF NOT EXISTS live_radio_calls (
      id INTEGER PRIMARY KEY,
      run_id TEXT,
      recording_id TEXT,
      created_at INTEGER NOT NULL,
      game_time REAL NOT NULL,
      lap INTEGER,
      call_key TEXT NOT NULL,
      priority INTEGER NOT NULL,
      family TEXT NOT NULL,
      text TEXT NOT NULL,
      outcome TEXT NOT NULL,
      settled_at INTEGER,
      sent_game_time REAL,
      -- A missed call's readings in words (shared/domain/live/radio/field/trafficCalls.ts, TrafficMiss).
      detail TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_live_radio_recording ON live_radio_calls(recording_id, game_time);
    -- The race plan shown before the start, one per race recording (server/core/live/dbRacePlanStore.ts): plan vs actual.
    CREATE TABLE IF NOT EXISTS live_race_plans (
      recording_id TEXT PRIMARY KEY,
      plan_json TEXT NOT NULL,
      saved_at INTEGER NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS ingest_errors (
      source_type TEXT NOT NULL,
      source_path TEXT NOT NULL,
      error_message TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 1,
      first_seen_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      PRIMARY KEY (source_type, source_path)
    );

    -- The outcome of decoding one driver of a replay file, for that file version and parser version:
    -- a driver already stored, or whose decode failed MAX_DECODE_ATTEMPTS times in a row, is not decoded
    -- again until either changes (see dbReplayIngestStore).
    CREATE TABLE IF NOT EXISTS replay_ingest_drivers (
      filename TEXT NOT NULL,
      driver_slot INTEGER NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      parser_version TEXT NOT NULL,
      status TEXT NOT NULL,
      error TEXT,
      attempted_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (filename, driver_slot)
    );

    -- Session -> replay links withdrawn because the replay fails the matching rules. The session row
    -- no longer names the replay; previous_link_json keeps what it held, so a withdrawal can be undone.
    CREATE TABLE IF NOT EXISTS rejected_replay_links (
      session_id TEXT NOT NULL,
      replay_filename TEXT NOT NULL,
      reason TEXT NOT NULL,
      previous_link_json TEXT NOT NULL,
      rejected_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, replay_filename)
    );

    -- Each car's FFB from its replay channels (shared/domain/vehicles/steeringForce.ts estimateFfbPct), fitted by
    -- tools/analysis/fitSteeringForce.ts --write on the driver's own laps with both a replay and DuckDB telemetry, at the
    -- FFB strength driven then. held_out_r2 is the fit's score on sessions it was not fitted on.
    CREATE TABLE IF NOT EXISTS steering_force_fit (
      car_model TEXT PRIMARY KEY,
      c1 REAL NOT NULL,
      c2 REAL NOT NULL,
      held_out_r2 REAL NOT NULL,
      laps_count INTEGER NOT NULL,
      newest_session TEXT NOT NULL,
      fitted_at INTEGER NOT NULL
    );
  `);

  initSessionSummarySchema(db);
  const replayColumns = db.prepare('PRAGMA table_info(replay_metadata)').all() as Array<{ name: string }>;
  if (!replayColumns.some(column => column.name === 'roster_version')) db.exec('ALTER TABLE replay_metadata ADD COLUMN roster_version INTEGER NOT NULL DEFAULT 0');
  if (!replayColumns.some(column => column.name === 'settled_sig')) db.exec('ALTER TABLE replay_metadata ADD COLUMN settled_sig TEXT');
  const radioColumns = db.prepare('PRAGMA table_info(live_radio_calls)').all() as Array<{ name: string }>;
  if (!radioColumns.some(column => column.name === 'sent_game_time')) db.exec('ALTER TABLE live_radio_calls ADD COLUMN sent_game_time REAL');
  initSessionRowsSchema(db);
  initCarSetupSchema(db);
}
