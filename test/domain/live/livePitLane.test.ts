import { describe, expect, it } from 'vitest';
import type { LiveVehicleReading } from '../../../shared/domain/live/liveLifecycle.js';
import { damageSpoilsStop, LivePitLaneMeter, pitLaneLoss } from '../../../shared/domain/live/livePitLane.js';
import { liveLap } from '../../helpers/liveSnapshot.js';

describe('pitLaneLoss', () => {
  it('is the in-lap and out-lap over two laps at pace, less the time standing in the box', () => {
    // Le Mans race 2026-10-22, the second stop: 6.6 s in the box.
    expect(pitLaneLoss(223.3, 242.2, 214.8, 6.6)).toBe(29.3);
    // The time in the box never counts, however long: a repair of 184 s leaves the same lane.
    expect(pitLaneLoss(223.3, 419.6, 214.8, 184)).toBe(29.3);
  });

  it('is null without both laps or a pace, or when nothing was lost', () => {
    expect(pitLaneLoss(null, 242.2, 214.8, 6.6)).toBeNull();
    expect(pitLaneLoss(223.3, 242.2, null, 6.6)).toBeNull();
    expect(pitLaneLoss(214, 215, 214.8, 6.6)).toBeNull();
    expect(pitLaneLoss(223.3, 242.2, 214.8, Number.NaN)).toBeNull();
  });
});

describe('damageSpoilsStop', () => {
  it('leaves out a stop hit on its pace laps, in-lap or out-lap, not one with older damage', () => {
    // Bahrain 2026-10-21: hit on lap 2, steady on the damaged car, in on lap 14. Le Mans 2026-10-22: hit on the in-lap.
    expect(damageSpoilsStop(2, 14)).toBe(false);
    expect(damageSpoilsStop(2, 2)).toBe(true);
    expect(damageSpoilsStop(9, 14)).toBe(true);
    expect(damageSpoilsStop(8, 14)).toBe(false);
    expect(damageSpoilsStop(15, 14)).toBe(true);
    expect(damageSpoilsStop(null, 14)).toBe(false);
  });
});

/** Laps of 80 s, in on lap 4 (90 s) and out on lap 5 (100 s) without standing, hit on `hitLap`. */
const loss = (hitLap: number | null) => {
  const meter = new LivePitLaneMeter();
  const laps = [80, 80, 80, 90, 100].map((seconds, index) => liveLap(index + 1, seconds, [null, null, null]));
  const at = (done: number, lapDist: number, inPits = false) =>
    meter.update({ totalLaps: done, lapDist, inPits } as LiveVehicleReading, done * 80 + lapDist / 50, laps.slice(0, done), null);
  let measured = null;
  for (let lap = 1; lap <= 6; lap += 1) {
    at(lap - 1, 100, lap === 5);
    if (lap === hitLap) meter.noteImpact();
    at(lap - 1, 2000);
    measured = at(lap - 1, 3900, lap === 4) ?? measured;
    if (lap <= 5) measured = at(lap, 1, lap === 4) ?? measured;
  }
  return measured;
};

describe('LivePitLaneMeter', () => {
  it('leaves out a stop with a contact on its in-lap or out-lap, damaged or not (Road Atlanta race 2026-12-30)', () => {
    expect(loss(null)).toEqual({ seconds: 30, inLap: 4 });
    expect(loss(2)).toEqual({ seconds: 30, inLap: 4 });
    expect(loss(4)).toBeNull();
    expect(loss(5)).toBeNull();
  });
});
