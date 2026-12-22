import { describe, expect, it } from 'vitest';
import type { LiveCall } from '../../../../../shared/domain/live/radio/liveCalls.js';
import { IncidentWatch } from '../../../../../shared/domain/live/radio/field/incidentCalls.js';
import { FieldTrack } from '../../../../../shared/domain/live/radio/field/fieldTrack.js';
import type { LiveFieldCar } from '../../../../../shared/types/liveField.js';

const LENGTH = 3000;
const HZ = 5;
const YELLOW = 1;
const GREEN = 11;

const car = (id: number, lapDist: number, patch: Partial<LiveFieldCar> = {}): LiveFieldCar => ({
  id, isPlayer: false, place: id, vehicleClass: 'GTE', vehicleName: 'Corvette', vehFilename: 'c8r', totalLaps: 3, lapStartEt: 0,
  lastLapTime: 0, sector: 1, lapDist, speed: 50, pathLateral: -1, trackEdge: -6, inPits: false, inGarage: false, control: 2,
  finishStatus: 0, individualPhase: 5, ...patch,
});

/** A car `speed` m/s on for one sample, with the game's sector: 1000 m each, sector 3 as 0. */
const move = (target: LiveFieldCar, speed: number): LiveFieldCar => {
  const lapDist = (target.lapDist + speed / HZ) % LENGTH;
  return { ...target, lapDist, speed, sector: lapDist < 1000 ? 1 : lapDist < 2000 ? 2 : 0 };
};

const turnAt = (lapDist: number) => (lapDist > 1400 && lapDist < 1600 ? { name: 'Michelin Chicane', shortName: 'Michelin' } : null);

/**
 * Le Mans race 2026-12-17, lap 4: P2 braked for the Michelin Chicane, went 35 m off and stopped as the game raised the
 * sector 2 yellow, with the player `gapS` seconds behind at 50 m/s. The 1.5 s wait and the full name left no call.
 */
function crashAhead(gapS: number, afterS = gapS + 2) {
  const track = new FieldTrack();
  const watch = new IncidentWatch();
  const field = Array.from({ length: 8 }, (_, index) => car(10 + index, index * 375));
  let player = car(1, 100, { isPlayer: true });
  let victim = car(2, 100 + 50 * gapS);
  let victimSpeed = 50;
  let flags = [GREEN, GREEN, GREEN];
  let t = 0;
  const heard: Array<LiveCall & { at: number }> = [];
  const step = (seconds: number) => {
    for (let index = 0; index < Math.round(seconds * HZ); index += 1) {
      t += 1 / HZ;
      field.forEach((entry, at) => { field[at] = move(entry, 50); });
      player = move(player, 50);
      victim = move(victim, victimSpeed);
      track.observe(t, LENGTH, [player, victim, ...field]);
      for (const call of watch.calls(track, flags, turnAt, event => event)) {
        if (!heard.some(entry => entry.key === call.key)) heard.push({ ...call, at: t });
      }
    }
  };
  // Laps to learn the field's and the player's speeds, then the victim reaches the chicane and stops off the track.
  step(120);
  const toChicane = (1500 - victim.lapDist + LENGTH) % LENGTH;
  step(toChicane / 50);
  victimSpeed = 0;
  victim = { ...victim, pathLateral: 35 };
  flags = [GREEN, YELLOW, GREEN];
  step(afterS);
  const passed = heard.length;
  return {
    calls: heard,
    passed,
    /** The game takes the crashed car away while the yellow still stands and the player is still in sector 2. */
    removeVictim: () => { victim = { ...victim, inGarage: true }; step(4); return heard.slice(passed); },
    /** The game's sector turns green and holds. */
    green: () => { flags = [GREEN, GREEN, GREEN]; step(11); return heard.slice(passed).map(call => call.text); },
  };
}

const said = (gapS: number) => crashAhead(gapS).calls.map(call => call.text);

/**
 * Indianapolis race 2026-12-20 at 3455.8 s: a car slow on the player's line 7 s ahead, then sliding off the track while
 * still slow, then away again at speed.
 */
function slideOff() {
  const track = new FieldTrack();
  const watch = new IncidentWatch();
  const field = Array.from({ length: 8 }, (_, index) => car(10 + index, index * 375));
  let player = car(1, 100, { isPlayer: true });
  let slider = car(2, 500);
  let sliderSpeed = 50;
  let t = 0;
  // The scheduler says a key once: a spot said again under the same key is not heard again.
  const keys = new Set<string>();
  const heard: string[] = [];
  const step = (seconds: number) => {
    for (let index = 0; index < Math.round(seconds * HZ); index += 1) {
      t += 1 / HZ;
      field.forEach((entry, at) => { field[at] = move(entry, 50); });
      player = move(player, 50);
      slider = move(slider, sliderSpeed);
      track.observe(t, LENGTH, [player, slider, ...field]);
      for (const call of watch.calls(track, [GREEN, GREEN, GREEN], turnAt, event => event)) {
        if (!keys.has(call.key)) heard.push(call.text);
        keys.add(call.key);
      }
    }
  };
  step(120);
  sliderSpeed = 10;
  step(3.5);
  const slow = [...heard];
  slider = { ...slider, pathLateral: -15 };
  step(2);
  const off = heard.slice(slow.length);
  sliderSpeed = 50;
  slider = { ...slider, pathLateral: -1 };
  step(1.4);
  return { slow, off };
}

describe('incident calls', () => {
  it('shortens the call as the time to the car runs out: the short name, then the yellow and the place, then the car alone', () => {
    expect(said(4.6)).toEqual(['Yellow, Michelin Chicane. Car off right.']);
    expect(said(4.0)).toEqual(['Yellow, Michelin. Car off right.']);
    expect(said(3.5)).toEqual(['Yellow, Michelin Chicane.']);
    expect(said(3.0)).toEqual(['Yellow, Michelin.']);
    expect(said(2.75)).toEqual(['Car off right.']);
    expect(said(2.2)).toEqual([]);
  });

  it('says a car gone off close ahead at once, not held for a straight: the player is braking for the chicane', () => {
    expect(crashAhead(3.0).calls[0].immediate).toBe(true);
    // Far enough ahead to wait for a straight.
    expect(crashAhead(10).calls[0].immediate).toBeUndefined();
  });

  it('says no sector yellow once the crashed car that caused it is taken away (P2 at 1036 s, 30 s after the crash)', () => {
    const run = crashAhead(3.5);
    expect(run.removeVictim()).toEqual([]);
  });

  it('says no clear and no second call while the slow car it was said for slides off the track', () => {
    const run = slideOff();
    expect(run.slow).toEqual(['Sector 1. Slow car, left. In your path.']);
    expect(run.off).toEqual([]);
  });

  it('says the green only while the car the yellow was said for is still ahead', () => {
    // Indianapolis race 2026-12-20: "Yellow, Turn 12. Car off right." at 2035.6 s, "Green, sector 3." at 2050.0 s with
    // the player 175 m past the car.
    // Green 2 s before the car, holding 10 s: the player is 8 s past it, still in sector 2.
    expect(crashAhead(10, 8).green()).toEqual([]);
    // Said 14 s from the car; green 10 s later, the car 4 s ahead.
    expect(crashAhead(25, 11).green()).toEqual(['Green, sector 2.']);
  });
});
