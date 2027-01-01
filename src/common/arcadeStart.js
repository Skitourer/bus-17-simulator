// @ts-check
/**
 * Where and when a game of the arcade mode starts (ADR 0027): a few well-known places of the city and four
 * moments of the day, in place of the line, direction and departure of a service. Pure logic, no DOM.
 */
import { departuresOf } from './lines.js';
import { MISSIONS, missionOf } from './missions.js';
import { gameQuery } from './seats.js';
import { activeServices, dayTypeDates, toSec, weekdaysOn } from './service.js';
import { passingTimes } from './walkStart.js';
import { dateOfDay } from '../hd2d/season.js';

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

/** Kept in the menu in place of a mission by a player who chose the free roam. */
export const FREE_ROAM = 'free';

/** Where an arcade game starts: at the place of its mission, or the one chosen. @param {ReturnType<typeof arcadeChoice>} choice */
export function arcadeStartPlace({ mission, place }) {
  return mission?.start ?? place;
}

/**
 * The game, the place and the moment kept in the menu, or the first mission, the first place, in the morning;
 * `mission` is null for a free roam.
 * @param {Record<string, string>} kept
 */
export function arcadeChoice(kept) {
  return {
    mission: kept.mission === FREE_ROAM ? null : (missionOf(kept.mission) ?? MISSIONS[0]),
    place: ARCADE_PLACES.find((one) => one.stop === kept.place) ?? ARCADE_PLACES[0],
    moment: ARCADE_MOMENTS.find((one) => one.id === kept.moment) ?? ARCADE_MOMENTS[0],
  };
}

/**
 * The moment, the season and the weather of a game: those its mission asks for, else those of the player.
 * @param {ReturnType<typeof arcadeChoice>} choice @param {{season: string, weather: string}} chosen in the menu
 */
export function arcadeConditions({ mission, moment }, { season, weather }) {
  const asked = mission?.conditions;
  if (!asked) return { time: moment.time, season, weather };
  const { time } = ARCADE_MOMENTS.find((one) => one.id === asked.moment) ?? moment;
  return { time, season: asked.season, weather: asked.weather };
}

/** Local midnight of a date "YYYYMMDD". @param {string} ymd */
const localDay = (ymd) => new Date(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8));

/**
 * Date of an arcade game, never moved to a day of the timetable: the date of the player, the middle of a
 * season of this year, or the date the player typed.
 * @param {string} season '' for today, a season, or 'custom' @param {string} customDate "YYYYMMDD" or ''
 * @param {Date} now local date of the player
 * @param {Record<string, {day: number}>} seasonKeys day of the year of the middle of each season
 * @returns {string} "YYYYMMDD"
 */
export function arcadeDate(season, customDate, now, seasonKeys) {
  if (season === 'custom' && customDate) return customDate;
  if (Object.hasOwn(seasonKeys, season)) return dateOfDay(now.getFullYear(), seasonKeys[season].day);
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
}

/**
 * Service date whose timetable runs in the city on the date of an arcade game: that date when the calendar
 * covers it, else the nearest service date of the same kind of day, as the timetables only cover a few weeks.
 * @param {import('./types.js').Calendar} calendar @param {string} date "YYYYMMDD"
 * @returns {string} "YYYYMMDD", or '' when the calendar has no day type
 */
export function arcadeServiceDay(calendar, date) {
  if (activeServices(calendar, date).length) return date;
  const asked = localDay(date);
  const mondayFirst = (asked.getDay() + 6) % 7;
  const gap = (/** @type {string} */ ymd) => Math.abs(localDay(ymd).getTime() - asked.getTime());
  const days = dayTypeDates(calendar, asked).map((one) => one.date);
  const sameKind = days.filter((ymd) => weekdaysOn(calendar, ymd)[mondayFirst] === '1');
  return (sameKind.length ? sameKind : days).sort((a, b) => gap(a) - gap(b))[0] ?? '';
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

/**
 * The address of a mission played right after another one: the date, the moment and the weather of that one go on, but
 * for those the new mission asks for; null on a day without any service at its start.
 * @param {import('./missions.js').MissionPlan} mission @param {import('./types.js').LineData} line of its start
 * @param {{date: string, time: string, weather: string}} last `date` "YYYYMMDD", `time` "HH:MM:SS"
 * @param {Record<string, {day: number}>} seasonKeys as for `arcadeDate`
 */
export function missionQuery(mission, line, last, seasonKeys) {
  const { stop, line: id } = mission.start;
  const moment = { ...ARCADE_MOMENTS[0], time: last.time };
  const { time, season, weather } = arcadeConditions(
    { mission, place: ARCADE_PLACES[0], moment: /** @type {typeof ARCADE_MOMENTS[number]} */ (moment) },
    { season: '', weather: last.weather },
  );
  const date = season ? arcadeDate(season, '', localDay(last.date), seasonKeys) : last.date;
  const day = arcadeServiceDay(line.calendar, date);
  const service = day && arcadeService(line, stop, day, time);
  if (!service) return null;
  const shared = { day, date, weather, mode: 'arcade', stop, time, mission: mission.id };
  return gameQuery(shared, [{ line: id, ...service, bus: 'std' }], () => false);
}

/**
 * The choices of the menu as they were kept, with another mission chosen, so that the menu comes back on it.
 * @param {string | null} kept JSON of the menu @param {string} id of the mission @returns {string}
 */
export function menuOnMission(kept, id) {
  /** @type {unknown} */
  let data = null;
  try {
    data = JSON.parse(kept ?? 'null');
  } catch {
    // unreadable choices are those of a first visit
  }
  const menu = typeof data === 'object' && data !== null ? /** @type {Record<string, unknown>} */ (data) : {};
  return JSON.stringify({
    ...menu,
    mode: 'arcade',
    arcade: { .../** @type {object} */ (menu.arcade ?? {}), mission: id },
  });
}
