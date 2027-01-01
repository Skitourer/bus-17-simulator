// @ts-check
/**
 * Following a vehicle without being seen nor losing it (arcade mode, ADR 0027): the police stays between two distances,
 * and being outside them for too long loses it. Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['tail']} TailSettings */

export class Tail {
  /** @param {TailSettings} p */
  constructor(p) {
    this.p = p;
    /** distance to the vehicle (m) */
    this.distance = p.start;
    /** time followed, and time at the right distance (s), once the player has had time to drive off */
    this.time = 0;
    this.good = 0;
    this.grace = p.grace;
    /** time spent outside the distances without a break (s) */
    this.astray = 0;
  }

  /** @returns {'near' | 'right' | 'far'} */
  get range() {
    const { nearest, farthest } = this.p;
    return this.distance < nearest ? 'near' : this.distance > farthest ? 'far' : 'right';
  }

  /** How far inside the distances the player is: 1 in the middle, 0 at an end or outside. */
  get ease() {
    const { nearest, farthest } = this.p;
    const middle = (nearest + farthest) / 2;
    return Math.max(0, 1 - Math.abs(this.distance - middle) / (middle - nearest));
  }

  /** Time left before it is all over, null at the right distance (s). */
  get countdown() {
    return this.astray ? Math.max(0, this.p.patience - this.astray) : null;
  }

  /** One step; true when the vehicle is lost for good. @param {number} dt @param {number} distance m */
  update(dt, distance) {
    this.distance = distance;
    const right = this.range === 'right';
    if (this.grace > 0) {
      this.grace = right ? 0 : this.grace - dt;
      return false;
    }
    this.time += dt;
    if (right) this.good += dt;
    this.astray = right ? 0 : this.astray + dt;
    return this.astray >= this.p.patience;
  }

  /** Share of the time at the right distance, in %. */
  get share() {
    return this.time ? Math.round((100 * this.good) / this.time) : 100;
  }

  /** Stars for that share; `faults` take one each, one star at least. @param {number} faults */
  stars(faults) {
    const { secondStar, thirdStar } = this.p;
    const won = this.share >= thirdStar ? 3 : this.share >= secondStar ? 2 : 1;
    return Math.max(1, won - faults);
  }
}
