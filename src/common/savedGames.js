// @ts-check
/**
 * The services a driver of the career left half-way (ADR 0026): one per driver and line, the last one saved
 * first, kept in the browser. Pure logic; the storage is given by the caller.
 */

/** Key of the saved games in the browser storage. */
export const GAMES_KEY = 'bus17.games';

/** @typedef {{x: number, y: number, h: number}} Pose m, m, rad */
/**
 * @typedef {object} SavedGame
 * @property {string} driver id of the driver of the career
 * @property {string} line @property {number} route @property {string} dep "HH:MM" @property {string} bus as in
 *   the address of the game
 * @property {string} day @property {string} date @property {string} weather of the game
 * @property {number} time of the game clock (s since midnight)
 * @property {Pose & {z: number, progress: number, front: number, trailer: Pose | null}} place of the vehicle:
 *   its rear axle and height, its distance along the route, the front of a tram along its track, the rear body of
 *   an articulated bus
 * @property {('served' | 'missed' | 'passed')[]} stops what became of the stops behind, in order
 * @property {number} stopCount stops of the route: a route changed since then cannot be resumed
 * @property {number} onBoard people on board @property {{alight: number, board: number}} request people still to
 *   get off and on at the next stop
 * @property {import('../hd2d/score.js').ServiceRecord} record
 * @property {{redLights: number, bumps: number, overSpeeds: number}} faults
 * @property {boolean} counted false after a debug jump or the autopilot: no points at the terminus
 * @property {string} nextStop @property {string} terminus names shown in the menu
 */

/** What tells a saved game from the others. @typedef {Pick<SavedGame, 'driver' | 'line'>} GameKey */

const TEXTS = ['driver', 'line', 'dep', 'bus', 'day', 'date', 'weather', 'nextStop', 'terminus'];
const COUNTS = ['route', 'time', 'stopCount', 'onBoard'];
const STATES = ['served', 'missed', 'passed'];

/** @param {unknown} value @returns {Record<string, unknown>} */
const fields = (value) =>
  typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};

/** Whether every key of an object is a number, positive or null if asked. @param {unknown} value @param {string[]} keys */
const areNumbers = (value, keys, least = -Infinity) =>
  keys.every((key) => Number.isFinite(fields(value)[key]) && Number(fields(value)[key]) >= least);

/** @param {unknown} value @returns {value is SavedGame} */
function isSavedGame(value) {
  const game = fields(value);
  const trailer = fields(game.place).trailer;
  return (
    TEXTS.every((key) => typeof game[key] === 'string') &&
    areNumbers(game, COUNTS, 0) &&
    areNumbers(game.place, ['x', 'y', 'h', 'z', 'progress', 'front']) &&
    (trailer === null || areNumbers(trailer, ['x', 'y', 'h'])) &&
    Array.isArray(game.stops) &&
    game.stops.every((state) => STATES.includes(state)) &&
    game.stops.length <= Number(game.stopCount) &&
    areNumbers(game.request, ['alight', 'board'], 0) &&
    areNumbers(game.record, ['served', 'onTime', 'late', 'missed'], 0) &&
    areNumbers(game.faults, ['redLights', 'bumps', 'overSpeeds'], 0) &&
    typeof game.counted === 'boolean'
  );
}

/**
 * The saved games of this browser; a broken one is dropped, the others kept.
 * @param {Pick<Storage, 'getItem'> | null} storage @returns {SavedGame[]}
 */
export function readGames(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(GAMES_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(isSavedGame) : [];
  } catch {
    // unreadable storage or broken JSON: no saved game
    return [];
  }
}

/**
 * Keep the saved games; false when the browser refuses (private browsing, full storage).
 * @param {Pick<Storage, 'setItem'> | null} storage @param {SavedGame[]} games
 */
export function saveGames(storage, games) {
  if (!storage) return false;
  try {
    storage.setItem(GAMES_KEY, JSON.stringify(games));
    return true;
  } catch {
    return false;
  }
}

/** The game a driver left on a line, or null. @param {SavedGame[]} games @param {GameKey} key */
export function gameOf(games, { driver, line }) {
  return games.find((game) => game.driver === driver && game.line === line) ?? null;
}

/** The games without the one of a driver on a line. @param {SavedGame[]} games @param {GameKey} key */
export function withoutGame(games, { driver, line }) {
  return games.filter((game) => game.driver !== driver || game.line !== line);
}

/** The games with a new one first, in the place of the one its driver had on the line. @param {SavedGame[]} games @param {SavedGame} game */
export function withGame(games, game) {
  return [game, ...withoutGame(games, game)];
}
