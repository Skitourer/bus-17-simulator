// @ts-check
/**
 * Changed game parameters (#238): values of src/settings/game.json changed on the settings page, kept in the
 * browser as one JSON object `{"drive.maxSpeed": 70, ...}` (parameter path → value) and laid over the file
 * when a game starts. Each value is checked against its entry of the file like the file itself (type,
 * bounds, integer): a value that the file would refuse is never kept, and is dropped when read back.
 */

/** Storage key in the browser. */
export const OVERRIDES_KEY = 'bus17.overrides';

/** @typedef {Record<string, number | string>} Overrides */
/**
 * @typedef {object} Entry a documented parameter of game.json
 * @property {number | string} value @property {string} unit @property {string} doc
 * @property {string} [source] @property {number} [min] @property {number} [max] @property {boolean} [integer]
 */

const COLOUR = /^#[0-9a-f]{6}$/i;

/** @param {unknown} x @returns {x is Record<string, unknown>} */
function isObject(x) {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/**
 * The documented entry at a path of the file ("drive.maxSpeed"), null when there is none.
 * @param {Record<string, unknown>} file @param {string} path @returns {Entry | null}
 */
export function entryAt(file, path) {
  /** @type {unknown} */
  let node = file;
  for (const key of path.split('.')) {
    if (!isObject(node) || 'value' in node || !Object.hasOwn(node, key)) return null;
    node = node[key];
  }
  return isObject(node) && 'value' in node ? /** @type {Entry} */ (/** @type {unknown} */ (node)) : null;
}

/**
 * Why a value does not fit its entry, null when it fits: 'type', 'range' or 'integer'.
 * @param {Entry} entry @param {unknown} value @returns {'type' | 'range' | 'integer' | null}
 */
export function valueProblem(entry, value) {
  if (typeof entry.value === 'string') return typeof value === 'string' && COLOUR.test(value) ? null : 'type';
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'type';
  if (value < /** @type {number} */ (entry.min) || value > /** @type {number} */ (entry.max)) return 'range';
  if (entry.integer === true && !Number.isInteger(value)) return 'integer';
  return null;
}

/**
 * Whether a value is that of the file (colours compared without case).
 * @param {Entry} entry @param {number | string} value
 */
export function sameValue(entry, value) {
  return typeof entry.value === 'string' && typeof value === 'string'
    ? entry.value.toLowerCase() === value.toLowerCase()
    : entry.value === value;
}

/**
 * The valid changes of raw data, and the paths refused (unknown parameter or value the file would refuse).
 * A change equal to the file value is dropped: it changes nothing.
 * @param {Record<string, unknown>} file @param {unknown} raw parsed JSON
 * @returns {{overrides: Overrides, refused: string[]}}
 */
export function parseOverrides(file, raw) {
  /** @type {Overrides} */
  const overrides = {};
  /** @type {string[]} */
  const refused = [];
  if (!isObject(raw)) return { overrides, refused: raw === null || raw === undefined ? [] : ['(root)'] };
  for (const [path, value] of Object.entries(raw)) {
    const entry = entryAt(file, path);
    if (!entry || valueProblem(entry, value) !== null) refused.push(path);
    else if (!sameValue(entry, /** @type {number | string} */ (value)))
      overrides[path] = /** @type {number | string} */ (value);
  }
  return { overrides, refused };
}

/**
 * A copy of the file with the changed values in place; the file itself is left as it is.
 * @template {Record<string, unknown>} F @param {F} file @param {Overrides} overrides @returns {F}
 */
export function applyOverrides(file, overrides) {
  const copy = structuredClone(file);
  for (const [path, value] of Object.entries(overrides)) {
    const entry = entryAt(copy, path);
    if (entry) entry.value = value;
  }
  return copy;
}

/**
 * The changes kept in the browser, checked against the file; none when the storage is empty, unreadable
 * (private browsing, blocked site data) or holds broken JSON.
 * @param {Pick<Storage, 'getItem'> | null} storage @param {Record<string, unknown>} file
 */
export function loadOverrides(storage, file) {
  let raw = null;
  try {
    raw = JSON.parse(storage?.getItem(OVERRIDES_KEY) || 'null');
  } catch {
    // unreadable storage or broken JSON: the file values apply
  }
  return parseOverrides(file, raw);
}

/**
 * Keep the changes (none: the entry is removed); returns false when the browser refuses to store them.
 * @param {Pick<Storage, 'setItem' | 'removeItem'> | null} storage @param {Overrides} overrides
 */
export function saveOverrides(storage, overrides) {
  try {
    if (!storage) return false;
    if (Object.keys(overrides).length) storage.setItem(OVERRIDES_KEY, JSON.stringify(overrides));
    else storage.removeItem(OVERRIDES_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * The changes without those of one group ("drive", "trams.signals") or of one parameter.
 * @param {Overrides} overrides @param {string} prefix @returns {Overrides}
 */
export function withoutPrefix(overrides, prefix) {
  return Object.fromEntries(
    Object.entries(overrides).filter(([path]) => path !== prefix && !path.startsWith(prefix + '.')),
  );
}
