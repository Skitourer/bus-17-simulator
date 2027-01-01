// @ts-check
/**
 * The end of a service driven by the player of the arcade mode (ADR 0027): the bus calls at the stops left, where the
 * passengers get off; one forgotten makes them grumble. Pure logic; the places come from the caller.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['round']} RoundSettings */
/** @typedef {{s: number, aside: number, v: number}} BusPlace front door of the bus along the route and beside it (m), and its speed (m/s) */

export class BusRound {
  /** @param {RoundSettings} p @param {{name: string, s: number}[]} stops those left, along the route */
  constructor(p, stops) {
    this.p = p;
    this.stops = stops;
    /** stops done */
    this.at = 0;
    /** time before the doors shut (s), 0 when they are shut */
    this.doors = 0;
    this.aboard = p.passengers;
    /** stops driven past */
    this.missed = 0;
  }

  /** The stop to call at now, null after the last one. */
  get next() {
    return this.stops[this.at] ?? null;
  }

  get open() {
    return this.doors > 0;
  }

  get last() {
    return this.at === this.stops.length - 1;
  }

  /** Whether the bus stands at its stop. @param {BusPlace} place */
  atStop({ s, aside, v }) {
    const { stopReach, asideReach, standSpeed } = this.p;
    const { next } = this;
    return Boolean(
      next &&
      Math.abs(s - next.s) <= stopReach &&
      Math.abs(aside) <= asideReach &&
      Math.abs(v) * 3.6 <= standSpeed,
    );
  }

  /** The doors open and the passengers get off: false away from the stop. @param {BusPlace} place */
  openDoors(place) {
    if (this.open || !this.atStop(place)) return false;
    this.doors = this.p.doorTime;
    this.aboard -= this.leaving;
    return true;
  }

  /** How many passengers get off at the next stop: as many at each, and the rest at the terminus. */
  get leaving() {
    return this.last ? this.aboard : Math.round(this.aboard / (this.stops.length - this.at));
  }

  /**
   * One step: 'served' once the doors shut again, 'missed' when the bus has left a stop behind; never the terminus.
   * @param {number} dt s @param {BusPlace} place @returns {'served' | 'missed' | null}
   */
  update(dt, { s }) {
    if (!this.next) return null;
    if (this.open) {
      this.doors = Math.max(0, this.doors - dt);
      if (this.open) return null;
      this.at++;
      return 'served';
    }
    if (this.last || s < this.next.s + this.p.missReach) return null;
    this.at++;
    this.missed++;
    return 'missed';
  }
}

/**
 * The way along a route up to a stop, as `RouteFinder.wayAhead` gives it: points every `step` m counted from the stop.
 * @param {{pos: (s: number) => {x: number, y: number}}} track @param {number} s place of the bus (m) @param {number} end the stop (m)
 * @param {{step: number, ahead: number}} p @returns {import('./routeFinder.js').WayAhead}
 */
export function wayAlong(track, s, end, { step, ahead }) {
  /** @type {import('./routeFinder.js').WayAhead} */
  const way = { x: [], y: [], left: [] };
  const left = end - s;
  for (let next = Math.floor(left / step) * step; next >= 0 && left - next <= ahead; next -= step) {
    const { x, y } = track.pos(end - next);
    way.x.push(x);
    way.y.push(y);
    way.left.push(next);
  }
  return way;
}
