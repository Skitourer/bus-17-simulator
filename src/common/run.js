// @ts-check
/**
 * How the player of the arcade mode asks to run (ADR 0027), besides the run key: forward tapped twice and held, the
 * walking stick of the screen pushed beyond its circle, or the stick of the gamepad pushed fully. Pure logic.
 */

/** Forward pressed twice in a short time, the second time held. */
export class DoubleTap {
  /** @param {number} delay longest time between the two presses (s) */
  constructor(delay) {
    this.delay = delay;
    this.last = -Infinity;
    this.running = false;
  }

  /** @param {number} now s */
  press(now) {
    this.running = now - this.last <= this.delay;
    this.last = now;
  }

  release() {
    this.running = false;
  }
}

/**
 * Whether a thumb slid `dx`, `dy` px on the walking stick asks to run: beyond the slide of a full walk.
 * @param {number} dx @param {number} dy
 * @param {Pick<import('./touch.js').TouchSettings, 'stickTravel' | 'stickRun'>} p
 */
export function runsFromSlide(dx, dy, p) {
  return Math.hypot(dx, dy) >= p.stickTravel * p.stickRun;
}
