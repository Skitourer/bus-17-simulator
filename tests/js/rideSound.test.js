// @ts-check
import { describe, expect, it } from 'vitest';
import { Drive } from '../../src/hd2d/drive.js';
import { RideSound, pedalsOf } from '../../src/hd2d/rideSound.js';
import { NO_INPUT, SETTINGS } from './fixtures.js';

const drives = { bus: SETTINGS.drive, tram: SETTINGS.tramDrive };

describe('pedalsOf', () => {
  for (const [kind, drive] of Object.entries(drives)) {
    it(`finds the pedals a player presses to drive the ${kind}`, () => {
      const flat = { slope: () => 0 };
      for (const v of [2, 8, 12])
        for (const [input, expected] of /** @type {const} */ ([
          [{ up: 1 }, { throttle: 1, braking: false }],
          [{ up: 0.4 }, { throttle: 0.4, braking: false }],
          [{}, { throttle: 0, braking: false }],
          [{ down: 1 }, { throttle: 0, braking: true }],
        ])) {
          const player = {
            p: drive,
            v,
            maxSpeed: drive.maxSpeed / 3.6,
            reverseMaxSpeed: 1,
            brakeHeld: 0,
            stopHeld: false,
            braking: false,
            center: { x: 0, y: 0 },
            h: 0,
            brakeDeceleration: () => drive.brakingStart,
          };
          Drive.prototype.accelerate.call(
            /** @type {any} */ (player),
            /** @type {any} */ ({ ...NO_INPUT, ...input }),
            0.01,
            flat,
          );
          const pedals = pedalsOf(v, (player.v - v) / 0.01, drive);
          // a pedal half pressed sounds like one fully pressed part of the time, against the resistance too
          if (expected.throttle) expect(pedals.throttle).toBeGreaterThanOrEqual(expected.throttle - 1e-9);
          else expect(pedals.throttle).toBeCloseTo(0);
          expect(pedals.braking).toBe(expected.braking);
        }
    });
  }

  it('presses nothing at a standstill, a little at a steady speed', () => {
    expect(pedalsOf(0, 0, drives.tram)).toEqual({ throttle: 0, braking: false });
    const steady = pedalsOf(10, 0, drives.tram).throttle;
    expect(steady).toBeGreaterThan(0);
    expect(steady).toBeLessThan(0.5);
  });
});

describe('RideSound', () => {
  function rideSound() {
    /** @type {string[]} */
    const doors = [];
    /** @type {Record<string, unknown[]>} */
    const engine = {};
    /** @param {'bus' | 'tram'} kind */
    const player = (kind) => ({
      setEngine: (/** @type {unknown[]} */ ...args) => void (engine[kind] = args),
      doors: (/** @type {string} */ sound) => void doors.push(`${kind} ${sound}`),
    });
    return { doors, engine, sound: new RideSound({ bus: player('bus'), tram: player('tram') }, drives) };
  }

  it('plays the engine of the vehicle ridden only, and nothing on foot or in a pause', () => {
    const { engine, sound } = rideSound();
    const vehicle = { v: 6, acceleration: 1.2, dwelling: false };
    sound.update({ kind: 'tram', vehicle }, false);
    expect(engine.tram).toEqual([6, expect.closeTo(pedalsOf(6, 1.2, drives.tram).throttle), false, false]);
    expect(engine.bus[2]).toBe(true);
    sound.update({ kind: 'tram', vehicle }, true);
    expect(engine.tram[2]).toBe(true);
    sound.update(null, false);
    expect([engine.tram[2], engine.bus[2]]).toEqual([true, true]);
  });

  it('shuts the doors on leaving a stop and opens them at the next one, or to get off', () => {
    const { doors, sound } = rideSound();
    const at = (/** @type {boolean} */ dwelling) =>
      sound.update({ kind: 'bus', vehicle: { v: 0, acceleration: 0, dwelling } }, false);
    // boarded with the doors already open
    at(true);
    expect(doors).toEqual([]);
    at(false);
    at(false);
    at(true);
    expect(doors).toEqual(['bus close', 'bus open']);
    at(false);
    sound.update(null, false);
    sound.update(null, false);
    expect(doors).toEqual(['bus close', 'bus open', 'bus close', 'bus open']);
  });
});
