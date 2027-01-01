// @ts-check
/**
 * The ride up in the cable car that ends the story of the arcade mode (ADR 0027): how high the cabin is, and how much of
 * the city is lit again below. Pure logic; the drawing is the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['climb']} ClimbSettings */

export class Climb {
  /** @param {ClimbSettings} p */
  constructor(p) {
    this.p = p;
    /** time since the cabin left (s) */
    this.time = 0;
  }

  /** @param {number} dt s */
  update(dt) {
    this.time = Math.min(this.p.duration, this.time + dt);
  }

  /** Whether the cabin has arrived. */
  get done() {
    return this.time >= this.p.duration;
  }

  /** Share of the way up, from 0 to 1: the cabin leaves and arrives gently. */
  get share() {
    const t = this.time / this.p.duration;
    return t * t * (3 - 2 * t);
  }

  /** Share of the lights of the city that are on: none at first, then all. */
  get light() {
    const { darkTime, lightTime } = this.p;
    return Math.max(0, Math.min(1, (this.time - darkTime) / lightTime));
  }
}
