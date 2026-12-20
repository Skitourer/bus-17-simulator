// @ts-check
/**
 * Touch controls of a phone (#281): where the steering slider and the two pedals sit on the screen, and
 * what the fingers on them ask of the vehicle. They give the same driving input as the keyboard and the
 * gamepad (see ADR 0021). Pure logic, no DOM.
 */

/**
 * @typedef {object} TouchSettings
 * @property {number} steerWidth share of the screen width taken by the steering area, from the left edge
 * @property {number} steerHeight share of the screen height taken by the steering area, from the bottom
 * @property {number} pedalWidth width of a pedal, as a share of the screen height
 * @property {number} pedalHeight height of a pedal, as a share of the screen height
 * @property {number} margin px between the controls and the edges of the screen
 * @property {number} gap px between the two pedals
 * @property {number} steerTravel px the finger slides sideways to turn the wheel fully
 * @property {number} steerDeadZone share of the travel ignored around where the finger came down
 * @property {number} steerCurve exponent of the steering response (1 linear, above 1 finer near the centre)
 */

/** @typedef {{x: number, y: number, w: number, h: number}} Rect */
/** @typedef {'steer' | 'brake' | 'accelerate'} TouchZone */

/**
 * A finger on a control: the control it came down on, and how far it slid sideways since (px, right > 0).
 * @typedef {{zone: TouchZone, dx: number}} Finger
 */

/**
 * Rectangles of the controls on a `width` × `height` screen (CSS px): the steering area at the bottom
 * left, the accelerator at the bottom right with the brake on its left, like the pedals under a right foot.
 * @param {number} width @param {number} height @param {TouchSettings} p @returns {Record<TouchZone, Rect>}
 */
export function touchLayout(width, height, p) {
  const w = p.pedalWidth * height,
    h = p.pedalHeight * height;
  const y = height - p.margin - h;
  const accelerate = { x: width - p.margin - w, y, w, h };
  const steerHeight = p.steerHeight * height;
  return {
    steer: { x: 0, y: height - steerHeight, w: p.steerWidth * width, h: steerHeight },
    brake: { x: accelerate.x - p.gap - w, y, w, h },
    accelerate,
  };
}

/**
 * Wheel asked by a finger slid `dx` px sideways: -1 full left to 1 full right.
 * @param {number} dx @param {TouchSettings} p
 */
export function steerFromSlide(dx, p) {
  const travel = Math.max(-1, Math.min(1, dx / p.steerTravel));
  const beyond = Math.max(0, Math.abs(travel) - p.steerDeadZone) / (1 - p.steerDeadZone);
  return Math.sign(travel) * beyond ** p.steerCurve;
}

/**
 * What the fingers on the controls ask of the vehicle: a pedal is pressed fully while a finger is on it;
 * the wheel follows the last finger that came down on the steering area.
 * @param {readonly Finger[]} fingers in the order they came down
 * @param {TouchSettings} p @returns {import('./types.js').DriveInput}
 */
export function touchDrive(fingers, p) {
  const steering = fingers.filter((f) => f.zone === 'steer').at(-1);
  const steer = steering ? steerFromSlide(steering.dx, p) : 0;
  return {
    up: fingers.some((f) => f.zone === 'accelerate') ? 1 : 0,
    down: fingers.some((f) => f.zone === 'brake') ? 1 : 0,
    left: Math.max(0, -steer),
    right: Math.max(0, steer),
  };
}
