import type { CachedNativeLap } from '../core/dbTelemetryStore.js';
import type { DuckDbLapTelemetry } from './duckdbTypes.js';
import { fromColumnarTrajectory } from '../core/replay/replayTrajectoryCodec.js';
import { ReplayTrajectoryData, ReplayTrajectoryPoint } from '../../shared/types/index.js';

const POINT_GEOMETRY_FIELDS = [
  'stationM', 'lateralOffsetM', 'leftRoadDistanceM', 'rightRoadDistanceM',
] as const satisfies readonly (keyof ReplayTrajectoryPoint)[];

/** New fused samples need their own projection; source annotations describe different points. */
function withoutPointGeometry<T extends object>(channels: T): T {
  const copy = { ...channels };
  for (const key of POINT_GEOMETRY_FIELDS) {
    if (key in copy) Reflect.deleteProperty(copy, key);
  }
  return copy;
}

function withoutTrajectoryGeometry(trajectory: ReplayTrajectoryData): ReplayTrajectoryData {
  const copy = { ...trajectory };
  for (const key of [
    'geometryRevision', 'projectionRevision', 'lineCut', 'lineCutProjectionRevision',
    'stationSource', 'trackLengthM', 'timingGates', 'lapDistMeters',
  ] as const) delete copy[key];
  return copy;
}

/**
 * Normalizes an angle difference in radians to the range [-pi, pi].
 */
export function unwrapAngle(rad: number): number {
  let diff = rad;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff;
}

/**
 * Shortest-arc linear interpolation of angles in radians.
 * Prevents swinging 180 degrees through zero when crossing the [-pi, pi] wrap boundary.
 */
export function interpolateAngle(a0: number, a1: number, alpha: number): number {
  const diff = unwrapAngle(a1 - a0);
  return unwrapAngle(a0 + alpha * diff);
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

/** A replay channel between two samples; the earlier's alone where the later lacks it, none where the earlier does. */
function lerp(a: number | undefined, b: number | undefined, alpha: number): number | undefined {
  if (a === undefined || !Number.isFinite(a)) return undefined;
  return b === undefined || !Number.isFinite(b) ? a : round4(a + alpha * (b - a));
}

type Wheels = [number, number, number, number];
function lerpWheels(a: Wheels | undefined, b: Wheels | undefined, alpha: number): Wheels | undefined {
  if (!a) return undefined;
  return [
    lerp(a[0], b?.[0], alpha) ?? a[0],
    lerp(a[1], b?.[1], alpha) ?? a[1],
    lerp(a[2], b?.[2], alpha) ?? a[2],
    lerp(a[3], b?.[3], alpha) ?? a[3],
  ];
}

/**
 * VCR time at which the DuckDB lap clock starts: VCR samples carry session time, DuckDB samples
 * lap time. Explicit lap-relative recordings keep their clock. Retained native replay rows
 * without clock metadata use their first recorded sample, independent of the lap's duration.
 */
export function vcrLapBaseTime(trajectory: ReplayTrajectoryData): number {
  return trajectory.timeReference === 'lap' ? 0 : trajectory.lapStartTimeSec ?? trajectory.points[0]?.timeSec ?? 0;
}

/**
 * Fuses native 100 Hz DuckDB telemetry channels (pedals, steering, speed, RPM,
 * gear, 4-wheel dynamics) with the VCR replay trajectory's 2D world coordinates
 * (x, y, z, yaw) to provide pristine driving inputs with an intact GPS track map.
 */
export function fuseDuckDbWithVcrTrajectory(
  duckLap: CachedNativeLap | DuckDbLapTelemetry,
  vcrTrajectory: ReplayTrajectoryData,
  duckdbFilename?: string
): ReplayTrajectoryData {
  const source = { ...withoutTrajectoryGeometry(vcrTrajectory), timeReference: 'lap' as const, lapStartTimeSec: undefined };
  // Pending requests can share the input. Only mutate this request's output points.
  const fusedPoints = 'points' in duckLap
    ? duckLap.points.map(withoutPointGeometry)
    : fromColumnarTrajectory({
      ...duckLap,
      columns: withoutPointGeometry(duckLap.columns),
      constants: withoutPointGeometry(duckLap.constants),
    }).points;
  const vcrPoints = vcrTrajectory.points;
  if (!vcrPoints || vcrPoints.length === 0) {
    return {
      ...source,
      source: 'duckdb',
      duckdbFilename,
      setupSteering: duckLap.setupSteering,
      points: fusedPoints,
      pointsCount: fusedPoints.length,
      leadInPoints: undefined,
      leadOutPoints: undefined,
    };
  }

  const vcrBaseTime = vcrLapBaseTime(vcrTrajectory);
  const vcrMaxTime =
    ((vcrPoints[vcrPoints.length - 1].timeSec ?? duckLap.lapTimeSec) - vcrBaseTime) || duckLap.lapTimeSec;

  let vcrIdx = 0;

  const mapVcrFrameToDuckIndex = (vcrFrame: number): number => {
    const vcrPoint = vcrPoints[Math.max(0, Math.min(vcrPoints.length - 1, vcrFrame))];
    const targetTime = (vcrPoint?.timeSec ?? 0) - vcrBaseTime;
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < fusedPoints.length; i++) {
      const distance = Math.abs((fusedPoints[i].timeSec ?? 0) - targetTime);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    return bestIndex;
  };

  for (let i = 0; i < fusedPoints.length; i++) {
    const dp = fusedPoints[i];
    const t = dp.timeSec ?? 0;

    // Advance vcrIdx so that vcrPoints[vcrIdx].timeSec <= t <= vcrPoints[vcrIdx + 1].timeSec
    while (
      vcrIdx < vcrPoints.length - 2 &&
      ((vcrPoints[vcrIdx + 1].timeSec ?? 0) - vcrBaseTime) < t
    ) {
      vcrIdx++;
    }

    const p0 = vcrPoints[vcrIdx];
    const p1 = vcrPoints[vcrIdx + 1] || p0;
    const t0 = (p0.timeSec ?? 0) - vcrBaseTime;
    const t1 = (p1.timeSec ?? (vcrMaxTime + vcrBaseTime)) - vcrBaseTime;

    const span = t1 - t0;
    const alpha = span > 0.0001 ? Math.max(0, Math.min(1, (t - t0) / span)) : 0;

    const x = p0.x + alpha * (p1.x - p0.x);
    const y = p0.y + alpha * (p1.y - p0.y);
    const z = p0.z + alpha * (p1.z - p0.z);
    const rotX = p0.rotX !== undefined && p1.rotX !== undefined ? interpolateAngle(p0.rotX, p1.rotX, alpha) : p0.rotX;
    const rotY = p0.rotY !== undefined && p1.rotY !== undefined ? interpolateAngle(p0.rotY, p1.rotY, alpha) : p0.rotY;
    const rotZ = p0.rotZ !== undefined && p1.rotZ !== undefined ? interpolateAngle(p0.rotZ, p1.rotZ, alpha) : p0.rotZ;
    // Discrete replay states hold until the next recorded frame, including exact boundaries.
    // Native DuckDB states take precedence; false is a recorded value, not missing data.
    const statePoint = alpha >= 1 ? p1 : p0;

    dp.inPit ??= statePoint.inPit;
    dp.inGarage ??= statePoint.inGarage;
    dp.isTeleport ??= statePoint.isTeleport;
    dp.pitLimiter ??= statePoint.pitLimiter;
    dp.tcActive ??= statePoint.tcActive;
    dp.absActive ??= statePoint.absActive;
    dp.headlights ??= statePoint.headlights;
    dp.rainLight ??= statePoint.rainLight;
    dp.rainIntensity ??= statePoint.rainIntensity;
    dp.ambientTemp ??= statePoint.ambientTemp;
    dp.trackTemp ??= statePoint.trackTemp;
    // Measured motion the native recording lacks: the replay's, between its samples (`computeVehicleDynamics` takes a
    // measured yaw rate and sideslip over its estimates; the 3D wheels turn at the recorded spin).
    dp.yawRateDeg ??= lerp(p0.yawRateDeg, p1.yawRateDeg, alpha);
    dp.velocityLon ??= lerp(p0.velocityLon, p1.velocityLon, alpha);
    dp.velocityLat ??= lerp(p0.velocityLat, p1.velocityLat, alpha);
    dp.wheelAngularSpeeds ??= lerpWheels(p0.wheelAngularSpeeds, p1.wheelAngularSpeeds, alpha);
    dp.brakeTemps ??= p0.brakeTemps;
    dp.fuel ??= p0.fuel;
    dp.virtualEnergy ??= p0.virtualEnergy;
    dp.soc ??= p0.soc;
    dp.regenRate ??= p0.regenRate;
    dp.x = round3(x);
    dp.y = round3(y);
    dp.z = round3(z);
    dp.rotX = rotX !== undefined ? round3(rotX) : undefined;
    dp.rotY = rotY !== undefined ? round3(rotY) : undefined;
    dp.rotZ = rotZ !== undefined ? round3(rotZ) : undefined;
  }

  const hasWheelData = fusedPoints.some(
    (p) =>
      p.wheelSpeeds !== undefined ||
      p.brakeTemps !== undefined ||
      p.rideHeight !== undefined ||
      p.tirePressures !== undefined ||
      p.tireWear !== undefined ||
      p.tireTemps !== undefined
  );

  const hasEnergyData = fusedPoints.some(
    (p) =>
      p.fuel !== undefined ||
      p.virtualEnergy !== undefined ||
      p.soc !== undefined ||
      p.regenRate !== undefined
  );

  // The VCR recording either side of the lap, on the DuckDB lap clock, so the fused lap can be
  // cut at the line too (positions are what matters there; the inputs are the VCR ones).
  const firstDuckTime = fusedPoints[0]?.timeSec ?? 0;
  const lastDuckTime = fusedPoints[fusedPoints.length - 1]?.timeSec ?? 0;
  const onDuckClock = (edge: ReplayTrajectoryPoint[] | undefined, keep: (t: number) => boolean) => {
    const retimed = (edge ?? [])
      .map(p => ({ ...withoutPointGeometry(p), timeSec: Number(((p.timeSec ?? 0) - vcrBaseTime).toFixed(3)) }))
      .filter(p => keep(p.timeSec));
    return retimed.length > 0 ? retimed : undefined;
  };

  return {
    ...source,
    source: 'duckdb',
    duckdbFilename,
    setupSteering: duckLap.setupSteering,
    points: fusedPoints,
    leadInPoints: onDuckClock(vcrTrajectory.leadInPoints, t => t < firstDuckTime),
    leadOutPoints: onDuckClock(vcrTrajectory.leadOutPoints, t => t > lastDuckTime),
    pointsCount: fusedPoints.length,
    isFullResolution: true,
    wheelTelemetryAvailable: vcrTrajectory.wheelTelemetryAvailable || hasWheelData,
    energyTelemetryAvailable: vcrTrajectory.energyTelemetryAvailable || hasEnergyData,
    sectors: vcrTrajectory.sectors
      ? {
          s1Frame: mapVcrFrameToDuckIndex(vcrTrajectory.sectors.s1Frame),
          s2Frame: mapVcrFrameToDuckIndex(vcrTrajectory.sectors.s2Frame),
        }
      : undefined,
  };
}
