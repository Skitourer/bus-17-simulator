import { describe, expect, it } from 'vitest';
import { bendRoll, bodyTilt, slopeAlong, trustedHeight } from '../../src/hd2d/tilt.js';

const P = { tiltStep: 0.5, tiltGrade: 0.35 };
const at = (/** @type {number} */ z, distance = 5) => ({ z, distance });

describe('trustedHeight', () => {
  it('keeps a sample on the same surface, kerbs and slopes included', () => {
    expect(trustedHeight(at(100.15), 100, P)).toBe(100.15);
    expect(trustedHeight(at(101.5, 5), 100, P)).toBe(101.5); // 30 % over 5 m
  });

  it('sets aside a sample on another surface: the ground under a deck, the hill over a tunnel', () => {
    expect(trustedHeight(at(80, 1.2), 100, P)).toBe(100);
    expect(trustedHeight(at(190, 1.2), 100, P)).toBe(100);
  });
});

describe('bodyTilt', () => {
  it('follows the slope of the road', () => {
    const tilt = bodyTilt(
      { front: at(101, 9), rear: at(99.5, 3), left: at(100), right: at(100) },
      100,
      12,
      2.4,
      P,
    );
    expect(tilt.pitch).toBeCloseTo(Math.atan2(1.5, 12));
    expect(tilt.roll).toBe(0);
  });

  it('stays upright with one side beyond the edge of a deck or a tunnel floor (#220)', () => {
    const deckEdge = bodyTilt(
      { front: at(100, 9), rear: at(100, 3), left: at(100, 6), right: at(72, 6) },
      100,
      12,
      2.4,
      P,
    );
    expect(deckEdge.roll).toBe(0);
    const tunnelWall = bodyTilt(
      { front: at(100, 9), rear: at(100, 3), left: at(189, 6), right: at(100, 6) },
      100,
      12,
      2.4,
      P,
    );
    expect(tunnelWall.roll).toBe(0);
  });
});

describe('slopeAlong', () => {
  it('measures the slope ahead and behind, without the samples on another surface', () => {
    const ramp = (/** @type {number} */ x) => 100 + 0.1 * x;
    expect(slopeAlong((x) => ramp(x), 0, 0, 0, 100, 6, P)).toBeCloseTo(0.1);
    // beyond a tunnel mouth, the sample ahead reads the hill 90 m above
    const mouth = (/** @type {number} */ x) => (x > 3 ? 190 : 100);
    expect(slopeAlong((x) => mouth(x), 0, 0, 0, 100, 6, P)).toBe(0);
  });
});

describe('bendRoll', () => {
  it('leans out of the bend in proportion to the sideways acceleration', () => {
    // 10 m/s with wheels at atan(0.3), 6 m wheelbase: 5 m/s², half a degree each
    const roll = bendRoll(10, Math.atan(0.3), 6, 0.5);
    expect((roll * 180) / Math.PI).toBeCloseTo(2.5);
    expect(bendRoll(10, -Math.atan(0.3), 6, 0.5)).toBeCloseTo(-roll);
    expect(bendRoll(10, 0, 6, 0.5)).toBe(0);
  });
});
