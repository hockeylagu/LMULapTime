import { ReferenceLaptimeEntry, ReferenceLaptimesCache, ReferenceBenchmarkDiff, ReferenceBenchmarkDiffItem, PaceCategoryInfo } from '../../shared/types/index.js';
import { parseTimeStringToSeconds } from '../../shared/domain/timing/timeFormat.js';
import {
  calculateBenchmarkPace,
  createBenchmarkLookup,
  findReferenceEntry,
} from '../../shared/domain/paceCategory.js';
import { normalizeCarClass } from '../../shared/domain/vehicleMapping.js';
import { getCircuitSpecification } from '../../shared/domain/circuitSpecs.js';
import { isMainThread } from 'node:worker_threads';
import { getSessionDatabase } from '../core/db.js';
import { enrichBenchmarkDiffWithCompactImpact } from './benchmarkImpact.js';

const PUBLISHED_SPREADSHEET_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTN03UvJDm99byA6vQPZHKOCYVvfxLu1zkJAzdaKyROykzEKY2-Xl1rl1q5znZEf36m88dxMKsY2eaO/pub?output=csv&gid=1766901750';

let cachedData: ReferenceLaptimesCache | null = null;

export function computeReferenceBenchmarkDiff(
  oldEntries: Record<string, ReferenceLaptimeEntry> = {},
  newEntries: Record<string, ReferenceLaptimeEntry> = {}
): ReferenceBenchmarkDiff {
  const added: ReferenceBenchmarkDiffItem[] = [];
  const updated: ReferenceBenchmarkDiffItem[] = [];
  const removed: ReferenceBenchmarkDiffItem[] = [];

  const oldKeysCount = Object.keys(oldEntries).length;

  for (const [key, newEntry] of Object.entries(newEntries)) {
    const oldEntry = oldEntries[key];
    const newAlien = newEntry.targets.alienSec;

    if (!oldEntry) {
      if (oldKeysCount > 0) {
        added.push({
          key,
          trackName: newEntry.trackName,
          carClass: newEntry.carClass,
          patch: newEntry.patch,
          type: 'added',
          newAlienSec: newAlien,
        });
      }
    } else {
      const oldAlien = oldEntry.targets.alienSec;
      const diffSec = parseFloat((newAlien - oldAlien).toFixed(3));
      const patchChanged = (oldEntry.patch || '').trim() !== (newEntry.patch || '').trim();
      const timeChanged = Math.abs(diffSec) >= 0.001;

      if (timeChanged || patchChanged) {
        updated.push({
          key,
          trackName: newEntry.trackName,
          carClass: newEntry.carClass,
          patch: newEntry.patch,
          oldPatch: oldEntry.patch,
          newPatch: newEntry.patch,
          type: 'updated',
          oldAlienSec: oldAlien,
          newAlienSec: newAlien,
        });
      }
    }
  }

  if (oldKeysCount > 0) {
    for (const [key, oldEntry] of Object.entries(oldEntries)) {
      if (!newEntries[key]) {
        const oldAlien = oldEntry.targets.alienSec;
        removed.push({
          key,
          trackName: oldEntry.trackName,
          carClass: oldEntry.carClass,
          patch: oldEntry.patch,
          type: 'removed',
          oldAlienSec: oldAlien,
        });
      }
    }
  }

  return {
    timestamp: new Date().toISOString(),
    totalEntries: Object.keys(newEntries).length,
    added,
    updated,
    removed,
  };
}

// Simple CSV parser for quoted or unquoted cells
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function referenceKey(trackName: string, carClass: string): string {
  return `${trackName}_${carClass}`.toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function indexReferenceRows(rows: Omit<ReferenceLaptimeEntry, 'key'>[]) {
  const entries: Record<string, ReferenceLaptimeEntry> = {};
  for (const row of rows) {
    const carClass = normalizeCarClass(row.carClass);
    const key = referenceKey(row.trackName, carClass);
    entries[key] = { ...row, key, carClass };
  }
  // A venue-only row (e.g. Paul Ricard) can resolve to the same default layout
  // as an explicit sheet row. Prefer the latter per class regardless of CSV order.
  for (const entry of Object.values(entries)) {
    const { benchmarkName } = getCircuitSpecification(entry.trackName);
    const named = entries[referenceKey(benchmarkName, entry.carClass)];
    if (named && named !== entry) delete entries[entry.key];
  }
  return entries;
}

export function parseReferenceCsv(csvText: string): ReferenceLaptimesCache {
  const lines = csvText.split(/\r?\n/);
  const rows: Omit<ReferenceLaptimeEntry, 'key'>[] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 12) continue;

    const rawKey = cols[0];
    const trackName = cols[1];
    const patch = cols[2];

    const target100Str = cols[4];
    const target100Sec = parseTimeStringToSeconds(target100Str);

    // Filter out header or invalid rows
    if (!trackName || !target100Sec || target100Str === '~100%' || target100Str === 'calculated:') continue;

    const rawClass = cols[16] || (rawKey.replace(trackName, '') || 'General');

    const getTarget = (colIdx: number, multiplier: number) =>
      parseTimeStringToSeconds(cols[colIdx]) || target100Sec * multiplier;

    rows.push({
      trackName,
      carClass: rawClass,
      patch,
      targets: {
        alienSec: getTarget(4, 1.0),
        competitiveSec: getTarget(5, 1.01),
        goodSec: getTarget(6, 1.02),
        goodMidpackSec: getTarget(7, 1.03),
        midpackSec: getTarget(8, 1.04),
        midpackTailSec: getTarget(9, 1.05),
        tailEnderSec: getTarget(10, 1.06),
        offlineSec: getTarget(11, 1.07),
      },
      fastestCar: cols[12] || undefined,
      recordLaptimeSec: parseTimeStringToSeconds(cols[13]) || undefined,
    });
  }

  const entries = indexReferenceRows(rows);
  return {
    lastUpdated: new Date().toISOString(),
    sourceUrl: PUBLISHED_SPREADSHEET_CSV_URL,
    entriesCount: Object.keys(entries).length,
    entries,
  };
}

export function resetCachedReferenceLaptimes(): void {
  cachedData = null;
}

export function isReferenceLaptimesCacheFresh(
  cache: ReferenceLaptimesCache | null,
  nowMs = Date.now(),
  maxAgeMs = 24 * 60 * 60 * 1000
): boolean {
  if (!cache?.lastUpdated) return false;
  const lastUpdatedMs = Date.parse(cache.lastUpdated);
  return Number.isFinite(lastUpdatedMs) && nowMs - lastUpdatedMs <= maxAgeMs;
}

export function loadReferenceLaptimesFromCache(): ReferenceLaptimesCache | null {
  if (cachedData || !isMainThread) return cachedData;

  try {
    const db = getSessionDatabase();
    const dbCache = db.getReferenceLaptimesCache();
    if (dbCache && dbCache.entriesCount > 0) {
      const entries = indexReferenceRows(Object.values(dbCache.entries));
      const keys = Object.keys(entries);
      cachedData = { ...dbCache, entries, entriesCount: keys.length };
      if (keys.length !== dbCache.entriesCount || keys.some(key => dbCache.entries[key]?.carClass !== entries[key].carClass)) {
        // Reindex older snapshots offline without recording a spreadsheet update.
        db.saveReferenceLaptimes({ ...cachedData, lastUpdateDiff: undefined });
      }
      return cachedData;
    }
  } catch (err) {
    console.warn('[SQLite Reference Laptimes] Failed to read from database:', err);
  }

  return null;
}

/** Swaps in a recomputed copy of the latest update, when `diff` is that update. */
export function replaceCachedLastUpdateDiff(diff: ReferenceBenchmarkDiff): void {
  if (cachedData?.lastUpdateDiff && cachedData.lastUpdateDiff.id === diff.id) cachedData.lastUpdateDiff = diff;
}

export async function fetchAndCacheReferenceLaptimes(): Promise<ReferenceLaptimesCache> {
  console.log(`Fetching reference laptimes from Google Sheets: ${PUBLISHED_SPREADSHEET_CSV_URL}`);
  const res = await fetch(PUBLISHED_SPREADSHEET_CSV_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch spreadsheet CSV: ${res.statusText} (${res.status})`);
  }

  const csvText = await res.text();
  const currentCache = loadReferenceLaptimesFromCache();
  const cache = parseReferenceCsv(csvText);

  // Compute diff against previous cache
  let diff = computeReferenceBenchmarkDiff(currentCache?.entries || {}, cache.entries);

  try {
    const db = getSessionDatabase();
    diff = enrichBenchmarkDiffWithCompactImpact(diff, db.getDb());
  } catch (err) {
    console.warn('[Benchmark Impact] Unable to compute session impact for diff:', err);
  }

  cache.lastUpdateDiff = diff;

  // Persist directly to SQLite database
  try {
    const db = getSessionDatabase();
    db.saveReferenceLaptimes(cache);
    console.log(`[SQLite Reference Laptimes] Saved ${cache.entriesCount} reference laptimes to SQLite database (changes: ${diff.added.length + diff.updated.length + diff.removed.length > 0 ? 'yes' : 'no'})`);
  } catch (err) {
    console.error('[SQLite Reference Laptimes] Failed to save reference laptimes to database:', err);
  }

  cachedData = cache;
  return cache;
}



// Find reference entry
export type PaceCalculator = (
  lapTimeSec: number | null, venue: string, course: string, carClass: string, carType: string,
  trackLengthMeters?: number | null,
) => PaceCategoryInfo | null;

/** The 100% target of a layout and class (s), by the layout's key (every key names its own layout); null without one. */
export function benchmarkTargetSec(layoutKey: string, carClass: string, entries = loadReferenceLaptimesFromCache()?.entries ?? {}): number | null {
  return findReferenceEntry(entries, layoutKey, '', carClass)?.targets.alienSec ?? null;
}

/** Reuse target matching within a read; a new calculator sees refreshed benchmarks. */
export function createPaceCalculator(entries = loadReferenceLaptimesFromCache()?.entries ?? {}): PaceCalculator {
  const lookup = createBenchmarkLookup(entries);
  const targets = new Map<string, ReferenceLaptimeEntry | null>();
  return (lapTimeSec, venue, course, carClass, _carType, trackLengthMeters) => {
    if (!lapTimeSec || lapTimeSec <= 0) return null;
    const key = JSON.stringify([venue, course, carClass, trackLengthMeters]);
    if (!targets.has(key)) targets.set(key, lookup.findReferenceEntry(venue, course, carClass, trackLengthMeters));
    return calculateBenchmarkPace(lapTimeSec, targets.get(key)?.targets.alienSec);
  };
}
