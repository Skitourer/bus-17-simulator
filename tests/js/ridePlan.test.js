// @ts-check
import { describe, expect, it } from 'vitest';
import {
  busPlan,
  clearPlaces,
  entrance,
  framePoint,
  planBlocked,
  planPoint,
  spotsAround,
  steppedOut,
  tramPlan,
} from '../../src/hd2d/ridePlan.js';
import { STANDARD_DOORS } from '../../src/hd2d/busRoom.js';
import { tramGeometry } from '../../src/hd2d/tram.js';
import { Walk } from '../../src/hd2d/walk.js';
import { SETTINGS } from './fixtures.js';

const p = SETTINGS.ride.inside;
const geometry = tramGeometry(SETTINGS.tramCar, SETTINGS.bus);
const bus = busPlan(SETTINGS.bus),
  tram = tramPlan(SETTINGS.tramCar, geometry.tram);
/** @type {[string, import('../../src/hd2d/ridePlan.js').RidePlan][]} */
const PLANS = [
  ['bus', bus],
  ['tram', tram],
];

/** Spots reached on foot from a spot, on a 5 cm grid. @param {(u: number, r: number) => boolean} blocked @param {{u: number, r: number}} from */
function reached(blocked, from) {
  const cell = 0.05;
  const key = (/** @type {number} */ i, /** @type {number} */ j) => i + '|' + j;
  /** @type {[number, number][]} */
  const queue = [[Math.round(from.u / cell), Math.round(from.r / cell)]];
  const seen = new Set([key(...queue[0])]);
  for (let at = queue.pop(); at; at = queue.pop())
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const i = at[0] + di,
        j = at[1] + dj;
      if (
        Math.abs(j * cell) > 2 ||
        Math.abs(i * cell - 25) > 30 ||
        seen.has(key(i, j)) ||
        blocked(i * cell, j * cell)
      )
        continue;
      seen.add(key(i, j));
      queue.push([i, j]);
    }
  return (/** @type {number} */ u, /** @type {number} */ r) =>
    seen.has(key(Math.round(u / cell), Math.round(r / cell)));
}

describe.each(PLANS)('the plan of a %s', (kind, plan) => {
  const standing = clearPlaces(plan, p).filter((place) => !place.seated);
  const length = kind === 'bus' ? SETTINGS.bus.bodyLength : geometry.tram.length;

  it('leads from any door to every other one, with everybody standing', () => {
    expect(standing.length).toBeGreaterThan(5);
    const blocked = planBlocked(plan, 0, standing, p);
    const inside = plan.half - p.radius - 0.1;
    const can = reached(blocked, { u: plan.doors[0].u, r: plan.doors[0].sides[0] * inside });
    for (const door of plan.doors)
      for (const side of door.sides) expect(can(door.u, side * inside), `door ${door.u}`).toBe(true);
  });

  it('is closed: the walker never leaves it with the doors shut', () => {
    const can = reached(planBlocked(plan, 0, [], p), { u: plan.doors[0].u, r: 0 });
    for (let u = -1; u < length + 1; u += 0.25)
      for (const r of [-1.5, 1.5]) expect(can(u, r), `${u} ${r}`).toBe(false);
    expect(can(-0.5, 0)).toBe(false);
    expect(can(length + 0.5, 0)).toBe(false);
    // nor walks into the driver's place
    expect(can(Math.round(plan.driver.u * 20) / 20, Math.round(plan.driver.r * 20) / 20)).toBe(false);
  });

  it('opens at the doors of one side only', () => {
    const can = reached(planBlocked(plan, 1, standing, p), { u: plan.doors[0].u, r: 0 });
    for (const door of plan.doors) {
      expect(can(door.u, plan.half + 0.1)).toBe(true);
      expect(can(door.u, -plan.half - 0.1)).toBe(false);
    }
  });

  it('seats people in the room, clear of the doors', () => {
    const seats = plan.places.filter((place) => place.seated);
    expect(seats.length).toBeGreaterThan(20);
    for (const { u, r } of seats) {
      expect(Math.abs(r)).toBeLessThan(plan.half);
      expect(u > 0 && u < length).toBe(true);
      const facing = plan.doors.filter((door) => door.sides.includes(Math.sign(r)));
      expect(facing.every((door) => Math.abs(door.u - u) > door.half)).toBe(true);
    }
  });
});

describe('walking on board', () => {
  it('goes down the whole tram past the seats, the people and the bellows, sliding along the seats', () => {
    const walk = new Walk({ ...SETTINGS.walk, radius: p.radius });
    const blocked = planBlocked(
      tram,
      0,
      clearPlaces(tram, p).filter((q) => !q.seated),
      p,
    );
    const go = (/** @type {number} */ seconds) => {
      const ahead = { up: 1, down: 0, left: 0, right: 0 };
      for (let k = 0; k < 60 * seconds; k++)
        walk.update(
          ahead,
          1 / 60,
          () => 0,
          (x, y) => blocked(x, -y),
        );
    };
    walk.place(tram.doors[0].u, 0.1, Math.PI, 0);
    go(40);
    expect(walk.x).toBeLessThan(tram.doors[4].u);
    // looking aside in the aisle: it slides on
    const row = tram.doors[0].u - 2;
    walk.place(row, 0, Math.PI - 0.4, 0);
    go(1);
    expect(walk.x).toBeLessThan(row - 1);
  });

  it('finds the walker a free spot when a door shuts on it', () => {
    const door = bus.doors[1];
    const walk = new Walk({ ...SETTINGS.walk, radius: p.radius });
    walk.place(door.u, -(bus.half - 0.05), 0, 0);
    const blocked = planBlocked(bus, 0, [], p);
    expect(blocked(walk.x, -walk.y)).toBe(true);
    const spots = (/** @type {number} */ x, /** @type {number} */ y) =>
      spotsAround(x, y).filter((q) => Math.abs(q.y) < bus.half);
    expect(
      walk.replace(
        spots,
        () => 0,
        (x, y) => blocked(x, -y),
      ),
    ).toBe(true);
    expect(steppedOut(bus, { u: walk.x, r: -walk.y })).toBe(false);
    expect(-walk.y).toBeGreaterThan(0.7);
  });

  it('is out once past the wall', () => {
    expect(steppedOut(bus, { u: bus.doors[0].u, r: bus.half - 0.01 })).toBe(false);
    expect(steppedOut(bus, { u: bus.doors[0].u, r: bus.half })).toBe(true);
  });

  it('puts the doors of the bus where its side is painted', () => {
    bus.doors.forEach((door, k) =>
      expect(SETTINGS.bus.bodyLength - door.u - door.half).toBeCloseTo(STANDARD_DOORS[k]),
    );
  });
});

describe('a point of the plan in the world', () => {
  const level = { z: 10, pitch: 0, roll: 0 };

  it('is ahead, to the right and up from the back of the body', () => {
    const north = { x: 5, y: 7, h: Math.PI / 2, ...level };
    const at = framePoint(north, 3, 1, 2);
    expect(at.x).toBeCloseTo(7);
    expect(at.y).toBeCloseTo(10);
    expect(at.z).toBeCloseTo(11);
  });

  it('rises ahead with the nose up, and sinks on the right with the left side up', () => {
    expect(framePoint({ x: 0, y: 0, h: 0, z: 0, pitch: 0.1, roll: 0 }, 10, 0, 0).z).toBeCloseTo(0.998, 2);
    expect(framePoint({ x: 0, y: 0, h: 0, z: 0, pitch: 0, roll: 0.1 }, 0, 0, 1).z).toBeCloseTo(-0.0998, 3);
  });

  it('passes from one module to the next without a jerk in a bend', () => {
    /** @type {import('../../src/hd2d/ridePlan.js').Frame[]} */
    const frames = [];
    // each module turned 10° further than the one behind it
    let x = 0,
      y = 0;
    for (let k = tram.bodies.length - 1; k >= 0; k--) {
      const h = ((tram.bodies.length - 1 - k) * 10 * Math.PI) / 180;
      frames[k] = { x, y, h, ...level };
      const reach = tram.bodies[k].length + SETTINGS.tramCar.jointGap;
      x += Math.cos(h) * reach;
      y += Math.sin(h) * reach;
    }
    let before = planPoint(tram, frames, { u: 0, r: 0 }, 0);
    for (let u = 0.05; u < tram.length; u += 0.05) {
      const at = planPoint(tram, frames, { u, r: 0 }, 0);
      expect(Math.hypot(at.x - before.x, at.y - before.y)).toBeLessThan(0.08);
      expect(Math.abs(at.h - before.h)).toBeLessThan(0.02);
      before = at;
    }
  });

  it('lets the passenger in by the door it boarded at', () => {
    const frames = [{ x: 0, y: 0, h: 0, ...level }];
    const at = entrance(bus, frames, { x: bus.doors[2].u, y: -2 }, 1, p);
    expect(at.u).toBeCloseTo(bus.doors[2].u);
    expect(at.r).toBeGreaterThan(0.8);
    expect(planBlocked(bus, 0, [], p)(at.u, at.r)).toBe(false);
  });
});
