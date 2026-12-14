import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Stands in for the DuckDB file: what the next reader opened will report, and every reader opened.
const duckdb = vi.hoisted(() => ({
  metadata: {} as Record<string, unknown>,
  laps: [] as Array<{ lapTimeSec: number }>,
  openError: null as Error | null,
  opened: [] as Array<{ filePath: string; closed: boolean }>,
}));
vi.mock('../../../server/telemetry/duckdbReader.js', () => ({
  DuckDbReader: class {
    private readonly handle: { filePath: string; closed: boolean };
    constructor(filePath: string) {
      this.handle = { filePath, closed: false };
      duckdb.opened.push(this.handle);
    }
    async open() { if (duckdb.openError) throw duckdb.openError; }
    async getMetadata() { return duckdb.metadata; }
    async getLapList() { return duckdb.laps; }
    async close() { this.handle.closed = true; }
  },
}));

import {
  parseDuckDbFilename,
  scanDuckDbDirectory,
  enrichDuckDbFileInfo,
  normalizeSessionType,
  findDuckDbForSession,
  findDuckDbForReplay,
  enrichDuckDbDirectory,
  DuckDbFileInfo,
} from '../../../server/telemetry/telemetryMatcher.js';
import { DetailedSession, ReplayMetadata } from '../../../shared/types/index.js';

const makeCandidate = (name: string, timestampEpochMs: number): DuckDbFileInfo => ({
  filename: name, filePath: name, mtimeMs: 0, fileSizeBytes: 1,
  trackName: 'Spa-Francorchamps', sessionType: 'P', timestampStr: '', timestampEpochMs,
});

const at = (filename: string, iso: string): DuckDbFileInfo => ({
  filename, filePath: `C:\\fake\\${filename}`, mtimeMs: 0, fileSizeBytes: 1024,
  trackName: 'Spa', sessionType: 'R', timestampStr: iso, timestampEpochMs: Date.parse(iso),
});

describe('telemetryMatcher', () => {
  it('parses typical DuckDB telemetry filenames accurately', () => {
    const parsed1 = parseDuckDbFilename('Bahrain International Circuit_P_2026-09-13T20_33_32Z.duckdb');
    expect(parsed1).not.toBeNull();
    expect(parsed1!.trackName).toBe('Bahrain International Circuit');
    expect(parsed1!.sessionType).toBe('P');
    expect(parsed1!.timestampStr).toBe('2026-09-13T20:33:32Z');
    expect(parsed1!.timestampEpochMs).toBeGreaterThan(0);

    const parsed2 = parseDuckDbFilename('Autodromo Nazionale Monza_Q_2026-09-08T09_03_49Z.duckdb');
    expect(parsed2).not.toBeNull();
    expect(parsed2!.trackName).toBe('Autodromo Nazionale Monza');
    expect(parsed2!.sessionType).toBe('Q');
  });

  it('preserves underscore-containing track names in fallback filenames', () => {
    const parsed = parseDuckDbFilename('Circuit_de_la_Sarthe_R_partial.duckdb');
    expect(parsed).toEqual({
      trackName: 'Circuit_de_la_Sarthe',
      sessionType: 'R',
      timestampStr: '',
      timestampEpochMs: 0,
    });
  });

  it('normalizes session types correctly', () => {
    expect(normalizeSessionType('P')).toBe('P');
    expect(normalizeSessionType('PRACTICE 1')).toBe('P');
    expect(normalizeSessionType('Qualify')).toBe('Q');
    expect(normalizeSessionType('R1')).toBe('R');
    expect(normalizeSessionType('Race')).toBe('R');
    expect(normalizeSessionType('Warmup')).toBe('W');
  });

  it('matches DuckDb file to a session based on track, session type, and time proximity', () => {
    const duckFiles: DuckDbFileInfo[] = [
      {
        filename: 'Bahrain International Circuit_P_2026-09-13T20_33_32Z.duckdb',
        filePath: 'C:\\fake\\Bahrain.duckdb',
        mtimeMs: 1773606812000,
        fileSizeBytes: 1024,
        trackName: 'Bahrain International Circuit',
        sessionType: 'P',
        timestampStr: '2026-09-13T20:33:32Z',
        timestampEpochMs: new Date('2026-09-13T20:33:32Z').getTime(),
      },
      {
        filename: 'Autodromo Nazionale Monza_R_2026-09-08T09_13_20Z.duckdb',
        filePath: 'C:\\fake\\Monza.duckdb',
        mtimeMs: 1773134000000,
        fileSizeBytes: 1024,
        trackName: 'Autodromo Nazionale Monza',
        sessionType: 'R',
        timestampStr: '2026-09-08T09:13:20Z',
        timestampEpochMs: new Date('2026-09-08T09:13:20Z').getTime(),
      },
    ];

    const mockSession = {
      id: 'session-1',
      trackVenue: 'Autodromo Nazionale Monza',
      trackCourse: 'Grand Prix',
      sessionType: 'Race',
      timestamp: '2026-09-08T09:14:00Z', // 40 seconds delta
      drivers: [],
    } as unknown as DetailedSession;

    const matched = findDuckDbForSession(duckFiles, mockSession);
    expect(matched).not.toBeNull();
    expect(matched!.file.trackName).toBe('Autodromo Nazionale Monza');
    expect(matched!.file.sessionType).toBe('R');
  });

  it('matches Le Mans aliases and chooses the nearest telemetry session', () => {
    const duckFiles: DuckDbFileInfo[] = [
      {
        filename: 'Circuit de la Sarthe_R_2026-09-14T18_58_09Z.duckdb',
        filePath: 'C:\\fake\\lemans-old.duckdb',
        mtimeMs: 0,
        fileSizeBytes: 1024,
        trackName: 'Circuit de la Sarthe',
        sessionType: 'R',
        timestampStr: '2026-09-14T18:58:09Z',
        timestampEpochMs: new Date('2026-09-14T18:58:09Z').getTime(),
      },
      {
        filename: 'Circuit de la Sarthe_R_2026-09-14T19_42_54Z.duckdb',
        filePath: 'C:\\fake\\lemans-last.duckdb',
        mtimeMs: 0,
        fileSizeBytes: 1024,
        trackName: 'Circuit de la Sarthe',
        sessionType: 'R',
        timestampStr: '2026-09-14T19:42:54Z',
        timestampEpochMs: new Date('2026-09-14T19:42:54Z').getTime(),
      },
    ];

    const session = {
      id: 'lemans-session',
      trackVenue: 'Le Mans',
      trackCourse: '24 Heures du Mans',
      sessionType: 'Race',
      timestamp: '2026-09-14T19:43:10Z',
      drivers: [],
    } as unknown as DetailedSession;

    expect(findDuckDbForSession(duckFiles, session)?.file.filename).toBe(
      'Circuit de la Sarthe_R_2026-09-14T19_42_54Z.duckdb'
    );
  });

  it('allows local versus UTC timestamp drift when matching a session', () => {
    const duckFile: DuckDbFileInfo = {
      filename: 'Circuit de la Sarthe_R_2026-09-14T18_58_09Z.duckdb',
      filePath: 'C:\\fake\\lemans.duckdb',
      mtimeMs: 0,
      fileSizeBytes: 1024,
      trackName: 'Circuit de la Sarthe',
      sessionType: 'R',
      timestampStr: '2026-09-14T18:58:09Z',
      timestampEpochMs: new Date('2026-09-14T18:58:09Z').getTime(),
    };
    const session = {
      id: 'lemans-offset-session',
      trackVenue: 'Circuit de la Sarthe',
      trackCourse: 'Circuit de la Sarthe',
      sessionType: 'Race',
      timestamp: '2026-09-14T15:31:10',
      drivers: [],
    } as unknown as DetailedSession;

    expect(findDuckDbForSession([duckFile], session)?.file).toBe(duckFile);
  });

  it('prefers the larger recording when duplicate files belong to one session burst', () => {
    const partial: DuckDbFileInfo = {
      filename: 'Circuit de la Sarthe_R_partial.duckdb',
      filePath: 'C:\\fake\\partial.duckdb',
      mtimeMs: 0,
      fileSizeBytes: 1024,
      trackName: 'Circuit de la Sarthe',
      sessionType: 'R',
      timestampStr: '2026-09-14T18:58:09Z',
      timestampEpochMs: new Date('2026-09-14T18:58:09Z').getTime(),
    };
    const complete = { ...partial,
      filename: 'Circuit de la Sarthe_R_complete.duckdb',
      filePath: 'C:\\fake\\complete.duckdb',
      fileSizeBytes: 37 * 1024 * 1024,
      timestampStr: '2026-09-14T18:58:30Z',
      timestampEpochMs: new Date('2026-09-14T18:58:30Z').getTime(),
    };
    const session = {
      id: 'lemans-duplicate-session',
      trackVenue: 'Circuit de la Sarthe',
      trackCourse: 'Circuit de la Sarthe',
      sessionType: 'Race',
      timestamp: '2026-09-14T18:58:00Z',
      drivers: [],
    } as unknown as DetailedSession;

    expect(findDuckDbForSession([partial, complete], session)?.file).toBe(complete);
  });

  it('matches DuckDb file to a replay metadata object', () => {
    const duckFiles: DuckDbFileInfo[] = [
      {
        filename: 'Bahrain International Circuit_P_2026-09-13T20_33_32Z.duckdb',
        filePath: 'C:\\fake\\Bahrain.duckdb',
        mtimeMs: 1773606812000,
        fileSizeBytes: 1024,
        trackName: 'Bahrain International Circuit',
        sessionType: 'P',
        timestampStr: '2026-09-13T20:33:32Z',
        timestampEpochMs: new Date('2026-09-13T20:33:32Z').getTime(),
      },
    ];

    const mockReplay: ReplayMetadata = {
      filename: 'Bahrain_P1.Vcr',
      filePath: 'C:\\fake\\Bahrain_P1.Vcr',
      fileSizeBytes: 1024,
      mtimeMs: 1773606812000,
      trackName: 'Bahrain International Circuit',
      sessionType: 'Practice',
      timeSliceCount: 100,
      totalEvents: 10,
      durationSec: 120,
      drivers: [],
    };

    const matched = findDuckDbForReplay(duckFiles, mockReplay, new Date('2026-09-13T20:33:40Z').getTime());
    expect(matched).not.toBeNull();
    expect(matched!.file.trackName).toBe('Bahrain International Circuit');
  });

  it('rejects a low-margin session match instead of silently choosing one candidate', () => {
    const first = {
      filename: 'Spa_P_2026-09-14T10_00_00Z.duckdb',
      filePath: 'C:\\fake\\spa-first.duckdb',
      mtimeMs: 0,
      fileSizeBytes: 1024,
      trackName: 'Spa-Francorchamps',
      sessionType: 'P',
      timestampStr: '2026-09-14T10:00:00Z',
      timestampEpochMs: new Date('2026-09-14T10:00:00Z').getTime(),
    } satisfies DuckDbFileInfo;
    const second = { ...first,
      filename: 'Spa_P_2026-09-14T10_00_08Z.duckdb',
      filePath: 'C:\\fake\\spa-second.duckdb',
      timestampStr: '2026-09-14T10:00:08Z',
      timestampEpochMs: new Date('2026-09-14T10:00:08Z').getTime(),
    };
    const session = {
      id: 'ambiguous-session',
      trackVenue: 'Spa-Francorchamps',
      trackCourse: 'Grand Prix',
      sessionType: 'Practice',
      timestamp: '2026-09-14T10:00:04Z',
      drivers: [],
    } as unknown as DetailedSession;

    expect(findDuckDbForSession([first, second], session)).toBeNull();
  });

  it('returns null for empty candidates and rejects incompatible track or session type', () => {
    const session = {
      id: 'session', trackVenue: 'Spa-Francorchamps', trackCourse: 'Grand Prix',
      sessionType: 'Race', timestamp: '2026-09-14T10:00:00Z', drivers: [],
    } as unknown as DetailedSession;
    expect(findDuckDbForSession([], session)).toBeNull();

    const wrongTrack: DuckDbFileInfo = {
      filename: 'Bahrain_R_2026-09-14T10_00_00Z.duckdb', filePath: 'wrong', mtimeMs: 0,
      fileSizeBytes: 1, trackName: 'Bahrain', sessionType: 'R', timestampStr: '', timestampEpochMs: 0,
    };
    const wrongType = { ...wrongTrack, trackName: 'Spa-Francorchamps', sessionType: 'P' };
    expect(findDuckDbForSession([wrongTrack, wrongType], session)).toBeNull();
  });

  it('uses a single untimed candidate but rejects multiple untimed candidates', () => {
    const replay: ReplayMetadata = {
      filename: 'Spa_P1.Vcr', filePath: 'C:\\fake\\Spa_P1.Vcr', fileSizeBytes: 1, mtimeMs: 0,
      trackName: 'Spa-Francorchamps', sessionType: 'Practice', timeSliceCount: 1, totalEvents: 1,
      durationSec: 1, drivers: [],
    };
    const candidate: DuckDbFileInfo = {
      filename: 'Spa_P_partial.duckdb', filePath: 'single', mtimeMs: 0, fileSizeBytes: 1,
      trackName: 'Spa-Francorchamps', sessionType: 'P', timestampStr: '', timestampEpochMs: 0,
    };
    expect(findDuckDbForReplay([candidate], replay)?.file).toBe(candidate);
    expect(findDuckDbForReplay([candidate, { ...candidate, filename: 'Spa_P_other.duckdb', filePath: 'other' }], replay)).toBeNull();
  });

  it('attaches named session telemetry only to the uniquely identified player', () => {
    const session = {
      id: 'ann-session', filePath: 'ann.xml', timestamp: 0,
      trackVenue: 'Autodromo Nazionale Monza', trackCourse: 'Grand Prix', sessionType: 'Practice', sessionName: 'P1',
      drivers: [{ name: 'Ann' }, { name: 'Joann' }], playerDriverName: 'Ann',
    };
    const file: DuckDbFileInfo = {
      filename: 'Monza_P.duckdb', filePath: 'Monza_P.duckdb', mtimeMs: 0, fileSizeBytes: 1,
      trackName: 'Autodromo Nazionale Monza', sessionType: 'P', timestampStr: '', timestampEpochMs: 0,
      driverName: 'Joann',
    };

    expect(findDuckDbForSession([file], session)).toBeNull();
    expect(findDuckDbForSession([{ ...file, driverName: 'Ann' }], session)?.file.driverName).toBe('Ann');
    expect(findDuckDbForSession([file], { ...session, playerDriverName: undefined })).toBeNull();
  });

  it('attaches named replay telemetry only to the uniquely marked player', () => {
    const replay: ReplayMetadata = {
      filename: 'Monza_P1.Vcr', filePath: 'Monza_P1.Vcr', fileSizeBytes: 1, mtimeMs: 0,
      trackName: 'Autodromo Nazionale Monza', sessionType: 'Practice', timeSliceCount: 1, totalEvents: 1,
      durationSec: 1, drivers: [
        { slot: 0, name: 'Ann', carNumber: '1', vehicleId: 'car-a', isPlayer: true },
        { slot: 1, name: 'Joann', carNumber: '2', vehicleId: 'car-b' },
      ],
    };
    const file: DuckDbFileInfo = {
      filename: 'Monza_P.duckdb', filePath: 'Monza_P.duckdb', mtimeMs: 0, fileSizeBytes: 1,
      trackName: 'Autodromo Nazionale Monza', sessionType: 'P', timestampStr: '', timestampEpochMs: 0,
      driverName: 'Joann',
    };
    expect(findDuckDbForReplay([file], replay, 0)).toBeNull();
    expect(findDuckDbForReplay([{ ...file, driverName: 'Ann' }], replay, 0)?.file.driverName).toBe('Ann');
    expect(findDuckDbForReplay([{ ...file, driverName: '' }], replay, 0)).toBeNull();
  });

  it('rejects replay candidates outside the time window and with mismatched drivers', () => {
    const replay: ReplayMetadata = {
      filename: 'Spa_P1.Vcr', filePath: 'C:\\fake\\Spa_P1.Vcr', fileSizeBytes: 1, mtimeMs: 0,
      trackName: 'Spa-Francorchamps', sessionType: 'Practice', timeSliceCount: 1, totalEvents: 1,
      durationSec: 1, drivers: [{ slot: 1, name: 'Jordan', carNumber: '1', vehicleId: 'car' }],
    };
    const candidate: DuckDbFileInfo = {
      filename: 'Spa_P_2026.duckdb', filePath: 'candidate', mtimeMs: 0, fileSizeBytes: 1,
      trackName: 'Spa-Francorchamps', sessionType: 'P', timestampStr: '', timestampEpochMs: 2_000_000,
      driverName: 'Other Driver',
    };
    expect(findDuckDbForReplay([candidate], replay, 0, 300)).toBeNull();
  });

  it('prefers the nearest replay candidate when the time margin is unambiguous', () => {
    const replay: ReplayMetadata = {
      filename: 'Spa_P1.Vcr', filePath: 'C:\\fake\\Spa_P1.Vcr', fileSizeBytes: 1, mtimeMs: 0,
      trackName: 'Spa-Francorchamps', sessionType: 'Practice', timeSliceCount: 1, totalEvents: 1,
      durationSec: 1, drivers: [],
    };
    const nearest = makeCandidate('nearest.duckdb', 105_000);
    const distant = makeCandidate('distant.duckdb', 120_000);
    expect(findDuckDbForReplay([distant, nearest], replay, 100_000)?.file.filename).toBe('nearest.duckdb');
  });

  it('matches replay to DuckDB using durationSec when replay file mtimeMs was recorded at session end', () => {
    const replay: ReplayMetadata = {
      filename: 'Daytona_R1.Vcr',
      filePath: 'C:\\fake\\Daytona_R1.Vcr',
      fileSizeBytes: 1,
      mtimeMs: 12_400_000,
      trackName: 'Daytona International Speedway',
      sessionType: 'Race',
      timeSliceCount: 100,
      totalEvents: 1,
      durationSec: 2400, // 40-minute race
      drivers: [{ slot: 0, name: 'Jordan Taylor', isPlayer: true, vehicleId: 'car' }],
    };
    const candidate: DuckDbFileInfo = {
      filename: 'Daytona_R_session_start.duckdb',
      filePath: 'C:\\fake\\Daytona.duckdb',
      mtimeMs: 0,
      fileSizeBytes: 1000,
      trackName: 'Daytona International Speedway',
      sessionType: 'R',
      timestampStr: '',
      timestampEpochMs: 10_000_000, // session start time matches 12_400_000 - 2400*1000
      driverName: 'Jordan Taylor',
    };
    const matched = findDuckDbForReplay([candidate], replay, 12_400_000, 300);
    expect(matched).not.toBeNull();
    expect(matched?.file.filename).toBe('Daytona_R_session_start.duckdb');
  });

  describe('enrichDuckDbDirectory', () => {
    it('returns an empty array when directory does not exist', async () => {
      const progressUpdates: unknown[] = [];
      const results = await enrichDuckDbDirectory('C:\\non_existent_telemetry_directory_xyz', {
        onProgress: (p) => progressUpdates.push(p),
      });
      expect(results).toEqual([]);
      expect(progressUpdates).toHaveLength(0);
    });
  });

  it('rejects a low-margin replay match instead of silently choosing one candidate', () => {
    const replay = { filename: 'Spa R1.Vcr', trackName: 'Spa', sessionType: 'Race', drivers: [] } as unknown as ReplayMetadata;
    const savedAt = Date.parse('2026-09-14T11:00:00Z');

    expect(findDuckDbForReplay([at('a.duckdb', '2026-09-14T11:00:10Z'), at('b.duckdb', '2026-09-14T11:00:12Z')], replay, savedAt)).toBeNull();
    expect(findDuckDbForReplay([at('a.duckdb', '2026-09-14T11:00:10Z'), at('b.duckdb', '2026-09-14T11:03:00Z')], replay, savedAt)?.file.filename).toBe('a.duckdb');
  });

  describe('reading the telemetry folder', () => {
    let dir: string;
    const spaName = 'Spa_P_2026-09-13T20_33_32Z.duckdb';

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-duckdb-'));
      duckdb.metadata = {};
      duckdb.laps = [];
      duckdb.openError = null;
      duckdb.opened = [];
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('lists the DuckDB files it can name, with their size and filename time', async () => {
      fs.writeFileSync(path.join(dir, spaName), 'x'.repeat(10));
      fs.writeFileSync(path.join(dir, 'notes.txt'), '');
      fs.writeFileSync(path.join(dir, 'unnamed.duckdb'), '');

      const files = await scanDuckDbDirectory(dir);

      expect(files).toHaveLength(1);
      expect(files[0]).toMatchObject({
        filename: spaName, filePath: path.join(dir, spaName), fileSizeBytes: 10,
        trackName: 'Spa', sessionType: 'P', timestampEpochMs: Date.parse('2026-09-13T20:33:32Z'),
      });
    });

    it('reads recording metadata and reuses it through the version-checked catalog', async () => {
      fs.writeFileSync(path.join(dir, spaName), '');
      duckdb.metadata = { trackName: 'Circuit de Spa-Francorchamps', sessionType: 'Q', driverName: 'Test Driver', carType: 'Porsche 963', RecordingTime: '2026-09-13T19_30_00Z' };
      duckdb.laps = [{ lapTimeSec: 12 }, { lapTimeSec: 139.4 }, { lapTimeSec: 137.9 }];

      const [listed] = await scanDuckDbDirectory(dir);
      const { file: enriched, setup } = await enrichDuckDbFileInfo(listed);

      expect(enriched).toMatchObject({
        trackName: 'Circuit de Spa-Francorchamps', sessionType: 'Q', driverName: 'Test Driver', carType: 'Porsche 963',
        timestampEpochMs: Date.parse('2026-09-13T19:30:00Z'), lapsCount: 3, bestLapTime: 137.9,
      });
      // The setup is returned beside the file's info, never inside it (the info is stored whole).
      expect(setup).toBeNull();
      expect(enriched).not.toHaveProperty('setup');
      expect(duckdb.opened[0].closed).toBe(true);
      const cachedFiles = new Map([[enriched.filePath, enriched]]);
      const [reused] = await enrichDuckDbDirectory(dir, { cachedFiles });
      expect(reused).toBe(enriched);
      expect(duckdb.opened).toHaveLength(1);

      // Replacing a file must not leave the old metadata in a process-wide path cache,
      // including when reading its replacement fails.
      fs.writeFileSync(enriched.filePath, 'replacement');
      duckdb.openError = new Error('database is locked');
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const [replacement] = await enrichDuckDbDirectory(dir, { cachedFiles });
      expect(replacement).toMatchObject({ trackName: 'Spa', sessionType: 'P', enrichmentError: 'database is locked' });
      expect(replacement.driverName).toBeUndefined();
    });

    it('keeps the event loop available while publishing an entirely cached folder', async () => {
      // Every item uses up a whole time slice, so the loop turns after each one.
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => clock += 1000);
      for (const name of ['Spa_P_2026-09-13T20_33_32Z.duckdb', 'Spa_Q_2026-09-13T21_33_32Z.duckdb', 'Spa_R_2026-09-13T22_33_32Z.duckdb']) {
        fs.writeFileSync(path.join(dir, name), 'cached');
      }
      const files = await scanDuckDbDirectory(dir);
      const cachedFiles = new Map(files.map(file => [file.filePath, file]));
      let published = 0;
      const callbacks: number[] = [];
      const result = await enrichDuckDbDirectory(dir, { cachedFiles, onFile: () => {
        published++;
        setImmediate(() => callbacks.push(published));
      } });
      expect(result).toEqual(files);
      expect(duckdb.opened).toHaveLength(0);
      expect(callbacks).toEqual([1, 2, 3]);
      vi.restoreAllMocks();
    });

    it('keeps the filename values and records the error when the file cannot be read', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fs.writeFileSync(path.join(dir, 'Monza_R_2026-09-13T20_33_32Z.duckdb'), '');
      duckdb.openError = new Error('database is locked');

      const [listed] = await scanDuckDbDirectory(dir);
      const enriched = await enrichDuckDbFileInfo(listed);

      expect(enriched.file).toMatchObject({ trackName: 'Monza', sessionType: 'R', enrichmentError: 'database is locked' });
      expect(enriched).not.toHaveProperty('setup');
      expect(duckdb.opened[0].closed).toBe(true);
    });

    it('re-reads only the files that changed or failed last time', async () => {
      for (const name of ['Spa_P_2026-09-13T20_33_32Z.duckdb', 'Spa_Q_2026-09-13T21_33_32Z.duckdb', 'Spa_R_2026-09-13T22_33_32Z.duckdb']) {
        fs.writeFileSync(path.join(dir, name), 'data');
      }
      const listed = await scanDuckDbDirectory(dir);
      const byType = (type: string) => listed.find(file => file.sessionType === type)!;
      const cachedFiles = new Map<string, DuckDbFileInfo>([
        [byType('P').filePath, { ...byType('P'), lapsCount: 7 }],
        [byType('Q').filePath, { ...byType('Q'), fileSizeBytes: 1 }],
        [byType('R').filePath, { ...byType('R'), enrichmentError: 'locked' }],
      ]);
      const progress: Array<{ currentFile: string; cached: boolean }> = [];

      const results = await enrichDuckDbDirectory(dir, { cachedFiles, onProgress: p => progress.push(p) });

      expect(results).toHaveLength(3);
      expect(results.find(file => file.sessionType === 'P')?.lapsCount).toBe(7);
      expect(duckdb.opened.map(reader => path.basename(reader.filePath)).sort()).toEqual([
        'Spa_Q_2026-09-13T21_33_32Z.duckdb', 'Spa_R_2026-09-13T22_33_32Z.duckdb',
      ]);
      expect(progress.filter(p => p.cached).map(p => p.currentFile)).toEqual(['Spa_P_2026-09-13T20_33_32Z.duckdb']);
    });
  });
});
