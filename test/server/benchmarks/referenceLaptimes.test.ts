import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  parseReferenceCsv,
  benchmarkTargetSec,
  createPaceCalculator,
  loadReferenceLaptimesFromCache,
  isReferenceLaptimesCacheFresh,
  fetchAndCacheReferenceLaptimes,
  computeReferenceBenchmarkDiff,
  resetCachedReferenceLaptimes,
} from '../../../server/benchmarks/referenceLaptimes.js';
import { getSessionDatabase, resetSessionDatabaseForTest } from '../../../server/core/db.js';
import { getReferenceLaptimeEntry } from '../../../server/core/dbReferenceLaptimeStore.js';
import { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import { rateDriversPace } from '../../../server/sessions/sessionPaceRating.js';
import { mockDetailedSession } from '../../components/session-detail/mockSessionDetail.js';

describe('referenceLaptimes server module', () => {
  const sampleCsv = `Key,Track,Patch,~100%,~100%,101%,102%,103%,104%,105%,106%,107%,Fastest Car,Record,Diff,Diff%,Class
Bahrain (wec)LMGT3,Bahrain (wec),1.4+,1:58.910,1:58.910,2:00.100,2:01.288,2:02.477,2:03.666,2:04.855,2:06.044,2:07.233,Porsche 911 GT3,1:58.850,0.060,0.05%,LMGT3
SpaLMH,Spa,1.4+,2:00.000,2:00.000,2:01.200,2:02.400,2:03.600,2:04.800,2:06.000,2:07.200,2:08.400,Ferrari 499P,1:59.950,0.050,0.04%,LMH
MonzaLMP2wec,Monza,1.4+,1:35.000,1:35.000,1:35.950,1:36.900,1:37.850,1:38.800,1:39.750,1:40.700,1:41.650,Oreca 07,1:34.900,0.100,0.10%,LMP2wec
HeaderRow,Track,Patch,~100%,~100%,101%,102%,103%,104%,105%,106%,107%,Fastest,Record,Diff,Diff%,Class
`;

  describe('parseReferenceCsv', () => {
    it('matches NASCAR targets to Innovative on the correct layouts, including rows without a class column', () => {
      const { entries } = parseReferenceCsv(`Watkins GlenNASCAR,Watkins Glen,1.5+,,1:44.58,,,,,,,,,,,,NASCAR
Watkins Glen (short)NASCAR,Watkins Glen (short),1.5+,,1:07.68,,,,,,,
IndianapolisNASCAR,Indianapolis,1.5+,,1:23.53,,,,,,,
Long BeachNASCAR,Long Beach,1.5+,,1:17.88,,,,,,,
Road AtlantaNASCAR,Road Atlanta,1.5+,,1:18.03,,,,,,,`);
      expect(entries.watkinsglen_innovative.carClass).toBe('Innovative');
      expect(benchmarkTargetSec('watkins_glen_gp', 'Innovative', entries)).toBeCloseTo(104.58);
      expect(benchmarkTargetSec('watkins_glen_short', 'Innovative', entries)).toBeCloseTo(67.68);
      expect(benchmarkTargetSec('indianapolis_rc', 'Innovative', entries)).toBeCloseTo(83.53);
      expect(benchmarkTargetSec('long_beach', 'Innovative', entries)).toBeCloseTo(77.88);
      expect(benchmarkTargetSec('road_atlanta', 'Innovative', entries)).toBeCloseTo(78.03);
    });

    it('prefers the named Paul Ricard layout over a duplicate venue target for the same class', () => {
      const { entries } = parseReferenceCsv(`Paul RicardLMGT3,Paul Ricard,1.4+,,2:03.52,,,,,,,
Paul Ricard (1A v2)LMGT3,Paul Ricard (1A v2),1.4+,,1:55.52,,,,,,,
Paul Ricard (1A v2 short)LMGT3,Paul Ricard (1A v2 short),1.4+,,1:45.60,,,,,,,`);
      expect(benchmarkTargetSec('paul_ricard_1a_v2', 'GT3', entries)).toBeCloseTo(115.52);
      expect(benchmarkTargetSec('paul_ricard_1a_v2_short', 'GT3', entries)).toBeCloseTo(105.6);
    });

    it('parses valid spreadsheet rows into entries and ignores header rows', () => {
      const cache = parseReferenceCsv(sampleCsv);
      expect(cache.entriesCount).toBe(3);
      expect(cache.entries['bahrainwec_gt3']).toBeDefined();
      const entry = cache.entries['bahrainwec_gt3'];
      expect(entry.trackName).toBe('Bahrain (wec)');
      expect(entry.carClass).toBe('GT3');
      expect(entry.targets.alienSec).toBeCloseTo(118.91);
      expect(entry.targets.competitiveSec).toBeCloseTo(120.10);
      expect(entry.fastestCar).toBe('Porsche 911 GT3');
      expect(entry.recordLaptimeSec).toBeCloseTo(118.85);
    });

    it('handles quotes in CSV fields', () => {
      const csvWithQuotes = `Key,Track,Patch,~100%,~100%,101%,102%,103%,104%,105%,106%,107%,Fastest Car,Record,Diff,Diff%,Class\n"ImolaLMGT3","Imola","1.4+","1:40.000","1:40.000","1:41.000","1:42.000","1:43.000","1:44.000","1:45.000","1:46.000","1:47.000","Ferrari 296","1:39.900","0.100","0.10%","LMGT3"`;
      const cache = parseReferenceCsv(csvWithQuotes);
      expect(cache.entriesCount).toBe(1);
      expect(cache.entries['imola_gt3'].trackName).toBe('Imola');
    });
  });

  describe('createPaceCalculator', () => {
    it('rates a batch identically, preserves rounding, and uses refreshed targets in the next batch', () => {
      const cache = parseReferenceCsv(sampleCsv);
      getSessionDatabase().saveReferenceLaptimes(cache);
      resetCachedReferenceLaptimes();
      const rate = createPaceCalculator();
      expect([120.605, 121.805, 124.205, 130].map(time => rate(time, 'Spa', 'GP', 'Hyper', 'Ferrari')?.percentage))
        .toEqual([100.5, 101.5, 103.5, 108.33]);
      const drivers: Parameters<typeof rateDriversPace>[0] = structuredClone(mockDetailedSession.drivers);
      rateDriversPace(drivers, { venue: 'Spa', course: 'GP' });
      for (const driver of drivers) {
        expect(driver.bestLapPacePercentage).toBe(rate(driver.bestLapTime, 'Spa', 'GP', driver.carClass, driver.carType)?.percentage);
        for (const lap of driver.laps) {
          expect(lap.pacePercentage).toBe(lap.isValid && lap.lapTime ? rate(lap.lapTime, 'Spa', 'GP', driver.carClass, driver.carType)?.percentage : undefined);
        }
      }
      const updated = structuredClone(cache.entries);
      updated.spa_hyper.targets.alienSec = 100;
      expect(createPaceCalculator(updated)(120, 'Spa', 'GP', 'Hyper', 'Ferrari')?.percentage).toBe(120);
      expect(rate(120, 'Spa', 'GP', 'Hyper', 'Ferrari')?.percentage).toBe(100);
      expect(createPaceCalculator({})(120, 'Spa', 'GP', 'Hyper', 'Ferrari')).toBeNull();
    });
    it("gives a layout's 100% target by its key, from the stored benchmarks unless given others", () => {
      const cache = parseReferenceCsv(sampleCsv);
      getSessionDatabase().saveReferenceLaptimes(cache);
      resetCachedReferenceLaptimes();
      expect(benchmarkTargetSec('spa_gp', 'Hyper')).toBe(120);
      expect(benchmarkTargetSec('spa_gp', 'GT3')).toBeNull();
      expect(benchmarkTargetSec('nowhere', 'Hyper')).toBeNull();
      expect(benchmarkTargetSec('spa_gp', 'Hyper', {})).toBeNull();
    });
    it('returns null for null, 0, or negative lap times', () => {
      const rate = createPaceCalculator();
      expect(rate(null, 'Spa', 'GP', 'Hyper', 'Ferrari')).toBeNull();
      expect(rate(0, 'Spa', 'GP', 'Hyper', 'Ferrari')).toBeNull();
      expect(rate(-10, 'Spa', 'GP', 'Hyper', 'Ferrari')).toBeNull();
    });

    it('correctly maps Alien (<100.5%), Competitive (100.5-101.5%), Good (101.5-103.5%), Midpack, Tail-ender, Offline', () => {
      // Save cache directly to DB
      const db = getSessionDatabase();
      const cache = parseReferenceCsv(sampleCsv);
      db.saveReferenceLaptimes(cache);
      resetCachedReferenceLaptimes();
      const rate = createPaceCalculator();

      // 120s reference for Spa LMH
      // Alien: <= 120.6s (100.5%)
      const alien = rate(120.2, 'Spa', 'GP', 'Hyper', 'Ferrari');
      expect(alien?.category).toBe('Alien');
      expect(alien?.percentage).toBeCloseTo(100.17);

      // Competitive: <= 121.8s (101.5%)
      const competitive = rate(121.0, 'Spa', 'GP', 'Hyper', 'Ferrari');
      expect(competitive?.category).toBe('Competitive');

      // Good: <= 124.2s (103.5%)
      const good = rate(123.0, 'Spa', 'GP', 'Hyper', 'Ferrari');
      expect(good?.category).toBe('Good');

      // Midpack: <= 126.6s (105.5%)
      const midpack = rate(125.0, 'Spa', 'GP', 'Hyper', 'Ferrari');
      expect(midpack?.category).toBe('Midpack');

      // Tail-ender: <= 128.4s (107.0%)
      const tail = rate(127.5, 'Spa', 'GP', 'Hyper', 'Ferrari');
      expect(tail?.category).toBe('Tail-ender');

      // Offline: > 107.0%
      const offline = rate(135.0, 'Spa', 'GP', 'Hyper', 'Ferrari');
      expect(offline?.category).toBe('Offline');
    });

    it('returns null if track or class does not exist in reference data', () => {
      const unknown = createPaceCalculator()(100, 'NonExistentTrack12345', '', 'Hyper', '');
      expect(unknown).toBeNull();
    });
  });

  describe('loadReferenceLaptimesFromCache and fetchAndCacheReferenceLaptimes', () => {
    beforeEach(() => {
      resetSessionDatabaseForTest();
      resetCachedReferenceLaptimes();
    });

    it('reindexes cached NASCAR rows without changing freshness or creating a benchmark update', () => {
      const db = getSessionDatabase();
      const parsed = parseReferenceCsv('SpaNASCAR,Spa,1.5+,,2:10.00,,,,,,,');
      const legacy = { ...parsed.entries.spa_innovative, key: 'spa_nascar', carClass: 'NASCAR' };
      db.saveReferenceLaptimes({ ...parsed, entries: { spa_nascar: legacy } });
      expect(loadReferenceLaptimesFromCache()?.entries).toEqual(parsed.entries);
      expect(db.getReferenceLaptimesCache()?.lastUpdated).toBe(parsed.lastUpdated);
      expect(getReferenceLaptimeEntry(db.getDb(), 'spa_nascar')).toBeNull();
      expect(getReferenceLaptimeEntry(db.getDb(), 'spa_innovative')?.carClass).toBe('Innovative');
      expect(db.getBenchmarkDiffHistory()).toEqual([]);
    });

    it('loads and saves benchmark data directly to SQLite database', () => {
      const db = getSessionDatabase();
      const parsed = parseReferenceCsv(sampleCsv);

      // Initially empty in memory DB
      expect(db.getReferenceLaptimesCache()).toBeNull();

      // Save to SQLite
      db.saveReferenceLaptimes(parsed);

      // Retrieve from SQLite
      const retrieved = db.getReferenceLaptimesCache();
      expect(retrieved).not.toBeNull();
      expect(retrieved?.entriesCount).toBe(3);
      expect(retrieved?.entries['bahrainwec_gt3']?.targets.alienSec).toBeCloseTo(118.91);

      // Direct lookup from SQLite table
      const single = getReferenceLaptimeEntry(db.getDb(), 'bahrainwec_gt3');
      expect(single).not.toBeNull();
      expect(single?.trackName).toBe('Bahrain (wec)');

      // loadReferenceLaptimesFromCache retrieves from SQLite
      resetCachedReferenceLaptimes();
      const cacheResult = loadReferenceLaptimesFromCache();
      expect(cacheResult).not.toBeNull();
      expect(cacheResult?.entriesCount).toBe(3);
    });

    it('fetches from network and saves to SQLite database cache', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(sampleCsv),
      });
      global.fetch = mockFetch;

      const result = await fetchAndCacheReferenceLaptimes();
      expect(result.entriesCount).toBe(3);

      // Verify stored in SQLite
      const db = getSessionDatabase();
      const dbCache = db.getReferenceLaptimesCache();
      expect(dbCache?.entriesCount).toBe(3);
      expect(dbCache?.entries['bahrainwec_gt3']).toBeDefined();
    });

    it('throws error if network fetch fails', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      });

      await expect(fetchAndCacheReferenceLaptimes()).rejects.toThrow('Failed to fetch spreadsheet CSV');
    });
  });

  describe('isReferenceLaptimesCacheFresh', () => {
    const nowMs = Date.parse('2026-09-18T12:00:00.000Z');

    it('treats a missing or invalid timestamp as stale', () => {
      expect(isReferenceLaptimesCacheFresh(null, nowMs)).toBe(false);
      expect(isReferenceLaptimesCacheFresh({ ...parseReferenceCsv(sampleCsv), lastUpdated: '' }, nowMs)).toBe(false);
      expect(isReferenceLaptimesCacheFresh({ ...parseReferenceCsv(sampleCsv), lastUpdated: 'not-a-date' }, nowMs)).toBe(false);
    });

    it('treats a cache at or under one day old as fresh', () => {
      expect(isReferenceLaptimesCacheFresh({ ...parseReferenceCsv(sampleCsv), lastUpdated: '2026-09-17T12:00:00.000Z' }, nowMs)).toBe(true);
      expect(isReferenceLaptimesCacheFresh({ ...parseReferenceCsv(sampleCsv), lastUpdated: '2026-09-18T11:59:59.000Z' }, nowMs)).toBe(true);
    });

    it('treats a cache older than one day as stale', () => {
      expect(isReferenceLaptimesCacheFresh({ ...parseReferenceCsv(sampleCsv), lastUpdated: '2026-09-17T11:59:59.000Z' }, nowMs)).toBe(false);
    });
  });

  describe('computeReferenceBenchmarkDiff', () => {
    const oldEntries: Record<string, ReferenceLaptimeEntry> = {
      bahrain_lmgt3: {
        key: 'bahrain_lmgt3',
        trackName: 'Bahrain',
        carClass: 'GT3',
        patch: '1.3',
        targets: { alienSec: 120.0, competitiveSec: 121.2, goodSec: 122.4, goodMidpackSec: 123.6, midpackSec: 124.8, midpackTailSec: 126.0, tailEnderSec: 127.2, offlineSec: 128.4 },
      },
      spa_lmh: {
        key: 'spa_lmh',
        trackName: 'Spa',
        carClass: 'Hyper',
        patch: '1.4',
        targets: { alienSec: 122.0, competitiveSec: 123.2, goodSec: 124.4, goodMidpackSec: 125.6, midpackSec: 126.8, midpackTailSec: 128.0, tailEnderSec: 129.2, offlineSec: 130.4 },
      },
      monza_lmp2: {
        key: 'monza_lmp2',
        trackName: 'Monza',
        carClass: 'LMP2',
        patch: '1.4',
        targets: { alienSec: 95.0, competitiveSec: 95.95, goodSec: 96.9, goodMidpackSec: 97.85, midpackSec: 98.8, midpackTailSec: 99.75, tailEnderSec: 100.7, offlineSec: 101.65 },
      },
    };

    it('identifies added, updated, and removed benchmark entries accurately', () => {
      const newEntries: Record<string, ReferenceLaptimeEntry> = {
        // bahrain_lmgt3: faster time & new patch -> UPDATED
        bahrain_lmgt3: {
          ...oldEntries.bahrain_lmgt3,
          patch: '1.4+',
          targets: { ...oldEntries.bahrain_lmgt3.targets, alienSec: 119.5 },
        },
        // spa_lmh: unchanged -> NO CHANGE
        spa_lmh: { ...oldEntries.spa_lmh },
        // monza_lmp2: removed
        // lemans_hypercar: brand new entry -> ADDED
        lemans_hypercar: {
          key: 'lemans_hypercar',
          trackName: 'Le Mans',
          carClass: 'Hyper',
          patch: '1.4+',
          targets: { alienSec: 205.0, competitiveSec: 207.0, goodSec: 209.0, goodMidpackSec: 211.0, midpackSec: 213.0, midpackTailSec: 215.0, tailEnderSec: 217.0, offlineSec: 219.0 },
        },
      };

      const diff = computeReferenceBenchmarkDiff(oldEntries, newEntries);
      expect([diff.added.length, diff.updated.length, diff.removed.length]).toEqual([1, 1, 1]);

      // Added checks
      expect(diff.added[0].trackName).toBe('Le Mans');
      expect(diff.added[0].newAlienSec).toBe(205);

      // Updated checks
      expect(diff.updated[0].trackName).toBe('Bahrain');
      expect(diff.updated[0].oldAlienSec).toBe(120);
      expect(diff.updated[0].newAlienSec).toBe(119.5);
      expect(diff.updated[0].oldPatch).toBe('1.3');
      expect(diff.updated[0].newPatch).toBe('1.4+');

      // Removed checks
      expect(diff.removed[0].trackName).toBe('Monza');
    });

    it('reports no added, updated or removed entries when benchmarks are identical', () => {
      const diff = computeReferenceBenchmarkDiff(oldEntries, { ...oldEntries });
      expect([diff.added.length, diff.updated.length, diff.removed.length]).toEqual([0, 0, 0]);
    });
  });
});
