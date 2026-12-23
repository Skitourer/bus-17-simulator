// @ts-check
import { describe, expect, it } from 'vitest';
import { insideChurch, upperStorey } from '../../src/hd2d/church.js';
import { prism } from '../../src/hd2d/churchParts.js';
import { runningLengths } from '../../src/hd2d/drawing.js';
import { parseSettings } from '../../src/settings/settings.js';
import game from '../../src/settings/game.json';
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

  it('finds the buildings in a chapel without a tower', () => {
    const chapel = { ...churches[0], tower: null, transept: null, apse: null };
    expect(insideChurch([chapel], 10, 10)).toBe(true);
    expect(insideChurch([chapel], 22, 2)).toBe(false);
  });
});

describe('prism', () => {
  it('raises the sides of a ring and closes its top', () => {
    /** @type {number[]} */ const P = [];
    const v = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => [x, z, -y];
    prism(
      P,
      [
        [0, 0],
        [2, 0],
        [2, 1],
        [0, 1],
      ],
      0,
      3,
      v,
    );
    // four sides of two triangles and a top of two, three corners each
    expect(P.length).toBe((4 * 2 + 2) * 3 * 3);
    const heights = P.filter((_, k) => k % 3 === 1);
    expect(Math.min(...heights)).toBe(0);
    expect(Math.max(...heights)).toBe(3);
  });
});

describe('upperStorey', () => {
  it('rises from the eaves to the apex of the pediment, symmetric about the axis of the facade', () => {
    const p = parseSettings(game).churches;
    const top = upperStorey(13, 21, p);
    expect(top[0]).toEqual([13 + p.classicalFrontWidth / 2, 21]);
    expect(top.at(-1)).toEqual([13 - p.classicalFrontWidth / 2, 21]);
    expect(Math.max(...top.map(([, z]) => z))).toBe(p.classicalPedimentTop);
    for (const [k, [s, z]] of top.entries()) {
      const [s1, z1] = top[top.length - 1 - k];
      expect(s + s1).toBeCloseTo(26);
      expect(z).toBe(z1);
    }
  });
});
