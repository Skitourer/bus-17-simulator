// @ts-check
/**
 * Every bus and tram stop of the city for the pedestrian (#205, ADR 0022): the stops of all the lines on the
 * map, and the poles around the walker, each once with the lines that serve it. Pure logic.
 */
import { pointAlong } from './lineNetwork.js';

/**
 * @typedef {object} CityStop a pole or a platform edge
 * @property {number} x @property {number} y the pole, or the vehicle at its stop on the map of the city (m)
 * @property {number} h heading of the vehicles there (math angle)
 * @property {boolean} tram @property {string[]} lines that serve it, in the order they were met
 * @property {string} [name] from the data, not translated
 */

/**
 * The stops of several lines, those of one pole merged: the same kind, the same way, within `reach` of the
 * first one met.
 * @template {CityStop} Stop
 * @param {Iterable<Stop>} stops @param {number} reach m @returns {Stop[]} copies, with the lines of each other
 */
export function mergeStops(stops, reach) {
  /** @type {Stop[]} */
  const out = [];
  /** the merged stops by square of side `reach` @type {Map<string, Stop[]>} */
  const cells = new Map();
  for (const stop of stops) {
    const i = Math.floor(stop.x / reach),
      j = Math.floor(stop.y / reach);
    const known = [-1, 0, 1]
      .flatMap((di) => [-1, 0, 1].flatMap((dj) => cells.get(i + di + '_' + (j + dj)) ?? []))
      .find(
        (other) =>
          other.tram === stop.tram &&
          Math.hypot(other.x - stop.x, other.y - stop.y) < reach &&
          Math.cos(other.h - stop.h) > 0,
      );
    if (known) {
      for (const line of stop.lines) if (!known.lines.includes(line)) known.lines.push(line);
      continue;
    }
    const first = { ...stop, lines: [...stop.lines] };
    out.push(first);
    const key = i + '_' + j;
    const cell = cells.get(key);
    if (cell) cell.push(first);
    else cells.set(key, [first]);
  }
  return out;
}

/**
 * Every stop of every line of the network, for the map: where the vehicles stop on their route, without the
 * names, which are in the line files.
 * @param {{step: number, lines: readonly {id: string, mode?: 'tram', routes: readonly {xy: number[], stops: number[]}[]}[]}} network
 * @param {number} reach m, see `mergeStops`
 */
export function networkStops(network, reach) {
  /** @type {CityStop[]} */
  const stops = [];
  for (const line of network.lines)
    for (const { xy, stops: places } of line.routes)
      for (let k = 0; k + 1 < places.length; k += 2) {
        const at = pointAlong(xy, network.step, places[k]);
        // the way the route goes there, over a step back and one ahead
        const back = pointAlong(xy, network.step, places[k] - network.step),
          ahead = pointAlong(xy, network.step, places[k] + network.step);
        const h = Math.atan2(ahead.y - back.y, ahead.x - back.x);
        stops.push({ ...at, h, tram: line.mode === 'tram', lines: [line.id] });
      }
  return mergeStops(stops, reach);
}

/**
 * The poles within `radius` of (x, y): one for all the lines that stop there, at the place of the first
 * direction that does; the directions of a fleet keep their order, so a pole does not move when a line joins.
 * @param {readonly import('./stopDepartures.js').DepartureDirection[]} directions those running
 * @param {number} x @param {number} y @param {number} radius m
 * @param {(track: import('./stopDepartures.js').DepartureDirection['track'], stop: import('../common/types.js').Stop) => import('./kerb.js').StopPlace} place
 * where a bus stop stands on the sidewalk
 * @param {number} reach m, see `mergeStops`
 * @returns {(CityStop & {name: string, shelterX: number, shelterY: number})[]}
 */
export function polesAround(directions, x, y, radius, place, reach) {
  /** @type {(CityStop & {name: string, shelterX: number, shelterY: number})[]} */
  const poles = [];
  for (const { line, tram, track, waits } of directions)
    track.stops.forEach((stop, k) => {
      const wait = waits?.[k];
      const at = wait ?? track.pos(stop.s);
      if (Math.hypot(at.x - x, at.y - y) > radius) return;
      const where = wait
        ? { x: wait.x, y: wait.y, h: wait.h, shelterX: wait.x, shelterY: wait.y }
        : place(track, stop);
      const { shelterX, shelterY, h } = where;
      poles.push({
        x: where.x,
        y: where.y,
        h,
        shelterX,
        shelterY,
        tram: tram === true,
        name: stop.name,
        lines: [line],
      });
    });
  return mergeStops(poles, reach);
}
