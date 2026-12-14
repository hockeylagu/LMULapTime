import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SessionDatabase } from '../../../server/core/db.js';
import type { DetailedSession, ReplayMetadata } from '../../../shared/types/index.js';
import type { DuckDbLapTelemetry } from '../../../server/telemetry/duckdbTypes.js';
import type { TelemetryMetadataRecord } from '../../../server/core/dbTelemetryStore.js';
import type { ReplayFileEntry } from '../../../server/sessions/sessionXmlTypes.js';
import type { DuckDbFileInfo } from '../../../server/telemetry/telemetryMatcher.js';
import { readSessionLapStates } from '../../../server/sessions/sessionStrategy.js';
import { DuckDbReader } from '../../../server/telemetry/duckdbReader.js';
import { recordingState } from '../../../server/telemetry/telemetrySource.js';
import { decideTelemetryLinks, TELEMETRY_LINK_RULE, TelemetryLinks } from '../../../server/telemetry/telemetryLinks.js';
import type { TelemetrySessionCandidate } from '../../../server/telemetry/telemetryMatcher.js';

const state = (lap: number, fuel: number) => ({ lap, fuel, ve: null, tread: null });
const at = (iso: string) => Date.parse(iso);

const duck = (filename: string, iso: string, sessionType = 'P', lapsCount = 3): DuckDbFileInfo => ({
  filename,
  filePath: `C:\\Telemetry\\${filename}`,
  mtimeMs: at(iso),
  fileSizeBytes: 1024,
  trackName: 'Circuit de la Sarthe',
  sessionType,
  timestampStr: iso,
  timestampEpochMs: at(iso),
  lapsCount,
});

const session = (id: string, iso: string, replayName?: string): DetailedSession => ({
  id,
  trackVenue: 'Circuit de la Sarthe',
  trackCourse: 'Circuit de la Sarthe',
  sessionType: 'Practice',
  sessionName: 'P1',
  timestamp: at(iso),
  drivers: [],
  ...(replayName ? { matchingReplayFile: { name: replayName } } : {}),
} as unknown as DetailedSession);

const replay = (name: string, savedIso: string, durationSec = 600): ReplayFileEntry => ({
  name,
  path: `C:\\Replays\\${name}`,
  fileSizeBytes: 1,
  trackName: 'Circuit de la Sarthe',
  sessionCode: 'P1',
  mtimeMs: at(savedIso),
  durationSec,
});

const replayMetadata = { trackName: 'Circuit de la Sarthe', sessionType: 'P', durationSec: 600, drivers: [] } as unknown as ReplayMetadata;

const stored = (filename: string, matchedSessionId: string | null, matchedReplayFilename: string | null): TelemetryMetadataRecord => ({
  filename,
  filePath: `C:\\Telemetry\\${filename}`,
  mtimeMs: 0, fileSizeBytes: 0,
  matchedSessionId,
  matchedReplayFilename,
  lapsCount: 3,
});

const endsAt = (ends: Record<string, string>) => (s: TelemetrySessionCandidate) => (ends[s.id] ? at(ends[s.id]) : undefined);

describe('decideTelemetryLinks', () => {
  const none = { stored: [], replays: [], loadReplayMetadata: () => null };

  it('attaches both venue-only Bahrain recordings to the Paddock session in their time span', () => {
    const files = ['00:08:31', '00:12:57'].map(time => ({
      ...duck(`Bahrain International Circuit_P_${time}.duckdb`, `2026-10-11T${time}Z`),
      trackName: 'Bahrain International Circuit', driverName: 'Jordan Taylor',
    }));
    const paddock = {
      ...session('paddock', '2026-10-11T00:08:19.101Z', 'Paddock.Vcr'),
      trackVenue: 'Bahrain International Circuit', trackCourse: 'Bahrain Paddock Circuit',
      drivers: [{ name: 'Jordan Taylor' }], playerDriverName: 'Jordan Taylor',
    } as unknown as TelemetrySessionCandidate;
    const links = decideTelemetryLinks({
      ...none, files, sessions: [paddock], sessionEndMs: endsAt({ paddock: '2026-10-11T00:17:46Z' }),
    });
    expect(links).toEqual(files.map(file => ({ filename: file.filename, sessionId: 'paddock', replayName: 'Paddock.Vcr' })));
  });

  it('gives a file to the session it was recorded in, not to the empty sessions LMU saves after it', () => {
    // Le Mans, 2026-09-14: the practice (3 laps, 18:37-18:46) and two 0-lap sessions saved after it.
    const file = duck('Circuit de la Sarthe_P_2026-09-14T18_37_49Z.duckdb', '2026-09-14T18:37:49Z');
    const links = decideTelemetryLinks({
      ...none,
      files: [file],
      sessions: [
        session('15_33_32-97P1', '2026-09-14T19:31:10Z', 'Circuit de la Sarthe P1 50.Vcr'),
        session('14_48_31-61P1', '2026-09-14T18:46:32Z', 'Circuit de la Sarthe P1 49.Vcr'),
        session('14_46_14-22P1', '2026-09-14T18:37:31Z', 'Circuit de la Sarthe P1 48.Vcr'),
      ],
      sessionEndMs: endsAt({ '14_46_14-22P1': '2026-09-14T18:46:14Z', '14_48_31-61P1': '2026-09-14T18:48:31Z', '15_33_32-97P1': '2026-09-14T19:33:32Z' }),
    });

    expect(links).toEqual([{ filename: file.filename, sessionId: '14_46_14-22P1', replayName: 'Circuit de la Sarthe P1 48.Vcr' }]);
  });

  it('gives every file LMU wrote for a session to that session', () => {
    // Monza, 2026-09-18: two short 0-lap files seconds before the real one; a 0-lap session saved after.
    // Algarve, 2026-09-23: the car went out again 6 minutes into qualifying (laps 4-5 in the second file).
    const monza = ['17_52_11', '17_52_59', '17_53_06'].map(t => duck(`Monza_P_2026-09-18T${t}Z.duckdb`, `2026-09-18T${t.replace(/_/g, ':')}Z`));
    const algarve = ['19_19_18', '19_25_40'].map(t => duck(`Algarve_Q_2026-09-23T${t}Z.duckdb`, `2026-09-23T${t.replace(/_/g, ':')}Z`, 'Q'));
    const qualifying = { ...session('15_30_09-72Q1', '2026-09-23T19:18:30Z'), sessionType: 'Qualifying' as const, sessionName: 'Q1' } as DetailedSession;
    const links = decideTelemetryLinks({
      ...none,
      files: [...monza, ...algarve],
      sessions: [session('14_00_52-53P1', '2026-09-18T17:51:56Z'), session('14_03_29-09P1', '2026-09-18T18:01:07Z'), qualifying],
      sessionEndMs: endsAt({ '14_00_52-53P1': '2026-09-18T18:00:52Z', '14_03_29-09P1': '2026-09-18T18:03:29Z', '15_30_09-72Q1': '2026-09-23T19:30:09Z' }),
    });

    expect(links.map(link => [link.filename, link.sessionId])).toEqual([
      ...monza.map(file => [file.filename, '14_00_52-53P1']),
      ...algarve.map(file => [file.filename, '15_30_09-72Q1']),
    ]);
  });

  it('gives a file recorded as a session starts to that session, not the one that just ended', () => {
    const links = decideTelemetryLinks({
      ...none,
      files: [duck('start.duckdb', '2026-09-14T18:46:40Z')],
      sessions: [session('ended', '2026-09-14T18:00:00Z'), session('starting', '2026-09-14T18:46:30Z')],
      sessionEndMs: endsAt({ ended: '2026-09-14T18:46:14Z', starting: '2026-09-14T19:00:00Z' }),
    });

    expect(links).toEqual([{ filename: 'start.duckdb', sessionId: 'starting', replayName: null }]);
  });

  it('never revisits a stored match', () => {
    const links = decideTelemetryLinks({
      ...none,
      files: [duck('taken.duckdb', '2026-09-14T18:00:30Z')],
      stored: [stored('taken.duckdb', 'other', null)],
      sessions: [session('running', '2026-09-14T18:00:00Z')],
    });

    expect(links).toEqual([]);
  });

  it.each([false, true])('separates restarted races sharing their XML start (reverse order: %s)', reverse => {
    // Road Atlanta, 2026-10-08: Restart Race retains 17:59:52.301 in both result logs.
    // The new recording starts ten seconds after the empty attempt ends, inside clock slack.
    const attempts = [
      { ...session('empty', '2026-10-08T17:59:52.301Z', 'R1 2.Vcr'), sessionType: 'Race' as const, sessionName: 'R1' },
      { ...session('completed', '2026-10-08T17:59:52.301Z', 'R1 3.Vcr'), sessionType: 'Race' as const, sessionName: 'R1' },
    ];
    const links = decideTelemetryLinks({
      ...none,
      files: [
        duck('before-restart.duckdb', '2026-10-08T18:00:40Z', 'R', 0),
        duck('after-restart.duckdb', '2026-10-08T18:03:41Z', 'R', 22),
        duck('second-stint.duckdb', '2026-10-08T18:20:00Z', 'R', 8),
      ],
      sessions: reverse ? attempts.toReversed() : attempts,
      sessionEndMs: endsAt({ empty: '2026-10-08T18:03:31.718Z', completed: '2026-10-08T18:36:45.170Z' }),
    });

    expect(links).toEqual([
      { filename: 'before-restart.duckdb', sessionId: 'empty', replayName: 'R1 2.Vcr' },
      { filename: 'after-restart.duckdb', sessionId: 'completed', replayName: 'R1 3.Vcr' },
      { filename: 'second-stint.duckdb', sessionId: 'completed', replayName: 'R1 3.Vcr' },
    ]);
  });

  it('matches a replay with no session, when the file was recorded during it', () => {
    const file = duck('replay-only.duckdb', '2026-09-14T18:02:00Z', 'OTHER');
    const loaded: string[] = [];
    const links = decideTelemetryLinks({
      files: [file],
      stored: [],
      sessions: [],
      // Recorded 18:00-18:10; the other replay is days away.
      replays: [replay('P1 48.Vcr', '2026-09-14T18:10:00Z'), replay('Far P1 1.Vcr', '2026-09-20T18:10:00Z')],
      loadReplayMetadata: name => { loaded.push(name); return replayMetadata; },
    });

    expect(links).toEqual([{ filename: file.filename, sessionId: null, replayName: 'P1 48.Vcr' }]);
    // Replays not recording when the file started are not even loaded.
    expect(loaded).toEqual(['P1 48.Vcr']);
  });

  it('leaves venue-only telemetry unmatched when eligible sessions span Fuji layouts', () => {
    const file = { ...duck('Fuji_P1.duckdb', '2026-10-11T00:08:00Z'), trackName: 'Fuji Speedway' };
    const sessions = [
      { ...session('fuji-gp', '2026-10-11T00:00:00Z'), trackVenue: 'Fuji Speedway', trackCourse: 'Grand Prix Circuit (with Dunlop Chicane)' },
      { ...session('fuji-classic', '2026-10-11T00:00:00Z'), trackVenue: 'Fuji Speedway', trackCourse: 'Classic Circuit (without Dunlop Chicane)' },
    ];
    expect(decideTelemetryLinks({
      ...none, files: [file], sessions,
      sessionEndMs: endsAt({ 'fuji-gp': '2026-10-11T01:00:00Z', 'fuji-classic': '2026-10-11T01:00:00Z' }),
    })).toEqual([]);
  });

  it('honours explicit courses and refuses indistinguishable owners and failed metadata', () => {
    const iso = '2026-10-11T00:00:00Z';
    const classic = { ...session('classic', iso), trackVenue: 'Fuji Speedway', trackCourse: 'Classic Circuit (without Dunlop Chicane)' };
    const gp = { ...classic, id: 'gp', trackCourse: 'Grand Prix Circuit (with Dunlop Chicane)' };
    const file = { ...duck('Fuji.duckdb', iso), trackName: 'Fuji Speedway', trackCourse: classic.trackCourse };
    expect(decideTelemetryLinks({ ...none, files: [file], sessions: [gp, classic] })).toEqual([
      { filename: file.filename, sessionId: 'classic', replayName: null },
    ]);
    expect(decideTelemetryLinks({ ...none, files: [file], sessions: [classic, { ...classic, id: 'other' }] })).toEqual([]);
    expect(decideTelemetryLinks({ ...none, files: [{ ...file, enrichmentError: 'locked' }], sessions: [classic] })).toEqual([]);
  });

  it('leaves venue-only telemetry unmatched when eligible replay owners name different layouts', () => {
    const file = { ...duck('Fuji_P1.duckdb', '2026-10-11T00:08:00Z'), trackName: 'Fuji Speedway' };
    const replays = [replay('Fuji P1 GP.Vcr', '2026-10-11T00:10:00Z'), replay('Fuji P1 Classic.Vcr', '2026-10-11T00:10:00Z')];
    const metadataByName: Record<string, ReplayMetadata> = {
      'Fuji P1 GP.Vcr': { ...replayMetadata, trackVenue: 'Fuji Speedway', trackCourse: 'Grand Prix Circuit (with Dunlop Chicane)' },
      'Fuji P1 Classic.Vcr': { ...replayMetadata, trackVenue: 'Fuji Speedway', trackCourse: 'Classic Circuit (without Dunlop Chicane)' },
    };
    expect(decideTelemetryLinks({
      files: [file], stored: [], sessions: [], replays,
      loadReplayMetadata: name => metadataByName[name] ?? null,
    })).toEqual([]);
  });
});

describe('TelemetryLinks', () => {
  let db: SessionDatabase;
  let tempDir: string;
  const lap = { lapNumber: 1, lapTimeSec: 90, pointsCount: 0, sampleRateHz: 100, points: [] } as unknown as DuckDbLapTelemetry;

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-telemetry-links-'));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const onDisk = (file: DuckDbFileInfo): DuckDbFileInfo => {
    const filePath = path.join(tempDir, file.filename);
    fs.writeFileSync(filePath, '');
    return { ...file, filePath, fileSizeBytes: 0, mtimeMs: Math.floor(fs.statSync(filePath).mtimeMs) };
  };

  it('serves only session-owned files while retaining replay ownership for maintenance', async () => {
    db.upsertTelemetryMetadata(onDisk(duck('session.duckdb', '2026-09-14T18:00:00Z')), 's');
    db.upsertTelemetryMetadata(onDisk(duck('replay.duckdb', '2026-09-14T18:00:00Z')), undefined, 'P1 48.Vcr');
    const links = TelemetryLinks.load(db);

    expect(links.forSession(session('s', '2026-09-14T18:00:00Z', 'P1 48.Vcr'))).toBe('session.duckdb');
    expect(links.forSession(session('t', '2026-09-14T18:00:00Z', 'P1 48.Vcr'))).toBeUndefined();
    expect(links.forReplay('P1 48.Vcr', { id: 's' })).toBe('session.duckdb');
    expect(links.forReplay('P1 48.Vcr')).toBe('replay.duckdb');
    expect(links.forReplay('P1 49.Vcr')).toBeUndefined();
    await db.upsertTelemetryLapCache('session.duckdb', 1, lap);
    await db.upsertTelemetryLapCache('replay.duckdb', 1, lap);
    expect(db.getTelemetryMetadata('s').map(row => row.filename)).toEqual(['session.duckdb']);
    expect([...db.getTelemetryLapCacheFilenames('s')]).toEqual(['session.duckdb']);
    const scoped = TelemetryLinks.load(db, 's');
    expect(scoped.filesForSession('s')).toEqual(db.getTelemetryMetadata('s'));
    expect(scoped.forReplay('P1 48.Vcr')).toBeUndefined();
  });

  it('lists every file of a session in recording order and shows the one with the most laps', () => {
    db.upsertTelemetryMetadata(onDisk(duck('Algarve_Q_2026-09-23T19_25_40Z.duckdb', '2026-09-23T19:25:40Z', 'Q', 2)), 'q');
    db.upsertTelemetryMetadata(onDisk(duck('Algarve_Q_2026-09-23T19_19_18Z.duckdb', '2026-09-23T19:19:18Z', 'Q', 3)), 'q');
    db.upsertTelemetryMetadata(onDisk(duck('Algarve_Q_2026-09-23T19_18_49Z.duckdb', '2026-09-23T19:18:49Z', 'Q', 0)), 'q');
    const links = TelemetryLinks.load(db);

    expect(links.filesForSession('q').map(file => file.filename)).toEqual([
      'Algarve_Q_2026-09-23T19_18_49Z.duckdb', 'Algarve_Q_2026-09-23T19_19_18Z.duckdb', 'Algarve_Q_2026-09-23T19_25_40Z.duckdb',
    ]);
    expect(links.forSession({ id: 'q' })).toBe('Algarve_Q_2026-09-23T19_19_18Z.duckdb');
  });

  it('keeps the earliest strategy sample and discards a recording replaced during the read', async () => {
    const files = ['01', '02', '03'].map(index => onDisk(duck(index + '.duckdb', '2026-09-14T18:00:00Z')));
    for (const file of files.toReversed()) db.upsertTelemetryMetadata(file, 's');
    db.upsertTelemetryMetadata(onDisk(duck('other.duckdb', '2026-09-14T18:00:00Z')), 'other');
    db.upsertTelemetryMetadata(duck('missing.duckdb', '2026-09-14T18:00:00Z'), 's');
    await db.upsertTelemetryLapCache('missing.duckdb', 1, lap);
    const open = vi.spyOn(DuckDbReader.prototype, 'open').mockResolvedValue();
    const read = vi.spyOn(DuckDbReader.prototype, 'getLapEndStates')
      .mockResolvedValueOnce([state(1, 80)])
      .mockResolvedValueOnce([state(1, 79), state(2, 75)])
      .mockImplementationOnce(async () => {
        fs.writeFileSync(files[2].filePath, 'replacement');
        return [state(3, 70)];
      });
    try {
      expect(await readSessionLapStates(db, 's')).toEqual([state(1, 80), state(2, 75)]);
      expect(read).toHaveBeenCalledTimes(3);
    } finally {
      open.mockRestore();
      read.mockRestore();
    }
  });

  it('archives a replaced recording with its setup and laps, leaving the new generation unclaimed', async () => {
    const old = onDisk(duck('same.duckdb', '2026-09-14T18:00:00Z'));
    db.upsertTelemetryMetadata(old, 'old', 'old.Vcr');
    await db.upsertTelemetryLapCache(old.filename, 1, lap);
    const sql = db.getDb();
    sql.prepare('INSERT INTO telemetry_file_setups(filename,fixed_setup) VALUES (?,1)').run(old.filename);
    sql.prepare('INSERT INTO telemetry_file_free_settings VALUES (?,?)').run(old.filename, 'fuel');
    fs.writeFileSync(old.filePath, 'new');
    expect(TelemetryLinks.load(db).filesForSession('old')).toEqual([]);
    const replacement = { ...old, fileSizeBytes: 3, mtimeMs: Math.floor(fs.statSync(old.filePath).mtimeMs) };
    db.upsertTelemetryMetadata(replacement);
    db.linkTelemetryFiles([{ filename: old.filename, sessionId: 'stale', replayName: null }], [old]);
    const [archive] = db.getTelemetryMetadata('old');
    expect(archive.filename).not.toBe(old.filename);
    expect(archive.matchedReplayFilename).toBe('old.Vcr');
    expect(recordingState(archive)).toBe('missing');
    expect(TelemetryLinks.load(db).filesForSession('old')).toEqual([archive]);
    expect(db.getTelemetryFiles()).toEqual([replacement]);
    expect(db.getTelemetryMetadata().find(row => row.filename === old.filename)).toMatchObject({ matchedSessionId: null, matchedReplayFilename: null });
    expect(await db.getTelemetryLapCache(old.filename, 1)).toBeNull();
    db.pruneTelemetryLapCache(new Set([old.filename]), 0, 0);
    expect(await db.getTelemetryLapCache(archive.filename, 1)).toMatchObject({ lapTimeSec: lap.lapTimeSec, pointsLength: 0 });
    expect(sql.prepare('SELECT filename FROM telemetry_file_setups').pluck().get()).toBe(archive.filename);
    expect(sql.prepare('SELECT filename FROM telemetry_file_free_settings').pluck().get()).toBe(archive.filename);
    db.resetTelemetryLinksForRule('next');
    expect(db.getTelemetryMetadata('old')).toEqual([archive]);
  });

  it('preserves a deleted recording and its owner across matching rule changes', async () => {
    const file = duck('deleted.duckdb', '2026-09-14T18:00:00Z');
    db.upsertTelemetryMetadata(file, 'old');
    await db.upsertTelemetryLapCache(file.filename, 1, lap);
    db.resetTelemetryLinksForRule(TELEMETRY_LINK_RULE);
    expect(TelemetryLinks.load(db).filesForSession('old')).toMatchObject([{ filename: file.filename }]);
  });

  it('rejects publication when ownership changes while Brotli runs', async () => {
    const file = onDisk(duck('writing.duckdb', '2026-09-14T18:00:00Z'));
    db.upsertTelemetryMetadata(file, 'old');
    const [source] = db.getTelemetryMetadata('old');
    const pending = db.upsertTelemetryLapCache(file.filename, 1, lap, source);
    db.clearTelemetryCache();
    db.upsertTelemetryMetadata(file, 'new');
    await expect(pending).rejects.toThrow('recording changed');
    expect(await db.getTelemetryLapCache(file.filename, 1)).toBeNull();
  });

  it('keeps a deleted file only while some of its laps are cached', async () => {
    db.upsertTelemetryMetadata(duck('deleted.duckdb', '2026-09-14T18:00:00Z'), 's');
    expect(TelemetryLinks.load(db).forSession({ id: 's' })).toBeUndefined();

    await db.upsertTelemetryLapCache('deleted.duckdb', 1, lap);
    const links = TelemetryLinks.load(db);
    expect(links.forSession({ id: 's' })).toBe('deleted.duckdb');
    expect(recordingState(links.filesForSession('s')[0])).toBe('missing');
  });
});

describe('stored telemetry matches', () => {
  let db: SessionDatabase;

  beforeEach(() => {
    db = new SessionDatabase(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  it('never overwrites a stored match', () => {
    db.upsertTelemetryMetadata(duck('a.duckdb', '2026-09-14T18:00:00Z'));
    db.linkTelemetryFiles([{ filename: 'a.duckdb', sessionId: 'first', replayName: null }], db.getTelemetryFiles());
    db.linkTelemetryFiles([{ filename: 'a.duckdb', sessionId: 'second', replayName: 'P1 48.Vcr' }], db.getTelemetryFiles());

    expect(db.getTelemetryMetadata()[0]).toMatchObject({ matchedSessionId: 'first', matchedReplayFilename: 'P1 48.Vcr' });
  });

  it('clears the matches stored under an earlier rule once', () => {
    db.upsertTelemetryMetadata(duck('a.duckdb', '2026-09-14T18:00:00Z'), 'old', 'Old.Vcr');

    expect(db.resetTelemetryLinksForRule(TELEMETRY_LINK_RULE)).toBe(true);
    expect(db.getTelemetryMetadata()[0]).toMatchObject({ matchedSessionId: null, matchedReplayFilename: null });

    db.linkTelemetryFiles([{ filename: 'a.duckdb', sessionId: 'new', replayName: null }], db.getTelemetryFiles());
    expect(db.resetTelemetryLinksForRule(TELEMETRY_LINK_RULE)).toBe(false);
    expect(db.getTelemetryMetadata()[0]).toMatchObject({ matchedSessionId: 'new' });
  });
});
