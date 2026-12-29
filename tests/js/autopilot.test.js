// @ts-check
import { describe, expect, it } from 'vitest';
import { autopilotSpeed, bendSpeed } from '../../src/hd2d/autopilot.js';

const braking = 2;
const base = { stopLine: null, clear: Infinity, toRouteEnd: Infinity, bend: Infinity, top: 8, braking };

describe('autopilotSpeed', () => {
  it('cruises at its top speed on an open route', () => {
    expect(autopilotSpeed(base)).toBe(8);
  });

  it('brakes progressively a metre before a stop line', () => {
    expect(autopilotSpeed({ ...base, stopLine: 5 })).toBeCloseTo(Math.sqrt(2 * braking * 4));
    expect(autopilotSpeed({ ...base, stopLine: 1 })).toBe(0);
  });

  it('keeps its distance from the vehicle ahead', () => {
    expect(autopilotSpeed({ ...base, clear: 1 })).toBeCloseTo(2);
  });

  it('slows down for the bends ahead', () => {
    expect(autopilotSpeed({ ...base, bend: 3 })).toBe(3);
  });

  // the owner saw a line 17 bus go round in circles at Verdun – Préfecture (2026-12-21): the autopilot
  // drove on past the end of its route, whose progress stays at the route length, and kept turning back
  // to its look-ahead point there
  it('stops at the end of its route', () => {
    expect(autopilotSpeed({ ...base, toRouteEnd: 9 })).toBeCloseTo(6);
    expect(autopilotSpeed({ ...base, toRouteEnd: 0 })).toBe(0);
    expect(autopilotSpeed({ ...base, toRouteEnd: -3 })).toBe(0);
  });
});

describe('bendSpeed', () => {
  // straight on, but for a right-hand bend of 10 m of radius between 50 and 60 m
  const track = { curv: (/** @type {number} */ s) => (s >= 50 && s <= 60 ? -0.1 : 0) };

  it('keeps the sideways acceleration of the sharpest bend within reach', () => {
    expect(bendSpeed(track, 35, 20, 3)).toBeCloseTo(Math.sqrt(30));
    expect(bendSpeed(track, 55, 20, 3)).toBeCloseTo(Math.sqrt(30));
  });

  it('does not slow down on a straight road', () => {
    expect(bendSpeed(track, 0, 20, 3)).toBe(Infinity);
    expect(bendSpeed(track, 61, 20, 3)).toBe(Infinity);
  });
});
