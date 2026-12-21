// @ts-check
import { describe, expect, it } from 'vitest';
import { autopilotSpeed } from '../../src/hd2d/autopilot.js';

const braking = 2;
const base = { stopLine: null, clear: Infinity, toRouteEnd: Infinity, top: 8, braking };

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

  // the owner saw a line 17 bus go round in circles at Verdun – Préfecture (2026-12-21): the autopilot
  // drove on past the end of its route, whose progress stays at the route length, and kept turning back
  // to its look-ahead point there
  it('stops at the end of its route', () => {
    expect(autopilotSpeed({ ...base, toRouteEnd: 9 })).toBeCloseTo(6);
    expect(autopilotSpeed({ ...base, toRouteEnd: 0 })).toBe(0);
    expect(autopilotSpeed({ ...base, toRouteEnd: -3 })).toBe(0);
  });
});
