import { describe, expect, it } from 'vitest';
import { deriveLiveState } from '../../../shared/domain/live/liveLifecycle.js';
import type { LiveScoringReading } from '../../../shared/domain/live/liveLifecycle.js';
import { LiveStrategyTracker } from '../../../shared/domain/live/liveStrategyTracker.js';
import type { LiveStrategyContext } from '../../../shared/domain/live/liveStrategyTracker.js';
import { scoringReading, vehicleReading } from '../../helpers/liveReadings.js';
import type { SessionStrategy } from '../../../shared/types/session.js';
import type { LivePitState } from '../../../shared/types/liveStrategy.js';
import { fitTyreWear } from '../../../shared/domain/strategy/tyreWear.js';

const LAP = 100;
const VE_PER_LAP = 3;

/** A GT3 race at `et` seconds: laps of 100 s from 0, VE falling 3% a lap from 90%. */
function at(et: number, patch: Partial<LiveScoringReading> = {}): LiveScoringReading {
  const laps = Math.floor(et / LAP);
  return scoringReading({
    currentEt: et, endEt: 3000,
    player: vehicleReading({ totalLaps: laps, lapStartEt: laps * LAP, lapDist: ((et % LAP) / LAP) * 10_000, estimatedLapTime: LAP }),
    leader: vehicleReading({ id: 3, totalLaps: laps, lapStartEt: laps * LAP, estimatedLapTime: LAP }),
    ...patch,
  });
}

/** A shared-memory car reading with `ve` (0..1) of virtual energy and no fuel gauge. */
const veCar = (ve: number) => ({ fuelLiters: 0, fuelCapacityLiters: 0, dentSeverity: [0, 0, 0, 0, 0, 0, 0, 0], detached: false, lastImpactEt: 0,
  wheels: Array.from({ length: 4 }, () => ({ flat: false, detached: false })), compound: 'Medium', virtualEnergy: ve });
/** The reading at `et` with the player's shared-memory pit state and outstanding penalties. */
const inPit = (et: number, pitState: LivePitState, penalties = 0): LiveScoringReading => {
  const reading = at(et);
  return { ...reading, player: { ...reading.player!, pitState, penalties } };
};

const context = (tracker: LiveStrategyTracker, reading: LiveScoringReading, patch: Partial<LiveStrategyContext> = {}) =>
  tracker.update(reading, deriveLiveState(reading, 'driving'), { carClass: 'GT3', layoutKey: null, lapsLeft: { laps: 30 - Math.floor(reading.currentEt / LAP), estimated: true }, latestLap: null, reserveSeconds: LAP / 2, ...patch });

/** Drives from `from` to `to` seconds: a scoring reading each second, a shared-memory VE reading every 3 s. */
function drive(tracker: LiveStrategyTracker, from: number, to: number, layoutKey: string | null = null) {
  let strategy = null;
  for (let et = from; et <= to; et += 1) {
    const reading = at(et);
    strategy = context(tracker, reading, { layoutKey });
    if (et % 3 === 0) {
      tracker.applyCar(veCar((90 - (VE_PER_LAP * et) / LAP) / 100));
      strategy = context(tracker, reading, { layoutKey });
    }
  }
  return strategy;
}

const pastRace = (vePerLap: number, wearPerLap: number, compound: string): SessionStrategy => ({
  kind: 've', laps: 14, start: { fuel: 50, ve: 40 }, flag: { fuel: 5, ve: 3, laps: 1 }, perLap: { fuel: 3, ve: vePerLap, laps: 10 },
  fuelRatio: { set: 1.2, needed: 1.2 }, tyres: { compound, corner: 'FL', wearPerLap, treadAtFlag: 0.7 }, stops: [],
  pace: { clean: 75, first: 75, last: 75, laps: 10 },
});

const lap = (lapNumber: number, valid: boolean) => ({ lapNumber, lapSeconds: LAP, sectors: [null, null, null] as [null, null, null], valid });

const menu = (target: number) => ({ type: 'pitMenu' as const, menu: { resourceValue: target, resourceText: `${target}%`, tyres: 'No Change', repair: 'N/A' } });

const steadyCar = (et: number) => ({ fuelLiters: 80 - et * 0.024, fuelCapacityLiters: 117,
  dentSeverity: [0,0,0,0,0,0,0,0], detached: false, lastImpactEt: 0,
  wheels: Array.from({length:4}, () => ({flat:false,detached:false})), compound: 'Medium' });

const treadCar = (et: number) => ({ fuelLiters: 80, fuelCapacityLiters: 117, dentSeverity: [0,0,0,0,0,0,0,0], detached: false, lastImpactEt: 0,
  wheels: Array.from({length:4}, () => ({flat:false,detached:false})), compound: 'Medium',
  tread: [0.003, 0.002, 0.006, 0.003].map(wear => 1 - wear * (et / LAP)) });

const gridPlayer = (totalLaps: number) => vehicleReading({ totalLaps, estimatedLapTime: 241.208, vehicleClass: 'GT3' });

const poleGarageLaps = (withQualifying: boolean) => {
  const tracker = new LiveStrategyTracker();
  tracker.applyRest({ type: 'schedule', raceMinutes: 20, hasQualifying: true });
  // Pole 238.29 s; the grid gives every car the class estimate, about 241 s.
  if (withQualifying) context(tracker, at(700, { sessionCode: 5, endEt: 900, player: gridPlayer(3),
    leader: vehicleReading({ id: 3, bestLapTime: 238.29, estimatedLapTime: 241.2 }) }), { lapsLeft: null });
  return context(tracker, at(30, { sessionCode: 10, inRealtime: false, gamePhase: 0, player: gridPlayer(0), classLeader: null,
    leader: vehicleReading({ id: 3, bestLapTime: 0, estimatedLapTime: 241.2 }) }), { lapsLeft: null })?.garage?.laps;
};

/** Spa 2026-11-30: a GT3 at 141.8 s, the pole 120.47 s, 40 minutes; the leader of `leaderClass`. */
const spaGt3 = (totalLaps: number) => vehicleReading({ totalLaps, estimatedLapTime: 141.8, vehicleClass: 'GT3' });
const lappingGarageLaps = (leaderClass: string) => {
  const tracker = new LiveStrategyTracker();
  tracker.applyRest({ type: 'schedule', raceMinutes: 40, hasQualifying: true });
  context(tracker, at(700, { sessionCode: 5, endEt: 900, player: spaGt3(3), classLeader: null,
    leader: vehicleReading({ id: 3, vehicleClass: leaderClass, bestLapTime: 120.47, estimatedLapTime: 141.8 }) }), { lapsLeft: null });
  return context(tracker, at(30, { sessionCode: 10, inRealtime: false, gamePhase: 0, player: spaGt3(0), classLeader: null,
    leader: vehicleReading({ id: 3, vehicleClass: leaderClass, bestLapTime: 0, estimatedLapTime: 141.8 }) }), { lapsLeft: null })?.garage?.laps;
};

const wetCars = (totalLaps: number) => ({ player: vehicleReading({ totalLaps, estimatedLapTime: 218.7, vehicleClass: 'GT3' }),
  classLeader: vehicleReading({ id: 4, estimatedLapTime: 218.7, vehicleClass: 'GT3' }), leader: vehicleReading({ id: 3, estimatedLapTime: 217.3 }) });

const wetGarageLaps = (track: Partial<LiveScoringReading>) => {
  const tracker = new LiveStrategyTracker();
  tracker.applyRest({ type: 'schedule', raceMinutes: 60, hasQualifying: true });
  // The wet qualifying lap of 236.5 s, then the race garage on the same track.
  const latestLap = { lapNumber: 3, lapSeconds: 236.5, sectors: [null, null, null] as [null, null, null], valid: true };
  context(tracker, at(700, { ...track, sessionCode: 5, endEt: 900, ...wetCars(3) }), { latestLap, lapsLeft: null });
  return context(tracker, at(35, { ...track, sessionCode: 10, inRealtime: false, gamePhase: 0, ...wetCars(0) }), { lapsLeft: null })?.garage;
};

describe('LiveStrategyTracker', () => {
  it('prefers learned per-wheel wear in both garage plans and falls back when withdrawn', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3, fuelPerLap: 2, newSets: 3,
      selected: { compound: 'Medium', used: false, wear: 1, tread: [1, 1, 1, 1] } });
    tracker.applyRest({ type: 'schedule', raceMinutes: 15, hasQualifying: true });
    tracker.setRaceHistory([pastRace(3, 0.02, 'Medium')]);
    tracker.setTyreWearProfile(fitTyreWear(Array.from({ length: 8 }, () => ({
      sessionId: 'earlier-race', sessionKind: 'Race', gameVersion: '1.42', compound: 'Medium', lapNumber: 2,
      loss: [0.002, 0.003, 0.004, 0.003], slip: [0, 0, 0, 0], exclusions: [],
    }))));
    const qualifying = at(5, { sessionCode: 5, inRealtime: false, endEt: 600, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 75 }) });
    const garage = context(tracker, qualifying, { lapsLeft: null })?.garage;
    expect(garage?.raceStrategy).toMatchObject({ chosen: { treadAtFlag: 0.948 },
      basis: { wear: 'learned', sessions: 1 } });
    expect(garage?.tyreCoverage?.projectedTread).toBeGreaterThan(0.95);
    tracker.setTyreWearProfile(null);
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage?.raceStrategy).toMatchObject({
      chosen: { treadAtFlag: 0.74 }, basis: { wear: 'history' } });
  });
  it('uses learned consumption for advice but freezes the original baseline and preserves raw measurements', () => {
    const tracker = new LiveStrategyTracker((_kind, predicted) => ({ perLap: predicted + 0.2, adjustment: 0.2 }));
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3, fuelPerLap: 2, newSets: 2,
      selected: { compound: 'Medium', used: false, wear: 1 } });
    const strategy = context(tracker, at(0));
    expect(strategy?.resource).toMatchObject({ perLap: 3.2, perLapSource: 'game', learning: { baselinePerLap: 3, adjustment: 0.2 } });
    expect(tracker.learningForecasts().ve).toMatchObject({ perLap: 3, perLapSource: 'game' });
    expect(tracker.observations().ve).toBeNull();
    const garage = context(tracker, at(1, { inRealtime: false }));
    expect(garage?.garage).toMatchObject({ perLap: 3.2, learning: { baselinePerLap: 3, adjustment: 0.2 } });
    const fallback = new LiveStrategyTracker(() => null);
    fallback.applyRest({ type: 'tireManagement', vePerLap: 3, fuelPerLap: 2, newSets: 2,
      selected: { compound: 'Medium', used: false, wear: 1 } });
    expect(context(fallback, at(0))?.resource?.perLap).toBe(3);
  });

  it('looks up corrections with the training wet rule, not the planner hysteresis', () => {
    const conditions: string[] = [];
    const tracker = new LiveStrategyTracker((_kind, _predicted, _source, condition) => { conditions.push(condition); return null; });
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3, fuelPerLap: 2, newSets: 2,
      selected: { compound: 'Wet', used: false, wear: 1 } });
    context(tracker, at(0, { raining: 20 / 255 }));
    expect(conditions[conditions.length - 1]).toBe('wet');
    // Rain 10/255 is still wet for the planner (dry again only below 7) but dry for the training labels (13).
    context(tracker, at(1, { raining: 10 / 255 }));
    expect(conditions[conditions.length - 1]).toBe('dry');
    // A damp track (LMU's lowest wetness step, 0.05) is wet without rain.
    context(tracker, at(2, { avgPathWetness: 0.05 }));
    expect(conditions[conditions.length - 1]).toBe('wet');
  });
  it('pairs fuel and VE on the same clean crossings, carries ratios into the garage, and keeps them on a wet track', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyCar(steadyCar(0));
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3, fuelPerLap: 2.1, newSets: 2, selected: { compound: 'Medium', used: true, wear: 0.9 } });
    tracker.applyRest({ type: 'pitMenu', menu: { resourceValue: 50, resourceText: '50%', tyres: 'No Change', repair: 'N/A', fuelRatio: 0.9, fuelRatioOptions: [0.79,0.8,0.81,0.9] } });
    for (let et = 0; et <= 450; et++) {
      context(tracker, at(et));
      tracker.applyCar(steadyCar(et));
      if (et % 3 === 0) tracker.applyCar({ ...steadyCar(et), virtualEnergy: (90 - et * 0.03) / 100 });
      context(tracker, at(et));
    }
    // Asynchronous VE samples can raise the thirstiest crossing slightly; round conservatively up.
    const measured = context(tracker, at(450))?.fuelRatio;
    expect(measured).toMatchObject({ recommended: 0.81, source: 'measured', pairedLaps: 3, session: { laps: 3 } });
    // The ratio the car really ran: the session's fuel over its VE, not rounded to a setting.
    expect(measured?.session?.ratio).toBeGreaterThan(0.79);
    expect(measured?.session?.ratio).toBeLessThan(0.81);
    const garage = at(0, { sessionCode: 1, inRealtime: false, player: vehicleReading({ totalLaps: 0 }) });
    expect(context(tracker, garage)?.fuelRatio).toMatchObject({ recommended: 0.81, source: 'measured', pairedLaps: 3 });
    // The next session measures its own.
    expect(context(tracker, garage)?.fuelRatio?.session).toBeUndefined();
    // Another compound keeps the measured use (only the tyre wear starts again), and so does a wet or damp track.
    tracker.applyCar({ ...steadyCar(450), compound: 'Soft' });
    expect(context(tracker, garage)?.fuelRatio).toMatchObject({ recommended: 0.81, source: 'measured', pairedLaps: 3 });
    expect(context(tracker, at(460, { avgPathWetness: 0.05 }))?.fuelRatio).toMatchObject({ recommended: 0.81, source: 'measured', pairedLaps: 3 });
  });
  it('measures each wheel from the shared-memory tread at the crossings and projects the limiting corner', () => {
    const tracker = new LiveStrategyTracker();
    // RL wears 0.6% a lap, the others 0.2-0.3%: no condition reply needed.
    let strategy = null;
    for (let et = 0; et <= 450; et++) {
      tracker.applyCar(treadCar(et));
      strategy = context(tracker, at(et));
    }
    expect(strategy?.tyres?.wheels?.map(wheel => wheel.wearPerLap)).toEqual([0.003, 0.002, 0.006, 0.003]);
    expect(strategy?.tyres).toMatchObject({ worstCorner: 'RL', wearPerLap: 0.006 });
    expect(strategy?.tyres?.coverage).toMatchObject({ target: 'pit', corner: 'RL' });
  });
  it('measures a lap the game counts through a countLapFlag blip, and leaves out a lap it invalidates', () => {
    const tracker = new LiveStrategyTracker();
    for (let et = 0; et <= 350; et += 1) {
      const laps = Math.floor(et / LAP);
      // COTA race 2026-10-20: the flag drops to 1 for a second or two on laps the game still counts.
      const reading = at(et, et % LAP === 50 ? { player: vehicleReading({ totalLaps: laps, lapStartEt: laps * LAP, lapDist: 5000, estimatedLapTime: LAP, countLapFlag: 1 }) } : {});
      const latestLap = laps === 0 ? null : lap(laps, laps !== 3);
      context(tracker, reading, { latestLap });
      if (et % 3 === 0) {
        tracker.applyCar(veCar((90 - (VE_PER_LAP * et) / LAP) / 100));
        context(tracker, reading, { latestLap });
      }
    }
    // Laps 2 and 3 end on the line at 200 and 300 s: lap 2 counts despite its blip, lap 3 is invalid.
    expect(tracker.observations().ve?.lap).toBe(2);
    expect(context(tracker, at(350))?.resource).toMatchObject({ perLapSource: 'measured', lapsMeasured: 1 });
  });

  it('uses the game estimate before a lap, then the measured VE per lap, and plans the stop of a timed race', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 2.9, fuelPerLap: 2.1, newSets: 40, selected: null });
    const early = drive(tracker, 0, 30);
    expect(early?.resource).toMatchObject({ kind: 've', unit: '%', perLap: 2.9, perLapSource: 'game', lapsMeasured: 0 });

    const later = drive(tracker, 31, 450);
    expect(later?.resource).toMatchObject({ kind: 've', perLap: 3.02, perLapSource: 'measured', lapsMeasured: 3, capacity: 100 });
    // The 3 s samples measure the laps a few hundredths either side of 3 %; leaving out the lowest gives 3.02 %/lap.
    // At 450 s, halfway round lap 5 with 26 laps left, 76.5 % covers 25.3 of the 25.5 laps to the flag: a stop at the
    // end of lap 24 or, at the end of this lap, one that loads 25 laps plus the reserve.
    expect(later?.resource?.amount).toBe(76.5);
    expect(later?.resource?.race).toMatchObject({ finishReachable: false, atFinish: null, pitInLaps: 24, neededStopNow: 78 });
  });

  it('shows the stop-and-go while a penalty is pending, then the service with its random delays', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'pitStopTimes', fixRandom: 5, fuelRandom: 2, tireRandom: 1, veRandom: 0, fuelFillRate: 4, veFillRate: 2.5, fuelInsert: 1, veInsert: 0 });
    tracker.applyCar(veCar(0.5));
    tracker.applyRest({ type: 'estimate', total: 10, damage: 0, penalties: 10, fuel: 0, ve: 0, tires: 0 });
    expect(context(tracker, inPit(10, 'request', 1))?.pit).toEqual({
      state: 'request', penalties: 1, serviceSeconds: null, serviceMaxSeconds: null, plannedServiceSeconds: null, penaltySeconds: 10, mfd: null,
    });
    tracker.applyRest({ type: 'estimate', total: 33.7, damage: 30, penalties: 0, fuel: 3.7, ve: 1.7, tires: 0 });
    expect(context(tracker, at(11))?.pit).toMatchObject({ penalties: 0, serviceSeconds: 34, serviceMaxSeconds: 41, penaltySeconds: null });
  });

  it('times the refuel of the planned stop from the VE left at its pit entry, not from the VE now', () => {
    // Le Mans race 2026-10-22, lap 11: 29% VE, MFD at 20%, the game estimating 0 s; the stop came two laps later.
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'pitStopTimes', fixRandom: 5, fuelRandom: 2, tireRandom: 1, veRandom: 0, fuelFillRate: 4, veFillRate: 2.5, fuelInsert: 1, veInsert: 0 });
    tracker.applyRest({ type: 'tireManagement', vePerLap: 8, fuelPerLap: null, newSets: 0, selected: null });
    tracker.applyCar(veCar(0.29));
    context(tracker, at(0));
    // Filling to 100% from 29%: 71% at 0.4 s and a fixed 1.3 s, learned from the game's own estimate.
    tracker.applyRest(menu(100));
    tracker.applyRest({ type: 'estimate', total: 29.7, damage: 0, penalties: 0, fuel: 15, ve: 29.7, tires: 0 });
    tracker.applyRest(menu(20));
    tracker.applyRest({ type: 'estimate', total: 0, damage: 0, penalties: 0, fuel: 0, ve: 0, tires: 0 });
    // 25% usable at 8%/lap reaches 3 lines: in at 5%, so 15% to load: 1.3 + 6 s, up to 2 s more.
    const strategy = context(tracker, at(0));
    expect(strategy?.resource?.race).toMatchObject({ pitInLaps: 2 });
    expect(strategy?.pit).toMatchObject({ serviceSeconds: 7, serviceMaxSeconds: 9 });
    // The race distance prices the stop the plan needs, whatever the MFD holds: 30 laps left want a full 100%, 95% to load.
    expect(strategy?.resource?.race?.neededAfterStop).toBe(100);
    expect(strategy?.pit?.plannedServiceSeconds).toBe(39.3);
    // Requested: the stop is at the end of this lap, from 29 - 8 = 21%: nothing to load.
    expect(context(tracker, inPit(0, 'request'))?.pit).toMatchObject({ serviceSeconds: 0, serviceMaxSeconds: 0 });
    // In the pit lane the game's own estimate stands.
    tracker.applyRest({ type: 'estimate', total: 6.1, damage: 0, penalties: 0, fuel: 4.2, ve: 6.1, tires: 0 });
    expect(context(tracker, inPit(0, 'entering'))?.pit).toMatchObject({ serviceSeconds: 6, serviceMaxSeconds: 8 });
  });

  it('turns the reserve seconds into laps at the player pace, half a lap without a lap time', () => {
    const tracker = new LiveStrategyTracker();
    drive(tracker, 0, 450);
    // Four 100 s laps measured: 45 s is 0.45 of a lap.
    expect(context(tracker, at(460), { reserveSeconds: 45 })?.resource?.reserveLaps).toBe(0.45);
    const garage = at(0, { inRealtime: false, gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 0 }) });
    expect(context(new LiveStrategyTracker(), garage, { reserveSeconds: 45, lapsLeft: null })?.garage?.reserveLaps).toBe(0.5);
  });

  it('plans the garage load from the session length and the event lap time, beside the setting', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 2.5, fuelPerLap: 2.1, newSets: 40, selected: null });
    tracker.applyRest({ type: 'garage', veStart: 50, fuelStart: null });
    // The race garage before the start: the schedule's 15 minutes. The leader's 100 s laps cross at the clock, within 1 % of
    // it, so its next crossing at 1000 s is the flag: 14 laps at 1:15 plus the formation lap (no VE on it).
    tracker.applyRest({ type: 'schedule', raceMinutes: 15, hasQualifying: true });
    const garage = at(0, { inRealtime: false, gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 75 }) });
    const strategy = context(tracker, garage, { lapsLeft: null });
    expect(strategy?.resource).toBeNull();
    expect(strategy?.garage).toMatchObject({ kind: 've', sessionMinutes: 15, laps: 15, lapSeconds: 75, perLap: 2.5, needed: 37, setInGarage: 50 });
    // On the grid the plan stays: the driver can still go back to the garage before the start.
    const grid = at(0, { gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 75 }) });
    expect(context(tracker, grid, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: 15, laps: 15, needed: 37, setInGarage: 50 });
    // Once the race runs there is no garage plan.
    expect(context(tracker, at(10, { gamePhase: 5 }))?.garage).toBeNull();
  });

  it('starts the next session of the event from the game estimate, so the fuel ratio is there before qualifying', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 2.5, fuelPerLap: 2.1, newSets: 40, selected: null });
    tracker.applyRest({ type: 'pitMenu', menu: { resourceValue: null, resourceText: null, tyres: null, repair: null, fuelRatioOptions: [0.8, 0.84, 0.86, 0.88] } });
    tracker.applyRest({ type: 'garage', veStart: 50, fuelStart: null, fuelRatio: 0.86 });
    const practice = at(30, { sessionCode: 1, inRealtime: false, endEt: 600, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 100 }) });
    expect(context(tracker, practice, { lapsLeft: null })?.fuelRatio?.recommended).toBe(0.84);
    // Qualifying loads: its own tyre screen is not read yet, the practice estimate stands for the same car and layout.
    const qualifying = at(5, { sessionCode: 5, inRealtime: false, endEt: 600, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 100 }) });
    const strategy = context(tracker, qualifying, { lapsLeft: null });
    expect(strategy?.fuelRatio).toMatchObject({ recommended: 0.84, source: 'game' });
    expect(strategy?.garage).toMatchObject({ perLap: 2.5, perLapSource: 'game' });
    // Another track: the estimate goes with the event.
    const other = at(5, { trackName: 'Bahrain International Circuit', sessionCode: 5, inRealtime: false, endEt: 600 });
    expect(context(tracker, other, { lapsLeft: null })?.fuelRatio ?? null).toBeNull();
  });

  it('plans from the time left to the session end, and not from the countdown before a race', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 2.5, fuelPerLap: 2.1, newSets: 40, selected: null });
    // A 3-minute practice whose clock ends at 210 s (seen live): 3 minutes and two laps at 1:46 from 30 s.
    const practice = at(30, { sessionCode: 1, inRealtime: false, endEt: 210, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 106 }) });
    expect(context(tracker, practice, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: 3, laps: 2 });
    // On the race grid `endEt` is the 64 s countdown to the start: the race length is unknown until the green flag.
    const grid = at(3, { inRealtime: false, gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 103 }) });
    expect(context(tracker, grid, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: null, laps: null, needed: null });
    // In the race garage LMU can report the paused phase with the clock at 0 and the end at 5 s (seen 2026-10-17).
    const paused = at(0, { inRealtime: false, gamePhase: 9, endEt: 5, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 103 }) });
    expect(context(tracker, paused, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: null, laps: null });
    // The event's schedule gives the race length: 5 minutes. The leader's 100 s laps cross at the clock, so the flag is its
    // next crossing at 400 s: four laps at 1:43 plus the formation lap.
    tracker.applyRest({ type: 'schedule', raceMinutes: 5, hasQualifying: true });
    expect(context(tracker, paused, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: 5, laps: 5 });
    expect(context(tracker, grid, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: 5, laps: 5 });
    // Back in the garage with the race clock running: the formation lap is behind. The leader's third crossing falls on the
    // clock 5 minutes from now, so its fourth is the flag: four laps.
    const racing = at(60, { inRealtime: false, gamePhase: 5, endEt: 360, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 103 }) });
    expect(context(tracker, racing, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: 5, laps: 4 });
  });

  it('plans the qualifying load from the practice garage before it (Daytona online 2026-11-05: 3, 9 and 60 minutes)', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 4.5, fuelPerLap: 2.9, newSets: 8, selected: null });
    tracker.applyRest({ type: 'garage', veStart: 30, fuelStart: null });
    const practice = at(30, { sessionCode: 1, inRealtime: false, endEt: 210, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 95 }) });
    // Without the schedule the practice's own 3 minutes.
    expect(context(tracker, practice, { lapsLeft: null })?.garage).toMatchObject({ sessionMinutes: 3, laps: 2 });
    // With it, the qualifying: 9 minutes at 1:35, six laps.
    tracker.applyRest({ type: 'schedule', raceMinutes: 60, hasQualifying: true, qualifyingMinutes: 9 });
    const plan = context(tracker, practice, { lapsLeft: null })?.garage;
    expect(plan).toMatchObject({ sessionMinutes: 9, laps: 6, forQualifying: true });
    // (6 laps + the reserve) at 4.5 %: 30 %, against the 30 set.
    expect(plan).toMatchObject({ needed: 30, setInGarage: 30 });
    // Qualifying itself plans its own time left.
    const qualifying = at(5, { sessionCode: 5, inRealtime: false, endEt: 545, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 95 }) });
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage?.forQualifying).toBeUndefined();
  });

  it('caps the garage load at the session fuel cap from the pit screen before the car reading (Le Mans 2026-11-11)', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'schedule', raceMinutes: 60, hasQualifying: true });
    tracker.applyRest({ type: 'tireManagement', vePerLap: null, fuelPerLap: 6.23, newSets: 2, selected: null });
    const garage = at(35, { sessionCode: 10, inRealtime: false, gamePhase: 0, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 217.3 }),
      leader: vehicleReading({ id: 3, estimatedLapTime: 217.3 }) });
    const plan = () => context(tracker, garage, { carClass: 'LMP2', lapsLeft: null })?.garage;
    // Without a cap the 18 laps ask more than the tank holds (115 L in the race, 109 L with this test's reserve).
    expect(plan()).toMatchObject({ needed: 109 });
    tracker.applyRest({ type: 'pitStopTimes', fixRandom: 0, fuelRandom: 0, tireRandom: 0, veRandom: 0, fuelFillRate: 4, veFillRate: 0,
      fuelInsert: 0, veInsert: 0, maxFuel: 75 });
    expect(plan()).toMatchObject({ needed: 75, stops: 1 });
  });

  it('plans the race leader at the qualifying pole lap when faster than its estimate (Le Mans 2026-11-24: 5 planned, 6 run)', () => {
    // The leader at 238.29 s starts a sixth lap before the clock ends: 6 racing laps and the formation lap.
    expect(poleGarageLaps(true)).toBe(7);
    // Without qualifying the estimate stays: 5 x 241.2 s crosses 6 s after the clock, within 1 %, so 6 racing laps too.
    expect(poleGarageLaps(false)).toBe(7);
  });

  it('plans a leader of a faster class slower than its pole, for lapping (Spa 2026-11-30: 17 planned, 18 run)', () => {
    // The Hypercar at 120.47 s x 1.015: its 20th lap ends at 2445.6 s, 17.25 of the GT3's laps: 18 racing laps and the formation lap.
    expect(lappingGarageLaps('Hyper')).toBe(19);
    // At the pole itself the flag was at 2409.4 s, 16.99 laps: the 17 planned. A leader of the player's class keeps the pole,
    // and 9.4 s after the clock is within 1 % of it: the next crossing at 2529.9 s, 18 racing laps.
    expect(lappingGarageLaps('GT3')).toBe(19);
  });

  it('plans a wet race garage from the event wet laps, not the dry estimates (Le Mans 2026-11-11: 18 planned, 16 run)', () => {
    // Dry: the class leader's estimate, 17 racing laps and the formation lap.
    expect(wetGarageLaps({})).toMatchObject({ lapSeconds: 218.7, laps: 18 });
    // Wet: the event's own lap, the leader slowed by the same factor: 16 racing laps.
    expect(wetGarageLaps({ raining: 0.15, avgPathWetness: 0.4 })).toMatchObject({ lapSeconds: 236.5, laps: 17 });
  });

  it('plans the race from the qualifying garage, with the schedule and the game tyre change time, until the race runs', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 2.5, fuelPerLap: 2.1, newSets: 3, selected: { compound: 'Medium', used: false, wear: 1 } });
    tracker.applyRest({ type: 'pitStopTimes', fixRandom: 0, fuelRandom: 0, tireRandom: 0, veRandom: 0, fuelFillRate: 4, veFillRate: 2.5,
      fuelInsert: 0, veInsert: 0, fourTyreChange: 12 });
    const qualifying = at(5, { sessionCode: 5, inRealtime: false, endEt: 600, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 75 }) });
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage?.raceStrategy).toBeNull();
    // 15 minutes at 1:15, the leader at that pace: its 12th crossing falls on the clock, within 1 % of it, so 13 racing
    // laps on 2.5 % a lap, the formation lap on none.
    tracker.applyRest({ type: 'schedule', raceMinutes: 15, hasQualifying: true });
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage?.raceStrategy).toMatchObject({ raceMinutes: 15, laps: 13,
      chosen: { name: 'NO STOP', stops: 0, loadStart: 35, tyresStart: 'NEW MEDIUM', tyresStop: null }, nextBest: null });
    const racing = at(60, { inRealtime: false, gamePhase: 5, endEt: 960, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 75 }) });
    expect(context(tracker, racing, { lapsLeft: null })?.garage?.raceStrategy).toBeNull();
  });

  it('plans from the tyres on the car once it is on the grid (Portimão 2026-10-29)', () => {
    // The new set is fitted on the grid, but the garage selection still shows the used qualifying set (97-98 %).
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3.36, fuelPerLap: 2.78, newSets: 0,
      selected: { compound: 'Medium', used: true, wear: 0.97, tread: [0.97, 0.98, 0.97, 0.97] } });
    tracker.applyRest({ type: 'schedule', raceMinutes: 20, hasQualifying: true });
    tracker.applyCar({ ...veCar(0.42), tread: [1, 1, 1, 1] });
    const garage = at(0, { inRealtime: false, gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 106, inPits: true }) });
    expect(context(tracker, garage, { lapsLeft: null })?.garage?.tyres).toMatchObject({ used: true, wear: 0.97 });
    const grid = at(0, { gamePhase: 3, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 106, inPits: false }) });
    const plan = context(tracker, grid, { lapsLeft: null })?.garage;
    expect(plan?.tyres).toEqual({ compound: 'Medium', used: false, wear: 1, tread: [1, 1, 1, 1], newSets: 0 });
    expect(plan?.raceStrategy?.chosen.tyresStart).toBe('NEW MEDIUM');
    // The raw tread jitters below 1 on the grid (Le Mans 2026-11-05): still a new set, and the same plan.
    tracker.applyCar({ ...veCar(0.42), tread: [0.9999997019767761, 0.999999463558197, 1, 1] });
    expect(context(tracker, grid, { lapsLeft: null })?.garage?.tyres).toEqual(plan?.tyres);
  });

  it('checks the load and fuel ratio the car went out with on the grid, not the last garage answer', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3.36, fuelPerLap: 2.78, newSets: 2, selected: { compound: 'Medium', used: false, wear: 1 } });
    tracker.applyRest({ type: 'schedule', raceMinutes: 20, hasQualifying: true });
    // The garage was last read before the driver changed the load: 30 % at 0.80.
    tracker.applyRest({ type: 'garage', veStart: 30, fuelStart: null, fuelRatio: 0.8 });
    // The car left with 85 % and 76.5 L: 0.90 L per percent (Spa 2026-11-27).
    tracker.applyCar({ ...veCar(0.85), fuelLiters: 76.5, fuelCapacityLiters: 90 });
    const garage = at(0, { inRealtime: false, gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 106, inPits: true }) });
    const inGarage = context(tracker, garage, { lapsLeft: null });
    expect(inGarage?.garage?.setInGarage).toBe(30);
    expect(inGarage?.fuelRatio?.garageSetting).toBe(0.8);
    const grid = at(0, { gamePhase: 0, endEt: 64, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 106, inPits: false }) });
    const onGrid = context(tracker, grid, { lapsLeft: null });
    expect(onGrid?.garage?.setInGarage).toBe(85);
    expect(onGrid?.fuelRatio?.garageSetting).toBe(0.9);
  });

  it('uses the actual weekend in practice: no race plan on practice servers, no qualifying set without qualifying', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 4, fuelPerLap: 3, newSets: 2,
      selected: { compound: 'Medium', used: false, wear: 1 } });
    const practice = at(5, { sessionCode: 1, inRealtime: false, endEt: 7200,
      player: vehicleReading({ totalLaps: 0, estimatedLapTime: 100 }) });
    const garage = () => context(tracker, practice, { lapsLeft: null })?.garage;
    expect(garage()?.raceStrategy).toBeNull();
    tracker.applyRest({ type: 'schedule', raceMinutes: null, hasQualifying: false });
    expect(garage()).toMatchObject({ sessionMinutes: 120, perLap: 4, raceStrategy: null });
    // Practice then a race: both new sets belong to the race, so changing tyres at the one stop is possible.
    tracker.applyRest({ type: 'schedule', raceMinutes: 60, hasQualifying: false });
    expect(garage()?.raceStrategy).toMatchObject({ chosen: { stops: 1, tyresStart: 'NEW MEDIUM' },
      nextBest: { tyresStop: 'NEW MEDIUM' } });
    // The same race with qualifying: its set must be kept aside, leaving no new set for a race stop.
    tracker.applyRest({ type: 'schedule', raceMinutes: 60, hasQualifying: true });
    expect(garage()?.raceStrategy).toMatchObject({ chosen: { stops: 1 }, nextBest: null });
    // Qualifying alone also has no race to plan.
    tracker.applyRest({ type: 'schedule', raceMinutes: null, hasQualifying: true });
    expect(garage()?.raceStrategy).toBeNull();
  });

  it('keeps the weekend through its sessions and waits for a new schedule after leaving a server', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 4, fuelPerLap: 3, newSets: 3, selected: null });
    tracker.applyRest({ type: 'schedule', raceMinutes: 20, hasQualifying: true });
    const practice = at(5, { sessionCode: 1, inRealtime: false, endEt: 7200,
      player: vehicleReading({ totalLaps: 0, estimatedLapTime: 100 }) });
    expect(context(tracker, practice)?.garage?.raceStrategy).not.toBeNull();
    const qualifying = { ...practice, sessionCode: 5 };
    expect(context(tracker, qualifying)?.garage?.raceStrategy).not.toBeNull();
    tracker.update(null, { lifecycle: 'menu', session: null }, { carClass: 'GT3', layoutKey: null,
      lapsLeft: null, latestLap: null, reserveSeconds: LAP / 2 });
    // Another server with the same car and layout: no plan before its schedule, or after its practice-only answer.
    expect(context(tracker, practice)?.garage?.raceStrategy).toBeNull();
    tracker.applyRest({ type: 'schedule', raceMinutes: null, hasQualifying: false });
    expect(context(tracker, practice)?.garage?.raceStrategy).toBeNull();
  });

  it('plans the race from earlier races on the layout before the event has a lap (the load too), the wear on the same compound only', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'tireManagement', vePerLap: 2.8, fuelPerLap: 2.1, newSets: 3, selected: { compound: 'Medium', used: false, wear: 1 } });
    tracker.applyRest({ type: 'schedule', raceMinutes: 15, hasQualifying: true });
    const qualifying = at(5, { sessionCode: 5, inRealtime: false, endEt: 600, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 75 }) });
    // (13 + 0.67) x 2.8 = 38.28, set as 39.
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage?.raceStrategy).toMatchObject({
      chosen: { loadStart: 39, treadAtFlag: null }, basis: { use: 'game', wear: null, races: 0 } });
    // Three races here: 3 % a lap, and 2 % of tread a lap on mediums. The soft race's wear stays out.
    tracker.setRaceHistory([pastRace(2.9, 0.019, 'Medium'), pastRace(3.1, 0.021, 'Medium'), pastRace(3, 0.05, 'Soft')]);
    const garage = context(tracker, qualifying, { lapsLeft: null })?.garage;
    // The 50 s reserve is two thirds of a 1:15 lap: (13 + 0.67) x 3 = 41.01, set as 42.
    expect(garage?.raceStrategy).toMatchObject({
      chosen: { loadStart: 42, treadAtFlag: 0.74 }, basis: { use: 'history', wear: 'history', races: 3 } });
    // The garage load and the whole dashboard use the same history, not the game's estimate.
    expect(garage).toMatchObject({ perLap: 3, perLapSource: 'history' });
    // Another layout or class: no history.
    tracker.setRaceHistory([]);
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage?.raceStrategy?.basis).toEqual({ use: 'game', wear: null, races: 0 });
  });

  it('sets VE history aside when the game estimate for the event is far from it (Fuji qualifying 2026-12-04: out of VE at the clock)', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'schedule', raceMinutes: 60, hasQualifying: true });
    // The 12-03 event's 3.0 % a lap against this event's game estimate of 4.57 % (laps ran 4.2-4.3 %).
    tracker.setRaceHistory([pastRace(3, 0.02, 'Medium')]);
    tracker.applyRest({ type: 'tireManagement', vePerLap: 4.57, fuelPerLap: 4.4, newSets: 6, selected: { compound: 'Medium', used: false, wear: 1 } });
    const qualifying = at(5, { sessionCode: 5, inRealtime: false, endEt: 570, player: vehicleReading({ totalLaps: 0, estimatedLapTime: 102.5 }) });
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage).toMatchObject({ perLap: 4.57, perLapSource: 'game' });
    // Within 15 % of the game the history stands.
    tracker.applyRest({ type: 'tireManagement', vePerLap: 3.3, fuelPerLap: 4.4, newSets: 6, selected: { compound: 'Medium', used: false, wear: 1 } });
    expect(context(tracker, qualifying, { lapsLeft: null })?.garage).toMatchObject({ perLap: 3, perLapSource: 'history' });
  });

  it('says the next forecast change of this session on the lap it lands', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyRest({ type: 'forecast', sessions: { RACE: [{ fraction: 0, rainChance: 0 }, { fraction: 0.25, rainChance: 0 }, { fraction: 0.5, rainChance: 60 }, { fraction: 1, rainChance: 60 }] } });
    expect(context(tracker, at(150))?.forecast).toEqual({ change: 'rain', chance: 60, atSeconds: 750, lap: 8 });
  });

  it('gives nothing in the menu, keeps the event through it, and forgets it when the track or car changes', () => {
    const tracker = new LiveStrategyTracker();
    drive(tracker, 0, 450);
    const inMenu = at(460);
    expect(tracker.update(inMenu, deriveLiveState(inMenu, 'driving', 'menu'), { carClass: 'GT3', layoutKey: null, lapsLeft: null, latestLap: null, reserveSeconds: LAP / 2 })).toBeNull();
    // Back from the menu with the same car on the same track: the event's measured use is kept.
    expect(context(tracker, at(10))?.resource).toMatchObject({ perLap: 3.02, lapsMeasured: 3 });
    const other = at(10, { trackName: 'Bahrain International Circuit' });
    expect(context(tracker, other)?.resource).toMatchObject({ perLap: null, lapsMeasured: 0, amount: null });
  });

  it('keeps the event across sessions of one layout, and forgets it when another layout of the same track name loads', () => {
    const tracker = new LiveStrategyTracker();
    drive(tracker, 0, 450, 'bahrain_gp');
    // The next session of the event: the layout is unresolved until the navigation read, then the same.
    const next = (layoutKey: string | null) => context(tracker, at(10, { sessionCode: 5 }), { layoutKey })?.resource;
    expect(next(null)).toMatchObject({ perLap: 3.02, lapsMeasured: 3 });
    expect(next('bahrain_gp')).toMatchObject({ perLap: 3.02, lapsMeasured: 3 });
    // Same track name and car, the other layout: nothing measured there yet.
    expect(next('bahrain_outer')).toMatchObject({ perLap: null, lapsMeasured: 0 });
  });
});


describe('live tyre crossover integration', () => {
  it('remembers the last dry compound through a wet stint, but clears it for a new event', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyCar(veCar(0.9));
    expect(context(tracker, at(0, { avgPathWetness: 0.125 }))?.crossover).toMatchObject({ action: 'wets' });
    tracker.applyCar({ ...veCar(0.9), compound: 'Wet' });
    expect(context(tracker, at(1, { avgPathWetness: 0.4 }))?.crossover).toBeNull();
    expect(context(tracker, at(2, { avgPathWetness: 0 }))?.crossover).toMatchObject({ action: 'slicks', compound: 'Medium' });
    tracker.reset();
    tracker.applyCar({ ...veCar(0.9), compound: 'Wet' });
    expect(context(tracker, at(3, { avgPathWetness: 0 }))?.crossover).toMatchObject({ action: 'slicks', compound: null });
  });
  it('keeps crossover silent in the garage and non-race sessions', () => {
    const tracker = new LiveStrategyTracker();
    tracker.applyCar(veCar(0.9));
    const reading = at(0, { avgPathWetness: 0.4 });
    const state = deriveLiveState(reading, 'driving');
    const ctx = { carClass: 'GT3', layoutKey: null, lapsLeft: null, latestLap: null, reserveSeconds: 45 };
    expect(tracker.update(reading, { ...state, lifecycle: 'garage' }, ctx)?.crossover).toBeNull();
    expect(tracker.update(reading, { ...state, session: { ...state.session!, kind: 'practice' } }, ctx)?.crossover).toBeNull();
  });
});
