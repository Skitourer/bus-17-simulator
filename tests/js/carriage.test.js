// @ts-check
import { describe, expect, it } from 'vitest';
import { Carriage, zoneOf } from '../../src/hd2d/carriage.js';
import { SETTINGS as S, seeded } from './fixtures.js';

const P = S.arcade.carriage;
/** The seats all the clues are true for. @param {Carriage} board */
function answers(board) {
  return board.seats.flatMap((seats, column) =>
    seats.flatMap((_, row) =>
      board.clues.every((clue) => board.fits(clue, column, row)) ? [{ column, row }] : [],
    ),
  );
}

describe('Carriage', () => {
  it('has one child, and no clue too many', () => {
    const kinds = new Set();
    for (let seed = 1; seed < 40; seed++) {
      const board = new Carriage(P, seeded(seed * 7919));
      expect(answers(board)).toEqual([board.child]);
      for (const clue of board.clues) {
        kinds.add(clue.kind);
        expect(board.matching(board.clues.filter((one) => one !== clue))).toBeGreaterThan(1);
      }
    }
    expect([...kinds].sort()).toEqual(['bag', 'beside', 'notZone', 'top', 'tops', 'zone']);
  });

  it('still hides a child with settings that leave no fair clues', () => {
    const board = new Carriage({ ...P, columns: 1, rows: 1, tries: 5 }, seeded(5));
    expect(answers(board)).toEqual([board.child]);
  });

  it('is done by asking the child; anyone else costs time, once', () => {
    const board = new Carriage(P, seeded(11));
    const { child } = board;
    board.choose((child.column + 1) % P.columns, child.row);
    expect([board.act(), board.act(), board.done]).toEqual(['miss', 'nothing', false]);
    board.choose(child.column, child.row);
    expect([board.act(), board.done]).toEqual(['done', true]);
  });

  it('warns before the tram brakes, then lets nobody move', () => {
    const board = new Carriage(P, seeded(11));
    board.update(board.calm - P.warning / 2);
    expect([board.warned, board.braking]).toEqual([true, false]);
    board.move(1, 0);
    expect(board.update(0.01)).toBe(false);
    board.update(P.warning);
    expect(board.braking).toBe(true);
    const { column } = board.cursor;
    board.move(1, 0);
    expect([board.cursor.column, board.update(0.01), board.falls]).toEqual([column, true, 1]);
    // on its feet again
    expect([board.braking, board.update(0.01)]).toEqual([false, false]);
  });

  it('asks nobody while the tram brakes', () => {
    const board = new Carriage(P, seeded(11));
    board.choose(board.child.column, board.child.row);
    board.update(board.calm + 0.1);
    expect([board.act(), board.done, board.update(0.01)]).toEqual(['nothing', false, true]);
    board.update(board.calm + 0.1);
    board.update(P.brakeTime);
    expect(board.braking).toBe(false);
  });
});

describe('zoneOf', () => {
  it('goes from the ends to the middle', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((column) => zoneOf(column, 8))).toEqual([
      'end',
      'door',
      'door',
      'middle',
      'middle',
      'door',
      'door',
      'end',
    ]);
  });
});
