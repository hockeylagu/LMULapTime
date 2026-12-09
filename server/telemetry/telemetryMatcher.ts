import fs from 'fs';
import { setImmediate as yieldToEventLoop } from 'node:timers/promises';
import { startYieldSlice } from '../core/yieldSlice.js';
import path from 'path';
import { getCircuitSpecification } from '../../shared/domain/circuitSpecs.js';
import type { CircuitSpecification } from '../../shared/domain/circuitDefinitions.js';
import { DuckDbReader } from './duckdbReader.js';
import { ReplayMetadata } from '../../shared/types/index.js';
import { decodeCarSetup, type DecodedCarSetup } from './carSetup.js';

export interface DuckDbFileInfo {
  filename: string;
  filePath: string;
  mtimeMs: number;
  fileSizeBytes: number;
  trackName: string;
  trackCourse?: string;
  sessionType: string;
  timestampStr: string;
  timestampEpochMs: number;
  driverName?: string;
  carType?: string;
  lapsCount?: number;
  bestLapTime?: number;
  enrichmentError?: string;
}

/** The normalized session data needed to decide telemetry ownership. */
export interface TelemetrySessionCandidate {
  id: string;
  filePath: string;
  timestamp: number;
  trackVenue: string;
  trackCourse: string;
  sessionType: string;
  sessionName: string;
  drivers: Array<{ name: string }>;
  playerDriverName?: string;
  matchingReplayFile?: { name: string };
}

export function parseDuckDbFilename(filename: string): {
  trackName: string;
  sessionType: string;
  timestampStr: string;
  timestampEpochMs: number;
} | null {
  // Typical formats:
  // "Track Name_P_2026-09-13T20_33_32Z.duckdb"
  // "Track_Name_R_2026-09-13T20:33:32Z.duckdb"
  const cleanName = path.basename(filename);
  const match = cleanName.match(/^(.*)_([A-Za-z0-9]+)_(\d{4}-\d{2}-\d{2}T\d{2}[_:]\d{2}[_:]\d{2}(?:\.\d+)?Z?)\.duckdb$/i);
  if (!match) {
    // Fallback: match without strict timestamp format if ends with .duckdb
    if (!cleanName.toLowerCase().endsWith('.duckdb')) return null;
    const nameWithoutExt = cleanName.replace(/\.duckdb$/i, '');
    const parts = nameWithoutExt.split('_');
    const sessionIndex = parts.findIndex((part, index) =>
      index > 0 && /^[PQRW]\d*$/i.test(part)
    );
    if (sessionIndex > 0) {
      return {
        trackName: parts.slice(0, sessionIndex).join('_').trim(),
        sessionType: parts[sessionIndex].trim().toUpperCase(),
        timestampStr: '',
        timestampEpochMs: 0,
      };
    }
    return null;
  }

  const trackName = match[1].trim();
  const sessionType = match[2].trim().toUpperCase();
  const rawTime = match[3];
  // Convert underscores in time part to colons: e.g. "2026-09-13T20_33_32Z" -> "2026-09-13T20:33:32Z"
  const parts = rawTime.split('T');
  let normalizedIso = rawTime;
  if (parts.length === 2) {
    const timePart = parts[1].replace(/_/g, ':');
    normalizedIso = `${parts[0]}T${timePart}`;
    if (!normalizedIso.endsWith('Z') && !normalizedIso.includes('+')) {
      normalizedIso += 'Z';
    }
  }

  const dateObj = new Date(normalizedIso);
  const timestampEpochMs = isNaN(dateObj.getTime()) ? 0 : dateObj.getTime();

  return {
    trackName,
    sessionType,
    timestampStr: normalizedIso,
    timestampEpochMs,
  };
}

export async function scanDuckDbDirectory(telemetryDir: string): Promise<DuckDbFileInfo[]> {
  const entries: DuckDbFileInfo[] = [];
  try {
    const files = (await fs.promises.readdir(telemetryDir)).filter((f) => f.toLowerCase().endsWith('.duckdb'));
    const statted = await Promise.all(files.map(async (f) => {
      const filePath = path.join(telemetryDir, f);
      try {
        return { f, filePath, stats: await fs.promises.stat(filePath) };
      } catch (err) {
        console.warn(`[TelemetryMatcher] Error reading duckdb file stat ${filePath}:`, err);
        return null;
      }
    }));
    for (const item of statted) {
      if (!item) continue;
      const { f, filePath, stats } = item;
      const parsed = parseDuckDbFilename(f);
      if (parsed) {
        entries.push({
          filename: f,
          filePath,
          mtimeMs: Math.floor(stats.mtimeMs),
          fileSizeBytes: stats.size,
          trackName: parsed.trackName,
          sessionType: parsed.sessionType,
          timestampStr: parsed.timestampStr,
          timestampEpochMs: parsed.timestampEpochMs || Math.floor(stats.mtimeMs),
        });
      }
    }
  } catch (err) {
    if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) {
      console.error(`[TelemetryMatcher] Error scanning telemetry directory ${telemetryDir}:`, err);
    }
  }

  return entries;
}

export function normalizeSessionType(typeStr: string = ''): 'P' | 'Q' | 'R' | 'W' | 'OTHER' {
  const s = typeStr.trim().toUpperCase();
  if (s.startsWith('P') || s.includes('PRACTICE') || s.includes('TEST')) return 'P';
  if (s.startsWith('Q') || s.includes('QUALI')) return 'Q';
  if (s.startsWith('R') || s.includes('RACE')) return 'R';
  if (s.startsWith('W') || s.includes('WARMUP')) return 'W';
  return 'OTHER';
}

function shouldReplaceMatch(
  candidate: DuckDbFileInfo,
  candidateDeltaSec: number,
  current: DuckDbFileInfo | null,
  currentDeltaSec: number
): boolean {
  if (!current) return true;

  // LMU can emit a short partial DuckDB and then a larger complete recording
  // for the same session within seconds of each other.
  const sameRecordingBurst = Math.abs(candidateDeltaSec - currentDeltaSec) <= 60;
  if (sameRecordingBurst && candidate.fileSizeBytes !== current.fileSizeBytes) {
    return candidate.fileSizeBytes > current.fileSizeBytes;
  }

  return candidateDeltaSec < currentDeltaSec;
}

/**
 * Native telemetry records the venue without a layout, either as the official venue name or as the
 * game's venue name (the XML `TrackVenue`, e.g. "Watkins Glen" for every Watkins Glen layout). Any
 * other name is an explicit layout name/key, which must still agree with the owner's layout.
 */
function isVenueOnlyTrackName(duckTrackName: string, duckCircuit: CircuitSpecification, ownerVenue?: string): boolean {
  const name = duckTrackName.trim().toLowerCase();
  return name === duckCircuit.officialName.toLowerCase() || name === ownerVenue?.trim().toLowerCase();
}

/** A matched DuckDB file and its distance in time from the session or replay (Infinity when untimed). */
export interface DuckDbMatch {
  file: DuckDbFileInfo;
  deltaSec: number;
}

/** The session's start in epoch ms, or 0 when its timestamp can't be read. */
export function sessionEpochMs(session: Pick<TelemetrySessionCandidate, 'timestamp'>): number {
  if (!session.timestamp) return 0;
  const d = new Date(session.timestamp);
  if (!isNaN(d.getTime())) return d.getTime();
  const asNum = session.timestamp;
  if (!isNaN(asNum) && asNum > 1000000000) return asNum > 1000000000000 ? asNum : asNum * 1000;
  return 0;
}

export function findDuckDbForSession(
  duckdbFiles: DuckDbFileInfo[],
  session: TelemetrySessionCandidate,
  maxTimeDeltaSec = 3600
): DuckDbMatch | null {
  if (duckdbFiles.length === 0) return null;

  const sessionTypeNorm = normalizeSessionType(session.sessionType);
  const sessionStartMs = sessionEpochMs(session);
  const sessionCircuit = getCircuitSpecification(session.trackVenue, session.trackCourse);

  let bestMatch: DuckDbFileInfo | null = null;
  let smallestTimeDelta = Infinity;
  const timedCandidateDeltas: number[] = [];
  const untimedCandidates: DuckDbFileInfo[] = [];

  for (const duck of duckdbFiles) {
    // 1. Check track match
    const duckCircuit = getCircuitSpecification(duck.trackName, undefined, duck.trackName);
    const venueOnly = isVenueOnlyTrackName(duck.trackName, duckCircuit, session.trackVenue);
    if (duckCircuit.officialLengthMeters > 0 && sessionCircuit.officialLengthMeters > 0) {
      if (venueOnly ? duckCircuit.circuitId !== sessionCircuit.circuitId : duckCircuit.layoutKey !== sessionCircuit.layoutKey) continue;
    } else if (duck.trackName !== session.trackVenue || (duck.trackCourse ?? '') !== session.trackCourse) continue;

    if (duck.driverName !== undefined) {
      const duckDriver = duck.driverName.trim().toLowerCase();
      const matchingDrivers = session.drivers.filter(driver => driver.name.trim().toLowerCase() === duckDriver);
      const matchingPlayer = session.playerDriverName?.trim().toLowerCase() === duckDriver;
      if (!duckDriver || matchingDrivers.length !== 1 || !matchingPlayer) {
        continue;
      }
    }

    // 2. Check session type match
    const duckTypeNorm = normalizeSessionType(duck.sessionType);
    if (duckTypeNorm !== 'OTHER' && sessionTypeNorm !== 'OTHER' && duckTypeNorm !== sessionTypeNorm) {
      continue;
    }

    // 3. Check time delta if timestamps are available
    if (sessionStartMs > 0 && duck.timestampEpochMs > 0) {
      const deltaSec = Math.abs(duck.timestampEpochMs - sessionStartMs) / 1000;
      if (deltaSec <= maxTimeDeltaSec) {
        timedCandidateDeltas.push(deltaSec);
        if (shouldReplaceMatch(duck, deltaSec, bestMatch, smallestTimeDelta)) {
          smallestTimeDelta = deltaSec;
          bestMatch = duck;
        }
      }
    } else {
      untimedCandidates.push(duck);
    }
  }

  // Only fall back to an untimed match when it is the single unambiguous candidate;
  // with multiple untimed candidates there's no reliable way to pick the right one.
  if (!bestMatch && untimedCandidates.length === 1) {
    bestMatch = untimedCandidates[0];
  }

  const sortedDeltas = timedCandidateDeltas.sort((a, b) => a - b);
  if (bestMatch && sortedDeltas.length > 1 && sortedDeltas[1] - sortedDeltas[0] < 5) {
    return null;
  }

  return bestMatch ? { file: bestMatch, deltaSec: Number.isFinite(smallestTimeDelta) ? smallestTimeDelta : Infinity } : null;
}

export function findDuckDbForReplay(
  duckdbFiles: DuckDbFileInfo[],
  replay: ReplayMetadata,
  replayMtimeMs?: number,
  maxTimeDeltaSec = 300
): DuckDbMatch | null {
  if (duckdbFiles.length === 0) return null;

  const replayTypeNorm = normalizeSessionType(replay.sessionType || '');
  const replayCircuit = getCircuitSpecification(replay.trackName, replay.trackCourse, replay.sceneDesc);

  let bestMatch: DuckDbFileInfo | null = null;
  let smallestTimeDelta = Infinity;
  const timedCandidateDeltas: number[] = [];
  const untimedCandidates: DuckDbFileInfo[] = [];

  for (const duck of duckdbFiles) {
    // 1. Check track match
    const duckCircuit = getCircuitSpecification(duck.trackName, undefined, duck.trackName);
    const venueOnly = isVenueOnlyTrackName(duck.trackName, duckCircuit, replay.trackVenue);
    if (duckCircuit.officialLengthMeters > 0 && replayCircuit.officialLengthMeters > 0) {
      if (venueOnly ? duckCircuit.circuitId !== replayCircuit.circuitId : duckCircuit.layoutKey !== replayCircuit.layoutKey) continue;
    } else if (duck.trackName !== (replay.trackVenue || replay.trackName) || (duck.trackCourse ?? '') !== (replay.trackCourse ?? '')) continue;

    if (duck.driverName !== undefined) {
      const duckDriver = duck.driverName.trim().toLowerCase();
      const matchingPlayers = replay.drivers.filter(driver => driver.isPlayer && driver.name.trim().toLowerCase() === duckDriver);
      if (!duckDriver || matchingPlayers.length !== 1) {
        continue;
      }
    }

    // 2. Check session type match
    const duckTypeNorm = normalizeSessionType(duck.sessionType);
    if (duckTypeNorm !== 'OTHER' && replayTypeNorm !== 'OTHER' && duckTypeNorm !== replayTypeNorm) {
      continue;
    }

    // 3. Time comparison against replay file mtimeMs (or estimated replay start time)
    if (replayMtimeMs && duck.timestampEpochMs > 0) {
      const replayStartMs = replay.durationSec && replay.durationSec > 0
        ? replayMtimeMs - Math.round(replay.durationSec * 1000)
        : replayMtimeMs;
      const deltaSecStart = Math.abs(duck.timestampEpochMs - replayStartMs) / 1000;
      const deltaSecEnd = Math.abs(duck.timestampEpochMs - replayMtimeMs) / 1000;
      const deltaSec = Math.min(deltaSecStart, deltaSecEnd);
      if (deltaSec <= maxTimeDeltaSec) {
        timedCandidateDeltas.push(deltaSec);
        if (shouldReplaceMatch(duck, deltaSec, bestMatch, smallestTimeDelta)) {
          smallestTimeDelta = deltaSec;
          bestMatch = duck;
        }
      }
    } else {
      untimedCandidates.push(duck);
    }
  }

  // Only fall back to an untimed match when it is the single unambiguous candidate;
  // with multiple untimed candidates there's no reliable way to pick the right one.
  if (!bestMatch && untimedCandidates.length === 1) {
    bestMatch = untimedCandidates[0];
  }

  const sortedDeltas = timedCandidateDeltas.sort((a, b) => a - b);
  if (bestMatch && sortedDeltas.length > 1 && sortedDeltas[1] - sortedDeltas[0] < 5) {
    return null;
  }

  return bestMatch ? { file: bestMatch, deltaSec: Number.isFinite(smallestTimeDelta) ? smallestTimeDelta : Infinity } : null;
}

/** A file read for the catalog: its info, and its setup (null when it has none; absent when the file could not be read). */
export interface EnrichedDuckDbFile {
  file: DuckDbFileInfo;
  setup?: DecodedCarSetup | null;
}

export async function enrichDuckDbFileInfo(duck: DuckDbFileInfo): Promise<EnrichedDuckDbFile> {
  const reader = new DuckDbReader(duck.filePath);
  try {
    await reader.open();
    const meta = await reader.getMetadata();
    const laps = await reader.getLapList();

    const recordingTimeEpochMs = meta.RecordingTime
      ? new Date(meta.RecordingTime.replace(/_/g, ':')).getTime()
      : undefined;
    const validLaps = laps.filter((l) => l.lapTimeSec > 30);
    const bestLapTime = validLaps.length > 0 ? Math.min(...validLaps.map((l) => l.lapTimeSec)) : undefined;

    const file: DuckDbFileInfo = {
      ...duck,
      trackName: meta.trackName || duck.trackName,
      trackCourse: meta.trackCourse || duck.trackCourse,
      sessionType: meta.sessionType || duck.sessionType,
      timestampEpochMs: recordingTimeEpochMs && !isNaN(recordingTimeEpochMs) ? recordingTimeEpochMs : duck.timestampEpochMs,
      driverName: meta.driverName || duck.driverName,
      carType: meta.carType || duck.carType,
      lapsCount: laps.length,
      bestLapTime,
    };
    return { file, setup: decodeCarSetup(meta.CarSetup) };
  } catch (err) {
    console.warn(`[TelemetryMatcher] Could not enrich DuckDB file ${duck.filePath}:`, err);
    return { file: { ...duck, enrichmentError: err instanceof Error ? err.message : String(err) } };
  } finally {
    try {
      await reader.close();
    } catch (closeError) {
      console.warn(`[TelemetryMatcher] Could not close DuckDB file ${duck.filePath}:`, closeError);
    }
  }
}

export async function enrichDuckDbDirectory(
  telemetryDir: string,
  options?: {
    cachedFiles?: Map<string, DuckDbFileInfo>;
    /** Each file in folder order, with its setup when the file was read now (see `EnrichedDuckDbFile`). */
    onFile?: (file: DuckDbFileInfo, setup?: DecodedCarSetup | null) => void;
    onProgress?: (progress: { processed: number; total: number; currentFile: string; cached: boolean }) => void;
  }
): Promise<DuckDbFileInfo[]> {
  const files = await scanDuckDbDirectory(telemetryDir);
  const cachedMap = options?.cachedFiles;
  const results: DuckDbFileInfo[] = [];

  const sliceUsed = startYieldSlice();
  for (const [i, file] of files.entries()) {
    const cached = cachedMap?.get(file.filePath);
    // If cached and file mtimeMs & size match without error, reuse cached metadata immediately!
    if (
      cached &&
      cached.mtimeMs === file.mtimeMs &&
      cached.fileSizeBytes === file.fileSizeBytes &&
      !cached.enrichmentError
    ) {
      options?.onProgress?.({ processed: i + 1, total: files.length, currentFile: file.filename, cached: true });
      results.push(cached);
      options?.onFile?.(cached);
    } else {
      options?.onProgress?.({ processed: i, total: files.length, currentFile: file.filename, cached: false });
      // oxlint-disable-next-line eslint/no-await-in-loop -- One DuckDB file is enriched at a time, so progress events stay in file order.
      const enriched = await enrichDuckDbFileInfo(file);
      results.push(enriched.file);
      options?.onFile?.(enriched.file, enriched.setup);
      options?.onProgress?.({ processed: i + 1, total: files.length, currentFile: file.filename, cached: false });
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- A fully cached folder otherwise runs only synchronous callbacks until every file is done.
    if (sliceUsed()) await yieldToEventLoop();
  }

  return results;
}
