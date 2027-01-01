// @ts-check
/**
 * The dishes carried by car in the arcade mode (ADR 0027): hard braking, bends taken too fast and bumps shake them, and a
 * dish shaken too much is spilled. Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['dishes']} DishSettings */

export class Dishes {
  /** @param {DishSettings} p @param {number} count dishes to deliver */
  constructor(p, count) {
    this.p = p;
    /** dishes on board, whole or spilled */
    this.whole = count;
    this.spilled = 0;
    /** whole dishes delivered */
    this.served = 0;
    /** how far the dish at risk is from being spilled, 1 to 0 */
    this.calm = 1;
    /** speed at the last step (m/s), null once the car is left */
    this.speed = /** @type {number | null} */ (null);
  }

  /**
   * One step of the car, null on foot; true when a dish has just been spilled.
   * @param {number} dt s @param {{v: number, turn: number} | null} car speed (m/s) and turn rate (rad/s)
   */
  ride(dt, car) {
    const last = this.speed;
    this.speed = car && car.v;
    if (!car || last === null || dt <= 0) return false;
    const { braking, sideways, harm, strongest } = this.p;
    // a bump throws the car back: `bump` counts it, once
    const slowing = Math.min(strongest, (Math.abs(last) - Math.abs(car.v)) / dt);
    const aside = Math.abs(car.v * car.turn);
    const excess = Math.max(0, slowing - braking) + Math.max(0, aside - sideways);
    return this.shake(excess * harm * dt);
  }

  /** The car hit something; true when a dish has just been spilled. */
  bump() {
    // the speed thrown back is no braking
    this.speed = null;
    return this.shake(this.p.bumpHarm);
  }

  /** @param {number} harm share of a dish */
  shake(harm) {
    if (!this.whole) return false;
    this.calm -= harm;
    if (this.calm > 0) return false;
    this.calm = 1;
    this.whole--;
    this.spilled++;
    return true;
  }

  /** A dish is handed over, a whole one first: whether it is whole. */
  deliver() {
    if (this.whole) {
      this.whole--;
      this.served++;
      return true;
    }
    this.spilled--;
    return false;
  }
}
