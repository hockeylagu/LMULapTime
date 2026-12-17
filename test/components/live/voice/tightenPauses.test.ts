import { describe, expect, it } from 'vitest';
import { tightenPauses, trimLeadingSilence } from '../../../../src/components/live/voice/tightenPauses.js';

const RATE = 1000;
/** Sound and silence in 10 ms frames: `S` speech, `.` silence. */
const audio = (pattern: string) => Float32Array.from(pattern.split('').flatMap(frame => Array.from({ length: 10 }, () => (frame === 'S' ? 0.5 : 0))));
const shape = (samples: Float32Array) => Array.from({ length: samples.length / 10 }, (_, index) => (samples[index * 10] > 0 ? 'S' : '.')).join('');

describe('race radio pauses', () => {
  it('cuts pauses inside a call to the limit and the silence around it to 20 ms, never the speech', () => {
    expect(shape(tightenPauses(audio('.....SSS..........SS...SS......'), RATE, 50))).toBe('..SSS.....SS...SS..');
    expect(tightenPauses(audio('....'), RATE, 50)).toHaveLength(0);
  });

  it('starts a time-critical clip at its first sound, keeping a soft one whole', () => {
    // Silence, then a sound rising from -60 dBFS (a soft "F").
    const clip = Float32Array.from([0, 0, 0.0001, 0, 0.001, 0.01, 0.3, 0.2]);
    expect(Array.from(trimLeadingSilence(clip))).toEqual(Array.from(clip.slice(4)));
    expect(trimLeadingSilence(Float32Array.from([0.3, 0]))).toHaveLength(2);
    expect(trimLeadingSilence(new Float32Array(3))).toHaveLength(3);
  });
});
