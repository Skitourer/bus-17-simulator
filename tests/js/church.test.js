// @ts-check
import { describe, expect, it } from 'vitest';
import { insideChurch, runningLengths } from '../../src/hd2d/church.js';
import { skips } from '../../src/hd2d/landmarks.js';

describe('runningLengths', () => {
  it('adds up the sides of a ring, closing back to its first corner', () => {
    expect(
      runningLengths([
        [0, 0],
        [3, 0],
        [3, 4],
      ]),
    ).toEqual([0, 3, 7, 12]);
  });
});

describe('insideChurch', () => {
  const square = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ s) => [
    [x, y],
    [x + s, y],
    [x + s, y + s],
    [x, y + s],
  ];
  const churches = [
    {
      name: 'Church',
      outline: square(0, 0, 20),
      eave: 10,
      ridge: 16,
      nave: square(5, 0, 10),
      transept: square(0, 5, 20),
      apse: { ring: square(0, 0, 5), apex: [2.5, 5], top: 13 },
      tower: { ring: square(20, 0, 5), shaft: 20, belfry: 25, spire: 32 },
    },
  ];

  it('finds the buildings of the data standing in a church or its tower', () => {
    expect(insideChurch(churches, 10, 10)).toBe(true);
    expect(insideChurch(churches, 22, 2)).toBe(true);
    expect(insideChurch(churches, 22, 10)).toBe(false);
    const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], churches };
    expect(skips(data, 10, 10)).toBe(true);
    expect(skips(data, 40, 10)).toBe(false);
  });
});
