// @ts-check
/**
 * The electric circuit of a tram to mend (arcade mode, ADR 0027): a puzzle against the clock. The pieces of wire of a
 * board are turned to lead the current from the pantograph, on the left, to the motor, on the right; the current comes
 * by itself after a while and runs along the wires, and a fuse blows when it meets a gap. Pure logic; the drawing is
 * the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['circuit']} CircuitSettings */
/** @typedef {import('../common/types.js').DriveInput} DriveInput */
/** Sides of a piece, clockwise from the top. @typedef {0 | 1 | 2 | 3} Side */
/**
 * @typedef {object} Piece
 * @property {boolean} bend a corner, else a straight wire
 * @property {number} turns quarter turns clockwise, from left to right for a straight wire and from top to right for a bend
 * @property {boolean} stuck rusted in place: the right way when the current must go through it
 */
/** @typedef {{column: number, row: number, from: Side, to: Side}} Step the current through a piece, from one side to another */

/** Side by side, where each side leads: columns to the right, rows down. */
const AWAY = [
  { column: 0, row: -1 },
  { column: 1, row: 0 },
  { column: 0, row: 1 },
  { column: -1, row: 0 },
];
/** Names of the sides. */
const TOP = /** @type {Side} */ (0);
const RIGHT = /** @type {Side} */ (1);
const BOTTOM = /** @type {Side} */ (2);
const LEFT = /** @type {Side} */ (3);

/** The two sides a piece joins. @param {Piece} piece @returns {[Side, Side]} */
export function endsOf({ bend, turns }) {
  const first = bend ? TOP : LEFT;
  return [/** @type {Side} */ ((first + turns) % 4), /** @type {Side} */ ((RIGHT + turns) % 4)];
}

/** Where the current that comes in by a side goes out, null when no wire starts there. @param {Piece} piece @param {Side} from */
function wayOut(piece, from) {
  const [a, b] = endsOf(piece);
  return from === a ? b : from === b ? a : null;
}

/** The piece that joins two sides. @param {Side} from @param {Side} to @returns {Piece} */
function pieceBetween(from, to) {
  const bend = (from + to) % 2 === 1;
  for (let turns = 0; ; turns++) {
    const piece = { bend, turns, stuck: false };
    if (wayOut(piece, from) === to) return piece;
  }
}

export class Circuit {
  /** @param {CircuitSettings} p @param {() => number} random from 0 up to 1 */
  constructor(p, random) {
    /** @type {'circuit'} */
    this.kind = 'circuit';
    this.p = p;
    this.random = random;
    /** rows where the current comes in and where it must go out */
    this.inRow = this.rowBut(-1);
    this.outRow = this.inRow;
    /** @type {Piece[][]} pieces by column, then by row */
    this.pieces = Array.from({ length: p.columns }, () =>
      Array.from({ length: p.rows }, () => ({
        bend: random() < p.bends,
        turns: Math.floor(random() * 4),
        stuck: random() < p.stuck,
      })),
    );
    this.layWay();
    /** the piece chosen */
    this.cursor = { column: 0, row: this.inRow };
    /** pieces the current has come to, the last one under way @type {Step[]} */
    this.lit = [];
    /** how far it is in the last one, 0 to 1 */
    this.progress = 0;
    /** time before the current comes (s) */
    this.wait = p.firstWait;
    /** fuses blown */
    this.blown = 0;
    this.done = false;
  }

  /** A row other than `row`. @param {number} row */
  rowBut(row) {
    const drawn = Math.floor(this.random() * (row < 0 ? this.p.rows : this.p.rows - 1));
    return row < 0 || drawn < row ? drawn : drawn + 1;
  }

  /**
   * Lay a way from the left to the right, up or down in every column, so that each board has an answer; then turn its
   * pieces out of place, but for the stuck ones.
   */
  layWay() {
    const { columns } = this.p;
    for (let column = 0; column < columns; column++) {
      const row = this.outRow;
      this.outRow = this.rowBut(row);
      const down = this.outRow > row;
      for (let at = row; ; at += down ? 1 : -1) {
        const from = at === row ? LEFT : down ? TOP : BOTTOM;
        const to = at === this.outRow ? RIGHT : down ? BOTTOM : TOP;
        this.pieces[column][at] = this.outOfPlace(pieceBetween(from, to));
        if (at === this.outRow) break;
      }
    }
  }

  /** A piece of the way, stuck as it is or turned the wrong way. @param {Piece} right @returns {Piece} */
  outOfPlace(right) {
    if (this.random() < this.p.stuck) return { ...right, stuck: true };
    // half a turn leaves a straight wire as it is
    const wrong = right.bend ? 1 + Math.floor(this.random() * 3) : 1;
    return { ...right, turns: (right.turns + wrong) % 4 };
  }

  /** The way the current would take now, and whether it gets to the motor. @returns {{steps: Step[], whole: boolean}} */
  trace() {
    /** @type {Step[]} */
    const steps = [];
    let column = 0,
      row = this.inRow,
      from = LEFT;
    // a wire that comes in cannot loop: each piece has two ends
    for (;;) {
      const piece = this.pieces[column]?.[row];
      const to = piece ? wayOut(piece, from) : null;
      if (to === null) return { steps, whole: column === this.p.columns && row === this.outRow };
      steps.push({ column, row, from, to });
      column += AWAY[to].column;
      row += AWAY[to].row;
      from = /** @type {Side} */ ((to + 2) % 4);
    }
  }

  /** Whether the current has come to a piece: it cannot be turned any more. @param {number} column @param {number} row */
  live(column, row) {
    return this.lit.some((step) => step.column === column && step.row === row);
  }

  /** Choose a piece. @param {number} column @param {number} row */
  choose(column, row) {
    this.cursor = {
      column: Math.max(0, Math.min(this.p.columns - 1, column)),
      row: Math.max(0, Math.min(this.p.rows - 1, row)),
    };
  }

  /** Choose the next piece over. @param {number} columns @param {number} rows */
  move(columns, rows) {
    this.choose(this.cursor.column + columns, this.cursor.row + rows);
  }

  /** The button: the piece chosen makes a quarter turn. Nothing, at no cost, when it is stuck or live. @returns {import('./mission.js').Act} */
  act() {
    const { column, row } = this.cursor;
    const piece = this.pieces[column][row];
    if (this.done || piece.stuck || this.live(column, row)) return 'nothing';
    piece.turns = (piece.turns + 1) % 4;
    return 'done';
  }

  /** The current runs on; true when it has just blown a fuse. @param {number} dt s */
  update(dt) {
    if (this.done) return false;
    const { steps, whole } = this.trace();
    // nothing left to do: the current need not be waited for
    const speed = whole ? this.p.wholeSpeed : 1;
    this.wait -= dt * speed;
    if (this.wait > 0) return false;
    this.progress += this.lit.length ? (dt * speed) / this.p.pieceTime : 1;
    while (this.progress >= 1) {
      if (this.lit.length === steps.length) {
        this.done = whole;
        this.progress = 1;
        return !whole && this.blow();
      }
      this.lit.push(steps[this.lit.length]);
      this.progress -= 1;
    }
    return false;
  }

  /** The fuse blows: the current starts again from the pantograph, and the pieces stay as they are. */
  blow() {
    this.blown++;
    this.lit = [];
    this.progress = 0;
    this.wait = this.p.nextWait;
    return true;
  }
}

/** The direction keys, the stick or the cross of a gamepad as steps from piece to piece, repeated while held. */
export class CursorKeys {
  /** @param {CircuitSettings} p */
  constructor(p) {
    this.p = p;
    this.held = '';
    /** time before the next step (s) */
    this.wait = 0;
  }

  /** The step of this frame, null for none. @param {DriveInput} input @param {number} dt s */
  step({ up, down, left, right }, dt) {
    const across = Number(right) - Number(left),
      along = Number(down) - Number(up);
    const sideways = Math.abs(across) > Math.abs(along);
    const column = sideways && Math.abs(across) > this.p.push ? Math.sign(across) : 0;
    const row = !sideways && Math.abs(along) > this.p.push ? Math.sign(along) : 0;
    const held = column || row ? `${column},${row}` : '';
    this.wait -= dt;
    if (held === this.held && (!held || this.wait > 0)) return null;
    this.wait = held === this.held ? this.p.repeatEvery : this.p.repeatAfter;
    this.held = held;
    return held ? { column, row } : null;
  }
}
