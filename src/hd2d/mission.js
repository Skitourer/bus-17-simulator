// @ts-check
/**
 * Rules of a mission of the arcade mode (ADR 0027): reach a broken-down vehicle before the time is over, with cars that
 * break after too many bumps. Pure logic: the drawing, the messages and the places are the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['mission']} MissionSettings */
/** @typedef {{bumps: number}} BumpedCar a car and the bumps it took */

export class Mission {
  /** @param {MissionSettings} p */
  constructor(p) {
    this.p = p;
    /** time left (s) */
    this.left = p.time;
    /** @type {'running' | 'reached' | 'late'} */
    this.state = 'running';
    /** cars broken by the player */
    this.broken = 0;
  }

  get running() {
    return this.state === 'running';
  }

  /** Whether the time is about to run out. */
  get hurried() {
    return this.left <= this.p.hurry;
  }

  /**
   * One step of the mission; true when it has just ended, reached or late. Reached on the very last step counts.
   * @param {number} dt @param {boolean} there whether the player stands at the broken-down vehicle
   */
  update(dt, there) {
    if (!this.running) return false;
    this.left = Math.max(0, this.left - dt);
    if (there) this.state = 'reached';
    else if (this.left === 0) this.state = 'late';
    return !this.running;
  }

  /** What is left of a car, from `p.bumps` for a sound one down to 0. @param {BumpedCar} car */
  health(car) {
    return Math.max(0, this.p.bumps - car.bumps);
  }

  /** The car hit something; true when it breaks down now. @param {BumpedCar} car */
  bump(car) {
    if (!this.running || !this.health(car)) return false;
    car.bumps++;
    if (this.health(car)) return false;
    this.broken++;
    return true;
  }
}

/** Time left as "3:30", rounded up so that 0:00 is the end. @param {number} seconds */
export function timeLeft(seconds) {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** The arrows of a direction, every 45° from straight ahead, turning to the left. */
const ARROWS = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];

/**
 * Arrow towards (dx, dy) for someone who looks along `heading`.
 * @param {number} dx m @param {number} dy m @param {number} heading rad
 */
export function arrowTo(dx, dy, heading) {
  const turn = Math.atan2(dy, dx) - heading;
  const eighths = Math.round(turn / (Math.PI / 4));
  return ARROWS[((eighths % ARROWS.length) + ARROWS.length) % ARROWS.length];
}
