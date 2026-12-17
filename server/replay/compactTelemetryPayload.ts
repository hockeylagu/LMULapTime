import type { ReplayTrajectoryData, ReplayTrajectoryPoint } from '../../shared/types/index.js';
import type { WheelSlipRatios } from '../../shared/types/liveEvidence.js';

const r2 = (v: number): number => Math.round(v * 100) / 100;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const r4n = (v: number | null): number | null => (v === null ? null : Math.round(v * 10000) / 10000);

type Quad = [number, number, number, number];
const r1Quad = (q: Quad | undefined): Quad | undefined =>
  q ? [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10, Math.round(q[2] * 10) / 10, Math.round(q[3] * 10) / 10] : undefined;
const r2Quad = (q: Quad | undefined): Quad | undefined =>
  q ? [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100, Math.round(q[2] * 100) / 100, Math.round(q[3] * 100) / 100] : undefined;

const FALSE_OMITTED_FLAGS = [
  'isTeleport', 'pitLimiter', 'inPit', 'inGarage', 'tcActive', 'absActive', 'headlights', 'rainLight',
] as const satisfies ReadonlyArray<keyof ReplayTrajectoryPoint>;

function compactPoint(p: ReplayTrajectoryPoint): ReplayTrajectoryPoint {
  const out: ReplayTrajectoryPoint = { ...p };
  for (const flag of FALSE_OMITTED_FLAGS) {
    if (out[flag] === false) delete out[flag];
  }
  if (out.speedKmh !== undefined) out.speedKmh = r2(out.speedKmh);
  if (out.throttle !== undefined) out.throttle = r2(out.throttle);
  if (out.brake !== undefined) out.brake = r2(out.brake);
  if (out.steerYaw !== undefined) out.steerYaw = r2(out.steerYaw);
  if (out.brakeBiasRear !== undefined) out.brakeBiasRear = r2(out.brakeBiasRear);
  if (out.driverForcePct !== undefined) out.driverForcePct = r2(out.driverForcePct);
  if (out.steerTorqueNm !== undefined) out.steerTorqueNm = r2(out.steerTorqueNm);
  if (out.accelLatG !== undefined) out.accelLatG = r3(out.accelLatG);
  if (out.accelLonG !== undefined) out.accelLonG = r3(out.accelLonG);
  if (out.velocityLon !== undefined) out.velocityLon = r3(out.velocityLon);
  if (out.velocityLat !== undefined) out.velocityLat = r3(out.velocityLat);
  if (out.yawRateDeg !== undefined) out.yawRateDeg = r3(out.yawRateDeg);
  if (out.slipAngleDeg !== undefined) out.slipAngleDeg = r3(out.slipAngleDeg);
  if (out.stationM !== undefined) out.stationM = r3(out.stationM);
  if (out.lateralOffsetM !== undefined) out.lateralOffsetM = r3(out.lateralOffsetM);
  if (typeof out.leftRoadDistanceM === 'number') out.leftRoadDistanceM = r3(out.leftRoadDistanceM);
  if (typeof out.rightRoadDistanceM === 'number') out.rightRoadDistanceM = r3(out.rightRoadDistanceM);
  if (out.fuel !== undefined) out.fuel = r3(out.fuel);
  if (out.virtualEnergy !== undefined) out.virtualEnergy = r3(out.virtualEnergy);
  if (out.soc !== undefined) out.soc = r3(out.soc);
  if (out.regenRate !== undefined) out.regenRate = r3(out.regenRate);
  if (out.tirePressures !== undefined) out.tirePressures = r1Quad(out.tirePressures);
  if (out.brakeTemps !== undefined) out.brakeTemps = r1Quad(out.brakeTemps);
  if (out.tireTemps !== undefined) out.tireTemps = r1Quad(out.tireTemps);
  if (out.wheelSpeeds !== undefined) out.wheelSpeeds = r2Quad(out.wheelSpeeds);
  if (out.wheelAngularSpeeds !== undefined) out.wheelAngularSpeeds = r2Quad(out.wheelAngularSpeeds);
  if (out.rideHeight !== undefined) out.rideHeight = r2Quad(out.rideHeight);
  if (out.tireWear !== undefined) out.tireWear = r2Quad(out.tireWear);
  if (out.wheelSlip !== undefined) {
    const r = out.wheelSlip.ratios;
    const ratios: WheelSlipRatios = [r4n(r[0]), r4n(r[1]), r4n(r[2]), r4n(r[3])];
    out.wheelSlip = { ...out.wheelSlip, ratios };
  }
  return out;
}

/**
 * Strips default-false booleans and trims excess floating-point digits on wire telemetry points
 * without changing the ReplayTrajectoryData contract.
 */
export function compactTrajectoryForTransport(trajectory: ReplayTrajectoryData): ReplayTrajectoryData {
  return { ...trajectory, points: trajectory.points.map(compactPoint) };
}
