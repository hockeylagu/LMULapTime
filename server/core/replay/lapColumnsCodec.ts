import { promisify } from 'node:util';
import zlib from 'node:zlib';

/**
 * Binary storage of a lap's columns (replay_trajectories.trajectory_br), see docs/REPLAY_CACHE_FORMAT.md.
 *
 * Layout, Brotli-compressed: magic `LMTB`, one byte encoding version, a u32 header length, the header JSON (the lap
 * without its columns, plus one descriptor per column), then each column's parts. Each column takes the smallest
 * exact form: numbers with 0-4 decimals (or a power-of-two fraction) as whole step counts, differenced 0-3 times,
 * zigzagged and stored in as many byte planes as they need; else float32, else float64; booleans as bytes;
 * four-wheel tuples as four numeric columns. The encoder reads every column back and falls back to a wider
 * form on any difference, so storage never changes a value.
 */

export type LapValue = number | boolean | [number, number, number, number];
export type LapColumn = Array<LapValue | null>;

export interface StoredLapColumns {
  pointsLength: number;
  columns: Record<string, LapColumn>;
}

const MAGIC = Buffer.from('LMTB', 'latin1');
const ENCODING_VERSION = 2;
const PREFIX_BYTES = MAGIC.length + 1 + 4;
const MAX_DECIMALS = 4;
/** Scaled values stay below this, so their residuals stay exact in a double. */
const MAX_SCALED = 2 ** 30;
/** Difference orders tried per column: 0 for held values, 1 for most channels, 2-3 for smooth ones (time, position). */
const MAX_ORDER = 3;
/** A zigzagged residual must fit four byte planes. */
const MAX_ZIGZAG = 2 ** 32;
const BROTLI_QUALITY = 9;

/**
 * `scaled`: value = n × step / factor, factor 10^decimals, or 2^decimals when `binary`; step defaults to 1. The step
 * counts n are differenced `order` times, zigzagged and stored in `width` byte planes.
 */
type ScaledForm = { kind: 'scaled'; decimals: number; binary?: true };
type NumberKind = ScaledForm | { kind: 'f32' } | { kind: 'f64' };
type NumberDescriptor = { kind: 'f32' | 'f64' } | (ScaledForm & { step?: number; order: number; width: number });
type Descriptor =
  | (NumberDescriptor & { nullable: boolean; parts: number[] })
  | { kind: 'bool'; parts: number[] }
  | { kind: 'tuple4'; nullable: boolean; items: Descriptor[]; parts: number[] }
  | { kind: 'json'; parts: number[] };

interface Header { lap: { pointsLength: number }; columns: Array<{ key: string; column: Descriptor }> }
interface Encoded { descriptor: Descriptor; parts: Buffer[] }

const isTuple = (value: unknown): value is [number, number, number, number] =>
  Array.isArray(value) && value.length === 4
  && typeof value[0] === 'number' && typeof value[1] === 'number' && typeof value[2] === 'number' && typeof value[3] === 'number';

export function sameValue(left: LapValue | null, right: LapValue | null): boolean {
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((v, i) => Object.is(v, right[i]));
  return Object.is(left, right);
}

function sameColumn(left: LapColumn, right: LapColumn): boolean {
  for (let i = 0; i < left.length; i++) if (!sameValue(left[i], right[i])) return false;
  return true;
}

// The low bit survives ToInt32 for any integer below 2^53; % on a double is a slow fmod call.
const unzigzag = (z: number) => ((z & 1) === 0 ? z / 2 : -(z + 1) / 2);
const bytesFor = (z: number) => (z < 0x100 ? 1 : z < 0x10000 ? 2 : z < 0x1000000 ? 3 : 4);

/** Unsigned values below 2^32 as `width` planes (all first bytes, then all second bytes...): small values compress best. */
function toPlanes(values: Float64Array, width: number): Buffer {
  const n = values.length;
  const out = Buffer.allocUnsafe(n * width);
  if (width === 1) {
    for (let i = 0; i < n; i++) out[i] = values[i] & 0xff;
  } else if (width === 2) {
    for (let i = 0; i < n; i++) {
      const v = values[i] >>> 0;
      out[i] = v & 0xff;
      out[n + i] = (v >>> 8) & 0xff;
    }
  } else if (width === 3) {
    const n2 = n * 2;
    for (let i = 0; i < n; i++) {
      const v = values[i] >>> 0;
      out[i] = v & 0xff;
      out[n + i] = (v >>> 8) & 0xff;
      out[n2 + i] = (v >>> 16) & 0xff;
    }
  } else {
    const n2 = n * 2;
    const n3 = n * 3;
    for (let i = 0; i < n; i++) {
      const v = values[i] >>> 0;
      out[i] = v & 0xff;
      out[n + i] = (v >>> 8) & 0xff;
      out[n2 + i] = (v >>> 16) & 0xff;
      out[n3 + i] = (v >>> 24) & 0xff;
    }
  }
  return out;
}

function fromPlanes(planes: Buffer, width: number, out: Float64Array = new Float64Array(planes.length / width)): Float64Array {
  const n = out.length;
  if (width === 1) {
    for (let i = 0; i < n; i++) out[i] = planes[i];
  } else if (width === 2) {
    for (let i = 0; i < n; i++) out[i] = (planes[n + i] << 8) | planes[i];
  } else if (width === 3) {
    const n2 = n * 2;
    for (let i = 0; i < n; i++) out[i] = (planes[n2 + i] << 16) | (planes[n + i] << 8) | planes[i];
  } else {
    const n2 = n * 2;
    const n3 = n * 3;
    for (let i = 0; i < n; i++) {
      out[i] = planes[n3 + i] * 0x1000000 + ((planes[n2 + i] << 16) | (planes[n + i] << 8) | planes[i]);
    }
  }
  return out;
}

/** Differences `values` in place, last sample first, so it needs no second array. */
function difference(values: Float64Array): void {
  for (let i = values.length - 1; i > 0; i--) values[i] -= values[i - 1];
}

/** log2(1 + z) for the small residuals most columns hold, the same values Math.log2 gives. */
const LOG2_ONE_PLUS = Float64Array.from({ length: 4096 }, (_, z) => Math.log2(1 + z));

/**
 * Work arrays for one numeric column, reused from column to column: fresh typed arrays per column are
 * external memory, and their churn set off full garbage collections of the decoder's whole heap.
 */
let workBuffer = new Float64Array(0);
function workArrays(n: number): [Float64Array, Float64Array, Float64Array, Float64Array] {
  if (workBuffer.length < 4 * n) workBuffer = new Float64Array(4 * Math.max(n, 4096));
  return [0, 1, 2, 3].map(slot => workBuffer.subarray(slot * n, (slot + 1) * n)) as [Float64Array, Float64Array, Float64Array, Float64Array];
}

/**
 * The zigzagged residuals of the order (0-3) that need the fewest bits; order 0 always fits. Overwrites the work
 * arrays; the returned values are one of them, read before the next column is encoded.
 */
function smallestResiduals(residual: Float64Array, work: Float64Array, spare: Float64Array): { order: number; values: Float64Array; largest: number } {
  const n = residual.length;
  let bestOrder = 0;
  let bestBits = Infinity;
  let bestValues = work;
  let bestLargest = 0;
  let candidate = spare;

  for (let order = 0; order <= MAX_ORDER; order++) {
    if (order > 0) difference(residual);
    let bits = 0;
    let largest = 0;
    let valid = true;
    for (let i = 0; i < n; i++) {
      const r = residual[i];
      const z = r >= 0 ? 2 * r : -2 * r - 1;
      if (z >= MAX_ZIGZAG) {
        valid = false;
        break;
      }
      candidate[i] = z;
      if (z > largest) largest = z;
      bits += z < LOG2_ONE_PLUS.length ? LOG2_ONE_PLUS[z] : Math.log2(1 + z);
      if (bits >= bestBits) {
        valid = false;
        break;
      }
    }
    if (valid && bits < bestBits) {
      bestOrder = order;
      bestBits = bits;
      bestLargest = largest;
      const swap = bestValues;
      bestValues = candidate;
      candidate = swap;
    }
  }
  return { order: bestOrder, values: bestValues, largest: bestLargest };
}

function integrate(values: Float64Array, order: number): Float64Array {
  for (let k = 0; k < order; k++) for (let i = 1; i < values.length; i++) values[i] += values[i - 1];
  return values;
}

const MAX_BINARY_BITS = 16;
const scale = (kind: { decimals: number; binary?: true }) => (kind.binary ? 2 ** kind.decimals : 10 ** kind.decimals);
const gcd = (a: number, b: number): number => { while (b) [a, b] = [b, a % b]; return a; };

const NUMBER_FORMS: ReadonlyArray<{ form: ScaledForm; factor: number }> = [
  ...Array.from({ length: MAX_DECIMALS + 1 }, (_, decimals) => ({
    form: { kind: 'scaled' as const, decimals },
    factor: 10 ** decimals,
  })),
  ...Array.from({ length: MAX_BINARY_BITS }, (_, index) => ({
    form: { kind: 'scaled' as const, decimals: index + 1, binary: true as const },
    factor: 2 ** (index + 1),
  })),
];

function numberKind(values: ReadonlyArray<number | null>): NumberKind {
  const n = values.length;
  // Find the first non-null, non-zero value once so non-matching scales reject in O(1).
  let firstNonZero = -1;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v !== null && v !== 0) {
      firstNonZero = i;
      break;
    }
  }
  for (let f = 0; f < NUMBER_FORMS.length; f++) {
    const { form, factor } = NUMBER_FORMS[f];
    if (firstNonZero !== -1) {
      const sample = values[firstNonZero]!;
      if (!(Math.abs(sample * factor) < MAX_SCALED && Object.is(Math.round(sample * factor) / factor + 0, sample))) {
        continue;
      }
    }
    let fits = true;
    for (let i = 0; i < n; i++) {
      const v = values[i];
      if (v !== null && !(Math.abs(v * factor) < MAX_SCALED && Object.is(Math.round(v * factor) / factor + 0, v))) {
        fits = false;
        break;
      }
    }
    if (fits) return form;
  }
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v !== null && !Object.is(Math.fround(v), v)) return { kind: 'f64' };
  }
  return { kind: 'f32' };
}

function nullMask(values: ReadonlyArray<unknown>): Buffer | null {
  const n = values.length;
  let firstNull = -1;
  for (let i = 0; i < n; i++) {
    if (values[i] === null) { firstNull = i; break; }
  }
  if (firstNull === -1) return null;
  const mask = Buffer.alloc(n);
  for (let i = firstNull; i < n; i++) {
    if (values[i] === null) mask[i] = 1;
  }
  return mask;
}

function encodeNumbers(values: ReadonlyArray<number | null>, kind: NumberKind): Encoded {
  const mask = nullMask(values);
  let data: Buffer;
  let form: NumberDescriptor;
  if (kind.kind === 'scaled') {
    const factor = scale(kind);
    // A null keeps the previous count, so it adds nothing to the residuals.
    const [units, best, spare] = workArrays(values.length);
    // Values on a coarser grid (wheel speed in 1/16 steps, load in 1000s) store their step count.
    let step = 0;
    let previous = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v !== null) {
        previous = Math.round(v * factor);
        if (step !== 1) step = gcd(step, Math.abs(previous));
      }
      units[i] = previous;
    }
    step ||= 1;
    if (step > 1) for (let i = 0; i < units.length; i++) units[i] /= step;
    const { order, values: residuals, largest } = smallestResiduals(units, best, spare);
    const width = bytesFor(largest);
    form = { ...kind, ...(step > 1 ? { step } : {}), order, width };
    data = toPlanes(residuals, width);
  } else {
    form = kind;
    const n = values.length;
    const array = kind.kind === 'f32' ? new Float32Array(n) : new Float64Array(n);
    for (let i = 0; i < n; i++) array[i] = values[i] ?? 0;
    data = Buffer.from(array.buffer);
  }
  const parts = mask ? [mask, data] : [data];
  return { descriptor: { ...form, nullable: mask !== null, parts: parts.map(p => p.length) }, parts };
}

function encodeCandidate(values: LapColumn, numberForm?: NumberKind): Encoded {
  const n = values.length;
  let allBool = true;
  let allNum = true;
  let allTuple = true;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null) continue;
    if (allBool && typeof v !== 'boolean') allBool = false;
    if (allNum && typeof v !== 'number') allNum = false;
    if (allTuple && !isTuple(v)) allTuple = false;
    if (!allBool && !allNum && !allTuple) break;
  }
  if (allBool) {
    const part = Buffer.allocUnsafe(n);
    for (let i = 0; i < n; i++) {
      const v = values[i];
      part[i] = v === null ? 2 : v ? 1 : 0;
    }
    return { descriptor: { kind: 'bool', parts: [part.length] }, parts: [part] };
  }
  if (allNum) {
    const numbers = values as ReadonlyArray<number | null>;
    return encodeNumbers(numbers, numberForm ?? numberKind(numbers));
  }
  if (allTuple) {
    const mask = nullMask(values);
    const lane0 = new Array<number | null>(n);
    const lane1 = new Array<number | null>(n);
    const lane2 = new Array<number | null>(n);
    const lane3 = new Array<number | null>(n);
    for (let i = 0; i < n; i++) {
      const v = values[i] as [number, number, number, number] | null;
      if (v === null) {
        lane0[i] = null; lane1[i] = null; lane2[i] = null; lane3[i] = null;
      } else {
        lane0[i] = v[0]; lane1[i] = v[1]; lane2[i] = v[2]; lane3[i] = v[3];
      }
    }
    const items = [encodeColumn(lane0), encodeColumn(lane1), encodeColumn(lane2), encodeColumn(lane3)];
    const parts = [...(mask ? [mask] : []), ...items.flatMap(item => item.parts)];
    return { descriptor: { kind: 'tuple4', nullable: mask !== null, items: items.map(item => item.descriptor), parts: parts.map(p => p.length) }, parts };
  }
  const part = Buffer.from(JSON.stringify(values), 'utf8');
  return { descriptor: { kind: 'json', parts: [part.length] }, parts: [part] };
}

/** Verifies a numeric encoding matches `values` with Object.is without allocating a boxed JS array. */
function verifyNumericEncoded(descriptor: NumberDescriptor & { nullable: boolean }, parts: Buffer[], values: LapColumn): boolean {
  const mask = descriptor.nullable ? parts[0] : null;
  const data = descriptor.nullable ? parts[1] : parts[0];
  const n = values.length;
  if (descriptor.kind === 'scaled') {
    if (data.length !== n * descriptor.width) return false;
    const units = fromPlanes(data, descriptor.width, workArrays(n)[3]);
    for (let i = 0; i < n; i++) units[i] = unzigzag(units[i]);
    integrate(units, descriptor.order);
    const factor = scale(descriptor);
    const step = descriptor.step ?? 1;
    for (let i = 0; i < n; i++) {
      const decoded = mask && mask[i] ? null : (units[i] * step) / factor + 0;
      if (!Object.is(decoded, values[i])) return false;
    }
    return true;
  }
  const array = descriptor.kind === 'f32'
    ? new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4)
    : new Float64Array(data.buffer, data.byteOffset, data.byteLength / 8);
  if (array.length !== n) return false;
  for (let i = 0; i < n; i++) {
    const decoded = mask && mask[i] ? null : array[i];
    if (!Object.is(decoded, values[i])) return false;
  }
  return true;
}

/** The smallest form that reads back every value unchanged; wider forms only when a narrower one would differ. */
function encodeColumn(values: LapColumn): Encoded {
  const first = encodeCandidate(values);
  const { descriptor } = first;
  // `bool` is an exact 3-state byte map; `tuple4` items were each verified by their own `encodeColumn`.
  if (descriptor.kind === 'bool' || descriptor.kind === 'tuple4') return first;
  if (descriptor.kind === 'scaled' || descriptor.kind === 'f32' || descriptor.kind === 'f64') {
    if (verifyNumericEncoded(descriptor, first.parts, values)) return first;
    const wide = encodeCandidate(values, { kind: 'f64' });
    if (wide.descriptor.kind === 'f64' && verifyNumericEncoded(wide.descriptor, wide.parts, values)) return wide;
  } else {
    let at = 0;
    const decoded = decodeColumn(descriptor, values.length, () => first.parts[at++]);
    if (decoded.length === values.length && sameColumn(decoded, values)) return first;
  }
  const part = Buffer.from(JSON.stringify(values), 'utf8');
  const fallback: Encoded = { descriptor: { kind: 'json', parts: [part.length] }, parts: [part] };
  const decoded = decodeColumn(fallback.descriptor, values.length, () => part);
  if (!decoded.every((v, i) => sameValue(v, values[i]))) throw new Error('Lap column cannot be stored without changing a value');
  return fallback;
}

function decodeNumbers(descriptor: NumberDescriptor & { nullable: boolean }, length: number, take: () => Buffer): Array<number | null> {
  const mask = descriptor.nullable ? take() : null;
  const data = take();
  const out = new Array<number | null>(length);
  if (descriptor.kind === 'scaled') {
    const units = fromPlanes(data, descriptor.width);
    for (let i = 0; i < units.length; i++) units[i] = unzigzag(units[i]);
    integrate(units, descriptor.order);
    const factor = scale(descriptor);
    const step = descriptor.step ?? 1;
    for (let i = 0; i < length; i++) out[i] = mask && mask[i] ? null : (units[i] * step) / factor + 0;
  } else {
    const elemSize = descriptor.kind === 'f32' ? 4 : 8;
    const aligned = data.byteOffset % elemSize === 0;
    const src = aligned ? data : new Uint8Array(data);
    const array = descriptor.kind === 'f32'
      ? new Float32Array(src.buffer, src.byteOffset, length)
      : new Float64Array(src.buffer, src.byteOffset, length);
    for (let i = 0; i < length; i++) out[i] = mask && mask[i] ? null : array[i];
  }
  return out;
}

function decodeColumn(descriptor: Descriptor, length: number, take: () => Buffer): LapColumn {
  switch (descriptor.kind) {
    case 'bool': {
      const bytes = take();
      const out: LapColumn = new Array(length);
      for (let i = 0; i < length; i++) out[i] = bytes[i] === 2 ? null : bytes[i] === 1;
      return out;
    }
    case 'tuple4': {
      const mask = descriptor.nullable ? take() : null;
      const items = descriptor.items.map(item => decodeColumn(item, length, take) as Array<number | null>);
      const out: LapColumn = new Array(length);
      for (let i = 0; i < length; i++) {
        out[i] = mask && mask[i] ? null : [items[0][i]!, items[1][i]!, items[2][i]!, items[3][i]!];
      }
      return out;
    }
    case 'json':
      return JSON.parse(take().toString('utf8')) as LapColumn;
    case 'scaled':
    case 'f32':
    case 'f64':
      return decodeNumbers(descriptor, length, take);
  }
}

/** The lap's columns, uncompressed: the header and every column's parts. */
function packLapColumns(lap: StoredLapColumns): Buffer {
  const { columns, ...rest } = lap;
  const header: Header = { lap: rest, columns: [] };
  const parts: Buffer[] = [];
  for (const [key, values] of Object.entries(columns)) {
    const encoded = encodeColumn(values);
    header.columns.push({ key, column: encoded.descriptor });
    parts.push(...encoded.parts);
  }
  const headerBytes = Buffer.from(JSON.stringify(header), 'utf8');
  const prefix = Buffer.alloc(PREFIX_BYTES);
  MAGIC.copy(prefix, 0);
  prefix.writeUInt8(ENCODING_VERSION, MAGIC.length);
  prefix.writeUInt32LE(headerBytes.length, MAGIC.length + 1);
  return Buffer.concat([prefix, headerBytes, ...parts]);
}

const brotliOptions = (raw: Buffer): zlib.BrotliOptions => ({
  params: { [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length },
});

export function encodeLapColumns(lap: StoredLapColumns): Buffer {
  const raw = packLapColumns(lap);
  return zlib.brotliCompressSync(raw, brotliOptions(raw));
}

/**
 * Background Brotli runs at most this many laps at once (libuv's default thread pool size): each holds its encoder's
 * state, tens of MB, until its callback runs, and callbacks wait while this thread is busy decoding.
 */
const BACKGROUND_BROTLI_LIMIT = 4;
let backgroundRunning = 0;
const backgroundWaiting: Array<() => void> = [];

/**
 * The same bytes as encodeLapColumns. The columns are packed now; Brotli, most of the cost, runs on libuv's thread
 * pool, which starts on it at once, even while this thread stays busy decoding. Laps beyond the limit wait, packed.
 */
export function encodeLapColumnsInBackground(lap: StoredLapColumns): Promise<Buffer> {
  const raw = packLapColumns(lap);
  return new Promise((resolve, reject) => {
    const start = (): void => {
      backgroundRunning++;
      zlib.brotliCompress(raw, brotliOptions(raw), (error, blob) => {
        backgroundRunning--;
        backgroundWaiting.shift()?.();
        if (error) reject(error);
        else resolve(blob);
      });
    };
    if (backgroundRunning < BACKGROUND_BROTLI_LIMIT) start();
    else backgroundWaiting.push(start);
  });
}

/** The lap with its columns; with `keys`, only those columns are decoded (the others are skipped, not parsed). */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- Readers and tests name the stored lap shape they decode; the blob carries no type.
export function decodeLapColumns<T extends StoredLapColumns>(buffer: Uint8Array, keys?: readonly string[]): T {
  return unpackLapColumns(zlib.brotliDecompressSync(buffer), keys) as T;
}

const decompress = promisify(zlib.brotliDecompress);

export async function decodeLapColumnsInBackground<T extends StoredLapColumns>(buffer: Uint8Array): Promise<T> {
  return unpackLapColumns(await decompress(buffer)) as T;
}

function unpackLapColumns(raw: Buffer, keys?: readonly string[]): StoredLapColumns {
  if (raw.length < PREFIX_BYTES || !raw.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Replay lap row is not in the binary lap format: replay cache rewrite required (docs/REPLAY_CACHE_FORMAT.md)');
  }
  const version = raw.readUInt8(MAGIC.length);
  if (version !== ENCODING_VERSION) throw new Error(`Unknown replay lap encoding version ${version}`);
  const headerLength = raw.readUInt32LE(MAGIC.length + 1);
  const header = JSON.parse(raw.subarray(PREFIX_BYTES, PREFIX_BYTES + headerLength).toString('utf8')) as Header;
  const length = header.lap.pointsLength ?? 0;
  const wanted = keys ? new Set(keys) : null;
  let at = PREFIX_BYTES + headerLength;
  const columns: Record<string, LapColumn> = {};
  for (const { key, column } of header.columns) {
    const end = at + column.parts.reduce((sum, part) => sum + part, 0);
    if (!wanted || wanted.has(key)) {
      let offset = at;
      let part = 0;
      const take = () => {
        const bytes = raw.subarray(offset, offset + column.parts[part]);
        offset += column.parts[part++];
        return bytes;
      };
      columns[key] = decodeColumn(column, length, take);
    }
    at = end;
  }
  return { ...header.lap, columns };
}
