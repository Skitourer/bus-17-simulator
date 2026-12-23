// @ts-check
/**
 * How the vehicles of the fleets speed up and slow down: the motor and the brakes of the vehicle a player
 * drives, used gently. Pure logic, SI units.
 */

/**
 * @typedef {object} Motion
 * @property {number} acceleration from a standstill, falling to zero at `maxSpeed` (m/s²)
 * @property {number} maxSpeed m/s @property {number} braking comfortable deceleration (m/s²)
 * @property {number} maxBraking hardest deceleration (m/s²)
 */

/**
 * Motion of a vehicle of the fleets, from the settings of the same vehicle in the hands of a player.
 * @param {{acceleration: number, maxSpeed: number, braking: number}} drive settings (`maxSpeed` in km/h)
 * @param {number} braking comfortable deceleration (m/s²) @returns {Motion}
 */
export function motionOf(drive, braking) {
  return {
    acceleration: drive.acceleration,
    maxSpeed: drive.maxSpeed / 3.6,
    braking,
    maxBraking: drive.braking,
  };
}

/**
 * Acceleration of the motor at the speed `v`, the same law as Drive.accelerate.
 * @param {number} v m/s @param {Motion} motion
 */
export function accelerationAt(v, motion) {
  return Math.max(0, motion.acceleration * (1 - (v / motion.maxSpeed) ** 2));
}

/**
 * Highest speed held for `dt` s that then still slows down to `endSpeed` within the rest of `gap`.
 * @param {number} gap m @param {number} endSpeed m/s @param {number} braking m/s² @param {number} dt s
 */
export function brakingSpeed(gap, endSpeed, braking, dt) {
  const step = braking * dt;
  return Math.sqrt(Math.max(0, step * step + endSpeed * endSpeed + 2 * braking * gap)) - step;
}

/**
 * Speed `dt` s later of a vehicle at `v` that wants to run at `wish`: no more than its motor and a
 * comfortable braking give.
 * @param {number} v m/s @param {number} wish m/s @param {Motion} motion @param {number} dt s
 */
export function stepSpeed(v, wish, motion, dt) {
  return Math.max(0, v - motion.braking * dt, Math.min(wish, v + accelerationAt(v, motion) * dt));
}

/**
 * Even braking that brings a vehicle from `v` to `endSpeed` within `gap` m by steps of `dt` s, the same at
 * every step of that braking: 0 when it needs none.
 * @param {number} gap m @param {number} endSpeed m/s @param {number} v m/s @param {number} dt s
 */
export function neededBraking(gap, endSpeed, v, dt) {
  const lost = v * v - endSpeed * endSpeed;
  if (lost <= 0) return 0;
  const room = Math.max(0, gap);
  return lost / (room + Math.sqrt(room * room + lost * dt * dt));
}

/**
 * Highest speed `dt` s later of a vehicle at `v` with something `gap` m ahead that moves at `endSpeed`: it
 * brakes evenly, harder than in comfort only when it must.
 * @param {number} gap free distance (m) @param {number} endSpeed m/s @param {number} v m/s
 * @param {Motion} motion @param {number} dt s
 */
export function speedBefore(gap, endSpeed, v, motion, dt) {
  const needed = neededBraking(gap, endSpeed, v, dt);
  const braking = Math.min(motion.maxBraking, Math.max(motion.braking, needed));
  return Math.max(0, v - motion.maxBraking * dt, brakingSpeed(gap, endSpeed, braking, dt));
}

/**
 * Highest speed at each point of a route that respects its limit and can still slow down to the lower limits
 * ahead.
 * @param {Float64Array} limits m/s @param {number} step between the points (m) @param {number} braking m/s²
 */
export function brakingEnvelope(limits, step, braking) {
  const out = Float64Array.from(limits);
  for (let i = out.length - 2; i >= 0; i--)
    out[i] = Math.min(out[i], Math.sqrt(out[i + 1] ** 2 + 2 * braking * step));
  return out;
}

/** The envelope `s` m along the route, between its points. @param {Float64Array} envelope @param {number} step @param {number} s */
export function envelopeAt(envelope, step, s) {
  const at = Math.max(0, Math.min(envelope.length - 1, s / step));
  const i = Math.floor(at);
  const next = envelope[Math.min(envelope.length - 1, i + 1)];
  return envelope[i] + (next - envelope[i]) * (at - i);
}
