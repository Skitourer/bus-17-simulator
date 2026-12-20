// @ts-check
import { describe, expect, it } from 'vitest';
import {
  defaultLimit,
  edgeLimits,
  newOverSpeed,
  overSpeedStep,
  routeLimits,
} from '../../src/hd2d/speedLimits.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.busLimits;
const town = { expressway: false, link: false, builtUp: true };

describe('defaultLimit (#266)', () => {
  it('gives the default of the road class where OSM gives no limit', () => {
    expect(defaultLimit('primary', town, P)).toBe(P.urban);
    expect(defaultLimit('secondary', town, P)).toBe(P.urban);
    expect(defaultLimit('minor', town, P)).toBe(P.minor);
    expect(defaultLimit('service', town, P)).toBe(P.service);
    expect(defaultLimit('busway', town, P)).toBe(P.busway);
    // a main road with no limit is taken as urban, a minor one outside the built-up areas as rural
    expect(defaultLimit('primary', { ...town, builtUp: false }, P)).toBe(P.urban);
    expect(defaultLimit('minor', { ...town, builtUp: false }, P)).toBe(P.rural);
    expect(defaultLimit('primary', { ...town, expressway: true }, P)).toBe(P.expressway);
    expect(defaultLimit('primary', { ...town, link: true }, P)).toBe(P.link);
  });
});

describe('edgeLimits (#266)', () => {
  const roads = {
    classes: ['busway', 'minor', 'primary', 'secondary', 'service'],
    flags: ['oneway', 'built_up', 'expressway'],
    // [a, b, class, width_dm, layer, flag_mask, points...]
    edges: [
      [0, 1, 1, 60, 0, 0b010, 0, 0, 10, 0],
      [1, 2, 2, 100, 0, 0b110, 10, 0, 20, 0],
      [2, 3, 3, 80, 0, 0b000, 20, 0, 30, 0],
    ],
  };

  it('falls back on the class defaults on the data of today, with no maxspeed', () => {
    expect([...edgeLimits(roads, P)]).toEqual([P.minor, P.expressway, P.urban]);
  });

  it('takes the OSM limit of an edge that has one, the default where it is 0', () => {
    expect([...edgeLimits({ ...roads, maxspeed: [20, 70, 0] }, P)]).toEqual([20, 70, P.urban]);
  });
});

describe('routeLimits (#266)', () => {
  it('gives each route point the limit of its matched road, keeping the last one off the roads', () => {
    const lanes = [-1, 0, 0, -1, 1, 1];
    const roadLanes = [{ edge: 0 }, { edge: 2 }];
    const out = routeLimits(lanes, roadLanes, [30, 50, 70], 50);
    expect([...out].map((v) => Math.round(v * 3.6))).toEqual([50, 30, 30, 30, 70, 70]);
  });
});

describe('overSpeedStep (#266)', () => {
  const p = { tolerance: 5, duration: 2 };
  const limit = 50 / 3.6;

  it('counts a driver above the limit plus the tolerance for the whole duration, once', () => {
    const state = newOverSpeed();
    const fast = 60 / 3.6;
    const events = [];
    for (let k = 0; k < 40; k++) events.push(overSpeedStep(state, fast, limit, 0.1, p));
    expect(events.filter(Boolean)).toHaveLength(1);
    // the 20th step brings the time above to the duration of 2 s
    expect(events.indexOf(true)).toBe(19);
    expect(state.speeding).toBe(true);
  });

  it('does not count a short overshoot, nor a speed within the tolerance', () => {
    const state = newOverSpeed();
    for (let k = 0; k < 15; k++) expect(overSpeedStep(state, 60 / 3.6, limit, 0.1, p)).toBe(false);
    expect(overSpeedStep(state, 52 / 3.6, limit, 0.1, p)).toBe(false);
    for (let k = 0; k < 100; k++) expect(overSpeedStep(state, 54 / 3.6, limit, 0.1, p)).toBe(false);
  });

  it('counts again only after the driver came back under the limit', () => {
    const state = newOverSpeed();
    const run = (/** @type {number} */ kmh, /** @type {number} */ steps) =>
      Array.from({ length: steps }, () => overSpeedStep(state, kmh / 3.6, limit, 0.1, p)).filter(Boolean)
        .length;
    expect(run(60, 30)).toBe(1);
    // slowing to 53 km/h, within the tolerance but above the limit: still the same over-speed
    expect(run(53, 10)).toBe(0);
    expect(run(60, 30)).toBe(0);
    expect(run(45, 1)).toBe(0);
    expect(run(60, 30)).toBe(1);
  });
});
