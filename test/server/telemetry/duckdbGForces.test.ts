import { describe, expect, it } from 'vitest';
import { duckDbGLayout, normalizeDuckDbGForces } from '../../../server/telemetry/duckdbGForces.js';

/** A 100 Hz lap whose speed swings, with lateral G (left-positive) independent of it, and the 10 Hz channels held. */
function lap() {
  const times = Array.from({ length: 2000 }, (_, i) => i / 100);
  const speeds = times.map(t => 50 + 20 * Math.sin(t));
  const lonG = times.map(t => Math.round(20 * Math.cos(Math.floor(t * 10) / 10) / 9.81 * 100) / 100);
  const latG = times.map(t => Math.round(1.5 * Math.sin(3.7 * Math.floor(t * 10) / 10) * 100) / 100);
  return { times, speeds, lonG, latG };
}

describe('duckDbGLayout', () => {
  it('reads the 1.5 layout: each channel holds what it names, ISO signed', () => {
    const { times, speeds, lonG, latG } = lap();
    expect(duckDbGLayout(times, speeds, latG, lonG, 100)).toBe('named');
    expect(normalizeDuckDbGForces(latG[300], lonG[300], 'named')).toEqual({
      accelLatG: latG[300], accelLonG: lonG[300], accelTotalG: Number(Math.hypot(latG[300], lonG[300]).toFixed(2)),
    });
  });

  it('reads the 1.42 layout: G Force Lat holds longitudinal G positive under braking, G Force Long lateral G', () => {
    const { times, speeds, lonG, latG } = lap();
    const exportedLat = lonG.map(value => -value), exportedLong = latG;
    expect(duckDbGLayout(times, speeds, exportedLat, exportedLong, 100)).toBe('swapped');
    expect(normalizeDuckDbGForces(exportedLat[300], exportedLong[300], 'swapped')).toMatchObject({
      accelLatG: latG[300], accelLonG: lonG[300],
    });
  });

  it('keeps the current game layout when the lap holds no evidence', () => {
    const times = [0, 0.01, 0.02, 0.03, 0.04];
    expect(duckDbGLayout(times, [10, 10, 10, 10, 10], [0.5, 0.5, 0.5, 0.5, 0.5], [undefined, 1, 1, 1, 1], 100)).toBe('named');
    expect(normalizeDuckDbGForces(undefined, 1, 'named')).toEqual({ accelLatG: undefined, accelLonG: 1, accelTotalG: undefined });
  });
});
