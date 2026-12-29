// @ts-check
/**
 * Pitch and roll of the bus body from the heights of the surface around it (#220). A sample that falls beyond
 * the edge of a bridge deck or a tunnel floor finds the ground far below or the hill far above: it is set
 * aside, so that the body stays level on that side instead of rolling over.
 */

/**
 * @typedef {object} TiltSample a surface height around the bus
 * @property {number} z height of the surface (m)
 * @property {number} distance horizontal distance from the point the bus height is taken at (m)
 */

/**
 * @typedef {object} TiltSettings
 * @property {number} tiltStep height difference always accepted between a sample and the bus (m): a kerb, a
 *   joint between two surfaces
 * @property {number} tiltGrade steepest slope accepted between the bus and a sample, beyond tiltStep
 */

/**
 * Height of a sample, or the bus height when the sample lies on another surface (too far above or below).
 * @param {TiltSample} sample @param {number} busZ @param {TiltSettings} p
 */
export function trustedHeight(sample, busZ, p) {
  return Math.abs(sample.z - busZ) <= p.tiltStep + p.tiltGrade * sample.distance ? sample.z : busZ;
}

/**
 * Pitch (front up positive) and roll (left side up positive) of the body, in radians.
 * @param {{front: TiltSample, rear: TiltSample, left: TiltSample, right: TiltSample}} samples
 * @param {number} busZ @param {number} length front to rear (m) @param {number} width left to right (m)
 * @param {TiltSettings} p
 */
export function bodyTilt(samples, busZ, length, width, p) {
  /** @param {TiltSample} s */
  const z = (s) => trustedHeight(s, busZ, p);
  return {
    pitch: Math.atan2(z(samples.front) - z(samples.rear), length),
    roll: Math.atan2(z(samples.left) - z(samples.right), width),
  };
}

/**
 * Lean of the body towards the outside of a bend, in radians (left side up positive, like the roll).
 * @param {number} v speed (m/s) @param {number} delta front wheel angle, left positive (rad)
 * @param {number} wheelbase m @param {number} bendLean degrees per m/s² of sideways acceleration
 */
export function bendRoll(v, delta, wheelbase, bendLean) {
  return ((v * v * Math.tan(delta)) / wheelbase) * bendLean * (Math.PI / 180);
}

/**
 * Slope of the surface along a heading, for the speed of the bus and the slope shown to the player, with the
 * samples on another surface set aside like for the tilt (a sample beyond a tunnel mouth read the hill).
 * @param {(x: number, y: number) => number} surface height of the surface the bus is on, near a point (m)
 * @param {number} x @param {number} y @param {number} hd heading (rad) @param {number} busZ
 * @param {number} span distance of the samples ahead and behind (m) @param {TiltSettings} p
 */
export function slopeAlong(surface, x, y, hd, busZ, span, p) {
  const c = Math.cos(hd),
    s = Math.sin(hd);
  const ahead = trustedHeight({ z: surface(x + c * span, y + s * span), distance: span }, busZ, p);
  const behind = trustedHeight({ z: surface(x - c * span, y - s * span), distance: span }, busZ, p);
  return (ahead - behind) / (2 * span);
}
