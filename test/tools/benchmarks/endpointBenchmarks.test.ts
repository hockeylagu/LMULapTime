import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import Database from 'better-sqlite3';
import { describe, it, expect, vi } from 'vitest';
import { SessionDatabase } from '../../../server/core/db.js';
import { endpointInventory, coverageErrors } from '../../../tools/benchmarks/endpointInventory.js';
import { benchmarkCases, discoverCohort } from '../../../tools/benchmarks/endpointCases.js';
import { snapshotDatabase, startBenchmarkServer, measureRequest } from '../../../tools/benchmarks/endpointHarness.js';
import { summarize, timingDelta, comparisonReasons, renderReport, type BenchmarkRun } from '../../../tools/benchmarks/endpointReport.js';
import { SESSION_SUMMARY_PROJECTION_VERSION } from '../../../shared/types/sessionSummaries.js';
import { driver, lap, session } from '../../server/core/sessionRows/builders.js';
import { validateBenchmarkResponse } from '../../../tools/benchmarks/endpointValidation.js';

function run(): BenchmarkRun {
  return { schemaVersion: 1, timestamp: '2026-10-10T12:00:00.000Z', datasetHash: 'dataset', cohortHash: 'cohort', samples: 20,
    environment: { node: 'v24', platform: 'win32', architecture: 'x64', cpu: 'CPU', hostname: 'PC', pluginRevision: null },
    code: { commit: 'commit', dirty: false, diffHash: '' }, dataset: { sessions: 100 }, endpoints: [], measurements: [] };
}

describe('endpoint benchmark coverage and comparisons', () => {
  it('rejects empty or malformed representative responses instead of timing stale class identities', () => {
    for (const requiredCollection of ['entries', 'sessions', 'laps'] as const) {
      const item = { id: 'fixed-cohort', route: '/api/example', requiredCollection };
      expect(validateBenchmarkResponse(item, { [requiredCollection]: [{ id: 'result' }] })).toBe(1);
      for (const body of [null, {}, { [requiredCollection]: [] }, { [requiredCollection]: 'wrong' }]) {
        expect(() => validateBenchmarkResponse(item, body)).toThrow('check the fixed cohort');
      }
    }
    expect(validateBenchmarkResponse({ id: 'status', route: '/api/status' }, {})).toBeUndefined();
  });

  it('uses exact GT3 cohort identities and requires populated board, track and comparison results', () => {
    const db = new SessionDatabase(':memory:');
    try {
      const cases = benchmarkCases({ boards: [{ layout: 'spa_gp', carClass: 'GT3' }], sessions: [] }, db);
      for (const id of ['board-0', 'track-0', 'board-with-rival', 'compare-player', 'compare-all', 'picker-player', 'picker-all']) {
        const item = cases.find(candidate => candidate.id === id)!;
        expect(new URL(item.url!, 'http://localhost').searchParams.get('carClass')).toBe('GT3');
        expect(item.requiredCollection).toBeDefined();
      }
    } finally { db.close(); }
  });

  it('keeps the fixed player PB locator when the XML did not mark isPlayer', () => {
    const db = new SessionDatabase(':memory:');
    try {
      const fixture = session([driver('Opponent', [lap(1)]), driver('Player', [lap(1)])]);
      db.upsertSession(fixture, fixture.filePath, 1, 1);
      const cases = benchmarkCases({ boards: [], sessions: [], telemetry: {
        sessionId: fixture.id, driverOrdinal: 1, lapOrdinal: 0,
      } }, db);
      expect(cases.find(item => item.id === 'personal-best-player')?.url).toBe(`/api/sessions/${fixture.id}/drivers/1/personal-best`);
      expect(cases.find(item => item.id === 'personal-best-opponent')?.url).toBe(`/api/sessions/${fixture.id}/drivers/0/personal-best`);
    } finally { db.close(); }
  });

  it('preserves HTTP failures when Express returns an HTML error page', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      '<!DOCTYPE html><html><body><pre>SqliteError: no such column: undefined</pre></body></html>',
      { status: 500, headers: { 'Content-Type': 'text/html' } },
    ));
    try {
      const result = await measureRequest('http://localhost', '/api/sessions/example');
      expect(result.status).toBe(500);
      expect(result.body).toEqual({ error: 'SqliteError: no such column: undefined' });
    } finally { fetch.mockRestore(); }
  });

  it('times a binary response without parsing it as JSON', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      new Uint8Array([0x4c, 0x4d, 0x52, 0x50, 0, 1]), { status: 200, headers: { 'Content-Type': 'application/octet-stream' } },
    ));
    try {
      const result = await measureRequest('http://localhost', '/api/sessions/example/replay/poses?window=0');
      expect(result).toMatchObject({ status: 200, bytes: 6, body: null });
    } finally { fetch.mockRestore(); }
  });

  it('classifies every current endpoint, including optional routes without private data', () => {
    const db = new SessionDatabase(':memory:');
    try {
      const cohort = discoverCohort(db);
      const inventory = endpointInventory(process.cwd());
      expect(inventory.length).toBeGreaterThan(20);
      expect(coverageErrors(inventory, benchmarkCases(cohort, db))).toEqual([]);
      expect(coverageErrors([...inventory, { method: 'GET', route: '/api/new-feature' }], benchmarkCases(cohort, db)))
        .toContain('Missing benchmark case: GET /api/new-feature');
      expect(coverageErrors([{ method: 'POST', route: '/api/new-action' }], []))
        .toContain('Classify the effects of POST /api/new-action before benchmarking it.');
    } finally { db.close(); }
  });

  it('calculates median and nearest-rank p95 without changing the raw samples', () => {
    const samples = [4, 1, 3, 2];
    expect(summarize(samples)).toEqual({ medianMs: 2.5, p95Ms: 4, minMs: 1, maxMs: 4 });
    expect(samples).toEqual([4, 1, 3, 2]);
    expect(() => summarize([])).toThrow();
    expect(() => summarize([NaN])).toThrow();
  });

  it('flags meaningful regressions and shows deltas when only the database changed', () => {
    const before = { id: 'dashboard', route: '/api/dashboard', url: '/api/dashboard', medianMs: 20 };
    const after = { ...before, medianMs: 30 };
    expect(timingDelta(after, before)).toEqual({ ms: 10, percent: 50, regression: true });
    expect(timingDelta({ ...after, medianMs: 24 }, before)?.regression).toBe(false);
    expect(timingDelta(after, { ...before, url: '/api/dashboard?page=2' })).toBeNull();
    expect(timingDelta({ ...after, error: 'HTTP 500' }, before)).toBeNull();
    const oldRun = { ...run(), measurements: [before] };
    const newRun = { ...run(), measurements: [after] };
    expect(renderReport(newRun, oldRun)).toContain('**REGRESSION**');
    newRun.datasetHash = 'changed';
    expect(comparisonReasons(newRun, oldRun)).toEqual([]);
    const report = renderReport(newRun, oldRun);
    expect(report).not.toContain('Deltas are withheld');
    expect(report).toContain('+10.00 ms (+50.0%) **REGRESSION**');
  });

  it('states only the changed row counts with thousands separators when the database changed', () => {
    const oldRun = { ...run(), dataset: { sessions: 800, session_laps: 41200, cars: 5 } };
    const newRun = { ...run(), datasetHash: 'changed', dataset: { sessions: 813, session_laps: 42015, cars: 5 } };
    const report = renderReport(newRun, oldRun);
    expect(report).toContain('Database changed since the previous run: sessions 800 → 813, session_laps 41,200 → 42,015. Deltas include the effect of the data change.');
    expect(report).not.toContain('cars 5');
    expect(renderReport({ ...newRun, datasetHash: 'dataset' }, oldRun)).not.toContain('Database');
  });

  it('words a changed database with identical row counts and still withholds deltas for a changed cohort', () => {
    const oldRun = run();
    const same = renderReport({ ...run(), datasetHash: 'changed' }, oldRun);
    expect(same).toContain('Database content changed since the previous run (same row counts). Deltas include the effect of the data change.');
    const cohort = { ...run(), datasetHash: 'changed', cohortHash: 'other' };
    expect(comparisonReasons(cohort, oldRun)).toEqual(['request cohort changed']);
    expect(renderReport(cohort, oldRun)).toContain('Deltas are withheld');
  });

  it('copies committed WAL data without altering the original database, isolating benchmark writes', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'endpoint-benchmark-test-'));
    const sourcePath = path.join(directory, 'source.db');
    const snapshotPath = path.join(directory, 'snapshot.db');
    const source = new Database(sourcePath);
    source.pragma('journal_mode=WAL');
    source.exec('CREATE TABLE values_table (value INTEGER); INSERT INTO values_table VALUES (42)');
    try {
      const copying = snapshotDatabase(sourcePath, snapshotPath);
      source.exec('UPDATE values_table SET value = 43');
      await copying;
      const snapshot = new Database(snapshotPath);
      try {
        expect(snapshot.prepare('SELECT value FROM values_table').get()).toEqual({ value: 42 });
        snapshot.exec('DELETE FROM values_table');
        expect(source.prepare('SELECT value FROM values_table').get()).toEqual({ value: 43 });
      } finally { snapshot.close(); }
      await expect(snapshotDatabase(sourcePath, sourcePath)).rejects.toThrow('new, separate file');
    } finally {
      source.close();
      for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
      fs.rmdirSync(directory);
    }
  });

  it('rebuilds an outdated snapshot before serving HTTP and leaves the source database unchanged', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'endpoint-benchmark-rebuild-test-'));
    const sourcePath = path.join(directory, 'source.db');
    const snapshotPath = path.join(directory, 'snapshot.db');
    const source = new SessionDatabase(sourcePath);
    let server: Awaited<ReturnType<typeof startBenchmarkServer>> | undefined;
    const player = driver('Benchmark Driver', [lap(1)], { isPlayer: true });
    const fixture = session([player], { id: 'benchmark-rebuild-session' });
    try {
      source.upsertSession(fixture, fixture.filePath, 1, 1);
      source.getDb().prepare('UPDATE sessions SET projection_version = ? WHERE id = ?').run(0, fixture.id);
      expect(source.isSessionSummaryReady()).toBe(false);
      const sourceProjection = source.getDb().prepare('SELECT projection_version FROM sessions WHERE id = ?').get(fixture.id);

      await snapshotDatabase(sourcePath, snapshotPath);
      server = await startBenchmarkServer(snapshotPath);

      expect(server.store.isSessionSummaryReady()).toBe(true);
      expect(server.store.getDb().prepare('SELECT projection_version FROM sessions WHERE id = ?').get(fixture.id))
        .toEqual({ projection_version: SESSION_SUMMARY_PROJECTION_VERSION });
      const response = await measureRequest(server.baseUrl, '/api/dashboard?page=1&pageSize=5');
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ sessions: [{ id: fixture.id }] });
      // Every production router is mounted, the corner sequences' included.
      expect((await measureRequest(server.baseUrl, '/api/corner-sequences/maps')).status).toBe(200);
      expect(source.getDb().prepare('SELECT projection_version FROM sessions WHERE id = ?').get(fixture.id))
        .toEqual(sourceProjection);
      expect(source.isSessionSummaryReady()).toBe(false);
    } finally {
      if (server) await server.close();
      source.close();
      for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
      fs.rmdirSync(directory);
    }
  });
});
