// @ts-check
import { describe, expect, it } from 'vitest';
import { Walk, nearestFree } from '../../src/hd2d/walk.js';
import { SETTINGS } from './fixtures.js';

const DT = 1 / 60;
const P = SETTINGS.walk;
const STILL = { up: 0, down: 0, left: 0, right: 0 };
const FORWARD = { ...STILL, up: 1 };
/** @type {(x: number, y: number, zRef: number) => number} */
const FLAT = () => 0;
/** @type {(x: number, y: number, z: number) => boolean} */
const OPEN = () => false;

/**
 * Walk for `seconds` with the same input.
 * @param {Walk} walker @param {import('../../src/hd2d/walk.js').WalkInput} input @param {number} seconds
 * @param {(x: number, y: number, zRef: number) => number} [surface] @param {(x: number, y: number, z: number) => boolean} [blocked]
 */
function walkFor(walker, input, seconds, surface = FLAT, blocked = OPEN, dt = DT) {
  for (let t = 0; t < seconds - 1e-9; t += dt) walker.update(input, dt, surface, blocked);
  return walker;
}

/** A walker at (x, y), heading h, standing at height z. */
function walkerAt(x = 0, y = 0, h = 0, z = 0) {
  const walker = new Walk(P);
  walker.place(x, y, h, z);
  return walker;
}

describe('Walk: moving', () => {
  it('reaches its walking speed after a short acceleration and walks along its heading', () => {
    const walker = walkerAt();
    walker.update(FORWARD, DT, FLAT, OPEN);
    expect(walker.v).toBeLessThan(P.speed);
    walkFor(walker, FORWARD, 2);
    expect(walker.v).toBeCloseTo(P.speed);
    expect(walker.y).toBeCloseTo(0);
    expect(walker.x).toBeGreaterThan(2);
  });

  it('runs faster and walks back', () => {
    const runner = walkFor(walkerAt(), { ...FORWARD, run: true }, 2);
    expect(runner.v).toBeCloseTo(P.runSpeed);
    const back = walkFor(walkerAt(), { ...STILL, down: 1 }, 2);
    expect(back.x).toBeLessThan(-2);
  });

  it('steps sideways with left and right without turning (strafe)', () => {
    const walker = walkFor(walkerAt(0, 0, Math.PI / 2), { ...STILL, right: 1 }, 2);
    // facing north, the right is the east
    expect(walker.x).toBeGreaterThan(2);
    expect(walker.y).toBeCloseTo(0);
    expect(walker.h).toBeCloseTo(Math.PI / 2);
    const left = walkFor(walkerAt(0, 0, Math.PI / 2), { ...STILL, left: 1 }, 2);
    expect(left.x).toBeLessThan(-2);
  });

  it('is no faster walking diagonally', () => {
    const walker = walkFor(walkerAt(), { ...FORWARD, right: 1 }, 2);
    expect(walker.v).toBeCloseTo(P.speed);
  });

  it('stops after letting go', () => {
    const walker = walkFor(walkerAt(), FORWARD, 2);
    walkFor(walker, STILL, 1);
    expect(walker.v).toBe(0);
  });

  it('turns with the mouse (look) and the right stick (turn), then walks the new way', () => {
    const walker = walkerAt();
    walker.look(Math.PI / 2);
    expect(walker.h).toBeCloseTo(Math.PI / 2);
    walker.turn(-1, 0.5);
    expect(walker.h).toBeCloseTo(Math.PI / 2 - P.turnRate * 0.5);
    walker.look(2 * Math.PI);
    expect(walker.h).toBeCloseTo(Math.PI / 2 - P.turnRate * 0.5);
    const north = walkFor(walkerAt(0, 0, 0), STILL, 0);
    north.look(Math.PI / 2);
    walkFor(north, FORWARD, 2);
    expect(north.y).toBeGreaterThan(2);
    expect(north.x).toBeCloseTo(0);
  });

  it('offers the shape of a driven vehicle: centre, point, height', () => {
    const walker = walkerAt(3, 4, Math.PI / 2, 7);
    expect(walker.center).toEqual({ x: 3, y: 4 });
    const ahead = walker.point(1, 2);
    expect(ahead.x).toBeCloseTo(5);
    expect(ahead.y).toBeCloseTo(5);
    expect(walker.busZ).toBe(7);
  });
});

describe('Walk: obstacles', () => {
  /**
   * A wall: the half plane beyond the line through (wx, 0) at angle `slant` from the north, met by the disc.
   * @param {number} wx @param {number} slant
   */
  function wall(wx, slant) {
    // normal pointing into the wall
    const nx = Math.cos(slant),
      ny = -Math.sin(slant);
    /** @type {(x: number, y: number) => boolean} */
    return (x, y) => (x - wx) * nx + y * ny > -P.radius;
  }

  it('stops at a wall straight ahead', () => {
    const walker = walkFor(walkerAt(), FORWARD, 5, FLAT, wall(5, 0));
    expect(walker.x).toBeLessThan(5 - P.radius + 1e-6);
    expect(walker.x).toBeGreaterThan(5 - P.radius - 0.1);
  });

  it('slides along a slanted wall instead of sticking to it', () => {
    // a wall at 30° from the north, walked into heading east: the walker slides northwards along it
    const blocked = wall(5, Math.PI / 6);
    const walker = walkFor(walkerAt(), FORWARD, 10, FLAT, blocked);
    expect(blocked(walker.x, walker.y)).toBe(false);
    expect(walker.y).toBeGreaterThan(3);
    // it keeps close to the wall, at about its radius
    const depth = (walker.x - 5) * Math.cos(Math.PI / 6) - walker.y * Math.sin(Math.PI / 6);
    expect(depth).toBeGreaterThan(-P.radius - 0.15);
  });

  it('does not tunnel through a thin wall on a slow frame', () => {
    const thin = (/** @type {number} */ x) => Math.abs(x - 1) < 0.05 + P.radius;
    const walker = walkerAt();
    walker.vx = P.runSpeed;
    walker.update({ ...FORWARD, run: true }, 0.5, FLAT, thin);
    expect(walker.x).toBeLessThan(1);
  });

  it('never walks into water', () => {
    /** @type {(x: number, y: number, z: number) => boolean} */
    const water = (x) => x > 3;
    const walker = walkFor(walkerAt(), FORWARD, 5, FLAT, water);
    expect(walker.x).toBeLessThanOrEqual(3);
  });

  it('passes the obstacle test the height it would stand at', () => {
    /** @type {number[]} */
    const heights = [];
    walkFor(
      walkerAt(),
      FORWARD,
      0.1,
      () => 0.2,
      (_x, _y, z) => {
        heights.push(z);
        return false;
      },
    );
    expect(heights.length).toBeGreaterThan(0);
    expect(heights.every((z) => z === 0.2)).toBe(true);
  });
});

describe('Walk: heights', () => {
  /** Ground at 0 with a raised block beyond x = 3, `rise` m high. @param {number} rise */
  const ledge = (rise) => (/** @type {number} */ x) => (x > 3 ? rise : 0);

  it('steps up a kerb', () => {
    const walker = walkFor(walkerAt(), FORWARD, 4, ledge(0.15));
    expect(walker.x).toBeGreaterThan(4);
    expect(walker.busZ).toBeCloseTo(0.15);
  });

  it('is stopped by a step higher than maxStep, at any frame rate', () => {
    const fast = walkFor(walkerAt(), FORWARD, 4, ledge(P.maxStep + 0.5));
    const slow = walkFor(walkerAt(), FORWARD, 4, ledge(P.maxStep + 0.5), OPEN, 1 / 15);
    expect(fast.x).toBeLessThanOrEqual(3);
    expect(slow.x).toBeLessThanOrEqual(3);
    expect(Math.abs(fast.x - slow.x)).toBeLessThan(P.radius);
    expect(fast.busZ).toBe(0);
  });

  it('steps down a small drop but not over a drop deeper than maxDrop', () => {
    const down = walkFor(walkerAt(0, 0, 0, 0.3), FORWARD, 4, (x) => (x > 3 ? 0 : 0.3));
    expect(down.x).toBeGreaterThan(4);
    const cliff = walkFor(walkerAt(0, 0, 0, P.maxDrop + 2), FORWARD, 4, (x) => (x > 3 ? 0 : P.maxDrop + 2));
    expect(cliff.x).toBeLessThanOrEqual(3);
  });

  /** A deck at 10 m over x in [-50, 50] and |y| < 4 above a ground at 0, picked within 2.5 m like ground.js. */
  /** @type {(x: number, y: number, zRef: number) => number} */
  const bridge = (x, y, zRef) => (Math.abs(x) < 50 && Math.abs(y) < 4 && Math.abs(10 - zRef) < 2.5 ? 10 : 0);

  it('stays on a bridge deck and does not fall off its side', () => {
    const onDeck = walkFor(walkerAt(0, 0, 0, 10), FORWARD, 5, bridge);
    expect(onDeck.busZ).toBe(10);
    const toSide = walkFor(walkerAt(0, 0, Math.PI / 2, 10), FORWARD, 8, bridge);
    expect(toSide.busZ).toBe(10);
    expect(toSide.y).toBeLessThan(4);
  });

  it('walks on the ground under the bridge', () => {
    const under = walkFor(walkerAt(0, 0, Math.PI / 2, 0), FORWARD, 8, bridge);
    expect(under.busZ).toBe(0);
    expect(under.y).toBeGreaterThan(8);
  });
});

describe('Walk: replace', () => {
  const candidates = () => [
    { x: 10, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 5 },
  ];

  it('picks the nearest free candidate', () => {
    expect(nearestFree(0, 0, candidates, () => true)).toEqual({ x: 2, y: 0 });
    expect(nearestFree(0, 0, candidates, (p) => p.x !== 2)).toEqual({ x: 0, y: 5 });
    expect(nearestFree(0, 0, candidates, () => false)).toBeNull();
  });

  it('puts a stuck walker on the nearest free point, at the height under it, stopped', () => {
    const walker = walkerAt(0, 0, 1, 0);
    walker.vx = 1;
    /** @type {(x: number, y: number, z: number) => boolean} */
    const blocked = (x) => x === 2;
    expect(walker.replace(candidates, () => 0.5, blocked)).toBe(true);
    expect(walker.center).toEqual({ x: 0, y: 5 });
    expect(walker.busZ).toBe(0.5);
    expect(walker.v).toBe(0);
    expect(walker.h).toBe(1);
    expect(walker.replace(() => [], FLAT, blocked)).toBe(false);
  });
});
