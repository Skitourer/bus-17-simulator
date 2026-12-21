// @ts-check
/**
 * Tram master controller (manipulateur): its position from -1 full brake through 0 neutral to 1 full
 * traction, moved by the keys, the gamepad or a finger, and springing back to neutral when let go. Pure
 * logic, no DOM.
 */

/**
 * @typedef {object} LeverSettings
 * @property {number} pushTime s for a held button to move the lever from neutral to a full notch
 * @property {number} returnTime s, time constant of the spring that brings the released lever back
 * @property {number} notch share of the travel around the middle that is the neutral notch
 */

/**
 * Position of the lever after `dt`. A finger on the lever puts it where the finger is. A button held
 * (keys, or a gamepad trigger pressed part way) moves it towards what it asks at a limited rate, so that a
 * short press gives partial traction or braking. Released, it comes back with a speed proportional to its
 * distance from neutral (dL/dt = -L / returnTime, taken exactly so that it does not depend on the frame
 * rate) and drops into the neutral notch, so that no faint traction or brake is left.
 * @param {number} position -1 to 1
 * @param {number} asked what the buttons ask, -1 full brake to 1 full traction, 0 when none is held
 * @param {number | null} finger position under a finger on the lever, or null when no finger is on it
 * @param {number} dt s @param {LeverSettings} p @returns {number}
 */
export function stepLever(position, asked, finger, dt, p) {
  if (finger !== null) return finger;
  if (asked !== 0) {
    const step = dt / p.pushTime;
    return position + Math.max(-step, Math.min(step, asked - position));
  }
  const back = position * Math.exp(-dt / p.returnTime);
  return Math.abs(back) < p.notch ? 0 : back;
}

/**
 * What the lever asks of the tram: traction above neutral, service brake below it.
 * @param {number} position -1 to 1 @returns {{up: number, down: number}}
 */
export function leverDrive(position) {
  return { up: Math.max(0, position), down: Math.max(0, -position) };
}
