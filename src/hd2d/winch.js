// @ts-check
/**
 * The winch of the cable car to put back together (arcade mode, ADR 0027), in two parts. First a puzzle: gears of
 * different sizes are put on the pegs so that the motor turns the big wheel the right way. Then a game of skill: the cable
 * is tightened by small strokes, and must stay in the green long enough without snapping. Pure logic; the drawing is the
 * caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['winch']} WinchSettings */
/** @typedef {{x: number, y: number}} Peg its place on the board, in units */
/** @typedef {Peg & {radius: number}} Gear */
/** @typedef {1 | -1} Turn 1 clockwise */

/** The board, in units: the gears mesh when the distance between two pegs is the sum of their radii. */
const BOARD = { width: 38, height: 23 };
/** Radii of the gears to put on the pegs, from small to large. */
export const RADII = Object.freeze([2, 3, 4]);
const MOTOR = { x: 4, radius: 3 };
const WHEEL = { radius: 4 };
/** Whole steps from a peg to another one, for each distance at which two gears can mesh. */
const STEPS = Object.freeze(
  [4, 5, 6, 7, 8].flatMap((distance) => {
    const steps = [
      { x: distance, y: 0 },
      { x: 0, y: distance },
      { x: 0, y: -distance },
    ];
    // the only whole right-angled triangle of these sizes
    if (distance === 5) steps.push({ x: 4, y: 3 }, { x: 4, y: -3 }, { x: 3, y: 4 }, { x: 3, y: -4 });
    return steps.map((step) => ({ ...step, distance }));
  }),
);

/** @param {Peg} a @param {Peg} b */
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Whether two gears turn each other. @param {Gear} a @param {Gear} b */
const mesh = (a, b) => Math.abs(apart(a, b) - a.radius - b.radius) < 1e-6;
/** Whether two gears would be one on the other. @param {Gear} a @param {Gear} b */
const overlap = (a, b) => apart(a, b) < a.radius + b.radius - 1e-6;
/** Whether a gear stays inside the board. @param {Gear} gear */
const onBoard = ({ x, y, radius }) =>
  x - radius >= 0 && x + radius <= BOARD.width && y - radius >= 0 && y + radius <= BOARD.height;

export class Winch {
  /** @param {WinchSettings} p @param {() => number} random from 0 up to 1 */
  constructor(p, random) {
    /** the part at hand, in the names of its texts and of its drawing @type {'gears' | 'tension'} */
    this.kind = 'gears';
    this.p = p;
    this.random = random;
    this.done = false;
    /** @type {Gear} */
    this.motor = { x: MOTOR.x, y: 0, radius: MOTOR.radius };
    /** @type {Gear} */
    this.wheel = { x: 0, y: 0, radius: WHEEL.radius };
    /** how the motor turns, and how the wheel must turn @type {Turn} */
    this.motorTurn = random() < 0.5 ? 1 : -1;
    /** @type {Turn} */
    this.wanted = 1;
    /** @type {Peg[]} */
    this.pegs = [];
    /** radius of the gear on each peg, 0 without any @type {number[]} */
    this.sizes = [];
    /** gears given, by radius @type {Map<number, number>} */
    this.given = new Map();
    /** gears that solve the board, by peg @type {number[]} */
    this.solution = [];
    /** the peg chosen: its index */
    this.cursor = 0;
    /** time the wheel has turned the right way (s) */
    this.spun = 0;
    /** tension of the cable, 1 where it snaps, and the time it was held in the green (s) */
    this.tension = 0;
    this.held = 0;
    /** times the cable snapped */
    this.snaps = 0;
    /** time since the cable is being tightened (s), for the wind */
    this.time = 0;
    this.layBoard();
  }

  get size() {
    return BOARD;
  }

  /** A whole number below `count`. @param {number} count */
  draw(count) {
    return Math.floor(this.random() * count);
  }

  /** Lay the gears of an answer from the motor to the wheel, take them off, then add pegs that lead nowhere. */
  layBoard() {
    let chain = this.drawBoard();
    let trap = this.detour(chain);
    for (let k = 1; k < this.p.boards && !trap.length; k++) {
      chain = this.drawBoard();
      trap = this.detour(chain);
    }
    const gears = chain.slice(1, -1);
    [this.motor, this.wheel] = [chain[0], chain[chain.length - 1]];
    // each gear turns the next one the other way
    this.wanted = /** @type {Turn} */ (this.motorTurn * (gears.length % 2 ? 1 : -1));
    const answer = new Map(gears.map((gear) => [`${gear.x},${gear.y}`, gear.radius]));
    this.pegs = [...gears, ...trap, ...this.spares([...chain, ...trap])]
      .map(({ x, y }) => ({ x, y }))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    this.sizes = this.pegs.map(() => 0);
    this.solution = this.pegs.map(({ x, y }) => answer.get(`${x},${y}`) ?? 0);
    for (const { radius } of gears) this.give(radius);
    for (const { radius } of trap) this.give(radius);
    for (let k = 0; k < this.p.extraGears; k++) this.give(RADII[this.draw(RADII.length)]);
  }

  /** @param {number} radius */
  give(radius) {
    this.given.set(radius, (this.given.get(radius) ?? 0) + 1);
  }

  /** The gears of an answer, with the motor and the wheel at the ends. @returns {Gear[]} */
  drawBoard() {
    for (let k = 0; k < this.p.tries; k++) {
      const chain = this.drawChain();
      if (chain) return chain;
    }
    return this.straightChain();
  }

  /** Gears from the motor to the wheel, each one turned by the one before only; null when they do not fit. @returns {Gear[] | null} */
  drawChain() {
    const motor = { ...this.motor, y: 5 + this.draw(BOARD.height - 10) };
    /** @type {Gear[]} */
    const chain = [motor];
    for (let k = 0; k <= this.p.gears; k++) {
      const last = chain[chain.length - 1];
      const radius = k === this.p.gears ? WHEEL.radius : RADII[this.draw(RADII.length)];
      const gear = this.beside(last, radius);
      if (!onBoard(gear) || chain.slice(0, -1).some((one) => apart(one, gear) < one.radius + radius + 0.5))
        return null;
      chain.push(gear);
    }
    return chain[chain.length - 1].x >= BOARD.width * 0.6 ? chain : null;
  }

  /** The gears side by side, when no other way was found. @returns {Gear[]} */
  straightChain() {
    const y = Math.floor(BOARD.height / 2);
    return [
      { ...this.motor, y },
      ...[9, 13, 17].map((x) => ({ x, y, radius: RADII[0] })),
      { x: 23, y, radius: WHEEL.radius },
    ];
  }

  /**
   * A trap: two gears that can take the place of one, so that the wheel turns the wrong way; none when they never fit.
   * @param {readonly Gear[]} chain @returns {Gear[]}
   */
  detour(chain) {
    const radii = [...RADII];
    for (let k = 0; k < this.p.tries; k++) {
      const at = 1 + this.draw(chain.length - 2);
      const [before, after] = [chain[at - 1], chain[at + 1]];
      const first = this.beside(before, radii[this.draw(radii.length)]);
      const second = this.beside(first, radii[this.draw(radii.length)]);
      if (!mesh(second, after) || ![first, second].every(onBoard)) continue;
      // the other gears of the answer stay where they are
      const others = chain.filter((_, n) => n !== at);
      const clear = [first, second].every((gear) => others.every((one) => !overlap(one, gear)));
      const apartFromOld = [first, second].every((gear) => apart(chain[at], gear) >= 2 * RADII[0]);
      if (clear && apartFromOld) return [first, second];
    }
    return [];
  }

  /** A gear drawn somewhere around another one, which turns it. @param {Gear} from @param {number} radius @returns {Gear} */
  beside(from, radius) {
    const steps = STEPS.filter(({ distance }) => distance === from.radius + radius);
    const { x, y } = steps[this.draw(steps.length)];
    const way = this.random() < 0.3 ? -1 : 1;
    return { x: from.x + way * x, y: from.y + y, radius };
  }

  /** Pegs beside the way of the gears, at a distance where some gears mesh. @param {readonly Gear[]} chain @returns {Gear[]} */
  spares(chain) {
    const [motor, wheel] = [this.motor, this.wheel];
    /** @type {Gear[]} */
    const spares = [];
    for (let k = 0; k < this.p.tries && spares.length < this.p.sparePegs; k++) {
      const all = [...chain, ...spares];
      const peg = this.beside(all[this.draw(all.length)], RADII[this.draw(RADII.length)]);
      const free =
        [motor, wheel].every((one) => apart(one, peg) >= one.radius + RADII[0]) &&
        all.every((one) => apart(one, peg) >= 2 * RADII[0]);
      if (onBoard(peg) && free) spares.push(peg);
    }
    return spares;
  }

  /** The gear on a peg, null without any. @param {number} k @returns {Gear | null} */
  gearAt(k) {
    return this.sizes[k] ? { ...this.pegs[k], radius: this.sizes[k] } : null;
  }

  /** Gears of a size not on a peg yet. @param {number} radius */
  left(radius) {
    return (this.given.get(radius) ?? 0) - this.sizes.filter((size) => size === radius).length;
  }

  /**
   * How each gear turns, by peg, 0 when nothing turns it; then the wheel. `jammed` when two gears turned the same way
   * mesh: nothing turns at all.
   * @returns {{turns: number[], wheel: number, jammed: boolean}}
   */
  turning() {
    const gears = [this.motor, this.wheel, ...this.pegs.map((_, k) => this.gearAt(k))];
    const turns = gears.map(() => 0);
    turns[0] = this.motorTurn;
    let jammed = false;
    const queue = [0];
    for (const at of queue)
      gears.forEach((gear, k) => {
        const from = gears[at];
        if (!gear || !from || k === at || !mesh(from, gear)) return;
        if (!turns[k]) {
          turns[k] = -turns[at];
          queue.push(k);
        } else if (turns[k] === turns[at]) jammed = true;
      });
    return { turns: turns.slice(2), wheel: turns[1], jammed };
  }

  /** Whether the wheel turns as it must. */
  get right() {
    const { wheel, jammed } = this.turning();
    return !jammed && wheel === this.wanted;
  }

  /** Choose a peg; while the cable is tightened there is nothing to choose. @param {number} k */
  choose(k) {
    if (this.kind === 'gears' && this.pegs[k]) this.cursor = k;
  }

  /**
   * Left and right go through all the pegs, in their order; up and down go to the nearest one that way.
   * @param {number} columns @param {number} rows
   */
  move(columns, rows) {
    if (columns) return this.choose(this.cursor + columns);
    const from = this.pegs[this.cursor];
    let least = Infinity;
    let best = this.cursor;
    this.pegs.forEach((peg, k) => {
      const along = (peg.y - from.y) * rows;
      const cost = along + 2 * Math.abs(peg.x - from.x);
      if (along <= 0 || cost >= least) return;
      least = cost;
      best = k;
    });
    this.choose(best);
  }

  /** The button: another gear on the peg chosen, or a stroke of the winch. @returns {import('./mission.js').Act} */
  act() {
    return this.kind === 'gears' ? this.changeGear() : this.stroke();
  }

  /** The next size that is left and fits on the peg, then none. @returns {import('./mission.js').Act} */
  changeGear() {
    if (this.spun > 0) return 'nothing';
    const { cursor, sizes } = this;
    const before = sizes[cursor];
    sizes[cursor] = 0;
    const others = [this.motor, this.wheel, ...this.pegs.map((_, k) => this.gearAt(k))];
    const next = RADII.find((radius) => {
      const gear = { ...this.pegs[cursor], radius };
      return radius > before && this.left(radius) > 0 && others.every((one) => !one || !overlap(one, gear));
    });
    sizes[cursor] = next ?? 0;
    return next || before ? 'done' : 'nothing';
  }

  /** The cable is pulled a little more, and snaps when it is too tight. @returns {import('./mission.js').Act} */
  stroke() {
    this.tension += this.p.stroke;
    if (this.tension < 1) return 'done';
    this.snap();
    return 'miss';
  }

  /** The cable snaps: it must be tightened from the start. */
  snap() {
    this.snaps++;
    this.tension = this.held = 0;
  }

  /** Whether the tension is right. */
  get green() {
    return this.tension >= this.p.greenFrom && this.tension <= this.p.greenTo;
  }

  /** The wheel turns for a moment, then the cable slackens by itself; true when the wind has just snapped it. @param {number} dt s */
  update(dt) {
    if (this.kind === 'gears') {
      if (!this.right) return false;
      this.spun += dt;
      if (this.spun >= this.p.spinTime) this.kind = 'tension';
      return false;
    }
    const { slack, wind, windTime, holdTime } = this.p;
    this.time += dt;
    const gust = wind * Math.sin((2 * Math.PI * this.time) / windTime);
    this.tension = Math.max(0, this.tension + (gust - slack) * dt);
    if (this.tension >= 1) {
      this.snap();
      return true;
    }
    if (this.green) this.held += dt;
    this.done = this.held >= holdTime;
    return false;
  }
}
