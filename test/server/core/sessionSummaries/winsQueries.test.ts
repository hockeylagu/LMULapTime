import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { DetailedSession, DriverData, LapData, ReferenceLaptimeEntry } from '../../../../shared/types/index.js';
import { initDbSchema } from '../../../../server/core/dbSchema.js';
import { upsertSession } from '../../../../server/core/dbSessionStore.js';
import { markGuestSession } from '../../../../server/core/sessionSummaries/store.js';
import { queryCompactDashboard } from '../../../../server/core/sessionSummaries/dashboardQueries.js';
import { querySessionContext } from '../../../../server/core/sessionSummaries/contextQueries.js';
import { querySessionWinsById, querySessionWinsForDetail } from '../../../../server/core/sessionSummaries/winsQueries.js';

function makeLaps(count: number, baseSec: number): LapData[] {
  return Array.from({ length: count }, (_, idx) => {
    const lapTime = Number((baseSec + (idx === 0 ? 3.5 : (idx - 1) * 0.04)).toFixed(3));
    return {
      lapNumber: idx + 1,
      position: 1,
      lapTime,
      s1: 34.0,
      s2: 35.6,
      s3: Number((lapTime - 69.6).toFixed(3)),
      topSpeed: 305,
      fCompound: 'Medium',
      rCompound: 'Medium',
      isPitStop: false,
      isOutLap: false,
      isValid: true,
    };
  });
}

function makeSession(
  id: string,
  timestamp: number,
  options: {
    sessionType?: DetailedSession['sessionType'];
    sessionName?: string;
    venue?: string;
    course?: string;
    carClass?: string;
    carType?: string;
    bestLap?: number;
    position?: number;
    classPosition?: number;
    gridPosition?: number;
    classGridPosition?: number;
    finishStatus?: string;
    lapsCount?: number;
    extraDrivers?: DriverData[];
  } = {}
): DetailedSession {
  const bestLap = options.bestLap ?? 107.5;
  const laps = makeLaps(options.lapsCount ?? 12, bestLap);
  const position = options.position ?? 1;
  const classPosition = options.classPosition ?? position;
  const gridPosition = options.gridPosition ?? position + 2;
  const classGridPosition = options.classGridPosition ?? gridPosition;
  const player: DriverData = {
    driverOrdinal: 0,
    name: 'Sam',
    carType: options.carType ?? 'Oreca 07',
    carClass: options.carClass ?? 'LMP2',
    carNumber: '22',
    teamName: 'United Autosports',
    isPlayer: true,
    position,
    classPosition,
    gridPosition,
    classGridPosition,
    positionGain: gridPosition - position,
    classPositionGain: classGridPosition - classPosition,
    finishStatus: options.finishStatus ?? 'Finished Normally',
    bestLapTime: bestLap,
    bestLapNumber: 2,
    bestS1: 34.0,
    bestS2: 35.6,
    bestS3: Number((bestLap - 69.6).toFixed(3)),
    theoreticalBest: bestLap,
    declaredLapsCount: laps.length,
    incidents: [],
    trackLimits: [],
    penalties: [],
    laps,
  };
  const drivers = [player, ...(options.extraDrivers ?? [])];
  return {
    id,
    filename: `${id}.xml`,
    filePath: `/logs/${id}.xml`,
    trackVenue: options.venue ?? 'Autodromo Nazionale Monza',
    trackCourse: options.course ?? 'Grand Prix Circuit',
    trackEvent: 'Monza',
    trackLengthMeters: 5793,
    timeString: new Date(timestamp).toISOString().replace('T', ' ').slice(0, 19),
    timestamp,
    sessionType: options.sessionType ?? 'Race',
    sessionName: options.sessionName ?? 'R1',
    driversCount: drivers.length,
    drivers,
    playerDriver: player,
  };
}

const MONZA_BENCH: Record<string, ReferenceLaptimeEntry> = {
  Monza_LMP2: {
    key: 'Monza_LMP2',
    trackName: 'Monza',
    carClass: 'LMP2',
    patch: '1.0',
    targets: {
      alienSec: 105.6,
      competitiveSec: 107.184,
      goodSec: 109.296,
      goodMidpackSec: 110.3,
      midpackSec: 111.4,
      midpackTailSec: 112.5,
      tailEnderSec: 113.0,
      offlineSec: 114.0,
    },
  },
};

describe('session wins SQLite queries', () => {
  it('returns identical results across session detail and dashboard, and respects guest toggles', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const race1 = makeSession('race-1', 1_700_000_000_000, { bestLap: 108.0, position: 4, gridPosition: 6 });
      const guestSession = makeSession('guest-other', 1_700_050_000_000, { bestLap: 109.0, position: 8, gridPosition: 8 });
      const race2 = makeSession('race-2', 1_700_100_000_000, { bestLap: 107.0, position: 1, gridPosition: 5 });
      upsertSession(db, race1, race1.filePath, 1, 1);
      upsertSession(db, guestSession, guestSession.filePath, 1, 1);
      markGuestSession(db, guestSession.id, true, 1_700_060_000_000);
      upsertSession(db, race2, race2.filePath, 1, 1);

      const detailWins = querySessionWinsForDetail(db, race2, MONZA_BENCH);
      const byIdWins = querySessionWinsById(db, race2.id, MONZA_BENCH);
      expect(detailWins).toEqual(byIdWins);
      expect(detailWins?.result).toMatchObject({ kind: 'first_race_win', position: 1, gridPosition: 5 });
      expect(detailWins?.lapPb).toMatchObject({ lapTime: 107.0, previousBest: 108.0, gainSec: 1.0 });
      expect(detailWins?.cleanRace).toEqual({ lapsCount: 12 });
      expect(detailWins?.highlights.some(h => h.kind === 'first_race_finished')).toBe(false);
      expect(detailWins?.highlights.some(h => h.kind === 'first_drive')).toBe(false);
      expect(detailWins?.highlights.some(h => h.kind === 'first_pace_band')).toBe(true);

      const dashboard = queryCompactDashboard(db, { page: 1, pageSize: 10, referenceEntries: MONZA_BENCH });
      expect(dashboard.trends.latestOuting?.sessionWins).toEqual(detailWins);
      expect(dashboard.metrics.collection?.layoutsDriven).toBe(1);
      expect(dashboard.metrics.collection?.classesDriven).toBe(1);
      expect((dashboard.metrics.collection?.layoutsTotal ?? 0) > 1).toBe(true);

      // Marking race-2 as guest suppresses all wins on race-2
      markGuestSession(db, race2.id, true, 1_700_200_000_000);
      const guestDetailWins = querySessionWinsForDetail(db, race2, MONZA_BENCH);
      expect(guestDetailWins?.result).toBeNull();
      expect(guestDetailWins?.lapPb).toBeNull();
      expect(guestDetailWins?.highlights).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('computes multiclass pole margin from class P2 and handles qualifying P3 and DNF', () => {
    const db = new Database(':memory:');
    try {
      initDbSchema(db);
      const hyperCar: DriverData = {
        driverOrdinal: 1,
        name: 'Hyper Leader',
        carType: 'Ferrari 499P',
        carClass: 'Hyper',
        carNumber: '50',
        teamName: 'AF Corse',
        isPlayer: false,
        position: 1,
        classPosition: 1,
        bestLapTime: 96.5,
        bestS1: 30,
        bestS2: 33,
        bestS3: 33.5,
        theoreticalBest: 96.5,
        finishStatus: 'Finished Normally',
        declaredLapsCount: 5,
        laps: [],
      };
      const lmp2P2: DriverData = {
        ...hyperCar,
        driverOrdinal: 2,
        name: 'M. Keller',
        carType: 'Oreca 07',
        carClass: 'LMP2',
        carNumber: '34',
        position: 3,
        classPosition: 2,
        bestLapTime: 107.213,
      };
      const poleQuali = makeSession('q-pole', 1_700_000_000_000, {
        sessionType: 'Qualifying',
        sessionName: 'Q1',
        bestLap: 107.031,
        position: 2,
        classPosition: 1,
        extraDrivers: [hyperCar, lmp2P2],
      });
      const q3 = makeSession('q-p3', 1_700_050_000_000, {
        sessionType: 'Qualifying',
        sessionName: 'Q1',
        bestLap: 107.8,
        position: 3,
        classPosition: 3,
      });
      const dnfRace = makeSession('r-dnf', 1_700_100_000_000, {
        sessionType: 'Race',
        sessionName: 'R1',
        bestLap: 108.0,
        position: 1,
        finishStatus: 'DNF',
      });
      for (const s of [poleQuali, q3, dnfRace]) upsertSession(db, s, s.filePath, 1, 1);

      const poleWins = querySessionWinsById(db, poleQuali.id, MONZA_BENCH);
      expect(poleWins?.result).toMatchObject({ kind: 'pole', position: 1, byClass: true, overallPosition: 2, poleMarginSec: 0.182 });

      const q3Wins = querySessionWinsById(db, q3.id, MONZA_BENCH);
      expect(q3Wins?.result).toBeNull();
      expect(q3Wins?.qualifyingPosition).toBe(3);

      const dnfWins = querySessionWinsById(db, dnfRace.id, MONZA_BENCH);
      expect(dnfWins?.result).toBeNull();
      expect(dnfWins?.cleanRace).toBeNull();
      expect(dnfWins?.highlights.some(h => h.kind === 'first_race_finished')).toBe(false);

      // Stale projection marks historyReady false while still reporting classified pole
      db.prepare('UPDATE sessions SET projection_revision = projection_revision - 1 WHERE id = ?').run(q3.id);
      const ctx = querySessionContext(db, poleQuali, MONZA_BENCH);
      expect(ctx.ready).toBe(false);
      expect(ctx.sessionWins?.historyReady).toBe(false);
      expect(ctx.sessionWins?.result?.kind).toBe('pole');
      expect(ctx.sessionWins?.lapPb).toBeNull();
    } finally {
      db.close();
    }
  });
});
