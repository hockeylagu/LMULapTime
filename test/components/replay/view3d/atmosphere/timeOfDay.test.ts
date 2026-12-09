import { expect, it } from 'vitest';
import { timeOfDayPosition } from '../../../../../shared/packageContract/timeOfDay.js';
import { blendOvercast, overcastShare, profilesAt, weatherWeight } from '../../../../../src/components/replay/view3d/atmosphere/timeOfDay.js';

it('interpolates and clamps by sun elevation, including exact knots', () => {
  const knots = [-5, 0, 2, 6.5, 22, 45, 65];
  expect(timeOfDayPosition(knots, -10)).toBe(0);
  expect(timeOfDayPosition(knots, 0)).toBe(1);
  expect(timeOfDayPosition(knots, 45)).toBe(5);
  expect(timeOfDayPosition(knots, 55)).toBe(5.5);
  expect(timeOfDayPosition(knots, 80)).toBe(6);
  expect(timeOfDayPosition([0], 20)).toBe(0);
});

it('takes the two profiles around a position and holds the last', () => {
  expect(profilesAt(['a', 'b', 'c'], 1.5)).toEqual(['b', 'c', 0.5]);
  expect(profilesAt(['a', 'b', 'c'], 2)).toEqual(['c', 'c', 0]);
  expect(profilesAt(['a', 'b', 'c'], 0)).toEqual(['a', 'b', 0]);
});

it('weighs the overcast look by the cover squared, raised to the profile power', () => {
  expect(weatherWeight({cloudCover: 0.5}, 2)).toBeCloseTo(0.0625, 12);
  expect(weatherWeight({cloudCover: 1}, 3)).toBe(1);
  expect(weatherWeight({cloudCover: 0}, 1)).toBe(0);
});

it('weighs by the share the sun hides under the cover, or by the share shown where the weather holds one', () => {
  expect(overcastShare(0.8, 0.25)).toBeCloseTo(0.6, 12);
  expect(weatherWeight({cloudCover: 0.8, sunVisibility: 0.25}, 1)).toBeCloseTo(0.6, 12);
  expect(weatherWeight({cloudCover: 0.8, sunVisibility: 0.25, overcast: 0.1}, 2)).toBeCloseTo(0.01, 12);
});

it('moves the shown share toward the weather at most the blend rate per second, either way, and lands on it', () => {
  expect(blendOvercast(0.1, 0.9, 0.25, 1)).toBeCloseTo(0.35, 12);
  expect(blendOvercast(0.9, 0.1, 0.25, 0.4)).toBeCloseTo(0.8, 12);
  expect(blendOvercast(0.5, 0.52, 0.25, 1)).toBe(0.52);
  expect(blendOvercast(0.5, 0.9, 0.25, 0)).toBe(0.5);
});
