// @ts-check
import { describe, expect, it } from 'vitest';
import { EvictedDrivers, wayOut } from '../../src/hd2d/evicted.js';
import { nearestDriven } from '../../src/hd2d/freeCar.js';
import { SETTINGS as S } from './fixtures.js';

const P = S.arcade.evicted;
const SPEED = 1;
const PLAYER = { x: 0, y: 30 };

const newDrivers = () => new EvictedDrivers(P, SPEED, 0.5);

describe('wayOut', () => {
  const doors = [
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  it('gets out on the side of the nearest sidewalk', () => {
    const near = { x: 0, y: -4 };
    expect(wayOut(doors, [{ x: 0, y: 9 }, near])).toEqual({ from: doors[1], to: near });
  });
  it('stays beside its car without any sidewalk', () => {
    expect(wayOut(doors, [])).toEqual({ from: doors[0], to: doors[0] });
  });
});

describe('EvictedDrivers', () => {
  it('walks to the roadside, seen by the traffic, then faces the player and calms down', () => {
    const drivers = newDrivers();
    drivers.add({ from: { x: 0, y: 0 }, to: { x: 3, y: 0 } }, 5, 2);
    const [one] = drivers.people;
    drivers.update(1, PLAYER);
    expect(one).toMatchObject({ x: 1, y: 0, z: 5, moving: true, walked: 1 });
    expect(drivers.obstacles()).toHaveLength(1);
    expect(drivers.hop(one)).toBe(0);
    for (let k = 0; k < 4; k++) drivers.update(1, PLAYER);
    expect(one).toMatchObject({ x: 3, moving: false });
    expect(one.h).toBeCloseTo(Math.atan2(30, -3));
    expect(drivers.obstacles()).toEqual([]);
    drivers.update(P.hopTime / 2, PLAYER);
    expect(drivers.grumbles(one)).toBe(true);
    expect(drivers.hop(one)).toBeGreaterThan(0);
    drivers.update(P.angryTime, PLAYER);
    expect(drivers.grumbles(one)).toBe(false);
    expect(drivers.hop(one)).toBe(0);
  });

  it('is gone far from the player, and gives way to the next ones', () => {
    const drivers = newDrivers();
    const here = { from: { x: 0, y: 0 }, to: { x: 0, y: 0 } };
    for (let k = 0; k <= P.most; k++) drivers.add(here, 0, k);
    expect(drivers.people).toHaveLength(P.most);
    expect(drivers.people[0].look).toBe(1);
    drivers.update(1, { x: P.keptRadius + 1, y: 0 });
    expect(drivers.people).toEqual([]);
  });
});

describe('nearestDriven', () => {
  const at = (/** @type {number} */ x, bike = false) => ({ x, y: 0, h: 0, bike });
  it('gives the nearest car in reach, never a bike', () => {
    const cars = [at(10), at(20), at(15, true)];
    expect(nearestDriven(cars, S.traffic, 15, 0, 5)?.car).toBe(cars[1]);
    expect(nearestDriven(cars, S.traffic, 13.5, 0, 5)?.car).toBe(cars[0]);
    expect(nearestDriven(cars, S.traffic, 15, 0, 1)).toBeNull();
  });
  it('reaches a car that stopped before the player in its way', () => {
    expect(S.arcade.trafficReach).toBeGreaterThan(S.traffic.minGap + S.pedestrians.obstacleRadius);
  });
});
