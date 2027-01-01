// @ts-check
/**
 * The missions of the arcade mode (ADR 0027), in the order they open: where each one starts and which vehicle has
 * broken down. Pure data; the rules are in `src/hd2d/mission.js`, the values in `arcade.mission` and `arcade.times` of
 * game.json.
 */

/**
 * @typedef {object} MissionPlan
 * @property {'nap' | 'hiccup' | 'driverless'} id in the address of the game, in the names of its texts and of its time
 * @property {{stop: string, line: string}} start place of the start, as those of `ARCADE_PLACES`
 * @property {{kind: 'bus' | 'tram', line: string, route: number, stop: string}} broken the vehicle that has broken down,
 * at a stop of its route
 * @property {boolean} [driven] once repaired, the bus is driven by the player to its terminus, stop by stop
 */

/** @type {readonly MissionPlan[]} */
export const MISSIONS = Object.freeze([
  {
    id: 'nap',
    start: { stop: 'Gares', line: 'C1' },
    broken: { kind: 'bus', line: '17', route: 0, stop: 'Notre-Dame – Musée' },
  },
  {
    id: 'hiccup',
    start: { stop: 'Victor Hugo', line: 'C1' },
    broken: { kind: 'tram', line: 'B', route: 0, stop: 'Ile Verte' },
  },
  {
    id: 'driverless',
    start: { stop: 'Verdun – Préfecture', line: '17' },
    broken: { kind: 'bus', line: '17', route: 0, stop: 'Notre-Dame – Musée' },
    driven: true,
  },
]);

/** The mission of an address or of the menu, null for a free roam. @param {string | null | undefined} id */
export function missionOf(id) {
  return MISSIONS.find((one) => one.id === id) ?? null;
}

/** The mission to win before this one opens, null when it is open. @param {MissionPlan} mission @param {import('./missionRecords.js').MissionRecords} records */
export function missionBefore(mission, records) {
  const before = MISSIONS[MISSIONS.indexOf(mission) - 1];
  // one won already stays open, whatever becomes of the list
  return !before || Object.hasOwn(records, before.id) || Object.hasOwn(records, mission.id) ? null : before;
}
