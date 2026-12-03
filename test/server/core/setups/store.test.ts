import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { carSetupKey, readCarSetup, readFreeSettingKeys, readSetupReadFilenames, setupContentHash, storeTelemetryFileSetup } from '../../../../server/core/setups/store.js';
import { decodeCarSetup } from '../../../../server/telemetry/carSetup.js';
import { carSetupJson, FIXED_WING } from '../../../helpers/carSetupFixture.js';

function withDb(run: (db: Database.Database) => void): void {
  const db = new Database(':memory:');
  try { initDbSchema(db); run(db); } finally { db.close(); }
}

const base = decodeCarSetup(carSetupJson())!;
const moreFuel = decodeCarSetup(carSetupJson({ VM_FUEL_LEVEL: { value: 60, maxValue: 120, stringValue: '60.0L (24.1 laps)' } }))!;
const otherCompound = decodeCarSetup(carSetupJson({ 'WM_COMPOUND-W_FL': { value: 1, maxValue: 4, stringValue: 'Soft' } }))!;
const moreWing = decodeCarSetup(carSetupJson({ VM_REAR_WING: { value: 24, maxValue: 30, stringValue: '9.3 deg' } }))!;
const otherBalance = decodeCarSetup(carSetupJson({ VM_BRAKE_BALANCE: { value: 23, maxValue: 61, stringValue: '53.5:46.5' } }))!;

describe('car setup store', () => {
  it('keeps the same-setup key across per-run settings (the load) and changes it with the setup (compounds and brake balance included)', () => {
    const setups = [base, moreFuel, otherCompound, otherBalance, moreWing];
    expect(new Set(setups.map(decoded => setupContentHash(decoded.setup))).size).toBe(5);
    const keys = setups.map(decoded => carSetupKey(decoded.setup));
    expect(keys[1]).toBe(keys[0]);
    expect(new Set([keys[0], ...keys.slice(2)]).size).toBe(4);
  });

  it('stores a setup once per content and links each file to it, or to none', () => withDb(db => {
    storeTelemetryFileSetup(db, 'a.duckdb', base);
    storeTelemetryFileSetup(db, 'b.duckdb', base);
    storeTelemetryFileSetup(db, 'c.duckdb', moreFuel);
    storeTelemetryFileSetup(db, 'd.duckdb', null);
    const links = db.prepare('SELECT filename,setup_id FROM telemetry_file_setups ORDER BY filename').all() as Array<{ filename: string; setup_id: number | null }>;
    expect(links[0].setup_id).toBe(links[1].setup_id);
    expect(links[2].setup_id).not.toBe(links[0].setup_id);
    expect(links[3].setup_id).toBeNull();
    // The same-setup key is never stored: its rule may change without a rewrite.
    expect(db.prepare('SELECT * FROM car_setups ORDER BY id').all()).toEqual([
      { id: links[0].setup_id, content_hash: setupContentHash(base.setup), symmetric: 1 },
      { id: links[2].setup_id, content_hash: setupContentHash(moreFuel.setup), symmetric: 1 },
    ]);
    expect(readSetupReadFilenames(db)).toEqual(new Set(['a.duckdb', 'b.duckdb', 'c.duckdb', 'd.duckdb']));
    expect(readCarSetup(db, links[0].setup_id!)).toEqual(base.setup);
    expect(readCarSetup(db, 999)).toBeNull();
  }));

  it('keeps the fixed-setup rule on the file link, so one setup dedupes across open and fixed sessions', () => withDb(db => {
    storeTelemetryFileSetup(db, 'open.duckdb', base);
    storeTelemetryFileSetup(db, 'fixed.duckdb', decodeCarSetup(carSetupJson({ VM_REAR_WING: FIXED_WING })));
    expect(db.prepare('SELECT filename,setup_id,fixed_setup FROM telemetry_file_setups ORDER BY filename').all()).toEqual([
      { filename: 'fixed.duckdb', setup_id: 1, fixed_setup: 1 }, { filename: 'open.duckdb', setup_id: 1, fixed_setup: 0 },
    ]);
  }));

  it('relinks a file read again', () => withDb(db => {
    storeTelemetryFileSetup(db, 'a.duckdb', null);
    storeTelemetryFileSetup(db, 'a.duckdb', base);
    expect(db.prepare('SELECT count(*) n FROM telemetry_file_setups WHERE setup_id IS NOT NULL').get()).toEqual({ n: 1 });
  }));

  it("keeps a fixed file's free settings beside its link, replaced when read again, none for an open file", () => withDb(db => {
    const fixed = decodeCarSetup(carSetupJson({ VM_REAR_WING: FIXED_WING }))!;
    storeTelemetryFileSetup(db, 'fixed.duckdb', fixed);
    storeTelemetryFileSetup(db, 'open.duckdb', base);
    const rows = () => db.prepare('SELECT filename,setting_key FROM telemetry_file_free_settings ORDER BY filename,setting_key').all() as Array<{ filename: string }>;
    expect(rows().map(row => row.filename)).toEqual(Array.from({ length: fixed.freeKeys.length }, () => 'fixed.duckdb'));
    expect(readFreeSettingKeys(db, ['fixed.duckdb', 'open.duckdb', 'gone.duckdb'])).toEqual(new Map([['fixed.duckdb', fixed.freeKeys]]));
    // Read again as an open file (the same setup), its rows go.
    storeTelemetryFileSetup(db, 'fixed.duckdb', base);
    expect(rows()).toEqual([]);
  }));

  it('reads a fixed file without free-setting rows once more, keeping its setup id', () => withDb(db => {
    const fixed = decodeCarSetup(carSetupJson({ VM_REAR_WING: FIXED_WING }))!;
    storeTelemetryFileSetup(db, 'old.duckdb', fixed);
    storeTelemetryFileSetup(db, 'open.duckdb', base);
    storeTelemetryFileSetup(db, 'none.duckdb', null);
    const setupId = () => (db.prepare("SELECT setup_id FROM telemetry_file_setups WHERE filename='old.duckdb'").get() as { setup_id: number }).setup_id;
    const before = setupId();
    // As stored before the free settings were kept: fixed, no rows.
    db.prepare("DELETE FROM telemetry_file_free_settings WHERE filename='old.duckdb'").run();
    expect(readSetupReadFilenames(db)).toEqual(new Set(['open.duckdb', 'none.duckdb']));
    // The next scan reads it again: same content, same setup, and now it is read.
    storeTelemetryFileSetup(db, 'old.duckdb', fixed);
    expect(setupId()).toBe(before);
    expect(db.prepare('SELECT count(*) n FROM car_setups').get()).toEqual({ n: 1 });
    expect(readSetupReadFilenames(db)).toEqual(new Set(['old.duckdb', 'open.duckdb', 'none.duckdb']));
  }));
});
