// @ts-check
/**
 * Streets to close around a van (arcade mode, ADR 0027): on the map of a district, the van drives to the nearest way out,
 * and a few barriers must shut it in while it moves. Pure logic; the drawing is the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['roadblocks']} RoadblockSettings */
/** @typedef {number} Cell its column plus its row times the columns */

export class Roadblocks {
  /** @param {RoadblockSettings} p @param {() => number} random from 0 up to 1 */
  constructor(p, random) {
    /** @type {'roadblocks'} */
    this.kind = 'roadblocks';
    this.p = p;
    this.random = random;
    this.done = false;
    /** vans gone out of the district */
    this.escapes = 0;
    /** @type {Set<Cell>} */
    this.streets = new Set();
    /** @type {Set<Cell>} streets that leave the district */
    this.exits = new Set();
    /** @type {Set<Cell>} */
    this.barriers = new Set();
    /** where the van comes from and goes to, and how far it is between them, from 0 to 1 */
    this.from = this.to = 0;
    this.share = 0;
    /** barriers that can be put up */
    this.allowed = p.barriers;
    this.cursor = { column: 0, row: 0 };
    /** time before the van drives off (s) */
    this.wait = p.firstTime;
    this.newDistrict();
  }

  /** @param {number} column @param {number} row @returns {Cell} */
  cell(column, row) {
    return column + row * this.p.columns;
  }

  /** Another district, where the barriers can stop the van in time. */
  newDistrict() {
    const { columns, rows, tries, searches } = this.p;
    this.barriers.clear();
    this.from = this.to = this.cell(0, 2 * Math.floor(rows / 4));
    this.share = 0;
    this.wait = this.p.firstTime;
    this.cursor = { column: 2 * Math.floor(columns / 4), row: 2 * Math.floor(rows / 4) };
    // impossible settings must not hold the game up
    const budget = { left: searches };
    for (let k = 0; k < tries && budget.left > 0; k++) {
      this.drawStreets();
      this.allowed = this.p.barriers;
      if (this.exits.size > this.allowed && this.fair(budget)) return;
    }
    // settings that leave no way to stop it: one barrier for each way out
    this.allowed = Math.max(1, this.exits.size);
  }

  /** Crossings at every other cell, a street between most of them, and some of those at the edge lead out. */
  drawStreets() {
    const { columns, rows, closed, exits } = this.p;
    this.streets.clear();
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const crossing = column % 2 === 0 && row % 2 === 0;
        const street = column % 2 === 0 || row % 2 === 0;
        if (crossing || (street && this.random() >= closed)) this.streets.add(this.cell(column, row));
      }
    const edge = [...this.streets].filter((cell) => {
      const column = cell % columns,
        row = Math.floor(cell / columns);
      const outside = column === columns - 1 || ((row === 0 || row === rows - 1) && column >= columns / 2);
      return outside && column % 2 === 0 && row % 2 === 0;
    });
    this.exits = new Set();
    while (this.exits.size < exits && edge.length)
      this.exits.add(edge.splice(Math.floor(this.random() * edge.length), 1)[0]);
  }

  /** The streets beside a cell. @param {Cell} cell @returns {Cell[]} */
  beside(cell) {
    const { columns } = this.p;
    const column = cell % columns;
    const around = [cell - columns, cell + columns];
    if (column > 0) around.push(cell - 1);
    if (column < columns - 1) around.push(cell + 1);
    return around.filter((one) => this.streets.has(one));
  }

  /**
   * Steps from a cell to every street it leads to, around the barriers.
   * @param {Cell} start @param {ReadonlySet<Cell>} barriers
   */
  steps(start, barriers) {
    const steps = new Map([[start, 0]]);
    for (const [cell, step] of steps)
      for (const next of this.beside(cell))
        if (!steps.has(next) && !barriers.has(next)) steps.set(next, step + 1);
    return steps;
  }

  /** Whether those barriers shut the van in. @param {ReadonlySet<Cell>} barriers @param {Cell} [from] */
  shutIn(barriers, from = this.to) {
    const reached = this.steps(from, barriers);
    return ![...this.exits].some((exit) => reached.has(exit));
  }

  /** The cells of the shortest way from the van to an exit, null when it is shut in. @param {ReadonlySet<Cell>} barriers @returns {Cell[] | null} */
  wayOut(barriers) {
    /** @type {Map<Cell, Cell>} */
    const before = new Map([[this.from, this.from]]);
    for (const cell of before.keys()) {
      if (this.exits.has(cell)) {
        const way = [cell];
        while (way[way.length - 1] !== this.from) way.push(before.get(way[way.length - 1]) ?? this.from);
        return way;
      }
      for (const next of this.beside(cell))
        if (!before.has(next) && !barriers.has(next)) before.set(next, cell);
    }
    return null;
  }

  /** Whether the van can be stopped, but not by a single barrier. @param {{left: number}} [budget] as for `answer` */
  fair(budget) {
    const one = [...this.streets].some((cell) => this.shutIn(new Set([cell]), this.from));
    return !one && this.answer(budget) !== null;
  }

  /**
   * Barriers that stop the van, all far enough for the player to have time to put them up; null without any, or when
   * the sets left to try run out.
   * @param {{left: number}} [budget] shared by several searches
   */
  answer(budget = { left: this.p.searches }) {
    const steps = this.steps(this.from, new Set());
    /** @type {(chosen: Cell[]) => Cell[] | null} */
    const search = (chosen) => {
      if (budget.left-- <= 0) return null;
      const way = this.wayOut(new Set(chosen));
      if (!way) return chosen;
      if (chosen.length === this.p.barriers) return null;
      // whatever stops the van closes this way too: nowhere else is worth a try
      for (const cell of way) {
        if ((steps.get(cell) ?? 0) < this.p.lead) continue;
        const found = search([...chosen, cell]);
        if (found) return found;
      }
      return null;
    };
    return search([]);
  }

  /** @param {number} column @param {number} row */
  choose(column, row) {
    if (this.streets.has(this.cell(column, row))) this.cursor = { column, row };
  }

  /** On to the next street that way, over the houses. @param {number} columns @param {number} rows */
  move(columns, rows) {
    let { column, row } = this.cursor;
    do {
      column += columns;
      row += rows;
      if (column < 0 || column >= this.p.columns || row < 0 || row >= this.p.rows) return;
    } while (!this.streets.has(this.cell(column, row)));
    this.cursor = { column, row };
  }

  /** The button: a barrier is put up in the street chosen, or taken back. @returns {import('./mission.js').Act} */
  act() {
    const { barriers } = this;
    const cell = this.cell(this.cursor.column, this.cursor.row);
    if (barriers.delete(cell)) return 'done';
    if (barriers.size >= this.allowed || cell === this.from || cell === this.to) return 'nothing';
    barriers.add(cell);
    this.done = this.shutIn(barriers);
    return 'done';
  }

  /** The van drives on; true when it has just left the district: the player starts again in another one. @param {number} dt s */
  update(dt) {
    if (this.wait > 0) {
      this.wait -= dt;
      return false;
    }
    this.share += dt / this.p.stepTime;
    if (this.share < 1) return false;
    this.share = 0;
    this.from = this.to;
    if (this.exits.has(this.from)) {
      this.escapes++;
      this.newDistrict();
      return true;
    }
    this.to = this.nextCell();
    return false;
  }

  /** The next street on the shortest way to an exit still open. @returns {Cell} */
  nextCell() {
    const open = [...this.exits].filter((exit) => !this.barriers.has(exit));
    const ways = open.map((exit) => ({ exit, steps: this.steps(exit, this.barriers) }));
    let best = this.from,
      least = Infinity;
    for (const cell of this.beside(this.from)) {
      if (this.barriers.has(cell)) continue;
      const left = Math.min(...ways.map(({ steps }) => steps.get(cell) ?? Infinity));
      if (left < least) [best, least] = [cell, left];
    }
    return best;
  }
}
