// @ts-check
/**
 * Player preferences (#46): language, graphics quality, view distance, difficulty, traffic (#49),
 * pedestrians (#50), sound volume, announcements and the sounds of the other vehicles, key
 * bindings and the debug mode (#67), chosen
 * in the settings screen and kept in the browser. They are applied on top of the game.json values: a
 * preset replaces some parameters, the middle choice of each keeps game.json as is.
 */
import { PAD_BINDINGS, PAD_BUTTON_COUNT } from '../common/gamepad.js';
import { BINDINGS } from '../common/keys.js';

/** Choices of each preset, the default one (game.json values, no override) in the middle. */
export const CHOICES = Object.freeze(
  /** @type {const} */ ({
    quality: ['low', 'medium', 'high'],
    viewDistance: ['near', 'medium', 'far'],
    difficulty: ['easy', 'normal', 'hard'],
    traffic: ['none', 'low', 'medium', 'high'],
    pedestrians: ['none', 'low', 'medium', 'high'],
    volume: ['off', 'low', 'medium', 'high'],
    // views of a split-screen game (#51): side by side or one above the other
    split: ['sideBySide', 'stacked'],
    // phone preset (#281): on a touch-only device unless set, or always, or never
    phone: ['auto', 'on', 'off'],
  }),
);

/** Actions the player may bind to another key; the debug keys, the debug switch and Escape (menu) stay fixed. */
export const REMAPPABLE = Object.freeze(
  /** @type {import('../common/keys.js').Action[]} */ ([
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
    'map',
    'replace',
    'pause',
    'stopRequest',
  ]),
);

/**
 * @typedef {object} Preferences
 * @property {string} language '' to follow the browser
 * @property {'low' | 'medium' | 'high'} quality
 * @property {'near' | 'medium' | 'far'} viewDistance
 * @property {'easy' | 'normal' | 'hard'} difficulty
 * @property {'none' | 'low' | 'medium' | 'high'} traffic density of the cars and bikes (#49)
 * @property {'none' | 'low' | 'medium' | 'high'} pedestrians people walking in the streets (#50)
 * @property {'off' | 'low' | 'medium' | 'high'} volume of the sounds
 * @property {boolean} announcements spoken announcement of the next stop
 * @property {boolean} vehicleSounds the cars, buses and trams around are heard, with the Doppler effect
 * @property {'sideBySide' | 'stacked'} split views of two players side by side or one above the other (#51)
 * @property {'auto' | 'on' | 'off'} phone lighter graphics and fewer cars and people for a phone (#281); auto on
 *   a touch-only device
 * @property {Partial<Record<import('../common/keys.js').Action, string>>} keys main key of an action, when changed
 * @property {Partial<Record<import('../common/gamepad.js').PadAction, number>>} pad gamepad button of an action,
 *   when changed (#51)
 * @property {boolean} debug debug mode, for development (#67)
 */

/** @type {Readonly<Preferences>} */
export const DEFAULT_PREFERENCES = Object.freeze({
  language: '',
  quality: 'medium',
  viewDistance: 'far',
  difficulty: 'normal',
  traffic: 'medium',
  pedestrians: 'medium',
  volume: 'medium',
  announcements: true,
  vehicleSounds: true,
  split: 'sideBySide',
  phone: 'auto',
  keys: {},
  pad: {},
  debug: false,
});

/** Storage key in the browser. */
export const STORAGE_KEY = 'bus17.preferences';

/** A `KeyboardEvent.code` value, e.g. "KeyW", "Digit1", "ArrowUp". */
const KEY_CODE = /^[A-Za-z][A-Za-z0-9]{1,24}$/;

/**
 * Valid preferences from stored data: unknown or invalid fields fall back to their default, so that an
 * old or hand-edited entry never stops the game.
 * @param {unknown} raw parsed JSON @param {readonly string[]} languages supported languages
 * @returns {Preferences}
 */
export function parsePreferences(raw, languages) {
  const data = typeof raw === 'object' && raw !== null ? /** @type {Record<string, unknown>} */ (raw) : {};
  /** @template {string} T @param {readonly T[]} choices @param {unknown} value @param {T} fallback @returns {T} */
  const pick = (choices, value, fallback) =>
    choices.includes(/** @type {T} */ (value)) ? /** @type {T} */ (value) : fallback;
  /** @type {Preferences['keys']} */
  const keys = {};
  const storedKeys = typeof data.keys === 'object' && data.keys !== null ? data.keys : {};
  for (const [action, code] of Object.entries(storedKeys))
    if (REMAPPABLE.includes(/** @type {any} */ (action)) && typeof code === 'string' && KEY_CODE.test(code))
      keys[/** @type {import('../common/keys.js').Action} */ (action)] = code;
  /** @type {Preferences['pad']} */
  const pad = {};
  const storedPad = typeof data.pad === 'object' && data.pad !== null ? data.pad : {};
  for (const [action, index] of Object.entries(storedPad))
    if (action in PAD_BINDINGS && Number.isInteger(index) && index >= 0 && index < PAD_BUTTON_COUNT)
      pad[/** @type {import('../common/gamepad.js').PadAction} */ (action)] = index;
  return {
    language: pick(['', ...languages], data.language, DEFAULT_PREFERENCES.language),
    quality: pick(CHOICES.quality, data.quality, DEFAULT_PREFERENCES.quality),
    viewDistance: pick(CHOICES.viewDistance, data.viewDistance, DEFAULT_PREFERENCES.viewDistance),
    difficulty: pick(CHOICES.difficulty, data.difficulty, DEFAULT_PREFERENCES.difficulty),
    traffic: pick(CHOICES.traffic, data.traffic, DEFAULT_PREFERENCES.traffic),
    pedestrians: pick(CHOICES.pedestrians, data.pedestrians, DEFAULT_PREFERENCES.pedestrians),
    volume: pick(CHOICES.volume, data.volume, DEFAULT_PREFERENCES.volume),
    announcements: data.announcements !== false,
    vehicleSounds: data.vehicleSounds !== false,
    split: pick(CHOICES.split, data.split, DEFAULT_PREFERENCES.split),
    phone: pick(CHOICES.phone, data.phone, DEFAULT_PREFERENCES.phone),
    keys,
    pad,
    debug: data.debug === true,
  };
}

/**
 * Stored preferences; defaults when the storage is empty, unreadable (private browsing, blocked site
 * data) or holds broken JSON.
 * @param {Pick<Storage, 'getItem'> | null} storage @param {readonly string[]} languages
 */
export function loadPreferences(storage, languages) {
  let raw = null;
  try {
    raw = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null');
  } catch {
    // unreadable storage or broken JSON: the defaults apply
  }
  return parsePreferences(raw, languages);
}

/**
 * Keep the preferences; returns false when the browser refuses to store them.
 * @param {Pick<Storage, 'setItem'> | null} storage @param {Preferences} preferences
 */
export function savePreferences(storage, preferences) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(preferences));
    return Boolean(storage);
  } catch {
    return false;
  }
}

/**
 * Key bindings with the player's main keys: the changed key replaces the first key of its action, the
 * other keys (arrows) stay.
 * @param {Preferences['keys']} keys @returns {import('../common/keys.js').Bindings}
 */
export function bindingsWith(keys) {
  /** @type {Record<string, readonly string[]>} */
  const out = {};
  for (const [action, codes] of Object.entries(BINDINGS)) {
    const main = keys[/** @type {import('../common/keys.js').Action} */ (action)];
    out[action] = main ? [main, ...codes.slice(1).filter((c) => c !== main)] : codes;
  }
  return /** @type {import('../common/keys.js').Bindings} */ (out);
}

/**
 * Remappable action already bound to `code`, other than `action` (a key drives one action only).
 * @param {import('../common/keys.js').Bindings} bindings @param {import('../common/keys.js').Action} action
 * @param {string} code @returns {import('../common/keys.js').Action | null}
 */
export function keyConflict(bindings, action, code) {
  const fixed = /** @type {import('../common/keys.js').Action[]} */ (['menu', 'debug']);
  for (const other of [...REMAPPABLE, ...fixed])
    if (other !== action && bindings[other].includes(code)) return other;
  return null;
}

/** @typedef {import('./settings.js').Settings} Settings */

/**
 * Settings with the presets of the preferences applied; the result goes through `parseSettings` again
 * only in the tests, the presets being validated with game.json. The phone preset comes last and only
 * caps the values, so that a lighter choice of the player (no traffic, low quality) stays lighter.
 * @param {Settings} settings @param {Preferences} preferences
 * @param {boolean} [touchOnly] the device has a touch screen and no mouse: a phone or a tablet
 * @returns {Settings}
 */
export function applyPreferences(settings, preferences, touchOnly = false) {
  const { presets } = settings;
  const render = { ...settings.render },
    gameplay = { ...settings.gameplay },
    traffic = { ...settings.traffic },
    pedestrians = { ...settings.pedestrians };
  if (preferences.quality === 'low') Object.assign(render, presets.quality.low);
  if (preferences.quality === 'high') Object.assign(render, presets.quality.high);
  if (preferences.viewDistance === 'near') Object.assign(render, presets.viewDistance.near);
  if (preferences.viewDistance === 'medium') Object.assign(render, presets.viewDistance.medium);
  if (preferences.difficulty === 'easy') Object.assign(gameplay, presets.difficulty.easy);
  if (preferences.difficulty === 'hard') Object.assign(gameplay, presets.difficulty.hard);
  if (preferences.traffic === 'none') Object.assign(traffic, presets.traffic.none);
  if (preferences.traffic === 'low') Object.assign(traffic, presets.traffic.low);
  if (preferences.traffic === 'high') Object.assign(traffic, presets.traffic.high);
  if (preferences.pedestrians === 'none') Object.assign(pedestrians, presets.pedestrians.none);
  if (preferences.pedestrians === 'low') Object.assign(pedestrians, presets.pedestrians.low);
  if (preferences.pedestrians === 'high') Object.assign(pedestrians, presets.pedestrians.high);
  const tiles = { ...settings.tiles };
  if (preferences.phone === 'on' || (preferences.phone === 'auto' && touchOnly)) {
    const { mobile } = presets;
    capValues(render, mobile.render);
    capValues(tiles, mobile.tiles);
    capValues(traffic, mobile.traffic);
    capValues(pedestrians, mobile.pedestrians);
  }
  return { ...settings, render, gameplay, traffic, pedestrians, tiles };
}

/**
 * Lower each value of `group` to its cap.
 * @param {Record<string, unknown>} group @param {Record<string, number>} caps
 */
function capValues(group, caps) {
  for (const [key, cap] of Object.entries(caps)) group[key] = Math.min(Number(group[key]), cap);
}
