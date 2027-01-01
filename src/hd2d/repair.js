// @ts-check
/**
 * The repair at the end of a mission of the arcade mode (ADR 0027): a cursor goes back and forth over a bar, and one
 * button plugs a cable in when the cursor is in the green zone. Pure logic; the drawing is the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['repair']} RepairSettings */

export class Repair {
  /** @param {RepairSettings} p @param {() => number} random from 0 up to 1: where the green zone of each cable is */
  constructor(p, random) {
    /** @type {'cables'} */
    this.kind = 'cables';
    this.p = p;
    this.random = random;
    /** cables plugged in */
    this.plugged = 0;
    /** place of the cursor on the bar, from 0 to 1 */
    this.cursor = 0;
    /** sweeps of the cursor since this cable was taken: whole at an end of the bar */
    this.sweeps = 0;
    this.green = this.drawGreen();
  }

  get done() {
    return this.plugged >= this.p.cables;
  }

  /** The green zone of the next cable, with its amber margins inside the bar. @returns {{from: number, to: number}} */
  drawGreen() {
    const { green, amber } = this.p;
    const from = amber + this.random() * Math.max(0, 1 - green - 2 * amber);
    return { from, to: from + green };
  }

  /** The cursor moves on, faster with each cable plugged in; time alone does no harm. @param {number} dt s */
  update(dt) {
    if (this.done) return false;
    this.sweeps += dt / (this.p.sweepTime * this.p.faster ** this.plugged);
    const phase = this.sweeps % 2;
    this.cursor = phase <= 1 ? phase : 2 - phase;
    return false;
  }

  /** The button is pressed: the cable is plugged in, or missed; a miss leaves the cursor going. @returns {import('./mission.js').Act} */
  act() {
    if (this.done || this.cursor < this.green.from || this.cursor > this.green.to) return 'miss';
    this.plugged++;
    this.sweeps = this.cursor = 0;
    this.green = this.drawGreen();
    return 'done';
  }
}
