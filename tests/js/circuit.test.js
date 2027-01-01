// @ts-check
import { describe, expect, it } from 'vitest';
import { Circuit, CursorKeys, endsOf } from '../../src/hd2d/circuit.js';
import { SETTINGS as S } from './fixtures.js';

const P = {
  ...S.arcade.circuit,
  columns: 4,
  rows: 3,
  stuck: 0,
  firstWait: 2,
  nextWait: 1,
  pieceTime: 1,
  wholeSpeed: 10,
};

/** Numbers that look drawn at random, always the same. @param {number} seed */
function drawn(seed) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** Turn the pieces until the way is whole: in the order of the current, each to the side that leads on. @param {Circuit} circuit */
function solve(circuit) {
  /** @param {number} column @param {number} row @param {number} from @param {Set<string>} seen @returns {boolean} */
  const from = (column, row, from, seen) => {
    if (column === circuit.p.columns) return row === circuit.outRow;
    const piece = circuit.pieces[column]?.[row];
    const key = `${column},${row}`;
    if (!piece || seen.has(key)) return false;
    seen.add(key);
    for (let turn = 0; turn < 4; turn++) {
      const [a, b] = endsOf(piece);
      const to = a === from ? b : b === from ? a : null;
      const next = [
        [column, row - 1],
        [column + 1, row],
        [column, row + 1],
        [column - 1, row],
      ][to ?? 0];
      if (to !== null && walk(next[0], next[1], (to + 2) % 4, seen)) return true;
      circuit.choose(column, row);
      if (circuit.act() !== 'done') break;
    }
    seen.delete(key);
    return false;
  };
  const walk = from;
  return walk(0, circuit.inRow, 3, new Set());
}

/** @param {Circuit} circuit @param {number} seconds @returns {number} fuses blown meanwhile */
function run(circuit, seconds) {
  let blown = 0;
  for (let k = 0; k < seconds * 10; k++) blown += Number(circuit.update(0.1));
  return blown;
}

describe('Circuit', () => {
  it('always has an answer, and never starts with it', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const circuit = new Circuit({ ...S.arcade.circuit }, drawn(seed * 7919));
      expect(circuit.trace().whole, `seed ${seed}`).toBe(false);
      expect(solve(circuit), `seed ${seed}`).toBe(true);
      expect(circuit.trace().whole, `seed ${seed}`).toBe(true);
    }
  });

  it('waits, then blows the fuse at a gap and starts again with the pieces as they are', () => {
    const circuit = new Circuit(P, drawn(5));
    const turns = JSON.stringify(circuit.pieces);
    const gap = circuit.trace().steps.length;
    expect(run(circuit, 1.9)).toBe(0);
    expect(circuit.lit).toEqual([]);
    expect(run(circuit, gap + 0.3)).toBe(1);
    expect([circuit.blown, circuit.lit.length, circuit.done]).toEqual([1, 0, false]);
    expect(circuit.wait).toBeGreaterThan(0.5);
    expect(JSON.stringify(circuit.pieces)).toBe(turns);
  });

  it('runs fast to the motor once the way is whole, then stops', () => {
    const circuit = new Circuit(P, drawn(5));
    expect(solve(circuit)).toBe(true);
    expect(run(circuit, 2)).toBe(0);
    expect(circuit.done).toBe(true);
    expect([circuit.update(1), circuit.act()]).toEqual([false, 'nothing']);
  });

  it('turns neither a rusted piece nor one under current', () => {
    const rusted = new Circuit({ ...P, stuck: 1 }, drawn(3));
    expect(rusted.act()).toBe('nothing');
    expect(rusted.trace().whole).toBe(true);
    const circuit = new Circuit({ ...P, pieceTime: 100 }, drawn(5));
    solve(circuit);
    circuit.p = { ...circuit.p, wholeSpeed: 1 };
    run(circuit, 2.3);
    circuit.choose(0, circuit.inRow);
    expect(circuit.live(0, circuit.inRow)).toBe(true);
    expect(circuit.act()).toBe('nothing');
  });

  it('keeps the piece chosen on the board', () => {
    const circuit = new Circuit(P, drawn(1));
    circuit.choose(-1, 9);
    expect(circuit.cursor).toEqual({ column: 0, row: 2 });
  });
});

describe('CursorKeys', () => {
  const still = { up: 0, down: 0, left: 0, right: 0 };

  it('makes one step at once, then repeats while held', () => {
    const keys = new CursorKeys({ ...P, repeatAfter: 0.3, repeatEvery: 0.1 });
    const held = { ...still, right: 1 };
    const steps = [0.1, 0.1, 0.1, 0.15, 0.05, 0.06].map((dt) => keys.step(held, dt));
    const right = { column: 1, row: 0 };
    expect(steps).toEqual([right, null, null, right, null, right]);
  });

  it('follows the strongest direction, beyond a small push', () => {
    const keys = new CursorKeys(P);
    expect(keys.step({ ...still, up: 0.9, left: 0.6 }, 0.1)).toEqual({ column: 0, row: -1 });
    expect(keys.step({ ...still, left: 0.2 }, 0.1)).toBeNull();
    expect(keys.step({ ...still, left: 0.8, down: 0.1 }, 0.1)).toEqual({ column: -1, row: 0 });
  });
});
