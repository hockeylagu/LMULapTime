import type { ColumnarTrajectory } from '../../../server/core/replay/replayTrajectoryCodec.js';
import type { LapColumn } from '../../../server/core/replay/lapColumnsCodec.js';
import { roundFixed } from '../../../server/replay/decode/replayLapPoints.js';

// Use only values recoverable from the archive. A field outside the packet's
// alphabet stays in its original encoding, including older, less precise laps.
function alphabet(count: number, value: (code: number) => number) {
  const table = Array.from({ length: count }, (_, i) => value(i));
  const codes = new Map(table.map((v, i) => [v, i]));
  return { table, codes };
}
const pedal = alphabet(64, n => Math.round(n / 63 * 100));
const alphabets = new Map([
  ['throttle', pedal], ['brake', pedal],
  ['steerYaw', alphabet(1024, n => roundFixed((512 - n) / 512, 4))],
  ['yawRateDeg', alphabet(512, n => roundFixed((n - 256) / 64 * (180 / Math.PI), 2) + 0)],
  ['engineRpm', alphabet(16384, n => Math.round(n * (60 / (14 * Math.PI))))],
  ['tireSlideSpeeds', alphabet(64, n => roundFixed(n * n * 0.0252, 4))],
  ['brakeTemps', alphabet(1024, n => Math.round(n * 1500 / 1023 - 273.15))],
]);

function mapNumbers(values: LapColumn, transform: (n: number) => number): LapColumn {
  return values.map(v => {
    if (v === null) return null;
    if (Array.isArray(v)) return [transform(v[0]), transform(v[1]), transform(v[2]), transform(v[3])];
    if (typeof v !== 'number') throw new Error('Non-numeric pose field');
    return transform(v);
  });
}

interface Candidate extends ColumnarTrajectory {
  codes?: string[];
  speedDelta?: boolean;
  velocityDelta?: boolean;
  negativeZero?: Record<string, number[]>;
  world?: string[];
}

// Invert the vehicle axes at the retained heading. Keep BOTH corrections in
// milli-units because the pose decoder used the unrounded heading.
function rotate(lap: Candidate, name: string, inverse: boolean) {
  const [lon, lat, scale] = name === 'accel'
    ? ['accelLonG', 'accelLatG', 32 * 9.80665] as const
    : ['velocityLon', 'velocityLat', 32] as const;
  const c = lap.columns;
  const a = c[lon], b = c[lat], heading = c.rotY;
  if (!a || !b || !heading) return;
  const x: LapColumn = [], z: LapColumn = [], da: LapColumn = [], db: LapColumn = [];
  for (let i = 0; i < a.length; i++) {
    const l = a[i], t = b[i], h = heading[i];
    if (l === null && t === null) {
      x.push(null); z.push(null); da.push(null); db.push(null);
      continue;
    }
    if (typeof l !== 'number' || typeof t !== 'number' || typeof h !== 'number') return;
    const s = Math.sin(h), r = Math.cos(h);
    const u = inverse ? l : Math.round((-l * s + t * r) * scale) + 0;
    const v = inverse ? t : Math.round((-l * r - t * s) * scale) + 0;
    const p = Math.round((-u * s - v * r) * 1000 / scale);
    const q = Math.round((u * r - v * s) * 1000 / scale);
    if (inverse) {
      x.push((p + Number(c[lon + 'Error'][i])) / 1000 + 0);
      z.push((q + Number(c[lat + 'Error'][i])) / 1000 + 0);
    } else {
      const m = Math.round(l * 1000), n = Math.round(t * 1000);
      if (!Object.is(m / 1000 + 0, l) || !Object.is(n / 1000 + 0, t)) return;
      x.push(u); z.push(v);
      da.push(m - p + 0); db.push(n - q + 0);
    }
  }
  c[lon] = x;
  c[lat] = z;
  if (inverse) {
    delete c[lon + 'Error'];
    delete c[lat + 'Error'];
  } else {
    (lap.world ??= []).push(name);
    c[lon + 'Error'] = da;
    c[lat + 'Error'] = db;
  }
}

export function predict(lap: ColumnarTrajectory, codes: boolean, world: boolean, speed = true): Candidate {
  const result: Candidate = { ...lap, columns: { ...lap.columns } };
  const c = result.columns;
  // A single -0 forces a complete Float64 lane in the current codec.
  for (const key of ['x', 'y', 'z', 'rotY']) {
    const values = c[key];
    if (!values) continue;
    const negative: number[] = [];
    values.forEach((v, i) => { if (Object.is(v, -0)) negative.push(i); });
    if (negative.length && negative.length < 256) {
      (result.negativeZero ??= {})[key] = negative;
      c[key] = values.map(v => Object.is(v, -0) ? 0 : v);
    }
  }
  // Predict centi-km/h from longitudinal mm/s. The correction also covers
  // lateral/vertical motion, fallback speeds and absent packet velocity.
  if (speed && c.speedKmh && c.velocityLon && c.speedKmh.every(v => v === null ||
    (typeof v === 'number' && Object.is(Math.round(v * 100) / 100 + 0, v)))) {
    c.speedKmh = c.speedKmh.map((v, i) => v === null ? null :
      Math.round(Number(v) * 100) - Math.round(Math.abs(Number(c.velocityLon[i])) * 360) + 0);
    result.speedDelta = true;
  }
  if (codes) for (const [key, { codes: lookup, table }] of alphabets) {
    if (!c[key]) continue;
    let exact = true;
    const packed = mapNumbers(c[key], n => {
      const id = lookup.get(n);
      if (id === undefined || !Object.is(table[id], n)) exact = false;
      return id ?? 0;
    });
    if (exact) {
      c[key] = packed;
      (result.codes ??= []).push(key);
    }
  }
  if (world) for (const name of ['velocity', 'accel']) rotate(result, name, false);
  return result;
}

// Keep speed independent for the map and race. Only consumers requesting
// longitudinal velocity pay for reconstruction. No trigonometry on read.
export function predictVelocity(lap: ColumnarTrajectory, codes: boolean) {
  const result = predict(lap, codes, false, false);
  const { velocityLon, speedKmh } = result.columns;
  if (velocityLon && speedKmh && velocityLon.every(v => v === null ||
    (typeof v === 'number' && Object.is(Math.round(v * 1000) / 1000 + 0, v)))) {
    result.columns.velocityLon = velocityLon.map((v, i) => v === null ? null :
      Math.round(Number(v) * 1000) - Math.round(Number(speedKmh[i]) * 1000 / 3.6) + 0);
    result.velocityDelta = true;
  }
  return result;
}

export function restore(candidate: Candidate): ColumnarTrajectory {
  const { world, codes, speedDelta, velocityDelta, negativeZero, ...lap } = candidate;
  for (const name of world ?? []) rotate(candidate, name, true);
  const c = lap.columns;
  for (const key of codes ?? []) {
    if (!c[key]) continue;
    const { table } = alphabets.get(key)!;
    c[key] = mapNumbers(c[key], id => table[id]);
  }
  if (speedDelta && c.speedKmh) {
    if (!c.velocityLon) throw new Error('Speed residual needs longitudinal velocity');
    c.speedKmh = c.speedKmh.map((v, i) => v === null ? null :
      (Number(v) + Math.round(Math.abs(Number(c.velocityLon[i])) * 360)) / 100 + 0);
  }
  if (velocityDelta && c.velocityLon) {
    if (!c.speedKmh) throw new Error('Velocity residual needs speed');
    const v = c.velocityLon;
    for (let i = 0; i < v.length; i++) {
      if (v[i] !== null) v[i] = (Number(v[i]) + Math.round(Number(c.speedKmh[i]) * 1000 / 3.6)) / 1000 + 0;
    }
  }
  for (const [key, positions] of Object.entries(negativeZero ?? {})) {
    if (!c[key]) continue;
    for (const i of positions) c[key][i] = -0;
  }
  return lap;
}
