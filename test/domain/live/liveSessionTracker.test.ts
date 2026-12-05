import { describe, expect, it } from 'vitest';
import { deriveLiveState } from '../../../shared/domain/live/liveLifecycle.js';
import type { LiveScoringReading } from '../../../shared/domain/live/liveLifecycle.js';
import { LiveSessionTracker } from '../../../shared/domain/live/liveSessionTracker.js';
import { scoringReading, vehicleReading } from '../../helpers/liveReadings.js';
import { liveStrategy } from '../../helpers/liveSnapshot.js';

const TRACK = 10_000;
/** The planned stop still ahead, the game estimating 10 s of service. */
const planned = liveStrategy();
const strategy = (state: 'none' | 'entering') => liveStrategy({ pit: { ...planned.pit!, state, serviceSeconds: 10, plannedServiceSeconds: 10 } });

/**
 * The leader's race to a 1020 s clock at 100 s a lap, with a stop on lap 4: in the lane from 380 s (8000 m) to 425 s
 * (9500 m), standing in the box from 395 to 405 s, across the line at 430 s; the out-lap takes 110 s, to 540 s.
 */
function position(et: number): { laps: number; lapStart: number; dist: number; inPits: boolean } {
  if (et < 380) return { laps: Math.floor(et / 100), lapStart: Math.floor(et / 100) * 100, dist: (et % 100) * 100, inPits: false };
  if (et < 425) {
    const dist = et < 395 ? 8000 + ((et - 380) / 15) * 500 : et <= 405 ? 8500 : 8500 + ((et - 405) / 20) * 1000;
    return { laps: 3, lapStart: 300, dist, inPits: true };
  }
  if (et < 430) return { laps: 3, lapStart: 300, dist: 9500 + (et - 425) * 100, inPits: false };
  if (et < 540) return { laps: 4, lapStart: 430, dist: ((et - 430) / 110) * TRACK, inPits: false };
  const laps = 5 + Math.floor((et - 540) / 100);
  return { laps, lapStart: 540 + (laps - 5) * 100, dist: ((et - 540) % 100) * 100, inPits: false };
}

function at(et: number): LiveScoringReading {
  const { laps, lapStart, dist, inPits } = position(et);
  const lastLapTime = laps === 0 ? -1 : laps === 4 ? 130 : laps === 5 ? 110 : 100;
  const player = vehicleReading({ id: 3, totalLaps: laps, lapStartEt: lapStart, lapDist: dist, estimatedLapTime: 100, inPits,
    lastLapTime, lastSector1: -1, lastSector2: -1 });
  return scoringReading({ currentEt: et, endEt: 1020, trackLength: TRACK, player, leader: player });
}

function drive(tracker: LiveSessionTracker, from: number, to: number) {
  let lapsLeft = null;
  for (let et = from; et <= to; et += 1) {
    const reading = at(et);
    lapsLeft = tracker.apply(reading, deriveLiveState(reading, 'driving'), strategy(reading.player?.inPits ? 'entering' : 'none')).lapsLeft;
  }
  return lapsLeft;
}

const short = (savePercent: number) => liveStrategy({
  resource: { ...planned.resource!, saving: { targetPerLap: 8.9, savePerLap: 0.4, savePercent, shortfall: 0.7, source: 'measured' } },
  pit: { ...planned.pit!, state: 'none', serviceSeconds: 10, plannedServiceSeconds: 10 } });

const withDamage = (impactLap: number) => {
  const tracker = new LiveSessionTracker();
  for (let et = 0; et <= 541; et += 1) {
    const reading = at(et);
    tracker.apply(reading, deriveLiveState(reading, 'driving'), liveStrategy({ ...strategy('none'), damage: { ...damageOf(), impactLap } }));
  }
  return tracker.takeLaneLoss();
};

/** The planned stop ahead with the game's service time for its load. */
const withService = (seconds: number) => liveStrategy({ pit: { ...planned.pit!, state: 'none', serviceSeconds: seconds, plannedServiceSeconds: seconds } });

describe('LiveSessionTracker race distance', () => {
  it('holds the larger cost of a planned stop: its service follows laps left (Fuji race 2026-12-04: 35 <-> 36 every update)', () => {
    // The player leads at 100 s a lap from 0 s to a 1021.8 s clock: 921.8 s to the flag from its next crossing at 100 s,
    // so a 22.8 s stop leaves 10 laps and a 20.8 s one 11. Each plan asks the service of the other count's load.
    const player = vehicleReading({ id: 3, totalLaps: 0, lapStartEt: 0, lapDist: 0.05 * TRACK, estimatedLapTime: 100, lastLapTime: -1 });
    const reading = scoringReading({ currentEt: 5, endEt: 1021.8, trackLength: TRACK, player, leader: player });
    const tracker = new LiveSessionTracker();
    const state = deriveLiveState(reading, 'driving');
    expect(tracker.apply(reading, state, withService(22.8)).lapsLeft).toEqual({ laps: 10, estimated: true });
    expect(tracker.apply(reading, state, withService(20.8)).lapsLeft).toEqual({ laps: 10, estimated: true });
    // A new tracker with the shorter service alone reads 11: the hold, not the reading, keeps 10.
    expect(new LiveSessionTracker().apply(reading, state, withService(20.8)).lapsLeft).toEqual({ laps: 11, estimated: true });
  });

  it('plans no stop, nor one for the leader, when a small saving reaches the flag (Le Mans 2026-11-24: laps left 5 <-> 6)', () => {
    // Lap 5 of 6 at a 1388 s clock: the leader 236.84 s a lap from 1144.2 s, the player 5 s into its lap from 1165 s.
    const leader = vehicleReading({ id: 1, totalLaps: 4, lapStartEt: 1144.2, estimatedLapTime: 243.9, lastLapTime: 236.84 });
    const player = vehicleReading({ id: 3, totalLaps: 4, lapStartEt: 1165, lapDist: (5 / 241.2) * TRACK, estimatedLapTime: 241.2 });
    const reading = scoringReading({ currentEt: 1170, endEt: 1388, trackLength: TRACK, player, leader });
    const lapsLeft = (savePercent: number) => new LiveSessionTracker().apply(reading, deriveLiveState(reading, 'driving'), short(savePercent)).lapsLeft;
    // 4.2 % to save: no stop, the leader takes the flag after two more laps.
    expect(lapsLeft(4.2)).toEqual({ laps: 2, estimated: true });
    // Beyond the saving: the stop is planned and the leader makes one too, which moved the flag (the 5 the race read).
    expect(lapsLeft(30)).toEqual({ laps: 1, estimated: true });
  });

  it('takes a planned stop for the leader too, but not a repair stop (Sebring race 2026-11-25)', () => {
    // Leader at 100 s a lap from 0 s to a 1020 s clock: the flag at 1100 s, or 1030 s with a 30 s stop of its own.
    const leader = vehicleReading({ id: 1, totalLaps: 0, lapStartEt: 0, estimatedLapTime: 100, pitStops: 0 });
    const reading = (pitStops: number) => scoringReading({ currentEt: 80, endEt: 1020, trackLength: TRACK, leader,
      player: vehicleReading({ id: 3, totalLaps: 0, lapStartEt: 30, lapDist: TRACK / 2, estimatedLapTime: 100, pitStops }) });
    const pit = { ...planned.pit!, state: 'none' as const, serviceSeconds: 0, plannedServiceSeconds: 0 };
    const reachable = liveStrategy({ pit, resource: { ...planned.resource!, race: { ...planned.resource!.race!, finishReachable: true } } });
    const noFinish = liveStrategy({ pit, resource: { ...planned.resource!, race: { ...planned.resource!.race!, finishReachable: false } } });
    const race = (before: typeof planned) => {
      const tracker = new LiveSessionTracker();
      tracker.setStoredLaneLoss(30);
      tracker.apply(reading(0), deriveLiveState(reading(0), 'driving'), before);
      return tracker.apply(reading(1), deriveLiveState(reading(1), 'driving'), reachable).lapsLeft;
    };
    // A stop with none planned: the bare flag, 1 + ceil((1100 - 130) / 100).
    expect(race(reachable)).toEqual({ laps: 11, estimated: true });
    // The planned stop made: the leader still has its own to make, 1 + ceil((1030 - 130) / 100).
    expect(race(noFinish)).toEqual({ laps: 10, estimated: true });
  });

  it('counts the stored pit lane loss of a planned stop from the start, before any stop of its own', () => {
    // At 250 s, half round lap 3: the next line at 300. With the stored 40 s and 10 s of service: (1020 - 300 - 50) / 100.
    const stored = new LiveSessionTracker();
    stored.setStoredLaneLoss(40);
    expect(drive(stored, 0, 250)).toEqual({ laps: 8, estimated: true });
    // Nothing stored: only the service, 1 + ceil(710 / 100).
    expect(drive(new LiveSessionTracker(), 0, 250)).toEqual({ laps: 9, estimated: true });
  });

  it('measures a stop as the in-lap and out-lap over two laps at pace, less the time standing in the box', () => {
    const tracker = new LiveSessionTracker();
    drive(tracker, 0, 539);
    expect(tracker.takeLaneLoss()).toBeNull();
    // The out-lap ends at 540 s: 130 + 110 - 2 x 100 - 10 = 30 s, once.
    drive(tracker, 540, 541);
    expect(tracker.takeLaneLoss()).toEqual({ seconds: 30, inLap: 4 });
    expect(tracker.takeLaneLoss()).toBeNull();
    // Its pace leaves both stop laps out; the next stop then costs 30 + 10 s: 1 + ceil((1020 - 640 - 40) / 100).
    expect(drive(tracker, 542, 600)).toEqual({ laps: 5, estimated: true });
  });

  it('keeps the race distance through the pit lane: the stop in progress still costs what is left of it', () => {
    // Daytona race 2026-11-05: 17 laps before the stop, 18 read standing in the box, 17 again after the line.
    const tracker = new LiveSessionTracker();
    tracker.setStoredLaneLoss(40);
    // At 370 s, lap 3 at 70 %: next line at 400, the 40 + 10 s stop ahead: 1 + ceil((1020 - 400 - 50) / 100).
    expect(drive(tracker, 0, 370)).toEqual({ laps: 7, estimated: true });
    // Entering at 380, in the box at 400 (85 %) and 405, and on the exit road at 415: still 7, never 8.
    for (const et of [385, 400, 405, 415]) expect(drive(tracker, et, et)).toEqual({ laps: 7, estimated: true });
  });

  it('does not measure a stop with damage from its pace laps on, and a stored loss leads the measured one', () => {
    // A hit on the out-lap spoils the stop on lap 4 (older damage: `damageSpoilsStop`).
    expect(withDamage(5)).toBeNull();
    const stored = new LiveSessionTracker();
    stored.setStoredLaneLoss(80);
    drive(stored, 0, 541);
    // 80 + 10 s: 1 + ceil((1020 - 640 - 90) / 100) at 600 s.
    expect(drive(stored, 542, 600)).toEqual({ laps: 4, estimated: true });
  });
});

function damageOf() {
  return { wheel: null, body: 0.2, suspension: 0, partsDetached: false, impactLap: 2, lapsSinceImpact: 0,
    paceLossPerLap: null, lossToFinish: null, repairSeconds: 0, significant: false };
}

it('follows the leader\'s laps from its second and passes the pole (Spa race 2026-11-26, second event)', () => {
  const tracker = new LiveSessionTracker();
  const reading = (et: number, totalLaps: number, lapStartEt: number, lastLapTime: number) => {
    const scoring = scoringReading({ currentEt: et, endEt: 1328, trackLength: TRACK, classLeader: null,
      leader: vehicleReading({ id: 7, totalLaps, lapStartEt, estimatedLapTime: 133.81, lastLapTime }),
      player: vehicleReading({ id: 3, totalLaps: 4, lapStartEt: 668, lapDist: 0, estimatedLapTime: 133 }) });
    return tracker.apply(scoring, deriveLiveState(scoring, 'driving'), null, 131.37).lapsLeft;
  };
  // The start lap (137.36 s) is not its pace; 131.84, 131.59 and the slow 133.3 s are, by their median.
  reading(266, 1, 265.4, 137.36);
  reading(398, 2, 397.2, 131.84);
  reading(529, 3, 528.8, 131.59);
  expect(reading(668, 4, 662.1, 133.3)).toEqual({ laps: 6, estimated: true });
});
