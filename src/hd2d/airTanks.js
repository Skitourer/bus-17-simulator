// @ts-check
/**
 * The air tanks of a bus to fill (arcade mode, ADR 0027): a puzzle of skill. The compressor fills a first tank, which
 * feeds a second one, which feeds a third one; the plan changes at each game. Every valve open, the pressure rises
 * everywhere, and the player shuts each valve when its tank is in the green: the farthest first, or it gets no more air.
 * Pure logic; the drawing is the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['tanks']} TankSettings */
/** @typedef {{level: number, open: boolean, feeder: number, green: {from: number, to: number}}} Tank pressure (bar), whether the valve at its inlet is open, the tank that feeds it (-1 for the compressor), and its right pressure */

/** Steps of at most `step` s in a time. */
const stepsIn = (/** @type {number} */ dt, /** @type {number} */ step) => Math.max(1, Math.ceil(dt / step));

export class AirTanks {
  /** @param {TankSettings} p @param {() => number} random from 0 up to 1 */
  constructor(p, random) {
    /** @type {'tanks'} */
    this.kind = 'tanks';
    this.p = p;
    /** tanks from the nearest to the compressor to the farthest */
    this.chain = shuffled(p.count, random);
    /** @type {Tank[]} from left to right */
    this.tanks = Array.from({ length: p.count }, (_, k) => {
      const rank = this.chain.indexOf(k);
      // a tank is filled from one where the pressure is higher
      const middle = p.lowest + (p.count - 1 - rank) * p.apart + (random() - 0.5) * p.spread;
      const green = { from: middle - p.green / 2, to: middle + p.green / 2 };
      return { level: 0, open: false, feeder: rank ? this.chain[rank - 1] : -1, green };
    });
    this.cursor = { column: 0, row: 0 };
    /** safety valves blown */
    this.blown = 0;
  }

  /** Whether the pressure of a tank is right. @param {Tank} tank */
  right({ level, green }) {
    return level >= green.from && level <= green.to;
  }

  get done() {
    return this.tanks.every((tank) => !tank.open && this.right(tank));
  }

  /** @param {number} column */
  choose(column) {
    this.cursor.column = Math.max(0, Math.min(this.tanks.length - 1, column));
  }

  /** @param {number} columns */
  move(columns) {
    this.choose(this.cursor.column + columns);
  }

  /** The button: the valve chosen opens or shuts. @returns {import('./mission.js').Act} */
  act() {
    const tank = this.tanks[this.cursor.column];
    tank.open = !tank.open;
    return 'done';
  }

  /** The air flows; true when a safety valve has just blown. @param {number} dt s */
  update(dt) {
    const steps = stepsIn(dt, this.p.step);
    let blown = false;
    for (let k = 0; k < steps; k++) blown = this.flow(dt / steps) || blown;
    return blown;
  }

  /** @param {number} dt s */
  flow(dt) {
    const { fill, flow, leak, most } = this.p;
    for (const tank of this.tanks) {
      if (!tank.open) continue;
      const feeder = this.tanks[tank.feeder];
      const air = (feeder ? flow * (feeder.level - tank.level) : fill) * dt;
      tank.level += air;
      if (feeder) feeder.level -= air;
    }
    let blown = false;
    for (const tank of this.tanks) {
      tank.level = Math.max(0, tank.level - leak * dt);
      if (tank.level < most) continue;
      tank.level /= 2;
      this.blown++;
      blown = true;
    }
    return blown;
  }
}

/** The numbers from 0 to `length` - 1 in any order. @param {number} length @param {() => number} random */
function shuffled(length, random) {
  const order = Array.from({ length }, (_, k) => k);
  for (let k = length - 1; k > 0; k--) {
    const other = Math.floor(random() * (k + 1));
    [order[k], order[other]] = [order[other], order[k]];
  }
  return order;
}
