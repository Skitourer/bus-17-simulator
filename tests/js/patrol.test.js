// @ts-check
import { describe, expect, it } from 'vitest';
import { PatrolLog, patrolText, sensorReadings, spotEye } from '../../src/hd2d/patrol.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.patrol;
const DEGREE = Math.PI / 180;

/** A bus on a flat street, upright and moving: every sensor quiet. */
const QUIET = {
  x: 100,
  y: 200,
  h: 0,
  z: 215,
  roll: 0,
  pitch: 0,
  surfaces: [215],
  held: 0,
  offRoute: 0,
  bumps: 0,
};
/** @param {Partial<typeof QUIET>} change */
const at = (change) => ({ ...QUIET, ...change });
/** @param {ReturnType<typeof sensorReadings>} readings */
const sensors = (readings) => readings.map((reading) => reading.sensor);

describe('sensorReadings', () => {
  it('stays silent on a normal run: streets up to 10 %, a kerb, a short wait at a light', () => {
    const before = at({});
    const steep = at({ x: 101, pitch: Math.atan(0.1), roll: 2 * DEGREE, z: 215.1, held: 20, offRoute: 3 });
    expect(sensorReadings(steep, before, P)).toEqual([]);
    expect(sensorReadings(QUIET, null, P)).toEqual([]);
  });

  it('fires on the bus lying on its side of #220', () => {
    // slope shown +341.7 %: about 74°
    const readings = sensorReadings(at({ roll: Math.atan(3.417) }), QUIET, P);
    expect(sensors(readings)).toEqual(['tilt']);
    expect(readings[0].value).toBeCloseTo(73.7, 1);
    expect(readings[0].limit).toBe(P.maxTilt);
    expect(sensors(sensorReadings(at({ pitch: -20 * DEGREE }), QUIET, P))).toEqual(['tilt']);
  });

  it('fires on a height jump over a short move, not on a teleport', () => {
    const jumped = at({ x: 102, z: 230, surfaces: [230] });
    expect(sensors(sensorReadings(jumped, QUIET, P))).toEqual(['jump']);
    const teleported = at({ x: 100 + P.jumpReach + 1, z: 230, surfaces: [230] });
    expect(sensorReadings(teleported, QUIET, P)).toEqual([]);
  });

  it('fires when the vehicle is far from the ground, the deck and the tunnel floor', () => {
    // under a bridge deck at 225 m, on a tunnel floor at 205 m, the ground at 215 m: none at 219 m
    expect(sensors(sensorReadings(at({ z: 219, surfaces: [215, 225, 205] }), null, P))).toEqual(['floating']);
    expect(sensorReadings(at({ z: 225, surfaces: [215, 225] }), null, P)).toEqual([]);
    expect(sensorReadings(at({ z: 500, surfaces: [] }), null, P)).toEqual([]);
  });

  it('fires when held too long, after a bump and off the route', () => {
    expect(sensors(sensorReadings(at({ held: P.maxHeld + 1 }), QUIET, P))).toEqual(['held']);
    expect(sensors(sensorReadings(at({ bumps: 1 }), QUIET, P))).toEqual(['bump']);
    expect(sensorReadings(at({ bumps: 1 }), null, P)).toEqual([]);
    expect(sensors(sensorReadings(at({ offRoute: P.maxOffRoute + 1 }), QUIET, P))).toEqual(['offRoute']);
  });
});

describe('patrolText', () => {
  it('says which sensor fired, what it read and its limit', () => {
    expect(patrolText({ sensor: 'tilt', value: 73.6789, limit: 15 })).toBe('patrol: tilt 73.7 (limit 15)');
  });
});

describe('PatrolLog', () => {
  const tilt = { sensor: /** @type {const} */ ('tilt'), value: 40, limit: 15 };
  const held = { sensor: /** @type {const} */ ('held'), value: 70, limit: 60 };

  it('keeps one report per sensor and spot', () => {
    const log = new PatrolLog(P);
    expect(log.accept(tilt, 0, 0)).toBe(true);
    expect(log.accept(tilt, P.repeatRadius / 2, 0)).toBe(false);
    expect(log.accept(held, 0, 0)).toBe(true);
    expect(log.accept(tilt, P.repeatRadius + 1, 0)).toBe(true);
    expect(log.spots.length).toBe(3);
  });

  it('stops at the most reports of a run', () => {
    const log = new PatrolLog({ ...P, maxReports: 2 });
    expect([0, 100, 200].map((x) => log.accept(tilt, x, 0))).toEqual([true, true, false]);
  });
});

describe('spotEye', () => {
  it('looks down at the spot from behind it, along the heading', () => {
    // heading north: the view stands south of the spot
    const [x, y, height, heading, pitch] = spotEye(at({ h: Math.PI / 2 }), P);
    const back = P.spotEyeHeight / Math.tan(P.spotEyePitch * DEGREE);
    expect(x).toBeCloseTo(QUIET.x, 1);
    expect(y).toBeCloseTo(QUIET.y - back, 1);
    expect([height, heading, pitch]).toEqual([P.spotEyeHeight, 90, P.spotEyePitch]);
  });
});
