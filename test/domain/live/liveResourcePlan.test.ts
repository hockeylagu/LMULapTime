import { describe, expect, it } from 'vitest';
import { liveResourceKind, planGarage, planRace, sessionLaps } from '../../../shared/domain/live/liveResourcePlan.js';
import { LiveUsageMeter } from '../../../shared/domain/live/liveUsage.js';

const race = (patch: Partial<Parameters<typeof planRace>[0]> = {}) => planRace({
  amount: 50, perLap: 4, reserveLaps: 0.5, capacity: 100, lapsLeft: 20, lapFraction: 0, lapNumber: 11, ...patch,
});

describe('liveResourceKind', () => {
  it('uses VE for GT3 and Hypercar only, fuel for every other class and an unknown one', () => {
    expect(liveResourceKind('GT3')).toBe('ve');
    expect(liveResourceKind('Hyper')).toBe('ve');
    expect(liveResourceKind('LMP2')).toBe('fuel');
    expect(liveResourceKind('LMP3')).toBe('fuel');
    expect(liveResourceKind(null)).toBe('fuel');
  });
});

describe('planRace', () => {
  it('pits on the last line reached with the reserve and sets the MFD for the rest plus the reserve', () => {
    // 50% at 4%/lap with half a lap kept: 12 crossings from the line, so lap 11 + 11 = 22 is the pit lap.
    expect(race()).toEqual({
      finishReachable: false, atFinish: null, pitInLaps: 11, pitLap: 22,
      sparePerLap: 0, neededAfterStop: 34, neededStopNow: 78, atPit: 2, atStopNow: 46, stopsAfterNext: 0,
    });
  });

  it('says what is left on arrival at the stop: the reserve and the floor to whole laps, or the tank in the pit lane', () => {
    // 50% at 4%/lap: 12 lines to the stop leave 2%, half a lap of reserve; stopping this lap leaves 46%.
    expect(race()).toMatchObject({ atPit: 2, atStopNow: 46 });
    // Halfway round with 53%: 12.5 laps to the stop's line leave 3%, and this lap's line is half a lap off.
    expect(race({ amount: 53, lapFraction: 0.5 })).toMatchObject({ pitInLaps: 12, atPit: 3, atStopNow: 51 });
    expect(race({ amount: 30, inPitLane: true })).toMatchObject({ atPit: 30, atStopNow: 30 });
  });

  it('counts the part of the lap already driven and says pit this lap when only this line is reachable', () => {
    expect(race({ amount: 4, lapFraction: 0.5 })).toMatchObject({ pitInLaps: 0, pitLap: 11, sparePerLap: 0 });
    // Not even this line with the reserve: still this lap, with the over-use per lap shown.
    expect(race({ amount: 1, lapFraction: 0.2 })).toMatchObject({ pitInLaps: 0, sparePerLap: -5.25 });
  });

  it('loads for the laps still to drive in the pit lane, before and after a line ahead of the box (Le Mans 2026-11-10)', () => {
    const stop = { perLap: 6.1, reserveLaps: 0.21, capacity: 75, inPitLane: true };
    // Lane entry on lap 12 with 5 laps left, then lap 13 begun in the lane before the box: 26 L both times (was 20).
    expect(race({ ...stop, amount: 2.34, lapsLeft: 5, lapFraction: 0.97, lapNumber: 12 }))
      .toMatchObject({ pitInLaps: 0, pitLap: 12, neededStopNow: 26, neededAfterStop: 26 });
    expect(race({ ...stop, amount: 2.31, lapsLeft: 4, lapFraction: 0.01, lapNumber: 13 }))
      .toMatchObject({ pitInLaps: 0, pitLap: 13, neededStopNow: 26, neededAfterStop: 26 });
    expect(race({ ...stop, amount: 2.31, lapsLeft: 4, lapFraction: 0.01, lapNumber: 13, inPitLane: false }).neededStopNow).toBe(20);
  });

  it('reports spare per lap and the amount at the finish when the finish is reachable (no pit stop)', () => {
    expect(race({ amount: 30, lapsLeft: 6, lapFraction: 0.5 })).toEqual({
      finishReachable: true, atFinish: 8, pitInLaps: null, pitLap: null,
      sparePerLap: 1.45, neededAfterStop: null, neededStopNow: 22, atPit: null, atStopNow: 28, stopsAfterNext: 0,
    });
  });

  it('keeps no reserve at the finish: a reachable flag never calls a stop', () => {
    // Le Mans race 2026-10-22, last lap: 11% VE at 7.67%/lap, under the 11.5% with the reserve; finished with 3%.
    expect(race({ amount: 11, perLap: 7.67, lapsLeft: 1, lapFraction: 0 })).toMatchObject({ finishReachable: true, atFinish: 3.3, pitInLaps: null });
    expect(race({ amount: 7, perLap: 7.67, lapsLeft: 1, lapFraction: 0 })).toMatchObject({ finishReachable: false, pitInLaps: 0 });
    // Halfway round with 26 laps left, 76.5% at 3%/lap covers the 25.5 laps exactly: no stop, nothing left.
    expect(race({ amount: 76.5, perLap: 3, lapsLeft: 26, lapFraction: 0.5 })).toMatchObject({
      finishReachable: true, atFinish: 0, pitInLaps: null, sparePerLap: 0, neededStopNow: 77 });
  });

  it('caps the amount after the stop at a full tank and counts the further stops', () => {
    expect(race({ amount: 20, lapsLeft: 60 })).toMatchObject({ neededAfterStop: 100, neededStopNow: 100, stopsAfterNext: 2 });
  });

  it('sets a stop at the end of this lap for every lap after it plus the reserve, more than the later planned stop', () => {
    // Planned in 11 laps: 8 laps after it (34). Stopping now leaves 19 laps after it: 19.5 x 4 = 78.
    expect(race()).toMatchObject({ pitInLaps: 11, neededAfterStop: 34, neededStopNow: 78 });
    // On the pit lap the two agree.
    expect(race({ amount: 4, lapFraction: 0.5 })).toMatchObject({ pitInLaps: 0, neededAfterStop: 78, neededStopNow: 78 });
    // On the last lap only the reserve is left to load.
    expect(race({ amount: 1, lapsLeft: 1 }).neededStopNow).toBe(2);
  });

  it('rounds the MFD amount up to a whole unit', () => {
    // 19 crossings reached, 6 laps after the stop: 6.5 x 2.53 = 16.4, set as 17.
    expect(race({ perLap: 2.53, lapsLeft: 25 }).neededAfterStop).toBe(17);
  });
});

describe('planGarage', () => {
  it('projects a multiclass race to the overall leader flag, then converts that time to class laps', () => {
    const input = { kind: 've' as const, formationLap: true, sessionSeconds: 3600, raceLeaderLapSeconds: 110, lapSeconds: 120,
      perLap: 3.2, perLapSource: 'measured' as const, lapsMeasured: 8, reserveLaps: .5, capacity: 100, setInGarage: 100 };
    // Overall leader: 33 x 110 = 3630 s, within 1 % (36 s) of the clock, so one more leader lap: 3740 s. GT3: 32 racing
    // laps plus one formation lap, not 34 Hyper laps.
    expect(planGarage(input)).toMatchObject({ laps: 33, needed: 100, stops: 1 });
    // Without the leader's pace the flag can fall up to one of our laps after the clock: 3720 s, 31 laps plus formation,
    // not the 30 the bare clock gives (one lap short behind a faster leader).
    expect(planGarage({ ...input, raceLeaderLapSeconds: null })).toMatchObject({ laps: 32 });
    expect(planGarage({ ...input, raceLeaderLapSeconds: 0 })).toMatchObject({ laps: 32 });
    // Practice and qualifying end with the clock: no flag lap added.
    expect(planGarage({ ...input, formationLap: false, raceLeaderLapSeconds: null })).toMatchObject({ laps: 30 });
  });
  it('keeps the flag lap when the leader runs our pace, its estimate unrounded (Sebring School 2026-11-22: 21 planned, 20 run)', () => {
    const input = { kind: 've' as const, formationLap: true, race: true, sessionSeconds: 1200, raceLeaderLapSeconds: 64.69926452636719,
      lapSeconds: 64.699, perLap: 2.23, perLapSource: 'measured' as const, lapsMeasured: 13, reserveLaps: 0.7, capacity: 100, setInGarage: 45 };
    // The leader's flag at 19 x 64.69926 s: our 19th crossing, 19 racing laps and the formation lap.
    expect(planGarage(input)).toMatchObject({ laps: 20 });
  });
  it('plans one more leader lap when the flag falls within 1 % of the race time after the clock (Fuji 2026-12-03)', () => {
    const input = { kind: 've' as const, formationLap: true, race: true, sessionSeconds: 1200, raceLeaderLapSeconds: 100.596,
      lapSeconds: 103.147, perLap: 3.05, perLapSource: 'measured' as const, lapsMeasured: 8, reserveLaps: 0.44, capacity: 100, setInGarage: null };
    // Pole pace crosses at 1207.2 s, 7.2 s after the clock: a leader 0.6 s a lap faster makes 13 laps, so plan 13
    // racing laps and the formation lap, VE for 13 laps and the reserve: (13 + 0.44) x 3.05 = 40.99 -> 41 (38 loaded).
    expect(planGarage(input)).toMatchObject({ laps: 14, needed: 41 });
    // 101.1 s crosses at 1213.2 s, 13.2 s after the clock: just outside the 12 s margin, 12 racing laps as before.
    expect(planGarage({ ...input, raceLeaderLapSeconds: 101.1 })).toMatchObject({ laps: 13, needed: 38 });
  });
  it('previews the first racing pit lap from the selected load, formation use and reserve', () => {
    const input = { kind: 've' as const, formationLap: true, sessionSeconds: 2700, raceLeaderLapSeconds: 121.4, lapSeconds: 121.4, perLap: 4.5,
      perLapSource: 'measured' as const, lapsMeasured: 8, reserveLaps: .5, capacity: 100, setInGarage: 100 };
    // VE: the formation lap costs none (Le Mans 2026-10-23), so 100 % lasts (100 - 2.25) / 4.5 = 21.7 racing laps.
    expect(planGarage(input)).toMatchObject({ laps: 24, stops: 1, needed: 100, firstPitLap: 21, firstStop: { pitLap: 21, neededAfterStop: 12 } });
    expect(planGarage({ ...input, setInGarage: 80 })).toMatchObject({ firstPitLap: 17 });
    // Back in the garage on lap 6 with the clock running, the pit lap counts on from there.
    expect(planGarage({ ...input, formationLap: false, race: true, firstLap: 6 })).toMatchObject({ firstPitLap: 26 });
    expect(planGarage({ ...input, sessionSeconds: 1200 })).toMatchObject({ laps: 11, needed: 48 });
    // Fuel spends a quarter lap on it: (100 - 1.125 - 2.25) / 4.5 = 21.5 racing laps.
    expect(planGarage({ ...input, kind: 'fuel' })).toMatchObject({ firstPitLap: 21 });
    expect(planGarage({ ...input, kind: 'fuel', sessionSeconds: 1200 })).toMatchObject({ laps: 11, needed: 49 });
    expect(planGarage({ ...input, setInGarage: null }).firstPitLap).toBeNull();
    expect(planGarage({ ...input, perLap: null }).firstPitLap).toBeNull();
    expect(planGarage({ ...input, perLap: 0 }).firstPitLap).toBeNull();
    expect(planGarage({ ...input, setInGarage: 2 }).firstPitLap).toBeNull();
    expect(planGarage({ ...input, sessionSeconds: 1200 })).toMatchObject({ stops: 0, firstPitLap: null, firstStop: null });
  });
  it('loads a quarter lap of fuel for the formation lap (Portimão LMP3 race 2026-10-24)', () => {
    // 20 min at the leader's 100.45 s: the flag at 1205.4 s is within 1 % of the clock, so 13 racing laps are planned
    // (12 were run) plus the formation lap. A full formation lap set 32 L; the car used 0.4 L on it and 2.30 L a lap,
    // and finished with 4.3 L against a 0.45-lap (1 L) reserve.
    const input = { kind: 'fuel' as const, formationLap: true, sessionSeconds: 1200, raceLeaderLapSeconds: 100.45, lapSeconds: 100.6,
      perLap: 2.33, perLapSource: 'measured' as const, lapsMeasured: 8, reserveLaps: 0.45, capacity: 100, setInGarage: 32 };
    const plan = planGarage(input);
    expect(plan).toMatchObject({ laps: 14, needed: 32, stops: 0 });
    // 32 L covers the 28.0 L the race used with the reserve still in the tank.
    expect(plan.needed! - (0.4 + 12 * 2.3)).toBeGreaterThan(0.45 * 2.3);
  });

  it('loads the session laps (laps started before the clock ends, plus a race formation lap) and the reserve', () => {
    // The out lap of practice is one of the laps the clock allows; a race adds its formation lap.
    expect(sessionLaps(900, 75, false)).toBe(12);
    expect(sessionLaps(900, 75, true)).toBe(13);
    // A 3-minute practice at 1:46 is two laps, not three.
    expect(sessionLaps(180, 106, false)).toBe(2);
    expect(planGarage({
      kind: 've', formationLap: false, sessionSeconds: 900, lapSeconds: 75, perLap: 2.5, perLapSource: 'measured', lapsMeasured: 6,
      reserveLaps: 0.5, capacity: 100, setInGarage: 50,
    })).toEqual({
      kind: 've', unit: '%', sessionMinutes: 15, laps: 12, lapSeconds: 75, perLap: 2.5, perLapSource: 'measured',
      lapsMeasured: 6, reserveLaps: 0.5, needed: 32, stops: 0, setInGarage: 50, firstPitLap: null, firstStop: null,
    });
  });

  it('caps at a full tank with the stops a long race needs, and stays unknown without a lap time', () => {
    const base = { kind: 'fuel' as const, formationLap: true, perLapSource: 'game' as const, lapsMeasured: 0, reserveLaps: 0.5, setInGarage: null };
    expect(planGarage({ ...base, sessionSeconds: 3600, lapSeconds: 120, perLap: 3, capacity: 75 })).toMatchObject({ needed: 75, stops: 1, unit: 'L' });
    expect(planGarage({ ...base, sessionSeconds: 3600, lapSeconds: null, perLap: 3, capacity: 75 })).toMatchObject({ laps: null, needed: null, stops: null });
  });
});

/** A meter fed one lap per `uses` entry: 100 s laps, the amount sampled every 2 s. */
function meterOf(uses: number[]): LiveUsageMeter {
  const meter = new LiveUsageMeter();
  let amount = 100;
  meter.addSample(0, amount);
  meter.addCrossing(1, 0, false);
  uses.forEach((use, index) => {
    for (let step = 2; step <= 100; step += 2) meter.addSample(index * 100 + step, amount - (use * step) / 100);
    amount -= use;
    meter.addCrossing(index + 2, (index + 1) * 100, false);
  });
  return meter;
}

describe('LiveUsageMeter', () => {
  it('leaves the lowest of the last five laps out, so a run of traffic laps does not pull the figure down', () => {
    // Le Mans race 2026-10-22, fuel laps 6-12: laps 10-12 in traffic used less. The mean of the last three (6.26 L)
    // underpredicted lap 15 (6.64 L) by 5.7 %; the last five less the lowest is within 2.5 %.
    const meter = meterOf([6.617, 6.672, 6.644, 6.653, 6.389, 6.173, 6.219]);
    expect(meter.laps).toHaveLength(7);
    expect(meter.perLap()).toBeCloseTo(6.476, 3);
    expect(Math.abs(meter.perLap()! - 6.637) / 6.637).toBeLessThan(0.025);
  });

  it('averages every lap until the third, then leaves the lowest out', () => {
    expect(meterOf([3]).perLap()).toBe(3);
    expect(meterOf([3, 2]).perLap()).toBe(2.5);
    expect(meterOf([3, 2, 3.2]).perLap()).toBe(3.1);
  });

  it('measures each lap between interpolated amounts at its two crossings', () => {
    const meter = new LiveUsageMeter();
    // 2.5% per lap of 75 s, sampled every 3 s with the crossings between samples.
    for (let et = 0; et <= 240; et += 3) meter.addSample(et, 50 - (2.5 * et) / 75);
    meter.addCrossing(1, 74, false);
    meter.addCrossing(2, 149, false);
    meter.addCrossing(3, 224, false);
    expect(meter.laps).toEqual([2.5, 2.5]);
    expect(meter.perLap()).toBe(2.5);
  });

  it('measures crossings that arrive before the samples around them, and leaves the lowest out of the figure', () => {
    const meter = new LiveUsageMeter();
    meter.addSample(0, 60);
    meter.addCrossing(1, 1.5, false);
    meter.addSample(3, 59);
    const uses = [2, 3, 4, 5];
    let amount = 59;
    let et = 3;
    uses.forEach((use, index) => {
      meter.addCrossing(index + 2, et + 1.5, false);
      amount -= use;
      et += 3;
      meter.addSample(et, amount);
    });
    // Crossings halfway between samples split each step between the laps either side: 1.5, 2.5, 3.5, 4.5.
    expect(meter.laps).toEqual([1.5, 2.5, 3.5, 4.5]);
    expect(meter.perLap()).toBe(3.5);
  });

  it('leaves out pit and caution laps, refuelled laps, unbracketed crossings, and keeps laps across a new session', () => {
    const meter = new LiveUsageMeter();
    const at = (et: number, amount: number) => meter.addSample(et, amount);
    at(0, 50); meter.addCrossing(1, 1, false); at(2, 49);
    at(80, 46); meter.addCrossing(2, 81, true); at(82, 45);
    at(160, 90); meter.addCrossing(3, 161, false); at(162, 89);
    meter.addCrossing(4, 240, false); at(270, 85);
    at(300, 84); meter.addCrossing(5, 301, false); at(302, 83);
    expect(meter.laps).toEqual([]);
    at(380, 80); meter.addCrossing(6, 381, false); at(382, 79);
    expect(meter.laps).toEqual([4]);
    // The clock goes back: a new session of the same event keeps its measured laps.
    at(10, 70);
    expect(meter.perLap()).toBe(4);
    meter.clear();
    expect(meter.perLap()).toBeNull();
  });
});
