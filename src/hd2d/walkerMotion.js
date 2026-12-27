// @ts-check
/**
 * How the pedestrian of the player moves its body (#205, ADR 0022): which way it faces, its gait and the
 * step it is in, and the picture of its sprite. Same frame as `walk.js`: x east, y north, angles
 * counter-clockwise from east. Pure.
 */

/** @typedef {import('../settings/settings.js').Settings['walk']} WalkSettings */
/** @typedef {'idle' | 'walk' | 'run'} Gait */

/** Directions the sprite is drawn from, every 45°: 0 from behind, then turning to its left. */
export const VIEWS = 8;

/** Pictures of each gait, side by side in the sprite sheet. @type {Record<Gait, number>} */
export const FRAMES = { idle: 2, walk: 8, run: 8 };

/** First picture of each gait, one after the other. @type {Record<Gait, number>} */
export const FIRST = { idle: 0, walk: FRAMES.idle, run: FRAMES.idle + FRAMES.walk };

/** Angle brought back to [-π, π]. @param {number} a */
function wrap(a) {
  return a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
}

export class WalkerMotion {
  /** @param {WalkSettings} params */
  constructor(params) {
    this.p = params;
    /** way the body faces (rad): the one it walks, kept at rest while the view turns around it */
    this.facing = 0;
    /** @type {Gait} */
    this.gait = 'idle';
    /** progress in the cycle of the gait, 0 to 1 */
    this.phase = 0;
  }

  /** Stand still facing `h`. @param {number} h rad */
  reset(h) {
    this.facing = h;
    this.gait = 'idle';
    this.phase = 0;
  }

  /**
   * The body follows the walker for `dt` s: it turns to the way it goes, and its feet keep pace with the
   * ground covered, so they never slide.
   * @param {{vx: number, vy: number}} velocity m/s, as really covered (none against a wall) @param {number} dt
   */
  update({ vx, vy }, dt) {
    const { sprite, speed, runSpeed } = this.p;
    const v = Math.hypot(vx, vy);
    const gait = v < sprite.idleSpeed ? 'idle' : v > (speed + runSpeed) / 2 ? 'run' : 'walk';
    // walk and run share their phase, so the same foot stays in front when the pace changes
    if ((gait === 'idle') !== (this.gait === 'idle')) this.phase = 0;
    this.gait = gait;
    if (gait === 'idle') {
      this.phase = (this.phase + dt / sprite.breathTime) % 1;
      return;
    }
    this.phase = (this.phase + (v * dt) / (gait === 'run' ? sprite.runCycle : sprite.walkCycle)) % 1;
    const gap = wrap(Math.atan2(vy, vx) - this.facing);
    const most = sprite.turnRate * dt;
    this.facing = wrap(this.facing + Math.max(-most, Math.min(most, gap)));
  }

  /** The picture of the sprite sheet to show, whatever the side it is seen from. */
  get picture() {
    const count = FRAMES[this.gait];
    return FIRST[this.gait] + (Math.floor(this.phase * count) % count);
  }
}
