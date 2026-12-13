import { isMarkedAsUntransferable } from 'node:worker_threads';
import { deflateSync, inflateSync } from 'node:zlib';
import { RACE_POSE_CHANNEL_COUNT } from '../../shared/domain/raceReplay/poseWindow.js';
import { resampleLapPoses, type LapPoses } from './racePoses.js';

/** Bump for any change to the grid, channels or resampling rules. */
export const POSE_RUN_VERSION = 1;
export const MIN_RUN_POINTS = 15_000;
const STRIDE = RACE_POSE_CHANNEL_COUNT * Float32Array.BYTES_PER_ELEMENT;

/** Compare the complete rendered state bit for bit, including gaps, lights, pit flags and wheels.
 * Retirement alone cannot prove a car stays still. A later restart simply begins another run. */
export function encodePoseRuns({firstTick, count, data}: LapPoses): Buffer | null {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const starts: number[] = [];
  for (let tick = 0; tick < count; tick++) {
    const offset = tick * STRIDE;
    if (tick && bytes.compare(bytes, offset - STRIDE, offset, offset, offset + STRIDE) === 0) continue;
    starts.push(tick);
    if (starts.length > count / 2) return null;
  }
  if (!starts.length) return null;
  const raw = Buffer.allocUnsafe(12 + starts.length * (4 + STRIDE));
  raw.writeInt32LE(firstTick);
  raw.writeUInt32LE(count, 4);
  raw.writeUInt32LE(starts.length, 8);
  starts.forEach((tick, i) => {
    raw.writeUInt32LE(tick, 12 + 4 * i);
    bytes.copy(raw, 12 + 4 * starts.length + i * STRIDE, tick * STRIDE, (tick + 1) * STRIDE);
  });
  return deflateSync(raw, {level: 1});
}

export function decodePoseRuns(blob: Uint8Array): LapPoses {
  const raw = inflateSync(blob);
  const firstTick = raw.readInt32LE(), count = raw.readUInt32LE(4), runs = raw.readUInt32LE(8);
  if (!runs || runs > count || raw.length !== 12 + runs * (4 + STRIDE)) throw new Error('Invalid race pose runs');
  // Small inflate results can share a non-transferable Node buffer pool. Transfer both views together.
  const bytes = isMarkedAsUntransferable(raw.buffer) ? Uint8Array.from(raw) : raw;
  const runStarts = new Uint32Array(bytes.buffer, bytes.byteOffset + 12, runs);
  const data = new Float32Array(bytes.buffer, bytes.byteOffset + 12 + 4 * runs, runs * RACE_POSE_CHANNEL_COUNT);
  return {firstTick, count, runStarts, data};
}

export function projectPoseRuns(blob: Uint8Array, points: number): Buffer | null {
  return points >= MIN_RUN_POINTS ? encodePoseRuns(resampleLapPoses(blob)) : null;
}
