// @ts-check
/**
 * Career mode (ADR 0026): the drivers of this device, each with the points of its services, and the rank the
 * points give. Kept in the browser. Pure logic; the storage and the thresholds are given by the caller.
 */

import { lookOf, readLook } from './look.js';

/** Key of the career in the browser storage. */
export const CAREER_KEY = 'bus17.career';

/** Colours a driver may choose for its card. */
export const DRIVER_COLOURS = ['#33506b', '#3d6b4c', '#6b4a33', '#57406b', '#336b69', '#6b3340'];

/** Ranks from the first to the last; all but the first have their threshold in the settings (`career`). */
export const RANKS = /** @type {const} */ (['apprentice', 'trainee', 'qualified', 'experienced', 'expert']);

/** @typedef {typeof RANKS[number]} Rank */
/** @typedef {import('../settings/settings.js').Settings['career']} CareerSettings */
/**
 * @typedef {object} Driver
 * @property {string} id @property {string} name @property {string} colour one of `DRIVER_COLOURS`
 * @property {import('./look.js').Look} look
 * @property {number} points earned so far, never taken back @property {number} services finished
 */
/** @typedef {{drivers: Driver[], current: string}} Career `current`: id of the last driver chosen, or '' */
/**
 * @typedef {object} Standing where a number of points stands among the ranks
 * @property {Rank} rank @property {Rank | null} next null at the last rank
 * @property {number} missing points to the next rank @property {number} share way done to it, 0 to 1
 */

/** @param {unknown} value */
const isCount = (value) => Number.isSafeInteger(value) && Number(value) >= 0;

/** Whether a value is a driver, but for its look, which `readLook` completes. @param {unknown} value @returns {value is Driver} */
function isDriver(value) {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, colour, points, services } = /** @type {Record<string, unknown>} */ (value);
  return (
    typeof id === 'string' &&
    id !== '' &&
    typeof name === 'string' &&
    cleanName(name) !== '' &&
    DRIVER_COLOURS.includes(String(colour)) &&
    isCount(points) &&
    isCount(services)
  );
}

/** @param {Driver} driver @returns {Driver} */
const withLook = (driver) => ({ ...driver, look: readLook(driver.look, driver.id) });

/** A name as it is kept: single spaces, none at the ends. @param {string} name */
export function cleanName(name) {
  return name.replace(/\s+/g, ' ').trim();
}

/**
 * The career kept in the browser; no driver when the storage is empty, unreadable or broken (a broken driver
 * is dropped, the others kept).
 * @param {Pick<Storage, 'getItem'> | null} storage @returns {Career}
 */
export function readCareer(storage) {
  let raw = null;
  try {
    raw = JSON.parse(storage?.getItem(CAREER_KEY) || 'null');
  } catch {
    // unreadable storage or broken JSON: no drivers
  }
  const drivers = Array.isArray(raw?.drivers) ? raw.drivers.filter(isDriver).map(withLook) : [];
  const current = drivers.some((/** @type {Driver} */ d) => d.id === raw.current)
    ? raw.current
    : (drivers[0]?.id ?? '');
  return { drivers, current };
}

/**
 * Keep the career; false when the browser refuses (private browsing, full storage).
 * @param {Pick<Storage, 'setItem'> | null} storage @param {Career} career
 */
export function saveCareer(storage, career) {
  if (!storage) return false;
  try {
    storage.setItem(CAREER_KEY, JSON.stringify(career));
    return true;
  } catch {
    return false;
  }
}

/** @param {Career} career @param {string} id @returns {Driver | null} */
export function driverOf(career, id) {
  return career.drivers.find((driver) => driver.id === id) ?? null;
}

/**
 * The career with a new driver, chosen: a provisional name with the first number no other driver has, and the
 * first colour no other one has; its look is drawn from its id.
 * @param {Career} career left as it is @param {string} id
 * @param {(n: number, sex: Driver['look']['sex']) => string} nameOf
 * @returns {Career}
 */
export function addDriver(career, id, nameOf) {
  const { drivers } = career;
  const look = lookOf(id);
  let n = 1;
  while (drivers.some((driver) => driver.name === cleanName(nameOf(n, look.sex)))) n++;
  const free = DRIVER_COLOURS.find((colour) => !drivers.some((driver) => driver.colour === colour));
  const driver = {
    id,
    name: cleanName(nameOf(n, look.sex)),
    look,
    colour: free ?? DRIVER_COLOURS[drivers.length % DRIVER_COLOURS.length],
    points: 0,
    services: 0,
  };
  return { drivers: [...drivers, driver], current: id };
}

/**
 * The career with a driver changed; an empty name leaves the one it had.
 * @param {Career} career left as it is @param {string} id
 * @param {Pick<Driver, 'name' | 'colour' | 'look'>} change @returns {Career}
 */
export function changeDriver(career, id, { name, colour, look }) {
  return {
    ...career,
    drivers: career.drivers.map((driver) =>
      driver.id === id ? { ...driver, name: cleanName(name) || driver.name, colour, look } : driver,
    ),
  };
}

/**
 * The career without a driver; the first one left is chosen when it was the current one.
 * @param {Career} career left as it is @param {string} id @returns {Career}
 */
export function removeDriver(career, id) {
  const drivers = career.drivers.filter((driver) => driver.id !== id);
  return { drivers, current: career.current === id ? (drivers[0]?.id ?? '') : career.current };
}

/**
 * The career with the points of a finished service added to its driver, chosen.
 * @param {Career} career left as it is @param {string} id @param {number} points @returns {Career}
 */
export function addService(career, id, points) {
  return {
    current: id,
    drivers: career.drivers.map((driver) =>
      driver.id === id
        ? { ...driver, points: driver.points + points, services: driver.services + 1 }
        : driver,
    ),
  };
}

/** Key of the name of a rank, which French writes in two genders. @param {Rank} rank @param {Driver} driver */
export const rankKey = (rank, { look }) => `career.rank_${rank}_${look.sex}`;

/** Points from which a driver has a rank. @param {Rank} rank @param {CareerSettings} p */
export function rankPoints(rank, p) {
  return {
    apprentice: 0,
    trainee: p.trainee,
    qualified: p.qualified,
    experienced: p.experienced,
    expert: p.expert,
  }[rank];
}

/** The rank a number of points gives, and the way to the next one. @param {number} points @param {CareerSettings} p @returns {Standing} */
export function standing(points, p) {
  const reached = RANKS.filter((rank) => points >= rankPoints(rank, p));
  const rank = reached[reached.length - 1];
  const next = RANKS[RANKS.indexOf(rank) + 1] ?? null;
  if (!next) return { rank, next, missing: 0, share: 1 };
  const from = rankPoints(rank, p),
    to = rankPoints(next, p);
  return { rank, next, missing: to - points, share: (points - from) / (to - from) };
}
