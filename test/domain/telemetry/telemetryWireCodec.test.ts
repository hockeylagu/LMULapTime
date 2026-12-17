import { describe, expect, it } from 'vitest';
import { decodeTelemetryWire, encodeTelemetryWire } from '../../../shared/domain/telemetry/telemetryWireCodec.js';
import type { ReplayTrajectoryData } from '../../../shared/types/index.js';

describe('telemetryWireCodec (LMTL)', () => {
  it('round-trips metadata, f64 timeSec, f32 scalars, 4-wheel tuples, gear, flags, liveDynamics, and wheelSlip', () => {
    const input: ReplayTrajectoryData = {
      replayName: 'LeMans_R1.Vcr',
      sessionId: 'sess-1',
      driverOrdinal: 4,
      lapOrdinal: 1,
      isPersonalBest: true,
      layoutKey: 'le_mans_24h',
      bounds: { minX: -100, maxX: 100, minZ: -200, maxZ: 200, spanX: 200, spanZ: 400 },
      pointsCount: 2,
      source: 'duckdb',
      points: [
        {
          timeSec: 12345.678901,
          x: 10.5,
          y: 1.25,
          z: -20.75,
          speedKmh: 245.5,
          throttle: 100,
          brake: 0,
          gear: 5,
          inPit: false,
          tcActive: true,
          headlights: true,
          steerHoldStill: true,
          passiveCounterSteer: true,
          leftRoadDistanceM: 3.5,
          rightRoadDistanceM: null,
          tirePressures: [181.5, 182.0, 179.25, 180.75],
          wheelSpeeds: [245.0, 245.5, 244.75, 245.25],
          liveDynamics: { yawRate: true, slipAngle: true, wheelSlip: true },
          wheelSlip: {
            ratios: [-0.15, 0.01, null, 0.02],
            lockup: ['fl'],
            wheelspin: ['rr'],
          },
        },
        {
          timeSec: 12345.778901,
          x: 15.0,
          y: 1.5,
          z: -25.0,
          speedKmh: 248.0,
          gear: 6,
          pitLimiter: true,
          absActive: true,
          tirePressures: [181.75, 182.25, 179.5, 181.0],
        },
      ],
    };

    const bytes = encodeTelemetryWire(input);
    const decoded = decodeTelemetryWire(bytes);

    expect(decoded.replayName).toBe('LeMans_R1.Vcr');
    expect(decoded.sessionId).toBe('sess-1');
    expect(decoded.isPersonalBest).toBe(true);
    expect(decoded.points).toHaveLength(2);

    const [p0, p1] = decoded.points;
    expect(p0.timeSec).toBe(12345.678901); // exact f64
    expect(p0.x).toBe(10.5);
    expect(p0.speedKmh).toBe(245.5);
    expect(p0.gear).toBe(5);
    expect(p0.inPit).toBeUndefined();
    expect(p0.tcActive).toBe(true);
    expect(p0.headlights).toBe(true);
    expect(p0.steerHoldStill).toBe(true);
    expect(p0.passiveCounterSteer).toBe(true);
    expect(p0.leftRoadDistanceM).toBe(3.5);
    expect(p0.rightRoadDistanceM).toBeNull();
    expect(p0.tirePressures).toEqual([181.5, 182.0, 179.25, 180.75]);
    expect(p0.liveDynamics).toEqual({ yawRate: true, slipAngle: true, wheelSlip: true });
    expect(p0.wheelSlip?.ratios[0]).toBeCloseTo(-0.15, 5);
    expect(p0.wheelSlip?.ratios[1]).toBeCloseTo(0.01, 5);
    expect(p0.wheelSlip?.ratios[2]).toBeNull();
    expect(p0.wheelSlip?.ratios[3]).toBeCloseTo(0.02, 5);
    expect(p0.wheelSlip?.lockup).toEqual(['fl']);
    expect(p0.wheelSlip?.wheelspin).toEqual(['rr']);

    expect(p1.timeSec).toBe(12345.778901);
    expect(p1.gear).toBe(6);
    expect(p1.pitLimiter).toBe(true);
    expect(p1.absActive).toBe(true);
    expect(p1.tcActive).toBeUndefined();
    expect(p1.steerHoldStill).toBeUndefined();
    expect(p1.passiveCounterSteer).toBeUndefined();
    expect(p1.leftRoadDistanceM).toBeNull();
    expect(p1.rightRoadDistanceM).toBeNull();
    expect(p1.liveDynamics).toBeUndefined();
    expect(p1.wheelSlip).toBeUndefined();
  });

  it('preserves all-null road edge distances as null rather than undefined', () => {
    const noWidth: ReplayTrajectoryData = {
      replayName: 'NoWidth.Vcr',
      bounds: { minX: 0, maxX: 10, minZ: 0, maxZ: 10, spanX: 10, spanZ: 10 },
      pointsCount: 1,
      points: [{ x: 0, y: 0, z: 0, leftRoadDistanceM: null, rightRoadDistanceM: null }],
    };
    const decoded = decodeTelemetryWire(encodeTelemetryWire(noWidth));
    expect(decoded.points[0].leftRoadDistanceM).toBeNull();
    expect(decoded.points[0].rightRoadDistanceM).toBeNull();
  });

  it('handles empty points arrays and rejects invalid magic or truncated buffers', () => {
    const empty: ReplayTrajectoryData = {
      replayName: 'Empty.Vcr',
      bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, spanX: 0, spanZ: 0 },
      points: [],
      pointsCount: 0,
    };
    const bytes = encodeTelemetryWire(empty);
    const decoded = decodeTelemetryWire(bytes);
    expect(decoded.points).toEqual([]);
    expect(decoded.replayName).toBe('Empty.Vcr');

    expect(() => decodeTelemetryWire(new ArrayBuffer(4))).toThrow(/Truncated/);
    const badMagic = new Uint8Array(16);
    expect(() => decodeTelemetryWire(badMagic.buffer)).toThrow(/Not a telemetry wire payload/);
  });
});
