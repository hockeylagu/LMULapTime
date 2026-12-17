/**
 * The replay's road surface water between two of its stored snapshots (docs/REPLAY_CACHE_FORMAT.md#road-water): one water
 * level per RealRoad element, 4 bits (×17 back to a byte: the replay's own precision), two elements a byte with the even
 * one in the low half.
 */
export interface RoadWaterPair {
  elements: number;
  /** The session times of the two snapshots, t0 <= t1 (equal past the last one). */
  t0: number;
  t1: number;
  a: Uint8Array;
  b: Uint8Array;
}

/** The road-water endpoint's body: u32 LE elements, f32 LE t0, f32 LE t1, then the packed snapshots at t0 and at t1. */
export function encodeRoadWaterWire(pair: RoadWaterPair): Uint8Array<ArrayBuffer> {
  const packed = Math.ceil(pair.elements / 2), body = new Uint8Array(12 + 2 * packed), view = new DataView(body.buffer);
  view.setUint32(0, pair.elements, true);
  view.setFloat32(4, pair.t0, true);
  view.setFloat32(8, pair.t1, true);
  body.set(pair.a, 12);
  body.set(pair.b, 12 + packed);
  return body;
}

/** Reads the road-water endpoint's body; throws when its length does not fit its element count. */
export function decodeRoadWaterWire(buffer: ArrayBuffer): RoadWaterPair {
  if (buffer.byteLength < 12) throw Error(`Road water of ${buffer.byteLength} bytes has no header`);
  const view = new DataView(buffer), elements = view.getUint32(0, true), packed = Math.ceil(elements / 2);
  if (buffer.byteLength !== 12 + 2 * packed) throw Error(`Road water of ${buffer.byteLength} bytes for ${elements} elements`);
  return {elements, t0: view.getFloat32(4, true), t1: view.getFloat32(8, true), a: new Uint8Array(buffer, 12, packed), b: new Uint8Array(buffer, 12 + packed, packed)};
}
