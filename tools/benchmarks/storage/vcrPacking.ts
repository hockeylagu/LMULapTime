import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

// Scratch-only transform of encoding 2. Keep every byte of the descriptor and every
// non-scaled part. The numeric input is already zigzagged and differenced by LMTB.
interface Descriptor {
  kind: string;
  parts: number[];
  nullable?: boolean;
  width?: number;
  items?: Descriptor[];
}
interface Header {
  lap: { pointsLength: number; constants: Record<string, unknown> };
  columns: Array<{ key: string; column: Descriptor }>;
}

export function inspect(raw: Buffer) {
  if (raw.toString('ascii', 0, 4) !== 'LMTB' || raw[4] !== 2) throw new Error('Expected LMTB v2');
  const offset = raw.readUInt32LE(5) + 9;
  const header = JSON.parse(raw.toString('utf8', 9, offset)) as Header;
  return { offset, header };
}

export function compress(bytes: Buffer, quality = 9) {
  return brotliCompressSync(bytes, { params: {
    [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
  } });
}

// Split each block into a packed low field and a unary high field (Rice code).
// Escape a quotient of 16 or more with the original 32-bit value. This bounds
// the cost of a teleport, a lap's first coordinate or an isolated sensor spike.
const BLOCK = 128;
const ESCAPE = 16;

function writeLane(bytes: Buffer, width: number): Buffer {
  const n = bytes.length / width;
  const out = Buffer.alloc(7 * n + 12);
  let bit = 0;
  function put(value: number, count: number) {
    while (count > 0) {
      const shift = bit & 7;
      const take = Math.min(8 - shift, count);
      out[bit >>> 3] |= (value & ((1 << take) - 1)) << shift;
      bit += take;
      value >>>= take;
      count -= take;
    }
  }
  const block = new Uint32Array(BLOCK);
  for (let start = 0; start < n; start += BLOCK) {
    const length = Math.min(n - start, BLOCK);
    let log = 0;
    for (let i = 0; i < length; i++) {
      let value = 0;
      for (let j = width - 1; j >= 0; j--) value = value * 256 + bytes[start + i + j * n];
      block[i] = value;
      log += 32 - Math.clz32(value);
    }
    let best = 0, cost = Infinity;
    const centre = Math.floor(log / length);
    for (let k = Math.max(0, centre - 2); k <= Math.min(31, centre + 2); k++) {
      let bits = 0;
      for (let i = 0; i < length; i++) {
        const high = block[i] >>> k;
        bits += high >= ESCAPE ? ESCAPE + 32 : high + 1 + k;
      }
      if (bits < cost) { cost = bits; best = k; }
    }
    put(best, 5);
    for (let i = 0; i < length; i++) {
      const value = block[i], high = value >>> best;
      if (high >= ESCAPE) {
        bit += ESCAPE;
        put(value, 32);
      } else {
        bit += high;
        put(1, 1);
        put(value, best);
      }
    }
  }
  const size = Math.ceil(bit / 8);
  if (size > out.length) throw new Error('Rice buffer overflow');
  return out.subarray(0, size);
}

function readLane(bytes: Buffer, n: number, width: number) {
  let bit = 0;
  function take(count: number) {
    let value = 0, pos = 0;
    while (count > 0) {
      const shift = bit & 7;
      const size = Math.min(8 - shift, count);
      value |= ((bytes[bit >>> 3] >>> shift) & ((1 << size) - 1)) << pos;
      bit += size;
      pos += size;
      count -= size;
    }
    return value >>> 0;
  }
  const out = Buffer.allocUnsafe(n * width);
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (i % BLOCK === 0) k = take(5);
    let high = 0;
    while (high < ESCAPE && take(1) === 0) high++;
    let value = high === ESCAPE ? take(32) : (high << k) | take(k);
    for (let j = 0; j < width; j++) {
      out[i + j * n] = value & 255;
      value >>>= 8;
    }
  }
  return { out, used: Math.ceil(bit / 8) };
}

// Header lengths describe the original planes. The packed counterpart is
// self-delimiting because the descriptor also gives the number of samples.
function transform(bytes: Buffer, inverse: boolean) {
  const { header, offset } = inspect(bytes);
  let at = offset;
  const parts = [bytes.subarray(0, offset)];
  function copy(length: number) {
    parts.push(bytes.subarray(at, at + length));
    at += length;
  }
  function visit(d: Descriptor) {
    if (d.kind === 'tuple4') {
      if (d.nullable) copy(d.parts[0]);
      d.items!.forEach(visit);
    } else if (d.kind === 'scaled') {
      if (d.nullable) copy(d.parts[0]);
      const length = d.parts.at(-1)!;
      if (inverse) {
        const { out, used } = readLane(bytes.subarray(at), header.lap.pointsLength, d.width!);
        parts.push(out);
        at += used;
      } else {
        parts.push(writeLane(bytes.subarray(at, at + length), d.width!));
        at += length;
      }
    } else d.parts.forEach(copy);
  }
  for (const { column } of header.columns) visit(column);
  if (at !== bytes.length) throw new Error('Invalid packed byte count');
  return Buffer.concat(parts);
}

export function packResiduals(raw: Buffer) {
  return compress(transform(raw, false));
}

export function unpackResiduals(packed: Buffer) {
  return transform(brotliDecompressSync(packed), true);
}
