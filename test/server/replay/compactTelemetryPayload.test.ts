import { describe, expect, it } from 'vitest';
import { compactTrajectoryForTransport } from '../../../server/replay/compactTelemetryPayload.js';
import type { ReplayTrajectoryData } from '../../../shared/types/index.js';

describe('compactTrajectoryForTransport', () => {
  it('omits false boolean flags, preserves true flags, and trims float precision without mutating inputs', () => {
    const point = {
      timeSec: 12.345,
      x: 100.123,
      y: 1.234,
      z: 200.456,
      speedKmh: 215.123456789,
      isTeleport: false,
      pitLimiter: false,
      inPit: true,
      tcActive: false,
      absActive: true,
      accelLatG: -1.23456789,
      tirePressures: [181.23456, 182.34567, 179.45678, 180.56789] as [number, number, number, number],
      wheelSpeeds: [214.1234, 214.5678, 215.9876, 215.4321] as [number, number, number, number],
      wheelSlip: {
        ratios: [-0.1234567, 0.0001234, null, 0.0567891] as [number | null, number | null, number | null, number | null],
        lockup: ['fl' as const],
        wheelspin: [],
      },
    };
    const input: ReplayTrajectoryData = {
      replayName: 'test.Vcr',
      bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 200, spanX: 100, spanZ: 200 },
      points: [point],
      pointsCount: 1,
    };
    const output = compactTrajectoryForTransport(input);
    const out = output.points[0];

    expect(out).not.toBe(point);
    expect(point.isTeleport).toBe(false);
    expect('isTeleport' in out).toBe(false);
    expect('pitLimiter' in out).toBe(false);
    expect('tcActive' in out).toBe(false);
    expect(out.inPit).toBe(true);
    expect(out.absActive).toBe(true);
    expect(out.speedKmh).toBe(215.12);
    expect(out.accelLatG).toBe(-1.235);
    expect(out.tirePressures).toEqual([181.2, 182.3, 179.5, 180.6]);
    expect(out.wheelSpeeds).toEqual([214.12, 214.57, 215.99, 215.43]);
    expect(out.wheelSlip).toEqual({
      ratios: [-0.1235, 0.0001, null, 0.0568],
      lockup: ['fl'],
      wheelspin: [],
    });
  });
});
