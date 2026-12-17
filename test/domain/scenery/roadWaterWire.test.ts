import { describe, expect, it } from 'vitest';
import { decodeRoadWaterWire, encodeRoadWaterWire } from '../../../shared/domain/scenery/roadWaterWire.js';

describe('road water wire', () => {
  it('round-trips a pair of packed snapshots, an odd element count padded to whole bytes', () => {
    const pair = { elements: 5, t0: 30, t1: 60, a: Uint8Array.of(1, 2, 3), b: Uint8Array.of(0x21, 0x43, 0x05) };
    const body = encodeRoadWaterWire(pair);
    expect([body.length, ...body.subarray(12)]).toEqual([18, 1, 2, 3, 0x21, 0x43, 0x05]);
    expect(decodeRoadWaterWire(body.buffer)).toEqual(pair);
  });

  it('refuses a body whose length does not fit its element count', () => {
    const body = encodeRoadWaterWire({ elements: 3, t0: 0, t1: 1, a: Uint8Array.of(0, 0), b: Uint8Array.of(0, 0) });
    expect(() => decodeRoadWaterWire(body.buffer.slice(0, 15))).toThrow(/15 bytes for 3 elements/);
    expect(() => decodeRoadWaterWire(body.buffer.slice(0, 8))).toThrow(/8 bytes has no header/);
  });
});
