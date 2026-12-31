// @ts-check
import { describe, expect, it } from 'vitest';
import { Drive } from '../../src/hd2d/drive.js';
import { MovedCars, carBody, exitSpots, settleLook, waitsBehind } from '../../src/hd2d/freeCar.js';
import { outlineDistance } from '../../src/hd2d/roadside.js';
import { SETTINGS as S } from './fixtures.js';

const SIZE = S.traffic;
const { carLength: L, carWidth: W } = SIZE;
const FLAT = { slope: () => 0 };

/** A car of the arcade mode standing at the origin, heading east. */
function newCar() {
  const drive = new Drive({ ...S.drive, ...S.arcade.drive }, { ...S.bus, ...carBody(SIZE) });
  drive.placeCentre(0, 0, 0);
  return drive;
}

describe('the car of the arcade mode', () => {
  it('has the body of a parked car, centred between its axles', () => {
    const body = carBody(SIZE);
    expect(body.bodyLength).toBe(L);
    expect(body.wheelbase + 2 * body.rearOverhang).toBeCloseTo(L);
    expect(newCar().center).toEqual({ x: expect.closeTo(0), y: expect.closeTo(0) });
  });

  it('gets out of a place in a row of cars parked along the street', () => {
    // the parked cars of the data stand 5.75 m apart along a street
    const row = new MovedCars(SIZE, 9, 2);
    for (const x of [-11.5, -5.75, 5.75, 11.5]) row.leave({ x, y: 0, h: 0, z: 0, colour: 0 });
    const walls = {
      hit: (/** @type {number} */ x, /** @type {number} */ y) => row.hit(x, y, 0, -S.roadside.graze),
    };
    const car = newCar();
    const step = (/** @type {object} */ keys) =>
      car.update({ up: false, down: false, left: false, right: false, ...keys }, 1 / 60, FLAT, walls);
    // back up a little, then out to the left
    for (let i = 0; i < 25; i++) step({ down: true });
    for (let i = 0; i < 240 && car.center.y < 2.5; i++) step({ up: 0.5, left: true });
    expect(car.center.y).toBeGreaterThan(2.5);
  });
});

describe('exitSpots', () => {
  it('offers the door of the driver first, clear of the car', () => {
    const car = { x: 5, y: 7, h: Math.PI / 2 };
    const spots = exitSpots(car, SIZE, 0.5);
    // heading north, the left is the west
    expect(spots[0]).toEqual({ x: expect.closeTo(5 - W / 2 - 0.5), y: expect.closeTo(7) });
    expect(spots).toHaveLength(4);
    for (const spot of spots) expect(outlineDistance(car, SIZE, spot.x, spot.y)).toBeCloseTo(0.5);
  });

  it('puts the walker clear of its car', () => {
    expect(S.arcade.exitClearance).toBeGreaterThan(S.walk.radius);
  });
});

describe('settleLook', () => {
  const p = { lookDelay: 1, lookReturnTime: 0.5 };
  it('keeps the view the player turned while it looks, or stands', () => {
    expect(settleLook(1, 0.5, true, 0.1, p)).toBe(1);
    expect(settleLook(1, 5, false, 0.1, p)).toBe(1);
  });
  it('comes back behind the car by the shorter way', () => {
    expect(settleLook(1, 2, true, 0.5, p)).toBeCloseTo(Math.exp(-1));
    expect(settleLook(2 * Math.PI + 1, 2, true, 0.5, p)).toBeCloseTo(Math.exp(-1));
  });
});

describe('MovedCars', () => {
  const at = (/** @type {number} */ x, z = 0) => ({ x, y: 0, h: 0, z, colour: 3 });

  it('keeps a car that broke down as an obstacle, which nobody takes again', () => {
    const cars = new MovedCars(SIZE, 3, 2);
    cars.leave({ ...at(0), broken: true });
    expect(cars.hit(0, 0, 0, 0)).toBe(true);
    expect(cars.nearest(0, 1, 0, 5)).toBeNull();
  });

  it('stops what comes near on its level, until it is taken again', () => {
    const cars = new MovedCars(SIZE, 3, 2);
    const car = at(0);
    cars.leave(car);
    expect(cars.hit(0, 0, 0, 0)).toBe(true);
    expect(cars.hit(0, W / 2 + 0.2, 0, 0.3)).toBe(true);
    expect(cars.hit(0, 0, 6, 0)).toBe(false);
    expect(cars.nearest(0, W / 2 + 1, 0, 1.5)).toEqual({ car, distance: expect.closeTo(1) });
    expect(cars.nearest(0, W / 2 + 1, 6, 1.5)).toBeNull();
    cars.take(car);
    expect(cars.hit(0, 0, 0, 0)).toBe(false);
  });

  it('tows a car that kept vehicles waiting long enough, and only that one', () => {
    const cars = new MovedCars(SIZE, 3, 2);
    const [inTheWay, aside] = [at(0), at(20)];
    cars.leave(inTheWay);
    cars.leave(aside);
    const blocks = (/** @type {object} */ car) => car === inTheWay;
    expect(cars.tow(6, blocks, 10)).toEqual([]);
    expect(cars.tow(100, () => false, 10)).toEqual([]);
    expect(cars.tow(6, blocks, 10)).toEqual([inTheWay]);
    expect(cars.cars).toEqual([aside]);
  });

  it('gives the nearest car and gives up the oldest one', () => {
    const cars = new MovedCars(SIZE, 2, 2);
    for (const x of [0, 20, 26]) cars.leave(at(x));
    expect(cars.cars.map((car) => car.x)).toEqual([20, 26]);
    expect(cars.nearest(23.5, 0, 0, 5)?.car.x).toBe(26);
  });
});

describe('waitsBehind', () => {
  const car = { x: 0, y: 0, h: Math.PI / 2, z: 0, colour: 0 };
  /** A car heading east, its nose 2 m before the car left across the lane. */
  const waiting = { x: -W / 2 - 2 - L / 2, y: 0, h: 0, v: 0, length: L, width: W };

  it('sees a vehicle that stands before a car left across its lane', () => {
    expect(waitsBehind(waiting, car, SIZE, S.arcade)).toBe(true);
  });

  it('leaves out one that drives, stands far, has passed it, or has it beside its lane', () => {
    for (const other of [{ v: 5 }, { x: -30 }, { x: 5 }, { y: 4 }])
      expect(waitsBehind({ ...waiting, ...other }, car, SIZE, S.arcade)).toBe(false);
  });
});
