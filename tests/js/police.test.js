// @ts-check
import { describe, expect, it } from 'vitest';
import { Police, patrol, policeDistance } from '../../src/hd2d/police.js';
import { SETTINGS as S } from './fixtures.js';

const P = {
  ...S.arcade.police,
  cars: 2,
  alertReach: 120,
  fineReach: 60,
  notice: 1,
  stopTime: 15,
  hideReach: 100,
  farReach: 250,
};
const HERE = { x: 0, y: 0 };

/** @param {number} x @param {Partial<import('../../src/hd2d/police.js').PatrolCar>} [more] */
const car = (x, more) => ({ x, y: 0, bike: false, ...more });

describe('patrol', () => {
  it('takes the cars out of sight nearest to where the player goes, never a bike', () => {
    const cars = [car(50), car(-110), car(150), car(120, { bike: true }), car(240), car(300)];
    patrol(cars, HERE, { x: 160, y: 0 }, P);
    expect(cars.map((one) => Boolean(one.police))).toEqual([false, false, true, false, true, false]);
    // as many as asked, no more
    patrol(cars, HERE, { x: -160, y: 0 }, P);
    expect(cars.filter((one) => one.police)).toHaveLength(2);
  });

  it('gives up a car left far behind for one ahead', () => {
    const cars = [car(-260, { police: true }), car(10, { police: true }), car(130)];
    patrol(cars, HERE, { x: 160, y: 0 }, P);
    expect(cars.map((one) => one.police)).toEqual([false, true, true]);
  });
});

describe('policeDistance', () => {
  it('is the distance to the nearest police car', () => {
    expect(policeDistance([car(5), car(40, { police: true }), car(-30, { police: true })], HERE)).toBe(30);
    expect(policeDistance([car(5)], HERE)).toBe(Infinity);
  });
});

describe('Police', () => {
  it('fines a red light run near it, once the player was told', () => {
    const police = new Police(P);
    expect(police.update(0.5, 50, true)).toBe(false);
    expect([police.near, police.fines]).toEqual([true, 0]);
    expect(police.update(0.5, 50, false)).toBe(false);
    expect(police.update(0.5, 50, true)).toBe(true);
    expect([police.held, police.fines]).toEqual([15, 1]);
  });

  it('lets a red light go when it is too far to see it', () => {
    const police = new Police(P);
    police.update(5, 100, false);
    expect([police.near, police.update(0.1, 100, true)]).toEqual([true, false]);
    police.update(0.1, 130, false);
    expect(police.near).toBe(false);
    // told again from the start
    expect(police.update(0.1, 40, true)).toBe(false);
  });

  it('goes on holding a fined player with no police to tell about', () => {
    const police = new Police(P);
    police.update(1, 10, false);
    police.update(0.1, 10, true);
    expect(police.update(5, Infinity, true)).toBe(false);
    expect([police.near, police.held, police.fines]).toEqual([false, 10, 1]);
  });

  it('holds the player for a while, without a second fine meanwhile', () => {
    const police = new Police(P);
    police.update(1, 10, false);
    police.update(0.1, 10, true);
    expect(police.update(10, 10, true)).toBe(false);
    expect([police.held, police.fines]).toEqual([5, 1]);
    police.update(6, 10, false);
    expect(police.held).toBe(0);
    expect(police.update(0.1, 10, true)).toBe(true);
    police.rest();
    expect(police.near).toBe(false);
  });
});
