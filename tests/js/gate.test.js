// @ts-check
import { describe, expect, it } from 'vitest';
import { archProfile, insideGate } from '../../src/hd2d/gate.js';
import { skips } from '../../src/hd2d/landmarks.js';

describe('archProfile', () => {
  it('runs from one foot over the crown to the other foot', () => {
    const profile = archProfile(4, 5, 4, -0.5);
    expect(profile).toHaveLength(7);
    expect(profile[0]).toEqual([-2, -0.5]);
    expect(profile[6]).toEqual([2, -0.5]);
    // the spring of the arch at height minus half the width, the crown at the height
    expect(profile[1][0]).toBeCloseTo(-2);
    expect(profile[1][1]).toBeCloseTo(3);
    expect(profile[3][0]).toBeCloseTo(0);
    expect(profile[3][1]).toBeCloseTo(5);
    expect(profile[5][1]).toBeCloseTo(3);
  });
});

describe('insideGate', () => {
  const gates = [
    {
      name: 'Gate',
      ring: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      facade: 0,
      height: 12,
      top: 18,
      arch: [3, 4],
      roof: /** @type {const} */ ('hipped'),
      cover: /** @type {const} */ ('tile'),
      band: 0.5,
      pediment: 2,
      great_arch: null,
      features: [],
    },
  ];

  it('finds the buildings of the data standing in a gate drawn by hand', () => {
    expect(insideGate(gates, 5, 5)).toBe(true);
    expect(insideGate(gates, 15, 5)).toBe(false);
    expect(insideGate([], 5, 5)).toBe(false);
    const data = { cable_car: { stations: [], pylons: [] }, towers: [], walls: [], gates };
    expect(skips(data, 5, 5)).toBe(true);
    expect(skips(data, 15, 5)).toBe(false);
  });
});
