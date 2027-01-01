// @ts-check
import { describe, expect, it } from 'vitest';
import { Bag } from '../../src/hd2d/bag.js';
import { SETTINGS as S, seeded } from './fixtures.js';

const P = S.arcade.bag;

/** A way to pack every box, found by trying them all. @param {Bag} bag @returns {boolean} */
function solve(bag) {
  const { box } = bag;
  if (!box) return true;
  for (let column = 0; column < P.columns; column++)
    for (let row = 0; row < P.rows; row++) {
      const at = { column, row };
      if (!bag.fits(box, at)) continue;
      bag.packed.push({ box, at });
      if (solve(bag)) return true;
      bag.packed.pop();
    }
  return false;
}

describe('Bag', () => {
  it('always has a way to pack every box, with a few cells left', () => {
    for (let seed = 1; seed < 25; seed++) {
      const bag = new Bag(P, seeded(seed * 7919));
      const cells = bag.boxes.reduce((sum, box) => sum + box.cells.length, 0);
      const free = P.columns * P.rows - cells;
      expect(free).toBeGreaterThanOrEqual(P.leastFree);
      expect(free).toBeLessThanOrEqual(P.mostFree);
      for (const { cells: own } of bag.boxes) expect(own.length).toBeLessThanOrEqual(P.largest);
      expect(solve(bag)).toBe(true);
      expect(bag.done).toBe(true);
    }
  });

  it('still has a box to pack with settings that contradict each other', () => {
    const wrong = [
      { leastFree: 10, mostFree: 0 },
      { smallest: 8, largest: 1 },
      { columns: 2, rows: 2, smallest: 6, largest: 8 },
    ];
    for (const settings of wrong) {
      const bag = new Bag({ ...P, ...settings, tries: 20 }, seeded(5));
      expect(bag.boxes.length).toBeGreaterThan(0);
      expect(bag.hasPlace(bag.boxes[0])).toBe(true);
    }
  });

  it('puts a box down only where it fits', () => {
    const bag = new Bag(P, seeded(3));
    bag.choose(0, 0);
    expect([bag.act(), bag.packed.length]).toEqual(['done', 1]);
    bag.choose(0, 0);
    const first = bag.packed[0].box;
    const shared = bag.box?.cells.some((a) =>
      first.cells.some((b) => a.column === b.column && a.row === b.row),
    );
    expect(shared).toBe(true);
    expect([bag.act(), bag.packed.length]).toEqual(['nothing', 1]);
  });

  it('keeps the box inside the bag', () => {
    const bag = new Bag(P, seeded(3));
    bag.move(-1, -1);
    expect(bag.cursor).toEqual({ column: 0, row: 0 });
    bag.choose(99, 99);
    const { width = 0, height = 0 } = bag.box ?? {};
    expect(bag.cursor).toEqual({ column: P.columns - width, row: P.rows - height });
    expect(bag.fits(/** @type {import('../../src/hd2d/bag.js').Box} */ (bag.box), bag.cursor)).toBe(true);
  });

  it('brings the box under the finger first, then puts it down', () => {
    const bag = new Bag(P, seeded(3));
    expect(bag.pick(P.columns - 1, P.rows - 1)).toBe(false);
    const [cell] = bag.box?.cells ?? [];
    expect(bag.pick(bag.cursor.column + cell.column, bag.cursor.row + cell.row)).toBe(true);
  });

  it('drops a box left too long on the belt, which comes back', () => {
    const bag = new Bag(P, seeded(3));
    const { box } = bag;
    expect(bag.update(P.firstTime - 0.1)).toBe(false);
    expect(bag.update(0.2)).toBe(true);
    expect([bag.box === box, bag.left]).toEqual([true, P.boxTime]);
  });

  it('empties the bag once a box has no place left', () => {
    const bag = new Bag(
      { ...P, columns: 3, rows: 2, smallest: 3, largest: 3, leastFree: 0, mostFree: 0 },
      seeded(3),
    );
    // the first box in the middle of the bag leaves no room for the second one
    bag.boxes = [
      {
        cells: [
          { column: 0, row: 0 },
          { column: 0, row: 1 },
        ],
        width: 1,
        height: 2,
        colour: 0,
      },
      {
        cells: [
          { column: 0, row: 0 },
          { column: 1, row: 0 },
        ],
        width: 2,
        height: 1,
        colour: 1,
      },
    ];
    bag.choose(1, 0);
    bag.act();
    expect(bag.update(0.1)).toBe(true);
    expect([bag.packed.length, bag.done]).toEqual([0, false]);
    bag.choose(0, 0);
    bag.act();
    expect(bag.update(0.1)).toBe(false);
  });
});
