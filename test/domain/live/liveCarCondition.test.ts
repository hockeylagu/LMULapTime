import { describe, expect, it } from 'vitest';
import { LiveDamageTracker, LiveTyreTracker } from '../../../shared/domain/live/liveCarCondition.js';
import type { LiveCarReading, LiveVehicleCondition } from '../../../shared/domain/live/liveCarCondition.js';
import { nextForecastChange } from '../../../shared/domain/live/liveForecast.js';
import { liveLap } from '../../helpers/liveSnapshot.js';

const wheel = { flat: false, detached: false };
const car = (patch: Partial<LiveCarReading> = {}): LiveCarReading => ({
  fuelLiters: 40, fuelCapacityLiters: 117, dentSeverity: [0, 0, 0, 0, 0, 0, 0, 0], detached: false, lastImpactEt: 0,
  wheels: [wheel, wheel, wheel, wheel], compound: 'Medium', ...patch,
});
const condition = (patch: Partial<LiveVehicleCondition> = {}): LiveVehicleCondition => ({
  body: 0, suspension: [0, 0, 0, 0], tires: [0.98, 0.97, 0.99, 0.98], ...patch,
});

describe('LiveDamageTracker', () => {
  it('stays null without damage, then measures pace on valid laps either side of the impact', () => {
    const damage = new LiveDamageTracker();
    damage.updateCar(car(), 3);
    damage.updateCondition(condition());
    for (const [lap, time] of [[1, 76], [2, 75], [3, 75.5]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    expect(damage.damage(3, 10)).toBeNull();

    damage.updateCar(car({ dentSeverity: [0, 0, 0, 0, 0, 2, 0, 0] }), 4);
    damage.updateCondition(condition({ body: 0.4, suspension: [0, 0.11, 0, 0] }));
    damage.updateEstimate(30, 0);
    damage.lapCompleted(liveLap(4, 79, [null, null, null]));
    damage.lapCompleted(liveLap(5, 76.4, [null, null, null]));
    expect(damage.damage(5, 8)).toMatchObject({ impactLap: 4, lapsSinceImpact: 2, paceLossPerLap: null, repairSeconds: 30, significant: true });
    damage.lapCompleted(liveLap(6, 76.6, [null, null, null]));
    expect(damage.damage(6, 7)).toMatchObject({ paceLossPerLap: null });
    damage.lapCompleted(liveLap(7, 76.5, [null, null, null]));
    expect(damage.damage(7, 6)).toEqual({
      wheel: null, body: 0.4, suspension: 0.11, partsDetached: false, impactLap: 4, lapsSinceImpact: 4,
      paceLossPerLap: 1, lossToFinish: 6, repairSeconds: 30, significant: true,
    });
  });

  it('does not read one slow lap after a scrape as damage pace (COTA race 2026-10-20)', () => {
    const damage = new LiveDamageTracker();
    for (const [lap, time] of [[2, 135.4], [3, 135.2]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    damage.updateCondition(condition({ body: 0.03 }));
    for (const [lap, time] of [[5, 132.3], [6, 131.4], [7, 132.3], [8, 145.2]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    expect(damage.damage(8, 6)).toMatchObject({ paceLossPerLap: 0, significant: false });
  });

  it('waits for three laps after the impact, so a contact lap is not damage pace (Silverstone race 2026-10-28)', () => {
    // Body dent on lap 4; laps 2-3 before it, then the lap 5 contact (82.356 s) and laps 6-8. From two laps the median
    // was their mean: 73.3 s against 65.3 s read as 8 s a lap for the rest of the race.
    const damage = new LiveDamageTracker();
    damage.updateCar(car(), 2);
    for (const [lap, time] of [[2, 65.709], [3, 64.807]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    damage.updateCar(car({ dentSeverity: [0, 0, 0, 1, 0, 0, 0, 0] }), 4);
    damage.updateCondition(condition({ body: 0.01 }));
    for (const [lap, time] of [[4, 64.58], [5, 82.356], [6, 64.2]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    expect(damage.damage(6, 22)).toMatchObject({ impactLap: 4, paceLossPerLap: null, significant: false });
    damage.lapCompleted(liveLap(7, 64.48, [null, null, null]));
    expect(damage.damage(7, 21)).toMatchObject({ paceLossPerLap: 0, lossToFinish: 0, significant: false });
  });

  it('moves the impact to a later hit that breaks the suspension (COTA race 2026-10-21)', () => {
    const damage = new LiveDamageTracker();
    damage.updateCar(car(), 1);
    damage.updateCondition(condition({ body: 0.13 }));
    for (const [lap, time] of [[2, 75.2], [3, 75], [4, 75.1]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    damage.updateCar(car(), 5);
    damage.updateCondition(condition({ body: 0.19 }));
    expect(damage.damage(4, 6)).toMatchObject({ impactLap: 1, paceLossPerLap: null });

    damage.updateCondition(condition({ body: 0.23, suspension: [0, 0, 0, 0.12] }));
    damage.updateEstimate(30, 0);
    for (const [lap, time] of [[5, 80], [6, 76], [7, 76.2], [8, 76.1]] as const) damage.lapCompleted(liveLap(lap, time, [null, null, null]));
    expect(damage.damage(8, 2)).toMatchObject({ impactLap: 5, lapsSinceImpact: 4, paceLossPerLap: 1, lossToFinish: 2, repairSeconds: 30 });
  });

  it('keeps the repair estimate while a penalty hides it, and clears everything once repaired', () => {
    const damage = new LiveDamageTracker();
    damage.updateCondition(condition({ body: 1.38, suspension: [0, 0.72, 0, 0], tires: [0.98, 0, 0.99, 0.98] }));
    damage.updateEstimate(129.9, 0);
    damage.updateEstimate(0, 1);
    expect(damage.damage(0, null)).toMatchObject({ wheel: { problem: 'flat', corner: 'FR' }, repairSeconds: 130, significant: true });
    damage.updateCondition(condition());
    expect(damage.damage(1, null)).toBeNull();
  });

  it('takes a refitted wheel from the live tread, not the stale condition reply (Road Atlanta race 2026-12-01)', () => {
    // The reply still read 0 for the front right refitted in the pits; the car reading's tread was fresh.
    const damage = new LiveDamageTracker();
    damage.updateCar(car({ tread: [0.95, 1, 0.94, 0.95] }), 9);
    damage.updateCondition(condition({ tires: [0.95, 0, 0.94, 0.95] }));
    expect(damage.damage(9, 12)).toBeNull();
  });

  it('reads a flat from the live tread when the car reading has it, the condition reply only without it', () => {
    const live = new LiveDamageTracker();
    live.updateCondition(condition());
    live.updateCar(car({ tread: [0.95, 0, 0.94, 0.95] }), 5);
    expect(live.damage(5, 10)?.wheel).toEqual({ problem: 'flat', corner: 'FR' });
    const rest = new LiveDamageTracker();
    rest.updateCar(car(), 5);
    rest.updateCondition(condition({ tires: [0.95, 0.9, 0, 0.95] }));
    expect(rest.damage(5, 10)?.wheel).toEqual({ problem: 'flat', corner: 'RL' });
  });

  it('reports a lost wheel before a flat one, and minor damage as not significant', () => {
    const damage = new LiveDamageTracker();
    damage.updateCar(car({ wheels: [wheel, { flat: true, detached: false }, wheel, { flat: false, detached: true }] }), 2);
    expect(damage.damage(1, 5)?.wheel).toEqual({ problem: 'detached', corner: 'RR' });
    const minor = new LiveDamageTracker();
    minor.updateCondition(condition({ body: 0.05 }));
    minor.updateEstimate(4, 0);
    expect(minor.damage(1, 5)).toMatchObject({ significant: false, repairSeconds: 4 });
  });
});

describe('LiveTyreTracker', () => {
  it('measures each wheel over its stint, names the most worn tyre and restarts a wheel on a new tyre', () => {
    const tyres = new LiveTyreTracker();
    for (const tread of [[0.95, 0.9, 0.96, 0.95], [0.947, 0.894, 0.952, 0.948], [0.944, 0.887, 0.944, 0.946]]) tyres.lapCompleted(tread);
    expect(tyres.tyres('Medium', [0.944, 0.887, 0.944, 0.946], 54)).toEqual({
      compound: 'Medium', worst: 0.887, worstCorner: 'FR', wearPerLap: 0.008, newSets: 54,
      wheels: [
        { corner: 'FL', tread: 0.944, wearPerLap: 0.003 }, { corner: 'FR', tread: 0.887, wearPerLap: 0.006 },
        { corner: 'RL', tread: 0.944, wearPerLap: 0.008 }, { corner: 'RR', tread: 0.946, wearPerLap: 0.002 },
      ],
    });
    tyres.lapCompleted([1, 1, 1, 1]);
    expect(tyres.tyres('Medium', undefined, null)).toMatchObject({ worst: null, worstCorner: null, wearPerLap: null });
  });

  it('restarts on fresh tyres after a short stint and projects the median lap, not a spin', () => {
    // Silverstone 2026-10-25: fresh tyres after 5 laps rose only 0.015; a spin took 11% off RL in one lap.
    const tyres = new LiveTyreTracker();
    for (const rl of [0.998, 0.995, 0.992, 0.989, 0.982, 0.997, 0.994, 0.884, 0.881, 0.878]) tyres.lapCompleted([1, 1, rl, 1]);
    expect(tyres.tyres('Medium', undefined, null).wheels?.[2].wearPerLap).toBe(0.003);
  });

  it('does not project a crash lap from two laps of a stint (Sebring race 2026-11-25)', () => {
    // RR at the crossings of laps 1-3: the crash on lap 3 took 7 points, then 0.8 a lap after the repair stop.
    const tyres = new LiveTyreTracker();
    for (const rr of [0.9916, 0.985, 0.912]) tyres.lapCompleted([1, 1, 1, rr]);
    expect(tyres.tyres('Medium', undefined, null).wheels?.[3].wearPerLap).toBe(0.0066);
    tyres.lapCompleted([1, 1, 1, 0.904]);
    expect(tyres.tyres('Medium', undefined, null).wheels?.[3].wearPerLap).toBe(0.008);
  });

  it('takes a puncture on one wheel for damage, not wear, and keeps measuring the other wheels', () => {
    // Seen live: a flat read 0 at the crossing into the pits, then the changed tyre read 93%.
    const tyres = new LiveTyreTracker();
    for (const fr of [0.977, 0.973, 0, 0.93, 0.926]) tyres.lapCompleted([0.99, fr, 0.99, 0.99]);
    expect(tyres.tyres('Medium', undefined, null).wheels?.map(tyre => tyre.wearPerLap)).toEqual([0, null, 0, 0]);
    tyres.lapCompleted([0.99, 0.922, 0.99, 0.99]);
    expect(tyres.tyres('Medium', undefined, null).wheels?.[1].wearPerLap).toBe(0.004);
  });
});

describe('nextForecastChange', () => {
  // The offline script seen live: clear, storm at 25 %, clear at 50 %, light clouds after.
  const nodes = [
    { fraction: 0, rainChance: 0 }, { fraction: 0.25, rainChance: 100 }, { fraction: 0.5, rainChance: 0 },
    { fraction: 0.75, rainChance: 0 }, { fraction: 1, rainChance: 0 },
  ];
  const base = { nodes, sessionSeconds: 900, raining: 0, lapSeconds: 75, lapNumber: 1, lapFraction: 0 };

  it('expects rain from the start of its window, on the lap it lands on, and now once the window is open', () => {
    const later = [{ fraction: 0, rainChance: 0 }, { fraction: 0.25, rainChance: 0 }, { fraction: 0.5, rainChance: 80 }, { fraction: 1, rainChance: 0 }];
    expect(nextForecastChange({ ...base, nodes: later, elapsedSeconds: 10 })).toEqual({ change: 'rain', chance: 80, atSeconds: 225, lap: 3 });
    // Silverstone 2026-10-27: the window opened at the start and rain came 59 s in, well before the halfway point.
    expect(nextForecastChange({ ...base, elapsedSeconds: 10 })).toEqual({ change: 'rain', chance: 100, atSeconds: 10, lap: 1 });
    // Still dry after the rain node: that rain did not come, the next change is looked for.
    expect(nextForecastChange({ ...base, nodes: later, elapsedSeconds: 460 })).toEqual({ change: 'none', chance: 0, atSeconds: 900, lap: null });
  });

  it('expects rain only from a node of 50 % or more while dry', () => {
    const low = [{ fraction: 0, rainChance: 0 }, { fraction: 0.25, rainChance: 10 }, { fraction: 0.5, rainChance: 49 }, { fraction: 1, rainChance: 0 }];
    expect(nextForecastChange({ ...base, nodes: low, elapsedSeconds: 10 })).toEqual({ change: 'none', chance: 0, atSeconds: 900, lap: null });
    // The 10 % node is passed over; rain is due from the node before the 50 % one, as for any rain node.
    const later = [{ fraction: 0, rainChance: 0 }, { fraction: 0.25, rainChance: 10 }, { fraction: 0.5, rainChance: 50 }, { fraction: 1, rainChance: 0 }];
    expect(nextForecastChange({ ...base, nodes: later, elapsedSeconds: 10 })).toEqual({ change: 'rain', chance: 50, atSeconds: 225, lap: 3 });
  });

  it('places the end of the rain halfway toward the next dry node while it rains, with the dry chance', () => {
    expect(nextForecastChange({ ...base, elapsedSeconds: 200, raining: 0.9, lapNumber: 3, lapFraction: 0.5 }))
      .toEqual({ change: 'dry', chance: 100, atSeconds: 338, lap: 5 });
    // Silverstone 2026-10-27, raining at the start under a 75 % node: the dry node is 100 % dry, not 75 %.
    const wetStart = [{ fraction: 0, rainChance: 75 }, { fraction: 0.25, rainChance: 0 }, { fraction: 1, rainChance: 0 }];
    expect(nextForecastChange({ ...base, nodes: wetStart, elapsedSeconds: 10, raining: 0.5 })).toMatchObject({ change: 'dry', chance: 100, atSeconds: 113 });
    const partly = [{ fraction: 0, rainChance: 90 }, { fraction: 0.5, rainChance: 30 }, { fraction: 1, rainChance: 0 }];
    expect(nextForecastChange({ ...base, nodes: partly, elapsedSeconds: 10, raining: 0.5 })).toMatchObject({ change: 'dry', chance: 100, atSeconds: 675 });
  });

  it('reads early rain as the next rain node arriving, not as rain the dry nodes before it end', () => {
    // Daytona race 2026-11-05 (3780 s): dry nodes to 75 %, 75 % rain at the finish; rain from 2237 s. It rained to the
    // flag, where "dry, 100 % at 2361 s" was read at 2251 s.
    const daytona = [0, 0.25, 0.5, 0.75].map(fraction => ({ fraction, rainChance: 0 })).concat({ fraction: 1, rainChance: 75 });
    expect(nextForecastChange({ ...base, nodes: daytona, sessionSeconds: 3780, elapsedSeconds: 2251, raining: 0.05000000074505806 }))
      .toEqual({ change: 'none', chance: 75, atSeconds: 3780, lap: null });
  });

  it('says the weather holds when the forecast does not change, and nothing without a session length', () => {
    expect(nextForecastChange({ ...base, elapsedSeconds: 400 })).toEqual({ change: 'none', chance: 0, atSeconds: 900, lap: null });
    expect(nextForecastChange({ ...base, elapsedSeconds: 10, sessionSeconds: 0 })).toBeNull();
    expect(nextForecastChange({ ...base, elapsedSeconds: 10, lapSeconds: null })).toMatchObject({ lap: null });
  });
});
