// @ts-check
/**
 * Rules of a mission of the arcade mode (ADR 0027): a call on the radio, places to reach one after the other, with a job
 * at some of them, before the time is over, cars that break after too many bumps, and stars. Pure logic: the drawing, the
 * messages and the places are the caller's.
 */

/** @typedef {import('../settings/settings.js').Settings['arcade']['mission'] & {time: number}} MissionSettings `time` is that of the mission (s) */
/**
 * What the player works at, standing still: cables to plug in, a circuit to mend... Each one tells its `kind`, for its
 * texts and its drawing; `act` is the action key, and `update` returns true for a mistake that costs time.
 * @typedef {import('./repair.js').Repair | Board} Job
 */
/** The jobs drawn as a board of pieces to choose. @typedef {import('./circuit.js').Circuit | import('./airTanks.js').AirTanks | import('./bag.js').Bag | import('./carriage.js').Carriage | import('./roadblocks.js').Roadblocks | import('./winch.js').Winch} Board */
/** @typedef {'done' | 'nothing' | 'miss'} Act what the action key did: its work, nothing, or a mistake that costs time */
/** @typedef {{bumps: number}} BumpedCar a car and the bumps it took */

/** Whether a job is a board whose pieces are chosen. @param {Job | null | undefined} job @returns {job is Board} */
export function isBoard(job) {
  return Boolean(job && 'choose' in job);
}

export class Mission {
  /** @param {MissionSettings} p @param {(Job | null)[]} jobs one for each place to reach, in order; null where getting there is enough */
  constructor(p, jobs) {
    this.p = p;
    this.jobs = jobs;
    /** places done */
    this.step = 0;
    /** time left (s) */
    this.left = p.time;
    /** @type {'called' | 'running' | 'working' | 'won' | 'late'} */
    this.state = 'called';
    /** cars broken by the player, and the bumps of all its cars */
    this.broken = 0;
    this.bumps = 0;
    /** mistakes made at the jobs by letting time pass */
    this.mistakes = 0;
    /** something went wrong that bars the third star */
    this.spoiled = false;
    /** stars that do not come from the time and the bumps, null when they do @type {number | null} */
    this.grade = null;
  }

  /** The job at the place to reach now, the last one once it is all over. */
  get job() {
    return this.jobs[Math.min(this.step, this.jobs.length - 1)];
  }

  /** Whether the player is on its way. */
  get running() {
    return this.state === 'running';
  }

  /** Whether the player stands still: it listens to the radio, or works. */
  get holding() {
    return this.state === 'called' || this.state === 'working';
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
   * @param {number} dt @param {boolean} there whether the player is at the place to reach
   */
  update(dt, there) {
    if (this.running && there) {
      if (!this.job) {
        this.finishStep();
        return false;
      }
      this.state = 'working';
    }
    if (!this.running && this.state !== 'working') return false;
    const { job } = this;
    const mistake = this.state === 'working' && job?.update(dt) === true;
    if (mistake) this.mistakes++;
    if (this.state === 'working' && job?.done) {
      this.finishStep();
      return false;
    }
    return this.spend(dt + (mistake ? (job?.p.missPenalty ?? 0) : 0));
  }

  /** This place is done: on to the next one, or the mission is won. */
  finishStep() {
    this.step++;
    this.state = this.step < this.jobs.length ? 'running' : 'won';
  }

  /** Time gone; true when none is left. @param {number} seconds */
  spend(seconds) {
    this.left = Math.max(0, this.left - seconds);
    if (this.left === 0) this.state = 'late';
    return this.left === 0;
  }

  /** The action key at work; a mistake costs time. @returns {Act} */
  act() {
    const { job } = this;
    if (this.state !== 'working' || !job) return 'nothing';
    const act = job.act();
    if (act === 'miss') this.spend(job.p.missPenalty);
    else if (job.done) this.finishStep();
    return act;
  }

  /** Stars won, 0 to 3: for the repair, for the time left, then for more time left and few bumps. */
  get stars() {
    if (this.state !== 'won') return 0;
    if (this.grade !== null) return this.grade;
    const { secondStarTime, thirdStarTime, thirdStarBumps } = this.p;
    if (this.left < secondStarTime) return 1;
    const clean = !this.spoiled && this.bumps <= thirdStarBumps;
    return clean && this.left >= thirdStarTime ? 3 : 2;
  }

  /** What is left of a car, from `p.bumps` for a sound one down to 0. @param {BumpedCar} car */
  health(car) {
    return Math.max(0, this.p.bumps - car.bumps);
  }

  /** What the player had to do can no longer be done, whatever time is left. */
  fail() {
    if (this.running) this.state = 'late';
  }

  /** A vehicle that never breaks down hit something. */
  knock() {
    if (this.running) this.bumps++;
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

/** The result of a mission as it is kept: the time left, or the share of a tail at the right distance. @param {number} left @param {boolean} tail */
export function resultText(left, tail) {
  return tail ? `${Math.round(left)} %` : timeLeft(left);
}
