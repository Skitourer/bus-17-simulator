// @ts-check
import { describe, expect, it } from 'vitest';
import { StuckWatch } from '../../src/hd2d/stuck.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.stuck;
const DT = 0.1;
/** A bus standing on its route, doors closed, no pedal pressed. */
const STANDING = { x: 0, y: 0, pushing: false, doorsClosed: true, onRoad: true, routeDistance: 2 };
const PUSHING = { ...STANDING, pushing: true };
const LOST = { ...STANDING, onRoad: false, routeDistance: P.routeReach + 5 };

/**
 * The last answer after `seconds` in the same state.
 * @param {StuckWatch} watch @param {number} seconds @param {import('../../src/hd2d/stuck.js').BusState} bus
 */
function during(watch, seconds, bus) {
  let stuck = false;
  for (let k = 0; k < Math.round(seconds / DT); k++) stuck = watch.update(DT, bus);
  return stuck;
}

describe('StuckWatch', () => {
  it('finds a bus stuck once its driver has pushed long enough without moving', () => {
    const watch = new StuckWatch(P);
    expect(during(watch, P.pushDelay - 0.5, PUSHING)).toBe(false);
    expect(during(watch, 1, PUSHING)).toBe(true);
  });

  it('leaves a bus that waits alone, at a red light or a stop', () => {
    expect(during(new StuckWatch(P), 120, STANDING)).toBe(false);
  });

  it('forgets the pushing once the doors open', () => {
    const watch = new StuckWatch(P);
    during(watch, P.pushDelay + 1, PUSHING);
    expect(watch.update(DT, { ...PUSHING, doorsClosed: false })).toBe(false);
    expect(watch.update(DT, PUSHING)).toBe(false);
  });

  it('keeps the button while the thumb leaves the pedal to reach it', () => {
    const watch = new StuckWatch(P);
    during(watch, P.pushDelay + 1, PUSHING);
    expect(during(watch, 5, STANDING)).toBe(true);
  });

  it('counts a bus that only rocks back and forth as stuck', () => {
    const watch = new StuckWatch(P);
    let stuck = false;
    for (let k = 0; k < P.pushDelay * 2; k++)
      stuck = during(watch, 1, { ...PUSHING, x: (k % 2) * P.radius * 0.8 });
    expect(stuck).toBe(true);
  });

  it('never finds a bus that drives stuck, and clears one that gets away', () => {
    const watch = new StuckWatch(P);
    for (let x = 0; x < 200; x += 0.5) expect(watch.update(DT, { ...PUSHING, x })).toBe(false);
    during(watch, P.pushDelay + 1, PUSHING);
    expect(watch.update(DT, { ...PUSHING, x: P.radius + 1 })).toBe(false);
  });

  it('finds a bus off the road after a while, and clears it back on a road', () => {
    const watch = new StuckWatch(P);
    expect(during(watch, P.offRoadDelay - 0.5, LOST)).toBe(false);
    expect(during(watch, 1, LOST)).toBe(true);
    expect(watch.update(DT, { ...LOST, onRoad: true })).toBe(false);
  });

  it('accepts a route that crosses a bus station with no road, and a detour by another street', () => {
    expect(during(new StuckWatch(P), 60, { ...STANDING, onRoad: false })).toBe(false);
    expect(during(new StuckWatch(P), 60, { ...LOST, onRoad: true })).toBe(false);
  });
});
