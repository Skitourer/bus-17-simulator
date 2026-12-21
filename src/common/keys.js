// @ts-check
/**
 * Key bindings (#44): every game action is bound to physical keys (`KeyboardEvent.code`), so the keys sit
 * at the same place whatever the keyboard layout (WASD on QWERTY is ZQSD on AZERTY). The labels shown to
 * the player follow the layout: the browser layout map when it has one, else a layout guessed from the
 * language. Pure logic, no DOM.
 */

/** Physical keys of each action; the first key of an action is its main one. */
export const BINDINGS = Object.freeze({
  accelerate: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  doors: ['Space'],
  // turn signals (#119): A and E on AZERTY, Q and E on QWERTY, around the steering keys
  indicatorLeft: ['KeyQ'],
  indicatorRight: ['KeyE'],
  // horn of the bus, warning gong of the tram (#139)
  horn: ['KeyT'],
  // windscreen wipers: H reads the same on AZERTY, QWERTY and QWERTZ, beside the guidance key
  wipers: ['KeyH'],
  // headlights: L (lights) reads the same on AZERTY, QWERTY and QWERTZ
  headlights: ['KeyL'],
  camera: ['KeyC'],
  resetView: ['KeyV'],
  guidance: ['KeyG'],
  map: ['KeyM'],
  replace: ['KeyR'],
  pause: ['KeyP'],
  // the passenger's stop request (#205): B reads the same on AZERTY, QWERTY and QWERTZ; the debug key "previous
  // stop" shares it, a pedestrian having no stop to go back to
  stopRequest: ['KeyB'],
  menu: ['Escape'],
  // the pedestrian runs while it is held (#205); the debug turbo of a vehicle shares it
  run: ['ShiftLeft', 'ShiftRight'],
  // switches the debug mode on and off, in any mode (#67); no browser shortcut on F9
  debug: ['F9'],
  // debug mode only
  turbo: ['ShiftLeft', 'ShiftRight'],
  nextStop: ['KeyN'],
  previousStop: ['KeyB'],
  ghost: ['KeyK'],
  fly: ['KeyF'],
  flyUp: ['Space'],
  flyDown: ['KeyX'],
  land: ['Enter'],
  earlierLight: ['KeyY'],
  laterLight: ['KeyU'],
  // report the defect in view (#193)
  report: ['KeyI'],
});

/** @typedef {keyof typeof BINDINGS} Action */
/** @typedef {Readonly<Record<Action, readonly string[]>>} Bindings */

/**
 * Whether the physical key `code` triggers `action`.
 * @param {Action} action @param {string} code @param {Bindings} [bindings]
 */
export function isAction(action, code, bindings = BINDINGS) {
  return bindings[action].includes(code);
}

/** Actions of one player of a split-screen game (#51); the others (map, pause, menu, debug) are shared. */
export const SEAT_ACTIONS = Object.freeze(
  /** @type {const} */ ([
    'accelerate',
    'brake',
    'left',
    'right',
    'doors',
    'indicatorLeft',
    'indicatorRight',
    'horn',
    'wipers',
    'headlights',
    'camera',
    'resetView',
    'guidance',
    'replace',
  ]),
);

/** @typedef {typeof SEAT_ACTIONS[number]} SeatAction */
/** @typedef {Readonly<Record<SeatAction, readonly string[]>>} SeatBindings */

/**
 * Keys of the second player of a shared keyboard (#51): the arrows, and around them the keys a laptop also
 * has, clear of the first player's keys and of the debug keys. The numeric keypad only adds keys. No
 * modifier key: with the other player's key it would make a browser shortcut (Ctrl+W closes the tab).
 */
export const SECOND_SEAT = /** @type {SeatBindings} */ (
  Object.freeze({
    accelerate: ['ArrowUp'],
    brake: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    doors: ['Slash', 'Numpad0'],
    indicatorLeft: ['Comma'],
    indicatorRight: ['Period'],
    horn: ['Quote'],
    wipers: ['BracketRight'],
    headlights: ['Backslash'],
    camera: ['Semicolon'],
    // J, the L being the first player's headlights
    resetView: ['KeyJ'],
    guidance: ['KeyO'],
    replace: ['BracketLeft'],
  })
);

/**
 * Keys of each player on the keyboard: one player has every key of its actions; with two players or more,
 * the first one keeps the main keys and the second one takes SECOND_SEAT. A main key the player moved onto
 * a key of the second player goes back to its default, so that both players keep a full set. The other
 * players drive with a gamepad.
 * @param {Bindings} bindings @param {number} playerCount @returns {SeatBindings[]}
 */
export function seatBindings(bindings, playerCount) {
  /** @param {(action: SeatAction) => readonly string[]} keysOf @returns {SeatBindings} */
  const seat = (keysOf) =>
    /** @type {SeatBindings} */ (Object.fromEntries(SEAT_ACTIONS.map((action) => [action, keysOf(action)])));
  if (playerCount <= 1) return [seat((action) => bindings[action])];
  const taken = new Set(Object.values(SECOND_SEAT).flat());
  const first = seat((action) => {
    const main = bindings[action][0];
    return [taken.has(main) ? BINDINGS[action][0] : main];
  });
  return [first, SECOND_SEAT];
}

/**
 * Player whose key `code` triggers `action`, or -1; the first player wins a key two players share.
 * @param {readonly SeatBindings[]} seats @param {SeatAction} action @param {string} code
 */
export function seatOfKey(seats, action, code) {
  return seats.findIndex((seat) => seat[action].includes(code));
}

/**
 * Characters printed on the punctuation keys of a QWERTY keyboard, when the browser cannot tell them.
 * Source: Windows keyboard layout "US".
 */
const QWERTY_PUNCTUATION = Object.freeze({
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
});

/**
 * Characters printed on the keys that differ from QWERTY, by layout (code → label).
 * Sources: Windows keyboard layouts "French" (AZERTY) and "German" (QWERTZ).
 */
const LAYOUT_DIFFERENCES = Object.freeze({
  qwerty: {},
  azerty: {
    KeyQ: 'A',
    KeyW: 'Z',
    KeyA: 'Q',
    KeyZ: 'W',
    KeyM: ',',
    Semicolon: 'M',
    Comma: ';',
    Period: ':',
    Slash: '!',
    Quote: 'Ù',
    BracketLeft: '^',
    BracketRight: '$',
    Backslash: '*',
  },
  qwertz: {
    KeyY: 'Z',
    KeyZ: 'Y',
    Slash: '-',
    Semicolon: 'Ö',
    Quote: 'Ä',
    BracketLeft: 'Ü',
    BracketRight: '+',
    Backslash: '#',
  },
});

/** @typedef {keyof typeof LAYOUT_DIFFERENCES} Layout */

/**
 * Layout guessed from the browser languages, when the browser cannot tell the real one: AZERTY for French
 * from France and Belgium, QWERTZ for German, QWERTY otherwise (Canadian and Swiss French use QWERTY and
 * QWERTZ, hence the regions).
 * @param {readonly string[]} languages BCP 47 tags, most preferred first
 * @returns {Layout}
 */
export function guessLayout(languages) {
  const tag = (languages[0] || '').toLowerCase();
  if (tag === 'fr' || tag === 'fr-fr' || tag === 'fr-be') return 'azerty';
  if (tag.startsWith('de') || tag === 'fr-ch') return 'qwertz';
  return 'qwerty';
}

/** Arrow keys are drawn, not named. */
const ARROWS = Object.freeze({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' });

/**
 * Label of a physical key for the player.
 * @param {string} code `KeyboardEvent.code`
 * @param {{get: (code: string) => string | undefined} | null} layoutMap browser layout map, if any
 * @param {Layout} fallback layout used when the map does not know the key
 * @param {(code: string) => string | undefined} named translated name of a non-character key (Space, Enter…)
 */
export function keyLabel(code, layoutMap, fallback, named) {
  if (code in ARROWS) return ARROWS[/** @type {keyof typeof ARROWS} */ (code)];
  const name = named(code);
  if (name) return name;
  const printed = layoutMap?.get(code);
  if (printed) return printed.toUpperCase();
  /** @type {Record<string, string>} */
  const differences = LAYOUT_DIFFERENCES[fallback];
  if (code in differences) return differences[code];
  if (code in QWERTY_PUNCTUATION)
    return QWERTY_PUNCTUATION[/** @type {keyof typeof QWERTY_PUNCTUATION} */ (code)];
  if (code.startsWith('Key') || code.startsWith('Digit')) return code.replace(/^(Key|Digit)/, '');
  return code;
}

/**
 * Placeholders for the help texts: `{keyAccelerate}` → "Z / ↑", plus `{keySteer}` ("Q D / ← →") and
 * `{keyMove}` ("ZQSD / ↑←↓→") that pair the four driving actions.
 * @param {(code: string) => string} label @param {Bindings} [bindings]
 * @returns {Record<string, string>}
 */
export function keyPlaceholders(label, bindings = BINDINGS) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [action, codes] of Object.entries(bindings)) {
    const labels = [...new Set(codes.map(label))];
    out['key' + action[0].toUpperCase() + action.slice(1)] = labels.join(' / ');
  }
  const { accelerate, brake, left, right } = bindings;
  /** @param {number} k */
  const pair = (k) => label(left[k]) + ' ' + label(right[k]);
  out.keySteer = [0, 1].map(pair).join(' / ');
  /** @param {number} k */
  const four = (k) => [accelerate[k], left[k], brake[k], right[k]].map(label).join('');
  out.keyMove = four(0) + ' / ' + four(1);
  return out;
}

/**
 * Placeholders for the help text of a split-screen game (#51), the main key of each action of each
 * keyboard player: `{p1Doors}` → "Espace", `{p2Move}` → "↑←↓→".
 * @param {(code: string) => string} label @param {readonly SeatBindings[]} seats
 * @returns {Record<string, string>}
 */
export function seatPlaceholders(label, seats) {
  /** @type {Record<string, string>} */
  const out = {};
  seats.forEach((seat, k) => {
    const prefix = 'p' + (k + 1);
    for (const action of SEAT_ACTIONS)
      out[prefix + action[0].toUpperCase() + action.slice(1)] = label(seat[action][0]);
    out[prefix + 'Move'] = [seat.accelerate, seat.left, seat.brake, seat.right]
      .map((c) => label(c[0]))
      .join('');
  });
  return out;
}
