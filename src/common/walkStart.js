// @ts-check
/**
 * The start stop of the pedestrian mode (#205): the stops of a direction a walker may start at, the times
 * the services of the day pass there, the stop kept in the menu and the game clock to start at. Pure logic,
 * no DOM.
 */
import { toSec } from './service.js';

/**
 * @typedef {object} Passing a service of the day seen from a stop
 * @property {string} time when it is due at the stop, "HH:MM" past 24:00 after midnight as the timetable
 * @property {number} at the same, s since the midnight of the service date
 * @property {string} dep its departure from its first stop "HH:MM" @property {number} route index in the line file
 */

/**
 * Index of a stop on a route, or -1: its first call, as the game finds a stop by its name (a loop route
 * calls twice at some stops).
 * @param {readonly {name: string}[]} stops @param {string} name
 */
const callAt = (stops, name) => stops.findIndex((stop) => stop.name === name);

/**
 * Stops of a direction a walker may start at, in route order: those of its longest route, then the stops
 * of its other routes inserted after the stop they follow there (before the one they lead to at the start
 * of a route). A stop only ever served as the terminus is left out: no service leaves from it.
 * @param {import('./types.js').LineData} line @param {readonly number[]} routes the direction's routes
 * @returns {string[]}
 */
export function directionStops(line, routes) {
  const ordered = [...routes].sort((a, b) => line.routes[b].stops.length - line.routes[a].stops.length);
  /** @type {string[]} */
  const names = [];
  for (const route of ordered) {
    // the new stops met since the last known one go after it, or before the first known one
    /** @type {string[]} */
    let pending = [];
    let after = -1;
    for (const { name } of line.routes[route].stops) {
      if (names.includes(name) || pending.includes(name)) {
        const known = names.indexOf(name);
        if (known < 0) continue;
        names.splice(after < 0 ? known : after + 1, 0, ...pending);
        after = names.indexOf(name);
        pending = [];
      } else pending.push(name);
    }
    names.splice(after < 0 ? names.length : after + 1, 0, ...pending);
  }
  return names.filter((name) =>
    routes.some((route) => {
      const stops = line.routes[route].stops;
      const i = callAt(stops, name);
      return i >= 0 && i < stops.length - 1;
    }),
  );
}

/**
 * When the departures of the day pass at a stop, by time: departure plus the time of the stop on its own
 * route (routes of a direction differ). A service whose route misses the stop, or ends there, is left out.
 * @param {import('./types.js').LineData} line
 * @param {readonly {time: string, route: number}[]} departures of the direction on the service date
 * @param {string} stop name
 * @returns {Passing[]}
 */
export function passingTimes(line, departures, stop) {
  /** @type {Passing[]} */
  const out = [];
  for (const { time, route } of departures) {
    const stops = line.routes[route].stops;
    const i = callAt(stops, stop);
    if (i < 0 || i === stops.length - 1) continue;
    const at = toSec(time) + stops[i].t;
    out.push({ time: clockText(at).slice(0, 5), at, dep: time, route });
  }
  return out.sort((a, b) => a.at - b.at || a.route - b.route);
}

/**
 * The start stop kept for a direction: the one chosen before if the direction still has it, else its first
 * stop ('' without stops).
 * @param {readonly string[]} stops @param {string | undefined} kept
 */
export function keptStop(stops, kept) {
  return kept && stops.includes(kept) ? kept : (stops[0] ?? '');
}

/** Key of the start stop kept for a line and direction. @param {string} line @param {number} direction */
export const startStopKey = (line, direction) => `${line}:${direction}`;

/**
 * Game clock "HH:MM:SS" at the start of a walk: `lead` s before the service is due at the stop, so that the
 * walker sees it come; hours go past 24 after midnight, as the service clock does.
 * @param {number} at s since the midnight of the service date @param {number} lead s
 */
export const startClock = (at, lead) => clockText(Math.max(0, at - lead));

/** @param {number} s seconds since midnight, past 86400 after midnight */
function clockText(s) {
  const whole = Math.floor(s);
  /** @param {number} n */
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}`;
}
