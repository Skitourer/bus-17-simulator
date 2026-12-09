// @ts-check
import { describe, expect, it } from 'vitest';
import { platformBox, platformShelters } from '../../src/hd2d/platformShelters.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.trams;

/**
 * A rectangular platform along X, from x0 to x1, between y0 and y1, closed like the tile outlines.
 * @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1
 */
const platform = (x0, x1, y0, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];
/** A straight track along X at `y`. @param {number} y */
const track = (y) => [
  [-50, y],
  [50, y],
];

/** Right of a heading: the side of the back wall. @param {number} heading */
const right = (heading) => [Math.sin(heading), -Math.cos(heading)];

describe('platformBox', () => {
  it('finds the length, width and axis of a turned rectangle', () => {
    const c = Math.cos(0.5),
      s = Math.sin(0.5);
    const ring = [
      [0, 0],
      [20, 0],
      [20, 3],
      [0, 3],
    ].map(([x, y]) => [x * c - y * s, x * s + y * c]);
    const box = platformBox(ring);
    expect(box.length).toBeCloseTo(20);
    expect(box.width).toBeCloseTo(3);
    expect(Math.abs(box.ux * c + box.uy * s)).toBeCloseTo(1);
    expect(box.cx).toBeCloseTo(10 * c - 1.5 * s);
    expect(box.cy).toBeCloseTo(10 * s + 1.5 * c);
  });
});

describe('platformShelters', () => {
  it('puts one shelter against the edge away from the track, its back wall on that side', () => {
    // track at y = 0, platform from y = 1.5 to 4.5
    const [shelter, ...more] = platformShelters(platform(-12, 12, 1.5, 4.5), [track(0)], [], P);
    expect(more).toEqual([]);
    expect(shelter.x).toBeCloseTo(0);
    expect(shelter.y).toBeCloseTo(4.5 - P.shelterBackSetback - P.shelterDepth / 2);
    expect(right(shelter.heading)[1]).toBeCloseTo(1);
  });

  it('turns the back wall the other way when the track is on the other side', () => {
    const [shelter] = platformShelters(platform(-12, 12, -4.5, -1.5), [track(0)], [], P);
    expect(shelter.y).toBeCloseTo(-4.5 + P.shelterBackSetback + P.shelterDepth / 2);
    expect(right(shelter.heading)[1]).toBeCloseTo(-1);
  });

  it('puts two shelters in the middle of a platform between two tracks', () => {
    const shelters = platformShelters(platform(-12, 12, 1.5, 5.5), [track(0), track(7)], [], P);
    expect(shelters).toHaveLength(2);
    for (const s of shelters) expect(s.y).toBeCloseTo(3.5);
    expect(shelters[0].x).toBeCloseTo(-6);
    expect(shelters[1].x).toBeCloseTo(6);
  });

  it('puts two shelters on a long platform', () => {
    expect(platformShelters(platform(-20, 20, 1.5, 4.5), [track(0)], [], P)).toHaveLength(2);
  });

  it('puts none on a narrow or short platform', () => {
    expect(
      platformShelters(platform(-12, 12, 1.5, 1.5 + P.shelterMinWidth - 0.1), [track(0)], [], P),
    ).toEqual([]);
    expect(platformShelters(platform(-2, 2, 1.5, 4.5), [track(0)], [], P)).toEqual([]);
  });

  it('moves along the platform to keep clear of a pole', () => {
    const y = 4.5 - P.shelterBackSetback - P.shelterDepth / 2;
    const [shelter] = platformShelters(platform(-12, 12, 1.5, 4.5), [track(0)], [[0, y]], P);
    expect(Math.abs(shelter.x)).toBeGreaterThanOrEqual(P.shelterLength / 2 + P.shelterPoleClearance - 1e-9);
  });

  it('stays inside the outline of the platform', () => {
    // an L-shaped platform: the wide part only at x < 0
    const ring = [
      [-12, 1.5],
      [12, 1.5],
      [12, 2.5],
      [0, 2.5],
      [0, 4.5],
      [-12, 4.5],
    ];
    const shelters = platformShelters(ring, [track(0)], [], P);
    expect(shelters).toHaveLength(1);
    expect(shelters[0].x + P.shelterLength / 2).toBeLessThan(0);
  });
});
