import { decodeLapColumns } from '../core/replay/lapColumnsCodec.js';
import type { StoredLap, StoredLapBlob } from '../traffic/lapSamples.js';
import { buildCenterlineSpatialIndex, projectCoordinatesToCenterline, type CenterlineSpatialIndex } from '../tracks/trackProjection.js';
import type { CornerPass } from '../../shared/types/corners/cornerPasses.js';
import type { SequenceLap } from '../../shared/domain/cornerSequences/sequenceMap.js';
import { buildCornerPasses, type CarLaps, type PassLapSamples, type PassSegment } from './cornerPasses.js';
import { lapTrace, sequenceLap } from './sequenceLaps.js';

/**
 * What a replay's pass build needs: its stored laps and its layout's centre line, cut into turn segments, and each
 * class's sequences (its map) for the cars of that class.
 */
export interface CornerPassInput {
  laps: StoredLapBlob[];
  centerline: Array<[number, number]>;
  /** Where the start line is on the centre line (metres from its first point). */
  startStationM: number;
  segments: PassSegment[];
  sequences: Array<{ slots: number[]; segments: PassSegment[] }>;
  /** The replay is of a private session (the replay header's flag): no car was on the driver's road. */
  privateSession: boolean;
}

/** A replay's turn passes and sequence passes (a sequence's segment id is its first turn's). */
export interface CornerPassResult {
  passes: CornerPass[];
  sequencePasses: CornerPass[];
}

/** What a sequence map is built from: some stored laps (of any replays) and the layout's centre line. */
export interface SequenceLapInput {
  laps: StoredLapBlob[];
  centerline: Array<[number, number]>;
  startStationM: number;
}

const PASS_KEYS = ['timeSec', 'x', 'z', 'speedKmh', 'throttle', 'brake', 'steerYaw', 'inPit', 'inGarage', 'isTeleport', 'gear', 'tcActive', 'absActive'];

const numberOrNull = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const percentToShare = (value: unknown): number | null => {
  const percent = numberOrNull(value);
  return percent === null ? null : percent / 100;
};

/**
 * Grid cell size and how far from the centre line a sample may be and still be driving the track (metres). The
 * grid accepts at most (reach + 1) cells diagonally, 49.5 m: under the 50 m from which the projection searches
 * the whole track.
 */
const NEAR_CELL_M = 5;
const NEAR_TRACK_M = 30;

const cellKey = (ix: number, iz: number) => ix * 1_000_003 + iz;

/**
 * Whether a point is within about NEAR_TRACK_M of the centre line, from a grid of the cells around its points.
 * A sample far off it (a retired car parked behind the barriers for the rest of the race) would make the
 * projection search the whole track for every sample.
 */
export function nearTrackTest(index: CenterlineSpatialIndex): (x: number, z: number) => boolean {
  const cells = new Set<number>();
  const reach = Math.ceil(NEAR_TRACK_M / NEAR_CELL_M);
  for (let k = 0; k < index.pointX.length; k++) {
    const px = index.pointX[k];
    const pz = index.pointZ[k];
    // Along each centre line segment every few metres, so long straight segments leave no hole.
    const steps = Math.max(1, Math.ceil((index.segmentLengths[k] ?? 0) / NEAR_CELL_M));
    for (let s = 0; s < steps; s++) {
      const along = (s / steps) * (index.segmentLengths[k] ?? 0);
      const ix = Math.floor((px + (index.tangentX[k] ?? 0) * along) / NEAR_CELL_M);
      const iz = Math.floor((pz + (index.tangentZ[k] ?? 0) * along) / NEAR_CELL_M);
      for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) cells.add(cellKey(ix + dx, iz + dz));
    }
  }
  return (x, z) => cells.has(cellKey(Math.floor(x / NEAR_CELL_M), Math.floor(z / NEAR_CELL_M)));
}

/** One stored lap at full rate, its driving samples placed on the centre line from the start line. */
export function readPassLap(
  lapNumber: number, blob: Uint8Array, index: CenterlineSpatialIndex, startStationM: number,
  nearTrack: (x: number, z: number) => boolean
): PassLapSamples {
  const stored = decodeLapColumns<StoredLap>(blob, PASS_KEYS);
  const cols = stored.columns;
  const consts = stored.constants;
  const timeCol = cols.timeSec, timeConst = numberOrNull(consts?.timeSec);
  const xCol = cols.x, xConst = numberOrNull(consts?.x);
  const zCol = cols.z, zConst = numberOrNull(consts?.z);
  const speedCol = cols.speedKmh, speedConst = numberOrNull(consts?.speedKmh);
  const throttleCol = cols.throttle, throttleConst = percentToShare(consts?.throttle);
  const brakeCol = cols.brake, brakeConst = percentToShare(consts?.brake);
  const steerCol = cols.steerYaw, steerConst = numberOrNull(consts?.steerYaw);
  const inPitCol = cols.inPit, inPitConst = consts?.inPit === true;
  const inGarageCol = cols.inGarage, inGarageConst = consts?.inGarage === true;
  const teleportCol = cols.isTeleport, teleportConst = consts?.isTeleport === true;
  const gearCol = cols.gear, gearConst = numberOrNull(consts?.gear);
  const tcCol = cols.tcActive, tcConst = consts?.tcActive === true;
  const absCol = cols.absActive, absConst = consts?.absActive === true;

  const lengthM = index.totalLengthM;
  const n = stored.pointsLength;
  const times = new Array<number>(n);
  const stations = new Array<number>(n);
  const speedKmh = new Array<number | null>(n);
  const throttleArr = new Array<number | null>(n);
  const brakeArr = new Array<number | null>(n);
  const steerArr = new Array<number | null>(n);
  const gearArr = new Array<number | null>(n);
  const tcActive = new Array<boolean>(n);
  const absActive = new Array<boolean>(n);
  const xArr = new Array<number | null>(n);
  const zArr = new Array<number | null>(n);
  const lateral = new Array<number | null>(n);
  const usableArr = new Array<boolean>(n);

  const drivingX = new Float64Array(n);
  const drivingZ = new Float64Array(n);
  const drivingIdx = new Int32Array(n);
  let drivingCount = 0;

  for (let i = 0; i < n; i++) {
    const t = timeCol ? numberOrNull(timeCol[i]) : timeConst;
    const px = xCol ? numberOrNull(xCol[i]) : xConst;
    const pz = zCol ? numberOrNull(zCol[i]) : zConst;
    const isInPit = inPitCol ? inPitCol[i] === true : inPitConst;
    const isInGarage = inGarageCol ? inGarageCol[i] === true : inGarageConst;
    const isTeleport = teleportCol ? teleportCol[i] === true : teleportConst;
    // The pit lane is off the centre line and a lap through it has no comparable corner time: its samples
    // leave a gap, as the garage's do, and so do a parked car's far off the track.
    const usable = t !== null && px !== null && pz !== null && !isInPit && !isInGarage && !isTeleport
      && nearTrack(px, pz);
    times[i] = t ?? Number.NaN;
    stations[i] = Number.NaN;
    speedKmh[i] = speedCol ? numberOrNull(speedCol[i]) : speedConst;
    // The stored pedals are percent (the replay's n / 63 scaled to 100); the builder reads 0-1.
    throttleArr[i] = throttleCol ? percentToShare(throttleCol[i]) : throttleConst;
    brakeArr[i] = brakeCol ? percentToShare(brakeCol[i]) : brakeConst;
    steerArr[i] = steerCol ? numberOrNull(steerCol[i]) : steerConst;
    gearArr[i] = gearCol ? numberOrNull(gearCol[i]) : gearConst;
    tcActive[i] = tcCol ? tcCol[i] === true : tcConst;
    absActive[i] = absCol ? absCol[i] === true : absConst;
    xArr[i] = px;
    zArr[i] = pz;
    lateral[i] = null;
    usableArr[i] = usable;
    if (usable) {
      drivingX[drivingCount] = px;
      drivingZ[drivingCount] = pz;
      drivingIdx[drivingCount] = i;
      drivingCount++;
    }
  }
  if (drivingCount > 0) {
    const { stations: projectedStations, lateralOffsets } = projectCoordinatesToCenterline(
      drivingX.subarray(0, drivingCount), drivingZ.subarray(0, drivingCount), index, { clampSeam: false },
    );
    for (let k = 0; k < drivingCount; k++) {
      const sampleIndex = drivingIdx[k];
      stations[sampleIndex] = ((projectedStations[k] - startStationM) % lengthM + lengthM) % lengthM;
      lateral[sampleIndex] = lateralOffsets[k];
    }
  }
  return {
    lapNumber, times, stations, speedKmh, throttle: throttleArr, brake: brakeArr, steer: steerArr,
    gear: gearArr, tcActive, absActive, x: xArr, z: zArr, lateral, usable: usableArr,
  };
}

/** A replay's corner passes and sequence passes from its stored laps (the work the worker thread does). */
export function buildReplayCornerPasses(input: CornerPassInput): CornerPassResult {
  const index = buildCenterlineSpatialIndex(input.centerline);
  const nearTrack = nearTrackTest(index);
  const bySlot = new Map<number, CarLaps>();
  for (const stored of input.laps) {
    const car = bySlot.get(stored.slot) ?? { slot: stored.slot, laps: [] };
    car.laps.push(readPassLap(stored.lapNumber, stored.blob, index, input.startStationM, nearTrack));
    bySlot.set(stored.slot, car);
  }
  const cars = [...bySlot.values()];
  const sequenceSegments = new Map(input.sequences.flatMap(({ slots, segments }) => slots.map(slot => [slot, segments])));
  return {
    passes: input.segments.length ? buildCornerPasses(cars, input.segments, index.totalLengthM, !input.privateSession) : [],
    sequencePasses: sequenceSegments.size
      ? buildCornerPasses(cars.map(car => ({ ...car, segments: sequenceSegments.get(car.slot) ?? [] })), [], index.totalLengthM, !input.privateSession)
      : [],
  };
}

/** Each stored lap's speed turning points, as the sequence map reads them (the worker's other job). */
export function readSequenceLaps(input: SequenceLapInput): SequenceLap[] {
  const index = buildCenterlineSpatialIndex(input.centerline);
  const nearTrack = nearTrackTest(index);
  return input.laps.map(stored => sequenceLap(lapTrace(readPassLap(stored.lapNumber, stored.blob, index, input.startStationM, nearTrack),
    index.totalLengthM)));
}
