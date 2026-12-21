// @ts-check
import { describe, expect, it } from 'vitest';
import { gableProfile, insideHall } from '../../src/hd2d/hall.js';
import { skips } from '../../src/hd2d/landmarks.js';

describe('gableProfile', () => {
  it('rises from the eaves to the lantern, then over its louvres to the ridge, at one pitch', () => {
    const profile = gableProfile(20, 8, 11, [4, 1]);
    expect(profile).toEqual([
      [-10, 8],
      [-2, 9.6],
      [-2, 10.6],
      [0, 11],
      [2, 10.6],
      [2, 9.6],
      [10, 8],
    ]);
    const lower = (profile[1][1] - profile[0][1]) / (profile[1][0] - profile[0][0]);
    const upper = (profile[3][1] - profile[2][1]) / (profile[3][0] - profile[2][0]);
    expect(lower).toBeCloseTo(upper);
  });
});

describe('insideHall', () => {
  const halls = [
    {
      name: 'Hall',
      ring: [
        [0, 0],
        [0, 10],
        [30, 10],
        [30, 0],
      ],
      plinth: 4,
      eave: 8,
      ridge: 11,
      lantern: [4, 1],
      annexes: [
        {
          ring: [
            [30, 3],
            [33, 3],
            [33, 7],
            [30, 7],
          ],
          height: 3,
        },
      ],
    },
  ];

  it('finds the buildings of the data standing in a hall or its annexes', () => {
    expect(insideHall(halls, 15, 5)).toBe(true);
    expect(insideHall(halls, 32, 5)).toBe(true);
    expect(insideHall(halls, 32, 9)).toBe(false);
    const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], halls };
    expect(skips(data, 15, 5)).toBe(true);
    expect(skips(data, 40, 5)).toBe(false);
  });
});
