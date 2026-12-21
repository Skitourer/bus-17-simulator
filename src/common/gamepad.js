/**
 * Gamepad controls (#51): the game actions bound to the buttons of a gamepad in the browser "standard"
 * layout (W3C Gamepad API, section "Remapping": buttons 0-3 A B X Y, 4-5 bumpers, 6-7 triggers, 8 View,
 * 9 Menu, 10-11 stick presses, 12-15 D-pad, 16 Xbox; axes 0-1 left stick, 2-3 right stick). Driving is
 * analog: the triggers press the pedals, the left stick turns the wheel. Pure logic, no DOM.
 */

/** Button of an action bound to none (UNBOUND): the player may bind one in the settings. */
export const UNBOUND = -1;

/** Button of each action; accelerate and brake read the analog value of their button (the triggers). */
export const PAD_BINDINGS = Object.freeze({
  accelerate: 7,
  brake: 6,
  left: 14,
  right: 15,
  doors: 0,
  horn: 2,
  camera: 3,
  indicatorLeft: 4,
  indicatorRight: 5,
  guidance: 12,
  replace: 13,
  map: 8,
  pause: 9,
  // B, the back button of the gamepads: back to the menu from the pause screen only; while playing it does
  // nothing, a press by mistake paused the game (owner, 2026-12-21; was like Escape, #232)
  menu: 1,
  resetView: 11,
  // the press of the left stick, the last free button of the standard layout (16 is kept by the system)
  wipers: 10,
  // the pedestrian runs with the press of the left stick, as in action games; it has no wipers (#205)
  run: 10,
  // the passenger's stop request (#205): the horn button, a pedestrian having no horn
  stopRequest: 2,
  // no button left free: the player binds one in the settings if they want it
  headlights: UNBOUND,
});

/** @typedef {keyof typeof PAD_BINDINGS} PadAction */
/** @typedef {Readonly<Record<PadAction, number>>} PadBindings */

/** Actions of the pedestrian alone (#205): each may share a button with an action of the driver alone. */
const WALK_ONLY = Object.freeze(/** @type {PadAction[]} */ (['stopRequest', 'run']));

/** Actions of the driver that the pedestrian also has: no walking action shares their button. */
const SHARED = Object.freeze(
  /** @type {PadAction[]} */ (['doors', 'camera', 'map', 'pause', 'menu', 'resetView', 'replace']),
);

/**
 * Whether two actions may be on the same button: one is the pedestrian's alone, the other the driver's alone,
 * so a press never means both.
 * @param {PadAction} a @param {PadAction} b
 */
function mayShare(a, b) {
  const driverOnly = (/** @type {PadAction} */ x) => !WALK_ONLY.includes(x) && !SHARED.includes(x);
  return (WALK_ONLY.includes(a) && driverOnly(b)) || (WALK_ONLY.includes(b) && driverOnly(a));
}

/** Number of buttons in the standard layout. */
export const PAD_BUTTON_COUNT = 17;

/** Names printed on an Xbox gamepad, by standard button index. */
const XBOX_LABELS = Object.freeze([
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'View',
  'Menu',
  'LS',
  'RS',
  '✚↑',
  '✚↓',
  '✚←',
  '✚→',
  'Xbox',
]);

/** Actions that hold the vehicle controls rather than fire once. */
const DRIVING = Object.freeze(/** @type {PadAction[]} */ (['accelerate', 'brake', 'left', 'right']));

/** A button counts as pressed from this value on (the triggers are analog). */
const PRESSED = 0.5;

/**
 * State of a gamepad at one instant: the value of each button (0 to 1) and of each axis (-1 to 1).
 * @typedef {object} PadState
 * @property {readonly number[]} buttons
 * @property {readonly number[]} axes
 */

/**
 * @typedef {object} PadSettings
 * @property {number} stickDeadZone share of the stick travel ignored around the centre
 * @property {number} triggerDeadZone share of the trigger travel ignored at rest
 * @property {number} steerCurve exponent of the steering response (1 linear, above 1 finer near the centre)
 */

/**
 * Label of a button for the player; a dash for an action bound to none.
 * @param {number} index standard button index, or UNBOUND
 */
export function padLabel(index) {
  if (index === UNBOUND) return '—';
  return XBOX_LABELS[index] ?? String(index);
}

/**
 * State of a browser gamepad; null when it is missing or not in the standard layout, whose buttons
 * could be anywhere.
 * @param {{mapping: string, connected: boolean, buttons: readonly {value: number, pressed: boolean}[], axes: readonly number[]} | null} gamepad
 * @returns {PadState | null}
 */
export function padState(gamepad) {
  if (!gamepad || !gamepad.connected || gamepad.mapping !== 'standard') return null;
  return {
    buttons: gamepad.buttons.map((b) => (b.pressed ? Math.max(b.value, PRESSED) : b.value)),
    axes: [...gamepad.axes],
  };
}

/**
 * A stick or trigger value with its dead zone removed and the rest stretched back to the full range.
 * @param {number} value -1 to 1 @param {number} zone share ignored, 0 to under 1
 */
export function deadZone(value, zone) {
  const size = Math.abs(value);
  if (size <= zone) return 0;
  return (Math.sign(value) * Math.min(1, size - zone)) / (1 - zone);
}

/**
 * Pedals and wheel from the gamepad, each 0 to 1: the triggers (or the buttons bound to accelerate and
 * brake) and the left stick, or the D-pad at full lock.
 * @param {PadState} pad @param {PadBindings} bindings @param {PadSettings} p
 * @returns {import('./types.js').DriveInput}
 */
export function padDrive(pad, bindings, p) {
  /** @param {PadAction} action */
  const button = (action) => deadZone(pad.buttons[bindings[action]] ?? 0, p.triggerDeadZone);
  const stick = deadZone(pad.axes[0] ?? 0, p.stickDeadZone);
  const steer = Math.sign(stick) * Math.abs(stick) ** p.steerCurve;
  return {
    up: button('accelerate'),
    down: button('brake'),
    left: Math.max(button('left'), Math.max(0, -steer)),
    right: Math.max(button('right'), Math.max(0, steer)),
  };
}

/**
 * Right stick, for turning the view: x to the right, y down, each -1 to 1.
 * @param {PadState} pad @param {PadSettings} p
 */
export function padLook(pad, p) {
  return { x: deadZone(pad.axes[2] ?? 0, p.stickDeadZone), y: deadZone(pad.axes[3] ?? 0, p.stickDeadZone) };
}

/**
 * Actions whose button went down, and up, between two states; the driving actions are read by padDrive.
 * @param {PadState | null} before @param {PadState} now @param {PadBindings} bindings
 * @returns {{pressed: PadAction[], released: PadAction[]}}
 */
export function padChanges(before, now, bindings) {
  /** @type {PadAction[]} */
  const pressed = [];
  /** @type {PadAction[]} */
  const released = [];
  for (const [action, index] of Object.entries(bindings)) {
    const name = /** @type {PadAction} */ (action);
    if (DRIVING.includes(name)) continue;
    const was = (before?.buttons[index] ?? 0) >= PRESSED;
    const is = (now.buttons[index] ?? 0) >= PRESSED;
    if (is && !was) pressed.push(name);
    if (was && !is) released.push(name);
  }
  return { pressed, released };
}

/**
 * First button that went down between two states, if any; used to bind an action in the settings.
 * @param {PadState | null} before @param {PadState} now
 */
export function firstPressed(before, now) {
  for (let i = 0; i < now.buttons.length; i++)
    if (now.buttons[i] >= PRESSED && (before?.buttons[i] ?? 0) < PRESSED) return i;
  return null;
}

/**
 * Gamepad bindings with the player's changes.
 * @param {Partial<Record<PadAction, number>>} changes @returns {PadBindings}
 */
export function padBindingsWith(changes) {
  return Object.freeze({ ...PAD_BINDINGS, ...changes });
}

/**
 * Action already bound to `index`, other than `action`, if any; an action of the driver alone and one of the
 * pedestrian alone may share it.
 * @param {PadBindings} bindings @param {PadAction} action @param {number} index
 * @returns {PadAction | null}
 */
export function padConflict(bindings, action, index) {
  for (const [other, bound] of Object.entries(bindings))
    if (other !== action && bound === index && !mayShare(action, /** @type {PadAction} */ (other)))
      return /** @type {PadAction} */ (other);
  return null;
}

/**
 * Placeholders for the gamepad help text: `{padDoors}` → "A", plus `{padSteer}` ("LS / ← →").
 * @param {PadBindings} bindings @returns {Record<string, string>}
 */
export function padPlaceholders(bindings) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [action, index] of Object.entries(bindings))
    out['pad' + action[0].toUpperCase() + action.slice(1)] = padLabel(index);
  out.padSteer = 'LS / ' + padLabel(bindings.left) + ' ' + padLabel(bindings.right);
  return out;
}

/**
 * Walking from the left stick of the gamepad (#205): pushed up it walks forward, down back, each 0 to 1;
 * pushed across it turns the walker on itself, -1 (left) to 1 (right), as in a third-person action game,
 * the right stick turning the camera (owner, 2026-12-21). The dead zone applies to how far the stick is
 * pushed, not to each axis, and the result stays in the unit disc.
 * @param {PadState} pad @param {PadSettings} p
 * @returns {{move: import('./types.js').DriveInput, turn: number}}
 */
export function padWalk(pad, p) {
  const x = pad.axes[0] ?? 0,
    y = pad.axes[1] ?? 0;
  const length = Math.hypot(x, y);
  if (length <= p.stickDeadZone) return { move: { up: 0, down: 0, left: 0, right: 0 }, turn: 0 };
  const push = deadZone(Math.min(1, length), p.stickDeadZone) / length;
  // the stick axis is positive downwards: pushed up, it walks forward
  return {
    move: { up: Math.max(0, -y * push), down: Math.max(0, y * push), left: 0, right: 0 },
    turn: x * push,
  };
}

/**
 * Whether the walker runs after a frame of the gamepad: the run button (the press of the left stick)
 * starts or stops running, and the walker stops running once the stick rests, as in action games.
 * @param {boolean} running now @param {boolean} pressed the run button went down this frame
 * @param {boolean} moving the left stick is out of its dead zone
 */
export function padRunning(running, pressed, moving) {
  if (pressed) return !running;
  return running && moving;
}

/**
 * Keyboard and gamepad together: each control takes the stronger of the two.
 * @param {import('./types.js').DriveInput} keys @param {import('./types.js').DriveInput | null} pad
 * @returns {import('./types.js').DriveInput}
 */
export function combineInput(keys, pad) {
  if (!pad) return keys;
  /** @param {keyof import('./types.js').DriveInput} k */
  const both = (k) => Math.max(Number(keys[k]), Number(pad[k]));
  return { up: both('up'), down: both('down'), left: both('left'), right: both('right') };
}

/**
 * Player of each connected gamepad (#51), by browser gamepad index. A gamepad keeps its player while it
 * stays connected; a new one goes to the first player without a gamepad, those who have no keys on the
 * keyboard first, as a gamepad is all they can drive with. Gamepads beyond one per player drive nobody.
 * @param {ReadonlyMap<number, number>} owners player of each gamepad at the last frame
 * @param {readonly number[]} connected indices of the gamepads connected now, in the standard layout
 * @param {number} playerCount @param {number} keyboardSeats players who have keys on the keyboard
 * @returns {Map<number, number>}
 */
export function assignPads(owners, connected, playerCount, keyboardSeats) {
  /** @type {Map<number, number>} */
  const out = new Map();
  for (const index of connected) {
    const owner = owners.get(index);
    if (owner !== undefined && owner < playerCount) out.set(index, owner);
  }
  const seats = Array.from({ length: playerCount }, (_, k) => k);
  const order = [...seats.filter((k) => k >= keyboardSeats), ...seats.filter((k) => k < keyboardSeats)];
  for (const index of connected) {
    if (out.has(index)) continue;
    const taken = new Set(out.values());
    const free = order.find((k) => !taken.has(k));
    if (free === undefined) break;
    out.set(index, free);
  }
  return out;
}
