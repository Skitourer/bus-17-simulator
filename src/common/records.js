// @ts-check
/**
 * Best score of each line and direction in a one-player game (#280), kept in the browser: the points and
 * stars of the best service, the date it was driven. Pure logic; the storage is given by the caller.
 */

/** Key of the records in the browser storage. */
export const RECORDS_KEY = 'bus17.records';

/** @typedef {{points: number, stars: number, date: string}} BestScore */
/** @typedef {Record<string, BestScore>} Records best score by `recordKey` */

/** @param {string} line @param {number} direction GTFS direction id */
export function recordKey(line, direction) {
  return `${line}|${direction}`;
}

/** @param {unknown} value @returns {value is BestScore} */
function isBest(value) {
  if (typeof value !== 'object' || value === null) return false;
  const { points, stars, date } = /** @type {Record<string, unknown>} */ (value);
  return (
    typeof points === 'number' &&
    points >= 0 &&
    typeof stars === 'number' &&
    [1, 2, 3].includes(stars) &&
    typeof date === 'string'
  );
}

/**
 * The records kept in the browser; none when the storage is empty, unreadable or holds broken data (a broken
 * entry is dropped, the others kept).
 * @param {Pick<Storage, 'getItem'> | null} storage @returns {Records}
 */
export function readRecords(storage) {
  let raw = null;
  try {
    raw = JSON.parse(storage?.getItem(RECORDS_KEY) || 'null');
  } catch {
    // unreadable storage or broken JSON: no records
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, value]) => isBest(value)));
}

/**
 * The records with a finished service: it becomes the best of its line and direction when it has more
 * points (more stars at equal points). `beaten` tells whether it is a new record; `previous` is the record
 * it beat or did not beat.
 * @param {Records} records left as they are @param {string} key @param {BestScore} service
 * @returns {{records: Records, beaten: boolean, previous: BestScore | null}}
 */
export function keepRecord(records, key, service) {
  const previous = records[key] ?? null;
  const beaten =
    !previous ||
    service.points > previous.points ||
    (service.points === previous.points && service.stars > previous.stars);
  return { records: beaten ? { ...records, [key]: service } : records, beaten, previous };
}

/**
 * Whether a service may become a record: not with the debug mode on at any time, the autopilot, or a debug
 * jump or teleport, which all skip part of the driving (#280).
 * @param {{debug: boolean, autopilot: boolean, jumped: boolean}} session
 */
export function recordAllowed(session) {
  return !session.debug && !session.autopilot && !session.jumped;
}

/**
 * Keep the records; false when the browser refuses (private browsing, full storage).
 * @param {Pick<Storage, 'setItem'> | null} storage @param {Records} records
 */
export function saveRecords(storage, records) {
  if (!storage) return false;
  try {
    storage.setItem(RECORDS_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}

/**
 * Most stars won on a line, all directions together; 0 when it was never driven to its terminus.
 * @param {Records} records @param {string} line
 */
export function bestStarsOfLine(records, line) {
  let best = 0;
  for (const [key, value] of Object.entries(records))
    if (key.slice(0, key.lastIndexOf('|')) === line) best = Math.max(best, value.stars);
  return best;
}

/** Stars as text, filled then empty, out of three. @param {number} count */
export function starText(count) {
  return '★'.repeat(count) + '☆'.repeat(3 - count);
}
