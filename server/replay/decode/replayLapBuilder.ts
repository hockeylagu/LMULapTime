import { ReplayLapSummary, ReplayPitEvent } from '../../../shared/types/index.js';

export interface RawTrajectoryPoint {
  sTime: number;
  x: number;
  y: number;
  z: number;
  rotX?: number;
  rotY: number;
  rotZ?: number;
  steerYaw?: number;
  rawThrottle?: number;
  rawBrake?: number;
  tcActive?: boolean;
  absActive?: boolean;
  pitLimiter?: boolean;
  headlights?: boolean;
  rainLight?: boolean;
  gearRaw?: number;
  speedKmhRaw?: number;
  /** Measured motion in ISO 8855 vehicle axes (replayPose.ts poseMotion). */
  accelLonG?: number;
  accelLatG?: number;
  yawRateDeg?: number;
  velocityLon?: number;
  velocityLat?: number;
  engineRpm?: number;
  /** Wheel angular speed, rad/s, negative when turning backwards (FL, FR, RL, RR). */
  wheelAngularSpeeds?: [number, number, number, number];
  /** Suspension deflection, metres (FL, FR, RL, RR). */
  suspensionDeflections?: [number, number, number, number];
  /** Brake temperatures, °C (FL, FR, RL, RR). */
  brakeTemps?: [number, number, number, number];
  /** Vertical wheel load, N, in 1 kN steps (FL, FR, RL, RR). */
  wheelLoads?: [number, number, number, number];
  /** Tyre sliding speed over the road, m/s (FL, FR, RL, RR). */
  tireSlideSpeeds?: [number, number, number, number];
  virtualEnergy?: number;
  rainIntensity?: number;
  ambientTemp?: number;
  tireCompoundIndices?: [number, number, number, number];
}

export interface VcrTimingEvent {
  sTime: number;
  drv: number;
  splitSec: number;
  sector: number;
  lapIdx: number;
}

export interface DetectedLapInternal {
  lapNumber: number;
  startIdx: number;
  endIdx: number;
  lapTimeSec: number;
  startTimeSec?: number;
  lapDistMeters: number;
  s1Sec: number;
  s2Sec: number;
  s3Sec: number;
  s1Idx: number;
  s2Idx: number;
  isOutLap: boolean;
  isPitStop?: boolean;
  isBest: boolean;
  isValid?: boolean;
}

export interface LapDetectionResult {
  detectedLaps: DetectedLapInternal[];
  cumDist: number[];
  pitIntervals: Array<{ start: number; end: number }>;
  lapsSummary: ReplayLapSummary[];
}

/**
 * Computes cumulative distance along the vehicle path, ignoring teleport anomalies (>200m per step).
 */
export function calculateCumulativeDistance(rawPts: RawTrajectoryPoint[]): number[] {
  const cumDist: number[] = [0];
  for (let i = 1; i < rawPts.length; i++) {
    cumDist.push(cumDist[cumDist.length - 1] + replayDistanceStep(rawPts[i - 1], rawPts[i]));
  }
  return cumDist;
}

export function isTimeInIntervals(t: number, intervals: Array<{ start: number; end: number }>): boolean {
  for (const inv of intervals) {
    if (t >= inv.start && t <= inv.end) return true;
  }
  return false;
}

/**
 * Pit-lane intervals from recorded replay pit events (garage stays: see garageState.ts).
 */
export function buildPitIntervals(targetPitEvents: ReplayPitEvent[]): Array<{ start: number; end: number }> {
  const pitIntervals: Array<{ start: number; end: number }> = [];
  for (let p = 0; p < targetPitEvents.length; p++) {
    const ev = targetPitEvents[p];
    // Pit lane entries (code 34)
    if (ev.code === 34) {
      const nextPitExit = targetPitEvents.slice(p + 1).find(e => e.code === 32);
      pitIntervals.push({
        start: ev.timeSec,
        end: nextPitExit ? nextPitExit.timeSec : ev.timeSec + 120,
      });
    }
  }

  return pitIntervals;
}

const isValidSplit = (v?: number) => typeof v === 'number' && isFinite(v) && v > 0 && v < 1800;

/**
 * Detects laps and 3 sectors per lap from simulation timing loops and telemetry points.
 */
export function detectLapsFromTelemetry(
  rawPts: RawTrajectoryPoint[],
  vcrTimingEvents: VcrTimingEvent[],
  targetSlot: number | undefined,
  replayPitEvents: ReplayPitEvent[],
  maxPoints: number,
): LapDetectionResult {
  const cumDist = calculateCumulativeDistance(rawPts);
  let detectedLaps: DetectedLapInternal[] = [];
  const targetPitEvents = targetSlot !== undefined ? replayPitEvents.filter(e => e.driverSlot === targetSlot) : [];
  const pitIntervals = buildPitIntervals(targetPitEvents);

  const targetTimings = targetSlot !== undefined ? vcrTimingEvents.filter(e => e.drv === targetSlot) : [];
  const finishTimings = targetTimings.filter(e => e.sector === 0).sort((a, b) => a.lapIdx - b.lapIdx);

  if (finishTimings.length >= 1 && rawPts.length >= 2) {


    for (let i = 0; i < finishTimings.length; i++) {
      const ft = finishTimings[i];
      const lapNumber = ft.lapIdx + 1;
      const finishTime = ft.sTime;
      const startTime = i === 0
        ? (ft.splitSec > 0 ? ft.sTime - ft.splitSec : rawPts[0].sTime)
        : finishTimings[i - 1].sTime;
      const lapTimeSec = ft.splitSec > 0 ? Number(ft.splitSec.toFixed(3)) : Number((finishTime - startTime).toFixed(3));

      const startIdx = closestReplaySample(rawPts, startTime);
      const endIdx = closestReplaySample(rawPts, finishTime);
      const lapDist = cumDist[endIdx] - cumDist[startIdx];

      const s1Ev = targetTimings.find(e => e.lapIdx === ft.lapIdx && e.sector === 1);
      const s2Ev = targetTimings.find(e => e.lapIdx === ft.lapIdx && e.sector === 2);

      // Skip aborted/incomplete session flush events
      if (ft.splitSec <= 0 && (!s1Ev || lapTimeSec < 20) && i > 0) {
        continue;
      }
      let s1Sec: number;
      let s2Sec: number;
      let s3Sec: number;
      let s1Idx = startIdx;
      let s2Idx = startIdx;

      if (s1Ev && isValidSplit(s1Ev.splitSec)) {
        s1Sec = Number(s1Ev.splitSec.toFixed(3));
        s1Idx = closestReplaySample(rawPts, s1Ev.sTime);
      } else if (s1Ev && s1Ev.sTime > startTime && (s1Ev.sTime - startTime) < lapTimeSec) {
        s1Idx = closestReplaySample(rawPts, s1Ev.sTime);
        s1Sec = Number((s1Ev.sTime - startTime).toFixed(3));
      } else {
        const s1TargetDist = cumDist[startIdx] + lapDist * 0.3333;
        while (s1Idx < endIdx && cumDist[s1Idx] < s1TargetDist) s1Idx++;
        s1Sec = Number((rawPts[s1Idx].sTime - rawPts[startIdx].sTime).toFixed(3));
      }

      if (s1Ev && s2Ev && isValidSplit(s1Ev.splitSec) && isValidSplit(s2Ev.splitSec) && s2Ev.splitSec > s1Ev.splitSec && (s2Ev.splitSec - s1Ev.splitSec) < lapTimeSec) {
        s2Sec = Number((s2Ev.splitSec - s1Ev.splitSec).toFixed(3));
        s2Idx = closestReplaySample(rawPts, s2Ev.sTime);
      } else if (s2Ev && s1Ev && s2Ev.sTime > s1Ev.sTime && (s2Ev.sTime - s1Ev.sTime) < lapTimeSec) {
        s2Idx = closestReplaySample(rawPts, s2Ev.sTime);
        s2Sec = Number((s2Ev.sTime - s1Ev.sTime).toFixed(3));
      } else if (s2Ev && s2Ev.sTime > startTime && (s2Ev.sTime - startTime) < lapTimeSec && (s2Ev.sTime - startTime) > s1Sec) {
        s2Idx = closestReplaySample(rawPts, s2Ev.sTime);
        s2Sec = Number((s2Ev.sTime - startTime - s1Sec).toFixed(3));
      } else {
        s2Idx = s1Idx;
        const s2TargetDist = cumDist[startIdx] + lapDist * 0.6667;
        while (s2Idx < endIdx && cumDist[s2Idx] < s2TargetDist) s2Idx++;
        s2Sec = Number((rawPts[s2Idx].sTime - rawPts[s1Idx].sTime).toFixed(3));
      }

      if (s2Ev && isValidSplit(ft.splitSec) && isValidSplit(s2Ev.splitSec) && ft.splitSec > s2Ev.splitSec && (ft.splitSec - s2Ev.splitSec) < lapTimeSec) {
        s3Sec = Number((ft.splitSec - s2Ev.splitSec).toFixed(3));
      } else if (s2Ev && finishTime > s2Ev.sTime && (finishTime - s2Ev.sTime) < lapTimeSec) {
        s3Sec = Number((finishTime - s2Ev.sTime).toFixed(3));
      } else if (lapTimeSec > s1Sec + s2Sec && (lapTimeSec - s1Sec - s2Sec) > 0) {
        s3Sec = Number((lapTimeSec - s1Sec - s2Sec).toFixed(3));
      } else {
        s3Sec = Number((rawPts[endIdx].sTime - rawPts[s2Idx].sTime).toFixed(3));
      }

      const isValid = ft.splitSec > 0;
      const isOutLap = i === 0 || Boolean(rawPts[startIdx]?.pitLimiter)
        || isTimeInIntervals(startTime, pitIntervals);
      let hasPitLimiter = false;
      for (let k = startIdx; k <= endIdx; k++) {
        if (rawPts[k].pitLimiter) { hasPitLimiter = true; break; }
      }
      const isPitStop = targetPitEvents.some(event => event.code === 34 && event.timeSec >= startTime && event.timeSec < finishTime)
        || hasPitLimiter;

      detectedLaps.push({
        lapNumber,
        startIdx,
        endIdx,
        lapTimeSec,
        startTimeSec: startTime,
        lapDistMeters: Math.round(lapDist),
        s1Sec,
        s2Sec,
        s3Sec,
        s1Idx,
        s2Idx,
        isOutLap,
        isPitStop,
        isBest: false,
        isValid,
      });
    }

    // Check if vehicle continued on track after last finish event and completed sectors
    if (finishTimings.length > 0 && rawPts.length > 0) {
      const lastFt = finishTimings[finishTimings.length - 1];
      const lastStartIdx = closestReplaySample(rawPts, lastFt.sTime);
      const finalIdx = rawPts.length - 1;
      const inProgressDist = cumDist[finalIdx] - cumDist[lastStartIdx];
      const inProgressTime = rawPts[finalIdx].sTime - lastFt.sTime;

      if (inProgressTime > 15 && inProgressDist > 600) {
        const s1Ev = targetTimings.find(e => e.lapIdx === lastFt.lapIdx + 1 && e.sector === 1);
        const s2Ev = targetTimings.find(e => e.lapIdx === lastFt.lapIdx + 1 && e.sector === 2);
        let s1Sec = 0;
        let s2Sec = 0;
        let s3Sec = 0;
        let s1Idx = lastStartIdx;
        let s2Idx = lastStartIdx;

        if (s1Ev && s1Ev.splitSec > 0) {
          s1Sec = Number(s1Ev.splitSec.toFixed(3));
          s1Idx = closestReplaySample(rawPts, s1Ev.sTime);
        } else if (s1Ev && s1Ev.sTime > lastFt.sTime) {
          s1Idx = closestReplaySample(rawPts, s1Ev.sTime);
          s1Sec = Number((s1Ev.sTime - lastFt.sTime).toFixed(3));
        } else {
          const s1TargetDist = cumDist[lastStartIdx] + inProgressDist * 0.3333;
          while (s1Idx < finalIdx && cumDist[s1Idx] < s1TargetDist) s1Idx++;
          s1Sec = Number((rawPts[s1Idx].sTime - lastFt.sTime).toFixed(3));
        }

        if (s2Ev && s1Ev && s2Ev.splitSec > s1Ev.splitSec && s1Ev.splitSec > 0) {
          s2Sec = Number((s2Ev.splitSec - s1Ev.splitSec).toFixed(3));
          s2Idx = closestReplaySample(rawPts, s2Ev.sTime);
        } else if (s2Ev && s1Ev && s2Ev.sTime > s1Ev.sTime) {
          s2Idx = closestReplaySample(rawPts, s2Ev.sTime);
          s2Sec = Number((s2Ev.sTime - s1Ev.sTime).toFixed(3));
        } else {
          s2Idx = s1Idx;
          const s2TargetDist = cumDist[lastStartIdx] + inProgressDist * 0.6667;
          while (s2Idx < finalIdx && cumDist[s2Idx] < s2TargetDist) s2Idx++;
          s2Sec = Number((rawPts[s2Idx].sTime - rawPts[s1Idx].sTime).toFixed(3));
        }

        s3Sec = Number((rawPts[finalIdx].sTime - rawPts[s2Idx].sTime).toFixed(3));

        detectedLaps.push({
          lapNumber: lastFt.lapIdx + 2,
          startIdx: lastStartIdx,
          endIdx: finalIdx,
          lapTimeSec: Number(inProgressTime.toFixed(3)),
          startTimeSec: lastFt.sTime,
          lapDistMeters: Math.round(inProgressDist),
          s1Sec,
          s2Sec,
          s3Sec,
          s1Idx,
          s2Idx,
          isOutLap: Boolean(rawPts[lastStartIdx]?.pitLimiter),
          isBest: false,
          isValid: false,
        });
      }
    }

    markBestReplayLap(detectedLaps);
  }

  if (detectedLaps.length === 0) {
    const startIdx = 0;
    const endIdx = Math.max(0, rawPts.length - 1);
    const lapDist = cumDist.length > 0 ? cumDist[endIdx] - cumDist[startIdx] : 0;
    const s1TargetDist = (cumDist[startIdx] || 0) + lapDist * 0.3333;
    const s2TargetDist = (cumDist[startIdx] || 0) + lapDist * 0.6667;
    let s1Idx = startIdx;
    while (s1Idx < endIdx && cumDist[s1Idx] < s1TargetDist) s1Idx++;
    let s2Idx = s1Idx;
    while (s2Idx < endIdx && cumDist[s2Idx] < s2TargetDist) s2Idx++;

    detectedLaps = [{
      lapNumber: 1,
      startIdx,
      endIdx,
      lapTimeSec: rawPts.length > 0 ? Number((rawPts[endIdx].sTime - rawPts[startIdx].sTime).toFixed(3)) : 0,
      lapDistMeters: Math.round(lapDist),
      s1Sec: rawPts.length > 0 ? Number((rawPts[s1Idx].sTime - rawPts[startIdx].sTime).toFixed(3)) : 0,
      s2Sec: rawPts.length > 0 ? Number((rawPts[s2Idx].sTime - rawPts[s1Idx].sTime).toFixed(3)) : 0,
      s3Sec: rawPts.length > 0 ? Number((rawPts[endIdx].sTime - rawPts[s2Idx].sTime).toFixed(3)) : 0,
      s1Idx,
      s2Idx,
      isOutLap: false,
      isBest: false,
    }];
  }

  const lapsSummary: ReplayLapSummary[] = detectedLaps.map(l => {
    const rawCount = Math.max(0, l.endIdx - l.startIdx + 1);
    const frameCount = maxPoints > 0 ? Math.min(rawCount, maxPoints) : rawCount;
    return {
      lapNumber: l.lapNumber,
      lapTimeSec: l.lapTimeSec,
      lapDistMeters: l.lapDistMeters,
      s1Sec: l.s1Sec,
      s2Sec: l.s2Sec,
      s3Sec: l.s3Sec,
      isOutLap: l.isOutLap,
      isPitStop: l.isPitStop,
      isBest: l.isBest,
      isValid: l.isValid ?? !l.isOutLap,
      startFrame: 0,
      endFrame: frameCount,
    };
  });

  return {
    detectedLaps,
    cumDist,
    pitIntervals,
    lapsSummary,
  };
}

/** Selects the clean flying pool, falling back to valid laps when none are flying. */
function markBestReplayLap(laps: Array<Pick<DetectedLapInternal, 'isValid' | 'isPitStop' | 'isOutLap' | 'lapTimeSec' | 'lapNumber' | 'isBest'>>): void {
  const validLaps = laps.filter(l => l.isValid && !l.isPitStop && l.lapTimeSec > 30);
  const validFlying = validLaps.filter(l => !l.isOutLap);
  const pool = validFlying.length > 0 ? validFlying : validLaps;
  let minTime = Infinity;
  let bestLapNumber = pool[0]?.lapNumber;
  for (const l of pool) {
    if (l.lapTimeSec < minTime) {
      minTime = l.lapTimeSec;
      bestLapNumber = l.lapNumber;
    }
  }
  laps.forEach(l => {
    l.isBest = l.lapNumber === bestLapNumber;
  });
}

function replayDistanceStep(previous: Pick<RawTrajectoryPoint, 'x' | 'z'>, current: Pick<RawTrajectoryPoint, 'x' | 'z'>): number {
  const distance = Math.hypot(current.x - previous.x, current.z - previous.z);
  return distance < 200 ? distance : 0;
}

function closestReplaySample(rawPts: ReadonlyArray<Pick<RawTrajectoryPoint, 'sTime'>>, sTime: number): number {
  let low = 0;
  let high = rawPts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (rawPts[mid].sTime < sTime) low = mid + 1;
    else high = mid - 1;
  }
  if (low >= rawPts.length) return rawPts.length - 1;
  if (low === 0) return 0;
  return Math.abs(rawPts[low].sTime - sTime) < Math.abs(rawPts[low - 1].sTime - sTime) ? low : low - 1;
}
