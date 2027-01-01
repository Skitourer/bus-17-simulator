// @ts-check
import { describe, expect, it } from 'vitest';
import { AirTanks } from '../../src/hd2d/airTanks.js';
import { SETTINGS as S } from './fixtures.js';

const P = S.arcade.tanks;
/** Numbers that look random, the same at each run. @param {number} seed */
function seeded(seed) {
  let n = seed;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
}
/** Every valve turned. @param {AirTanks} board */
function turnAll(board) {
  board.tanks.forEach((_, k) => {
    board.choose(k);
    board.act();
  });
}
/** Shut a valve. @param {AirTanks} board @param {number} k */
function shut(board, k) {
  board.choose(k);
  if (board.tanks[k].open) board.act();
}

describe('AirTanks', () => {
  it('feeds each tank from the one before it, in an order that changes', () => {
    const orders = new Set();
    for (let seed = 1; seed < 30; seed++) {
      const { chain, tanks } = new AirTanks(P, seeded(seed * 7919));
      orders.add(chain.join());
      expect(chain.map((k) => tanks[k].feeder)).toEqual([-1, chain[0], chain[1]]);
      // air only flows towards a lower pressure
      for (let k = 1; k < chain.length; k++)
        expect(tanks[chain[k - 1]].green.from).toBeGreaterThan(tanks[chain[k]].green.from);
    }
    expect(orders.size).toBe(6);
  });

  it('is done by shutting the farthest valve first, each in the green, with time to go to the next one', () => {
    for (let seed = 1; seed < 40; seed++) {
      const board = new AirTanks(P, seeded(seed * 104729));
      turnAll(board);
      let wait = 0;
      for (let time = 0; time < 30 && !board.done; time += 0.05) {
        expect(board.update(0.05)).toBe(false);
        wait -= 0.05;
        const farthest = [...board.chain].reverse().find((k) => board.tanks[k].open);
        if (farthest === undefined || wait > 0) continue;
        // not at the very edge: each tank leaks a little
        const { level, green } = board.tanks[farthest];
        if (level < green.from + 0.3) continue;
        shut(board, farthest);
        wait = 0.5;
      }
      expect(board.done).toBe(true);
    }
  });

  it('sends no air past a shut valve', () => {
    const board = new AirTanks(P, seeded(5));
    const [first, second, third] = board.chain;
    turnAll(board);
    shut(board, second);
    board.update(2);
    expect(board.tanks[first].level).toBeGreaterThan(1);
    expect([board.tanks[second].level, board.tanks[third].level]).toEqual([0, 0]);
  });

  it('blows the safety valve of a tank too full, which loses half its air', () => {
    const board = new AirTanks(P, seeded(5));
    const [first] = board.chain;
    board.choose(first);
    board.act();
    let time = 0;
    while (!board.update(0.1)) time += 0.1;
    expect(time).toBeCloseTo(P.most / (P.fill - P.leak), 0);
    expect(board.tanks[first].level).toBeCloseTo(P.most / 2, 0);
    expect(board.blown).toBe(1);
  });

  it('keeps the choice on the tanks', () => {
    const board = new AirTanks(P, seeded(5));
    board.move(-1);
    expect(board.cursor.column).toBe(0);
    for (let k = 0; k < 5; k++) board.move(1);
    expect(board.cursor.column).toBe(P.count - 1);
  });
});
