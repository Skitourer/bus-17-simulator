// @ts-check
/**
 * Rules of a mission of the arcade mode (ADR 0027): a call on the radio, a broken-down vehicle to reach and repair before
 * the time is over, with cars that break after too many bumps, and stars. Pure logic: the drawing, the messages and the places are the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['mission'] & {time: number}} MissionSettings `time` is that of the mission (s) */
/** @typedef {import('./repair.js').Repair | import('./circuit.js').Circuit} Repairs cables to plug in, or a circuit to mend */
/** @typedef {{bumps: number}} BumpedCar a car and the bumps it took */

export class Mission {
  /** @param {MissionSettings} p @param {Repairs} repair of the vehicle, once there */
  constructor(p, repair) {
    this.p = p;
    this.repair = repair;
    /** time left (s) */
    this.left = p.time;
    /** @type {'called' | 'running' | 'repairing' | 'repaired' | 'late'} */
    this.state = 'called';
    /** cars broken by the player, and the bumps of all its cars */
    this.broken = 0;
    this.bumps = 0;
  }

  /** Whether the player is on its way. */
  get running() {
    return this.state === 'running';
  }

  /** Whether the player stands still: it listens to the radio, or repairs. */
  get holding() {
    return this.state === 'called' || this.state === 'repairing';
  }

  /** The player has heard the call: the time starts. */
  answer() {
    if (this.state === 'called') this.state = 'running';
  }

  /** Whether the time is about to run out. */
  get hurried() {
    return this.left <= this.p.hurry;
  }

  /**
   * One step of the mission; true when the time has just run out.
   * @param {number} dt @param {boolean} there whether the player stands at the broken-down vehicle
   */
  update(dt, there) {
    if (this.running && there) this.state = 'repairing';
    if (!this.running && this.state !== 'repairing') return false;
    const mistake = this.state === 'repairing' && this.repair.update(dt);
    if (this.repair.done) {
      this.state = 'repaired';
      return false;
    }
    return this.spend(dt + (mistake ? this.repair.p.missPenalty : 0));
  }

  /** Time gone; true when none is left. @param {number} seconds */
  spend(seconds) {
    this.left = Math.max(0, this.left - seconds);
    if (this.left === 0) this.state = 'late';
    return this.left === 0;
  }

  /** The button of the repair is pressed: whether the cable is plugged in, or the piece turned; a cable missed costs time. */
  plug() {
    if (this.state !== 'repairing') return false;
    if ('turn' in this.repair) return this.repair.turn();
    const plugged = this.repair.plug();
    if (!plugged) this.spend(this.repair.p.missPenalty);
    else if (this.repair.done) this.state = 'repaired';
    return plugged;
  }

  /** Stars won, 0 to 3: for the repair, for the time left, then for more time left and few bumps. */
  get stars() {
    if (this.state !== 'repaired') return 0;
    const { secondStarTime, thirdStarTime, thirdStarBumps } = this.p;
    if (this.left < secondStarTime) return 1;
    return this.left >= thirdStarTime && this.bumps <= thirdStarBumps ? 3 : 2;
  }

  /** What is left of a car, from `p.bumps` for a sound one down to 0. @param {BumpedCar} car */
  health(car) {
    return Math.max(0, this.p.bumps - car.bumps);
  }

  /** The car hit something; true when it breaks down now. @param {BumpedCar} car */
  bump(car) {
    if (!this.running || !this.health(car)) return false;
    car.bumps++;
    this.bumps++;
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
