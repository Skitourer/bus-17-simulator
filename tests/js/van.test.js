// @ts-check
import { describe, expect, it } from 'vitest';
import { Van, bendSpeeds } from '../../src/hd2d/van.js';
import { cumulative } from '../../src/hd2d/traffic.js';
import { SETTINGS as S, seeded } from './fixtures.js';

const P = S.arcade.van;
const STEP = 0.1;

/** A straight way to the east. @param {number} length m */
function straight(length) {
  const x = Array.from({ length: length / 2 + 1 }, (_, k) => 2 * k);
  return { x, y: x.map(() => 0) };
}

/** @param {Van} van @param {number} seconds @param {import('../../src/hd2d/van.js').InTheWay[]} [around] @param {number} [behind] */
function drive(van, seconds, around = [], behind = 40) {
  for (let t = 0; t < seconds; t += STEP) van.update(STEP, behind, around);
}

describe('Van', () => {
  it('drives to the end of its way, at a changing pace', () => {
    const van = new Van(P, straight(600), 20, seeded(3));
    const speeds = [];
    for (let k = 0; k < 30; k++) {
      drive(van, 1);
      speeds.push(van.v * 3.6);
    }
    expect(Math.max(...speeds)).toBeLessThanOrEqual(P.fastest + 0.01);
    expect(Math.max(...speeds) - Math.min(...speeds.slice(5))).toBeGreaterThan(3);
    drive(van, 120);
    expect([van.left, van.place.h]).toEqual([0, 0]);
  });

  it('takes its time far from the police, and flees it once scared', () => {
    const van = new Van(P, straight(2000), 0, seeded(3));
    drive(van, 20, [], P.calmReach + 1);
    expect(van.v * 3.6).toBeCloseTo(P.calm);
    van.scare();
    drive(van, P.fleeTime - 1);
    expect(van.v * 3.6).toBeGreaterThan(P.fastest);
    drive(van, 15);
    expect(van.v * 3.6).toBeLessThanOrEqual(P.fastest + 0.01);
  });

  it('overtakes a car that stands, then comes back to its side', () => {
    const van = new Van(P, straight(400), 0, seeded(3));
    const car = { x: 80, y: 0, h: 0, v: 0, length: 4 };
    let most = 0;
    while (van.s < 120) {
      drive(van, STEP, [car]);
      const { x, y } = van.place;
      most = Math.max(most, y);
      if (Math.abs(x - car.x) < P.length * 0.8) expect(y).toBeGreaterThan(P.width * 0.8);
    }
    expect(most).toBeCloseTo(P.overtake, 1);
    expect(van.aside).toBeLessThan(0.1);
  });

  it('stops behind what fills the road, then squeezes through', () => {
    const van = new Van(P, straight(400), 0, seeded(3));
    const wall = [0, 3, 6].map((y) => ({ x: 80, y, h: 0, v: 0, length: 4 }));
    while (van.blocked === 0) drive(van, STEP, wall);
    expect(van.s).toBeLessThan(80 - P.length + 1);
    drive(van, 30, wall);
    expect(van.s).toBeGreaterThan(90);
  });

  it('leaves a trail from the player to its back', () => {
    const way = { ...straight(600), left: straight(600).x.map((x) => 600 - x) };
    const van = new Van(P, way, 100, seeded(3));
    const trail = van.trail(way, 51, 5, 80);
    expect([trail.x[0], trail.left[0]]).toEqual([50, 550]);
    expect(trail.x[trail.x.length - 1]).toBeLessThan(100 - P.length);
    // no longer than the reach
    expect(van.trail(way, 0, 0, 80).x[0]).toBe(20);
  });

  it('slows down before a bend', () => {
    const pts = [];
    for (let x = 0; x <= 100; x += 2) pts.push(x, 0);
    for (let y = 2; y <= 100; y += 2) pts.push(100, y);
    const speeds = bendSpeeds(pts, cumulative(pts), P);
    expect(speeds[50]).toBeLessThan(speeds[40]);
    expect(speeds[40]).toBeLessThan(speeds[10]);
    expect(speeds[50] * 3.6).toBeLessThan(P.slowest);
  });
});
