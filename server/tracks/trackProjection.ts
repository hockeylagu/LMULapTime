import { ReplayTrajectoryPoint } from '../../shared/types/index.js';

/** A closed centre line as flat per-segment arrays: segment k runs from point k to point k + 1 (the last back to 0). */
export interface CenterlineSpatialIndex {
  pointX: Float64Array;
  pointZ: Float64Array;
  segmentLengths: Float64Array;
  cumulativeStations: Float64Array;
  tangentX: Float64Array;
  tangentZ: Float64Array;
  normalX: Float64Array;
  normalZ: Float64Array;
  totalLengthM: number;
}

/** A station step backwards up to this is centreline noise, not penalised. */
const CONTINUITY_BACK_SLACK_M = 0.5;
/** Free station advance beyond the stretched distance driven. */
const CONTINUITY_FORWARD_SLACK_M = 2;
/** How much faster than the car the station may advance (inside of a tight corner). */
const CONTINUITY_STRETCH = 3;
/** Samples further apart than this are a teleport: no continuity is enforced across them. */
const CONTINUITY_MAX_STEP_M = 60;
/** The local search window around the last matched segment: racing cars mostly move forward. */
const LOOKBACK = 8;
const LOOKAHEAD = 30;
/** Score margin a skipped segment must lose by, well above the rounding of the bound. */
const PRUNE_MARGIN = 1e-4;

/** Number(value.toFixed(2)) without the string, falling back to toFixed where the two could round differently. */
function round2(value: number): number {
  if (value === 0) return 0;
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  return Math.abs(Math.abs(scaled - rounded) - 0.5) > 1e-6 ? rounded / 100 : Number(value.toFixed(2));
}

export interface ProjectedTrajectory {
  stations: number[];
  lateralOffsets: number[];
  trackLengthM: number;
}

/**
 * Pre-computes segment lengths, cumulative stations, unit tangents, and unit normals
 * for a closed 2D circuit centerline.
 */
export function buildCenterlineSpatialIndex(centerline: Array<[number, number]>): CenterlineSpatialIndex {
  const m = centerline.length;
  const index: CenterlineSpatialIndex = {
    pointX: new Float64Array(m),
    pointZ: new Float64Array(m),
    segmentLengths: new Float64Array(m < 2 ? 0 : m),
    cumulativeStations: new Float64Array(m < 2 ? 0 : m),
    tangentX: new Float64Array(m < 2 ? 0 : m),
    tangentZ: new Float64Array(m < 2 ? 0 : m),
    normalX: new Float64Array(m < 2 ? 0 : m),
    normalZ: new Float64Array(m < 2 ? 0 : m),
    totalLengthM: 0,
  };
  for (let i = 0; i < m; i++) {
    index.pointX[i] = centerline[i][0];
    index.pointZ[i] = centerline[i][1];
  }
  if (m < 2) return index;

  let runningDist = 0;
  for (let i = 0; i < m; i++) {
    const p1 = centerline[i];
    const p2 = centerline[(i + 1) % m];
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const len = Math.hypot(dx, dz) || 1e-6;
    index.segmentLengths[i] = len;
    index.cumulativeStations[i] = runningDist;
    runningDist += len;
    const tx = dx / len;
    const tz = dz / len;
    index.tangentX[i] = tx;
    index.tangentZ[i] = tz;
    // Left-hand normal: LMU headings grow clockwise, so left of travel is (-tz, tx). Lateral offsets
    // are positive to the left (ASAM OpenDRIVE t, ISO 8855 Y).
    index.normalX[i] = -tz;
    index.normalZ[i] = tx;
  }
  index.totalLengthM = runningDist;
  return index;
}

/**
 * Projects raw trajectory points onto the canonical circuit centerline using an
 * O(1) amortized sliding-window local search with vehicle heading alignment.
 *
 * Coordinates:
 * - station (s): Curvilinear distance along centerline in meters [0, L_track].
 * - lateralOffset (d_perp): Signed distance in meters (+ = left of center, - = right of center),
 *   as ASAM OpenDRIVE's t and ISO 8855's Y.
 *
 * By default a station that wraps back to the start in the second half of the points is pinned
 * at the track length. Pass clampSeam: false to get the true wrapped stations, e.g. to locate
 * where the path crosses the start/finish line.
 */
export function projectTrajectoryToCenterline(
  points: ReplayTrajectoryPoint[],
  centerline: Array<[number, number]> | CenterlineSpatialIndex,
  options: { clampSeam?: boolean } = {}
): ProjectedTrajectory {
  const n = points.length;
  const xs = new Float64Array(n);
  const zs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = points[i].x;
    zs[i] = points[i].z;
  }
  return projectCoordinatesToCenterline(xs, zs, centerline, options);
}

/** Same projection as projectTrajectoryToCenterline, reading the sample coordinates from flat arrays. */
export function projectCoordinatesToCenterline(
  xs: Float64Array,
  zs: Float64Array,
  centerline: Array<[number, number]> | CenterlineSpatialIndex,
  options: { clampSeam?: boolean } = {}
): ProjectedTrajectory {
  const count = xs.length;
  if (count === 0) {
    return { stations: [], lateralOffsets: [], trackLengthM: 0 };
  }

  const index = Array.isArray(centerline) ? buildCenterlineSpatialIndex(centerline) : centerline;
  const { pointX, pointZ, segmentLengths, cumulativeStations, tangentX, tangentZ, normalX, normalZ } = index;
  const m = pointX.length;
  if (m < 2) {
    return {
      stations: new Array<number>(count).fill(0),
      lateralOffsets: new Array<number>(count).fill(0),
      trackLengthM: 0,
    };
  }

  const totalLength = index.totalLengthM;
  const halfLength = totalLength / 2;
  const stations = new Array<number>(count);
  const lateralOffsets = new Array<number>(count);

  let lastBestK = 0;

  // For the first point, perform global search prioritizing heading alignment
  let initialHeadingX = 0;
  let initialHeadingZ = 0;
  if (count > 1) {
    const dx = xs[1] - xs[0];
    const dz = zs[1] - zs[0];
    const hLen = Math.hypot(dx, dz);
    if (hLen > 0.05) {
      initialHeadingX = dx / hLen;
      initialHeadingZ = dz / hLen;
    }
  }

  let minGlobalDistSq = Infinity;
  // Start searching around segment 0 (the Start/Finish line)
  for (let k = 0; k < m; k++) {
    const wx = xs[0] - pointX[k];
    const wz = zs[0] - pointZ[k];
    const t = Math.max(0, Math.min(segmentLengths[k], wx * tangentX[k] + wz * tangentZ[k]));
    let score = (xs[0] - (pointX[k] + t * tangentX[k])) ** 2 + (zs[0] - (pointZ[k] + t * tangentZ[k])) ** 2;
    if ((initialHeadingX !== 0 || initialHeadingZ !== 0) && initialHeadingX * tangentX[k] + initialHeadingZ * tangentZ[k] < 0) {
      score += 10000; // Penalize opposite-direction track segments
    }
    if (score < minGlobalDistSq) {
      minGlobalDistSq = score;
      lastBestK = k;
    }
  }

  // Skipping provably losing segments needs a window without repeats.
  const windowIsDistinct = m > LOOKBACK + LOOKAHEAD + 1;
  let prevStation = 0;

  for (let i = 0; i < count; i++) {
    const ptX = xs[i];
    const ptZ = zs[i];

    // Determine instantaneous heading from trajectory if available
    let headingX = 0;
    let headingZ = 0;
    const fromI = i < count - 1 ? i : i - 1;
    if (fromI >= 0) {
      const dx = xs[fromI + 1] - xs[fromI];
      const dz = zs[fromI + 1] - zs[fromI];
      const hLen = Math.hypot(dx, dz);
      if (hLen > 0.1) {
        headingX = dx / hLen;
        headingZ = dz / hLen;
      }
    }

    // Continuity with the previous sample: the station may not run backwards, nor advance much
    // further than the car drove (up to CONTINUITY_STRETCH times, the inside of a tight corner).
    // Without it, a car on the inside of a hairpin - near the corner's centre, where the whole
    // arc of centreline is about as close - hopped 20-50 m along the arc between two samples.
    const driven = i > 0 ? Math.hypot(ptX - xs[i - 1], ptZ - zs[i - 1]) : Infinity;
    const hasContinuity = driven < CONTINUITY_MAX_STEP_M;
    const hasHeading = headingX !== 0 || headingZ !== 0;

    // Local sliding window search. With continuity, the window runs from the last segment forward,
    // then backward, so each direction stops at the first segment whose continuity penalty alone
    // already loses; a tie goes to the lower offset, as a plain left-to-right scan would pick.
    const prune = hasContinuity && windowIsDistinct;
    let bestScore = Infinity;
    let bestDistSq = Infinity;
    let bestOffset = 0;
    let bestS = 0;
    let bestLat = 0;
    let bestK = lastBestK;
    let hasBest = false;
    for (let j = 0; j <= LOOKBACK + LOOKAHEAD; j++) {
      const offset = !prune ? j - LOOKBACK : j <= LOOKAHEAD ? j : LOOKAHEAD - j;
      const k = (((lastBestK + offset) % m) + m) % m;
      const len = segmentLengths[k];
      if (prune && (offset >= 2 || offset < 0)) {
        let dsStart = cumulativeStations[k] - prevStation;
        if (dsStart < -halfLength) dsStart += totalLength;
        else if (dsStart > halfLength) dsStart -= totalLength;
        if (offset > 0 && dsStart < halfLength - len) {
          const minExcess = dsStart - driven * CONTINUITY_STRETCH - CONTINUITY_FORWARD_SLACK_M;
          if (minExcess > 0 && minExcess * minExcess > bestScore + PRUNE_MARGIN) {
            j = LOOKAHEAD; // on to the segments behind
            continue;
          }
        } else if (offset < 0 && dsStart > -halfLength + len) {
          const minExcess = -(dsStart + len) - CONTINUITY_BACK_SLACK_M;
          if (minExcess > 0 && minExcess * minExcess > bestScore + PRUNE_MARGIN) break;
        }
      }

      const wx = ptX - pointX[k];
      const wz = ptZ - pointZ[k];
      const t = Math.max(0, Math.min(len, wx * tangentX[k] + wz * tangentZ[k]));
      const distSq = (ptX - (pointX[k] + t * tangentX[k])) ** 2 + (ptZ - (pointZ[k] + t * tangentZ[k])) ** 2;
      const s = cumulativeStations[k] + t;

      // Verify heading alignment to prevent snapping across hairpins/parallel straights
      let score = distSq;
      if (hasHeading && headingX * tangentX[k] + headingZ * tangentZ[k] < -0.2) score += 5000;
      if (hasContinuity) {
        let ds = s - prevStation;
        if (ds < -halfLength) ds += totalLength;
        else if (ds > halfLength) ds -= totalLength;
        const excess = Math.max(0, -ds - CONTINUITY_BACK_SLACK_M) +
          Math.max(0, ds - driven * CONTINUITY_STRETCH - CONTINUITY_FORWARD_SLACK_M);
        score += excess * excess;
      }

      if (!hasBest || score < bestScore || (score === bestScore && offset < bestOffset)
        || (i === 0 && Math.abs(score - bestScore) < 1e-4 && s < bestS)) {
        hasBest = true;
        bestScore = score;
        bestDistSq = distSq;
        bestOffset = offset;
        bestS = s;
        bestLat = wx * normalX[k] + wz * normalZ[k];
        bestK = k;
      }
    }

    // If local window didn't find a close segment (e.g. major teleport / pit cut), fallback to global search
    if (bestDistSq > 2500) {
      for (let k = 0; k < m; k++) {
        const wx = ptX - pointX[k];
        const wz = ptZ - pointZ[k];
        const t = Math.max(0, Math.min(segmentLengths[k], wx * tangentX[k] + wz * tangentZ[k]));
        let score = (ptX - (pointX[k] + t * tangentX[k])) ** 2 + (ptZ - (pointZ[k] + t * tangentZ[k])) ** 2;
        if (hasHeading && headingX * tangentX[k] + headingZ * tangentZ[k] < 0) score += 10000;
        const s = cumulativeStations[k] + t;
        if (score < bestScore || (i === 0 && Math.abs(score - bestScore) < 1e-4 && s < bestS)) {
          bestScore = score;
          bestS = s;
          bestLat = wx * normalX[k] + wz * normalZ[k];
          bestK = k;
        }
      }
    }

    lastBestK = bestK;
    prevStation = bestS;
    // Round to centimetre precision
    stations[i] = round2(Math.max(0, Math.min(totalLength, bestS)));
    lateralOffsets[i] = round2(bestLat);
  }

  // Ensure monotonicity around the start/finish seam for flying laps near the finish line
  for (let i = 1; options.clampSeam !== false && i < count; i++) {
    // If the car has progressed past 80% of the lap, do not let station wrap backwards prematurely
    if (i > count * 0.5 && stations[i - 1] > totalLength * 0.85 && stations[i] < totalLength * 0.15) {
      stations[i] = round2(totalLength);
    }
  }

  return {
    stations,
    lateralOffsets,
    trackLengthM: Number(totalLength.toFixed(1)),
  };
}
