// @ts-check
import { describe, expect, it } from 'vitest';
import { Dishes } from '../../src/hd2d/dishes.js';
import { SETTINGS as S } from './fixtures.js';

const P = { ...S.arcade.dishes, braking: 6, sideways: 5, harm: 0.1, bumpHarm: 0.4, strongest: 12 };
/** A drive at a steady deceleration. @param {Dishes} dishes @param {number} v @param {number} slowing @param {number} seconds */
function brake(dishes, v, slowing, seconds) {
  let spilled = 0;
  for (let time = 0; time < seconds; time += 0.1) {
    v -= slowing * 0.1;
    if (dishes.ride(0.1, { v, turn: 0 })) spilled++;
  }
  return spilled;
}

describe('Dishes', () => {
  it('stay calm when the car brakes gently, speeds up or is left', () => {
    const dishes = new Dishes(P, 3);
    brake(dishes, 20, 5.9, 2);
    dishes.ride(0.1, null);
    brake(dishes, 0, -12, 2);
    expect(dishes.ride(0.1, null)).toBe(false);
    // getting into another car is no braking
    expect(dishes.ride(0.1, { v: 0, turn: 0 })).toBe(false);
    expect([dishes.calm, dishes.whole]).toEqual([1, 3]);
  });

  it('are shaken by a hard braking and by a bend taken too fast', () => {
    const dishes = new Dishes(P, 3);
    dishes.ride(0.1, { v: 20, turn: 0 });
    brake(dishes, 20, 8, 0.95);
    expect(dishes.calm).toBeCloseTo(0.8);
    dishes.ride(0.1, null);
    for (let k = 0; k <= 10; k++) dishes.ride(0.1, { v: 10, turn: -0.7 });
    expect(dishes.calm).toBeCloseTo(0.6, 1);
  });

  it('are spilled one at a time by the bumps, each bump counted once', () => {
    const dishes = new Dishes(P, 2);
    dishes.ride(0.1, { v: 15, turn: 0 });
    expect([dishes.bump(), dishes.ride(0.1, { v: -3, turn: 0 })]).toEqual([false, false]);
    expect(dishes.calm).toBeCloseTo(0.6);
    expect([dishes.bump(), dishes.bump()]).toEqual([false, true]);
    expect([dishes.whole, dishes.spilled, dishes.calm]).toEqual([1, 1, 1]);
  });

  it('are handed over whole first, and nothing is left to spill then', () => {
    const dishes = new Dishes(P, 2);
    for (let k = 0; k < 3; k++) dishes.bump();
    expect([dishes.deliver(), dishes.deliver(), dishes.served, dishes.spilled]).toEqual([true, false, 1, 0]);
    expect(dishes.bump()).toBe(false);
  });
});
