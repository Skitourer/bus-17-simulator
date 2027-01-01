// @ts-check
import { describe, expect, it } from 'vitest';
import { arrivals, lateness, serviceAgo, stopToMeet, timeToReach } from '../../src/hd2d/chase.js';
import { SETTINGS as S } from './fixtures.js';

const P = {
  ...S.arcade.chase,
  ago: 180,
  agoSpread: 60,
  agoStep: 5,
  carSpeed: 10,
  walkSpeed: 2,
  toCar: 20,
  keep: 0.5,
};
/** @param {number} eta @param {number} distance */
const at = (eta, distance) => ({ eta, distance });

describe('lateness', () => {
  // 10 m/s, but for a stop of 20 s at 100 m
  const due = (/** @type {number} */ e) => (e < 10 ? 10 * e : e < 30 ? 100 : 10 * (e - 20));
  it('is the time since the tram should have been further', () => {
    expect(lateness(due, 150, 35)).toBe(0);
    expect(lateness(due, 50, 35)).toBeCloseTo(30, 0);
    // at its stop, it is on time until it should leave
    expect(lateness(due, 100, 25)).toBe(0);
    expect(lateness(due, 100, 40)).toBeCloseTo(10, 0);
  });
});

describe('arrivals', () => {
  const stops = [0, 100, 200].map((t) => ({ t }));
  it('follows the timetable until the tram is there', () => {
    expect(arrivals(stops, 150, null)).toEqual([-Infinity, -Infinity, 50]);
  });

  it('follows the tram, even late', () => {
    expect(arrivals(stops, 150, { stop: 1, dwelling: true, late: 50 })).toEqual([-Infinity, 0, 100]);
    expect(arrivals(stops, 150, { stop: 1, dwelling: false, late: 60 })).toEqual([-Infinity, 10, 110]);
  });
});

describe('stopToMeet', () => {
  it('takes a car only when it is worth it', () => {
    expect([timeToReach(10, P), timeToReach(1000, P)]).toEqual([5, 120]);
  });

  it('is the first stop where the player is before the tram', () => {
    expect(stopToMeet([at(100, 1000), at(200, 1200)], -1, P)).toBe(1);
    expect(stopToMeet([at(130, 1000), at(200, 1200)], -1, P)).toBe(0);
    // at its door
    expect(stopToMeet([at(0, 0), at(200, 1200)], -1, P)).toBe(0);
  });

  it('does not hesitate between two stops', () => {
    expect(stopToMeet([at(100, 1000), at(200, 1200)], 0, P)).toBe(0);
    expect(stopToMeet([at(50, 1000), at(200, 1200)], 0, P)).toBe(1);
  });

  it('is the last stop left when the player is late everywhere, and none at the end', () => {
    expect(stopToMeet([at(-Infinity, 9000), at(20, 9000), at(90, 9000)], -1, P)).toBe(2);
    expect(stopToMeet([at(-Infinity, 9000), at(-Infinity, 9000)], 1, P)).toBe(-1);
  });
});

describe('serviceAgo', () => {
  const always = () => true;
  it('takes the service that left about as long ago as wanted, else a new one', () => {
    expect(serviceAgo([0, 300, 670, 770, 900], 100, 1000, P, always)).toBe(670);
    expect(serviceAgo([0, 300, 900], 100, 1000, P, always)).toBe(720);
  });

  it('looks for a place where the tracks are free', () => {
    expect(serviceAgo([670], 100, 1000, P, (dep) => dep < 690 && dep !== 670)).toBe(685);
    expect(serviceAgo([670], 100, 1000, P, () => false)).toBe(720);
  });
});
