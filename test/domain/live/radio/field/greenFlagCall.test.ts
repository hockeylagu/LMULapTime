import { describe, expect, it } from 'vitest';
import type { LiveCall } from '../../../../../shared/domain/live/radio/liveCalls.js';
import { classPhases, GreenFlagWatch } from '../../../../../shared/domain/live/radio/field/greenFlagCall.js';
import type { LiveFieldCar } from '../../../../../shared/types/liveField.js';
import { liveSession, liveSnapshot } from '../../../../helpers/liveSnapshot.js';

const CLASSES: Record<string, Pick<LiveFieldCar, 'vehicleClass' | 'vehicleName' | 'vehFilename'>> = {
  Hyper: { vehicleClass: 'Hyper', vehicleName: 'Porsche 963 Custom Team 2025 #397', vehFilename: '397_25_963' },
  LMP2: { vehicleClass: 'LMP2', vehicleName: 'Oreca Custom Team 2026 #397', vehFilename: '397_26_ORECA' },
  GT3: { vehicleClass: 'GT3', vehicleName: 'Lexus Custom Team 2026 #397', vehFilename: '397_26_LEXUS' },
  Innovative: { vehicleClass: 'Innovative', vehicleName: 'Chevrolet Camaro ZL1', vehFilename: 'Chevrolet_Camaro_ZL1' },
};

const car = (id: number, carClass: string, individualPhase: number, isPlayer = false): LiveFieldCar => ({
  id, isPlayer, place: id, ...CLASSES[carClass], totalLaps: 0, lapStartEt: 0, lastLapTime: 0, sector: 1, lapDist: 0, speed: 50, pathLateral: 0, trackEdge: 6,
  inPits: false, inGarage: false, control: 2, finishStatus: 0, individualPhase,
});

/** Hyper and LMP2 green, the player's GT3 at `gt3`. */
const later = (gt3: number) => [car(1, 'Hyper', 5), car(3, 'LMP2', 5), car(5, 'GT3', gt3, true)];
/** Every class at `phase`. */
const all = (phase: number) => [car(1, 'Hyper', phase), car(3, 'LMP2', phase), car(5, 'GT3', phase, true)];

const snapshot = (playerLapsCompleted = 0) =>
  liveSnapshot({ audit: { runId: 'run', status: 'recording' }, session: liveSession({ playerLapsCompleted }) });

/** The watch read five times a second from `from` to `to` seconds with each class's phase from `phaseAt`; every new call. */
function run(watch: GreenFlagWatch, from: number, to: number, phaseAt: (t: number, carClass: string) => number,
  gamePhaseAt: (t: number) => number = () => 5, laps = 0): Array<LiveCall & { t: number }> {
  const heard: Array<LiveCall & { t: number }> = [];
  for (let t = from; t <= to + 1e-9; t += 0.2) {
    const cars = [car(1, 'Hyper', phaseAt(t, 'Hyper')), car(2, 'Hyper', phaseAt(t, 'Hyper')), car(3, 'LMP2', phaseAt(t, 'LMP2')),
      car(4, 'GT3', phaseAt(t, 'GT3')), car(5, 'GT3', phaseAt(t, 'GT3'), true)];
    for (const call of watch.calls(t, gamePhaseAt(t), cars, snapshot(laps))) {
      if (!heard.some(entry => entry.key === call.key)) heard.push({ ...call, t });
    }
  }
  return heard;
}

describe('green flag call', () => {
  it('says each class before the player\'s and the player\'s own in a staggered start, then nothing', () => {
    const greens: Record<string, number> = { Hyper: 10, LMP2: 20, GT3: 30 };
    const heard = run(new GreenFlagWatch(), 0, 60, (t, carClass) => (t >= greens[carClass] ? 5 : 9));
    expect(heard.map(({ text, priority }) => [text, priority])).toEqual([
      ['Hyper green flag.', 2], ['P2 green flag.', 2], ['GT3 green flag.', 1],
    ]);
    expect(heard[0]).toMatchObject({ family: 'clock', immediate: true });
    expect(heard[2].key).toMatch(/\|green-GT3$/);
    // Each said once its class is green (the first after the 1 s that tells a staggered start).
    expect(heard.map(call => Math.round(call.t))).toEqual([11, 20, 30]);
  });

  it('says nothing for the classes after the player\'s own green', () => {
    const greens: Record<string, number> = { GT3: 10, LMP2: 20, Hyper: 30 };
    const heard = run(new GreenFlagWatch(), 0, 60, (t, carClass) => (t >= greens[carClass] ? 5 : 9));
    expect(heard.map(call => call.text)).toEqual(['GT3 green flag.']);
    // On the first reading that shows it, not a second later.
    expect(heard[0].t).toBeLessThan(10.3);
  });

  it('announces the Innovative class as I-C at its staggered start', () => {
    const watch = new GreenFlagWatch();
    const cars = [car(1, 'Innovative', 5), car(2, 'GT3', 9, true)];
    expect(watch.calls(0, 5, cars, snapshot())).toEqual([]);
    expect(watch.calls(2, 5, cars, snapshot())).toMatchObject([{ text: 'I-C green flag.', priority: 2 }]);
  });

  it('says "Green flag." once for a single start, every class green within a second', () => {
    const greens: Record<string, number> = { Hyper: 10, LMP2: 10.4, GT3: 10.8 };
    const heard = run(new GreenFlagWatch(), 0, 30, (t, carClass) => (t >= greens[carClass] ? 5 : 3));
    expect(heard).toMatchObject([{ text: 'Green flag.', priority: 1, family: 'clock' }]);
    expect(heard[0].key).toMatch(/\|green$/);
  });

  it('falls back to the session phase when the car phases never move from 0', () => {
    const heard = run(new GreenFlagWatch(), 0, 30, () => 0, t => (t >= 10 ? 5 : 3));
    expect(heard.map(call => [call.text, Math.round(call.t)])).toEqual([['Green flag.', 10]]);
  });

  it('says the green at the telemetry lap start, before the scoring shows it (Sarthe 2026-12-17)', () => {
    // One class: the scoring still read the formation when telemetry started the lap.
    const watch = new GreenFlagWatch();
    const before = [car(1, 'GT3', 3), car(2, 'GT3', 3, true)];
    const formation = { ...snapshot(), lifecycle: 'starting' as const };
    expect(watch.calls(187.8, 3, before, formation)).toEqual([]);
    watch.carGreen(before[1], 187.822);
    const green = watch.calls(187.822, 3, before, formation);
    expect(green).toMatchObject([{ text: 'Green flag.', priority: 1 }]);
    // The scoring catches up with the same call: said once.
    expect(watch.calls(187.982, 5, [car(1, 'GT3', 5), car(2, 'GT3', 5, true)], snapshot()).map(call => call.key)).toEqual([green[0].key]);
  });

  it('says the player\'s class at its telemetry green in a staggered start', () => {
    const staggered = new GreenFlagWatch();
    staggered.calls(10, 5, later(9), snapshot());
    staggered.calls(20, 5, later(9), snapshot());
    staggered.carGreen(later(9)[2], 30.03);
    expect(staggered.calls(30.03, 5, later(9), snapshot()).find(call => call.priority === 1)).toMatchObject({ text: 'GT3 green flag.' });
  });

  it('says a multiclass single start at once when every class starts its lap in the same telemetry update', () => {
    const formation = { ...snapshot(), lifecycle: 'starting' as const };
    // A formation reading first, as in the app: the session is known before any telemetry green.
    const single = new GreenFlagWatch();
    single.calls(9.8, 3, all(3), formation);
    for (const entry of all(3)) single.carGreen(entry, 10.02);
    expect(single.calls(10.02, 3, all(3), formation)).toMatchObject([{ text: 'Green flag.', priority: 1 }]);
    // Only the player's car in telemetry (another car's lap start not set): its class at once, and nothing again after.
    const playerOnly = new GreenFlagWatch();
    playerOnly.calls(9.8, 3, all(3), formation);
    playerOnly.carGreen(all(3)[2], 10.02);
    const own = playerOnly.calls(10.02, 3, all(3), formation);
    expect(own).toMatchObject([{ text: 'GT3 green flag.', priority: 1 }]);
    expect(playerOnly.calls(10.2, 5, all(5), snapshot()).filter(call => call.priority === 1).map(call => call.key)).toEqual([own[0].key]);
    // The safety car and the garage start no class.
    const ignored = new GreenFlagWatch();
    ignored.calls(9.8, 3, all(3), formation);
    ignored.carGreen({ ...all(3)[0], inGarage: true }, 10.02);
    ignored.carGreen({ ...all(3)[0], vehicleClass: 'Safety Car', vehFilename: '', vehicleName: 'Pace Car' }, 10.02);
    expect(ignored.calls(10.02, 3, all(3), formation)).toEqual([]);
  });

  it('says nothing after the first lap', () => {
    expect(run(new GreenFlagWatch(), 0, 30, (t) => (t >= 10 ? 5 : 9), () => 5, 1)).toEqual([]);
  });

  it('reads each class by its first car, keys sorted, leaving the garage and the safety car out', () => {
    const cars = [car(3, 'GT3', 9), car(1, 'Hyper', 5), car(2, 'Hyper', 9), car(4, 'GT3', 5),
      { ...car(5, 'LMP2', 0), inGarage: true }, { ...car(6, 'GT3', 5), vehicleClass: 'Safety Car', vehFilename: '', vehicleName: 'Pace Car' }];
    expect(JSON.stringify(classPhases(cars))).toBe('{"GT3":9,"Hyper":5}');
  });
});
