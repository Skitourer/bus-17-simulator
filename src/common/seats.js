// @ts-check
/**
 * The players of a game chosen in the menu (#51): what each one drives, the departures the others may
 * take next to the first player's one, the address of the game and the menu choices kept in the browser.
 * Pure logic, no DOM.
 */
import { MAX_PLAYERS, toSec } from './service.js';

/**
 * Menu choice of one player: the line, its GTFS direction and the bus; the departure and its route are
 * picked on the timetable of the day.
 * @typedef {object} MenuSeat
 * @property {string} line @property {number} direction @property {string} bus 'std' or 'art'
 * @property {string} dep "HH:MM", '' until picked @property {number} route index in the line file, -1 until picked
 */

/** @typedef {{time: string, route: number}} Departure */
/** @typedef {'drive' | 'career' | 'walk' | 'arcade'} GameMode the modes of the menu */

/** Whether a mode starts on foot, at a stop (#205, ADR 0027). @param {string | undefined} mode */
export const startsOnFoot = (mode) => mode === 'walk' || mode === 'arcade';

/**
 * Departures a player other than the first may take: within `window` seconds of the first player's
 * departure, as the game clock is shared, and none another player already has on the same line, so that
 * two vehicles never start inside each other.
 * @param {readonly Departure[]} departures of the player's line and direction on the service date
 * @param {string} anchor first player's departure "HH:MM" @param {number} window s
 * @param {readonly Departure[]} taken departures of the other players on the same line
 * @returns {Departure[]}
 */
export function departuresNear(departures, anchor, window, taken) {
  const at = toSec(anchor);
  return departures.filter(
    (d) =>
      Math.abs(toSec(d.time) - at) <= window &&
      !taken.some((other) => other.time === d.time && other.route === d.route),
  );
}

/**
 * The departure kept for a player: its own if still offered, else the offered one nearest `time`.
 * @param {readonly Departure[]} offered @param {Departure} own @param {string} time
 * @returns {Departure | null}
 */
export function keptDeparture(offered, own, time) {
  const same = offered.find((d) => d.time === own.time && d.route === own.route);
  if (same) return same;
  const at = toSec(time);
  let best = null;
  for (const d of offered)
    if (!best || Math.abs(toSec(d.time) - at) < Math.abs(toSec(best.time) - at)) best = d;
  return best;
}

/**
 * Address of the game: the shared service and game dates, then the line, route, departure and vehicle of
 * each player in order, as `seatsParam` of service.js reads them back.
 * @param {{day: string, date: string, weather?: string, mode?: string, stop?: string, time?: string,
 *   career?: string, mission?: string}} shared
 * weather '' or none: drawn for the date (#78); mode 'walk' for the pedestrian mode (#205), 'arcade' (ADR 0027), anything else
 * drives; `mission`, id of the mission of an arcade game; `career`, id of the driver whose career the service counts for (ADR 0026), '' or none otherwise; on foot, the start stop and the game clock "HH:MM:SS" at the start (a driven game would be moved
 * to that stop and time)
 * @param {readonly {line: string, route: number, dep: string, bus: string}[]} seats
 * @param {(line: string) => boolean} isTram whether a line is a tram line, driven with its tram (#139)
 */
export function gameQuery(shared, seats, isTram) {
  const q = new URLSearchParams();
  seats.forEach((seat, k) => {
    q.append('line', seat.line);
    q.append('route', String(seat.route));
    if (k === 0) {
      q.append('day', shared.day);
      q.append('date', shared.date);
      if (shared.weather) q.append('weather', shared.weather);
      if (shared.career) q.append('career', shared.career);
      // only the modes that start on foot are written: the address of a driven game stays as it was
      if (shared.mode && startsOnFoot(shared.mode)) {
        q.append('mode', shared.mode);
        if (shared.stop) q.append('stop', shared.stop);
        if (shared.time) q.append('time', shared.time);
        if (shared.mission) q.append('mission', shared.mission);
      }
    }
    q.append('dep', seat.dep);
    q.append('bus', isTram(seat.line) ? 'tram' : seat.bus);
  });
  return q.toString();
}

/** Where the menu keeps its choices in the browser. */
export const MENU_KEY = 'bus17.menu';

/**
 * Menu choices kept in the browser: the number of players and the line, direction and bus of each; an
 * entry of a solo menu holds the first player's choice at its top level; on foot, the start stop of each
 * line and direction ("line:direction", #205).
 * @param {unknown} raw parsed JSON
 * @returns {{count: number, seats: MenuSeat[], season: string, customDate: string, weather: string,
 *   mode: GameMode, startStops: Record<string, string>,
 *   arcade: Record<string, string>}} `arcade`: the game, the place and the moment of the arcade mode, checked by `arcadeChoice`
 */
export function parseMenuState(raw) {
  const data = typeof raw === 'object' && raw !== null ? /** @type {Record<string, unknown>} */ (raw) : {};
  const stored = Array.isArray(data.seats) ? data.seats : [data];
  /** @param {unknown} value @param {MenuSeat | null} fallback @returns {MenuSeat} */
  const seat = (value, fallback) => {
    const s =
      typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};
    return {
      line: typeof s.line === 'string' && s.line ? s.line : (fallback?.line ?? '17'),
      direction: Number.isInteger(s.direction) ? /** @type {number} */ (s.direction) : 1,
      bus: s.bus === 'art' ? 'art' : 'std',
      dep: '',
      route: -1,
    };
  };
  /** @type {MenuSeat[]} */
  const seats = [];
  for (let k = 0; k < MAX_PLAYERS; k++) seats.push(seat(stored[k], seats[0] ?? null));
  const count = Number.isInteger(data.count) ? /** @type {number} */ (data.count) : 1;
  return {
    count: Math.min(MAX_PLAYERS, Math.max(1, count)),
    seats,
    season: typeof data.season === 'string' ? data.season : '',
    customDate: typeof data.customDate === 'string' && /^\d{8}$/.test(data.customDate) ? data.customDate : '',
    weather: typeof data.weather === 'string' ? data.weather : '',
    // driving a vehicle, driving for the career of a driver (ADR 0026), or walking in the city (#205)
    mode: data.mode === 'walk' || data.mode === 'career' || data.mode === 'arcade' ? data.mode : 'drive',
    startStops: stringRecord(data.startStops),
    arcade: stringRecord(data.arcade),
  };
}

/** The string entries of an object, as kept in the browser. @param {unknown} value @returns {Record<string, string>} */
function stringRecord(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry) => typeof entry[1] === 'string'));
}
