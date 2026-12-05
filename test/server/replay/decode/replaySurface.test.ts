import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  applySurfaceEvent, buildRoadWater, OP_SURFACE_INITIAL, OP_SURFACE_RESET, OP_SURFACE_UPDATE, packRoadWater, readReplaySurfaceEvents,
} from '../../../../server/replay/decode/replaySurface.js';
import { bitWriter, repeatBlock, resetPayload, updatePayload, writeRun, writeSurfaceReplay } from './surfaceFixture.js';

const channel = (state: Uint8Array, element: number, c: number) => state[element * 4 + c];

describe('surface events', () => {
  it('resets every element to the reset bytes', () => {
    const state = new Uint8Array(3 * 4);
    applySurfaceEvent(state, 3, OP_SURFACE_RESET, resetPayload(0, 255, 0, 147));
    expect([...state]).toEqual([0, 255, 0, 147, 0, 255, 0, 147, 0, 255, 0, 147]);
  });

  it('writes an update block to one channel of consecutive elements, wrapping at the end of the array', () => {
    const elements = 200, state = new Uint8Array(elements * 4);
    applySurfaceEvent(state, elements, OP_SURFACE_UPDATE, updatePayload(2, 150, 90));
    expect(channel(state, 150, 2)).toBe(90);
    expect(channel(state, 199, 2)).toBe(90);
    // 160 samples from 150: the last 110 wrap to elements 0..109.
    expect(channel(state, 109, 2)).toBe(90);
    expect(channel(state, 110, 2)).toBe(0);
    expect(channel(state, 150, 0)).toBe(0);
  });

  it('reads literal runs and a count of 15 that leaves no limit, and several blocks in one payload', () => {
    const elements = 400, state = new Uint8Array(elements * 4), writer = bitWriter();
    // Block 1, 8-bit: a literal run of 2, then a repeat of 158 (counts 15 × 10 + 7 against limits 157 .. 7).
    writer.write(0, 2).write(10, 21).write(1, 1);
    writeRun(writer, 0, 2, true, [11, 12]);
    writeRun(writer, 2, 158, true, [40]);
    // Block 2, 8-bit: a repeat of 144, then one of the last 16 (a count of 15 leaves a limit of 0: a 2-bit count of 0 follows).
    writer.write(1, 2).write(300, 21).write(1, 1);
    writeRun(writer, 0, 144, true, [6]);
    writeRun(writer, 144, 16, true, [5]);
    applySurfaceEvent(state, elements, OP_SURFACE_UPDATE, writer.bytes());
    expect([channel(state, 10, 0), channel(state, 11, 0), channel(state, 12, 0), channel(state, 169, 0)]).toEqual([11, 12, 40, 40]);
    expect([channel(state, 300, 1), channel(state, 43, 1), channel(state, 44, 1), channel(state, 59, 1), channel(state, 60, 1)]).toEqual([6, 6, 5, 5, 0]);
  });

  it('expands 4-bit samples by 17 and keeps a finer byte that rounds to the same 4-bit level', () => {
    const elements = 160, state = new Uint8Array(elements * 4);
    state[0] = 100; // Rounds to 102 (level 6): a 4-bit 6 leaves it.
    state[4] = 60; // Level 4: a 4-bit 6 writes 102.
    const writer = bitWriter();
    repeatBlock(writer, 0, 0, false, 6);
    applySurfaceEvent(state, elements, OP_SURFACE_UPDATE, writer.bytes());
    expect([channel(state, 0, 0), channel(state, 1, 0), channel(state, 2, 0)]).toEqual([100, 102, 102]);
  });

  it('writes an initial block as four planes of 40 elements', () => {
    const elements = 100, state = new Uint8Array(elements * 4), writer = bitWriter();
    writer.write(20, 21).write(1, 1);
    for (let plane = 0; plane < 4; plane++) writeRun(writer, plane * 40, 40, true, [10 * (plane + 1)]);
    applySurfaceEvent(state, elements, OP_SURFACE_INITIAL, writer.bytes());
    expect([...state.subarray(20 * 4, 21 * 4)]).toEqual([10, 20, 30, 40]);
    expect([...state.subarray(59 * 4, 60 * 4)]).toEqual([10, 20, 30, 40]);
    expect([...state.subarray(60 * 4, 61 * 4)]).toEqual([0, 0, 0, 0]);
  });

  it('refuses a block that runs past its payload', () => {
    const writer = bitWriter();
    writer.write(0, 2).write(0, 21).write(1, 1);
    expect(() => applySurfaceEvent(new Uint8Array(400), 100, OP_SURFACE_UPDATE, writer.bytes())).toThrow(/runs past/);
  });

  it('drops a stray block starting past the last element and keeps the blocks after it', () => {
    const stray = bitWriter();
    repeatBlock(stray, 2, 500, true, 9);
    repeatBlock(stray, 2, 0, true, 40);
    const state = new Uint8Array(400 * 4);
    applySurfaceEvent(state, 400, OP_SURFACE_UPDATE, stray.bytes());
    const water = state.filter((_, i) => i % 4 === 2);
    expect([new Set(water.slice(0, 160)), new Set(water.slice(160))]).toEqual([new Set([40]), new Set([0])]);
  });
});

describe('replay surface water', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surface-')), file = path.join(dir, 'surface.Vcr');
  afterAll(() => fs.rmSync(dir, {recursive: true, force: true}));

  it('reads the surface events in order with their times, and returns the last slice time', () => {
    writeSurfaceReplay(file, [{time: 1, op: OP_SURFACE_RESET, payload: resetPayload(0, 255, 0, 100)}, {time: 2.5, op: OP_SURFACE_UPDATE, payload: updatePayload(0, 0, 9)}], 7);
    const events = readReplaySurfaceEvents(file), seen: number[][] = [];
    let step = events.next();
    for (; !step.done; step = events.next()) seen.push([step.value.op, step.value.time]);
    expect(seen).toEqual([[OP_SURFACE_RESET, 1], [OP_SURFACE_UPDATE, 2.5]]);
    expect(step.value).toBe(7);
  });

  it('packs water 4 bits per element, rounded to levels of 17, the even element in the low nibble', () => {
    const state = new Uint8Array(3 * 4);
    state[2] = 8; state[6] = 9; state[10] = 255;
    expect([...packRoadWater(state, 3)]).toEqual([0x10, 0x0f]);
  });

  it('takes a snapshot every 30 s up to the end, after every event at or before its time', () => {
    // A reset leaves water level 2 everywhere; an update at 30 s brings elements 0..159 to level 10; the reset at 95 s is past the last snapshot.
    writeSurfaceReplay(file, [
      {time: 1, op: OP_SURFACE_RESET, payload: resetPayload(0, 0, 34, 100)},
      {time: 30, op: OP_SURFACE_UPDATE, payload: updatePayload(2, 0, 170)},
      {time: 95, op: OP_SURFACE_RESET, payload: resetPayload(0, 0, 255, 100)},
    ], 100);
    const series = buildRoadWater(file, 201);
    expect(series).toMatchObject({elements: 201, stepSec: 30});
    expect(series.snapshots).toHaveLength(4);
    expect(series.snapshots.every(snapshot => snapshot.length === 101)).toBe(true);
    expect(series.snapshots[0].every(byte => byte === 0)).toBe(true);
    expect([series.snapshots[1][0], series.snapshots[1][79], series.snapshots[1][80], series.snapshots[1][100]]).toEqual([0xaa, 0xaa, 0x22, 0x02]);
    expect(series.snapshots[3]).toEqual(series.snapshots[1]);
  });

  it('keeps one snapshot for a replay whose road never holds water', () => {
    writeSurfaceReplay(file, [{time: 1, op: OP_SURFACE_RESET, payload: resetPayload(40, 0, 0, 100)}, {time: 50, op: OP_SURFACE_UPDATE, payload: updatePayload(0, 0, 90)}], 300);
    const series = buildRoadWater(file, 200);
    expect(series.snapshots).toHaveLength(1);
    expect(series.snapshots[0].every(byte => byte === 0)).toBe(true);
  });
});
