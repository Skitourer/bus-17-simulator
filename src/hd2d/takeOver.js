// @ts-check
/**
 * Taking over a bus or a tram in service from the minimap (#218): the vehicle nearest to a click, and the
 * game of that vehicle (its line, direction, service and place on its route, at the time of the game), which
 * the game reloads. Pure logic, no DOM.
 */
import { gameQuery } from '../common/seats.js';

/**
 * @typedef {object} TakeOver a vehicle in service, as the game of its driver needs it
 * @property {string} line @property {number} route index of the route in the line file
 * @property {number} dep departure (s since midnight) @property {number} s place along the route (m), where
 * the game puts the vehicle (`?s=`) @property {boolean} tram
 */

/**
 * The vehicle nearest to (x, y) within `reach` m, or null.
 * @template {{x: number, y: number}} V
 * @param {readonly V[]} vehicles @param {number} x @param {number} y @param {number} reach
 * @returns {V | null}
 */
export function nearestVehicle(vehicles, x, y, reach) {
  let best = null,
    bestDistance = reach;
  for (const vehicle of vehicles) {
    const d = Math.hypot(vehicle.x - x, vehicle.y - y);
    if (d <= bestDistance) {
      best = vehicle;
      bestDistance = d;
    }
  }
  return best;
}

/** @param {number} n */
const pad = (n) => String(n).padStart(2, '0');

/**
 * A time of the timetable "HH:MM", or "HH:MM:SS" with its seconds; past 24:00 for a service after
 * midnight, as the GTFS writes it.
 * @param {number} seconds since midnight of the service day @param {boolean} [withSeconds]
 */
export function timeText(seconds, withSeconds = false) {
  const s = Math.max(0, Math.round(seconds));
  const text = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}`;
  return withSeconds ? `${text}:${pad(s % 60)}` : text;
}

/**
 * The game clock of a vehicle taken over (`?time=`): "HH:MM" or "HH:MM:SS", or null when missing or
 * malformed.
 * @param {string | null} value @returns {number | null} s since midnight
 */
export function timeParam(value) {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(value ?? '');
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0) : null;
}

/**
 * Where the game puts a bus taken over (`?s=`, the rear axle of the player's bus, m along the route) for a
 * bus whose front door is `door` m along it: the fleet buses and the scheduled network buses stand by
 * their front door at the stops. The front of both buses lines up, so does the door, whatever the length of
 * the bus driven (standard or articulated).
 * @param {number} door @param {{bodyLength: number, rearOverhang: number, frontDoorSetback: number}} shape of
 * the bus driven
 */
export function busRearAxle(door, shape) {
  return door + shape.frontDoorSetback - (shape.bodyLength - shape.rearOverhang);
}

/**
 * Distance along a route of a point given along another track of the same stops (a rail track, #139):
 * the same share of the way between the two stops around it.
 * @param {number} s along the other track (m) @param {readonly number[]} from its stops (m)
 * @param {readonly number[]} to the stops along the route (m), as many
 */
export function alongStops(s, from, to) {
  if (from.length < 2) return s;
  let k = 0;
  while (k < from.length - 2 && s > from[k + 1]) k++;
  const span = from[k + 1] - from[k];
  const f = span > 0 ? (s - from[k]) / span : 0;
  return to[k] + f * (to[k + 1] - to[k]);
}

/**
 * The query of hd2d.html that resumes the game in a vehicle taken over, at the time of the game `now`.
 * @param {TakeOver} take @param {{day: string, date: string, career?: string}} shared @param {string} bus the bus of the
 * player, kept when the vehicle is a bus @param {number} now game time (s since midnight)
 */
export function takeOverQuery(take, shared, bus, now) {
  const seat = { line: take.line, route: take.route, dep: timeText(take.dep, take.dep % 60 !== 0), bus };
  const q = new URLSearchParams(gameQuery(shared, [seat], () => take.tram));
  q.set('s', take.s.toFixed(1));
  q.set('time', timeText(now, true));
  return q.toString();
}
