// @ts-check
import { describe, expect, it } from 'vitest';
import { FootprintIndex } from '../../src/hd2d/world.js';

/** A rectangular building footprint. @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
function box(x0, y0, x1, y1) {
  return {
    ring: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    x0,
    y0,
    x1,
    y1,
  };
}

describe('FootprintIndex.hitWithin (pedestrian walls, #205)', () => {
  const index = new FootprintIndex([box(10, 10, 20, 20)], []);

  it('stops a walker inside a building, even near its wall where the bus test lets it through', () => {
    expect(index.hitWithin(15, 15, 0.3)).toBe(true);
    expect(index.hitWithin(10.5, 15, 0.3)).toBe(true);
    expect(index.hit(10.5, 15)).toBe(false);
  });

  it('stops a disc that touches the wall from outside, not one beyond its radius', () => {
    expect(index.hitWithin(9.8, 15, 0.3)).toBe(true);
    expect(index.hitWithin(9.6, 15, 0.3)).toBe(false);
    expect(index.hitWithin(5, 5, 0.3)).toBe(false);
  });

  it('finds a building in the next grid cell when the disc straddles the cell border', () => {
    // cells are 50 m wide: the walker stands in the cell of x < 50, the building starts at x = 50
    const border = new FootprintIndex([box(50, 10, 60, 20)], []);
    expect(border.hitWithin(49.8, 15, 0.3)).toBe(true);
    expect(border.hitWithin(49.5, 15, 0.3)).toBe(false);
  });

  it('forgets the buildings of a tile that is removed', () => {
    const streamed = new FootprintIndex([], []);
    streamed.add([box(0, 0, 4, 4)], '3_4');
    expect(streamed.hitWithin(2, 2, 0.3)).toBe(true);
    streamed.remove('3_4');
    expect(streamed.hitWithin(2, 2, 0.3)).toBe(false);
  });
});
