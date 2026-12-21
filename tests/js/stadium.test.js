// @ts-check
import { describe, expect, it } from 'vitest';
import { along, insideStadium, roofHeight } from '../../src/hd2d/stadium.js';
import { skips } from '../../src/hd2d/landmarks.js';
import { SETTINGS } from './fixtures.js';

const p = SETTINGS.stadium;

describe('roofHeight', () => {
  it('swells from its inner edge up to the crest, then falls to the eave on the outline', () => {
    expect(roofHeight(0, 23, p)).toBeCloseTo(p.roofInnerHeight);
    expect(roofHeight(p.roofCrest, 23, p)).toBeCloseTo(23);
    expect(roofHeight(1, 23, p)).toBeCloseTo(p.eaveHeight);
    expect(roofHeight(p.roofCrest / 2, 23, p)).toBeLessThan(23);
    expect(roofHeight((1 + p.roofCrest) / 2, 23, p)).toBeGreaterThan(p.eaveHeight);
  });

  it('stays above the top row of the stands', () => {
    const u = (p.standDepth - p.roofInner) / (1 - p.roofInner);
    expect(roofHeight(u, 23, p)).toBeGreaterThan(p.standTop + 2);
  });
});

describe('along', () => {
  it('goes from the edge of the pitch to the outline', () => {
    expect(along([0, 0, 10, 20], 0)).toEqual([0, 0]);
    expect(along([0, 0, 10, 20], 0.5)).toEqual([5, 10]);
    expect(along([0, 0, 10, 20], 1)).toEqual([10, 20]);
  });
});

describe('insideStadium', () => {
  const stadiums = [
    {
      name: 'Stadium',
      height: 20,
      sections: [
        [5, 0, 10, 0],
        [0, 5, 0, 10],
        [-5, 0, -10, 0],
        [0, -5, 0, -10],
      ],
      annexes: [
        {
          ring: [
            [20, -1],
            [22, -1],
            [22, 1],
            [20, 1],
          ],
          height: 3,
        },
      ],
    },
  ];

  it('finds the buildings of the data inside the outline, pitch included', () => {
    expect(insideStadium(stadiums, 0, 0)).toBe(true);
    expect(insideStadium(stadiums, 7, 0)).toBe(true);
    expect(insideStadium(stadiums, 11, 0)).toBe(false);
    expect(insideStadium(stadiums, 21, 0)).toBe(true);
    expect(insideStadium([], 0, 0)).toBe(false);
  });

  it('leaves out the buildings of the data under a stadium drawn by hand', () => {
    const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], stadiums };
    expect(skips(data, 0, 0)).toBe(true);
    expect(skips(data, 30, 0)).toBe(false);
  });
});
