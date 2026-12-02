import { createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { CarSetupRecord, CarSetupSetting } from '../../../shared/types/cars/carSetup.js';
import { isPerRunKey } from '../../../shared/domain/setups/setupKeys.js';
import type { DecodedCarSetup } from '../../telemetry/carSetup.js';

const digest = (settings: readonly CarSetupSetting[], setup: CarSetupRecord): string => createHash('sha256').update(JSON.stringify([
  setup.symmetric,
  [...settings].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(s => [s.key, s.position, s.firstPosition, s.lastPosition, s.label, s.caption]),
  setup.gears.map(g => [g.gear, g.topSpeedKph]),
])).digest('hex');

/** The dedupe key of a setup: everything stored. */
export function setupContentHash(setup: CarSetupRecord): string {
  return digest(setup.settings, setup);
}

/**
 * The same-setup key: the setup without its per-run settings (`isPerRunKey`), so two runs that differ only per run
 * share it. Computed on read and never stored, so a change of the per-run rule needs no rewrite.
 */
export function carSetupKey(setup: CarSetupRecord): string {
  return digest(setup.settings.filter(s => !isPerRunKey(s.key)), setup);
}

/**
 * Links a telemetry file to its setup (stored once per content) and its session's fixed-setup rule, or to none; a fixed
 * file's free settings replace its earlier ones. Reading a file again gives the same content, so the same setup id.
 */
export function storeTelemetryFileSetup(db: Database, filename: string, decoded: DecodedCarSetup | null): void {
  db.transaction(() => {
    let setupId: number | null = null;
    const setup = decoded?.setup;
    if (setup) {
      const content = setupContentHash(setup);
      const existing = db.prepare('SELECT id FROM car_setups WHERE content_hash=?').get(content) as { id: number } | undefined;
      if (existing) setupId = existing.id;
      else {
        setupId = Number(db.prepare('INSERT INTO car_setups (content_hash,symmetric) VALUES (?,?)')
          .run(content, Number(setup.symmetric)).lastInsertRowid);
        const setting = db.prepare(`INSERT INTO car_setup_settings (setup_id,setting_key,position,first_position,last_position,label,caption)
          VALUES (?,?,?,?,?,?,?)`);
        for (const s of setup.settings) setting.run(setupId, s.key, s.position, s.firstPosition, s.lastPosition, s.label, s.caption);
        const gear = db.prepare('INSERT INTO car_setup_gears (setup_id,gear,top_speed_kph) VALUES (?,?,?)');
        for (const g of setup.gears) gear.run(setupId, g.gear, g.topSpeedKph);
      }
    }
    db.prepare(`INSERT INTO telemetry_file_setups (filename,setup_id,fixed_setup) VALUES (?,?,?)
      ON CONFLICT(filename) DO UPDATE SET setup_id=excluded.setup_id,fixed_setup=excluded.fixed_setup`)
      .run(filename, setupId, Number(decoded?.fixedSetup ?? false));
    db.prepare('DELETE FROM telemetry_file_free_settings WHERE filename=?').run(filename);
    if (decoded?.fixedSetup) {
      const free = db.prepare('INSERT INTO telemetry_file_free_settings (filename,setting_key) VALUES (?,?)');
      for (const key of decoded.freeKeys) free.run(filename, key);
    }
  })();
}

/**
 * The telemetry files already read for a setup (with one or without), which the catalog does not read again. A fixed
 * file without free-setting rows is left out, so the next scan reads it once more and writes them: a fixed session
 * always frees the per-run settings (fuel, brake balance and the like), so "fixed with no rows" can only mean the
 * file was read before the rows were kept. The new read gives the same content, so the same setup id.
 */
export function readSetupReadFilenames(db: Database): Set<string> {
  return new Set((db.prepare(`SELECT f.filename FROM telemetry_file_setups f WHERE f.fixed_setup=0
    OR EXISTS (SELECT 1 FROM telemetry_file_free_settings s WHERE s.filename=f.filename)`).all() as Array<{ filename: string }>).map(row => row.filename));
}

/** The free settings of each fixed file asked for that has them (`telemetry_file_free_settings`), sorted by key. */
export function readFreeSettingKeys(db: Database, filenames: readonly string[]): Map<string, string[]> {
  const keys = new Map<string, string[]>();
  const read = db.prepare('SELECT setting_key FROM telemetry_file_free_settings WHERE filename=? ORDER BY setting_key');
  for (const filename of new Set(filenames)) {
    const rows = (read.all(filename) as Array<{ setting_key: string }>).map(row => row.setting_key);
    if (rows.length) keys.set(filename, rows);
  }
  return keys;
}

/** One stored setup; null for an unknown id. */
export function readCarSetup(db: Database, id: number): CarSetupRecord | null {
  const head = db.prepare('SELECT symmetric FROM car_setups WHERE id=?').get(id) as { symmetric: number } | undefined;
  if (!head) return null;
  const settings = (db.prepare(`SELECT setting_key,position,first_position,last_position,label,caption FROM car_setup_settings
    WHERE setup_id=? ORDER BY setting_key`).all(id) as Array<{
      setting_key: string; position: number; first_position: number; last_position: number; label: string; caption: string | null;
    }>).map(row => ({ key: row.setting_key, position: row.position, firstPosition: row.first_position, lastPosition: row.last_position,
    label: row.label, caption: row.caption }));
  const gears = (db.prepare('SELECT gear,top_speed_kph FROM car_setup_gears WHERE setup_id=? ORDER BY gear').all(id) as Array<{
    gear: number; top_speed_kph: number;
  }>).map(row => ({ gear: row.gear, topSpeedKph: row.top_speed_kph }));
  return { symmetric: head.symmetric === 1, settings, gears };
}
