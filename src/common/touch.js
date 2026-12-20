// @ts-check
/**
 * Touch controls of a phone (#281): where the steering slider, the pedals or the tram lever, the buttons and
 * the minimap sit on the screen, and what the fingers on them ask of the vehicle. They give the same driving
 * input as the keyboard and the gamepad (see ADR 0021). Pure logic, no DOM.
 */

/**
 * @typedef {object} TouchSettings
 * @property {number} steerWidth share of the screen width taken at most by the steering area, from the left
 * @property {number} steerHeight share of the screen height taken by the steering area, from the bottom
 * @property {number} pedalWidth width of a pedal, as a share of the screen height
 * @property {number} pedalHeight height of a pedal at most, as a share of the screen height
 * @property {number} margin px between the controls and the edges of the screen
 * @property {number} gap px between two controls
 * @property {number} buttonSize px, side of a touch button
 * @property {number} mapWidth width of the minimap, as a share of the screen height
 * @property {number} mapHeight height of the minimap at most, as a share of the screen height
 * @property {number} steerTravel px the finger slides sideways to turn the wheel fully
 * @property {number} steerDeadZone share of the travel ignored around where the finger came down
 * @property {number} steerCurve exponent of the steering response (1 linear, above 1 finer near the centre)
 * @property {number} leverNotch share of the lever travel around the middle that is the neutral notch
 * @property {number} hudReferenceHeight px of screen height from which the HUD is drawn at full size
 * @property {number} hudMinScale smallest scale of the HUD on a short screen
 * @property {number} compactHeight px of screen height below which the HUD is compact, touch or not
 */

/** @typedef {{x: number, y: number, w: number, h: number}} Rect */
/** @typedef {'steer' | 'brake' | 'accelerate' | 'lever'} TouchZone */
/** Buttons of the touch screen, by the game action they run; `fullscreen` is the page's own. */
export const TOUCH_BUTTONS = Object.freeze(
  /** @type {const} */ (['doors', 'horn', 'camera', 'pause', 'map', 'fullscreen']),
);
/** @typedef {typeof TOUCH_BUTTONS[number]} TouchButton */

/**
 * A finger on a control: the control it came down on, and how far it slid sideways since (px, right > 0).
 * @typedef {{zone: TouchZone, dx: number}} Finger
 */

/**
 * What the HUD takes on the screen, measured on the page: the bottom of the header (px) and the size of the
 * speed panel, which the controls leave free at the bottom middle.
 * @typedef {{top: number, speed: {w: number, h: number}}} HudRoom
 */

/**
 * Scale of the HUD on a screen `height` px high: full size from hudReferenceHeight on, smaller below so that
 * a phone in landscape keeps room for the view and the controls.
 * @param {number} height @param {TouchSettings} p
 */
export function hudScale(height, p) {
  return Math.max(p.hudMinScale, Math.min(1, height / p.hudReferenceHeight));
}

/**
 * Rectangles of the controls on a `width` × `height` screen (CSS px). On the right, from the bottom up: the
 * accelerator with the brake on its left (like the pedals under a right foot), or the tram lever in their
 * place; the doors, horn and camera buttons over them; the minimap in the corner under the header, with the
 * pause, map and fullscreen buttons on its left, and the button that brings the view back under them, clear
 * of the exterior mirrors on the right edge. At the bottom middle the speed panel; on the left of it
 * the steering area.
 * @param {number} width @param {number} height @param {TouchSettings} p @param {HudRoom} hud
 * @returns {Record<TouchZone | TouchButton | 'minimap' | 'speed' | 'camReset', Rect>}
 */
export function touchLayout(width, height, p, hud) {
  const { margin: m, gap, buttonSize: b } = p;
  const right = width - m;
  const pedalWidth = p.pedalWidth * height;
  const mapTop = hud.top + m;
  // the pedals give way to the buttons and a minimap at least two buttons high above them
  const room = height - m - (mapTop + 2 * b + gap) - gap - b - gap;
  const pedalHeight = Math.max(b, Math.min(p.pedalHeight * height, room));
  const pedalTop = height - m - pedalHeight;
  const accelerate = { x: right - pedalWidth, y: pedalTop, w: pedalWidth, h: pedalHeight };
  const brake = { x: accelerate.x - gap - pedalWidth, y: pedalTop, w: pedalWidth, h: pedalHeight };
  const lever = { x: right - pedalWidth, y: pedalTop, w: pedalWidth, h: pedalHeight };
  const rowTop = pedalTop - gap - b;
  /** @param {number} k buttons from the right edge, 0 the last one @param {number} y */
  const button = (k, y) => ({ x: right - (k + 1) * b - k * gap, y, w: b, h: b });
  const mapWidth = Math.min(p.mapWidth * height, width / 3);
  const minimap = {
    x: right - mapWidth,
    y: mapTop,
    w: mapWidth,
    h: Math.min(p.mapHeight * height, rowTop - gap - mapTop),
  };
  /** @param {number} k */
  const topButton = (k) => ({ ...button(k, mapTop), x: minimap.x - gap - (k + 1) * b - k * gap });
  const speed = { x: (width - hud.speed.w) / 2, y: height - m - hud.speed.h, ...hud.speed };
  const steerTop = height - p.steerHeight * height;
  return {
    steer: {
      x: 0,
      y: steerTop,
      w: Math.max(0, Math.min(p.steerWidth * width, speed.x - gap)),
      h: height - steerTop,
    },
    brake,
    accelerate,
    lever,
    doors: button(2, rowTop),
    horn: button(1, rowTop),
    camera: button(0, rowTop),
    fullscreen: topButton(2),
    map: topButton(1),
    pause: topButton(0),
    camReset: { x: topButton(2).x, y: mapTop + b + gap, w: 3 * b + 2 * gap, h: b },
    minimap,
    speed,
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
 * Position of the tram lever under a finger at height `y`: 1 full traction at the top of the lever, -1 full
 * brake at the bottom, 0 in the neutral notch around the middle.
 * @param {number} y px @param {Rect} lever @param {TouchSettings} p
 */
export function leverFromY(y, lever, p) {
  const travel = Math.max(-1, Math.min(1, (lever.y + lever.h / 2 - y) / (lever.h / 2)));
  return Math.abs(travel) < p.leverNotch ? 0 : travel;
}

/**
 * What the fingers on the controls ask of the vehicle: a pedal is pressed fully while a finger is on it;
 * the wheel follows the last finger that came down on the steering area; the tram lever pulls or brakes
 * from where it was left.
 * @param {readonly Finger[]} fingers in the order they came down
 * @param {number} lever position of the tram lever, -1 to 1 (0 for a bus)
 * @param {TouchSettings} p @returns {import('./types.js').DriveInput}
 */
export function touchDrive(fingers, lever, p) {
  const steering = fingers.filter((f) => f.zone === 'steer').at(-1);
  const steer = steering ? steerFromSlide(steering.dx, p) : 0;
  return {
    up: Math.max(fingers.some((f) => f.zone === 'accelerate') ? 1 : 0, Math.max(0, lever)),
    down: Math.max(fingers.some((f) => f.zone === 'brake') ? 1 : 0, Math.max(0, -lever)),
    left: Math.max(0, -steer),
    right: Math.max(0, steer),
  };
}
