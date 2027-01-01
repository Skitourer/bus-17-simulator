// @ts-check
/**
 * The missions of the arcade mode (ADR 0027), in the order they open: where each one starts and which vehicle has
 * broken down. Pure data; the rules are in `src/hd2d/mission.js`, the values in `arcade.mission` and `arcade.times` of
 * game.json.
 */

/**
 * @typedef {object} MissionPlan
 * @property {'nap' | 'hiccup' | 'driverless' | 'ravioles' | 'doudou' | 'chauffard' | 'marmotte'} id in the address of the game, in the names of its texts and of its time
 * @property {{stop: string, line: string}} start place of the start, as those of `ARCADE_PLACES`
 * @property {keyof typeof OUTFITS} outfit what the player wears
 * @property {{kind: 'bus' | 'tram', line: string, route: number, stop: string}} [broken] the vehicle that has broken down,
 * at a stop of its route
 * @property {boolean} [driven] once repaired, the bus is driven by the player to its terminus, stop by stop
 * @property {{stop: string, line: string}[]} [visits] places to reach on foot, in any order
 * @property {{line: string, route: number, from: string, before: string}} [chase] the tram to catch: it has left the stop
 * `from`, and must be boarded before the stop `before`
 * @property {{stop: string, line: string}} [tail] where the van to follow goes, from the start
 * @property {boolean} [lift] then the cable car is mended too, and the player goes up in it
 * @property {{moment: string, season: string, weather: string}} [conditions] in place of those chosen in the menu
 */

/** Clothes of the characters, so that each one stands out in the streets. */
export const OUTFITS = {
  repairer: { top: '#f07a1c', legs: '#e06a10' },
  driver: { top: '#1f8a5a', legs: '#1c2733' },
  inspector: { top: '#27406e', legs: '#1a2438' },
  police: { top: '#8fb4dd', legs: '#17233f' },
  courier: { top: '#d8342c', legs: '#2b2f3a' },
};

/** @type {readonly MissionPlan[]} */
export const MISSIONS = Object.freeze([
  {
    id: 'nap',
    outfit: 'repairer',
    start: { stop: 'Gares', line: 'C1' },
    broken: { kind: 'bus', line: '17', route: 0, stop: 'Notre-Dame – Musée' },
  },
  {
    id: 'hiccup',
    outfit: 'repairer',
    start: { stop: 'Victor Hugo', line: 'C1' },
    broken: { kind: 'tram', line: 'B', route: 0, stop: 'Ile Verte' },
  },
  {
    id: 'driverless',
    outfit: 'driver',
    start: { stop: 'Verdun – Préfecture', line: '17' },
    broken: { kind: 'bus', line: '17', route: 0, stop: 'Notre-Dame – Musée' },
    driven: true,
  },
  {
    id: 'ravioles',
    outfit: 'courier',
    start: { stop: 'Caserne de Bonne', line: '16' },
    visits: [
      { stop: 'Victor Hugo', line: 'C1' },
      { stop: 'Gares', line: 'C1' },
      { stop: 'Notre-Dame – Musée', line: '17' },
    ],
  },
  {
    id: 'doudou',
    outfit: 'inspector',
    start: { stop: 'Chavant', line: 'C1' },
    chase: { line: 'A', route: 0, from: 'Chavant', before: 'Gares' },
  },
  {
    id: 'chauffard',
    outfit: 'police',
    start: { stop: 'Hôtel de Police', line: '17' },
    tail: { stop: 'Casamaures – Village', line: 'E' },
  },
  {
    id: 'marmotte',
    outfit: 'repairer',
    start: { stop: 'Gares', line: 'C1' },
    broken: { kind: 'tram', line: 'E', route: 0, stop: 'Casamaures – Village' },
    lift: true,
    conditions: { moment: 'night', season: 'winter', weather: 'snow' },
  },
]);

/** What the texts of a mission tell of its places. @param {MissionPlan} mission */
export function missionPlaces({ start, broken, chase, tail }) {
  const { line, stop } = broken ?? tail ?? { line: chase?.line ?? '', stop: chase?.before ?? '' };
  return { start: start.stop, line, stop };
}

/** The mission of an address or of the menu, null for a free roam. @param {string | null | undefined} id */
export function missionOf(id) {
  return MISSIONS.find((one) => one.id === id) ?? null;
}

/** The mission after this one, null after the last. @param {MissionPlan['id']} id */
export function missionAfter(id) {
  return MISSIONS[MISSIONS.findIndex((one) => one.id === id) + 1] ?? null;
}

/** The mission to win before this one opens, null when it is open. @param {MissionPlan} mission @param {import('./missionRecords.js').MissionRecords} records */
export function missionBefore(mission, records) {
  const before = MISSIONS[MISSIONS.indexOf(mission) - 1];
  // one won already stays open, whatever becomes of the list
  return !before || Object.hasOwn(records, before.id) || Object.hasOwn(records, mission.id) ? null : before;
}
