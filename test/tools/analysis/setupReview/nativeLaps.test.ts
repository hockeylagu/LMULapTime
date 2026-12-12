import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { expect, it } from 'vitest';
import { DuckDbReader } from '../../../../server/telemetry/duckdbReader.js';
import { readSetupLap } from '../../../../tools/analysis/setupReview/nativeLaps.js';

it('uses the selected interval for both setup measures and telemetry after lap numbering restarts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'setup-laps-'));
  const path = join(dir, 'restart.duckdb');
  const reader = new DuckDbReader(path);
  try {
    const instance = await DuckDBInstance.create(path);
    const db = await instance.connect();
    try {
      await db.run(`
        CREATE TABLE channelsList (channelName VARCHAR, frequency INTEGER, unit VARCHAR);
        INSERT INTO channelsList VALUES ('GPS Time', 10, 's'), ('Ground Speed', 10, 'km/h');
        CREATE TABLE "Lap" (ts DOUBLE, value INTEGER);
        INSERT INTO "Lap" VALUES (10,3), (110,4), (400,3), (496,4), (510,3), (610,4);
        CREATE TABLE "GPS Time" AS SELECT i / 10.0::DOUBLE AS value FROM range(6100) t(i);
        CREATE TABLE "Ground Speed" AS SELECT IF(i < 4000, 100, 200)::FLOAT AS value FROM range(6100) t(i);
      `);
    } finally {
      db.closeSync();
      instance.closeSync();
    }
    await reader.open();
    const readers = [{ reader }];
    expect(await readSetupLap(readers, 3, 100)).toBeNull();
    const selected = await readSetupLap(readers, 3, 96);
    expect(selected?.lap.startTs).toBe(400);
    expect(selected?.telemetry.points[0].speedKmh).toBe(200);
  } finally {
    await reader.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
