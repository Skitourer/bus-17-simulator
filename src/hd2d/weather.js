// @ts-check
/**
 * Weather of a game (#78): dry, rain or snow, chosen in the menu or drawn for the date of the game from the
 * climate of Grenoble (`weather.months` of game.json), and what it changes for the driver: the grip of the
 * tyres caps the braking and the pull-away of the bus. Pure logic.
 */

/** @typedef {import('../settings/settings.js').Settings['weather']} WeatherSettings */
/** @typedef {import('../settings/settings.js').Settings['drive']} DriveSettings */
/** @typedef {'dry' | 'rain' | 'snow'} Weather */

/** The weathers a game can have, as the menu offers them. */
export const WEATHERS = /** @type {const} */ (['dry', 'rain', 'snow']);

const MONTHS = /** @type {const} */ ([
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
]);

// standard gravity (m/s²), a physical constant
const GRAVITY = 9.81;

/**
 * A weather of the address of the game, '' (drawn for the date) for anything else.
 * @param {string | null} value @returns {Weather | ''}
 */
export function weatherParam(value) {
  return WEATHERS.includes(/** @type {Weather} */ (value)) ? /** @type {Weather} */ (value) : '';
}

/**
 * Two numbers in [0, 1) that only depend on the date: the same date always gets the same weather.
 * @param {string} ymd "YYYYMMDD" @returns {[number, number]}
 */
export function dateDraws(ymd) {
  // mulberry32 seeded with the date
  let seed = +ymd >>> 0;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let x = seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  return [next(), next()];
}

/**
 * Weather drawn for a date from the chances of its month.
 * @param {string} ymd "YYYYMMDD" @param {WeatherSettings} settings @returns {Weather}
 */
export function drawWeather(ymd, settings) {
  const month = settings.months[MONTHS[+ymd.slice(4, 6) - 1]];
  const [wet, kind] = dateDraws(ymd);
  if (wet >= month.wetChance) return 'dry';
  return kind < month.snowShare ? 'snow' : 'rain';
}

/**
 * Weather of the game: the one chosen in the menu, else the one drawn for its date.
 * @param {Weather | ''} chosen @param {string} ymd @param {WeatherSettings} settings @returns {Weather}
 */
export function gameWeather(chosen, ymd, settings) {
  return chosen || drawWeather(ymd, settings);
}

/**
 * Driving parameters of the bus in a weather: on a wet or snowy road the tyres hold at most the friction
 * coefficient times the weight, so the braking is capped at μ·g and the pull-away at μ·g times the share of
 * the weight on the driven axle. Dry roads change nothing: their grip is beyond the service brake.
 * @param {DriveSettings} drive @param {Weather} weather @param {WeatherSettings} settings
 * @returns {DriveSettings}
 */
export function weatherDrive(drive, weather, settings) {
  if (weather === 'dry') return drive;
  const friction = weather === 'rain' ? settings.wetFriction : settings.snowFriction;
  const brake = friction * GRAVITY,
    pull = brake * settings.drivenShare;
  return {
    ...drive,
    braking: Math.min(drive.braking, brake),
    brakingStart: Math.min(drive.brakingStart, brake),
    acceleration: Math.min(drive.acceleration, pull),
    reverseAcceleration: Math.min(drive.reverseAcceleration, pull),
  };
}

/**
 * Light of the scene under the clouds: shares of the sun and of the sky light left.
 * @param {Weather} weather @param {WeatherSettings} settings @returns {{sun: number, sky: number}}
 */
export function overcast(weather, settings) {
  return weather === 'dry'
    ? { sun: 1, sky: 1 }
    : { sun: settings.overcastLight, sky: settings.overcastAmbient };
}

/**
 * @typedef {object} CabinBox a body of the player's vehicle seen from inside, where no rain falls
 * @property {number} x @property {number} y back end of the body, on its centre line (m)
 * @property {number} h heading (rad, 0 = east) @property {number} length (m) @property {number} halfWidth (m)
 * @property {number} top height of its roof (m)
 */

/**
 * Boxes of the bodies of a vehicle from its poses: each pose is the back end of a body (a bus body, the rear
 * body of an articulated bus, a tram module) with its length, all grown by a margin.
 * @param {{x: number, y: number, h: number, length: number}[]} bodies
 * @param {{halfWidth: number, ground: number, height: number, margin: number}} size
 * @returns {CabinBox[]}
 */
export function cabinBoxes(bodies, size) {
  const { halfWidth, ground, height, margin } = size;
  return bodies.map((body) => ({
    x: body.x - Math.cos(body.h) * margin,
    y: body.y - Math.sin(body.h) * margin,
    h: body.h,
    length: body.length + 2 * margin,
    halfWidth: halfWidth + margin,
    top: ground + height + margin,
  }));
}

/**
 * Whether a point is inside one of the boxes: the rule the rain shader applies to each drop.
 * @param {CabinBox[]} boxes @param {number} x @param {number} y @param {number} z height (m)
 */
export function insideCabin(boxes, x, y, z) {
  return boxes.some((box) => {
    const dx = x - box.x,
      dy = y - box.y;
    const along = dx * Math.cos(box.h) + dy * Math.sin(box.h),
      across = -dx * Math.sin(box.h) + dy * Math.cos(box.h);
    return along >= 0 && along <= box.length && Math.abs(across) <= box.halfWidth && z <= box.top;
  });
}
