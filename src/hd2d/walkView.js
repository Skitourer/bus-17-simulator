// @ts-check
/**
 * The third-person view of the pedestrian (#205, ADR 0022): the camera stays behind the walker, turned with
 * its heading, which the mouse, the right stick or a swipe sets; their vertical moves tilt it. Same frame as
 * `walk.js`: x east, y north, heading 0 = east, counter-clockwise. Pure: the obstacles are injected.
 */

/** @typedef {import('../settings/settings.js').Settings['walk']['camera']} WalkCameraSettings */
/** @typedef {{x: number, y: number, z: number}} Point3 */

/**
 * Heading turn and camera pitch after a mouse move or a swipe of `dx`, `dy` px (right and down > 0): a move
 * to the right turns the walker to the right (clockwise, so a negative turn), a move down raises the camera
 * to look down on the walker, within the pitch range.
 * @param {number} dx @param {number} dy @param {number} pitch rad, now @param {number} sensitivity rad per px
 * @param {Pick<WalkCameraSettings, 'minPitch' | 'maxPitch'>} p
 */
export function lookMove(dx, dy, pitch, sensitivity, p) {
  return { turn: -dx * sensitivity, pitch: clampPitch(pitch + dy * sensitivity, p) };
}

/** @param {number} pitch @param {Pick<WalkCameraSettings, 'minPitch' | 'maxPitch'>} p */
export function clampPitch(pitch, p) {
  return Math.max(p.minPitch, Math.min(p.maxPitch, pitch));
}

/**
 * The camera behind the walker: it looks at a point `height` m above the feet, from `distance` m away
 * along the heading, `pitch` rad above the horizon.
 * @param {Point3} feet @param {number} h heading (rad) @param {number} pitch rad @param {number} distance m
 * @param {Pick<WalkCameraSettings, 'height'>} p
 * @returns {{target: Point3, eye: Point3}}
 */
export function thirdPersonView(feet, h, pitch, distance, p) {
  const target = { x: feet.x, y: feet.y, z: feet.z + p.height };
  const flat = Math.cos(pitch) * distance;
  return {
    target,
    eye: {
      x: target.x - Math.cos(h) * flat,
      y: target.y - Math.sin(h) * flat,
      z: target.z + Math.sin(pitch) * distance,
    },
  };
}

/**
 * How far behind the walker the camera may stand (m): up to `distance`, but in front of the first wall
 * met from the target backwards, so that a walker with its back to a building is not seen from inside it.
 * The ray is tried every `step` m; never nearer than `minDistance`.
 * @param {(x: number, y: number) => boolean} blocked whether a point is inside a building
 * @param {Point3} target @param {number} h heading (rad) @param {number} pitch rad @param {number} distance m
 * @param {Pick<WalkCameraSettings, 'minDistance' | 'wallMargin' | 'rayStep'>} p
 */
export function clearDistance(blocked, target, h, pitch, distance, p) {
  const flat = Math.cos(pitch);
  for (let d = p.rayStep; d <= distance + p.wallMargin; d += p.rayStep) {
    const x = target.x - Math.cos(h) * flat * d,
      y = target.y - Math.sin(h) * flat * d;
    if (blocked(x, y)) return Math.max(p.minDistance, Math.min(distance, d - p.wallMargin));
  }
  return distance;
}
