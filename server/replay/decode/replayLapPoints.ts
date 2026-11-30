import { ReplayPitEvent, ReplayTrajectoryPoint } from '../../../shared/types/index.js';
import { applyGarageState } from './garageState.js';
import { RawTrajectoryPoint, isTimeInIntervals } from './replayLapBuilder.js';

type Intervals = Array<{ start: number; end: number }>;

const MAX_PLAUSIBLE_SPEED_KMH = 400;
// Beyond this gap between consecutive samples the car teleported (pit, reset): the samples
// on the other side are not a continuation of the lap.
const MAX_SAMPLE_JUMP_M = 60;

/**
 * Number(value.toFixed(digits)) without building a string per value. The scaled value is off by at
 * most one rounding step, so only a value within that of a half step can round the other way: those
 * few take toFixed. Zero returns +0 like toFixed does for -0.
 */
export function roundFixed(value: number, digits: number): number {
  if (value === 0) return 0;
  const scale = 10 ** digits;
  const scaled = value * scale;
  const rounded = Math.round(scaled);
  return Math.abs(Math.abs(scaled - rounded) - 0.5) > 1e-6 ? rounded / scale : Number(value.toFixed(digits));
}

/** A lap point's fields, in the order its objects carry them (and so the order columns are first stored in). */
export const TRAJECTORY_POINT_KEYS = [
  'x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'speedKmh', 'throttle', 'brake', 'steerYaw', 'gear', 'inPit', 'inGarage', 'isTeleport',
  'timeSec', 'tcActive', 'absActive', 'pitLimiter', 'headlights', 'rainLight', 'engineRpm', 'accelLonG', 'accelLatG', 'yawRateDeg',
  'velocityLon', 'velocityLat', 'wheelAngularSpeeds', 'suspensionDeflections', 'brakeTemps', 'wheelLoads', 'tireSlideSpeeds',
  'virtualEnergy', 'rainIntensity', 'ambientTemp', 'tireCompoundIndices',
] as const satisfies ReadonlyArray<keyof ReplayTrajectoryPoint>;

/** One lap's points as one array per field, undefined where a point has no value. */
export type TrajectoryPointColumns = { [K in (typeof TRAJECTORY_POINT_KEYS)[number]]-?: Array<ReplayTrajectoryPoint[K]> };

/**
 * Converts raw replay samples to trajectory point columns. Speed comes from the packet when it
 * decodes to a plausible value, otherwise from the distance to the previous sample. The garage
 * state comes from the driver's pit events (applyGarageState), the same way a stored lap gets it.
 * Built as columns, not point objects: a whole replay is millions of points, and the cache stores columns.
 */
export function buildTrajectoryColumns(
  samples: RawTrajectoryPoint[],
  pitIntervals: Intervals,
  driverPitEvents: ReplayPitEvent[]
): TrajectoryPointColumns {
  const n = samples.length;
  const column = <T>(): T[] => new Array<T>(n);
  const c: TrajectoryPointColumns = {
    x: column(), y: column(), z: column(), rotX: column(), rotY: column(), rotZ: column(), speedKmh: column(), throttle: column(),
    brake: column(), steerYaw: column(), gear: column(), inPit: column(), inGarage: column(), isTeleport: column(), timeSec: column(),
    tcActive: column(), absActive: column(), pitLimiter: column(), headlights: column(), rainLight: column(), engineRpm: column(),
    accelLonG: column(), accelLatG: column(), yawRateDeg: column(), velocityLon: column(), velocityLat: column(),
    wheelAngularSpeeds: column(), suspensionDeflections: column(), brakeTemps: column(), wheelLoads: column(), tireSlideSpeeds: column(),
    virtualEnergy: column(), rainIntensity: column(), ambientTemp: column(), tireCompoundIndices: column(),
  };
  const hasPitIntervals = pitIntervals.length > 0;
  for (let i = 0; i < n; i++) {
    const cur = samples[i];
    const packetSpeed = cur.speedKmhRaw;
    let rawSpeed: number;
    if (packetSpeed !== undefined && packetSpeed <= MAX_PLAUSIBLE_SPEED_KMH) {
      rawSpeed = packetSpeed;
    } else if (i > 0) {
      const prev = samples[i - 1];
      const dt = cur.sTime - prev.sTime;
      const dx = cur.x - prev.x;
      const dz = cur.z - prev.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      rawSpeed = dt > 0.005 && dist < MAX_SAMPLE_JUMP_M
        ? Math.min((dist / dt) * 3.6, MAX_PLAUSIBLE_SPEED_KMH)
        : 0;
    } else {
      rawSpeed = 0;
    }
    c.x[i] = roundFixed(cur.x, 4);
    c.y[i] = roundFixed(cur.y, 4);
    c.z[i] = roundFixed(cur.z, 4);
    // The old decoder rounded X/Z before this conversion, turning rounded -0 into
    // +0 on the second pass. Keep that output while rounding each value only once.
    c.rotX[i] = cur.rotX !== undefined ? roundFixed(cur.rotX, 4) + 0 : undefined;
    c.rotY[i] = roundFixed(cur.rotY, 4);
    c.rotZ[i] = cur.rotZ !== undefined ? roundFixed(cur.rotZ, 4) + 0 : undefined;
    c.speedKmh[i] = roundFixed(rawSpeed, 2);
    c.throttle[i] = cur.rawThrottle ?? 0;
    c.brake[i] = cur.rawBrake ?? 0;
    c.steerYaw[i] = cur.steerYaw ?? 0;
    c.gear[i] = cur.gearRaw;
    c.inPit[i] = hasPitIntervals && isTimeInIntervals(cur.sTime, pitIntervals);
    c.inGarage[i] = false;
    c.isTeleport[i] = false;
    c.timeSec[i] = roundFixed(cur.sTime, 4);
    c.tcActive[i] = cur.tcActive;
    c.absActive[i] = cur.absActive;
    c.pitLimiter[i] = cur.pitLimiter;
    c.headlights[i] = cur.headlights;
    c.rainLight[i] = cur.rainLight;
    c.engineRpm[i] = cur.engineRpm;
    c.accelLonG[i] = cur.accelLonG;
    c.accelLatG[i] = cur.accelLatG;
    c.yawRateDeg[i] = cur.yawRateDeg;
    c.velocityLon[i] = cur.velocityLon;
    c.velocityLat[i] = cur.velocityLat;
    c.wheelAngularSpeeds[i] = cur.wheelAngularSpeeds;
    c.suspensionDeflections[i] = cur.suspensionDeflections;
    c.brakeTemps[i] = cur.brakeTemps;
    c.wheelLoads[i] = cur.wheelLoads;
    c.tireSlideSpeeds[i] = cur.tireSlideSpeeds;
    c.virtualEnergy[i] = cur.virtualEnergy;
    c.rainIntensity[i] = cur.rainIntensity;
    c.ambientTemp[i] = cur.ambientTemp;
    c.tireCompoundIndices[i] = cur.tireCompoundIndices;
  }
  applyGarageState(c, driverPitEvents);
  return c;
}

/** The columns' samples at `indices` (all of them by default) as point objects, every field in TRAJECTORY_POINT_KEYS order. */
export function trajectoryPointsFromColumns(columns: TrajectoryPointColumns, indices?: readonly number[]): ReplayTrajectoryPoint[] {
  const length = indices?.length ?? columns.x.length;
  const points = new Array<ReplayTrajectoryPoint>(length);
  for (let k = 0; k < length; k++) {
    const i = indices ? indices[k] : k;
    const point: Record<string, unknown> = {};
    for (const key of TRAJECTORY_POINT_KEYS) point[key] = columns[key][i];
    points[k] = point as unknown as ReplayTrajectoryPoint;
  }
  return points;
}

/** The columns' samples at `indices` only. */
export function pickTrajectoryColumns(columns: TrajectoryPointColumns, indices: readonly number[]): TrajectoryPointColumns {
  const picked: Record<string, unknown[]> = {};
  for (const key of TRAJECTORY_POINT_KEYS) {
    const source: readonly unknown[] = columns[key];
    picked[key] = indices.map(i => source[i]);
  }
  return picked as TrajectoryPointColumns;
}

/**
 * How much recording is kept either side of a lap as sliced by the timing loop. A remote
 * driver's timing event reaches the replay late (the lap is sliced 10-15 m after the line at
 * racing speed); the padding lets the lap be cut exactly at the line once the samples are
 * projected on the track (see server/tracks/lapLineCut.ts).
 */
export const LAP_EDGE_PADDING_SEC = 2;

const timeOf = (p: ReplayTrajectoryPoint) => p.timeSec ?? NaN;
// Times are stored to 0.01 s, so two consecutive samples can share one: only going back in
// time or a teleport breaks the recording.
const isContinuous = (a: ReplayTrajectoryPoint, b: ReplayTrajectoryPoint) =>
  timeOf(b) >= timeOf(a) && Math.hypot(b.x - a.x, b.z - a.z) < MAX_SAMPLE_JUMP_M;

/**
 * The recording within LAP_EDGE_PADDING_SEC before and after a lap, taken from the laps either
 * side of it (the end of the previous lap is the run-up to this one's start line), stopping at a
 * teleport or a gap in time.
 */
export function lapEdgesFromNeighbours(
  lap: ReplayTrajectoryPoint[],
  previous: ReplayTrajectoryPoint[] | undefined,
  next: ReplayTrajectoryPoint[] | undefined
): { leadIn: ReplayTrajectoryPoint[]; leadOut: ReplayTrajectoryPoint[] } {
  const first = lap[0];
  const last = lap[lap.length - 1];
  if (!first || !last) return { leadIn: [], leadOut: [] };

  const leadIn: ReplayTrajectoryPoint[] = [];
  let after = first;
  const prior = previous ?? [];
  for (let i = prior.length - 1; i >= 0; i--) {
    const p = prior[i];
    if (timeOf(p) >= timeOf(first)) continue;
    if (timeOf(first) - timeOf(p) > LAP_EDGE_PADDING_SEC || !isContinuous(p, after)) break;
    leadIn.unshift(p);
    after = p;
  }
  const leadOut: ReplayTrajectoryPoint[] = [];
  let before = last;
  for (const p of next ?? []) {
    if (timeOf(p) <= timeOf(last)) continue;
    if (timeOf(p) - timeOf(last) > LAP_EDGE_PADDING_SEC || !isContinuous(before, p)) break;
    leadOut.push(p);
    before = p;
  }
  return { leadIn, leadOut };
}
