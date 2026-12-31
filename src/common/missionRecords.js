// @ts-check
/**
 * Best results of the missions of the arcade mode (ADR 0027), kept in the browser apart from the records of the lines
 * and from the career: the most time left and the most stars, maybe won in two different games. Pure logic; the
 * storage is given by the caller.
 */

/** Key of the results in the browser storage. */
export const MISSION_RECORDS_KEY = 'bus17.missions';

/** @typedef {{left: number, stars: number}} MissionResult time left (s) and stars, 1 to 3 */
/** @typedef {Record<string, MissionResult>} MissionRecords by id of the mission */

/** @param {unknown} value @returns {value is MissionResult} */
function isResult(value) {
  if (typeof value !== 'object' || value === null) return false;
  const { left, stars } = /** @type {Record<string, unknown>} */ (value);
  return typeof left === 'number' && left >= 0 && typeof stars === 'number' && [1, 2, 3].includes(stars);
}

/**
 * The results kept; none when the storage is empty or unreadable, and a broken entry is dropped.
 * @param {Pick<Storage, 'getItem'> | null} storage @returns {MissionRecords}
 */
export function readMissionRecords(storage) {
  let raw = null;
  try {
    raw = JSON.parse(storage?.getItem(MISSION_RECORDS_KEY) || 'null');
  } catch {
    // unreadable storage or broken JSON: no results
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, value]) => isResult(value)));
}

/**
 * The results with a mission just won; `beaten` tells whether more time was left than ever, a first win included.
 * @param {MissionRecords} records left as they are @param {string} id @param {MissionResult} won
 * @returns {{records: MissionRecords, beaten: boolean, previous: MissionResult | null}}
 */
export function keepMissionRecord(records, id, won) {
  const previous = Object.hasOwn(records, id) ? records[id] : null;
  const best = {
    left: Math.max(won.left, previous?.left ?? 0),
    stars: Math.max(won.stars, previous?.stars ?? 0),
  };
  return { records: { ...records, [id]: best }, beaten: !previous || won.left > previous.left, previous };
}

/** Keep the results; false when the browser refuses. @param {Pick<Storage, 'setItem'> | null} storage @param {MissionRecords} records */
export function saveMissionRecords(storage, records) {
  if (!storage) return false;
  try {
    storage.setItem(MISSION_RECORDS_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}
