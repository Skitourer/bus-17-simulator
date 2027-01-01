// @ts-check
/**
 * The passengers of a tram among whom a child must be found (arcade mode, ADR 0027): three clues, on the seat, the clothes
 * and the luggage, are true together for one passenger only. The tram brakes now and then, and whoever moves then falls.
 * Pure logic; the drawing and the words are the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['carriage']} CarriageSettings */
/** @typedef {'door' | 'middle' | 'end'} Zone */
/** @typedef {'red' | 'yellow' | 'blue' | 'green' | 'purple'} Top */
/** @typedef {'none' | 'backpack' | 'suitcase' | 'umbrella' | 'balloon'} Luggage */
/** @typedef {{zone: Zone, top: Top, bag: Luggage, look: number, asked: boolean}} Passenger `look`, a number their face is drawn from */
/**
 * @typedef {{kind: 'zone' | 'notZone', zone: Zone} | {kind: 'top' | 'tops', tops: Top[]}
 *   | {kind: 'bag' | 'beside', bag: Luggage}} Clue `beside`, the luggage of the passenger on the seat in front
 */

/** @type {readonly Zone[]} */
const ZONES = ['door', 'middle', 'end'];
/** @type {readonly Top[]} */
const TOPS = ['red', 'yellow', 'blue', 'green', 'purple'];
/** @type {readonly Luggage[]} */
const BAGS = ['none', 'backpack', 'suitcase', 'umbrella', 'balloon'];

/** Where a column of seats is: the doors open a quarter of the way from each end. @param {number} column @param {number} columns @returns {Zone} */
export function zoneOf(column, columns) {
  const fromEnd = Math.min(column, columns - 1 - column);
  const door = Math.floor(columns / 4);
  return fromEnd < door - 1 ? 'end' : fromEnd <= door ? 'door' : 'middle';
}

export class Carriage {
  /** @param {CarriageSettings} p @param {() => number} random from 0 up to 1 */
  constructor(p, random) {
    /** @type {'carriage'} */
    this.kind = 'carriage';
    this.p = p;
    this.random = random;
    this.cursor = { column: Math.floor(p.columns / 2), row: 0 };
    this.done = false;
    /** time before the tram brakes (s), then below 0 while it does */
    this.calm = this.drawCalm();
    /** whether the player moved while the tram braked */
    this.fallen = false;
    /** falls so far */
    this.falls = 0;
    /** @type {Passenger[][]} by column, then by row; the two rows face each other */
    this.seats = [];
    this.child = { column: 0, row: 0 };
    /** @type {Clue[]} */
    this.clues = [];
    // settings that leave no fair clues still give a child to find
    for (let k = 0; k < p.tries && !this.drawPuzzle(); k++);
  }

  /** @template T @param {readonly T[]} list @returns {T} */
  any(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  drawCalm() {
    const { shortestCalm, longestCalm } = this.p;
    return shortestCalm + this.random() * (longestCalm - shortestCalm);
  }

  /** New passengers and clues; false when the clues are not fair, to try again. */
  drawPuzzle() {
    const { columns, rows } = this.p;
    this.seats = Array.from({ length: columns }, (_, column) =>
      Array.from({ length: rows }, () => ({
        zone: zoneOf(column, columns),
        top: this.any(TOPS),
        bag: this.any(BAGS),
        look: Math.floor(this.random() * 1000),
        asked: false,
      })),
    );
    this.child = { column: Math.floor(this.random() * columns), row: Math.floor(this.random() * rows) };
    this.clues = [this.seatClue(), this.topClue(), this.bagClue()];
    // one passenger fits them all, and none of the three can be left out
    return (
      this.matching(this.clues) === 1 &&
      this.clues.every((left) => this.matching(this.clues.filter((clue) => clue !== left)) > 1)
    );
  }

  get theChild() {
    return this.seats[this.child.column][this.child.row];
  }

  /** @returns {Clue} */
  seatClue() {
    const { zone } = this.theChild;
    if (this.random() < 0.5) return { kind: 'zone', zone };
    return { kind: 'notZone', zone: this.any(ZONES.filter((one) => one !== zone)) };
  }

  /** @returns {Clue} */
  topClue() {
    const { top } = this.theChild;
    if (this.random() < 0.5) return { kind: 'top', tops: [top] };
    const other = this.any(TOPS.filter((one) => one !== top));
    return { kind: 'tops', tops: this.random() < 0.5 ? [top, other] : [other, top] };
  }

  /** @returns {Clue} */
  bagClue() {
    const facing = this.facing(this.child.column, this.child.row);
    if (this.random() < 0.5 && facing.bag !== 'none') return { kind: 'beside', bag: facing.bag };
    return { kind: 'bag', bag: this.theChild.bag };
  }

  /** The passenger on the seat in front. @param {number} column @param {number} row */
  facing(column, row) {
    return this.seats[column][(row + 1) % this.p.rows];
  }

  /** Whether a clue is true for the passenger of a seat. @param {Clue} clue @param {number} column @param {number} row */
  fits(clue, column, row) {
    const one = this.seats[column][row];
    switch (clue.kind) {
      case 'zone':
        return one.zone === clue.zone;
      case 'notZone':
        return one.zone !== clue.zone;
      case 'top':
      case 'tops':
        return clue.tops.includes(one.top);
      case 'bag':
        return one.bag === clue.bag;
      case 'beside':
        return this.facing(column, row).bag === clue.bag;
    }
  }

  /** How many passengers all those clues are true for. @param {Clue[]} clues */
  matching(clues) {
    return this.seats
      .flatMap((seats, column) => seats.map((_, row) => clues.every((clue) => this.fits(clue, column, row))))
      .filter(Boolean).length;
  }

  /** Whether the tram is about to brake: the handles swing. */
  get warned() {
    return this.calm > 0 && this.calm < this.p.warning;
  }

  get braking() {
    return this.calm <= 0;
  }

  /** @param {number} column @param {number} row */
  choose(column, row) {
    const { columns, rows } = this.p;
    this.cursor = {
      column: Math.max(0, Math.min(columns - 1, column)),
      row: Math.max(0, Math.min(rows - 1, row)),
    };
  }

  /** One seat over; moving while the tram brakes is a fall, told at the next step. @param {number} columns @param {number} rows */
  move(columns, rows) {
    if (this.braking) this.fallen = true;
    else this.choose(this.cursor.column + columns, this.cursor.row + rows);
  }

  /** The button: the passenger chosen is asked about the cuddly toy. @returns {import('./mission.js').Act} */
  act() {
    if (this.braking) {
      this.fallen = true;
      return 'nothing';
    }
    const { column, row } = this.cursor;
    const one = this.seats[column][row];
    if (one.asked) return 'nothing';
    one.asked = true;
    this.done = column === this.child.column && row === this.child.row;
    return this.done ? 'done' : 'miss';
  }

  /** Time passes; true when the player has just fallen. @param {number} dt s */
  update(dt) {
    this.calm -= dt;
    if (this.fallen) {
      // one fall a braking
      this.fallen = false;
      this.falls++;
      this.calm = this.drawCalm();
      return true;
    }
    if (this.calm < -this.p.brakeTime) this.calm = this.drawCalm();
    return false;
  }
}
