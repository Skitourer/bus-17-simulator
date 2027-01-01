// @ts-check
import { describe, expect, it } from 'vitest';
import { Climb } from '../../src/hd2d/climb.js';
import { Winch } from '../../src/hd2d/winch.js';
import { SETTINGS as S, seeded } from './fixtures.js';

const P = S.arcade.winch;

/** @param {number} seed @param {Partial<typeof P>} [changed] */
const winchOf = (seed, changed = {}) => new Winch({ ...P, ...changed }, seeded(seed * 7919));

/** Put the gears of the answer with the button, as a player does. @param {Winch} winch */
function solve(winch) {
  winch.solution.forEach((radius, k) => {
    winch.choose(k);
    while (winch.sizes[k] !== radius) expect(winch.act()).toBe('done');
  });
}

/** A winch whose cable is ready to be tightened. @param {number} seed @param {Partial<typeof P>} [changed] */
function tightening(seed, changed) {
  const winch = winchOf(seed, changed);
  winch.sizes = [...winch.solution];
  winch.update(P.spinTime);
  return winch;
}

describe('the gears of the winch', () => {
  it('can always turn the wheel the right way', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const winch = winchOf(seed);
      expect(winch.right).toBe(false);
      expect(winch.solution.filter(Boolean)).toHaveLength(P.gears);
      solve(winch);
      expect(winch.right).toBe(true);
      expect(winch.kind).toBe('gears');
      winch.update(P.spinTime / 2);
      // nothing is changed once it turns
      expect(winch.act()).toBe('nothing');
      winch.update(P.spinTime / 2);
      expect(winch.kind).toBe('tension');
    }
  });

  it('turns each gear against the one before, and jams when two disagree', () => {
    const winch = winchOf(1);
    Object.assign(winch, {
      motor: { x: 4, y: 10, radius: 3 },
      wheel: { x: 20, y: 10, radius: 4 },
      motorTurn: 1,
      wanted: -1,
      pegs: [
        { x: 9, y: 10 },
        { x: 14, y: 10 },
        { x: 9, y: 14 },
      ],
      sizes: [2, 2, 0],
    });
    expect(winch.turning()).toEqual({ turns: [-1, 0, 0], wheel: 0, jammed: false });
    winch.pegs[1] = { x: 13, y: 10 };
    winch.wheel.x = 19;
    expect(winch.turning()).toEqual({ turns: [-1, 1, 0], wheel: -1, jammed: false });
    expect(winch.right).toBe(true);
    // three gears that turn each other in a ring cannot move
    winch.motor = { x: 0, y: 0, radius: 2 };
    winch.pegs = [
      { x: 5, y: 0 },
      { x: 1.2, y: Math.sqrt(36 - 1.2 ** 2) },
    ];
    winch.sizes = [3, 4];
    expect(winch.turning().jammed).toBe(true);
    expect(winch.right).toBe(false);
  });

  it('goes through the gears that are left and that fit, then takes them back', () => {
    const winch = winchOf(3);
    const k = winch.solution.findIndex(Boolean);
    winch.choose(k);
    const seen = [];
    do {
      winch.act();
      seen.push(winch.sizes[k]);
    } while (winch.sizes[k] && seen.length < 5);
    expect(seen).toContain(winch.solution[k]);
    expect(seen[seen.length - 1]).toBe(0);
    winch.given.clear();
    expect(winch.act()).toBe('nothing');
  });

  it('gets to every peg with the arrows, from any other one', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const winch = winchOf(seed);
      winch.pegs.forEach((_, start) => {
        const reached = new Set([start]);
        for (const from of reached)
          for (const [columns, rows] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            winch.choose(from);
            winch.move(columns, rows);
            reached.add(winch.cursor);
          }
        expect(reached.size).toBe(winch.pegs.length);
      });
    }
  });

  it('stays on a peg at the ends, and goes up and down to the nearest', () => {
    const winch = winchOf(5);
    winch.pegs = [
      { x: 4, y: 15 },
      { x: 10, y: 8 },
      { x: 10, y: 15 },
    ];
    winch.move(-1, 0);
    expect(winch.cursor).toBe(0);
    winch.choose(2);
    winch.move(0, -1);
    expect(winch.cursor).toBe(1);
    winch.move(0, 1);
    expect(winch.cursor).toBe(2);
    winch.move(1, 0);
    expect(winch.cursor).toBe(2);
  });

  it('lays the gears in a line when no other board is found', () => {
    const winch = winchOf(5, { tries: 1, boards: 1, gears: 5 });
    solve(winch);
    expect(winch.right).toBe(true);
  });
});

describe('the cable of the winch', () => {
  it('is tight once held in the green long enough', () => {
    const winch = tightening(1);
    let time = 0;
    while (!winch.done) {
      if (winch.tension < (P.greenFrom + P.greenTo) / 2 - P.stroke / 2) expect(winch.act()).toBe('done');
      expect(winch.update(0.05)).toBe(false);
      time += 0.05;
      expect(time).toBeLessThan(3 * P.holdTime);
    }
    expect(time).toBeGreaterThan(P.holdTime);
    expect(winch.snaps).toBe(0);
  });

  it('snaps when it is pulled too fast, or by the wind', () => {
    const winch = tightening(1);
    const acts = Array.from({ length: Math.ceil(1 / P.stroke) }, () => winch.act());
    expect(acts[acts.length - 1]).toBe('miss');
    expect([winch.tension, winch.held, winch.snaps]).toEqual([0, 0, 1]);
    const windy = tightening(1, { wind: 2, slack: 0 });
    windy.tension = 0.95;
    expect(windy.update(1)).toBe(true);
    expect(windy.snaps).toBe(1);
  });

  it('slackens by itself', () => {
    const winch = tightening(1, { wind: 0 });
    winch.act();
    for (let n = 0; n < 40; n++) winch.update(0.1);
    expect(winch.tension).toBe(0);
    winch.choose(2);
    expect(winch.cursor).toBe(0);
  });
});

describe('the ride in the cable car', () => {
  it('goes up gently while the city lights up', () => {
    const climb = new Climb(S.arcade.climb);
    const { duration, darkTime, lightTime } = S.arcade.climb;
    expect([climb.share, climb.light, climb.done]).toEqual([0, 0, false]);
    climb.update(darkTime + lightTime / 2);
    expect(climb.light).toBeCloseTo(0.5);
    climb.update(duration);
    expect([climb.share, climb.light, climb.done]).toEqual([1, 1, true]);
  });
});
