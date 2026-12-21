// @ts-check
import { describe, expect, it } from 'vitest';
import { cartouche, insideMansion, storeyRows } from '../../src/hd2d/mansion.js';

describe('cartouche', () => {
  it('rises from both feet over its scrolls to its crown, the same on both sides', () => {
    const outline = cartouche(4, 3);
    expect(outline[0]).toEqual([-2, 0]);
    expect(outline[outline.length - 1]).toEqual([2, 0]);
    expect(Math.max(...outline.map(([, z]) => z))).toBe(3);
    const half = (outline.length - 1) / 2;
    expect(outline[half]).toEqual([0, 3]);
    for (let k = 0; k < half; k++) {
      const [u, z] = outline[k];
      expect(outline[outline.length - 1 - k]).toEqual([-u, z]);
    }
    // no wider than its feet
    expect(Math.max(...outline.map(([u]) => Math.abs(u)))).toBe(2);
  });
});

describe('insideMansion', () => {
  /** @type {import('../../src/hd2d/mansion.js').MansionData[]} */
  const mansions = [
    {
      name: 'Hôtel fictif',
      facade: 'render',
      outline: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      walls: [],
      tops: [],
      roofs: [],
      closing: [],
      dormers: [],
      front: null,
      towers: [{ centre: [13, 13], radius: 2, base: 5, wall: 15, top: 20 }],
    },
  ];
  it('holds its outline and its towers', () => {
    expect(insideMansion(mansions, 5, 5)).toBe(true);
    expect(insideMansion(mansions, 13.5, 13)).toBe(true);
    expect(insideMansion(mansions, 11, 5)).toBe(false);
  });
});

describe('storeyRows', () => {
  const p = {
    lowerSill: 1.4,
    lowerHeight: 2.9,
    middleSill: 5.7,
    middleHeight: 3.6,
    upperSill: 11.4,
    upperHeight: 3,
    twoStoreySill: 7.3,
    twoStoreyHeight: 3.9,
  };
  it('draws the ground floor alone, with one higher storey over it, or with two storeys', () => {
    expect(storeyRows(p, 1)).toEqual([[1.4, 2.9]]);
    expect(storeyRows(p, 3)).toEqual([
      [1.4, 2.9],
      [5.7, 3.6],
      [11.4, 3],
    ]);
    expect(storeyRows(p, 2)).toEqual([
      [1.4, 2.9],
      [7.3, 3.9],
    ]);
  });
  it('refuses other walls', () => {
    expect(() => storeyRows(p, 4)).toThrow('4 storeys');
  });
});
