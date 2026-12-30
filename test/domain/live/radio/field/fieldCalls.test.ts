import { describe, expect, it } from 'vitest';
import type { LiveCall } from '../../../../../shared/domain/live/radio/liveCalls.js';
import { FieldWatch } from '../../../../../shared/domain/live/radio/field/fieldCalls.js';
import { FieldTrack, type PitLaneEnds } from '../../../../../shared/domain/live/radio/field/fieldTrack.js';
import { rejoinText } from '../../../../../shared/domain/live/radio/field/rejoinCall.js';
import { spokenCar } from '../../../../../shared/domain/live/radio/field/spokenCar.js';
import type { LiveFieldCar, LivePrivateSessions } from '../../../../../shared/types/liveField.js';
import type { LiveSnapshot } from '../../../../../shared/types/live.js';
import { liveSession, liveSnapshot, liveStrategy } from '../../../../helpers/liveSnapshot.js';

const LENGTH = 3000;
const HZ = 5;
const PORSCHE = { vehicleClass: 'Hyper', vehicleName: 'Porsche 963 Custom Team 2025 #397', vehFilename: '397_25_963' };
const GENESIS = { vehicleClass: 'Hyper', vehicleName: 'Genesis Custom Team 2026 #397', vehFilename: '397_26_GMR001' };
const ORECA = { vehicleClass: 'LMP2', vehicleName: 'Oreca Custom Team 2026 #397', vehFilename: '397_26_ORECA' };
const LEXUS = { vehicleClass: 'GT3', vehicleName: 'Lexus Custom Team 2026 #397', vehFilename: '397_26_LEXUS' };

/** A car the test drives: where it is and how fast it goes from here; `stop` parks it. */
interface Driven { car: LiveFieldCar; speed: (car: LiveFieldCar) => number }

const car = (id: number, lapDist: number, patch: Partial<LiveFieldCar> = {}): LiveFieldCar => ({
  id, isPlayer: false, place: id, ...LEXUS, totalLaps: 3, lapStartEt: 0, lastLapTime: 0, sector: 1, lapDist, speed: 50, pathLateral: -1, trackEdge: -6,
  inPits: false, inGarage: false, control: 2, finishStatus: 0, individualPhase: 5, ...patch,
});

/** A race on a 3 km lap: the cars move at their speed, the watch reads them five times a second. */
function race(cars: Driven[], snapshot: LiveSnapshot = liveSnapshot({ audit: { runId: 'run', status: 'recording' } }),
  privateSessions: LivePrivateSessions | null = null) {
  const watch = new FieldWatch();
  let t = 0;
  let flags: [number, number, number] = [11, 11, 11];
  let pitLane: PitLaneEnds | null = null;
  let playerFlag = 0;
  const heard: LiveCall[] = [];
  const step = (seconds: number) => {
    for (let index = 0; index < Math.round(seconds * HZ); index += 1) {
      t += 1 / HZ;
      for (const driven of cars) {
        const speed = driven.speed(driven.car);
        let lapDist = driven.car.lapDist + speed / HZ;
        let totalLaps = driven.car.totalLaps;
        if (lapDist >= LENGTH) { lapDist -= LENGTH; totalLaps += 1; }
        const sector = lapDist < 1000 ? 1 : lapDist < 2000 ? 2 : 0;
        driven.car = { ...driven.car, lapDist, totalLaps, speed, sector };
      }
      const calls = watch.observe(t, LENGTH, 5, { sectorFlags: flags, maxLaps: 2147483647, cars: cars.map(driven => driven.car) }, {
        snapshot, pitLaneSeconds: 30, privateSessions, pitLane, playerFlag, turnAt: lapDist => (lapDist > 1400 && lapDist < 1600 ? { name: 'Turn 6' } : null),
      });
      for (const call of calls) if (!heard.some(entry => entry.key === call.key)) heard.push(call);
    }
  };
  return { step, heard, texts: () => heard.map(call => call.text), misses: () => watch.takeTrafficMisses(),
    setFlags: (next: [number, number, number]) => { flags = next; },
    setPitLane: (next: PitLaneEnds) => { pitLane = next; }, setFlag: (next: number) => { playerFlag = next; } };
}

const steady = (speed: number) => () => speed;

// Spa race 2026-11-26: "Turn 19. Car off right." 28 m past the fork, on the pit road; the Bus Stop is just before it.
const heardAt = (others: (entryM: number) => Driven[]) => {
  const player: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
  const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }))];
  const radio = race(cars);
  radio.setPitLane({ entry: 2800 / LENGTH, exit: 200 / LENGTH, side: 'right' });
  radio.step(100);
  // 9-13 s ahead of the player.
  player.car = { ...player.car, lapDist: 2250 };
  cars.push(...others(2800));
  radio.step(4);
  return radio.texts();
};

// A pace through the lap: speeds at lap distances, straight lines between.
const shape = (points: Array<[number, number]>) => (target: LiveFieldCar) => {
  const next = points.findIndex(([at]) => at > target.lapDist);
  const [fromM, fromMs] = points[next - 1];
  const [toM, toMs] = points[next];
  return fromMs + ((toMs - fromMs) * (target.lapDist - fromM)) / (toM - fromM);
};

// A GT3 driver: flat out on the first half of the lap, 25 m/s through the second.
const pace = (target: LiveFieldCar) => (target.lapDist < 1500 ? 50 : 25);

// A car parked in Turn 6 and called from 10 s away; it drives off when the player is `secondsAway` from it.
const heardAfterMovingOff = (secondsAway: number) => {
  let stopped = false;
  const player: Driven = { car: car(1, 100, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
  const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
  const victim: Driven = { car: car(30, 400, { pathLateral: -2 }), speed: () => (stopped ? 0 : 50) };
  const radio = race([player, ...others, victim]);
  radio.step(130);
  stopped = true;
  victim.car = { ...victim.car, lapDist: 1500 };
  player.car = { ...player.car, lapDist: 1500 - 50 * 12 };
  radio.step(3);
  expect(radio.texts()).toEqual(['Turn 6. Car stopped, left. In your path.']);
  player.car = { ...player.car, lapDist: 1500 - 50 * secondsAway };
  stopped = false;
  radio.step(2);
  return radio.texts();
};

/** The player second behind a leader lapping in 100 s, `laps` done. */
const leaderOnLap = (laps: number) => [car(1, 0, { place: 2, isPlayer: true }), car(2, 10, { place: 1, totalLaps: laps, lapStartEt: laps * 100, lastLapTime: 100 })];

/** The calls of a session whose game phase steps through `phases` with the player as `patch` puts it. */
const pitOpen = (kind: 'practice' | 'qualifying' | 'race', patch: Partial<LiveFieldCar>, phases = [0, 5]) => {
  const watch = new FieldWatch();
  const base = liveSnapshot({ audit: { runId: 'run', status: 'recording' } });
  const context = { snapshot: { ...base, session: { ...base.session!, kind } }, pitLaneSeconds: null, turnAt: () => null };
  return phases.flatMap((phase, index) => watch.observe(index, LENGTH, phase, playerField(patch), context));
};
const playerField = (patch: Partial<LiveFieldCar>) =>
  ({ sectorFlags: [11, 11, 11] as [number, number, number], maxLaps: 2147483647, cars: [car(1, 0, { isPlayer: true, ...patch })] });

/** Each call once, as the scheduler says them. */
const once = (calls: LiveCall[]) => [...new Map(calls.map(call => [call.key, call.text])).values()];

describe('field calls', () => {
  it('calls the field in a public qualifying only, and in practice unless it is private', () => {
    const base = liveSnapshot({ audit: { runId: 'run', status: 'recording' } });
    const heard = (kind: 'qualifying' | 'practice', sessions: LivePrivateSessions | null) => {
      const player: Driven = { car: car(1, 300, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
      const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
      const stopped: Driven = { car: car(30, 800, { pathLateral: -2 }), speed: steady(0) };
      const radio = race([player, ...others, stopped], { ...base, session: { ...base.session!, kind, sessionCode: kind === 'qualifying' ? 5 : 1 } }, sessions);
      radio.setFlags([11, 1, 11]);
      radio.step(140);
      return radio.texts().length;
    };
    // Private qualifying (Sebring 2026-11-22): every car in the scoring data, none on the player's track.
    expect(heard('qualifying', { qualifying: true, practice: false })).toBe(0);
    // Not read yet: counted as private.
    expect(heard('qualifying', null)).toBe(0);
    expect(heard('qualifying', { qualifying: false, practice: false })).toBeGreaterThan(0);
    expect(heard('practice', null)).toBeGreaterThan(0);
    expect(heard('practice', { qualifying: true, practice: true })).toBe(0);
  });

  it('calls a slow car only within 8 s, where a stopped car is called from 15 s', () => {
    let slow = false;
    const player: Driven = { car: car(1, 100, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victim: Driven = { car: car(30, 400, { pathLateral: -2 }), speed: () => (slow ? 10 : 50) };
    const radio = race([player, ...others, victim]);
    radio.step(130);
    // 600 m ahead (12 s at the player's pace), closing at 40 m/s.
    slow = true;
    victim.car = { ...victim.car, lapDist: 700 };
    player.car = { ...player.car, lapDist: 100 };
    radio.step(4);
    expect(radio.texts()).toEqual([]);
    radio.step(3);
    expect(radio.texts()).toEqual([expect.stringMatching(/Slow car, /)]);
  });

  it('starts a call with a capital where no turn is named and no yellow is out', () => {
    let stopped = false;
    const player: Driven = { car: car(1, 100, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victim: Driven = { car: car(30, 400, { pathLateral: -2 }), speed: () => (stopped ? 0 : 50) };
    const radio = race([player, ...others, victim]);
    radio.step(130);
    stopped = true;
    victim.car = { ...victim.car, lapDist: 800 };
    player.car = { ...player.car, lapDist: 300 };
    radio.step(3);
    stopped = false;
    radio.step(2);
    expect(radio.texts()).toEqual(['Sector 1. Car stopped, left. In your path.', 'Sector 1 clear.']);
  });

  it('names a car stopped on the player\'s line within 15 s, once, then the turn clearing', () => {
    let stopped = false;
    const player: Driven = { car: car(1, 100, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victim: Driven = { car: car(30, 400, { pathLateral: -2 }), speed: () => (stopped ? 0 : 50) };
    const radio = race([player, ...others, victim]);
    radio.step(130);
    expect(radio.texts()).toEqual([]);
    // Parked in Turn 6, ahead of the player.
    stopped = true;
    victim.car = { ...victim.car, lapDist: 1500 };
    player.car = { ...player.car, lapDist: 1000 };
    radio.step(1);
    expect(radio.texts()).toEqual([]);
    radio.step(2);
    expect(radio.heard).toMatchObject([{ text: 'Turn 6. Car stopped, left. In your path.', priority: 1, family: 'incident' }]);
    // The car drives off before the player gets there.
    stopped = false;
    radio.step(2);
    expect(radio.texts()).toEqual(['Turn 6. Car stopped, left. In your path.', 'Turn 6 clear.']);
  });

  it('says the turn clear only while the spot is still ahead of the player', () => {
    // Driver 2026-12-01: the clear is for the spot ahead; none once the player is about to pass it.
    expect(heardAfterMovingOff(1.5)).toEqual(['Turn 6. Car stopped, left. In your path.']);
    expect(heardAfterMovingOff(8)).toEqual(['Turn 6. Car stopped, left. In your path.', 'Turn 6 clear.']);
  });

  it('keeps a car on the track edge, flickering off and back, one call and one clear (Daytona race 2026-12-10)', () => {
    // Turn 12: "Slow car, left.", "clear." as it slid off, the same car back on 0.2 s later called again, two clears.
    let stopped = false;
    const player: Driven = { car: car(1, 100, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victim: Driven = { car: car(30, 400, { pathLateral: -2 }), speed: () => (stopped ? 0 : 50) };
    const radio = race([player, ...others, victim]);
    radio.step(130);
    stopped = true;
    victim.car = { ...victim.car, lapDist: 1500, pathLateral: -5.8 };
    player.car = { ...player.car, lapDist: 800 };
    radio.step(3);
    for (const lateral of [-9.5, -5.8, -9.5, -5.8]) {
      victim.car = { ...victim.car, pathLateral: lateral };
      radio.step(0.4);
    }
    stopped = false;
    victim.car = { ...victim.car, pathLateral: -2 };
    radio.step(2);
    expect(radio.texts()).toEqual(['Turn 6. Car stopped, left.', 'Turn 6 clear.']);
  });

  it('says cars stopped together as one call', () => {
    let stopped = false;
    const player: Driven = { car: car(1, 100, { isPlayer: true, pathLateral: -1.5 }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victims = [30, 31].map((id): Driven => ({ car: car(id, 400, { pathLateral: -2 }), speed: () => (stopped ? 0 : 50) }));
    const radio = race([player, ...others, ...victims]);
    radio.step(130);
    stopped = true;
    victims.forEach((victim, index) => { victim.car = { ...victim.car, lapDist: 1530 - index * 30 }; });
    player.car = { ...player.car, lapDist: 1000 };
    radio.step(3);
    expect(radio.texts()).toEqual(['Turn 6. Two cars stopped, left. In your path.']);
  });

  it('says cars off track as a P2, and the cars rejoining slowly close ahead as one P1', () => {
    let state: 'racing' | 'off' | 'back' = 'racing';
    const player: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victims = [30, 31].map((id): Driven => ({ car: car(id, 700), speed: () => ({ racing: 50, off: 0, back: 10 })[state] }));
    const radio = race([player, ...others, ...victims]);
    radio.step(130);
    player.car = { ...player.car, lapDist: 1000 };
    victims.forEach((victim, index) => { victim.car = { ...victim.car, lapDist: 1450 + index * 30, pathLateral: 10, trackEdge: 6 }; });
    state = 'off';
    radio.step(3);
    expect(radio.heard).toMatchObject([{ text: 'Turn 6. Two cars off right.', priority: 2, family: 'incident' }]);
    state = 'back';
    for (const victim of victims) victim.car = { ...victim.car, pathLateral: 3 };
    radio.step(0.4);
    // The same cars coming back are not said again (Le Mans 2026-11-24: one car off, then on track, then rejoining).
    expect(radio.texts().filter(text => text.includes('Turn 6'))).toEqual(['Turn 6. Two cars off right.']);
  });

  it('says cars rejoining slowly close ahead as one P1 when they went off unsaid', () => {
    let state: 'racing' | 'off' | 'back' = 'racing';
    const player: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const victims = [30, 31].map((id): Driven => ({ car: car(id, 700), speed: () => ({ racing: 50, off: 0, back: 10 })[state] }));
    const radio = race([player, ...others, ...victims]);
    radio.step(130);
    // Off 27 s ahead: too far to say.
    player.car = { ...player.car, lapDist: 100 };
    victims.forEach((victim, index) => { victim.car = { ...victim.car, lapDist: 1450 + index * 30, pathLateral: 10, trackEdge: 6 }; });
    state = 'off';
    radio.step(3);
    expect(radio.texts()).toEqual([]);
    player.car = { ...player.car, lapDist: 1200 };
    state = 'back';
    for (const victim of victims) victim.car = { ...victim.car, pathLateral: 3 };
    radio.step(0.4);
    expect(radio.heard.filter(call => call.text.includes('rejoining'))).toMatchObject([{ text: 'Turn 6. Car rejoining, careful.', priority: 1 }]);
  });

  it('waits longer on a car that froze and jumped on before, and leaves a car far ahead for later', () => {
    let frozen = false;
    const player: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const lagging: Driven = { car: car(30, 500), speed: () => (frozen ? 0 : 50) };
    const radio = race([player, ...others, lagging]);
    radio.step(130);
    player.car = { ...player.car, lapDist: 100 };
    lagging.car = { ...lagging.car, lapDist: 400 };
    frozen = true;
    radio.step(3);
    const stopped = () => radio.texts().filter(text => text.includes('stopped'));
    expect(stopped()).toHaveLength(1);
    // It reappears 150 m on: a freeze, so its next stall waits 4.5 s.
    frozen = false;
    lagging.car = { ...lagging.car, lapDist: lagging.car.lapDist + 150 };
    radio.step(1);
    player.car = { ...player.car, lapDist: 100 };
    frozen = true;
    radio.step(3);
    expect(stopped()).toHaveLength(1);
  });

  it('calls the game\'s sector yellow when no car explains it, then green once it holds', () => {
    const player: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const radio = race([player, ...others]);
    radio.step(130);
    player.car = { ...player.car, lapDist: 600 };
    radio.setFlags([11, 1, 11]);
    radio.step(1);
    expect(radio.texts()).toEqual([]);
    radio.step(1.4);
    expect(radio.texts()).toEqual(['Yellow, sector 2.']);
    radio.setFlags([11, 11, 11]);
    radio.step(11);
    expect(radio.texts()).toEqual(['Yellow, sector 2.', 'Green, sector 2.']);
  });

  it('says no green for a sector already driven through, nor for a yellow never said', () => {
    // Spa race 2026-11-26: "Green, sector 3." with the player in sector 1, and for a yellow never heard.
    const player: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
    const others = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: steady(50) }));
    const radio = race([player, ...others]);
    radio.step(130);
    player.car = { ...player.car, lapDist: 600 };
    radio.setFlags([11, 1, 11]);
    radio.step(2.4);
    expect(radio.texts()).toEqual(['Yellow, sector 2.']);
    // Through sector 2 and into sector 3 before the flag turns green.
    radio.step(28);
    radio.setFlags([11, 11, 11]);
    radio.step(11);
    expect(radio.texts()).toEqual(['Yellow, sector 2.']);
    // A car stopped too close to say in time under a yellow: neither the car nor its green is said.
    let stopped = false;
    const driver: Driven = { car: car(1, 100, { isPlayer: true }), speed: steady(50) };
    const victim: Driven = { car: car(30, 200), speed: () => (stopped ? 0 : 50) };
    const late = race([driver, ...others, victim]);
    late.step(130);
    driver.car = { ...driver.car, lapDist: 1000 };
    victim.car = { ...victim.car, lapDist: 1100 };
    stopped = true;
    late.setFlags([11, 1, 11]);
    late.step(3);
    expect(late.texts()).toEqual([]);
    late.setFlags([11, 11, 11]);
    late.step(11);
    expect(late.texts().filter(text => text.startsWith('Green'))).toEqual([]);
  });

  it("leaves cars on the pit road alone, from the track package's lane, and still calls the track by it", () => {
    // Off on the pit side, stopped 100 m past the fork: pit traffic.
    expect(heardAt(entry => [{ car: car(31, entry + 100, { pathLateral: 10, trackEdge: 6 }), speed: steady(0) }])).toEqual([]);
    // Stopped on the track 100 m before the fork, or off the other side past it: incidents.
    expect(heardAt(entry => [{ car: car(31, entry - 100), speed: steady(0) }])).toHaveLength(1);
    expect(heardAt(entry => [{ car: car(31, entry + 100, { pathLateral: -10, trackEdge: -6 }), speed: steady(0) }])).toHaveLength(1);
  });

  it('says a faster car catching into a corner, and a group of them as one call', () => {
    const player: Driven = { car: car(1, 0, { isPlayer: true }), speed: pace };
    const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: pace }))];
    const radio = race(cars);
    radio.step(130);
    const until = (from: number) => { while (!(player.car.lapDist >= from && player.car.lapDist < from + 20)) radio.step(0.2); };
    // 150 m behind, 25 m/s faster: six seconds out is too soon to say.
    until(1260);
    cars.push({ car: car(40, player.car.lapDist - 150, PORSCHE), speed: steady(75) });
    radio.step(0.4);
    expect(radio.heard).toEqual([]);
    // Three seconds out, the pass lands in the slow half: the car alone.
    radio.step(2.6);
    expect(radio.heard).toMatchObject([{ text: 'Hyper Porsche behind.', priority: 2, family: 'traffic', immediate: true }]);
    // Next lap, two of them together are one call, and a third joining the train says nothing new.
    cars.pop();
    radio.step(20);
    until(1400);
    cars.push({ car: car(41, player.car.lapDist - 70, PORSCHE), speed: steady(75) }, { car: car(42, player.car.lapDist - 85, GENESIS), speed: steady(80) });
    radio.step(0.4);
    expect(radio.texts().at(-1)).toBe('Two Hypers behind.');
    const heard = radio.heard.length;
    cars.push({ car: car(43, player.car.lapDist - 90, PORSCHE), speed: steady(80) });
    radio.step(3);
    expect(radio.heard).toHaveLength(heard);
    expect(spokenCar(car(40, 0, PORSCHE), 'GT3')).toBe('Hyper Porsche');
  });

  it('says a faster car about 3 s before its pass, not where it catches the player before a braking zone (Watkins Glen race 2026-12-08)', () => {
    // A straight, corner A from 1500 m, a short straight, the long corner B from 1900 m, a straight; braking and
    // accelerating over a few tens of metres. The P2s go as fast as the GT3s through A and quicker through B.
    const gt3 = shape([[0, 50], [1450, 50], [1500, 25], [1700, 25], [1740, 50], [1860, 50], [1900, 25], [2300, 25], [2340, 50], [LENGTH + 1, 50]]);
    const p2 = shape([[0, 70], [1430, 70], [1500, 25], [1700, 25], [1740, 52], [1860, 52], [1900, 35], [2300, 35], [2350, 70], [LENGTH + 1, 70]]);
    const player: Driven = { car: car(1, 0, { isPlayer: true }), speed: gt3 };
    const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: gt3 })),
      ...Array.from({ length: 8 }, (_, index): Driven => ({ car: car(30 + index, index * 375 + 150, ORECA), speed: p2 }))];
    const radio = race(cars);
    // The P2s' laps make their class's profile; then they leave.
    radio.step(130);
    cars.splice(-8);
    radio.step(10);
    const until = (from: number) => { while (!(player.car.lapDist >= from && player.car.lapDist < from + 20)) radio.step(0.2); };
    const passed = (chaser: Driven, from: number) => {
      const heard = radio.heard.length;
      let t = 0;
      let calledAt: number | null = null;
      while (chaser.car.lapDist < player.car.lapDist && t < 30) {
        radio.step(0.2);
        t += 0.2;
        if (calledAt === null && radio.heard.length > heard) calledAt = t;
        if (t < from) expect(radio.heard).toHaveLength(heard);
      }
      return { texts: radio.texts().slice(heard), secondsBefore: calledAt === null ? null : t - calledAt, at: player.car.lapDist };
    };
    // 100 m back and 20 m/s faster 100 m before corner A: at constant speeds it passes in 3 s once 60 m back, in corner A. It follows
    // through A instead and goes by early in corner B, 18 s later: said about 3 s before that, nothing for 8 s.
    until(1400);
    const caught: Driven = { car: car(50, player.car.lapDist - 100, ORECA), speed: p2 };
    cars.push(caught);
    const late = passed(caught, 8);
    expect(late.texts).toEqual(['P2 behind.']);
    expect(late.at).toBeGreaterThan(1900);
    expect(late.at).toBeLessThan(2300);
    expect(late.secondsBefore).toBeGreaterThanOrEqual(2);
    expect(late.secondsBefore).toBeLessThanOrEqual(4);
    cars.pop();
    // Next lap, a P2 catching inside corner B passes there: still said, before the pass.
    radio.step(20);
    until(1960);
    const inCorner: Driven = { car: car(51, player.car.lapDist - 40, ORECA), speed: p2 };
    cars.push(inCorner);
    const said = passed(inCorner, 0);
    expect(said.texts).toEqual(['P2 behind.']);
    expect(said.at).toBeLessThan(2300);
    expect(said.secondsBefore).toBeGreaterThanOrEqual(2);
  });

  it('says the car lapping the player when the game raises the blue flag, never "Blue flag." (driver, 2026-12-08)', () => {
    const player: Driven = { car: car(1, 1000, { isPlayer: true }), speed: steady(50) };
    // The same-class leader a lap up, 100 m behind on the track: no traffic call covers it.
    const leader: Driven = { car: car(2, 900, { totalLaps: 4 }), speed: steady(52) };
    // A car behind on the same lap is not lapping the player.
    const radio = race([player, leader, { car: car(3, 950), speed: steady(50) }]);
    radio.step(5);
    expect(radio.heard).toEqual([]);
    radio.setFlag(6);
    radio.step(1);
    expect(radio.heard).toMatchObject([{ text: 'Lexus behind.', priority: 2, family: 'traffic', immediate: true }]);
    expect(radio.heard[0].key).toMatch(/\|traffic-behind-2-lap3$/);
    // A flickering flag for the same car: nothing new.
    radio.setFlag(0);
    radio.step(5);
    radio.setFlag(6);
    radio.step(1);
    expect(radio.texts()).toEqual(['Lexus behind.']);
    // With no car lapping the player in reach: nothing.
    radio.setFlag(0);
    radio.step(1);
    leader.car = { ...leader.car, totalLaps: 3 };
    radio.setFlag(6);
    radio.step(1);
    expect(radio.texts()).toEqual(['Lexus behind.']);
  });

  it('says nothing on the blue flag for a car a call behind already named', () => {
    const player: Driven = { car: car(1, 0, { isPlayer: true }), speed: pace };
    const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: pace }))];
    const radio = race(cars);
    radio.step(130);
    while (!(player.car.lapDist >= 1260 && player.car.lapDist < 1280)) radio.step(0.2);
    // A lap up, and the nearest car behind that is.
    for (const driven of cars) if (!driven.car.isPlayer) driven.car = { ...driven.car, totalLaps: player.car.totalLaps };
    cars.push({ car: car(40, player.car.lapDist - 150, { ...PORSCHE, totalLaps: player.car.totalLaps + 1 }), speed: steady(75) });
    radio.step(3);
    expect(radio.texts()).toEqual(['Hyper Porsche behind.']);
    radio.setFlag(6);
    radio.step(1);
    expect(radio.texts()).toEqual(['Hyper Porsche behind.']);
  });

  it('names qualifying as it loads and practice once it has, then says the pit lane open (driver, 2026-12-30)', () => {
    expect(once(pitOpen('practice', { inGarage: true, inPits: true }, [0]))).toEqual([]);
    expect(pitOpen('qualifying', { inPits: true }, [0])).toMatchObject([{ text: 'Qualifying.', priority: 1 }]);
    expect(once(pitOpen('practice', { inPits: true }))).toEqual(['Practice. Pit lane open.']);
    expect(once(pitOpen('qualifying', { inPits: true }))).toEqual(['Qualifying.', 'Pit lane open.']);
    // Joined after the green: both at once. Over already, on track, or a race, whose countdown and green say it: nothing.
    expect(once(pitOpen('practice', { inPits: true }, [5, 5]))).toEqual(['Practice. Pit lane open.']);
    expect(pitOpen('qualifying', { inPits: true }, [8])).toEqual([]);
    expect(pitOpen('practice', {})).toEqual([]);
    expect(pitOpen('race', { inPits: true })).toEqual([]);
  });

  it('names practice before its green only once the clock shows the garage loaded, else with the open lane', () => {
    const base = liveSnapshot();
    const context = { snapshot: { ...base, session: { ...base.session!, kind: 'practice' as const } }, pitLaneSeconds: null, turnAt: () => null };
    const heard = (readings: ReadonlyArray<readonly [number, number]>) => {
      const watch = new FieldWatch();
      return once(readings.flatMap(([t, phase]) => watch.observe(t, LENGTH, phase, playerField({ inPits: true }), context)));
    };
    // Loaded with the lane still closed: the name, then the lane.
    expect(heard([[0.2, 0], [15, 0]])).toEqual([]);
    expect(heard([[0.2, 0], [15, 0], [20, 0], [30, 5]])).toEqual(['Practice.', 'Pit lane open.']);
    // Road Atlanta 2026-12-30: 0.2 s, then the server's clock at 78 s with the lane open.
    expect(heard([[0.2, 0], [78, 5]])).toEqual(['Practice. Pit lane open.']);
  });

  it('does not name the session again on a return to the pits', () => {
    const watch = new FieldWatch();
    const base = liveSnapshot();
    const context = { snapshot: { ...base, session: { ...base.session!, kind: 'practice' as const } }, pitLaneSeconds: null, turnAt: () => null };
    const heard = [{ inPits: true }, {}, { inPits: true }].map((patch, index) => watch.observe(index, LENGTH, 5, playerField(patch), context).length);
    expect(heard).toEqual([1, 0, 0]);
  });

  it('says the pit lane open on the garage monitor, keyed by the session so getting in does not repeat it (driver, 2026-12-15)', () => {
    const watch = new FieldWatch();
    const base = liveSnapshot();
    const garage = { ...base, lifecycle: 'garage' as const, audit: null, session: { ...base.session!, kind: 'practice' as const, inRealtime: false } };
    const observe = (t: number, phase: number, snapshot: LiveSnapshot, patch: Partial<LiveFieldCar>) =>
      watch.observe(t, LENGTH, phase, playerField(patch), { snapshot, pitLaneSeconds: null, turnAt: () => null });
    expect(observe(0, 0, garage, { inGarage: true })).toEqual([]);
    const heard = observe(1, 5, garage, { inGarage: true });
    expect(heard).toMatchObject([{ text: 'Practice. Pit lane open.', priority: 1 }]);
    const inCar = { ...garage, lifecycle: 'driving' as const, audit: { runId: 'run', status: 'recording' as const }, session: { ...garage.session, inRealtime: true } };
    expect(observe(2, 5, inCar, { inPits: true }).map(call => call.key)).toEqual(heard.map(call => call.key));
  });

  it('says "Another" for a second car of the same make just after the first (Spa race 2026-11-30)', () => {
    // Two Genesis lapped the player 0.8 s apart, too far apart for one call: "Hyper Genesis behind." twice sounded like a repeat.
    const player: Driven = { car: car(1, 0, { isPlayer: true }), speed: pace };
    const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: pace }))];
    const radio = race(cars);
    radio.step(130);
    while (!(player.car.lapDist >= 1260 && player.car.lapDist < 1280)) radio.step(0.2);
    cars.push({ car: car(40, player.car.lapDist - 150, GENESIS), speed: steady(75) });
    radio.step(3);
    // The second comes within three seconds of its pass as the first goes by, within six seconds of its call.
    radio.step(3);
    cars.push({ car: car(41, player.car.lapDist - 150, GENESIS), speed: steady(75) });
    radio.step(5);
    expect(radio.texts().filter(text => text.includes('behind'))).toEqual(['Hyper Genesis behind.', 'Another Hyper Genesis behind.']);
    // A car of another make is said by its name.
    cars.push({ car: car(42, player.car.lapDist - 100, PORSCHE), speed: steady(80) });
    radio.step(3);
    expect(radio.texts().at(-1)).toBe('Hyper Porsche behind.');
  });

  it('keeps a faster car that went by unsaid in a corner, frozen on its connection, and none on a straight (Spa race 2026-11-30)', () => {
    const player: Driven = { car: car(1, 0, { isPlayer: true }), speed: pace };
    const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: pace }))];
    const radio = race(cars);
    radio.step(130);
    const until = (from: number) => { while (!(player.car.lapDist >= from && player.car.lapDist < from + 20)) radio.step(0.2); };
    // On the flat-out half a pass is no corner: said by nobody, and no miss.
    until(100);
    cars.push({ car: car(40, player.car.lapDist - 100, PORSCHE), speed: steady(75) });
    radio.step(6);
    expect(radio.heard.filter(call => call.family === 'traffic')).toEqual([]);
    expect(radio.misses()).toEqual([]);
    cars.pop();
    // In the slow half a car frozen 40 m behind, then jumping past: never closing in the rule's eyes, kept as missed.
    until(1700);
    let frozen = true;
    const lagging: Driven = { car: car(41, player.car.lapDist - 40, PORSCHE), speed: () => (frozen ? 25 : 75) };
    cars.push(lagging);
    radio.step(2);
    frozen = false;
    lagging.car = { ...lagging.car, lapDist: player.car.lapDist + 30 };
    radio.step(0.4);
    expect(radio.heard.filter(call => call.family === 'traffic')).toEqual([]);
    const [miss, ...more] = radio.misses();
    expect(more).toEqual([]);
    expect(miss.text).toBe('Hyper Porsche behind.');
    expect(miss.detail.startsWith('Top 180 km/h, corner below 135 km/h. ')).toBe(true);
    expect(miss.detail).toContain('40 m behind, closing 0.0 m/s, you 90 km/h, no pass point');
    cars.pop();
    // A car said in the slow half leaves nothing.
    radio.step(20);
    until(1260);
    cars.push({ car: car(42, player.car.lapDist - 150, PORSCHE), speed: steady(75) });
    radio.step(8);
    expect(radio.texts().at(-1)).toBe('Hyper Porsche behind.');
    expect(radio.misses()).toEqual([]);
  });

  it('says nothing behind while the player crawls, as the faster cars lap them', () => {
    // Sebring race 2026-11-25: a puncture on the way to the pits, and 20 calls in 23 s as the P2s came by.
    let crawl = false;
    const player: Driven = { car: car(1, 0, { isPlayer: true }), speed: target => (crawl ? 10 : pace(target)) };
    const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300), speed: pace }))];
    const radio = race(cars);
    radio.step(130);
    crawl = true;
    while (!(player.car.lapDist >= 1600 && player.car.lapDist < 1620)) radio.step(0.2);
    cars.push({ car: car(40, player.car.lapDist - 60, PORSCHE), speed: steady(40) }, { car: car(41, player.car.lapDist - 80, GENESIS), speed: steady(45) });
    radio.step(3);
    expect(radio.heard.filter(call => call.family === 'traffic')).toEqual([]);
    expect(spokenCar(car(40, 0, PORSCHE), 'Hyper')).toBe('Porsche');
  });

  it('says a slower car caught in a corner, but no GT3 from a Hypercar (Le Mans race 2026-12-29, driver)', () => {
    const cornerPace = shape([[0, 80], [1400, 80], [1500, 30], [1700, 30], [1900, 80], [LENGTH, 80]]);
    const caught = (own: Partial<LiveFieldCar>, slower: Partial<LiveFieldCar>) => {
      const player: Driven = { car: car(1, 0, { isPlayer: true, ...own }), speed: cornerPace };
      const cars = [player, ...Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, index * 300, own), speed: cornerPace }))];
      const radio = race(cars);
      radio.step(130);
      while (!(player.car.lapDist >= 1300 && player.car.lapDist < 1320)) radio.step(0.2);
      cars.push({ car: car(40, player.car.lapDist + 90, slower), speed: target => cornerPace(target) * 0.6 });
      radio.step(4);
      return radio.texts().filter(text => text.includes('ahead'));
    };
    expect(caught(ORECA, LEXUS)).toEqual([expect.stringMatching(/^GT3 Lexus ahead\. \d seconds?\.$/)]);
    expect(caught(PORSCHE, ORECA)).toEqual([expect.stringMatching(/^P2 ahead\. \d seconds?\.$/)]);
    expect(caught(PORSCHE, LEXUS)).toEqual([]);
  });

  it('says a car of a one-make class by its class alone, and a Hyper with its make', () => {
    expect(spokenCar(car(40, 0, ORECA), 'GT3')).toBe('P2');
    expect(spokenCar(car(40, 0, ORECA), 'LMP2')).toBe('P2');
    expect(spokenCar(car(40, 0, PORSCHE), 'LMP2')).toBe('Hyper Porsche');
    expect(spokenCar(car(40, 0, PORSCHE), 'Hyper')).toBe('Porsche');
  });

  it('says where the player rejoins: the class place and the cars around the exit', () => {
    const track = new FieldTrack();
    const player = car(1, 0, { isPlayer: true, place: 5, totalLaps: 0, ...GENESIS });
    let t = 0;
    // Two laps of 100 s give the player's lap time.
    for (let lap = 0; lap < 3; lap += 1) {
      for (let index = 0; index < 100 * HZ; index += 1) {
        t += 1 / HZ;
        track.observe(t, LENGTH, [{ ...player, totalLaps: lap, lapDist: (index / (100 * HZ)) * LENGTH }]);
      }
    }
    const at = (seconds: number, patch: Partial<LiveFieldCar>) => car(0, 0, { ...patch, totalLaps: 2, lapDist: LENGTH - (seconds / 100) * LENGTH });
    track.observe(t + 0.2, LENGTH, [
      { ...player, totalLaps: 3, lapDist: 0 },
      at(10, { id: 2, place: 6, ...PORSCHE }),
      at(20, { id: 3, place: 7, ...PORSCHE }),
      at(28, { id: 8, place: 22, ...LEXUS }),
      at(29, { id: 4, place: 8, ...GENESIS }),
      at(31, { id: 5, place: 20, ...LEXUS }),
      at(32, { id: 6, place: 21, ...LEXUS }),
      at(15, { id: 7, place: 9, ...PORSCHE, inPits: true }),
    ]);
    // The Porsches at 10 and 20 s and the Genesis at 29 s pass during the stop; the car in the pits does not count.
    expect(rejoinText(track, 30)).toBe('Rejoin P4. Behind the Genesis. Ahead of two GT3s.');
    expect(rejoinText(new FieldTrack(), 30)).toBeNull();
  });

  it('stays silent off a green track, in the pits, and keeps traffic quiet on the race\'s first lap', () => {
    const watch = new FieldWatch();
    const context = { snapshot: liveSnapshot({ strategy: liveStrategy() }), pitLaneSeconds: null, turnAt: () => null };
    const field = { sectorFlags: [11, 11, 11] as [number, number, number], maxLaps: 2147483647, cars: [car(1, 0, { isPlayer: true })] };
    expect(watch.observe(1, LENGTH, 3, field, context)).toEqual([]);
    expect(watch.observe(1.2, LENGTH, 5, field, { ...context, snapshot: null })).toEqual([]);
    expect(watch.observe(1.4, LENGTH, 5, { ...field, cars: [car(1, 0, { isPlayer: true, inPits: true })] }, context)).toEqual([]);
  });

  it("says the leader's last lap under a full course yellow too", () => {
    const watch = new FieldWatch();
    const context = { snapshot: liveSnapshot({ audit: { runId: 'run', status: 'recording' } }), pitLaneSeconds: null, turnAt: () => null };
    // The clock ends at 1200 s (`liveSession`): the leader's crossing at 1100 s starts its last lap.
    expect(watch.observe(1050, LENGTH, 6, { sectorFlags: [11, 11, 11], maxLaps: 2147483647, cars: leaderOnLap(10) }, context)).toEqual([]);
    expect(watch.observe(1101, LENGTH, 6, { sectorFlags: [11, 11, 11], maxLaps: 2147483647, cars: leaderOnLap(11) }, context))
      .toMatchObject([{ text: 'Leader on the last lap.', priority: 3, family: 'clock' }]);
  });

  it('says the green at the cars\' telemetry lap start, before the scoring reading shows it (Sarthe 2026-12-17)', () => {
    const watch = new FieldWatch();
    // The formation lap: lifecycle `starting` until the scoring shows the green.
    const snapshot = liveSnapshot({ lifecycle: 'starting', audit: { runId: 'run', status: 'recording' }, session: liveSession({ playerLapsCompleted: 0, gamePhase: 3 }) });
    const context = { snapshot, pitLaneSeconds: null, turnAt: () => null };
    const formation = { sectorFlags: [11, 11, 11] as [number, number, number], maxLaps: 2147483647,
      cars: [car(1, 0, { isPlayer: true, individualPhase: 3, totalLaps: 0 }), car(2, 10, { individualPhase: 3, totalLaps: 0 })] };
    expect(watch.observe(187.6, LENGTH, 3, formation, context)).toEqual([]);
    // A car not in the last reading starts no class.
    expect(watch.observeLapStarts([{ id: 9, lapStartEt: 187.822 }], 3, snapshot)).toEqual([]);
    expect(watch.observeLapStarts([{ id: 1, lapStartEt: 187.822 }, { id: 2, lapStartEt: 187.822 }], 3, snapshot))
      .toMatchObject([{ text: 'Green flag.', priority: 1 }]);
  });

  it('takes no telemetry lap start as the green on the grid', () => {
    const watch = new FieldWatch();
    const snapshot = liveSnapshot({ audit: { runId: 'run', status: 'recording' }, session: liveSession({ playerLapsCompleted: 0, gamePhase: 0 }) });
    const field = { sectorFlags: [11, 11, 11] as [number, number, number], maxLaps: 2147483647, cars: [car(1, 0, { isPlayer: true, individualPhase: 0 })] };
    watch.observe(10, LENGTH, 0, field, { snapshot, pitLaneSeconds: null, turnAt: () => null });
    expect(watch.observeLapStarts([{ id: 1, lapStartEt: 12 }], 0, snapshot)).toBeNull();
  });
});
