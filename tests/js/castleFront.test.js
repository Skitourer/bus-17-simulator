// @ts-check
import { describe, expect, it } from 'vitest';
import { archOutline, convexFace, frontTriangles } from '../../src/hd2d/castleFront.js';
import { SETTINGS } from './fixtures.js';

/** Signed area of triangles seen from outside, on the face. @param {number[][]} corners */
const area = (corners) => {
  let sum = 0;
  for (let k = 0; k < corners.length; k += 3) {
    const [a, b, c] = corners.slice(k, k + 3);
    sum += ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  return sum;
};

/** A fictitious front, 10 m wide, its upper part narrower. */
const front = {
  ring: [[0, 0], [10, 0], [10, 1], [0, 1]], // prettier-ignore
  outline: [[0, 0], [10, 0], [10, 5], [7, 5], [7, 8], [3, 8], [3, 5], [0, 5]], // prettier-ignore
  mouldings: [[0, 10, 4, 5, 0.5]],
  pediments: [[5, 8, 4, 2, 0.3]],
  niches: [[2, 1, 1, 2]],
  doors: [[5, 0, 2, 3]],
  clocks: [],
};

describe('archOutline', () => {
  it('runs round an opening up to its height', () => {
    const points = archOutline([2, 1, 1, 2], 8);
    expect(Math.max(...points.map(([, z]) => z))).toBeCloseTo(3);
    expect(Math.min(...points.map(([s]) => s))).toBeCloseTo(1.5);
    // the rectangle under the arch, then its half disc, cut into eight
    expect(area(convexFace(points, 0))).toBeCloseTo(1.5 + (8 * 0.25 * Math.sin(Math.PI / 8)) / 2);
  });
});

describe('frontTriangles', () => {
  const parts = frontTriangles(front, SETTINGS.castles);

  it('fills its outline, one depth thick', () => {
    const face = parts.wall.slice(0, 3 * (front.outline.length - 2));
    expect(area(face)).toBeCloseTo(50 + 12);
    expect(Math.min(...parts.wall.map(([, , out]) => out))).toBeCloseTo(-1);
  });

  it('puts its cornice and its pediment out of the face', () => {
    expect(Math.max(...parts.trim.map(([, , out]) => out))).toBeCloseTo(0.5);
    expect(Math.max(...parts.trim.map(([, z]) => z))).toBeCloseTo(10);
  });

  it('has a dark niche and a door', () => {
    expect(Math.max(...parts.shade.map(([, z]) => z))).toBeCloseTo(3);
    expect(area(parts.door)).toBeCloseTo(6);
  });
});
