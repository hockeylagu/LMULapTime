import { describe, it, expect } from 'vitest';
import { selectCleanLapCandidates } from '../../../shared/domain/lapComparison.js';
import { computeConditionStintMetrics } from '../../../shared/domain/sessionWins/lapStints.js';
import {
  evaluateSessionWins,
  msImprove,
  type HistoricalSessionFact,
  type SessionConditionFacts,
  type SessionWinsSessionFact,
} from '../../../shared/domain/sessionWins/evaluateSessionWins.js';
import type { LapData } from '../../../shared/types/index.js';

function makeLap(lapNumber: number, lapTime: number, overrides: Partial<LapData> = {}): LapData {
  return {
    lapNumber,
    position: 1,
    lapTime,
    s1: 34.0,
    s2: 35.6,
    s3: lapTime - 69.6,
    topSpeed: 300,
    fCompound: 'Medium',
    rCompound: 'Medium',
    isPitStop: false,
    isOutLap: false,
    isValid: true,
    ...overrides,
  };
}

function dryCond(overrides: Partial<SessionConditionFacts> = {}): SessionConditionFacts {
  return {
    conditionGroup: 'dry',
    cleanCount: 10,
    bestLapTime: 107.5,
    bestS1: 34.1,
    bestS2: 35.7,
    bestS3: 37.7,
    top3Average: 107.8,
    consistencyScore: 98.0,
    longestCleanRun: 10,
    bestTenLapAvg: 108.4,
    ...overrides,
  };
}

function baseCurrent(overrides: Partial<SessionWinsSessionFact> = {}): SessionWinsSessionFact {
  return {
    sessionId: 'cur',
    timestamp: 2_000_000_000,
    timeString: '2026-12-14 12:00:00',
    sessionType: 'Race',
    sessionName: 'R1',
    layoutKey: 'monza_gp',
    layoutName: 'Monza GP',
    carClass: 'LMP2',
    carType: 'Oreca 07',
    isPlayer: true,
    isGuest: false,
    isMultiClass: false,
    position: 6,
    byClass: false,
    overallPosition: null,
    gridPosition: 8,
    positionGain: 2,
    finishStatus: 'Finished Normally',
    lapsCount: 15,
    cleanLapsCount: 14,
    bestLapTime: 107.312,
    bestLapNumber: 5,
    bestLapWet: false,
    paceCategory: 'Good',
    pacePercentage: 101.6,
    incidentsCount: 1,
    trackLimitWarningsCount: 0,
    penaltiesCount: 0,
    conditions: [dryCond({ bestLapTime: 107.312, top3Average: 107.6, consistencyScore: 98.5, longestCleanRun: 12, bestTenLapAvg: 108.1 })],
    ...overrides,
  };
}

function baseEarlier(overrides: Partial<HistoricalSessionFact> = {}): HistoricalSessionFact {
  return {
    sessionId: 'prev-1',
    timestamp: 1_000_000_000,
    timeString: '2026-12-10 12:00:00',
    sessionType: 'Race',
    sessionName: 'R1',
    layoutKey: 'monza_gp',
    carClass: 'LMP2',
    carType: 'Oreca 07',
    position: 6,
    finishStatus: 'Finished Normally',
    lapsCount: 15,
    bestLapTime: 107.526,
    bestLapWet: false,
    hasWetLaps: false,
    paceCategory: 'Good',
    conditions: [dryCond({ bestLapTime: 107.526, top3Average: 107.9, consistencyScore: 98.0, longestCleanRun: 10, bestTenLapAvg: 108.4 })],
    ...overrides,
  };
}

describe('computeConditionStintMetrics', () => {
  it('requires 10 consecutive clean laps and breaks on invalid, pit, gap, or condition change', () => {
    // 9 clean laps (lap 1 excluded by selectCleanLapCandidates -> laps 2..10 = 9 clean laps)
    const nineClean = Array.from({ length: 10 }, (_, i) => makeLap(i + 1, 108 + i * 0.01));
    const nineSet = new Set(selectCleanLapCandidates(nineClean));
    const nineRes = computeConditionStintMetrics(nineClean, nineSet);
    expect(nineRes.dry.longestCleanRun).toBe(9);
    expect(nineRes.dry.bestTenLapAvg).toBeNull();

    // Exactly 10 clean laps (laps 2..11)
    const tenClean = Array.from({ length: 11 }, (_, i) => makeLap(i + 1, 108.0));
    const tenSet = new Set(selectCleanLapCandidates(tenClean));
    const tenRes = computeConditionStintMetrics(tenClean, tenSet);
    expect(tenRes.dry.longestCleanRun).toBe(10);
    expect(tenRes.dry.bestTenLapAvg).toBe(108);

    // Interrupted at lap 7 (invalid) -> two runs of 5 and 6, no 10-lap stint
    const interrupted = Array.from({ length: 13 }, (_, i) =>
      makeLap(i + 1, 108.0, i === 6 ? { isValid: false } : {})
    );
    const intSet = new Set(selectCleanLapCandidates(interrupted));
    const intRes = computeConditionStintMetrics(interrupted, intSet);
    expect(intRes.dry.longestCleanRun).toBe(6);
    expect(intRes.dry.bestTenLapAvg).toBeNull();

    // Condition change mid-run breaks both run and stint
    const wetSwitch = Array.from({ length: 12 }, (_, i) =>
      makeLap(i + 1, 108.0, i >= 6 ? { conditions: { wetTyres: true } } : {})
    );
    const wetSet = new Set(selectCleanLapCandidates(wetSwitch));
    const wetRes = computeConditionStintMetrics(wetSwitch, wetSet);
    expect(wetRes.dry.longestCleanRun).toBe(5);
    expect(wetRes.wet.longestCleanRun).toBe(6);
    expect(wetRes.dry.bestTenLapAvg).toBeNull();
    expect(wetRes.wet.bestTenLapAvg).toBeNull();
  });
});

describe('evaluateSessionWins', () => {
  it('earns no improvement delta on first baseline, exact millisecond tie, or slower lap', () => {
    // First baseline (no earlier sessions)
    const first = evaluateSessionWins({ current: baseCurrent(), earlier: [], historyReady: true });
    expect(first.lapPb).toBeNull();
    expect(first.truePacePb).toBeNull();
    expect(first.consistencyBest).toBeNull();
    expect(first.highlights.map(h => h.kind)).toEqual(['first_race_finished', 'first_drive']);

    // Millisecond tie: 107.3121 vs 107.3124 -> both round to 107312 ms
    expect(msImprove(107.3121, 107.3124)).toBeNull();
    const tie = evaluateSessionWins({
      current: baseCurrent({ bestLapTime: 107.3121 }),
      earlier: [baseEarlier({ bestLapTime: 107.3124, conditions: [dryCond({ bestLapTime: 107.3124 })] })],
      historyReady: true,
    });
    expect(tie.lapPb).toBeNull();

    // Slower lap
    const slower = evaluateSessionWins({
      current: baseCurrent({ bestLapTime: 108.0 }),
      earlier: [baseEarlier({ bestLapTime: 107.5 })],
      historyReady: true,
    });
    expect(slower.lapPb).toBeNull();
  });

  it('preserves historical PB even when a later session was faster, and orders same-second sessions chronologically', () => {
    // January session beats December session, even though June session in `earlier` is faster
    const jan = baseCurrent({ sessionId: 'jan', timestamp: 2_000_000_000, bestLapTime: 107.312 });
    const dec = baseEarlier({ sessionId: 'dec', timestamp: 1_000_000_000, bestLapTime: 107.526, conditions: [dryCond({ bestLapTime: 107.526 })] });
    const jun = baseEarlier({ sessionId: 'jun', timestamp: 3_000_000_000, bestLapTime: 106.9, conditions: [dryCond({ bestLapTime: 106.9 })] });

    const res = evaluateSessionWins({ current: jan, earlier: [jun, dec], historyReady: true });
    expect(res.lapPb).toMatchObject({ lapTime: 107.312, previousBest: 107.526, gainSec: 0.214, previousSessionId: 'dec' });

    // Same-second Qualifying before Race: Race sees Qualifying as strictly earlier
    const sameTs = 2_000_000_000;
    const quali = baseEarlier({ sessionId: 'q1', timestamp: sameTs, sessionType: 'Qualifying', sessionName: 'Q1', bestLapTime: 107.5, conditions: [dryCond({ bestLapTime: 107.5 })] });
    const race = baseCurrent({ sessionId: 'r1', timestamp: sameTs, sessionType: 'Race', sessionName: 'R1', bestLapTime: 107.2 });
    const raceWins = evaluateSessionWins({ current: race, earlier: [quali], historyReady: true });
    expect(raceWins.lapPb?.previousSessionId).toBe('q1');
  });

  it('suppresses all wins for guests and non-player drivers, and isolates layout siblings, classes, and wet/dry', () => {
    const earlier = [baseEarlier()];
    expect(evaluateSessionWins({ current: baseCurrent({ isGuest: true, position: 1 }), earlier, historyReady: true }).result).toBeNull();
    expect(evaluateSessionWins({ current: baseCurrent({ isPlayer: false, position: 1 }), earlier, historyReady: true }).result).toBeNull();

    // Sibling layout (Monza Curva Grande) and different class (GT3) do not provide baselines for Monza GP LMP2
    const wrongScope = [
      baseEarlier({ sessionId: 'sib', layoutKey: 'monza_curva_grande', bestLapTime: 109.0 }),
      baseEarlier({ sessionId: 'gt3', carClass: 'GT3', bestLapTime: 112.0 }),
    ];
    const isolated = evaluateSessionWins({ current: baseCurrent({ bestLapTime: 107.312 }), earlier: wrongScope, historyReady: true });
    expect(isolated.lapPb).toBeNull();

    // Wet lap does not beat dry PB or trigger dry pace band
    const wetRes = evaluateSessionWins({
      current: baseCurrent({ bestLapTime: 106.0, bestLapWet: true, paceCategory: 'Alien', pacePercentage: 100.1 }),
      earlier: [baseEarlier({ bestLapTime: 107.5, bestLapWet: false })],
      historyReady: true,
    });
    expect(wetRes.lapPb).toBeNull();
    expect(wetRes.highlights.some(h => h.kind === 'first_pace_band')).toBe(false);
  });

  it('enforces single-condition >= 5 clean laps for consistency best and finished >= 5 laps for clean race', () => {
    // 4 clean laps -> no consistency best
    const fourLaps = evaluateSessionWins({
      current: baseCurrent({ conditions: [dryCond({ cleanCount: 4, consistencyScore: 99.5 })] }),
      earlier: [baseEarlier({ conditions: [dryCond({ cleanCount: 10, consistencyScore: 98.0 })] })],
      historyReady: true,
    });
    expect(fourLaps.consistencyBest).toBeNull();

    // Mixed dry + wet -> no consistency best or true pace PB
    const mixed = evaluateSessionWins({
      current: baseCurrent({
        conditions: [
          dryCond({ cleanCount: 6, consistencyScore: 99.5, top3Average: 107.0 }),
          dryCond({ conditionGroup: 'wet', cleanCount: 4, consistencyScore: 99.0 }),
        ],
      }),
      earlier: [baseEarlier()],
      historyReady: true,
    });
    expect(mixed.consistencyBest).toBeNull();
    expect(mixed.truePacePb).toBeNull();

    // Clean race: finished, >= 5 laps, 0 incidents, 0 warnings, 0 penalties
    const clean = evaluateSessionWins({
      current: baseCurrent({ lapsCount: 5, incidentsCount: 0, trackLimitWarningsCount: 0, penaltiesCount: 0 }),
      earlier: [baseEarlier()],
      historyReady: true,
    });
    expect(clean.cleanRace).toEqual({ lapsCount: 5 });

    // Clean race blocked by < 5 laps or warning or DNF
    expect(evaluateSessionWins({
      current: baseCurrent({ lapsCount: 4, incidentsCount: 0, trackLimitWarningsCount: 0, penaltiesCount: 0 }),
      earlier: [baseEarlier()],
      historyReady: true,
    }).cleanRace).toBeNull();
    expect(evaluateSessionWins({
      current: baseCurrent({ lapsCount: 10, incidentsCount: 0, trackLimitWarningsCount: 1, penaltiesCount: 0 }),
      earlier: [baseEarlier()],
      historyReady: true,
    }).cleanRace).toBeNull();
    expect(evaluateSessionWins({
      current: baseCurrent({ finishStatus: 'DNF', lapsCount: 10, incidentsCount: 0, trackLimitWarningsCount: 0, penaltiesCount: 0 }),
      earlier: [baseEarlier()],
      historyReady: true,
    }).cleanRace).toBeNull();
  });

  it('counts the first drive separately for the WEC and ELMS Oreca and ignores unknown cars', () => {
    const earlier = [baseEarlier({ carClass: 'LMP2_ELMS', carType: 'Oreca 07' })];
    const first = evaluateSessionWins({ current: baseCurrent(), earlier, historyReady: true });
    expect(first.highlights.some(h => h.kind === 'first_drive')).toBe(true);
    const unknown = evaluateSessionWins({ current: baseCurrent({ carType: 'Unknown Car' }), earlier, historyReady: true });
    expect(unknown.highlights.some(h => h.kind === 'first_drive')).toBe(false);
  });

  it('handles race wins, podiums, pole margin, qualifying P3, DNF, canonical car first drive, rivals, and priority cap', () => {
    // First race win vs subsequent race win
    const firstWin = evaluateSessionWins({ current: baseCurrent({ position: 1 }), earlier: [baseEarlier({ position: 3 })], historyReady: true });
    expect(firstWin.result?.kind).toBe('first_race_win');

    const secondWin = evaluateSessionWins({ current: baseCurrent({ position: 1 }), earlier: [baseEarlier({ position: 1 })], historyReady: true });
    expect(secondWin.result?.kind).toBe('race_win');

    // P2 podium improving previous best P4
    const podium = evaluateSessionWins({ current: baseCurrent({ position: 2 }), earlier: [baseEarlier({ position: 4 })], historyReady: true });
    expect(podium.result).toMatchObject({ kind: 'podium', position: 2, previousBestFinish: 4 });

    // Pole with reliable same-class P2 margin
    const pole = evaluateSessionWins({
      current: baseCurrent({
        sessionType: 'Qualifying',
        sessionName: 'Q1',
        position: 1,
        bestLapTime: 107.031,
        isMultiClass: true,
        byClass: true,
        carClass: 'LMP2',
        opponents: [
          { carClass: 'Hyper', position: 2, bestLapTime: 102.0, finishStatus: 'Finished' },
          { carClass: 'LMP2', position: 2, bestLapTime: 107.213, finishStatus: 'Finished' },
        ],
      }),
      earlier: [baseEarlier()],
      historyReady: true,
    });
    expect(pole.result).toMatchObject({ kind: 'pole', poleMarginSec: 0.182 });

    // Qualifying P3 -> qualifyingPosition: 3, no podium
    const q3 = evaluateSessionWins({
      current: baseCurrent({ sessionType: 'Qualifying', sessionName: 'Q1', position: 3 }),
      earlier: [baseEarlier()],
      historyReady: true,
    });
    expect(q3.result).toBeNull();
    expect(q3.qualifyingPosition).toBe(3);

    // Canonical car identity: Ferrari 296 LMGT3 Evo is NOT first drive after Ferrari 296 LMGT3
    const evo = evaluateSessionWins({
      current: baseCurrent({ carClass: 'GT3', carType: 'Ferrari 296 LMGT3 Evo' }),
      earlier: [baseEarlier({ carClass: 'GT3', carType: 'Ferrari 296 LMGT3' })],
      historyReady: true,
    });
    expect(evo.highlights.some(h => h.kind === 'first_drive')).toBe(false);

    // Rival beaten + priority cap at 3
    const many = evaluateSessionWins({
      current: baseCurrent({
        layoutKey: 'spa_gp',
        carType: 'Porsche 963',
        carClass: 'Hyper',
        paceCategory: 'Competitive',
        pacePercentage: 101.2,
        bestLapTime: 107.0,
        rival: { kind: 'driver', driverName: 'M. Keller', targetTime: 107.2, setAt: 1_000_000_000 },
        conditions: [dryCond({ bestLapTime: 107.0, bestS1: 33.5, bestS2: 35.0, bestS3: 37.0, longestCleanRun: 16, bestTenLapAvg: 107.8 })],
      }),
      earlier: [baseEarlier({ layoutKey: 'spa_gp', carClass: 'Hyper', sessionType: 'Practice', paceCategory: 'Good' })],
      historyReady: true,
    });
    expect(many.highlights.length).toBe(3);
    expect(many.highlights.map(h => h.kind)).toEqual(['first_race_finished', 'first_drive', 'first_pace_band']);
  });

  it('evaluates group 1, 2, and 3 highlights (fastest race lap, recovery, laps led, clean streak, theoretical/top speed, wet, endurance, career milestones)', () => {
    // Fastest race lap + biggest recovery + first laps led + first podium
    const racecraft = evaluateSessionWins({
      current: baseCurrent({
        position: 2,
        gridPosition: 10,
        positionGain: 8,
        lapsLedCount: 3,
        bestLapTime: 107.312,
        opponents: [{ carClass: 'LMP2', position: 1, bestLapTime: 107.600, finishStatus: 'Finished' }],
        incidentsCount: 0,
        trackLimitWarningsCount: 0,
        penaltiesCount: 0,
      }),
      earlier: [
        baseEarlier({ sessionId: 'r-old-1', timestamp: 1_000_000_000, position: 6, positionGain: 2, lapsLedCount: 0, isCleanRace: true }),
        baseEarlier({ sessionId: 'r-old-2', timestamp: 1_500_000_000, position: 5, positionGain: 3, lapsLedCount: 0, isCleanRace: true }),
      ],
      historyReady: true,
    });
    expect(racecraft.result?.isFirst).toBe(true);
    expect(racecraft.highlights.map(h => h.kind)).toEqual(['fastest_race_lap', 'biggest_recovery', 'most_laps_led']);

    // Clean race streak of 3 (when no higher-priority highlights)
    const streak = evaluateSessionWins({
      current: baseCurrent({
        position: 6,
        positionGain: 0,
        lapsLedCount: 0,
        bestLapTime: 108.0,
        incidentsCount: 0,
        trackLimitWarningsCount: 0,
        penaltiesCount: 0,
        conditions: [dryCond({ bestLapTime: 108.0, bestS1: 34.5, bestS2: 36.0, bestS3: 38.0, longestCleanRun: 8, bestTenLapAvg: null })],
      }),
      earlier: [
        baseEarlier({ sessionId: 'c1', timestamp: 1_000_000_000, isCleanRace: true }),
        baseEarlier({ sessionId: 'c2', timestamp: 1_500_000_000, isCleanRace: true }),
      ],
      historyReady: true,
    });
    expect(streak.highlights.some(h => h.kind === 'clean_race_streak' && h.cleanStreakCount === 3)).toBe(true);

    // Theoretical PB + Top speed PB + First wet race + Endurance 1h
    const speedAndEndurance = evaluateSessionWins({
      current: baseCurrent({
        position: 6,
        positionGain: 0,
        bestLapTime: 108.5,
        bestLapWet: true,
        maxTopSpeed: 315.4,
        drivingTimeSeconds: 3700,
        distanceKm: 180,
        conditions: [dryCond({ conditionGroup: 'wet', bestLapTime: 108.5, bestS1: 34.0, bestS2: 35.5, bestS3: 37.5, longestCleanRun: 4, bestTenLapAvg: null })],
      }),
      earlier: [
        baseEarlier({
          sessionId: 'e1',
          timestamp: 1_000_000_000,
          sessionType: 'Practice',
          sessionName: 'P1',
          maxTopSpeed: 312.0,
          drivingTimeSeconds: 1800,
          conditions: [dryCond({ conditionGroup: 'wet', bestLapTime: 108.0, bestS1: 34.2, bestS2: 35.7, bestS3: 37.8 })],
        }),
        baseEarlier({
          sessionId: 'e2',
          timestamp: 1_100_000_000,
          sessionType: 'Race',
          sessionName: 'R1',
          bestLapWet: false,
          drivingTimeSeconds: 1800,
        }),
      ],
      historyReady: true,
    });
    expect(speedAndEndurance.highlights.some(h => h.kind === 'first_wet_race')).toBe(true);
    expect(speedAndEndurance.highlights.some(h => h.kind === 'endurance_milestone' && h.enduranceTierHours === 1)).toBe(true);
    expect(speedAndEndurance.highlights.some(h => h.kind === 'theoretical_pb')).toBe(true);

    // A wet race elsewhere (other layout, dry best lap) already counts as the first.
    const secondWet = evaluateSessionWins({
      current: baseCurrent({ bestLapWet: true }),
      earlier: [baseEarlier({ layoutKey: 'spa', bestLapWet: false, hasWetLaps: true, conditions: [] })],
      historyReady: true,
    });
    expect(secondWet.highlights.some(h => h.kind === 'first_wet_race')).toBe(false);
  });

  it('shows sector and top speed bests last, and repeats of a lap PB after the other highlights', () => {
    const earlier = [baseEarlier({ maxTopSpeed: 310 })];
    const withLapPb = evaluateSessionWins({
      current: baseCurrent({
        maxTopSpeed: 320,
        conditions: [dryCond({ bestLapTime: 107.312, bestS1: 33.9, longestCleanRun: 12, bestTenLapAvg: 108.1 })],
      }),
      earlier,
      historyReady: true,
    });
    expect(withLapPb.lapPb).not.toBeNull();
    expect(withLapPb.highlights.map(h => h.kind)).toEqual(['best_stint', 'longest_clean_run', 'theoretical_pb']);

    const lapMilestone = evaluateSessionWins({
      current: baseCurrent({ bestLapTime: 107.6, maxTopSpeed: 320, conditions: [dryCond({ bestLapTime: 107.6, bestS1: 33.9 })] }),
      earlier: [baseEarlier({ maxTopSpeed: 310, lapsCount: 990 })],
      historyReady: true,
    });
    expect(lapMilestone.lapPb).toBeNull();
    expect(lapMilestone.highlights.map(h => h.kind)).toEqual(['theoretical_pb', 'career_milestone', 'sector_pb']);
  });

  it('says which PB it is and the time gained since the first session, before the bests that repeat the lap PB', () => {
    const session = (sessionId: string, day: number, bestLapTime: number, wet = false) => baseEarlier({
      sessionId, timestamp: 1_000_000_000 + day * 86_400, timeString: `2026-11-${10 + day} 12:00:00`, bestLapTime, bestLapWet: wet,
      conditions: [dryCond({ conditionGroup: wet ? 'wet' : 'dry', bestLapTime, longestCleanRun: 12, bestTenLapAvg: 108.1 })],
    });
    const current = baseCurrent({ conditions: [dryCond({ bestLapTime: 107.312, bestS1: 33.9, longestCleanRun: 12, bestTenLapAvg: 108.1 })] });
    // Baseline, a PB, a slower session and a wet one, whatever order they arrive in: this is the 2nd dry PB.
    const wins = evaluateSessionWins({
      current,
      earlier: [session('d', 4, 120, true), session('c', 3, 108.5), session('b', 2, 108), session('a', 1, 109.5)],
      historyReady: true,
    });
    expect(wins.highlights.map(h => h.kind)).toEqual(['pb_progress', 'theoretical_pb', 'sector_pb']);
    expect(wins.highlights[0]).toMatchObject({ pbCount: 2, gainSinceFirstSec: 2.188, conditionGroup: 'dry' });

    const firstPb = evaluateSessionWins({ current, earlier: [session('a', 1, 109.5), session('b', 2, 110)], historyReady: true });
    expect(firstPb.lapPb).not.toBeNull();
    expect(firstPb.highlights.some(h => h.kind === 'pb_progress')).toBe(false);
  });
});
