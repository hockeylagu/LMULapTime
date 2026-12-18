import { describe, expect, it } from 'vitest';
import type { LiveCall } from '../../../../../shared/domain/live/radio/liveCalls.js';
import { FieldWatch } from '../../../../../shared/domain/live/radio/field/fieldCalls.js';
import { FieldTrack, type PitLaneEnds } from '../../../../../shared/domain/live/radio/field/fieldTrack.js';
import type { LiveFieldCar } from '../../../../../shared/types/liveField.js';
import { liveSnapshot } from '../../../../helpers/liveSnapshot.js';

// Daytona road course, race 2026-12-09: the package's pit lane forks at 5131 m and merges at 914 m, on the left. The
// game sets a car in the pits only at 5511 m, out of them at 599 m, and measures it from the pit lane's own path from
// about 5420 m in and up to the merge out: there it reads on the track.
const LAP = 5746.7;
const PIT: PitLaneEnds = { entry: 0.893, exit: 0.159, side: 'left' };
const HZ = 5;
const EDGE = -6.6;

const car = (id: number, lapDist: number, patch: Partial<LiveFieldCar> = {}): LiveFieldCar => ({
  id, isPlayer: false, place: id, vehicleClass: 'GT3', vehicleName: 'Lexus Custom Team 2026 #397', vehFilename: '397_26_LEXUS',
  totalLaps: 3, lapStartEt: 0, lastLapTime: 0, sector: 1, lapDist, speed: 70, pathLateral: -1, trackEdge: EDGE,
  inPits: false, inGarage: false, control: 2, finishStatus: 0, individualPhase: 5, ...patch,
});

/** A car the test drives: its speed and how it reads at each lap distance (on the pit road, in the pits, retired). */
interface Driven { car: LiveFieldCar; speed: number; at?: (lapDist: number) => Partial<LiveFieldCar> }

/** The race at Daytona: ten cars at 70 m/s fill the field's speed profile for a lap and a half, then the test drives. */
function daytona(player: Driven, others: Driven[] = []) {
  const watch = new FieldWatch();
  const snapshot = liveSnapshot({ audit: { runId: 'run', status: 'recording' } });
  const field = Array.from({ length: 10 }, (_, index): Driven => ({ car: car(10 + index, (index * LAP) / 10), speed: 70 }));
  const cars = [player, ...field];
  let t = 0;
  let flags: [number, number, number] = [11, 11, 11];
  let playerFlag = 0;
  const heard: LiveCall[] = [];
  const step = (seconds: number) => {
    for (let index = 0; index < Math.round(seconds * HZ); index += 1) {
      t += 1 / HZ;
      for (const driven of cars) {
        let lapDist = driven.car.lapDist + driven.speed / HZ;
        let totalLaps = driven.car.totalLaps;
        if (lapDist >= LAP) { lapDist -= LAP; totalLaps += 1; }
        const sector = lapDist < 1217.7 ? 1 : lapDist < 3702.8 ? 2 : 0;
        driven.car = { ...driven.car, lapDist, totalLaps, sector, speed: driven.speed, ...driven.at?.(lapDist) };
      }
      const calls = watch.observe(t, LAP, 5, { sectorFlags: flags, maxLaps: 2147483647, cars: cars.map(driven => driven.car) }, {
        snapshot, pitLaneSeconds: null, pitLane: PIT, playerFlag, turnAt: lapDist => (lapDist >= 4340 ? { name: 'Turn 12' } : lapDist < 590 ? { name: 'Turn 1' } : lapDist < 830 ? { name: 'Turn 2' } : null),
      });
      for (const call of calls) if (!heard.some(entry => entry.key === call.key)) heard.push(call);
    }
  };
  const start = player.car;
  const at = player.at;
  player.at = undefined;
  step(130);
  player.car = { ...player.car, lapDist: start.lapDist, totalLaps: start.totalLaps };
  player.at = at;
  cars.push(...others);
  return {
    step, texts: () => heard.map(call => call.text),
    setFlags: (next: [number, number, number]) => { flags = next; }, setFlag: (next: number) => { playerFlag = next; },
  };
}

/** A car to the pits: beyond the edge on the left past the fork, on the pit lane's path from 5420 m, in the pits at 5511 m. */
const pitting = (lapDist: number): Partial<LiveFieldCar> => (lapDist >= 5511 || lapDist < 599 ? { inPits: true, pathLateral: -1, trackEdge: EDGE }
  : lapDist >= 5420 ? { inPits: false, pathLateral: 2, trackEdge: 14 }
    : { inPits: false, pathLateral: lapDist >= 5131 ? -8 : -1, trackEdge: EDGE });

/** A car out of the pits at 599 m, on the pit lane's path up to the merge at 914 m. */
const exit = (lapDist: number): Partial<LiveFieldCar> => (lapDist < 599 ? { inPits: true }
  : { inPits: false, pathLateral: lapDist < 914 ? 1 : -1, trackEdge: lapDist < 914 ? 4 : EDGE });

describe('field calls around the pit lane (Daytona race 2026-12-09)', () => {
  it('leaves a car braking for the pit lane alone after the game measures it from the pit path', () => {
    // Car 41 at 417.2 s: 287 to 60 km/h from 5176 m, "Turn 12. Slow car, left. In your path." at 5466 m.
    // Off the pit side 200 m past the fork, then slowing on the pit path: pit traffic all the way into the pits.
    const radio = daytona({ car: car(1, 4500, { isPlayer: true }), speed: 70 }, [{ car: car(41, 5330, pitting(5330)), speed: 20, at: pitting }]);
    radio.step(10);
    expect(radio.texts()).toEqual([]);
    // A car stopped on the track there, never on the pit road, is an incident.
    const stopped = daytona({ car: car(1, 4500, { isPlayer: true }), speed: 70 }, [{ car: car(42, 5430, { pathLateral: -4 }), speed: 0 }]);
    stopped.step(3);
    expect(stopped.texts()).toEqual(['Turn 12. Car stopped, left.']);
  });

  it('leaves a car out of the pits alone on the pit path up to the merge', () => {
    // Out of the pits at 599 m and on the pit path to the merge at 914 m, at 60-170 km/h on a 250 km/h straight.
    const radio = daytona({ car: car(1, 50, { isPlayer: true }), speed: 70 }, [{ car: car(25, 560, exit(560)), speed: 20, at: exit }]);
    radio.step(8);
    expect(radio.texts()).toEqual([]);
  });

  it("does not learn the player's line and pace on the pit road", () => {
    const track = new FieldTrack();
    track.pitLane = PIT;
    const read = (t: number, lapDist: number, speed: number, patch: Partial<LiveFieldCar> = {}) =>
      track.observe(t, LAP, [car(1, lapDist, { isPlayer: true, speed, ...patch })]);
    // A flying lap through the pit exit, at 70 m/s.
    for (let index = 0; index <= 20; index += 1) read(index * 0.2, 500 + index * 14, 70);
    // Then out of the pits at 599 m (60 km/h) to the merge at 914 m (170 km/h), on the pit path.
    read(10, 590, 17, { inPits: true });
    for (let index = 1; index <= 40; index += 1) read(10 + index * 0.2, 590 + index * 8, 17 + index, { pathLateral: 1, trackEdge: 4 });
    expect(track.playerSpeedAt(700)).toBeCloseTo(70);
    expect(track.playerLineAt(700)).toBe(-1);
  });

  it('does not call a retired car moved off the track as rejoining', () => {
    // Car 19 crashed at 935 m, stood off the track for 23 s, then was retired and moved to the infield at 5409 m, 535 m
    // ahead of the player: "Turn 12. Car rejoining, careful." at 527.0 s.
    let retired = false;
    const crashed: Driven = { car: car(30, 935, { pathLateral: -21, trackEdge: EDGE }), speed: 0,
      at: () => (retired ? { lapDist: 5409, pathLateral: 0, finishStatus: 2 } : {}) };
    const radio = daytona({ car: car(1, 3400, { isPlayer: true }), speed: 70 }, [crashed]);
    radio.step(23);
    retired = true;
    radio.step(3);
    expect(radio.texts().filter(text => text.includes('rejoining'))).toEqual([]);
  });

  it('gives no green after the stop for a yellow said before it, and says a yellow still out at the exit again', () => {
    // "Yellow, sector 1." at 527.0 s on the way to the pit entry, "Green, sector 1." at 656.0 s as the player left the
    // pits.
    const player: Driven = { car: car(1, 4900, { isPlayer: true }), speed: 70, at: pitting };
    const radio = daytona(player);
    radio.setFlags([1, 11, 11]);
    radio.step(3);
    expect(radio.texts()).toEqual(['Yellow, sector 1.']);
    // Into the pits and stopped, green after 10 s, out again at 599 m.
    radio.step(6);
    player.speed = 0;
    radio.setFlags([11, 11, 11]);
    radio.step(60);
    player.car = { ...player.car, lapDist: 598 };
    player.speed = 20;
    radio.step(5);
    expect(radio.texts()).toEqual(['Yellow, sector 1.']);
    // A yellow out as the player leaves is said again, and gets its green.
    player.car = { ...player.car, lapDist: 400, inPits: true };
    player.speed = 0;
    radio.setFlags([1, 11, 11]);
    radio.step(5);
    player.car = { ...player.car, lapDist: 598 };
    player.speed = 20;
    radio.step(3);
    radio.setFlags([11, 11, 11]);
    radio.step(11);
    expect(radio.texts()).toEqual(['Yellow, sector 1.', 'Yellow, sector 1.', 'Green, sector 1.']);
  });

  it('names a lapper on the blue flag only within reach behind', () => {
    // "IC behind." at 660.2 s with the lapper 60 m behind; half a lap could name one 2.8 km back.
    // The player on lap 10, the field well behind in the race.
    const far = daytona({ car: car(1, 700, { isPlayer: true, totalLaps: 10 }), speed: 40 }, [{ car: car(25, 700 - 1000 + LAP, { totalLaps: 10 }), speed: 40 }]);
    far.step(0.2);
    far.setFlag(6);
    far.step(0.4);
    expect(far.texts()).toEqual([]);
    const near = daytona({ car: car(1, 700, { isPlayer: true, totalLaps: 10 }), speed: 40 }, [{ car: car(25, 640, { totalLaps: 11 }), speed: 40 }]);
    near.step(0.2);
    near.setFlag(6);
    near.step(0.4);
    expect(near.texts()).toEqual(['Lexus behind.']);
  });
});
