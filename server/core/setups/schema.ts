import type { Database } from 'better-sqlite3';

/**
 * Car setups read from native telemetry files (docs/TELEMETRY_FORMAT.md, CarSetup), stored once per content and
 * linked to each file by name; the file's catalog row links it on to its session. Setup rows outlive their files and
 * the lap cache: a deleted recording's setup cannot be read again.
 * - `content_hash` covers everything stored. The same-setup key is computed when read (`carSetupKey`), never stored:
 *   its rule may change without a rewrite.
 * - `telemetry_file_setups.setup_id` NULL: the file was read and has no setup; it is not read again for one.
 * - `telemetry_file_setups.fixed_setup`: the file's session fixed the setup. The session's rule, so it sits on the link
 *   and never splits the content dedupe.
 * - `telemetry_file_free_settings`: for a fixed file only, the keys of the settings its session left free (the car has
 *   them and `isFreeSetting` is not false), written with the link. A fixed session always frees some settings (fuel,
 *   brake balance and the like), so a fixed file without a row has not been read since the table exists: the catalog reads it once more
 *   (`readSetupReadFilenames`). A fixed file whose recording is gone keeps no row: its free settings stay unknown.
 *
 * Saved setups (`savedStore.ts`) are the driver's own library, not a cache: nothing that rebuilds or clears derived
 * data (a reparse, a projection rebuild, clearing sessions or the telemetry cache) touches them. They name the car
 * and circuit by value and link to no session, telemetry file or setup row, so nothing cascades to them.
 * - `saved_setup_settings` holds each line as a setup file states it (`SetupLines`): key, index, label, "N/A" lines
 *   included. No range, caption or gear: those are facts of the car, read from its driven setups.
 * - `source_label`: a setup file's `<folder>/<name>` when it was saved; NULL for a driven setup and the car's defaults.
 * - `fixed_setup` and `saved_setup_free_settings`: a copy of a fixed setup session's setup keeps the keys the session
 *   left free; while `fixed_setup` is 1 only they change (a save refuses the others). Turned open, the keys stay.
 * - AUTOINCREMENT: a deleted saved setup's id is never given to another one.
 */
export function initCarSetupSchema(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS car_setups (
      id INTEGER PRIMARY KEY,
      content_hash TEXT NOT NULL UNIQUE,
      symmetric INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS car_setup_settings (
      setup_id INTEGER NOT NULL,
      setting_key TEXT NOT NULL,
      position INTEGER NOT NULL,
      first_position INTEGER NOT NULL,
      last_position INTEGER NOT NULL,
      label TEXT NOT NULL,
      caption TEXT,
      PRIMARY KEY (setup_id, setting_key)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS car_setup_gears (
      setup_id INTEGER NOT NULL,
      gear INTEGER NOT NULL,
      top_speed_kph REAL NOT NULL,
      PRIMARY KEY (setup_id, gear)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS telemetry_file_setups (
      filename TEXT PRIMARY KEY,
      setup_id INTEGER,
      fixed_setup INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS telemetry_file_free_settings (
      filename TEXT NOT NULL,
      setting_key TEXT NOT NULL,
      PRIMARY KEY (filename, setting_key)
    ) WITHOUT ROWID;
    ${savedSetupsTable('saved_setups')}
    CREATE INDEX IF NOT EXISTS idx_saved_setups_car ON saved_setups(car_class, car_model);
    CREATE TABLE IF NOT EXISTS saved_setup_settings (
      saved_setup_id INTEGER NOT NULL,
      setting_key TEXT NOT NULL,
      position INTEGER NOT NULL,
      label TEXT NOT NULL,
      PRIMARY KEY (saved_setup_id, setting_key)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS saved_setup_free_settings (
      saved_setup_id INTEGER NOT NULL,
      setting_key TEXT NOT NULL,
      PRIMARY KEY (saved_setup_id, setting_key)
    ) WITHOUT ROWID;
  `);
}

/** The saved setups table's DDL under `name`. */
function savedSetupsTable(name: string): string {
  return `CREATE TABLE IF NOT EXISTS ${name} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_class TEXT NOT NULL,
      car_model TEXT NOT NULL,
      name TEXT NOT NULL,
      note TEXT NOT NULL,
      layout_key TEXT NOT NULL,
      track_venue TEXT NOT NULL,
      track_course TEXT NOT NULL,
      session_tag TEXT NOT NULL CHECK (session_tag IN ('qualifying', 'race')),
      conditions_tag TEXT NOT NULL CHECK (conditions_tag IN ('dry', 'wet')),
      source_kind TEXT NOT NULL CHECK (source_kind IN ('driven', 'file', 'defaults')),
      source_label TEXT,
      symmetric INTEGER NOT NULL,
      fixed_setup INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );`;
}
