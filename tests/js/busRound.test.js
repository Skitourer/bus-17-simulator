// @ts-check
import { describe, expect, it } from 'vitest';
import { BusRound, wayAlong } from '../../src/hd2d/busRound.js';
import { SETTINGS as S } from './fixtures.js';

const P = { ...S.arcade.round, passengers: 20, stopReach: 5, asideReach: 4, doorTime: 3, missReach: 20 };
const STOPS = [
  { name: 'A', s: 100 },
  { name: 'B', s: 300 },
  { name: 'C', s: 500 },
];
/** @param {number} s @param {number} [v] @param {number} [aside] */
const at = (s, v = 0, aside = 1) => ({ s, v, aside });

describe('BusRound', () => {
  it('opens the doors only when the bus stands at its stop', () => {
    const round = new BusRound(P, STOPS);
    for (const place of [at(94), at(106), at(100, 2), at(100, 0, 5)]) {
      expect(round.atStop(place)).toBe(false);
      expect(round.openDoors(place)).toBe(false);
    }
    expect(round.openDoors(at(96))).toBe(true);
    // open already
    expect(round.openDoors(at(96))).toBe(false);
  });

  it('is served once the doors shut, and empties at the terminus', () => {
    const round = new BusRound(P, STOPS);
    const aboard = [];
    for (const { s } of STOPS) {
      round.openDoors(at(s));
      aboard.push(round.aboard);
      expect([round.update(2, at(s)), round.update(2, at(s))]).toEqual([null, 'served']);
    }
    expect(aboard).toEqual([13, 6, 0]);
    expect([round.next, round.update(1, at(500)), round.atStop(at(500))]).toEqual([null, null, false]);
  });

  it('forgets a stop left behind, but never the terminus', () => {
    const round = new BusRound(P, STOPS);
    expect(round.update(0.1, at(119, 8))).toBeNull();
    expect(round.update(0.1, at(120, 8))).toBe('missed');
    expect(round.update(0.1, at(320, 8))).toBe('missed');
    expect(round.update(0.1, at(900, 8))).toBeNull();
    expect([round.missed, round.next?.name, round.aboard]).toEqual([2, 'C', 20]);
  });
});

describe('wayAlong', () => {
  it('puts its points at the same places of the route while the bus drives on', () => {
    const track = { pos: (/** @type {number} */ s) => ({ x: s, y: 0 }) };
    const p = { step: 10, ahead: 30 };
    expect(wayAlong(track, 41, 100, p)).toEqual({ x: [50, 60, 70], y: [0, 0, 0], left: [50, 40, 30] });
    expect(wayAlong(track, 88, 100, p).x).toEqual([90, 100]);
    expect(wayAlong(track, 101, 100, p).x).toEqual([]);
  });
});
