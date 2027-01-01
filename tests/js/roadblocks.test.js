// @ts-check
import { describe, expect, it } from 'vitest';
import { Roadblocks } from '../../src/hd2d/roadblocks.js';
import { SETTINGS as S, seeded } from './fixtures.js';

const P = S.arcade.roadblocks;

/** @param {Roadblocks} board @param {number} cell */
function choose(board, cell) {
  board.choose(cell % board.p.columns, Math.floor(cell / board.p.columns));
}

describe('Roadblocks', () => {
  it('can always be solved, and not by closing every way out', () => {
    for (let seed = 1; seed < 30; seed++) {
      const board = new Roadblocks(P, seeded(seed * 7919));
      expect(board.allowed).toBe(P.barriers);
      expect(board.exits.size).toBeGreaterThan(P.barriers);
      expect(board.shutIn(new Set())).toBe(false);
      const answer = board.answer();
      expect(answer?.length).toBeLessThanOrEqual(P.barriers);
      // put up one at a time, as the van drives
      for (const cell of answer ?? []) {
        expect(board.update(board.wait > 0 ? board.wait : P.stepTime)).toBe(false);
        choose(board, cell);
        expect(board.act()).toBe('done');
      }
      expect(board.done).toBe(true);
    }
  });

  it('lets the van out when nothing is closed, and starts again elsewhere', () => {
    const board = new Roadblocks(P, seeded(11));
    let steps = 0;
    board.update(P.firstTime);
    while (!board.update(P.stepTime)) expect(++steps).toBeLessThan(40);
    expect(board.escapes).toBe(1);
    expect([board.barriers.size, board.wait, board.done]).toEqual([0, P.firstTime, false]);
  });

  it('takes a barrier back, and never puts one up under the van nor one too many', () => {
    const board = new Roadblocks({ ...P, barriers: 1, exits: 5 }, seeded(11));
    board.allowed = 1;
    choose(board, board.from);
    expect(board.act()).toBe('nothing');
    const [first, second] = [...board.streets].filter((cell) => cell !== board.from);
    choose(board, first);
    expect([board.act(), board.barriers.size]).toEqual(['done', 1]);
    choose(board, second);
    expect([board.act(), board.barriers.size]).toEqual(['nothing', 1]);
    choose(board, first);
    expect([board.act(), board.barriers.size]).toEqual(['done', 0]);
  });

  it('goes from street to street, over the houses', () => {
    const board = new Roadblocks(P, seeded(11));
    for (let k = 0; k < 20; k++) {
      board.move(k % 3 ? 1 : 0, k % 3 ? 0 : 1);
      board.move(-1, 0);
      expect(board.streets.has(board.cell(board.cursor.column, board.cursor.row))).toBe(true);
    }
  });

  it('gives a barrier for each way out when the settings leave no answer', () => {
    const board = new Roadblocks({ ...P, barriers: 1, exits: 4, lead: 9, tries: 3 }, seeded(5));
    expect(board.allowed).toBe(board.exits.size);
  });
});
