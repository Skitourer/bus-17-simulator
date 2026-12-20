// @ts-check
/**
 * Patrol mode (#224, `?auto&patrol`): sensors read the vehicle the autopilot drives and tell when it shows a
 * visible defect (tilted body, height jump, off every surface, held, bump, off its route), and a log keeps
 * one report per sensor and spot. Pure logic: main.js reads the vehicle and sends the defect reports (#193).
 */

/** @typedef {import('../settings/settings.js').Settings['patrol']} PatrolSettings */

/**
 * @typedef {object} PatrolSample what the sensors read on the vehicle at one frame
 * @property {number} x @property {number} y @property {number} z place of the vehicle (m)
 * @property {number} h its heading (rad, counter-clockwise from east)
 * @property {number} roll @property {number} pitch tilt of the drawn body (rad)
 * @property {number[]} surfaces heights of the ground, the deck and the tunnel floor under it (m), those
 * there are
 * @property {number} held time held by the traffic (s) @property {number} offRoute time off the route (s)
 * @property {number} bumps collisions since the start
 */

/** @typedef {'tilt' | 'jump' | 'floating' | 'held' | 'bump' | 'offRoute'} Sensor */
/** @typedef {{sensor: Sensor, value: number, limit: number}} Reading a sensor that fired, with its value */

const DEGREES = 180 / Math.PI;

/**
 * The sensors that fire on a frame, given the frame before (null at the first one).
 * @param {PatrolSample} sample @param {PatrolSample | null} previous @param {PatrolSettings} p
 * @returns {Reading[]}
 */
export function sensorReadings(sample, previous, p) {
  /** @type {Reading[]} */
  const readings = [];
  /** @param {Sensor} sensor @param {number} value @param {number} limit */
  const check = (sensor, value, limit) => {
    if (value > limit) readings.push({ sensor, value, limit });
  };
  check('tilt', Math.max(Math.abs(sample.roll), Math.abs(sample.pitch)) * DEGREES, p.maxTilt);
  // a jump is a change of height over a short move: a teleport (replace key, debug) is no defect
  if (previous && Math.hypot(sample.x - previous.x, sample.y - previous.y) <= p.jumpReach)
    check('jump', Math.abs(sample.z - previous.z), p.maxJump);
  if (sample.surfaces.length)
    check('floating', Math.min(...sample.surfaces.map((z) => Math.abs(sample.z - z))), p.maxGap);
  check('held', sample.held, p.maxHeld);
  if (previous) check('bump', sample.bumps - previous.bumps, 0);
  check('offRoute', sample.offRoute, p.maxOffRoute);
  return readings;
}

/**
 * Text of a patrol report: which sensor fired and what it read, the same in every language as the data of
 * the report file (tools/reports.py).
 * @param {Reading} reading
 */
export function patrolText(reading) {
  const round = (/** @type {number} */ v) => Math.round(v * 10) / 10;
  return `patrol: ${reading.sensor} ${round(reading.value)} (limit ${round(reading.limit)})`;
}

/**
 * View of a defect left behind during a fast-forward, as the `eye=` of hd2d.html: behind the vehicle and
 * above it, looking down at its spot along its heading.
 * @param {PatrolSample} sample @param {PatrolSettings} p @returns {number[]} x, y, height (m), heading, pitch (°)
 */
export function spotEye(sample, p) {
  const round = (/** @type {number} */ v) => Math.round(v * 10) / 10;
  const back = p.spotEyeHeight / Math.tan(p.spotEyePitch / DEGREES);
  return [
    sample.x - Math.cos(sample.h) * back,
    sample.y - Math.sin(sample.h) * back,
    p.spotEyeHeight,
    sample.h * DEGREES,
    p.spotEyePitch,
  ].map(round);
}

/** The reports of a patrol: one per sensor within a radius, up to a maximum for the run. */
export class PatrolLog {
  /** @param {PatrolSettings} p */
  constructor(p) {
    this.p = p;
    /** @type {{sensor: Sensor, x: number, y: number}[]} */
    this.spots = [];
  }

  /**
   * Whether a reading at (x, y) makes a new report; it is then kept.
   * @param {Reading} reading @param {number} x @param {number} y
   */
  accept(reading, x, y) {
    if (this.spots.length >= this.p.maxReports) return false;
    const seen = this.spots.some(
      (spot) => spot.sensor === reading.sensor && Math.hypot(spot.x - x, spot.y - y) < this.p.repeatRadius,
    );
    if (seen) return false;
    this.spots.push({ sensor: reading.sensor, x, y });
    return true;
  }
}
