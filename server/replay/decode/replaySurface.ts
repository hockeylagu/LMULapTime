import fs from 'node:fs';

/**
 * The replay's track surface state (docs/VCR_FORMAT.md §4.21): four bytes per surface element (rubber laid, loose material, surface
 * water, surface temperature), reset by opcode 194, seeded by opcode 139 and updated by opcode 137.
 */
export const OP_SURFACE_UPDATE = 137, OP_SURFACE_INITIAL = 139, OP_SURFACE_RESET = 194;
/** Bytes per surface element: the four channels, channel c at byte c. */
export const SURFACE_CHANNELS = 4;
/** The surface water channel: depth = byte / 255. */
export const SURFACE_WATER_CHANNEL = 2;
/** Samples per block, and the elements an initial-state block covers (four planes of 40). */
const BLOCK_SAMPLES = 160, INITIAL_ELEMENTS = 40;
/** The file offset of the first slice of a replay's frame stream. */
const FIRST_SLICE_OFFSET = 61;

/** One surface event of the replay, in stream order. */
export interface ReplaySurfaceEvent { time: number; op: number; payload: Buffer }

/** Reads `width` bits least significant first; past the end of the payload it throws (a block never runs over its payload). */
function bitReader(payload: Uint8Array) {
  let bit = 0;
  const end = payload.length * 8;
  return {
    read(width: number): number {
      if (bit + width > end) throw Error(`Surface block runs past its ${payload.length}-byte payload`);
      let value = 0;
      for (let i = 0; i < width; i++, bit++) value |= ((payload[bit >> 3] >> (bit & 7)) & 1) << i;
      return value >>> 0;
    },
    /** Whether another block follows: at least one whole byte after rounding the position up to a byte. */
    more: () => ((bit + 7) >> 3) < payload.length,
  };
}

/** The 160 bytes of one block's runs (§4.21): 4-bit values come back × 17; `coarse` marks them. */
function readRuns(bits: ReturnType<typeof bitReader>, wide: boolean, out: Uint8Array, coarse: Uint8Array): void {
  const width = wide ? 8 : 4, scale = wide ? 1 : 17;
  let at = 0;
  while (at < BLOCK_SAMPLES) {
    const remaining = BLOCK_SAMPLES - at;
    const repeat = remaining > 1 ? bits.read(1) === 1 : false;
    let length: number;
    if (remaining <= (wide ? 3 : 4)) length = remaining;
    else {
      length = 1;
      let limit = remaining - 1;
      for (;;) {
        const count = bits.read(limit <= 3 ? 2 : limit <= 7 ? 3 : 4);
        length += count;
        // A count of 15 continues, even where it leaves no limit (the next count is then 0, in 2 bits).
        if (count !== 15) break;
        limit -= 15;
      }
    }
    if (at + length > BLOCK_SAMPLES) throw Error(`Surface run of ${length} overruns its block at ${at}`);
    if (repeat) {
      out.fill(bits.read(width) * scale, at, at + length);
      coarse.fill(wide ? 0 : 1, at, at + length);
    } else {
      for (let i = 0; i < length; i++) { out[at + i] = bits.read(width) * scale; coarse[at + i] = wide ? 0 : 1; }
    }
    at += length;
  }
}

/** A 4-bit sample is not written where the stored byte already rounds to its level, so finer 8-bit detail stays. */
function store(state: Uint8Array, at: number, value: number, coarse: number): void {
  if (coarse && Math.floor((state[at] + 8) / 17) * 17 === value) return;
  state[at] = value;
}

/**
 * Applies one surface event to `state` (`elements` × 4 bytes): a reset writes its four bytes to every element; an initial or update
 * block writes its samples to consecutive elements, wrapping at the end of the array; a block starting past the last element is dropped.
 */
export function applySurfaceEvent(state: Uint8Array, elements: number, op: number, payload: Uint8Array): void {
  if (state.length !== elements * SURFACE_CHANNELS) throw Error(`Surface state of ${state.length} bytes for ${elements} elements`);
  if (op === OP_SURFACE_RESET) {
    if (payload.length !== 6) throw Error(`Surface reset of ${payload.length} bytes`);
    for (let e = 0; e < elements; e++) state.set(payload.subarray(2, 6), e * SURFACE_CHANNELS);
    return;
  }
  if (op !== OP_SURFACE_UPDATE && op !== OP_SURFACE_INITIAL) throw Error(`Opcode ${op} is not a surface event`);
  const bits = bitReader(payload), values = new Uint8Array(BLOCK_SAMPLES), coarse = new Uint8Array(BLOCK_SAMPLES);
  do {
    const channel = op === OP_SURFACE_UPDATE ? bits.read(2) : -1;
    const start = bits.read(21), wide = bits.read(1) === 1;
    readRuns(bits, wide, values, coarse);
    // A few recordings hold a stray block past the layout's last element (Laguna Seca, Fuji Classic, Road Atlanta: always a
    // handful among blocks that stay inside it, on dry roads): it is read past and dropped, and the rest of the surface stays.
    if (start >= elements) continue;
    if (channel >= 0) {
      for (let i = 0; i < BLOCK_SAMPLES; i++) store(state, ((start + i) % elements) * SURFACE_CHANNELS + channel, values[i], coarse[i]);
    } else {
      for (let c = 0; c < SURFACE_CHANNELS; c++) for (let i = 0; i < INITIAL_ELEMENTS; i++) {
        const sample = c * INITIAL_ELEMENTS + i;
        store(state, ((start + i) % elements) * SURFACE_CHANNELS + c, values[sample], coarse[sample]);
      }
    }
  } while (bits.more());
}

/**
 * The surface events of a replay file in stream order (the frame stream walk of `extractReplayDriverTrajectories`, keeping slot-255
 * opcodes 137, 139 and 194 only); it returns the time of the stream's last slice. Synchronous file reads: call it off the event loop.
 */
export function* readReplaySurfaceEvents(filePath: string): Generator<ReplaySurfaceEvent, number, void> {
  const fd = fs.openSync(filePath, 'r');
  let lastSliceTime = 0;
  try {
    const head = Buffer.alloc(64);
    fs.readSync(fd, head, 0, 64, 0);
    if (head.subarray(45, 49).toString('ascii') !== 'IRSR') throw Error(`Invalid replay file: missing IRSR magic tag in ${filePath}`);
    const end = Math.min(head.readUInt32LE(53), fs.fstatSync(fd).size);
    const CHUNK = 16 * 1024 * 1024, buf = Buffer.alloc(CHUNK);
    let filePos = FIRST_SLICE_OFFSET, carry = 0;
    while (filePos < end) {
      const want = Math.min(CHUNK - carry, end - filePos);
      if (want <= 0) break;
      fs.readSync(fd, buf, carry, want, filePos);
      const length = carry + want;
      filePos += want;
      let sp = 0;
      for (;;) {
        if (sp + 6 > length) break;
        const sliceTime = buf.readFloatLE(sp), count = buf.readUInt16LE(sp + 4);
        if (count > 250 || sliceTime < 0 || sliceTime > 100000) { filePos = end; break; }
        // A whole slice must be in the buffer before any of its events is taken.
        let probe = sp + 6, whole = true;
        for (let e = 0; e < count; e++) {
          if (probe + 4 > length) { whole = false; break; }
          probe += 5 + ((buf.readUInt32LE(probe) >>> 8) & 0x1ff);
          if (probe > length) { whole = false; break; }
        }
        if (!whole) break;
        lastSliceTime = Math.max(lastSliceTime, sliceTime);
        let at = sp + 6;
        for (let e = 0; e < count; e++) {
          const header = buf.readUInt32LE(at), size = (header >>> 8) & 0x1ff, op = (header >>> 17) & 0x1ff;
          if ((header & 0xff) === 255 && (op === OP_SURFACE_UPDATE || op === OP_SURFACE_INITIAL || op === OP_SURFACE_RESET)) {
            yield {time: sliceTime + buf[at + 4] / 4000, op, payload: Buffer.from(buf.subarray(at + 5, at + 5 + size))};
          }
          at += 5 + size;
        }
        sp = at;
      }
      carry = length - sp;
      if (carry > 0) buf.copy(buf, 0, sp, length);
    }
  } finally { fs.closeSync(fd); }
  return lastSliceTime;
}

/** Session seconds between two road water snapshots. */
export const ROAD_WATER_STEP_SEC = 30;

/** A replay's surface water over time: snapshot k is the water at session time k × `stepSec`. */
export interface RoadWaterSeries {
  elements: number;
  stepSec: number;
  /** 4 bits per element (level = round(byte / 17), the byte restored as level × 17), low nibble = even element: ceil(elements / 2) bytes. */
  snapshots: Uint8Array[];
}

/** The water channel of a surface state, packed 4 bits per element. */
export function packRoadWater(state: Uint8Array, elements: number): Uint8Array {
  const packed = new Uint8Array(Math.ceil(elements / 2));
  for (let e = 0; e < elements; e++) {
    const level = Math.round(state[e * SURFACE_CHANNELS + SURFACE_WATER_CHANNEL] / 17);
    packed[e >> 1] |= (e & 1) ? level << 4 : level;
  }
  return packed;
}

/**
 * One pass over a replay's surface events: the water at session time 0, 30, 60 … up to the stream's last slice, each snapshot after every
 * event at or before its time. A replay whose road never holds water keeps the one snapshot at 0.
 */
export function buildRoadWater(filePath: string, elements: number): RoadWaterSeries {
  const state = new Uint8Array(elements * SURFACE_CHANNELS), snapshots: Uint8Array[] = [];
  let next = 0;
  const take = () => { snapshots.push(packRoadWater(state, elements)); next += ROAD_WATER_STEP_SEC; };
  const events = readReplaySurfaceEvents(filePath);
  let step = events.next();
  for (; !step.done; step = events.next()) {
    while (step.value.time > next) take();
    applySurfaceEvent(state, elements, step.value.op, step.value.payload);
  }
  while (next <= step.value) take();
  const dry = snapshots.every(snapshot => snapshot.every(byte => byte === 0));
  return {elements, stepSec: ROAD_WATER_STEP_SEC, snapshots: dry ? snapshots.slice(0, 1) : snapshots};
}
