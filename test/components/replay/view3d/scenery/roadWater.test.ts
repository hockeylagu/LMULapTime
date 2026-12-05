import { describe, expect, it } from 'vitest';
import { coversRoadWater, decodeRoadWater, roadWaterAt } from '../../../../../src/components/replay/view3d/scenery/roadWater.js';

/** The endpoint's answer for three elements: snapshot a = [0, 15, 4], b = [15, 15, 0]. */
function answer(t0: number, t1: number): ArrayBuffer {
  const buffer = new ArrayBuffer(12 + 2 * 2), view = new DataView(buffer);
  view.setUint32(0, 3, true); view.setFloat32(4, t0, true); view.setFloat32(8, t1, true);
  new Uint8Array(buffer, 12).set([0xf0, 0x04, 0xff, 0x00]);
  return buffer;
}

describe('road water snapshots', () => {
  it('reads the two packed snapshots, the even element in the low half', () => {
    const pair = decodeRoadWater(answer(30, 60));
    expect([pair.elements, pair.t0, pair.t1]).toEqual([3, 30, 60]);
    expect([...roadWaterAt(pair, 30)]).toEqual([0, 255, 68]);
    expect([...roadWaterAt(pair, 60)]).toEqual([255, 255, 0]);
  });
  it('blends between the snapshots by the time, holding the ends outside them', () => {
    const pair = decodeRoadWater(answer(30, 60));
    expect([...roadWaterAt(pair, 45)]).toEqual([128, 255, 34]);
    expect([...roadWaterAt(pair, 10)]).toEqual([0, 255, 68]);
    expect([...roadWaterAt(pair, 90)]).toEqual([255, 255, 0]);
  });
  it('covers the times between its snapshots, and every later time past the last one', () => {
    const pair = decodeRoadWater(answer(30, 60));
    expect([coversRoadWater(pair, 29), coversRoadWater(pair, 30), coversRoadWater(pair, 59), coversRoadWater(pair, 60)]).toEqual([false, true, true, false]);
    const last = decodeRoadWater(answer(600, 600));
    expect([coversRoadWater(last, 599), coversRoadWater(last, 900)]).toEqual([false, true]);
    expect([...roadWaterAt(last, 900)]).toEqual([0, 255, 68]);
  });
  it('refuses an answer whose length does not fit its element count', () => {
    expect(() => decodeRoadWater(answer(0, 1).slice(0, 15))).toThrow(/15 bytes for 3 elements/);
  });
});
