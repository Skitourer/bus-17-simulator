// @ts-check
/**
 * The missions of the arcade mode (ADR 0027): where each one starts and which vehicle has broken down. Pure data;
 * the rules are in `src/hd2d/mission.js`, the values in `arcade.mission` of game.json.
 */

/**
 * @typedef {object} MissionPlan
 * @property {string} id in the address of the game and in the names of its texts
 * @property {{stop: string, line: string}} start place of the start, as those of `ARCADE_PLACES`
 * @property {{line: string, route: number, stop: string}} broken the bus that has broken down, at a stop of its route
 */

/** @type {readonly MissionPlan[]} */
export const MISSIONS = Object.freeze([
  {
    id: 'nap',
    start: { stop: 'Gares', line: 'C1' },
    broken: { line: '17', route: 0, stop: 'Notre-Dame – Musée' },
  },
]);

/** The mission of an address or of the menu, null for a free roam. @param {string | null | undefined} id */
export function missionOf(id) {
  return MISSIONS.find((one) => one.id === id) ?? null;
}
