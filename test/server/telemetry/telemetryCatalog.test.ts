import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';

// Stands in for the DuckDB files of the backfill test: each file's metadata by name, and every file opened.
const duckdb = vi.hoisted(() => ({ metadata: new Map<string, Record<string, string>>(), opened: [] as string[] }));
vi.mock('../../../server/telemetry/duckdbReader.js', () => ({
  DuckDbReader: class {
    constructor(private readonly filePath: string) { duckdb.opened.push(filePath); }
    async open() { /* nothing to open */ }
    async getMetadata() { return duckdb.metadata.get(path.basename(this.filePath)) ?? {}; }
    async getLapList() { return []; }
    async close() { /* nothing to close */ }
  },
}));

import { TelemetryCatalog } from '../../../server/telemetry/telemetryCatalog.js';
import { memoryDatabase } from '../../helpers/memoryDatabase.js';
import { scanDuckDbDirectory, type DuckDbFileInfo, type enrichDuckDbDirectory } from '../../../server/telemetry/telemetryMatcher.js';
import { readSetupReadFilenames, storeTelemetryFileSetup } from '../../../server/core/setups/store.js';
import { carSetupJson } from '../../helpers/carSetupFixture.js';

function file(directory = 'C:\\fake', filename = 'Spa_P.duckdb'): DuckDbFileInfo {
  return { filename, filePath: `${directory}\\${filename}`, mtimeMs: 1000, fileSizeBytes: 2048,
    trackName: 'Spa', sessionType: 'P', timestampStr: '', timestampEpochMs: 0 };
}

describe('TelemetryCatalog', () => {
  it('does not materialize metadata at construction; reads current SQLite rows on demand', () => {
    const db = memoryDatabase();
    const read = vi.spyOn(db, 'getTelemetryFiles');
    expect(new TelemetryCatalog(db)).toBeInstanceOf(TelemetryCatalog);
    expect(read).not.toHaveBeenCalled();
    expect(db.getCacheStats().telemetryFilesCount).toBe(0);
    db.upsertTelemetryMetadata(file());
    expect(db.getTelemetryFiles()).toEqual([file()]);
    expect(db.getCacheStats().telemetryFilesCount).toBe(1);
    db.clearTelemetryCache();
    expect(db.getTelemetryFiles()).toEqual([]);
  });

  it('clears only scan state; SQLite owns retained metadata', () => {
    const db = memoryDatabase();
    db.upsertTelemetryMetadata(file());
    const catalog = new TelemetryCatalog(db);
    catalog.clear();
    expect(db.getTelemetryFiles()).toEqual([file()]);
    expect(catalog.getScanStatus()).toMatchObject({ running: false, result: null, error: null });
  });

  it('runs a missing-directory refresh without deleting retained metadata', async () => {
    const db = memoryDatabase();
    db.upsertTelemetryMetadata(file());
    const catalog = new TelemetryCatalog(db);
    expect(await catalog.refresh('C:\\non_existent_telemetry_directory_xyz')).toBe(0);
    expect(catalog.getScanStatus()).toMatchObject({ running: false, result: { total: 0, added: 0, updated: 0, cached: 0 }, error: null });
    expect(catalog.getScanStatus().finishedAt).not.toBeNull();
    expect(db.getTelemetryFiles()).toEqual([file()]);
  });

  it('uses SQLite file versions for each scan, retries failures and publishes partial progress', async () => {
    const db = memoryDatabase();
    const previous = file();
    db.upsertTelemetryMetadata(previous);
    storeTelemetryFileSetup(db.getDb(), previous.filename, null);
    const changed = { ...previous, fileSizeBytes: 4096 };
    const enrich = vi.fn(async (_directory: string, options?: Parameters<typeof enrichDuckDbDirectory>[1]) => {
      expect(options?.cachedFiles?.get(previous.filePath)).toEqual(previous);
      options?.onFile?.(changed);
      expect(db.getTelemetryFiles()).toEqual([changed]);
      return [changed];
    });
    const catalog = new TelemetryCatalog(db, enrich);
    await catalog.refresh('C:\\fake');
    expect(catalog.getScanStatus().result).toEqual({ total: 1, added: 0, updated: 1, cached: 0 });
    const failed = { ...changed, enrichmentError: 'locked' };
    db.upsertTelemetryMetadata(failed);
    const retry = new TelemetryCatalog(db, async (_directory, options) => {
      expect(options?.cachedFiles?.get(previous.filePath)?.enrichmentError).toBe('locked');
      return [changed];
    });
    await retry.refresh('C:\\fake');
    expect(db.getTelemetryFiles()).toEqual([changed]);
  });

  it('shows progress while it runs and keeps the error of a file that could not be read', async () => {
    const db = memoryDatabase();
    const unreadable = { ...file('C:\\fake', 'locked.duckdb'), enrichmentError: 'database is locked' };
    const catalog = new TelemetryCatalog(db, async (_directory, options) => {
      options?.onProgress?.({ processed: 1, total: 2, currentFile: 'locked.duckdb', cached: false });
      expect(catalog.getScanStatus()).toMatchObject({ running: true, processed: 1, total: 2, currentFile: 'locked.duckdb' });
      return [file(), unreadable];
    });
    await catalog.refresh('C:\\fake');
    expect(db.getTelemetryFiles().find(stored => stored.filename === 'locked.duckdb')?.enrichmentError).toBe('database is locked');
    expect(catalog.getScanStatus()).toMatchObject({ running: false, result: { total: 2, added: 2 } });
  });

  it('reads a catalogued file once for its setup, then opens no unchanged file again', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-setups-'));
    try {
      const withSetup = 'Spa_P_2026-09-13T20_33_32Z.duckdb', without = 'Spa_Q_2026-09-13T21_33_32Z.duckdb';
      for (const name of [withSetup, without]) fs.writeFileSync(path.join(dir, name), 'data');
      const db = memoryDatabase();
      // Catalogued before setups were read: the old reader kept the setup JSON as the car.
      for (const listed of await scanDuckDbDirectory(dir)) db.upsertTelemetryMetadata({ ...listed, carType: carSetupJson() });
      duckdb.metadata.set(withSetup, { carType: 'BMW M4 LMGT3', CarSetup: carSetupJson() });
      duckdb.metadata.set(without, { carType: 'BMW M4 LMGT3' });
      duckdb.opened = [];
      const catalog = new TelemetryCatalog(db);
      await catalog.refresh(dir);
      expect(duckdb.opened.map(opened => path.basename(opened)).sort()).toEqual([withSetup, without]);
      expect(readSetupReadFilenames(db.getDb())).toEqual(new Set([withSetup, without]));
      expect(db.getDb().prepare('SELECT filename FROM telemetry_file_setups WHERE setup_id IS NOT NULL').all()).toEqual([{ filename: withSetup }]);
      expect(db.getTelemetryFiles().map(stored => stored.carType)).toEqual(['BMW M4 LMGT3', 'BMW M4 LMGT3']);
      duckdb.opened = [];
      await catalog.refresh(dir);
      expect(duckdb.opened).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports a directory that fails to scan', async () => {
    const catalog = new TelemetryCatalog(memoryDatabase(), async () => { throw new Error('access denied'); });
    await expect(catalog.refresh('C:\\fake')).rejects.toThrow('access denied');
    expect(catalog.getScanStatus().error).toBe('access denied');
  });

  it('ignores a stale refresh after the directory changes', async () => {
    const db = memoryDatabase();
    const resolvers = new Map<string, (files: DuckDbFileInfo[]) => void>();
    const enrichDirectory = vi.fn((directory: string) => new Promise<DuckDbFileInfo[]>(resolve => { resolvers.set(directory, resolve); }));
    const catalog = new TelemetryCatalog(db, enrichDirectory);
    const oldDirectory = 'C:\\telemetry-old', newDirectory = 'C:\\telemetry-new';
    const oldFile = file(oldDirectory, 'old.duckdb'), newFile = file(newDirectory, 'new.duckdb');
    const oldRefresh = catalog.refresh(oldDirectory);
    catalog.clear();
    const newRefresh = catalog.refresh(newDirectory);
    expect(catalog.refresh(newDirectory)).toBe(newRefresh);
    resolvers.get(newDirectory)?.([newFile]);
    await newRefresh;
    resolvers.get(oldDirectory)?.([oldFile]);
    await oldRefresh;
    expect(db.getTelemetryFiles()).toEqual([newFile]);
  });

  it('yields during bulk publication and stops a stale scan before publishing more files', async () => {
    const db = memoryDatabase();
    const files = Array.from({ length: 25 }, (_, index) => file('C:\\fake', `session-${index}.duckdb`));
    const catalog = new TelemetryCatalog(db, async () => files);
    const upsert = db.upsertTelemetryMetadata.bind(db);
    let published = 0;
    vi.spyOn(db, 'upsertTelemetryMetadata').mockImplementation(entry => {
      upsert(entry);
      if (++published === 1) setImmediate(() => catalog.clear());
    });
    const prune = vi.spyOn(db, 'pruneTelemetryLapCache');
    // Every file uses up a whole time slice, so the loop turns after each one.
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock += 1000);
    await catalog.refresh('C:\\fake');
    now.mockRestore();
    expect(published).toBeGreaterThan(0);
    expect(published).toBeLessThan(files.length);
    expect(prune).not.toHaveBeenCalled();
    expect(catalog.getScanStatus()).toMatchObject({ running: false, result: null, error: null });
  });
});
