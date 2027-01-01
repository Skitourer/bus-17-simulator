// @ts-check
import { describe, expect, it } from 'vitest';
import { FaultyBox, boxPlaces } from '../../src/hd2d/faultyBox.js';
import { SETTINGS as S } from './fixtures.js';

const P = {
  ...S.arcade.boxes,
  count: 3,
  depth: 0.2,
  height: 1,
  share: 0.5,
  reach: 2,
  sparkEvery: 2,
  sparkTime: 0.5,
};
/** a tram heading east, its front at 30 m, in three modules of 10 m */
const modules = [20, 10, 0].map((x) => ({ x, y: 0, z: 5, h: 0 }));

describe('boxPlaces', () => {
  it('spreads the boxes from the front to the back, against the side of the platform', () => {
    const right = boxPlaces(modules, [10, 10, 10], 1.2, 1, P);
    expect(right.map(({ x }) => x)).toEqual([25, 15, 5]);
    for (const { y, z, h } of right) {
      expect(y).toBeCloseTo(-1.3);
      expect(z).toBe(6);
      expect(h).toBeCloseTo(-Math.PI / 2);
    }
    const [left] = boxPlaces(modules, [10, 10, 10], 1.2, -1, { ...P, count: 1 });
    expect([left.x, left.y]).toEqual([25, expect.closeTo(1.3)]);
  });
});

describe('FaultyBox', () => {
  const places = boxPlaces(modules, [10, 10, 10], 1.2, 1, P);

  it('opens the nearest closed box in reach', () => {
    const search = new FaultyBox(places, P, () => 0.5);
    expect(search.inReach(15.5, -2)).toBe(1);
    expect(search.inReach(20, -2)).toBeNull();
    expect(search.open(0)).toBe(false);
    expect(search.inReach(25, -2)).toBeNull();
    expect([search.found, search.open(1), search.found]).toEqual([false, true, true]);
  });

  it('throws sparks now and then, until it is found', () => {
    const search = new FaultyBox(places, P, () => 0);
    expect([0.1, 0.6, 2.4].map((now) => search.sparking(now))).toEqual([true, false, true]);
    search.open(0);
    expect(search.sparking(0.1)).toBe(false);
  });
});
