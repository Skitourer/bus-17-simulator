// @ts-check
/**
 * The service a solo player may chain at the terminus (#232): the first departure of the opposite
 * direction from the stop the finished service ended at, on the same service date. Pure logic.
 */
import { departuresOf } from './lines.js';
import { toSec } from './service.js';

/**
 * @typedef {object} NextService
 * @property {number} route index of the route in the line file
 * @property {string} time departure "HH:MM"
 * @property {string} terminus last stop of that route
 */

/**
 * Routes of another direction that start where `fromRoute` ends. The GTFS names the two ends of a
 * terminus differently at times (another platform, "Gare" and "Gare – Quai 2"), so the stops are matched by
 * distance, not by name.
 * @param {import('./types.js').LineData} line @param {number} fromRoute @param {number} maxGap metres
 */
export function returnRoutes(line, fromRoute, maxGap) {
  const from = line.routes[fromRoute];
  const end = from.stops[from.stops.length - 1];
  /** @type {number[]} */
  const routes = [];
  line.routes.forEach((route, i) => {
    const start = route.stops[0];
    if (route.direction !== from.direction && Math.hypot(start.x - end.x, start.y - end.y) <= maxGap)
      routes.push(i);
  });
  return routes;
}

/**
 * What a gamepad action does on the terminus screen (#232): the main button (the doors one, A) takes the
 * offered service, or goes back to the menu when none is offered; the back button (menu, B) goes back to
 * the menu; any other action does nothing there. After a mission of the arcade mode, the camera button plays it again
 * when the main one goes on to the next mission.
 * @param {string} action @param {boolean} offered whether a next service is offered @param {boolean} [again]
 * @returns {'accept' | 'again' | 'menu' | null}
 */
export function terminusChoice(action, offered, again = false) {
  if (action === 'camera' && again) return 'again';
  if (action === 'doors') return offered ? 'accept' : 'menu';
  return action === 'menu' ? 'menu' : null;
}

/**
 * First departure of the opposite direction from the terminus of `fromRoute` at `now` or later, on the
 * service date `ymd`; null when none is left that day. `now` is the service clock: seconds since the
 * midnight of the service date, past 86400 after midnight like the GTFS times ("25:10").
 * @param {import('./types.js').LineData} line @param {number} fromRoute @param {string} ymd "YYYYMMDD"
 * @param {number} now seconds @param {number} maxGap metres
 * @returns {NextService | null}
 */
export function nextService(line, fromRoute, ymd, now, maxGap) {
  const routes = returnRoutes(line, fromRoute, maxGap);
  const next = departuresOf(line, routes, ymd).find((d) => toSec(d.time) >= now);
  if (!next) return null;
  const stops = line.routes[next.route].stops;
  return { route: next.route, time: next.time, terminus: stops[stops.length - 1].name };
}
