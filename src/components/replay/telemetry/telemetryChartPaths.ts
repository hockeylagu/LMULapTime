import type { TelemetryChartPathsResult } from './telemetryChartTypes.js';
import type { TelemetryChannelId } from './presets/telemetryPresets.js';
import { ReplayTrajectoryPoint } from '../../../../shared/types/index.js';
import { BaselineChartSample, InterpolatedPoint, PointComparison } from '../../../utils/replayComparison.js';
import {
  appendScalarPoint, buildDeltaGradientStops, computeChartBounds, computeDeltaScale, DeltaTrace, emptyChartPaths, emptyScalarTraces, FlagBands, selectScalarTraces,
} from './telemetryChartPathBuilders.js';

// Neutral (0) and reverse (-1) are clamped to 1 since this chart's Y-scale only spans
// forward gears 1..maxGear.
function resolveGear(p: ReplayTrajectoryPoint, maxGear: number = 7): number {
  return Math.min(maxGear, Math.max(1, p.gear ?? 1));
}

import {
  computeCornerExtrema,
  createCornerChannelBuilders,
  appendCornerPoint,
  emptyCornerExtrema,
  selectWheelTraces,
} from './telemetryCornerChartPaths.js';

const closed = (path: string): string => (path ? `${path} L 1000 95 L 0 95 Z` : '');
const closedOnCentre = (path: string): string => (path ? `${path} L 1000 50 L 0 50 Z` : '');

export function computeTelemetryChartPaths(
  points: ReplayTrajectoryPoint[],
  pointComparisons: PointComparison[],
  viewStart: number,
  viewEnd: number,
  // The strip's x-axis distances (same frame as the cursor and sector lines), one per point.
  distances: number[],
  // The baseline lap's own samples on that axis (computeBaselineChartSamples). Without them the
  // baseline traces are read at the primary's samples.
  baselineSamples?: BaselineChartSample[],
  // When provided, only SVG paths for visible channels are constructed; omitted builds all channels.
  activeChannels?: readonly TelemetryChannelId[]
): TelemetryChartPathsResult {
  if (points.length === 0) return emptyChartPaths();

  const activeSet = activeChannels ? new Set(activeChannels) : undefined;
  const scalarTraces = selectScalarTraces(activeSet);
  const wheelTraces = selectWheelTraces(activeSet);
  const includeGear = !activeSet || activeSet.has('gear');
  const includeDelta = !activeSet || activeSet.has('delta');
  const includeSteerForce = !activeSet || activeSet.has('steer-force');
  const includeWheelSlip = !activeSet || activeSet.has('wheel-slip');
  const includeAnyWheel = wheelTraces.length > 0 || includeWheelSlip;

  const bounds = computeChartBounds(points, pointComparisons, baselineSamples);
  const cornerExtrema = wheelTraces.length > 0 ? computeCornerExtrema(points, pointComparisons, bounds.maxSpd) : emptyCornerExtrema();

  const distStart = distances[viewStart] ?? 0;
  const distEnd = distances[viewEnd] ?? distStart;
  const distSpan = Math.max(1e-6, distEnd - distStart);
  const xForIndex = (i: number): number => ((distances[i] - distStart) / distSpan) * 1000;

  const primary = emptyScalarTraces();
  const baseline = emptyScalarTraces();
  const cornerBuilders = createCornerChannelBuilders();
  const bCornerBuilders = createCornerChannelBuilders();
  const { maxDelta, rates } = includeDelta
    ? computeDeltaScale(points, pointComparisons, viewStart, viewEnd)
    : { maxDelta: 1.0, rates: new Map<number, number>() };
  const delta = new DeltaTrace(maxDelta);
  const holdStill = new FlagBands(), counterSteer = new FlagBands();

  // Baseline traces, one sample at a time (x in 0-1000 view units).
  const appendBaseline = (bp: InterpolatedPoint, prevBp: InterpolatedPoint, x: number, isFirst: boolean): void => {
    appendScalarPoint(baseline, bp, resolveGear(bp, bounds.maxGear), resolveGear(prevBp, bounds.maxGear), x, isFirst, bounds, scalarTraces, includeGear);
    if (includeAnyWheel) appendCornerPoint(bCornerBuilders, bp, x, isFirst, cornerExtrema, wheelTraces, includeWheelSlip);
  };

  for (let i = viewStart; i <= viewEnd; i++) {
    const p = points[i];
    const x = xForIndex(i);
    const isFirst = i === viewStart;

    // Neutral and reverse are clamped to 1: the chart's gear scale spans forward gears only.
    appendScalarPoint(primary, p, resolveGear(p, bounds.maxGear), i > 0 ? resolveGear(points[i - 1], bounds.maxGear) : 0, x, isFirst, bounds, scalarTraces, includeGear);
    if (includeAnyWheel) appendCornerPoint(cornerBuilders, p, x, isFirst, cornerExtrema, wheelTraces, includeWheelSlip);
    if (includeSteerForce) {
      holdStill.push(p.steerHoldStill === true, x);
      counterSteer.push(p.passiveCounterSteer === true, x);
    }

    const comp = pointComparisons[i];
    if (comp) {
      if (!baselineSamples) appendBaseline(comp.baseline, pointComparisons[i - 1]?.baseline || comp.baseline, x, isFirst);
      if (includeDelta) delta.push(comp.deltaTimeSec, x, isFirst, rates.get(i) ?? 0);
    }
  }

  if (baselineSamples) {
    // The visible samples plus one on each side, so the lines run to the view's edges.
    let from = baselineSamples.findIndex(sample => sample.distance >= distStart);
    if (from < 0) from = baselineSamples.length;
    let to = from;
    while (to < baselineSamples.length && baselineSamples[to].distance <= distEnd) to++;
    const lo = Math.max(0, from - 1);
    const hi = Math.min(baselineSamples.length - 1, to);
    for (let j = lo; j <= hi && baselineSamples.length > 0; j++) {
      const x = ((baselineSamples[j].distance - distStart) / distSpan) * 1000;
      appendBaseline(baselineSamples[j].point, baselineSamples[j - 1]?.point ?? baselineSamples[j].point, x, j === lo);
    }
  }

  const { bt, sp, ws, tp, tw, tt, wsl } = cornerBuilders;
  const { bt: bBt, sp: bSp, ws: bWs, tp: bTp, tw: bTw, tt: bTt, wsl: bWsl } = bCornerBuilders;

  return {
    speedPath: primary.spd,
    maxSpeed: bounds.maxSpd,
    throttlePath: primary.thr,
    throttleArea: `${primary.thr} L 1000 95 L 0 95 Z`,
    brakePath: primary.brk,
    brakeArea: `${primary.brk} L 1000 95 L 0 95 Z`,
    steerPath: primary.str,
    gearPath: primary.gr,
    maxGear: bounds.maxGear,
    baselineSpeedPath: baseline.spd,
    baselineThrottlePath: baseline.thr,
    baselineBrakePath: baseline.brk,
    baselineSteerPath: baseline.str,
    baselineGearPath: baseline.gr,
    deltaTimePath: delta.path,
    deltaTimeArea: delta.area,
    deltaGainArea: delta.gainArea,
    deltaLossArea: delta.lossArea,
    deltaGradientStops: includeDelta ? buildDeltaGradientStops(pointComparisons, rates, viewStart, viewEnd, xForIndex) : [],
    maxDeltaSec: maxDelta,
    rpmPath: primary.rpm,
    rpmArea: closed(primary.rpm),
    baselineRpmPath: baseline.rpm,
    maxRpm: bounds.maxRpm,
    brakeTempsPaths: bt,
    baselineBrakeTempsPaths: bBt,
    hasBrakeTemps: cornerExtrema.hasBrakeTemps,
    maxBrakeTemp: cornerExtrema.maxBrakeTemp,
    suspPosPaths: sp,
    baselineSuspPosPaths: bSp,
    hasSuspPos: cornerExtrema.hasSuspPos,
    minSuspPos: cornerExtrema.minSuspPos,
    maxSuspPos: cornerExtrema.maxSuspPos,
    wheelSpeedsPaths: ws,
    baselineWheelSpeedsPaths: bWs,
    hasWheelSpeeds: cornerExtrema.hasWheelSpeeds,
    maxWheelSpeed: cornerExtrema.maxWheelSpeed,
    wheelSlipPaths: wsl,
    baselineWheelSlipPaths: bWsl,
    hasWheelSlip: points.some(p => p.wheelSlip !== undefined),
    tirePressuresPaths: tp,
    baselineTirePressuresPaths: bTp,
    hasTirePressures: cornerExtrema.hasTirePressures,
    minTirePressure: cornerExtrema.minTirePressure,
    maxTirePressure: cornerExtrema.maxTirePressure,
    tireWearPaths: tw,
    baselineTireWearPaths: bTw,
    hasTireWear: cornerExtrema.hasTireWear,
    minTireWear: cornerExtrema.minTireWear,
    maxTireWear: cornerExtrema.maxTireWear,
    tireTempsPaths: tt,
    baselineTireTempsPaths: bTt,
    hasTireTemps: cornerExtrema.hasTireTemps,
    minTireTemp: cornerExtrema.minTireTemp,
    maxTireTemp: cornerExtrema.maxTireTemp,
    lateralOffsetPath: primary.lat,
    baselineLateralOffsetPath: baseline.lat,
    hasLateralOffset: points.some(p => p.lateralOffsetM !== undefined),
    accelLatPath: primary.accLat,
    baselineAccelLatPath: baseline.accLat,
    accelLonPath: primary.accLon,
    baselineAccelLonPath: baseline.accLon,
    accelTotalPath: primary.accTot,
    accelTotalArea: closed(primary.accTot),
    baselineAccelTotalPath: baseline.accTot,
    slipAnglePath: primary.slipAng,
    baselineSlipAnglePath: baseline.slipAng,
    understeerPath: primary.uSteer,
    baselineUndersteerPath: baseline.uSteer,
    understeerArea: closedOnCentre(primary.uSteerPos),
    oversteerArea: closedOnCentre(primary.uSteerNeg),
    steerForcePath: primary.force,
    baselineSteerForcePath: baseline.force,
    holdStillBands: holdStill.finish(),
    counterSteerBands: counterSteer.finish(),
    hasSteerForce: points.some(p => p.driverForcePct !== undefined),
    tireSlipPath: primary.tireSlp,
    tireSlipArea: closed(primary.tireSlp),
    baselineTireSlipPath: baseline.tireSlp,
    yawRatePath: primary.yawRt,
    baselineYawRatePath: baseline.yawRt,
    fuelPath: primary.fuel,
    fuelArea: closed(primary.fuel),
    baselineFuelPath: baseline.fuel,
    hasFuel: points.some(p => p.fuel !== undefined),
    maxFuel: bounds.maxFuel,
    virtualEnergyPath: primary.ve,
    virtualEnergyArea: closed(primary.ve),
    baselineVirtualEnergyPath: baseline.ve,
    hasVirtualEnergy: points.some(p => p.virtualEnergy !== undefined),
    socPath: primary.soc,
    socArea: closed(primary.soc),
    baselineSocPath: baseline.soc,
    hasSoc: points.some(p => p.soc !== undefined),
    regenRatePath: primary.regen,
    regenRateArea: closed(primary.regen),
    baselineRegenRatePath: baseline.regen,
    hasRegenRate: points.some(p => p.regenRate !== undefined),
    maxRegen: bounds.maxRegen,
  };
}
