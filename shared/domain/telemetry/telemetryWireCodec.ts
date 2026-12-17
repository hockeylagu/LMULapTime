import type { ReplayTrajectoryData, ReplayTrajectoryPoint } from '../../types/replay.js';
import type { WheelPosition, WheelSlipRatios } from '../../types/liveEvidence.js';
import { WHEEL_POSITIONS } from '../live/wheelSlip.js';

/**
 * Binary columnar wire format for single-lap telemetry (`GET .../telemetry`), see `docs/TELEMETRY_FORMAT.md`.
 *
 * Framing (matches `LMRP` in `poseWindow.ts` and `LMTB` in `lapColumnsCodec.ts`):
 *   [0..3]   u32 LE magic: 0x4c544d4c ("LMTL")
 *   [4..7]   u32 LE version: 2 (v2 widened `flags` to u16)
 *   [8..11]  u32 LE headerBytes (UTF-8 JSON header length)
 *   [12..]   UTF-8 JSON header ({ meta, pointCount, columns })
 *   [aligned] raw typed-array column buffers (f64 aligned to 8, f32 to 4, u16 to 2, i8/u8 to 1)
 */
const MAGIC = 0x4c544d4c; // "LMTL" little endian
const VERSION = 2;
const PREFIX_BYTES = 12;
const GEAR_MISSING = -128;

const F32_SCALAR_KEYS = [
  'x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'speedKmh', 'throttle', 'brake', 'steerYaw',
  'engineRpm', 'steerTorqueNm', 'ffbPct', 'driverForcePct', 'distM', 'stationM',
  'lateralOffsetM',
  'accelLonG', 'accelLatG', 'accelTotalG', 'yawRateDeg', 'velocityLon', 'velocityLat',
  'slipAngleDeg', 'understeerDeg', 'tireSlipPct', 'fuel',
  'tcMap', 'tcCut', 'tcSlip', 'absMap', 'engineMixture', 'brakeBiasRear',
  'oilTemp', 'waterTemp', 'virtualEnergy', 'soc', 'regenRate',
  'rainIntensity', 'ambientTemp', 'trackTemp',
] as const;
type F32ScalarKey = typeof F32_SCALAR_KEYS[number];

/** Numeric channels where explicit `null` (unavailable measurement) is distinct from `undefined` (legacy). */
const NULLABLE_F32_SCALAR_KEYS = ['leftRoadDistanceM', 'rightRoadDistanceM'] as const;
type NullableF32ScalarKey = typeof NULLABLE_F32_SCALAR_KEYS[number];

const F32_QUAD_KEYS = [
  'tireTemps', 'tireWear', 'tirePressures', 'rideHeight', 'wheelSpeeds', 'brakeTemps',
  'wheelAngularSpeeds', 'suspensionDeflections', 'wheelLoads', 'tireSlideSpeeds', 'tireCompoundIndices',
] as const;
type F32QuadKey = typeof F32_QUAD_KEYS[number];

const FLAG_BITS = [
  'inPit', 'inGarage', 'isTeleport', 'tcActive', 'absActive', 'pitLimiter', 'headlights', 'rainLight',
  'steerHoldStill', 'passiveCounterSteer',
] as const;
type FlagKey = typeof FLAG_BITS[number];

/** Fields computed exclusively during client post-processing and never sent by the server. */
type ClientOnlyPointKey = 'driverForceEstimated' | 'accelerationProvenance' | 'wheelLockActive';
type EncodedPointKey =
  | 'timeSec' | F32ScalarKey | NullableF32ScalarKey | F32QuadKey | 'gear'
  | FlagKey | 'liveDynamics' | 'wheelSlip';

// Compile-time guard: adding a field to ReplayTrajectoryPoint without encoding it or marking it client-only fails tsc.
type AssertNever<T extends never> = T;
type UnaccountedPointKey = Exclude<keyof ReplayTrajectoryPoint, EncodedPointKey | ClientOnlyPointKey>;
export type TelemetryWireExhaustiveCheck = AssertNever<UnaccountedPointKey>;

type WireColumnKind = 'f64' | 'f32' | 'f32x4' | 'u16' | 'i8' | 'u8';
type WireColumnName =
  | 'timeSec'
  | F32ScalarKey
  | NullableF32ScalarKey
  | F32QuadKey
  | 'gear'
  | 'flags'
  | 'liveDynamics'
  | 'wheelSlipRatios'
  | 'wheelSlipEvents';

interface WireColumnDescriptor {
  name: WireColumnName;
  kind: WireColumnKind;
}

interface WireHeader {
  meta: Omit<ReplayTrajectoryData, 'points'>;
  pointCount: number;
  columns: WireColumnDescriptor[];
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function alignUp(offset: number, align: number): number {
  const rem = offset % align;
  return rem === 0 ? offset : offset + (align - rem);
}

function alignmentOf(kind: WireColumnKind): number {
  if (kind === 'f64') return 8;
  if (kind === 'f32' || kind === 'f32x4') return 4;
  if (kind === 'u16') return 2;
  return 1;
}

function byteLengthOf(kind: WireColumnKind, count: number): number {
  if (kind === 'f64') return count * 8;
  if (kind === 'f32') return count * 4;
  if (kind === 'f32x4') return count * 16;
  if (kind === 'u16') return count * 2;
  return count;
}

function wheelMask(wheels: readonly WheelPosition[]): number {
  let mask = 0;
  for (const w of wheels) {
    const idx = WHEEL_POSITIONS.indexOf(w);
    if (idx >= 0) mask |= 1 << idx;
  }
  return mask;
}

function wheelsFromMask(mask: number): WheelPosition[] {
  if (mask === 0) return [];
  const out: WheelPosition[] = [];
  for (let i = 0; i < 4; i++) {
    if ((mask & (1 << i)) !== 0) out.push(WHEEL_POSITIONS[i]);
  }
  return out;
}

const NULLABLE_SET = new Set<string>(NULLABLE_F32_SCALAR_KEYS);

export function encodeTelemetryWire(trajectory: ReplayTrajectoryData): Uint8Array<ArrayBuffer> {
  const { points, ...meta } = trajectory;
  const n = points.length;
  const columns: WireColumnDescriptor[] = [];

  if (n > 0) {
    if (points.some(p => p.timeSec !== undefined)) columns.push({ name: 'timeSec', kind: 'f64' });
    for (const key of F32_SCALAR_KEYS) {
      if (points.some(p => typeof p[key] === 'number')) columns.push({ name: key, kind: 'f32' });
    }
    for (const key of NULLABLE_F32_SCALAR_KEYS) {
      // Preserve explicit null (track has no width profile) vs undefined (legacy trajectory).
      if (points.some(p => p[key] !== undefined)) columns.push({ name: key, kind: 'f32' });
    }
    for (const key of F32_QUAD_KEYS) {
      if (points.some(p => p[key] !== undefined)) columns.push({ name: key, kind: 'f32x4' });
    }
    if (points.some(p => p.gear !== undefined)) columns.push({ name: 'gear', kind: 'i8' });
    if (points.some(p => FLAG_BITS.some(flag => p[flag] === true))) columns.push({ name: 'flags', kind: 'u16' });
    if (points.some(p => p.liveDynamics !== undefined)) columns.push({ name: 'liveDynamics', kind: 'u8' });
    if (points.some(p => p.wheelSlip !== undefined)) {
      columns.push({ name: 'wheelSlipRatios', kind: 'f32x4' });
      if (points.some(p => (p.wheelSlip?.lockup.length ?? 0) > 0 || (p.wheelSlip?.wheelspin.length ?? 0) > 0)) {
        columns.push({ name: 'wheelSlipEvents', kind: 'u8' });
      }
    }
  }

  const headerBytes = textEncoder.encode(JSON.stringify({ meta, pointCount: n, columns } satisfies WireHeader));
  let offset = PREFIX_BYTES + headerBytes.byteLength;
  const offsets: number[] = [];
  for (const col of columns) {
    offset = alignUp(offset, alignmentOf(col.kind));
    offsets.push(offset);
    offset += byteLengthOf(col.kind, n);
  }

  const out = new Uint8Array(offset);
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, VERSION, true);
  view.setUint32(8, headerBytes.byteLength, true);
  out.set(headerBytes, PREFIX_BYTES);

  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    const start = offsets[c];
    if (col.name === 'timeSec') {
      const arr = new Float64Array(out.buffer, start, n);
      for (let i = 0; i < n; i++) arr[i] = points[i].timeSec ?? Number.NaN;
    } else if (col.name === 'gear') {
      const arr = new Int8Array(out.buffer, start, n);
      for (let i = 0; i < n; i++) arr[i] = points[i].gear ?? GEAR_MISSING;
    } else if (col.name === 'flags') {
      const arr = new Uint16Array(out.buffer, start, n);
      for (let i = 0; i < n; i++) {
        const p = points[i];
        let bits = 0;
        for (let b = 0; b < FLAG_BITS.length; b++) {
          if (p[FLAG_BITS[b]] === true) bits |= 1 << b;
        }
        arr[i] = bits;
      }
    } else if (col.name === 'liveDynamics') {
      const arr = new Uint8Array(out.buffer, start, n);
      for (let i = 0; i < n; i++) {
        const ld = points[i].liveDynamics;
        if (!ld) continue;
        arr[i] = 1 | (ld.yawRate ? 2 : 0) | (ld.slipAngle ? 4 : 0) | (ld.wheelSlip ? 8 : 0);
      }
    } else if (col.name === 'wheelSlipRatios') {
      const arr = new Float32Array(out.buffer, start, n * 4);
      for (let i = 0; i < n; i++) {
        const r = points[i].wheelSlip?.ratios;
        const base = i * 4;
        if (!r) {
          arr[base] = arr[base + 1] = arr[base + 2] = arr[base + 3] = Number.NaN;
        } else {
          arr[base] = r[0] ?? Number.NaN;
          arr[base + 1] = r[1] ?? Number.NaN;
          arr[base + 2] = r[2] ?? Number.NaN;
          arr[base + 3] = r[3] ?? Number.NaN;
        }
      }
    } else if (col.name === 'wheelSlipEvents') {
      const arr = new Uint8Array(out.buffer, start, n);
      for (let i = 0; i < n; i++) {
        const ws = points[i].wheelSlip;
        if (!ws) continue;
        arr[i] = wheelMask(ws.lockup) | (wheelMask(ws.wheelspin) << 4);
      }
    } else if (col.kind === 'f32') {
      const key = col.name as F32ScalarKey | NullableF32ScalarKey;
      const arr = new Float32Array(out.buffer, start, n);
      for (let i = 0; i < n; i++) {
        const v = points[i][key];
        arr[i] = typeof v === 'number' ? v : Number.NaN;
      }
    } else if (col.kind === 'f32x4') {
      const key = col.name as F32QuadKey;
      const arr = new Float32Array(out.buffer, start, n * 4);
      for (let i = 0; i < n; i++) {
        const q = points[i][key];
        const base = i * 4;
        if (!q) {
          arr[base] = arr[base + 1] = arr[base + 2] = arr[base + 3] = Number.NaN;
        } else {
          arr[base] = q[0];
          arr[base + 1] = q[1];
          arr[base + 2] = q[2];
          arr[base + 3] = q[3];
        }
      }
    }
  }

  return out;
}

export function decodeTelemetryWire(input: ArrayBuffer | Uint8Array): ReplayTrajectoryData {
  const byteOffset = input instanceof Uint8Array ? input.byteOffset : 0;
  const byteLength = input.byteLength;
  const buffer = input instanceof Uint8Array ? input.buffer : input;
  if (byteLength < PREFIX_BYTES) throw new Error('Truncated telemetry payload');
  const view = new DataView(buffer, byteOffset, byteLength);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('Not a telemetry wire payload');
  if (view.getUint32(4, true) !== VERSION) throw new Error('Unsupported telemetry wire version');
  const headerLength = view.getUint32(8, true);
  if (PREFIX_BYTES + headerLength > byteLength) throw new Error('Truncated telemetry header');

  const header = JSON.parse(textDecoder.decode(new Uint8Array(buffer, byteOffset + PREFIX_BYTES, headerLength))) as WireHeader;
  const n = header.pointCount;
  const points = new Array<ReplayTrajectoryPoint>(n);
  for (let i = 0; i < n; i++) points[i] = { x: 0, y: 0, z: 0 };

  let offset = PREFIX_BYTES + headerLength;
  let wheelSlipRatiosArr: Float32Array | null = null;
  let wheelSlipEventsArr: Uint8Array | null = null;

  for (const col of header.columns) {
    offset = alignUp(offset, alignmentOf(col.kind));
    const byteLen = byteLengthOf(col.kind, n);
    if (offset + byteLen > byteLength) throw new Error(`Truncated telemetry column ${col.name}`);
    const absOffset = byteOffset + offset;

    if (col.name === 'timeSec') {
      const arr = new Float64Array(buffer, absOffset, n);
      for (let i = 0; i < n; i++) {
        const v = arr[i];
        if (!Number.isNaN(v)) points[i].timeSec = v;
      }
    } else if (col.name === 'gear') {
      const arr = new Int8Array(buffer, absOffset, n);
      for (let i = 0; i < n; i++) {
        const v = arr[i];
        if (v !== GEAR_MISSING) points[i].gear = v;
      }
    } else if (col.name === 'flags') {
      const arr = new Uint16Array(buffer, absOffset, n);
      for (let i = 0; i < n; i++) {
        const bits = arr[i];
        if (bits === 0) continue;
        const p = points[i];
        for (let b = 0; b < FLAG_BITS.length; b++) {
          if ((bits & (1 << b)) !== 0) p[FLAG_BITS[b]] = true;
        }
      }
    } else if (col.name === 'liveDynamics') {
      const arr = new Uint8Array(buffer, absOffset, n);
      for (let i = 0; i < n; i++) {
        const bits = arr[i];
        if ((bits & 1) === 0) continue;
        points[i].liveDynamics = {
          yawRate: (bits & 2) !== 0,
          slipAngle: (bits & 4) !== 0,
          wheelSlip: (bits & 8) !== 0,
        };
      }
    } else if (col.name === 'wheelSlipRatios') {
      wheelSlipRatiosArr = new Float32Array(buffer, absOffset, n * 4);
    } else if (col.name === 'wheelSlipEvents') {
      wheelSlipEventsArr = new Uint8Array(buffer, absOffset, n);
    } else if (col.kind === 'f32') {
      const arr = new Float32Array(buffer, absOffset, n);
      if (NULLABLE_SET.has(col.name)) {
        const key = col.name as NullableF32ScalarKey;
        for (let i = 0; i < n; i++) {
          const v = arr[i];
          points[i][key] = Number.isNaN(v) ? null : v;
        }
      } else {
        const key = col.name as F32ScalarKey;
        for (let i = 0; i < n; i++) {
          const v = arr[i];
          if (!Number.isNaN(v)) (points[i] as Record<F32ScalarKey, number | undefined>)[key] = v;
        }
      }
    } else if (col.kind === 'f32x4') {
      const key = col.name as F32QuadKey;
      const arr = new Float32Array(buffer, absOffset, n * 4);
      for (let i = 0; i < n; i++) {
        const base = i * 4;
        const a = arr[base], b = arr[base + 1], c = arr[base + 2], d = arr[base + 3];
        if (!Number.isNaN(a) || !Number.isNaN(b) || !Number.isNaN(c) || !Number.isNaN(d)) {
          points[i][key] = [a, b, c, d];
        }
      }
    }

    offset += byteLen;
  }

  if (wheelSlipRatiosArr) {
    for (let i = 0; i < n; i++) {
      const base = i * 4;
      const a = wheelSlipRatiosArr[base], b = wheelSlipRatiosArr[base + 1],
        c = wheelSlipRatiosArr[base + 2], d = wheelSlipRatiosArr[base + 3];
      const ev = wheelSlipEventsArr ? wheelSlipEventsArr[i] : 0;
      if (Number.isNaN(a) && Number.isNaN(b) && Number.isNaN(c) && Number.isNaN(d) && ev === 0) continue;
      const ratios: WheelSlipRatios = [
        Number.isNaN(a) ? null : a,
        Number.isNaN(b) ? null : b,
        Number.isNaN(c) ? null : c,
        Number.isNaN(d) ? null : d,
      ];
      points[i].wheelSlip = {
        ratios,
        lockup: wheelsFromMask(ev & 0x0f),
        wheelspin: wheelsFromMask((ev >> 4) & 0x0f),
      };
    }
  }

  return { ...header.meta, points };
}
