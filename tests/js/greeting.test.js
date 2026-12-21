// @ts-check
import { describe, expect, it } from 'vitest';
import {
  flashLength,
  flashLevel,
  greetingGain,
  headOn,
  mayGreet,
  newGreetings,
  newGreetingState,
} from '../../src/hd2d/greeting.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.tramGreeting;
const BUS = SETTINGS.busGreeting;
// the player heads east from the origin
const ME = { x: 0, y: 0, h: 0 };
/** A tram at (x, y) with heading h, running. @param {number} x @param {number} y @param {number} h */
const tram = (x, y, h, v = 8) => ({ x, y, h, v });

describe('headOn', () => {
  it('greets a tram coming the other way ahead, on the next track', () => {
    expect(headOn(ME, tram(45, 3.5, Math.PI), P, P.minSpeed)).toBe(true);
    expect(headOn(ME, tram(45, -3, Math.PI - 0.3), P, P.minSpeed)).toBe(true);
  });

  it('greets a tram coming round a curve, further off the line ahead the further it is', () => {
    expect(headOn(ME, tram(50, 11, Math.PI + 0.3), P, P.minSpeed)).toBe(true);
    expect(headOn(ME, tram(20, 15, Math.PI), P, P.minSpeed)).toBe(false);
    expect(headOn(ME, tram(50, 20, Math.PI), P, P.minSpeed)).toBe(false);
  });

  it('ignores a tram going the same way, beside, behind or already passed', () => {
    expect(headOn(ME, tram(80, 3.5, 0), P, P.minSpeed)).toBe(false);
    expect(headOn(ME, tram(80, 40, Math.PI), P, P.minSpeed)).toBe(false);
    expect(headOn(ME, tram(-30, 3.5, Math.PI), P, P.minSpeed)).toBe(false);
    // heading west, the player meets a tram heading east
    expect(headOn({ x: 0, y: 0, h: Math.PI }, tram(-10, 3, 0), P, P.minSpeed)).toBe(true);
    expect(headOn(ME, tram(10, 3, -Math.PI / 2), P, P.minSpeed)).toBe(false);
  });

  it('waits until the tram is about two seconds away at 50 km/h each, not three', () => {
    // asked by the owner: the greeting came a little too early at 80 m
    expect(headOn(ME, tram(60, 3.5, Math.PI), P, P.minSpeed)).toBe(false);
    expect(headOn(ME, tram(54, 3.5, Math.PI), P, P.minSpeed)).toBe(true);
  });

  it('ignores a far tram', () => {
    expect(headOn(ME, tram(P.distance + 5, 0, Math.PI), P, P.minSpeed)).toBe(false);
  });

  it('greets with a tram standing at a stop, not with a standing bus (owner, 2026-12-21)', () => {
    expect(headOn(ME, tram(50, 3.5, Math.PI, 0), P, P.minSpeed)).toBe(true);
    expect(headOn(ME, tram(50, 3.5, Math.PI, 0), P, BUS.minSpeed)).toBe(false);
    expect(headOn(ME, tram(50, 3.5, Math.PI), P, BUS.minSpeed)).toBe(true);
  });
});

describe('newGreetings', () => {
  /** Trams met head-on now. @param {string[]} keys */
  const trams = (keys) => new Map(keys.map((key) => [key, P.playerCooldown]));
  /** Buses met head-on now. @param {string[]} keys */
  const buses = (keys) => new Map(keys.map((key) => [key, BUS.playerCooldown]));

  it('greets once per encounter, again after the cooldown', () => {
    const state = newGreetingState();
    expect(newGreetings(state, trams(['a']), 0, P)).toEqual(['a']);
    expect(newGreetings(state, trams(['a']), 1, P)).toEqual([]);
    // the tram has passed, then it meets the player again too soon
    expect(newGreetings(state, trams([]), 2, P)).toEqual([]);
    expect(newGreetings(state, trams(['a']), 3, P)).toEqual([]);
    expect(newGreetings(state, trams([]), 4, P)).toEqual([]);
    expect(newGreetings(state, trams(['a']), P.tramCooldown + 1, P)).toEqual(['a']);
  });

  it('lets every tram of a convoy greet, of any line, one after the other (owner, 2026-12-21)', () => {
    const state = newGreetingState();
    expect(newGreetings(state, trams(['A1', 'B1']), 0, P)).toEqual(['A1', 'B1']);
    expect(newGreetings(state, trams(['A1', 'B1', 'C1']), 1, P)).toEqual(['C1']);
  });

  it('lets a convoy of buses greet once', () => {
    const state = newGreetingState();
    expect(newGreetings(state, buses(['a', 'b']), 0, P)).toEqual(['a']);
    expect(newGreetings(state, buses(['a', 'b', 'c']), 1, P)).toEqual([]);
    expect(newGreetings(state, buses(['d']), BUS.playerCooldown + 1, P)).toEqual(['d']);
  });

  it('lets a bus met together with a tram stay quiet, the tram greeting', () => {
    const state = newGreetingState();
    const both = new Map([...trams(['tram']), ...buses(['bus'])]);
    expect(newGreetings(state, both, 0, P)).toEqual(['tram']);
    expect(newGreetings(state, buses(['bus']), BUS.playerCooldown - 1, P)).toEqual([]);
  });
});

describe('mayGreet', () => {
  const ON = { trams: 1, buses: 1 };
  const bus17 = { tram: false, line: '17' };

  it('lets every tram greet, a bus or a tram driver', () => {
    expect(mayGreet({ tram: true, line: 'A' }, bus17, ON)).toBe(true);
    expect(mayGreet({ tram: true, line: 'B' }, { tram: true, line: 'A' }, ON)).toBe(true);
  });

  it('lets a bus greet a bus driver of its own line only', () => {
    expect(mayGreet({ tram: false, line: '17' }, bus17, ON)).toBe(true);
    expect(mayGreet({ tram: false, line: '18' }, bus17, ON)).toBe(false);
    expect(mayGreet({ tram: false, line: 'A' }, { tram: true, line: 'A' }, ON)).toBe(false);
  });

  it('stays quiet when switched off, each kind on its own', () => {
    expect(mayGreet({ tram: true, line: 'A' }, bus17, { trams: 0, buses: 1 })).toBe(false);
    expect(mayGreet({ tram: false, line: '17' }, bus17, { trams: 0, buses: 1 })).toBe(true);
    expect(mayGreet({ tram: false, line: '17' }, bus17, { trams: 1, buses: 0 })).toBe(false);
  });
});

describe('flashLevel', () => {
  it('blinks the headlights twice, then stops', () => {
    const p = { ...P, blinks: 2, blinkOn: 0.2, blinkOff: 0.15 };
    expect([0, 0.1, 0.25, 0.4, 0.5, 0.6].map((t) => flashLevel(t, p))).toEqual([1, 1, 0, 1, 1, 0]);
    expect(flashLevel(-0.1, p)).toBe(0);
    // the pause between the blinks belongs to the flash: it must not be forgotten there
    expect(flashLength(p)).toBeCloseTo(0.55);
  });
});

describe('greetingGain', () => {
  it('is full near the tram and falls with the distance', () => {
    expect(greetingGain(10, P)).toBe(P.gongGain);
    expect(greetingGain(P.fullVolumeDistance * 2, P)).toBeCloseTo(P.gongGain / 2);
  });
});
