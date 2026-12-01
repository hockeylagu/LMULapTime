import { describe, it, expect } from 'vitest';
import { computeTheoreticalBest, computeTheoreticalGap, fasterLapTime } from '../../../shared/domain/timing/lapTimes.js';

describe('computeTheoreticalBest', () => {
  it('returns null if any sector is null or undefined or <= 0', () => {
    expect(computeTheoreticalBest(null, 30.0, 40.0)).toBeNull();
    expect(computeTheoreticalBest(25.0, null, 40.0)).toBeNull();
    expect(computeTheoreticalBest(25.0, 30.0, null)).toBeNull();
    expect(computeTheoreticalBest(0, 30.0, 40.0)).toBeNull();
  });

  it('sums valid sector times correctly', () => {
    expect(computeTheoreticalBest(25.100, 32.200, 41.300)).toBeCloseTo(98.6);
  });
});

describe('computeTheoreticalGap', () => {
  it('returns null if either bestLapTime or theoreticalBest is missing or <= 0', () => {
    expect(computeTheoreticalGap(null, 120)).toBeNull();
    expect(computeTheoreticalGap(120, null)).toBeNull();
    expect(computeTheoreticalGap(undefined, 120)).toBeNull();
    expect(computeTheoreticalGap(0, 120)).toBeNull();
    expect(computeTheoreticalGap(120, 0)).toBeNull();
    expect(computeTheoreticalGap(-5, 120)).toBeNull();
  });

  it('calculates the positive gap between actual best and theoretical best', () => {
    expect(computeTheoreticalGap(122.500, 121.200)).toBe(1.3);
    expect(computeTheoreticalGap(95.123, 95.000)).toBe(0.123);
  });

  it('clamps negative differences to 0 to prevent floating-point noise artifacts', () => {
    expect(computeTheoreticalGap(120.000, 120.000)).toBe(0);
    expect(computeTheoreticalGap(120.000, 120.0000001)).toBe(0);
  });
});

describe('fasterLapTime', () => {
  it('returns smaller valid number', () => {
    expect(fasterLapTime(null, 30.5)).toBe(30.5);
    expect(fasterLapTime(35.0, 30.5)).toBe(30.5);
    expect(fasterLapTime(25.0, 30.5)).toBe(25.0);
  });

  it('ignores null, undefined, or non-positive values', () => {
    expect(fasterLapTime(30.0, null)).toBe(30.0);
    expect(fasterLapTime(30.0, undefined)).toBe(30.0);
    expect(fasterLapTime(30.0, 0)).toBe(30.0);
    expect(fasterLapTime(30.0, -5)).toBe(30.0);
    expect(fasterLapTime(null, null)).toBeNull();
  });
});
