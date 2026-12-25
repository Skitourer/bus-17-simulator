// @ts-check
import { describe, expect, it } from 'vitest';
import { ShoreIndex, linesOutside, segmentDistance } from '../../src/hd2d/shore.js';

describe('segmentDistance', () => {
  it('measures to the nearest point of the segment', () => {
    expect(segmentDistance([0, 0, 10, 0], 5, 3)).toBeCloseTo(3);
    expect(segmentDistance([0, 0, 10, 0], -4, 3)).toBeCloseTo(5);
    expect(segmentDistance([0, 0, 10, 0], 13, -4)).toBeCloseTo(5);
    expect(segmentDistance([2, 2, 2, 2], 5, 6)).toBeCloseTo(5);
  });
});

describe('ShoreIndex', () => {
  // a bank along y = 0 from x = 0 to 100, then up to (100, 50)
  const index = new ShoreIndex([[0, 0, 50, 0, 100, 0, 100, 50]], 8);

  it('gives the distance to the nearest bank', () => {
    expect(index.distance(30, 2)).toBeCloseTo(2);
    expect(index.distance(97, 20)).toBeCloseTo(3);
    expect(index.distance(-3, -4)).toBeCloseTo(5);
  });

  it('caps the distance far from any bank', () => {
    expect(index.distance(30, 7.9)).toBeCloseTo(7.9);
    expect(index.distance(30, 20)).toBe(8);
    expect(new ShoreIndex([], 5).distance(0, 0)).toBe(5);
  });
});

describe('linesOutside', () => {
  const pond = [10, -5, 20, -5, 20, 5, 10, 5];

  it('leaves out the part of a stream that runs through a water area', () => {
    const [before, after, ...rest] = linesOutside([[0, 0, 30, 0]], [pond], 1);
    expect(rest).toEqual([]);
    expect(before.slice(0, 2)).toEqual([0, 0]);
    expect(before.at(-2)).toBeCloseTo(9);
    expect(after[0]).toBeCloseTo(20, 0);
    expect(after.slice(-2)).toEqual([30, 0]);
  });

  it('keeps a stream away from the water and drops one inside it', () => {
    expect(linesOutside([[0, 9, 4, 9]], [pond], 10)).toEqual([[0, 9, 4, 9]]);
    expect(linesOutside([[12, 0, 18, 0]], [pond], 1)).toEqual([]);
    expect(linesOutside([[]], [pond], 1)).toEqual([]);
  });
});
