import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionDatabase } from '../../../server/core/db.js';
import { ReplayRecordingService } from '../../../server/replay/replayRecordingService.js';
import { loadSessionReplay, type SessionReplaySources } from '../../../server/replay/sessionReplay.js';
import { createSliceVcrBuffer } from '../../utils/mockVcr.js';
import { driver, lap, session } from '../core/sessionRows/builders.js';

describe('loadSessionReplay', () => {
  let db: SessionDatabase;
  let tempDir: string;
  let sources: SessionReplaySources;

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-session-replay-'));
    fs.writeFileSync(path.join(tempDir, 'Loader_P1.Vcr'), createSliceVcrBuffer({ drivers: [
      { name: 'Player One', vehicleId: 'A', team: 'Test', carNumber: '1' },
      { name: 'Other Driver', vehicleId: 'B', team: 'Test', carNumber: '2' },
    ] }));
    db.upsertSession(session([
      driver('Player One', [lap(1), lap(2)], { isPlayer: true }),
      driver('Other Driver', [lap(1), lap(2), lap(3)]),
    ], { id: 'with-replay', matchingReplayFile: { name: 'Loader_P1.Vcr' } as never }), 'with-replay.xml', 1, 1);
    db.upsertSession(session([driver('Player One', [lap(1)], { isPlayer: true })], { id: 'no-replay' }), 'no-replay.xml', 1, 1);
    sources = { sessionDb: db, replaysDir: tempDir, replayRecordings: new ReplayRecordingService(db), currentParser: { configuredPlayerName: 'Player One' } };
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('is null without the session or its replay link', () => {
    expect(loadSessionReplay(sources, 'missing', 'all')).toBeNull();
    expect(loadSessionReplay(sources, 'no-replay', 'all')).toBeNull();
  });

  it('matches the replay drivers to the session and gives each its session ordinal and lap ordinals', () => {
    const replay = loadSessionReplay(sources, 'with-replay', 'all');
    expect(replay?.replayName).toBe('Loader_P1.Vcr');
    expect(replay?.composed.drivers.map(entry => [entry.name, entry.sessionDriverOrdinal, entry.sessionLapOrdinals])).toEqual([
      ['Player One', 0, { 1: 0, 2: 1 }],
      ['Other Driver', 1, { 1: 0, 2: 1, 3: 2 }],
    ]);
    expect([...replay?.drivers.values() ?? []].map(entry => entry.name)).toEqual(['Player One', 'Other Driver']);
    expect(replay?.links.filesForSession('with-replay')).toEqual([]);
  });

  it("reads only the requested driver's and the player's laps for one driver", () => {
    const own = loadSessionReplay(sources, 'with-replay', 0);
    expect(own?.session.drivers.map(entry => entry.laps.length)).toEqual([2, 0]);
    const other = loadSessionReplay(sources, 'with-replay', 1);
    expect(other?.session.drivers.map(entry => entry.laps.length)).toEqual([2, 3]);
  });

  it('serves the stored metadata once LMU has deleted the replay', () => {
    const before = loadSessionReplay(sources, 'with-replay', 'all');
    fs.rmSync(path.join(tempDir, 'Loader_P1.Vcr'));
    expect(loadSessionReplay(sources, 'with-replay', 'all')?.metadata).toEqual(before?.metadata);
  });
});
