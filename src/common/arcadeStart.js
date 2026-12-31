// @ts-check
/**
 * Where and when a game of the arcade mode starts (ADR 0027): a few well-known places of the city and four
 * moments of the day, in place of the line, direction and departure of a service. Pure logic, no DOM.
 */
import { departuresOf } from './lines.js';
import { toSec } from './service.js';
import { passingTimes } from './walkStart.js';

/**
 * The places, each known to the game by a stop and a line that calls there; parked cars stand within 65 m of
 * all of them. The first one is the default.
 */
export const ARCADE_PLACES = Object.freeze([
  { stop: 'Gares', line: 'C1' },
  { stop: 'Victor Hugo', line: 'C1' },
  { stop: 'Notre-Dame – Musée', line: '17' },
  { stop: 'Verdun – Préfecture', line: '17' },
  { stop: 'Saint-Laurent', line: '17' },
  { stop: 'Caserne de Bonne', line: '16' },
]);

/** The moments of the day, with the game clock at the start "HH:MM:SS". */
export const ARCADE_MOMENTS = Object.freeze(
  /** @type {const} */ ([
    { id: 'morning', time: '08:00:00' },
    { id: 'noon', time: '12:30:00' },
    { id: 'evening', time: '18:30:00' },
    { id: 'night', time: '22:00:00' },
  ]),
);

/**
 * The place and the moment kept in the menu, or the first place in the morning.
 * @param {Record<string, string>} kept
 */
export function arcadeChoice(kept) {
  return {
    place: ARCADE_PLACES.find((one) => one.stop === kept.place) ?? ARCADE_PLACES[0],
    moment: ARCADE_MOMENTS.find((one) => one.id === kept.moment) ?? ARCADE_MOMENTS[0],
  };
}

/**
 * The service the game starts around: the one that passes at the place nearest to the moment, or null on a day
 * without any. The player never reads it, but the game places its start from a route and a departure.
 * @param {import('./types.js').LineData} line of the place @param {string} stop
 * @param {string} day service date "YYYYMMDD" @param {string} time "HH:MM:SS"
 * @returns {{route: number, dep: string} | null}
 */
export function arcadeService(line, stop, day, time) {
  const routes = line.routes.map((_, k) => k);
  const at = toSec(time);
  let best = null;
  for (const passing of passingTimes(line, departuresOf(line, routes, day), stop))
    if (!best || Math.abs(passing.at - at) < Math.abs(best.at - at)) best = passing;
  return best && { route: best.route, dep: best.dep };
}
