// @ts-check
/**
 * The insulated bag of a delivery to pack (arcade mode, ADR 0027): a puzzle against a belt. Boxes of several shapes come
 * one after the other from the counter, and each must find its place in the bag before it falls off the belt; the whole
 * lot has a way to fit. Pure logic; the drawing is the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['bag']} BagSettings */
/** @typedef {{column: number, row: number}} Cell */
/** @typedef {{cells: Cell[], width: number, height: number, colour: number}} Box cells from its upper left corner, and the number of its colour */

/** The four neighbours of a cell. */
const AROUND = [
  { column: 1, row: 0 },
  { column: -1, row: 0 },
  { column: 0, row: 1 },
  { column: 0, row: -1 },
];

export class Bag {
  /** @param {BagSettings} p @param {() => number} random from 0 up to 1 */
  constructor(p, random) {
    /** @type {'bag'} */
    this.kind = 'bag';
    this.p = p;
    /** @type {Box[]} every box, in the order of the belt */
    this.boxes = cutUp(p, random);
    /** boxes in the bag @type {{box: Box, at: Cell}[]} */
    this.packed = [];
    /** where the box of the belt would go: its upper left corner */
    this.cursor = { column: 0, row: 0 };
    /** time before it falls (s) */
    this.left = p.firstTime;
  }

  /** The box that waits on the belt, null once they are all in. */
  get box() {
    return this.boxes[this.packed.length] ?? null;
  }

  get done() {
    return !this.box;
  }

  /** The number of the box in a cell of the bag, -1 when it is free. @param {number} column @param {number} row */
  boxAt(column, row) {
    return this.packed.findIndex(({ box, at }) =>
      box.cells.some((cell) => at.column + cell.column === column && at.row + cell.row === row),
    );
  }

  /** Whether a box fits with its corner in a cell. @param {Box} box @param {Cell} at */
  fits(box, at) {
    const { columns, rows } = this.p;
    return box.cells.every((cell) => {
      const column = at.column + cell.column,
        row = at.row + cell.row;
      return column >= 0 && column < columns && row >= 0 && row < rows && this.boxAt(column, row) < 0;
    });
  }

  /** Whether a box still has a place somewhere. @param {Box} box */
  hasPlace(box) {
    const { columns, rows } = this.p;
    for (let column = 0; column < columns; column++)
      for (let row = 0; row < rows; row++) if (this.fits(box, { column, row })) return true;
    return false;
  }

  /** The box goes over a cell, kept inside the bag. @param {number} column @param {number} row */
  choose(column, row) {
    const { box } = this;
    if (!box) return;
    this.cursor = {
      column: Math.max(0, Math.min(this.p.columns - box.width, column)),
      row: Math.max(0, Math.min(this.p.rows - box.height, row)),
    };
  }

  /** @param {number} columns @param {number} rows */
  move(columns, rows) {
    this.choose(this.cursor.column + columns, this.cursor.row + rows);
  }

  /**
   * A cell is tapped: the box comes over it, its middle under the finger; true when it was there already, to put it down.
   * @param {number} column @param {number} row
   */
  pick(column, row) {
    const { box, cursor } = this;
    if (!box) return false;
    const inside = box.cells.some(
      (cell) => cursor.column + cell.column === column && cursor.row + cell.row === row,
    );
    if (inside) return true;
    this.choose(column - Math.floor((box.width - 1) / 2), row - Math.floor((box.height - 1) / 2));
    return false;
  }

  /** The button: the box goes into the bag, when it fits. @returns {import('./mission.js').Act} */
  act() {
    const { box } = this;
    if (!box || !this.fits(box, this.cursor)) return 'nothing';
    this.packed.push({ box, at: this.cursor });
    this.left = this.p.boxTime;
    this.choose(this.cursor.column, this.cursor.row);
    return 'done';
  }

  /** The belt moves on; true when a box fell, or has no place left: the bag is then emptied. @param {number} dt s */
  update(dt) {
    const { box } = this;
    if (!box) return false;
    if (!this.hasPlace(box)) {
      this.packed = [];
      this.left = this.p.firstTime;
      this.choose(0, 0);
      return true;
    }
    this.left -= dt;
    if (this.left > 0) return false;
    // it is picked up again: the same box comes back
    this.left = this.p.boxTime;
    return true;
  }
}

/**
 * The bag cut up into boxes, but for a few cells left free: the first way with as many free cells as wanted, or the
 * closest one when none is found, as with settings that contradict each other.
 * @param {BagSettings} p @param {() => number} random @returns {Box[]}
 */
function cutUp(p, random) {
  let best = { boxes: /** @type {Box[]} */ ([]), gap: Infinity };
  for (let k = 0; k < p.tries && best.gap > 0; k++) {
    const { boxes, lost } = cutOnce(p, random);
    const gap = Math.max(0, p.leastFree - lost, lost - p.mostFree);
    if (boxes.length && gap < best.gap) best = { boxes, gap };
  }
  // no box of the size wanted fits in the bag: a small one is still to pack
  return best.boxes.length ? shuffled(best.boxes, random) : [boxOf([{ column: 0, row: 0 }], 0)];
}

/** One way to cut up the bag, and the cells it leaves free. @param {BagSettings} p @param {() => number} random */
function cutOnce(p, random) {
  const free = new Set(Array.from({ length: p.columns * p.rows }, (_, k) => k));
  /** @type {Box[]} */
  const boxes = [];
  let lost = 0;
  while (free.size) {
    const cells = grow(free, p, random);
    if (cells.length < p.smallest) lost += cells.length;
    else boxes.push(boxOf(cells, boxes.length));
  }
  return { boxes, lost };
}

/** @param {Box[]} boxes @param {() => number} random */
function shuffled(boxes, random) {
  const order = [...boxes];
  for (let k = order.length - 1; k > 0; k--) {
    const other = Math.floor(random() * (k + 1));
    [order[k], order[other]] = [order[other], order[k]];
  }
  return order;
}

/** A group of neighbour cells taken from the free ones, from the first of them. @param {Set<number>} free @param {BagSettings} p @param {() => number} random @returns {Cell[]} */
function grow(free, p, random) {
  const [first] = free;
  const cellOf = (/** @type {number} */ k) => ({ column: k % p.columns, row: Math.floor(k / p.columns) });
  const cells = [cellOf(first)];
  free.delete(first);
  const size = p.smallest + Math.floor(random() * (p.largest - p.smallest + 1));
  while (cells.length < size) {
    const beside = cells
      .flatMap((cell) =>
        AROUND.map((step) => ({ column: cell.column + step.column, row: cell.row + step.row })),
      )
      .filter(({ column, row }) => column >= 0 && column < p.columns && free.has(row * p.columns + column));
    if (!beside.length) break;
    const next = beside[Math.floor(random() * beside.length)];
    free.delete(next.row * p.columns + next.column);
    cells.push(next);
  }
  return cells;
}

/** @param {Cell[]} cells in the bag @param {number} colour @returns {Box} */
function boxOf(cells, colour) {
  const left = Math.min(...cells.map((cell) => cell.column)),
    top = Math.min(...cells.map((cell) => cell.row));
  const own = cells.map(({ column, row }) => ({ column: column - left, row: row - top }));
  return {
    cells: own,
    width: Math.max(...own.map((cell) => cell.column)) + 1,
    height: Math.max(...own.map((cell) => cell.row)) + 1,
    colour,
  };
}
