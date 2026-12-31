// @ts-check
/**
 * Touch controls of a phone (#281): where the steering slider, the pedals or the tram lever, the buttons and
 * the minimap sit on the screen, and what the fingers on them ask of the vehicle. They give the same driving
 * input as the keyboard and the gamepad (see ADR 0021). On foot (#205), a stick, an action button and a
 * zone to look around take the place of the driving controls. Pure logic, no DOM.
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
 * @property {number} stickWidth share of the screen width taken at most by the walking stick area, from the left
 * @property {number} stickHeight share of the screen height taken by the walking stick area, from the bottom
 * @property {number} stickTravel px the finger slides from where it came down to walk at full speed
 * @property {number} stickRun share of that travel from which the player of the arcade mode runs
 * @property {number} stickDeadZone share of the stick travel ignored around where the finger came down
 * @property {number} stickCurve exponent of the stick response (1 linear, above 1 finer near the centre)
 * @property {number} actionSize side of the action button of the pedestrian, as a share of the screen height
 * @property {number} hudReferenceHeight px of screen height from which the HUD is drawn at full size
 * @property {number} hudMinScale smallest scale of the HUD on a short screen
 * @property {number} compactHeight px of screen height below which the HUD is compact, touch or not
 */

/** @typedef {{x: number, y: number, w: number, h: number}} Rect */
/** @typedef {'steer' | 'brake' | 'accelerate' | 'lever'} TouchZone */
/** Buttons of the touch screen, by the game action they run; `fullscreen` is the page's own. */
export const TOUCH_BUTTONS = Object.freeze(
  /** @type {const} */ ([
    'doors',
    'horn',
    'wipers',
    'headlights',
    // shown only while the bus is stuck or off the road
    'replace',
    'camera',
    'pause',
    'map',
    'fullscreen',
    // on foot (#205): board or get off, and the stop request on board
    'action',
    'stopRequest',
  ]),
);
/** @typedef {typeof TOUCH_BUTTONS[number]} TouchButton */
/** Zones of the touch screen on foot: the walking stick, and the zone a swipe looks around from. */
/** @typedef {'stick' | 'look'} WalkZone */

/**
 * A finger on a control: the control it came down on, and how far it slid since (px, right > 0, down > 0).
 * @typedef {{zone: TouchZone | WalkZone, dx: number, dy: number}} Finger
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
 * place; the headlights, wipers, doors, horn and camera buttons over them,
 * with the one that puts a stuck bus back on their left; the minimap in the corner under the header, with the
 * pause, map and fullscreen buttons on its left, and the button that brings the view back under them, clear
 * of the exterior mirrors on the right edge. At the bottom middle the speed panel; on the left of it
 * the steering area.
 * @param {number} width @param {number} height @param {TouchSettings} p @param {HudRoom} hud
 * @returns {Record<TouchZone | Exclude<TouchButton, 'action' | 'stopRequest'> | 'minimap' | 'speed' | 'camReset', Rect>}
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
  // the tram lever under the left thumb, where a bus has its wheel (owner's choice, 2026-12-21): the right
  // thumb stays on the doors and the gong
  const lever = { x: m, y: pedalTop, w: pedalWidth, h: pedalHeight };
  const rowTop = pedalTop - gap - b;
  const button = (/** @type {number} */ k) => rightButton(width, p, k, rowTop);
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
    replace: button(5),
    headlights: button(4),
    wipers: button(3),
    doors: button(2),
    horn: button(1),
    camera: button(0),
    ...topArea(width, height, p, hud, rowTop),
    speed,
  };
}

/**
 * A touch button in a row along the right edge of the screen.
 * @param {number} width @param {TouchSettings} p @param {number} k buttons from the right edge, 0 the last
 * one @param {number} y px, top of the row
 */
function rightButton(width, p, k, y) {
  const { margin: m, gap, buttonSize: b } = p;
  return { x: width - m - (k + 1) * b - k * gap, y, w: b, h: b };
}

/**
 * The minimap in the corner under the header, down to the row of buttons at `rowTop`; the pause, map and
 * fullscreen buttons on its left, and the button that brings the view back under them. On foot as at the
 * wheel, so that they never move when the player gets off or on.
 * @param {number} width @param {number} height @param {TouchSettings} p @param {Pick<HudRoom, 'top'>} hud
 * @param {number} rowTop px, top of the row of buttons under the minimap
 * @returns {Record<'minimap' | 'fullscreen' | 'map' | 'pause' | 'camReset', Rect>}
 */
function topArea(width, height, p, hud, rowTop) {
  const { margin: m, gap, buttonSize: b } = p;
  const mapTop = hud.top + m;
  const mapWidth = Math.min(p.mapWidth * height, width / 3);
  const minimap = {
    x: width - m - mapWidth,
    y: mapTop,
    w: mapWidth,
    h: Math.min(p.mapHeight * height, rowTop - gap - mapTop),
  };
  /** @param {number} k */
  const topButton = (k) => ({ x: minimap.x - gap - (k + 1) * b - k * gap, y: mapTop, w: b, h: b });
  return {
    fullscreen: topButton(2),
    map: topButton(1),
    pause: topButton(0),
    camReset: { x: topButton(2).x, y: mapTop + b + gap, w: 3 * b + 2 * gap, h: b },
    minimap,
  };
}

/**
 * Rectangles of the controls of a pedestrian on a `width` × `height` screen (CSS px), the walking
 * counterpart of `touchLayout`: the stick area at the bottom left (the thumb comes down anywhere in it), a
 * big action button at the bottom right (get on, get off) with the view button over it
 * and, on its left, the stop request button shown on board (owner's request, 2026-12-21),
 * the minimap and its buttons as at the wheel, and between them the zone a swipe of the right thumb looks
 * around from. The header is measured on the page; the walker has no speed panel.
 * @param {number} width @param {number} height @param {TouchSettings} p @param {Pick<HudRoom, 'top'>} hud
 * @returns {Record<WalkZone | 'action' | 'camera' | 'stopRequest' | 'pause' | 'map' | 'fullscreen' | 'minimap' | 'camReset', Rect>}
 */
export function walkLayout(width, height, p, hud) {
  const { margin: m, gap, buttonSize: b } = p;
  const mapTop = hud.top + m;
  // like the pedals, the action button gives way to the view button and a minimap two buttons high
  const room = height - m - (mapTop + 2 * b + gap) - gap - b - gap;
  const side = Math.max(b, Math.min(p.actionSize * height, room));
  const action = { x: width - m - side, y: height - m - side, w: side, h: side };
  const camera = rightButton(width, p, 0, action.y - gap - b);
  const stopRequest = rightButton(width, p, 1, camera.y);
  const top = topArea(width, height, p, hud, camera.y);
  // the stick and the look zone start under the row of buttons that brings the view back, which reaches
  // into the left half of a narrow phone
  const underButtons = top.camReset.y + top.camReset.h + gap;
  const stickTop = Math.max(height - p.stickHeight * height, underButtons);
  const stick = { x: 0, y: stickTop, w: p.stickWidth * width, h: height - stickTop };
  const lookX = stick.x + stick.w + gap;
  const lookY = underButtons;
  const look = {
    x: lookX,
    y: lookY,
    w: Math.min(top.minimap.x, stopRequest.x, action.x) - gap - lookX,
    h: height - m - lookY,
  };
  return { stick, look, action, camera, stopRequest, ...top };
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
 * Walk asked by a finger slid `dx`, `dy` px from where it came down on the stick: forward (slide up) and
 * strafe (slide right), each -1 to 1. The dead zone and the curve apply to the length of the slide, not to
 * each axis, and the result stays in the unit disc, so that walking on a diagonal is no faster than straight
 * on.
 * @param {number} dx @param {number} dy @param {TouchSettings} p
 * @returns {{forward: number, strafe: number}}
 */
export function stickFromSlide(dx, dy, p) {
  const length = Math.hypot(dx, dy);
  if (!length) return { forward: 0, strafe: 0 };
  const travel = Math.min(1, length / p.stickTravel);
  const beyond = Math.max(0, travel - p.stickDeadZone) / (1 - p.stickDeadZone);
  const speed = beyond ** p.stickCurve;
  // `|| 0` turns the -0 of a slide straight across into 0
  return { forward: (-dy / length) * speed || 0, strafe: (dx / length) * speed || 0 };
}

/**
 * Position of the tram lever under a finger at height `y`: 1 full traction at the top of the lever, -1 full
 * brake at the bottom, 0 in the neutral notch around the middle.
 * @param {number} y px @param {Rect} lever @param {import('./lever.js').LeverSettings} p
 */
export function leverFromY(y, lever, p) {
  const travel = Math.max(-1, Math.min(1, (lever.y + lever.h / 2 - y) / (lever.h / 2)));
  return Math.abs(travel) < p.notch ? 0 : travel;
}

/**
 * What the fingers on the controls ask of the vehicle: a pedal is pressed fully while a finger is on it;
 * the wheel follows the last finger that came down on the steering area. The tram lever is not read here:
 * it has a position of its own, which springs back (`src/common/lever.js`).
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
